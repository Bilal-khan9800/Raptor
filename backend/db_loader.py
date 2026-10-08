"""
Load RAPTOR in-memory structures from AZ3 Smart Transportation PostgreSQL.

Read-only at startup. Only trips running on today's California service date
(calendar_service_dates) are loaded — not the full historical schedule.

Stop IDs in memory = agency_nodes.id (string). Routes/shapes/calendars resolve
operator via routes.account_id → accounts.agency_account_id.
"""

from __future__ import annotations

import time
from collections import defaultdict
from typing import Dict, List, Tuple

from sqlalchemy import text
from sqlalchemy.orm import Session

from config import CONFIG
from db.base import SessionLocal
from raptor_engine import (
    TransitRoute,
    TransitStop,
    TransitTrip,
    _build_routes_from_patterns,
    _compute_footpaths_from_system_nodes,
)
from system_nodes import load_system_nodes_from_db

_TRIP_FETCH_BATCH = 20000


def _load_todays_schedule(
    session: Session, active_service_ids: list[int]
) -> tuple[list[dict], dict[int, list[dict]]]:
    """Today's trips + stop times in one joined query (streamed batches)."""
    trip_meta: dict[int, dict] = {}
    nodes_by_trip: dict[int, list[dict]] = defaultdict(list)
    if not active_service_ids:
        return [], nodes_by_trip

    result = session.execute(
        text(
            """
            SELECT t.id AS trip_db_id,
                   t.trip_id,
                   t.route_id,
                   t.service_id,
                   t.shape_id,
                   tn.rank,
                   tn.agency_node_id,
                   tn.arrival_time,
                   tn.departure_time,
                   tn.arrival_day,
                   tn.departure_day
            FROM trips t
            INNER JOIN trip_nodes tn ON tn.trip_id = t.id
            WHERE t.service_id = ANY(:service_ids)
            ORDER BY t.id, tn.rank
            """
        ),
        {"service_ids": active_service_ids},
    )

    while True:
        batch = result.fetchmany(_TRIP_FETCH_BATCH)
        if not batch:
            break
        for row in batch:
            mapping = row._mapping
            trip_db_id = int(mapping["trip_db_id"])
            if trip_db_id not in trip_meta:
                trip_meta[trip_db_id] = {
                    "id": trip_db_id,
                    "trip_id": mapping["trip_id"],
                    "route_id": mapping["route_id"],
                    "service_id": mapping["service_id"],
                    "shape_id": mapping["shape_id"],
                }
            nodes_by_trip[trip_db_id].append(
                {
                    "rank": mapping["rank"],
                    "agency_node_id": mapping["agency_node_id"],
                    "arrival_time": mapping["arrival_time"],
                    "departure_time": mapping["departure_time"],
                    "arrival_day": mapping["arrival_day"],
                    "departure_day": mapping["departure_day"],
                }
            )

    return list(trip_meta.values()), nodes_by_trip


def _time_to_seconds(value) -> int:
    if value is None:
        return 0
    if hasattr(value, "hour"):
        return value.hour * 3600 + value.minute * 60 + value.second
    parts = str(value).split(":")
    h = int(parts[0])
    m = int(parts[1]) if len(parts) > 1 else 0
    s = int(parts[2]) if len(parts) > 2 else 0
    return h * 3600 + m * 60 + s


def _log_step(label: str, t0: float, **extra) -> float:
    elapsed = time.perf_counter() - t0
    suffix = " ".join(f"{k}={v}" for k, v in extra.items())
    print(f"[db_load] {label} in {elapsed:.1f}s{(' ' + suffix) if suffix else ''}")
    return time.perf_counter()


def _active_services_for_date(session: Session, service_date) -> list[dict]:
    return session.execute(
        text(
            """
            SELECT cs.service_id,
                   cs.calendar_service_id,
                   a.agency_account_id
            FROM calendar_service_dates csd
            INNER JOIN calendar_services cs ON cs.service_id = csd.service_id
            INNER JOIN accounts a ON a.account_id = cs.account_id
            WHERE csd.service_date = :service_date
              AND a.agency_account_id IS NOT NULL
            """
        ),
        {"service_date": service_date},
    ).mappings().all()


