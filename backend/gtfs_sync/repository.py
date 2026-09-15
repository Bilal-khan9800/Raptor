"""
Persist diff-marked AgencyBundle objects to PostgreSQL.

All writes for a single agency run inside one transaction, batched in chunks
of 5 000 rows (matching AZ3 production defaults).
"""

from __future__ import annotations

from datetime import datetime, time
from typing import Iterable

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from db.models import (
    Account,
    AgencyAccount,
    AgencyNode,
    CalendarService,
    GtfsCalendar,
    GtfsCalendarDate,
    Route,
    Shape,
    ShapePoint,
    Trip,
    TripNode,
    Zone,
)
from gtfs_sync.domain import AgencyBundle, AgencyNodeDTO, SyncOp

BATCH_SIZE = 5000


def _parse_time(value: str | None) -> time | None:
    if not value:
        return None
    parts = value.split(":")
    try:
        return time(int(parts[0]), int(parts[1]), int(parts[2]) if len(parts) > 2 else 0)
    except (ValueError, IndexError):
        return None


def _upsert_agency_account(session: Session, bundle: AgencyBundle) -> None:
    if bundle.sync_op not in (SyncOp.ADD, SyncOp.UPDATE):
        return
    stmt = pg_insert(AgencyAccount).values(
        agency_account_id=bundle.agency_account_id,
        agency_name=bundle.agency_name,
        phone_number=bundle.phone_number,
        last_updated_date=bundle.last_updated_date,
        is_gtfs=True,
    )
    stmt = stmt.on_conflict_do_update(
        index_elements=["agency_account_id"],
        set_={
            "agency_name": stmt.excluded.agency_name,
            "phone_number": stmt.excluded.phone_number,
        },
    )
    session.execute(stmt)


def _resolve_parent_id(
    node: AgencyNodeDTO, gtfs_to_db_id: dict[str, int]
) -> int | None:
    if not node.parent_gtfs_stop_id:
        return None
    return gtfs_to_db_id.get(node.parent_gtfs_stop_id)


def _account_id_for_agency(session: Session, agency_account_id: str) -> int:
    """
    The agency's `accounts.account_id`.

    `routes`, `shapes` and `calendar_services` are scoped by this, not by the
    511 operator code — a route can even belong to a PATRON's account, which has
    no agency at all. Their models used to declare an `agency_account_id` column
    that does not exist in the database, so every ORM query against them failed
    with UndefinedColumn; this is what replaces that.

    Raises rather than returning None: without an account there is nothing to
    scope by, and an unscoped write would land another agency's rows.
    """
    account_id = session.execute(
        select(Account.account_id).where(Account.agency_account_id == agency_account_id)
    ).scalar_one_or_none()
    if account_id is None:
        raise ValueError(
            f"agency {agency_account_id} has no accounts row, so its routes, shapes and "
            "calendars cannot be scoped. Import it through the AZ3 backend first."
        )
    return int(account_id)


def _zone_refs_for_agency(session: Session, agency_account_id: str) -> dict[str, int]:
    """
    The agency's fare zones, keyed by the feed's own zone_id.

    `zones` is scoped by `account_id` (AZ3 migration 20260914120000), so the same
    zone_id can belong to two agencies and a stop must link to the surrogate
    `zones.id`. Resolving per agency is what keeps one agency's stop from
    pointing at another agency's zone of the same name.
    """
    rows = session.execute(
        select(Zone.zone_id, Zone.id)
        .join(Account, Account.account_id == Zone.account_id)
        .where(Account.agency_account_id == agency_account_id)
    ).all()
    return {zone_id: surrogate_id for zone_id, surrogate_id in rows}


