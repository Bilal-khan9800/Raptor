"""
Transform raw GTFS CSV rows into AgencyBundle domain objects.
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any

from gtfs_sync.domain import (
    AgencyBundle,
    AgencyNodeDTO,
    CalendarServiceDTO,
    GtfsCalendarDateDTO,
    GtfsCalendarDTO,
    GtfsFeed,
    RouteDTO,
    ShapeDTO,
    SyncOp,
    TripDTO,
    TripNodeDTO,
)

ROUTE_TYPE_MAP = {
    "0": "TRAM_STREETCAR_RAIL(LIGHT)",
    "1": "SUBWAY_METRO",
    "2": "RAIL(LONG)",
    "3": "BUS(LONG)",
    "4": "FERRY",
    "5": "TRAM",
    "6": "LIFT(AERIAL)",
    "7": "FUNICULAR",
    "11": "TROLLEYBUS",
    "12": "MONORAIL",
}


def _float(value: str | None) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except ValueError:
        return None


def _int(value: str | None) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except ValueError:
        return None


def _parse_gtfs_date(value: str) -> date | None:
    value = (value or "").strip()
    if len(value) != 8 or not value.isdigit():
        return None
    return date(int(value[:4]), int(value[4:6]), int(value[6:8]))


def _agency_node_type(location_type: str | None, parent_station: str | None) -> str:
    lt = (location_type or "").strip()
    if lt == "1":
        return "STATION"
    if lt == "2":
        return "ENTRANCE/EXIT"
    if lt == "3":
        return "GENERIC"
    if lt == "4":
        return "PLATFORM"
    if parent_station:
        return "PLATFORM"
    return "STOP(AGENCY)"


def _normalize_time(value: str | None) -> tuple[str | None, int]:
    """Return (HH:MM:SS, day_offset). GTFS times may exceed 24h."""
    if not value:
        return None, 0
    parts = value.split(":")
    try:
        h = int(parts[0])
        m = int(parts[1]) if len(parts) > 1 else 0
        s = int(parts[2]) if len(parts) > 2 else 0
    except ValueError:
        return None, 0
    day_offset = h // 24
    h %= 24
    return f"{h:02d}:{m:02d}:{s:02d}", day_offset


def _calculate_day_offsets(nodes: list[TripNodeDTO]) -> None:
    if not nodes:
        return
    nodes.sort(key=lambda n: n.rank)
    base_rank = nodes[0].rank
    for idx, node in enumerate(nodes):
        node.rank = base_rank + idx

    prev_dep_day = 0
    for i, node in enumerate(nodes):
        if not node.arrival_time or not node.departure_time:
            node.arrival_day = None
            node.departure_day = None
            continue
        if i == 0:
            arr_day = -1 if node.arrival_time > node.departure_time else 0
            dep_day = 0
        else:
            prev = nodes[i - 1]
            if not prev.departure_time:
                node.arrival_day = None
                node.departure_day = None
                continue
            arr_day = prev_dep_day
            if node.arrival_time < prev.departure_time:
                arr_day += 1
            dep_day = arr_day
            if node.departure_time < node.arrival_time:
                dep_day += 1
        node.arrival_day = arr_day + (node.arrival_day or 0)
        node.departure_day = dep_day + (node.departure_day or 0)
        prev_dep_day = node.departure_day


def feed_to_agency_bundle(feed: GtfsFeed) -> AgencyBundle:
    op = feed.operator_id
    agency_rows = feed.files.get("agency", [])
    agency_meta = agency_rows[0] if agency_rows else {}
    bundle = AgencyBundle(
        agency_account_id=op,
        agency_name=agency_meta.get("agency_name") or op,
        phone_number=agency_meta.get("agency_phone"),
        last_updated_date=feed.last_updated_date,
    )

    # --- stops ---
    for row in feed.files.get("stops", []):
        bundle.agency_nodes.append(
            AgencyNodeDTO(
                agency_node_id=row["stop_id"],
                agency_node_name=row.get("stop_name") or None,
                description=row.get("stop_desc") or None,
                latitude=_float(row.get("stop_lat")),
                longitude=_float(row.get("stop_lon")),
                agency_node_type=_agency_node_type(row.get("location_type"), row.get("parent_station")),
                parent_gtfs_stop_id=row.get("parent_station") or None,
                zone_id=row.get("zone_id") or None,
            )
        )

    # --- raw calendar ---
    for row in feed.files.get("calendar", []):
        start = _parse_gtfs_date(row.get("start_date", ""))
        end = _parse_gtfs_date(row.get("end_date", ""))
        if not start or not end:
            continue
        bundle.gtfs_calendars.append(
            GtfsCalendarDTO(
                service_id=row["service_id"],
                monday=row.get("monday") == "1",
                tuesday=row.get("tuesday") == "1",
                wednesday=row.get("wednesday") == "1",
                thursday=row.get("thursday") == "1",
                friday=row.get("friday") == "1",
                saturday=row.get("saturday") == "1",
                sunday=row.get("sunday") == "1",
                start_date=start,
                end_date=end,
            )
        )

    for row in feed.files.get("calendar_dates", []):
        svc_date = _parse_gtfs_date(row.get("date", ""))
        exc = _int(row.get("exception_type"))
        if not svc_date or exc is None:
            continue
        bundle.gtfs_calendar_dates.append(
            GtfsCalendarDateDTO(
                service_id=row["service_id"],
                service_date=svc_date,
                exception_type=exc,
            )
        )

    # --- calendar services (one per GTFS service_id) ---
    cal_attrs = {r.get("service_id"): r for r in feed.files.get("calendar_attributes", [])}
    service_ids: set[str] = set()
    for cal in bundle.gtfs_calendars:
        service_ids.add(cal.service_id)
    for exc in bundle.gtfs_calendar_dates:
        service_ids.add(exc.service_id)
    for sid in sorted(service_ids):
        attr = cal_attrs.get(sid, {})
        bundle.calendar_services.append(
            CalendarServiceDTO(
                calendar_service_id=sid,
                service_description=attr.get("service_description") or None,
            )
        )

    # --- shapes ---
    shape_groups: dict[str, list[dict[str, Any]]] = {}
    for row in feed.files.get("shapes", []):
        sid = row.get("shape_id")
        if not sid:
            continue
        seq = _int(row.get("shape_pt_sequence"))
        if seq is None:
            continue
        shape_groups.setdefault(sid, []).append(
            {
                "latitude": _float(row.get("shape_pt_lat")),
                "longitude": _float(row.get("shape_pt_lon")),
                "sequence": seq,
                "distance_travelled": _float(row.get("shape_dist_traveled")),
            }
        )
    for sid, pts in shape_groups.items():
        valid = [p for p in pts if p["latitude"] is not None and p["longitude"] is not None]
        if valid:
            bundle.shapes.append(ShapeDTO(shape_id=sid, points=valid))

    # --- routes ---
    route_attr = {r.get("route_id"): r for r in feed.files.get("route_attributes", [])}
    route_map: dict[str, RouteDTO] = {}
    for row in feed.files.get("routes", []):
        rid = row["route_id"]
        route_map[rid] = RouteDTO(
            route_id=rid,
            route_short_name=row.get("route_short_name") or None,
            route_long_name=row.get("route_long_name") or None,
            route_description=row.get("route_desc") or None,
            route_color=row.get("route_color") or None,
            route_type=ROUTE_TYPE_MAP.get(row.get("route_type", "3"), "BUS(LONG)"),
        )
        bundle.routes.append(route_map[rid])

    # --- directions ---
    direction_map: dict[tuple[str, str], str] = {}
    for row in feed.files.get("directions", []):
        key = (row.get("route_id", ""), row.get("direction_id", ""))
        direction_map[key] = (row.get("direction") or "").upper() or ""

    # --- trips ---
    trip_map: dict[str, TripDTO] = {}
    for row in feed.files.get("trips", []):
        tid = row["trip_id"]
        route_gtfs = row.get("route_id", "")
        route_dto = route_map.get(route_gtfs)
        if not route_dto:
            continue
        direction = direction_map.get((route_gtfs, row.get("direction_id", "")), None)
        trip = TripDTO(
            trip_id=tid,
            trip_name=row.get("trip_short_name") or None,
            head_sign=row.get("trip_headsign") or None,
            direction=direction,
            route_gtfs_id=route_gtfs,
            service_gtfs_id=row.get("service_id") or None,
            shape_gtfs_id=row.get("shape_id") or None,
        )
        trip_map[tid] = trip
        route_dto.trips.append(trip)
        bundle.trips.append(trip)

    # --- stop times ---
    time_cache: dict[str, tuple[str | None, int]] = {}
    for row in feed.files.get("stop_times", []):
        tid = row.get("trip_id")
        trip = trip_map.get(tid or "")
        if not trip:
            continue
        rank = _int(row.get("stop_sequence"))
        if rank is None:
            continue
        arr_raw = row.get("arrival_time")
        dep_raw = row.get("departure_time")
        if arr_raw not in time_cache:
            time_cache[arr_raw] = _normalize_time(arr_raw)
        if dep_raw not in time_cache:
            time_cache[dep_raw] = _normalize_time(dep_raw)
        arr_time, arr_day = time_cache[arr_raw]
        dep_time, dep_day = time_cache[dep_raw]
        trip.trip_nodes.append(
            TripNodeDTO(
                rank=rank,
                agency_node_gtfs_id=row.get("stop_id") or None,
                arrival_time=arr_time,
                departure_time=dep_time,
                cum_distance=_float(row.get("shape_dist_traveled")),
                status="SCHEDULED",
                arrival_day=arr_day,
                departure_day=dep_day,
            )
        )

    for trip in bundle.trips:
        if not trip.trip_nodes:
            continue
        _calculate_day_offsets(trip.trip_nodes)
        trip.trip_nodes[0].status = "ORIGIN"
        trip.trip_nodes[-1].status = "DESTINATION"
        trip.departure_time = trip.trip_nodes[0].departure_time
        trip.origin_gtfs_stop_id = trip.trip_nodes[0].agency_node_gtfs_id
        trip.destination_gtfs_stop_id = trip.trip_nodes[-1].agency_node_gtfs_id

    return bundle