def load_all_data_from_db(
    session: Session | None = None,
) -> Tuple[
    Dict[str, TransitStop],
    Dict[str, TransitRoute],
    Dict[str, TransitTrip],
    Dict[str, list],
    List[dict],
    List[dict],
]:
    own_session = session is None
    session = session or SessionLocal()
    t0 = time.perf_counter()

    stops_dict: Dict[str, TransitStop] = {}
    routes_base: Dict[str, dict] = {}
    trips_dict: Dict[str, TransitTrip] = {}
    shapes_dict: Dict[str, list] = {}

    service_date = CONFIG.today_california()
    print(f"[db_load] AZ3 PostgreSQL — service date {service_date.isoformat()}")

    try:
        # ── System nodes (map layer) ───────────────────────────────────────
        t_step = time.perf_counter()
        system_nodes_out, system_links_out = load_system_nodes_from_db(session)
        t_step = _log_step("system nodes", t_step, count=len(system_nodes_out))

        # ── Stops (single SQL, no ORM) ───────────────────────────────────
        # LEFT JOIN node_templates so every stop carries its rider transit
        # time (minutes a rider needs to get from the platform/entrance to
        # actually board, or from alighting to fully exit). Falls back to
        # AZ3's "Default Node Template" value when a node has no template
        # assigned — same semantics as graphSync.process.ts's Neo4j sync.
        stop_rows = session.execute(
            text(
                """
                SELECT an.id, an.agency_node_name, an.latitude, an.longitude,
                       an.agency_account_id, an.system_parent_node_id,
                       COALESCE(nt.rider_transit_time, :default_rtt_min) AS rider_transit_time
                FROM agency_nodes an
                LEFT OUTER JOIN node_templates nt ON an.node_template_id = nt.node_template_id
                WHERE an.is_out_of_service = false
                  AND an.latitude IS NOT NULL
                  AND an.longitude IS NOT NULL
                """
            ),
            {"default_rtt_min": CONFIG.DEFAULT_RIDER_TRANSIT_TIME_MIN},
        ).mappings().all()

        system_members: Dict[str, List[str]] = defaultdict(list)
        for row in stop_rows:
            stop_key = str(row["id"])
            sn_id = row["system_parent_node_id"]
            stops_dict[stop_key] = TransitStop(
                stop_key,
                row["agency_node_name"] or stop_key,
                float(row["latitude"]),
                float(row["longitude"]),
                row["agency_account_id"],
                system_node_id=sn_id,
                rider_transit_time_sec=int(row["rider_transit_time"] or 0) * 60,
            )
            if sn_id:
                system_members[str(sn_id)].append(stop_key)
        t_step = _log_step("stops", t_step, count=len(stops_dict))

        # ── Routes ───────────────────────────────────────────────────────
        route_rows = session.execute(
            text(
                """
                SELECT r.id, r.route_id, a.agency_account_id,
                       r.route_short_name, r.route_long_name
                FROM routes r
                INNER JOIN accounts a ON a.account_id = r.account_id
                WHERE r.is_out_of_service = false
                  AND a.agency_account_id IS NOT NULL
                """
            )
        ).mappings().all()

        route_by_db_id: dict[int, dict] = {}
        for row in route_rows:
            agency = row["agency_account_id"]
            gtfs_route_key = f"{agency}:{row['route_id']}"
            name = row["route_short_name"] or row["route_long_name"] or gtfs_route_key
            routes_base[gtfs_route_key] = {"name": name, "agency": agency}
            route_by_db_id[int(row["id"])] = {
                "agency_account_id": agency,
                "gtfs_route_key": gtfs_route_key,
            }
        t_step = _log_step("routes", t_step, count=len(route_by_db_id))

        # ── Today's active GTFS services (one query) ─────────────────────
        service_rows = _active_services_for_date(session, service_date)
        active_service_ids = [int(r["service_id"]) for r in service_rows]
        service_id_by_db = {int(r["service_id"]): r["calendar_service_id"] for r in service_rows}
        agencies_today = sorted({r["agency_account_id"] for r in service_rows})
        print(
            f"[db_load] service date {service_date}: "
            f"{len(active_service_ids)} service(s) across {len(agencies_today)} operator(s)"
        )

        # ── Today's trips + stop times (single joined query, streamed) ───
        trip_rows, nodes_by_trip = _load_todays_schedule(session, active_service_ids)
        stop_time_rows = sum(len(v) for v in nodes_by_trip.values())
        t_step = _log_step(
            "schedule (today)",
            t_step,
            trips=len(trip_rows),
            stop_times=stop_time_rows,
        )

        shape_db_ids = sorted({int(r["shape_id"]) for r in trip_rows if r.get("shape_id")})
        shape_by_db_id: dict[int, str] = {}
        if shape_db_ids:
            shape_rows = session.execute(
                text(
                    """
                    SELECT s.id, s.shape_id, a.agency_account_id,
                           sp.latitude, sp.longitude, sp.sequence
                    FROM shapes s
                    INNER JOIN accounts a ON a.account_id = s.account_id
                    INNER JOIN shape_points sp ON sp.shape_id = s.id
                    WHERE s.id = ANY(:shape_ids)
                      AND a.agency_account_id IS NOT NULL
                    ORDER BY s.id, sp.sequence
                    """
                ),
                {"shape_ids": shape_db_ids},
            ).mappings().all()
            for srow in shape_rows:
                db_id = int(srow["id"])
                if db_id not in shape_by_db_id:
                    sid = f"{srow['agency_account_id']}:{srow['shape_id']}"
                    shape_by_db_id[db_id] = sid
                    shapes_dict[sid] = []
                if srow["latitude"] is not None and srow["longitude"] is not None:
                    shapes_dict[shape_by_db_id[db_id]].append(
                        (float(srow["latitude"]), float(srow["longitude"]))
                    )
        t_step = _log_step("shapes (today's trips)", t_step, count=len(shapes_dict))

        skipped_no_route = 0
        skipped_no_stops = 0
        for row in trip_rows:
            route = route_by_db_id.get(int(row["route_id"]))
            if not route:
                skipped_no_route += 1
                continue
            agency = route["agency_account_id"]
            tid = f"{agency}:{row['trip_id']}"
            gtfs_route_id = route["gtfs_route_key"]
            gtfs_service = service_id_by_db.get(int(row["service_id"])) if row["service_id"] else None
            t = TransitTrip(tid, gtfs_route_id, gtfs_service)
            shape_db = row.get("shape_id")
            if shape_db and int(shape_db) in shape_by_db_id:
                t.shape_id = shape_by_db_id[int(shape_db)]

            for tn in nodes_by_trip.get(int(row["id"]), []):
                node_id = tn.get("agency_node_id")
                if node_id is None:
                    continue
                stop_key = str(node_id)
                if stop_key not in stops_dict:
                    continue
                arr_sec = _time_to_seconds(tn["arrival_time"])
                dep_sec = _time_to_seconds(tn["departure_time"])
                if tn.get("arrival_day"):
                    arr_sec += int(tn["arrival_day"]) * 86400
                if tn.get("departure_day"):
                    dep_sec += int(tn["departure_day"]) * 86400
                t.stop_sequence.append(stop_key)
                t.arrival_times.append(arr_sec)
                t.departure_times.append(dep_sec)

            if t.departure_times:
                trips_dict[tid] = t
            else:
                skipped_no_stops += 1

        if skipped_no_route or skipped_no_stops:
            print(f"[db_load] skipped trips: no_route={skipped_no_route} empty_stops={skipped_no_stops}")

        print("[db_load] building route patterns and footpaths...")
        final_routes = _build_routes_from_patterns(trips_dict, routes_base)
        _compute_footpaths_from_system_nodes(stops_dict, system_members)

        footpath_edges = sum(len(s.footpaths) for s in stops_dict.values()) // 2
        total = time.perf_counter() - t0
        print(
            f"[db_load] done in {total:.1f}s — "
            f"stops={len(stops_dict)} routes={len(final_routes)} "
            f"trips={len(trips_dict)} (date={service_date}) "
            f"footpath_edges={footpath_edges}"
        )
        return (
            stops_dict,
            final_routes,
            trips_dict,
            shapes_dict,
            system_nodes_out,
            system_links_out,
        )
    finally:
        if own_session:
            session.close()