def _upsert_agency_nodes(session: Session, bundle: AgencyBundle) -> dict[str, int]:
    gtfs_to_db_id: dict[str, int] = {}

    existing = session.scalars(
        select(AgencyNode).where(AgencyNode.agency_account_id == bundle.agency_account_id)
    ).all()
    for row in existing:
        gtfs_to_db_id[row.agency_node_id] = row.id

    to_delete = [n.db_id for n in bundle.agency_nodes if n.sync_op == SyncOp.DELETE and n.db_id]
    if to_delete:
        session.execute(delete(AgencyNode).where(AgencyNode.id.in_(to_delete)))
        session.flush()
        gtfs_to_db_id = {k: v for k, v in gtfs_to_db_id.items() if v not in to_delete}

    zone_refs = _zone_refs_for_agency(session, bundle.agency_account_id)

    def _resolve_zone_ref(node: AgencyNodeDTO) -> int | None:
        """
        The stop's zone as a `zones.id`.

        A zone id the agency does not have is raised rather than written as NULL.
        Before the zone tables were scoped, `agency_nodes.zone_id` had a foreign
        key straight onto `zones.zone_id`, so this case failed loudly at the
        database; silently dropping the zone instead would turn a data problem
        into a fare that quietly stops applying.
        """
        if not node.zone_id:
            return None
        zone_ref = zone_refs.get(node.zone_id)
        if zone_ref is None:
            raise ValueError(
                f"stop {node.agency_node_id} references fare zone {node.zone_id!r}, "
                f"which agency {bundle.agency_account_id} does not have. "
                "Import the zone first (the AZ3 GTFS sync creates zones from stops)."
            )
        return zone_ref

    def _upsert_batch(nodes: Iterable[AgencyNodeDTO]) -> None:
        for node in nodes:
            if node.sync_op not in (SyncOp.ADD, SyncOp.UPDATE):
                continue
            parent_id = _resolve_parent_id(node, gtfs_to_db_id)
            values = {
                "agency_node_id": node.agency_node_id,
                "agency_account_id": bundle.agency_account_id,
                "agency_node_name": node.agency_node_name,
                "description": node.description,
                "latitude": node.latitude,
                "longitude": node.longitude,
                "agency_node_type": node.agency_node_type,
                "agency_parent_node_id": parent_id,
                "zone_ref": _resolve_zone_ref(node),
            }
            if node.db_id:
                session.execute(
                    AgencyNode.__table__.update()
                    .where(AgencyNode.id == node.db_id)
                    .values(**values)
                )
                gtfs_to_db_id[node.agency_node_id] = node.db_id
            else:
                row = AgencyNode(**values)
                session.add(row)
                session.flush()
                node.db_id = row.id
                gtfs_to_db_id[node.agency_node_id] = row.id

    stations = [n for n in bundle.agency_nodes if n.agency_node_type == "STATION"]
    others = [n for n in bundle.agency_nodes if n.agency_node_type != "STATION"]
    _upsert_batch(stations)
    _upsert_batch(others)
    return gtfs_to_db_id


def _sync_gtfs_calendar(session: Session, bundle: AgencyBundle) -> None:
    needs_replace = any(
        c.sync_op == SyncOp.ADD for c in bundle.gtfs_calendars
    ) or any(d.sync_op == SyncOp.ADD for d in bundle.gtfs_calendar_dates)
    if not needs_replace and bundle.gtfs_calendars:
        return
    if bundle.gtfs_calendars or bundle.gtfs_calendar_dates:
        session.execute(
            delete(GtfsCalendarDate).where(
                GtfsCalendarDate.agency_account_id == bundle.agency_account_id
            )
        )
        session.execute(
            delete(GtfsCalendar).where(GtfsCalendar.agency_account_id == bundle.agency_account_id)
        )
        for cal in bundle.gtfs_calendars:
            session.add(
                GtfsCalendar(
                    agency_account_id=bundle.agency_account_id,
                    service_id=cal.service_id,
                    monday=cal.monday,
                    tuesday=cal.tuesday,
                    wednesday=cal.wednesday,
                    thursday=cal.thursday,
                    friday=cal.friday,
                    saturday=cal.saturday,
                    sunday=cal.sunday,
                    start_date=cal.start_date,
                    end_date=cal.end_date,
                )
            )
        for exc in bundle.gtfs_calendar_dates:
            session.add(
                GtfsCalendarDate(
                    agency_account_id=bundle.agency_account_id,
                    service_id=exc.service_id,
                    service_date=exc.service_date,
                    exception_type=exc.exception_type,
                )
            )
        session.flush()


