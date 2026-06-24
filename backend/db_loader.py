"""
Load RAPTOR in-memory structures from PostgreSQL.

Expects system nodes to already exist (created by DbSync.py at the end of sync).
Stop IDs = agency_nodes.id.  Footpaths connect all stops under the same system node.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Dict, List, Optional, Tuple

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from config import CONFIG
from db.base import SessionLocal
from db.models import (
    AgencyNode,
    CalendarService,
    GtfsCalendar,
    GtfsCalendarDate,
    Route,
    Shape,
    ShapePoint,
    Trip,
    TripNode,
)
from raptor_engine import (
    TransitRoute,
    TransitStop,
    TransitTrip,
    _build_routes_from_patterns,
    _compute_footpaths_from_system_nodes,
    _WEEKDAY_COLUMNS,
)
from system_nodes import FOOTPATH_EXCLUDED_TYPES, load_system_nodes_from_db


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


def _active_service_ids_from_db(
    session: Session, agency_account_id: str, target: date
) -> Optional[set]:
    calendars = session.scalars(
        select(GtfsCalendar).where(GtfsCalendar.agency_account_id == agency_account_id)
    ).all()
    dates = session.scalars(
        select(GtfsCalendarDate).where(GtfsCalendarDate.agency_account_id == agency_account_id)
    ).all()
    if not calendars and not dates:
        return None

    target_str = target.strftime("%Y%m%d")
    weekday_col = _WEEKDAY_COLUMNS[target.weekday()]
    active: set = set()

    for row in calendars:
        if row.start_date <= target <= row.end_date and getattr(row, weekday_col):
            active.add(row.service_id)

    for row in dates:
        if row.service_date.strftime("%Y%m%d") != target_str:
            continue
        if row.exception_type == 1:
            active.add(row.service_id)
        elif row.exception_type == 2:
            active.discard(row.service_id)
    return active


def _resolve_service_date_from_db(
    session: Session, agency_account_id: str, target: date
) -> date:
    if not CONFIG.AUTO_SNAP_SERVICE_DATE:
        return target
    calendars = session.scalars(
        select(GtfsCalendar).where(GtfsCalendar.agency_account_id == agency_account_id)
    ).all()
    if not calendars:
        return target
    min_start = min(c.start_date for c in calendars)
    max_end = max(c.end_date for c in calendars)
    if min_start <= target <= max_end:
        return target

    candidate = max_end
    for _ in range(7):
        if candidate.weekday() == target.weekday() and candidate >= min_start:
            return candidate
        candidate -= timedelta(days=1)
    return max_end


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
    stops_dict: Dict[str, TransitStop] = {}
    routes_base: Dict[str, dict] = {}
    trips_dict: Dict[str, TransitTrip] = {}
    shapes_dict: Dict[str, list] = {}

    target_base = CONFIG.today_california()
    print(f"[db_load] service date (California): {target_base.isoformat()}")

    try:
        print("[db_load] loading system nodes...")
        system_nodes_out, system_links_out = load_system_nodes_from_db(session)
        if not system_nodes_out:
            print("[db_load] WARNING: no system nodes in DB — run DbSync.py first")
        else:
            print(f"[db_load] system nodes: {len(system_nodes_out)}")

        system_members: Dict[str, List[str]] = defaultdict(list)
        for sn in system_nodes_out:
            for mid in sn["member_ids"]:
                system_members[sn["system_node_id"]].append(mid)

        print("[db_load] loading agency stops...")
        nodes = session.scalars(
            select(AgencyNode)
            .where(AgencyNode.is_out_of_service.is_(False))
            .options(selectinload(AgencyNode.system_parent_node))
        ).all()

        for node in nodes:
            if node.latitude is None or node.longitude is None:
                continue
            stop_key = str(node.id)
            stops_dict[stop_key] = TransitStop(
                stop_key,
                node.agency_node_name or stop_key,
                node.latitude,
                node.longitude,
                node.agency_account_id,
                system_node_id=node.system_parent_node_id,
            )
        print(f"[db_load] stops loaded: {len(stops_dict)}")

        print("[db_load] loading routes...")
        routes = session.scalars(
            select(Route).where(Route.is_out_of_service.is_(False))
        ).all()
        route_by_db_id = {r.id: r for r in routes}
        for route in routes:
            rid = f"{route.agency_account_id}:{route.route_id}"
            name = route.route_short_name or route.route_long_name or rid
            routes_base[rid] = {"name": name, "agency": route.agency_account_id}

        print("[db_load] loading shapes...")
        shapes = session.scalars(
            select(Shape).options(selectinload(Shape.shape_points))
        ).all()
        for shape in shapes:
            sid = f"{shape.agency_account_id}:{shape.shape_id}"
            pts = sorted(shape.shape_points, key=lambda p: p.sequence)
            shapes_dict[sid] = [(p.latitude, p.longitude) for p in pts]
        print(f"[db_load] shapes loaded: {len(shapes_dict)}")

        service_id_by_db: dict[int, str] = {}
        cs_by_agency: dict[str, list[CalendarService]] = defaultdict(list)
        for cs in session.scalars(select(CalendarService)).all():
            service_id_by_db[cs.service_id] = cs.calendar_service_id
            cs_by_agency[cs.agency_account_id].append(cs)

        agencies = {r.agency_account_id for r in routes}
        active_by_agency: dict[str, Optional[set]] = {}
        included_service_ids: set[int] = set()
        agencies_include_all: set[str] = set()

        if CONFIG.SERVICE_DAY_FILTER:
            for agency in agencies:
                resolved = _resolve_service_date_from_db(session, agency, target_base)
                active = _active_service_ids_from_db(session, agency, resolved)
                active_by_agency[agency] = active
                if active is not None:
                    print(f"[db_load] {agency}: date {resolved} -> {len(active)} service(s)")
                if active is not None and len(active) == 0:
                    active_by_agency[agency] = None

            for agency in agencies:
                active = active_by_agency.get(agency)
                if active is None:
                    agencies_include_all.add(agency)
                    continue
                for cs in cs_by_agency.get(agency, []):
                    if cs.calendar_service_id in active:
                        included_service_ids.add(cs.service_id)
        else:
            agencies_include_all = set(agencies)

        trip_filters = []
        if agencies_include_all:
            trip_filters.append(Route.agency_account_id.in_(agencies_include_all))
        if included_service_ids:
            trip_filters.append(Trip.service_id.in_(included_service_ids))

        trip_stmt = (
            select(Trip)
            .join(Route, Trip.route_id == Route.id)
            .options(
                selectinload(Trip.trip_nodes).selectinload(TripNode.agency_node),
                selectinload(Trip.route),
                selectinload(Trip.shape),
            )
        )
        if CONFIG.SERVICE_DAY_FILTER and trip_filters:
            trip_stmt = trip_stmt.where(or_(*trip_filters))

        print(
            "[db_load] loading today's trips from PostgreSQL "
            f"(all-service agencies={len(agencies_include_all)}, "
            f"active calendar rows={len(included_service_ids)}) — may take a few minutes..."
        )
        trips = session.scalars(trip_stmt).all()
        print(f"[db_load] trip rows loaded: {len(trips)}, building in-memory schedule...")

        processed = 0
        for trip in trips:
            route = route_by_db_id.get(trip.route_id)
            if not route:
                continue
            agency = route.agency_account_id
            gtfs_service = service_id_by_db.get(trip.service_id) if trip.service_id else None
            active_services = active_by_agency.get(agency)
            if active_services is not None and gtfs_service not in active_services:
                continue

            tid = f"{agency}:{trip.trip_id}"
            gtfs_route_id = f"{agency}:{route.route_id}"
            t = TransitTrip(tid, gtfs_route_id, gtfs_service)
            if trip.shape:
                t.shape_id = f"{agency}:{trip.shape.shape_id}"

            for tn in sorted(trip.trip_nodes, key=lambda n: n.rank):
                if not tn.agency_node:
                    continue
                stop_key = str(tn.agency_node.id)
                if stop_key not in stops_dict:
                    continue
                arr_sec = _time_to_seconds(tn.arrival_time)
                dep_sec = _time_to_seconds(tn.departure_time)
                if tn.arrival_day:
                    arr_sec += tn.arrival_day * 86400
                if tn.departure_day:
                    dep_sec += tn.departure_day * 86400
                t.stop_sequence.append(stop_key)
                t.arrival_times.append(arr_sec)
                t.departure_times.append(dep_sec)

            if t.departure_times:
                trips_dict[tid] = t

            processed += 1
            if processed % 5000 == 0:
                print(f"[db_load]   ... {processed}/{len(trips)} trips processed")

        for tid in [tid for tid, t in trips_dict.items() if not t.departure_times]:
            del trips_dict[tid]

        print("[db_load] building route patterns and system-node footpaths...")
        final_routes = _build_routes_from_patterns(trips_dict, routes_base)
        _compute_footpaths_from_system_nodes(stops_dict, system_members)

        footpath_edges = sum(len(s.footpaths) for s in stops_dict.values()) // 2
        print(
            f"[db_load] stops={len(stops_dict)} routes={len(final_routes)} "
            f"trips={len(trips_dict)} system_nodes={len(system_nodes_out)} "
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