def load_active_carpool_trips(session: Session | None = None) -> List[dict]:
    """
    Load AZ3 flex-route (carpool) trips for today's California service date,
    plus yesterday's (a drive may run past midnight; CarpoolService places
    each ride on today and drops the ones already over), directly from Postgres — the same source of truth every other trip loads
    from. This is what makes a carpool ride survive a RAPTOR restart on its
    own: the caller (server.py's ``_load_data_task``) registers each returned
    trip through ``CarpoolService.register_external_ride``, the exact same
    path an AZ3 HTTP push uses, so RAPTOR doesn't have to wait for AZ3 to
    re-send anything after a reload.

    Returns raw dicts (not TransitRoute/TransitTrip — those are for the core
    GTFS router build) since carpool trips are registered incrementally via
    ``RaptorRouter.add_ride``, not baked into the initial router construction.
    """
    own_session = session is None
    session = session or SessionLocal()
    service_date = CONFIG.today_california()
    try:
        # NOTE: deliberately NOT using `_active_services_for_date` here. That
        # helper requires accounts.agency_account_id IS NOT NULL, because
        # regular GTFS routes belong to an agency account. A flex route's
        # calendar service belongs to the rider/driver's own personal
        # account (see generateDriverFlexRoute in AZ3's trip.service.ts —
        # accountId: session.user.accountId), which has no agency_account_id,
        # so that filter silently excluded every flex-route service and this
        # query always returned zero rows. Check the flex route's own
        # calendar_service_dates directly instead.
        rows = session.execute(
            text(
                """
                SELECT t.id AS trip_db_id,
                       t.shape_id,
                       tn.rank,
                       tn.agency_node_id,
                       tn.arrival_time,
                       tn.departure_time,
                       tn.arrival_day,
                       tn.departure_day,
                       csd.service_date
                FROM trips t
                INNER JOIN routes r ON r.id = t.route_id
                INNER JOIN trip_nodes tn ON tn.trip_id = t.id
                INNER JOIN calendar_services cs ON cs.service_id = t.service_id
                INNER JOIN calendar_service_dates csd ON csd.service_id = cs.service_id
                WHERE r.route_type = 'FLEXIBLE_CAR_ROUTE'
                  -- Booking flips fixed_trip to true and dedicates the trip to
                  -- that rider; it must never be offered to another search.
                  AND t.fixed_trip = false
                  AND csd.service_date BETWEEN CAST(:service_date AS date) - 1 AND CAST(:service_date AS date)
                ORDER BY t.id, tn.rank
                """
            ),
            {"service_date": service_date},
        ).mappings().all()

        trips_by_id: Dict[int, dict] = {}
        shape_ids: set = set()
        for row in rows:
            tid = int(row["trip_db_id"])
            trip = trips_by_id.get(tid)
            if trip is None:
                trip = trips_by_id[tid] = {
                    "trip_db_id": tid,
                    "shape_id": row["shape_id"],
                    "stop_ids": [],
                    "arrival_times": [],
                    "departure_times": [],
                    "service_date": str(row["service_date"]),
                }
                if row["shape_id"] is not None:
                    shape_ids.add(int(row["shape_id"]))
            trip["stop_ids"].append(str(row["agency_node_id"]))
            # Seconds from the trip's own service-date midnight: past 86400
            # for stops reached after midnight (arrival_day/departure_day).
            trip["arrival_times"].append(
                _time_to_seconds(row["arrival_time"]) + int(row["arrival_day"] or 0) * 86400)
            trip["departure_times"].append(
                _time_to_seconds(row["departure_time"]) + int(row["departure_day"] or 0) * 86400)

        shapes_by_id: Dict[int, list] = defaultdict(list)
        if shape_ids:
            shape_rows = session.execute(
                text(
                    """
                    SELECT s.id AS shape_db_id, sp.latitude, sp.longitude, sp.sequence
                    FROM shapes s
                    INNER JOIN shape_points sp ON sp.shape_id = s.id
                    WHERE s.id = ANY(:shape_ids)
                    ORDER BY s.id, sp.sequence
                    """
                ),
                {"shape_ids": list(shape_ids)},
            ).mappings().all()
            for srow in shape_rows:
                if srow["latitude"] is None or srow["longitude"] is None:
                    continue
                shapes_by_id[int(srow["shape_db_id"])].append(
                    (float(srow["latitude"]), float(srow["longitude"]))
                )

        result: List[dict] = []
        for trip in trips_by_id.values():
            if len(trip["stop_ids"]) < 2:
                continue
            shape_id = trip["shape_id"]
            result.append({
                "trip_db_id": trip["trip_db_id"],
                "stop_ids": trip["stop_ids"],
                "arrival_times": trip["arrival_times"],
                "departure_times": trip["departure_times"],
                "service_date": trip["service_date"],
                "shape_coords": shapes_by_id.get(int(shape_id), []) if shape_id is not None else [],
            })
        return result
    except Exception as exc:
        print(f"[db_load] carpool trip load failed: {exc}")
        return []
    finally:
        if own_session:
            session.close()