def _upsert_calendar_services(session: Session, bundle: AgencyBundle) -> dict[str, int]:
    account_id = _account_id_for_agency(session, bundle.agency_account_id)
    service_map: dict[str, int] = {}
    existing = session.scalars(
        select(CalendarService).where(CalendarService.account_id == account_id)
    ).all()
    for row in existing:
        service_map[row.calendar_service_id] = row.service_id

    for cs in bundle.calendar_services:
        if cs.sync_op == SyncOp.DELETE and cs.db_service_id:
            session.execute(delete(CalendarService).where(CalendarService.service_id == cs.db_service_id))
            service_map.pop(cs.calendar_service_id, None)
            continue
        if cs.sync_op not in (SyncOp.ADD, SyncOp.UPDATE):
            continue
        if cs.db_service_id:
            session.execute(
                CalendarService.__table__.update()
                .where(CalendarService.service_id == cs.db_service_id)
                .values(service_description=cs.service_description)
            )
            service_map[cs.calendar_service_id] = cs.db_service_id
        else:
            row = CalendarService(
                calendar_service_id=cs.calendar_service_id,
                account_id=account_id,
                service_description=cs.service_description,
            )
            session.add(row)
            session.flush()
            cs.db_service_id = row.service_id
            service_map[cs.calendar_service_id] = row.service_id
    return service_map


def _upsert_shapes(session: Session, bundle: AgencyBundle) -> dict[str, int]:
    account_id = _account_id_for_agency(session, bundle.agency_account_id)
    shape_map: dict[str, int] = {}
    existing = session.scalars(
        select(Shape).where(Shape.account_id == account_id)
    ).all()
    for row in existing:
        shape_map[row.shape_id] = row.id

    for shape in bundle.shapes:
        if shape.sync_op == SyncOp.DELETE and shape.db_id:
            session.execute(delete(ShapePoint).where(ShapePoint.shape_id == shape.db_id))
            session.execute(delete(Shape).where(Shape.id == shape.db_id))
            shape_map.pop(shape.shape_id, None)
            continue
        if shape.sync_op == SyncOp.ADD:
            row = Shape(shape_id=shape.shape_id, account_id=account_id)
            session.add(row)
            session.flush()
            shape.db_id = row.id
            shape_map[shape.shape_id] = row.id
            for pt in sorted(shape.points, key=lambda p: p["sequence"]):
                session.add(
                    ShapePoint(
                        shape_id=row.id,
                        latitude=pt["latitude"],
                        longitude=pt["longitude"],
                        sequence=pt["sequence"],
                        distance_travelled=pt.get("distance_travelled"),
                    )
                )
        elif shape.sync_op == SyncOp.UPDATE and shape.db_id:
            session.execute(delete(ShapePoint).where(ShapePoint.shape_id == shape.db_id))
            for pt in sorted(shape.points, key=lambda p: p["sequence"]):
                session.add(
                    ShapePoint(
                        shape_id=shape.db_id,
                        latitude=pt["latitude"],
                        longitude=pt["longitude"],
                        sequence=pt["sequence"],
                        distance_travelled=pt.get("distance_travelled"),
                    )
                )
    session.flush()
    return shape_map


def _upsert_routes(session: Session, bundle: AgencyBundle) -> dict[str, int]:
    account_id = _account_id_for_agency(session, bundle.agency_account_id)
    route_map: dict[str, int] = {}
    existing = session.scalars(
        select(Route).where(Route.account_id == account_id)
    ).all()
    for row in existing:
        route_map[row.route_id] = row.id

    for route in bundle.routes:
        if route.sync_op == SyncOp.DELETE and route.db_id:
            session.execute(delete(Route).where(Route.id == route.db_id))
            route_map.pop(route.route_id, None)
            continue
        if route.sync_op not in (SyncOp.ADD, SyncOp.UPDATE):
            route_map[route.route_id] = route.db_id  # type: ignore[assignment]
            continue
        values = {
            "route_id": route.route_id,
            "account_id": account_id,
            "route_short_name": route.route_short_name,
            "route_long_name": route.route_long_name,
            "route_description": route.route_description,
            "route_color": route.route_color,
            "route_type": route.route_type,
        }
        if route.db_id:
            session.execute(Route.__table__.update().where(Route.id == route.db_id).values(**values))
            route_map[route.route_id] = route.db_id
        else:
            row = Route(**values)
            session.add(row)
            session.flush()
            route.db_id = row.id
            route_map[route.route_id] = row.id
    return route_map


def _upsert_trips_and_nodes(
    session: Session,
    bundle: AgencyBundle,
    route_map: dict[str, int],
    service_map: dict[str, int],
    shape_map: dict[str, int],
    node_map: dict[str, int],
) -> None:
    trip_nodes_to_add: list[dict] = []
    trip_nodes_to_update: list[dict] = []
    trip_nodes_to_delete: list[int] = []

    for route in bundle.routes:
        if route.sync_op == SyncOp.DELETE:
            continue
        route_db_id = route_map.get(route.route_id)
        if not route_db_id:
            continue

        for trip in route.trips:
            if trip.sync_op == SyncOp.DELETE and trip.db_id:
                session.execute(delete(Trip).where(Trip.id == trip.db_id))
                continue
            if trip.sync_op not in (SyncOp.ADD, SyncOp.UPDATE):
                trip_db_id = trip.db_id
            else:
                service_db = service_map.get(trip.service_gtfs_id or "") if trip.service_gtfs_id else None
                shape_db = shape_map.get(trip.shape_gtfs_id or "") if trip.shape_gtfs_id else None
                origin_db = node_map.get(trip.origin_gtfs_stop_id or "") if trip.origin_gtfs_stop_id else None
                dest_db = node_map.get(trip.destination_gtfs_stop_id or "") if trip.destination_gtfs_stop_id else None
                values = {
                    "trip_id": trip.trip_id,
                    "trip_name": trip.trip_name,
                    "departure_time": _parse_time(trip.departure_time),
                    "head_sign": trip.head_sign,
                    "direction": trip.direction,
                    "route_id": route_db_id,
                    "service_id": service_db,
                    "shape_id": shape_db,
                    "origin_node_id": origin_db,
                    "destination_node_id": dest_db,
                    "status": "NEW",
                    "fixed_trip": True,
                }
                if trip.db_id:
                    session.execute(Trip.__table__.update().where(Trip.id == trip.db_id).values(**values))
                    trip_db_id = trip.db_id
                else:
                    row = Trip(**values)
                    session.add(row)
                    session.flush()
                    trip.db_id = row.id
                    trip_db_id = row.id

            if not trip_db_id:
                continue

            for tn in trip.trip_nodes:
                if tn.sync_op == SyncOp.DELETE and tn.db_id:
                    trip_nodes_to_delete.append(tn.db_id)
                    continue
                agency_db = node_map.get(tn.agency_node_gtfs_id or "") if tn.agency_node_gtfs_id else None
                payload = {
                    "trip_id": trip_db_id,
                    "agency_node_id": agency_db,
                    "rank": tn.rank,
                    "arrival_time": _parse_time(tn.arrival_time),
                    "departure_time": _parse_time(tn.departure_time),
                    "cum_distance": tn.cum_distance,
                    "status": tn.status,
                    "arrival_day": tn.arrival_day,
                    "departure_day": tn.departure_day,
                }
                if tn.sync_op == SyncOp.ADD:
                    trip_nodes_to_add.append(payload)
                elif tn.sync_op == SyncOp.UPDATE and tn.db_id:
                    payload["trip_node_id"] = tn.db_id
                    trip_nodes_to_update.append(payload)

    session.flush()

    if trip_nodes_to_delete:
        for i in range(0, len(trip_nodes_to_delete), BATCH_SIZE):
            batch = trip_nodes_to_delete[i : i + BATCH_SIZE]
            session.execute(delete(TripNode).where(TripNode.trip_node_id.in_(batch)))

    for i in range(0, len(trip_nodes_to_update), BATCH_SIZE):
        for row in trip_nodes_to_update[i : i + BATCH_SIZE]:
            tid = row.pop("trip_node_id")
            session.execute(TripNode.__table__.update().where(TripNode.trip_node_id == tid).values(**row))

    for i in range(0, len(trip_nodes_to_add), BATCH_SIZE):
        batch = trip_nodes_to_add[i : i + BATCH_SIZE]
        if batch:
            session.execute(TripNode.__table__.insert(), batch)


def persist_agency_bundle(session: Session, bundle: AgencyBundle) -> None:
    """Apply all pending sync operations for one agency inside the current transaction."""
    _upsert_agency_account(session, bundle)
    node_map = _upsert_agency_nodes(session, bundle)
    _sync_gtfs_calendar(session, bundle)
    service_map = _upsert_calendar_services(session, bundle)
    shape_map = _upsert_shapes(session, bundle)
    route_map = _upsert_routes(session, bundle)
    _upsert_trips_and_nodes(session, bundle, route_map, service_map, shape_map, node_map)

    session.execute(
        AgencyAccount.__table__.update()
        .where(AgencyAccount.agency_account_id == bundle.agency_account_id)
        .values(last_updated_date=bundle.last_updated_date)
    )
