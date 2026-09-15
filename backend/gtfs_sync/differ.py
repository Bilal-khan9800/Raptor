"""
Compare incoming GTFS bundles with existing PostgreSQL rows and mark sync ops.

Mirrors the diff phase of AZ3 dbGtfsSync.process.ts: only changed entities are
written; unchanged rows are left untouched.
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from db import hash_utils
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
)
from gtfs_sync.domain import (
    AgencyBundle,
    AgencyNodeDTO,
    CalendarServiceDTO,
    GtfsCalendarDateDTO,
    GtfsCalendarDTO,
    RouteDTO,
    ShapeDTO,
    SyncOp,
    TripDTO,
    TripNodeDTO,
)


def _time_str(value) -> str | None:
    if value is None:
        return None
    return value.strftime("%H:%M:%S")


def load_db_agency_bundle(session: Session, agency_account_id: str) -> AgencyBundle | None:
    account = session.get(AgencyAccount, agency_account_id)
    if not account:
        return None

    # `routes`, `shapes` and `calendar_services` are scoped by `account_id`
    # (-> accounts), not by the 511 operator code. Their models used to declare
    # an `agency_account_id` column the database does not have, so every one of
    # the three selects below failed with UndefinedColumn.
    account_id = session.execute(
        select(Account.account_id).where(Account.agency_account_id == agency_account_id)
    ).scalar_one_or_none()
    if account_id is None:
        return None

    nodes = session.scalars(
        select(AgencyNode).where(AgencyNode.agency_account_id == agency_account_id)
    ).all()
    db_id_to_gtfs = {n.id: n.agency_node_id for n in nodes}
    parent_gtfs: dict[int, str | None] = {
        n.id: db_id_to_gtfs.get(n.agency_parent_node_id) if n.agency_parent_node_id else None
        for n in nodes
    }

    routes = session.scalars(
        select(Route)
        .where(Route.account_id == account_id)
        .options(selectinload(Route.trips).selectinload(Trip.trip_nodes))
    ).all()

    shapes = session.scalars(
        select(Shape)
        .where(Shape.account_id == account_id)
        .options(selectinload(Shape.shape_points))
    ).all()

    cal_services = session.scalars(
        select(CalendarService)
        .where(CalendarService.account_id == account_id)
    ).all()

    gtfs_cals = session.scalars(
        select(GtfsCalendar).where(GtfsCalendar.agency_account_id == agency_account_id)
    ).all()
    gtfs_cal_dates = session.scalars(
        select(GtfsCalendarDate).where(GtfsCalendarDate.agency_account_id == agency_account_id)
    ).all()

    bundle = AgencyBundle(
        agency_account_id=account.agency_account_id,
        agency_name=account.agency_name,
        phone_number=account.phone_number,
        last_updated_date=account.last_updated_date,
        sync_op=SyncOp.IGNORE,
    )

    for n in nodes:
        bundle.agency_nodes.append(
            AgencyNodeDTO(
                agency_node_id=n.agency_node_id,
                agency_node_name=n.agency_node_name,
                description=n.description,
                latitude=n.latitude,
                longitude=n.longitude,
                agency_node_type=n.agency_node_type,
                parent_gtfs_stop_id=parent_gtfs.get(n.id),
                # The stop stores zones.id; the DTO and the hash want the feed's
                # own zone_id, which only the relationship has.
                zone_id=n.zone_gtfs_id,
                db_id=n.id,
                sync_op=SyncOp.IGNORE,
            )
        )

    route_by_gtfs = {r.route_id: r for r in routes}
    for r in routes:
        route_dto = RouteDTO(
            route_id=r.route_id,
            route_short_name=r.route_short_name,
            route_long_name=r.route_long_name,
            route_description=r.route_description,
            route_color=r.route_color,
            route_type=r.route_type,
            db_id=r.id,
            sync_op=SyncOp.IGNORE,
        )
        for t in r.trips:
            trip_dto = TripDTO(
                trip_id=t.trip_id,
                trip_name=t.trip_name,
                head_sign=t.head_sign,
                direction=t.direction,
                route_gtfs_id=r.route_id,
                service_gtfs_id=None,
                shape_gtfs_id=None,
                db_id=t.id,
                sync_op=SyncOp.IGNORE,
                departure_time=_time_str(t.departure_time),
                origin_gtfs_stop_id=None,
                destination_gtfs_stop_id=None,
            )
            for tn in sorted(t.trip_nodes, key=lambda x: x.rank):
                gtfs_stop = None
                if tn.agency_node_id and tn.agency_node_id in db_id_to_gtfs:
                    gtfs_stop = db_id_to_gtfs[tn.agency_node_id]
                trip_dto.trip_nodes.append(
                    TripNodeDTO(
                        rank=tn.rank,
                        agency_node_gtfs_id=gtfs_stop,
                        arrival_time=_time_str(tn.arrival_time),
                        departure_time=_time_str(tn.departure_time),
                        cum_distance=tn.cum_distance,
                        status=tn.status,
                        arrival_day=tn.arrival_day,
                        departure_day=tn.departure_day,
                        db_id=tn.trip_node_id,
                        sync_op=SyncOp.IGNORE,
                    )
                )
            route_dto.trips.append(trip_dto)
            bundle.trips.append(trip_dto)
        bundle.routes.append(route_dto)

    for s in shapes:
        bundle.shapes.append(
            ShapeDTO(
                shape_id=s.shape_id,
                points=[
                    {
                        "latitude": p.latitude,
                        "longitude": p.longitude,
                        "sequence": p.sequence,
                        "distance_travelled": p.distance_travelled,
                    }
                    for p in s.shape_points
                ],
                db_id=s.id,
                sync_op=SyncOp.IGNORE,
            )
        )

    for cs in cal_services:
        bundle.calendar_services.append(
            CalendarServiceDTO(
                calendar_service_id=cs.calendar_service_id,
                service_description=cs.service_description,
                db_service_id=cs.service_id,
                sync_op=SyncOp.IGNORE,
            )
        )

    for gc in gtfs_cals:
        bundle.gtfs_calendars.append(
            GtfsCalendarDTO(
                service_id=gc.service_id,
                monday=gc.monday,
                tuesday=gc.tuesday,
                wednesday=gc.wednesday,
                thursday=gc.thursday,
                friday=gc.friday,
                saturday=gc.saturday,
                sunday=gc.sunday,
                start_date=gc.start_date,
                end_date=gc.end_date,
                sync_op=SyncOp.IGNORE,
            )
        )

    for gd in gtfs_cal_dates:
        bundle.gtfs_calendar_dates.append(
            GtfsCalendarDateDTO(
                service_id=gd.service_id,
                service_date=gd.service_date,
                exception_type=gd.exception_type,
                sync_op=SyncOp.IGNORE,
            )
        )

    return bundle


def _mark_agency(gtfs: AgencyBundle, db: AgencyBundle | None) -> None:
    if not db:
        gtfs.sync_op = SyncOp.ADD
        return
    gtfs_hash = hash_utils.agency_account_hash(
        agency_name=gtfs.agency_name, phone_number=gtfs.phone_number
    )
    db_hash = hash_utils.agency_account_hash(
        agency_name=db.agency_name, phone_number=db.phone_number
    )
    gtfs.sync_op = SyncOp.UPDATE if gtfs_hash != db_hash else SyncOp.IGNORE


def _mark_nodes(gtfs: AgencyBundle, db: AgencyBundle | None) -> None:
    db_map: dict[str, AgencyNodeDTO] = {}
    if db:
        db_map = {n.agency_node_id: n for n in db.agency_nodes}
    for node in gtfs.agency_nodes:
        existing = db_map.get(node.agency_node_id)
        if not existing:
            node.sync_op = SyncOp.ADD
            continue
        node.db_id = existing.db_id
        gtfs_hash = hash_utils.agency_node_hash(
            agency_node_name=node.agency_node_name,
            description=node.description,
            latitude=node.latitude,
            longitude=node.longitude,
            agency_node_type=node.agency_node_type,
            agency_parent_node_gtfs_id=node.parent_gtfs_stop_id,
            zone_id=node.zone_id,
        )
        db_hash = hash_utils.agency_node_hash(
            agency_node_name=existing.agency_node_name,
            description=existing.description,
            latitude=existing.latitude,
            longitude=existing.longitude,
            agency_node_type=existing.agency_node_type,
            agency_parent_node_gtfs_id=existing.parent_gtfs_stop_id,
            zone_id=existing.zone_id,
        )
        node.sync_op = SyncOp.UPDATE if gtfs_hash != db_hash else SyncOp.IGNORE
    if db:
        gtfs_ids = {n.agency_node_id for n in gtfs.agency_nodes}
        for db_node in db.agency_nodes:
            if db_node.agency_node_id not in gtfs_ids:
                deleted = AgencyNodeDTO(
                    agency_node_id=db_node.agency_node_id,
                    agency_node_name=db_node.agency_node_name,
                    description=db_node.description,
                    latitude=db_node.latitude,
                    longitude=db_node.longitude,
                    agency_node_type=db_node.agency_node_type,
                    parent_gtfs_stop_id=db_node.parent_gtfs_stop_id,
                    zone_id=db_node.zone_id,
                    db_id=db_node.db_id,
                    sync_op=SyncOp.DELETE,
                )
                gtfs.agency_nodes.append(deleted)


def _mark_shapes(gtfs: AgencyBundle, db: AgencyBundle | None) -> None:
    db_map: dict[str, ShapeDTO] = {}
    if db:
        db_map = {s.shape_id: s for s in db.shapes}
    for shape in gtfs.shapes:
        existing = db_map.get(shape.shape_id)
        if not existing:
            shape.sync_op = SyncOp.ADD
            continue
        shape.db_id = existing.db_id
        gtfs_hash = hash_utils.shape_points_hash(shape.points)
        db_hash = hash_utils.shape_points_hash(existing.points)
        shape.sync_op = SyncOp.UPDATE if gtfs_hash != db_hash else SyncOp.IGNORE
    if db:
        gtfs_ids = {s.shape_id for s in gtfs.shapes}
        for db_shape in db.shapes:
            if db_shape.shape_id not in gtfs_ids:
                gtfs.shapes.append(
                    ShapeDTO(shape_id=db_shape.shape_id, points=[], db_id=db_shape.db_id, sync_op=SyncOp.DELETE)
                )


def _mark_routes_and_trips(gtfs: AgencyBundle, db: AgencyBundle | None) -> None:
    db_routes: dict[str, RouteDTO] = {}
    if db:
        db_routes = {r.route_id: r for r in db.routes}

    for route in gtfs.routes:
        db_route = db_routes.get(route.route_id)
        if not db_route:
            route.sync_op = SyncOp.ADD
        else:
            route.db_id = db_route.db_id
            rh = hash_utils.route_hash(
                route_short_name=route.route_short_name,
                route_long_name=route.route_long_name,
                route_type=route.route_type,
                route_color=route.route_color,
                route_description=route.route_description,
            )
            db_rh = hash_utils.route_hash(
                route_short_name=db_route.route_short_name,
                route_long_name=db_route.route_long_name,
                route_type=db_route.route_type,
                route_color=db_route.route_color,
                route_description=db_route.route_description,
            )
            route.sync_op = SyncOp.UPDATE if rh != db_rh else SyncOp.IGNORE

        db_trips = {t.trip_id: t for t in (db_route.trips if db_route else [])}
        for trip in route.trips:
            db_trip = db_trips.get(trip.trip_id)
            if not db_trip:
                trip.sync_op = SyncOp.ADD
            else:
                trip.db_id = db_trip.db_id
                th = hash_utils.trip_hash(
                    trip_name=trip.trip_name,
                    departure_time=trip.departure_time,
                    head_sign=trip.head_sign,
                    direction=trip.direction,
                    shape_gtfs_id=trip.shape_gtfs_id,
                    calendar_service_gtfs_id=trip.service_gtfs_id,
                    origin_gtfs_stop_id=trip.origin_gtfs_stop_id,
                    destination_gtfs_stop_id=trip.destination_gtfs_stop_id,
                )
                db_th = hash_utils.trip_hash(
                    trip_name=db_trip.trip_name,
                    departure_time=db_trip.departure_time,
                    head_sign=db_trip.head_sign,
                    direction=db_trip.direction,
                    shape_gtfs_id=db_trip.shape_gtfs_id,
                    calendar_service_gtfs_id=db_trip.service_gtfs_id,
                    origin_gtfs_stop_id=db_trip.origin_gtfs_stop_id,
                    destination_gtfs_stop_id=db_trip.destination_gtfs_stop_id,
                )
                trip.sync_op = SyncOp.UPDATE if th != db_th else SyncOp.IGNORE

            db_tn = {n.rank: n for n in (db_trip.trip_nodes if db_trip else [])}
            for tn in trip.trip_nodes:
                existing_tn = db_tn.get(tn.rank)
                if not existing_tn:
                    tn.sync_op = SyncOp.ADD
                    continue
                tn.db_id = existing_tn.db_id
                nh = hash_utils.trip_node_hash(
                    arrival_time=tn.arrival_time,
                    departure_time=tn.departure_time,
                    cum_distance=tn.cum_distance,
                    status=tn.status,
                    agency_node_gtfs_id=tn.agency_node_gtfs_id,
                    arrival_day=tn.arrival_day,
                    departure_day=tn.departure_day,
                )
                db_nh = hash_utils.trip_node_hash(
                    arrival_time=existing_tn.arrival_time,
                    departure_time=existing_tn.departure_time,
                    cum_distance=existing_tn.cum_distance,
                    status=existing_tn.status,
                    agency_node_gtfs_id=existing_tn.agency_node_gtfs_id,
                    arrival_day=existing_tn.arrival_day,
                    departure_day=existing_tn.departure_day,
                )
                tn.sync_op = SyncOp.UPDATE if nh != db_nh else SyncOp.IGNORE

            if db_trip:
                gtfs_ranks = {n.rank for n in trip.trip_nodes}
                for db_node in db_trip.trip_nodes:
                    if db_node.rank not in gtfs_ranks:
                        trip.trip_nodes.append(
                            TripNodeDTO(
                                rank=db_node.rank,
                                agency_node_gtfs_id=db_node.agency_node_gtfs_id,
                                arrival_time=db_node.arrival_time,
                                departure_time=db_node.departure_time,
                                cum_distance=db_node.cum_distance,
                                status=db_node.status,
                                arrival_day=db_node.arrival_day,
                                departure_day=db_node.departure_day,
                                db_id=db_node.db_id,
                                sync_op=SyncOp.DELETE,
                            )
                        )

        if db_route:
            gtfs_trip_ids = {t.trip_id for t in route.trips}
            for db_trip in db_route.trips:
                if db_trip.trip_id not in gtfs_trip_ids:
                    deleted = TripDTO(
                        trip_id=db_trip.trip_id,
                        trip_name=db_trip.trip_name,
                        head_sign=db_trip.head_sign,
                        direction=db_trip.direction,
                        route_gtfs_id=route.route_id,
                        service_gtfs_id=db_trip.service_gtfs_id,
                        shape_gtfs_id=db_trip.shape_gtfs_id,
                        db_id=db_trip.db_id,
                        sync_op=SyncOp.DELETE,
                    )
                    route.trips.append(deleted)
                    gtfs.trips.append(deleted)

    if db:
        gtfs_route_ids = {r.route_id for r in gtfs.routes}
        for db_route in db.routes:
            if db_route.route_id not in gtfs_route_ids:
                deleted = RouteDTO(
                    route_id=db_route.route_id,
                    route_short_name=db_route.route_short_name,
                    route_long_name=db_route.route_long_name,
                    route_description=db_route.route_description,
                    route_color=db_route.route_color,
                    route_type=db_route.route_type,
                    db_id=db_route.db_id,
                    sync_op=SyncOp.DELETE,
                )
                gtfs.routes.append(deleted)


def _mark_calendar_services(gtfs: AgencyBundle, db: AgencyBundle | None) -> None:
    db_map = {c.calendar_service_id: c for c in (db.calendar_services if db else [])}
    for cs in gtfs.calendar_services:
        existing = db_map.get(cs.calendar_service_id)
        if not existing:
            cs.sync_op = SyncOp.ADD
            continue
        cs.db_service_id = existing.db_service_id
        h = hash_utils.calendar_service_hash(service_description=cs.service_description)
        db_h = hash_utils.calendar_service_hash(service_description=existing.service_description)
        cs.sync_op = SyncOp.UPDATE if h != db_h else SyncOp.IGNORE
    if db:
        gtfs_ids = {c.calendar_service_id for c in gtfs.calendar_services}
        for db_cs in db.calendar_services:
            if db_cs.calendar_service_id not in gtfs_ids:
                gtfs.calendar_services.append(
                    CalendarServiceDTO(
                        calendar_service_id=db_cs.calendar_service_id,
                        service_description=db_cs.service_description,
                        db_service_id=db_cs.db_service_id,
                        sync_op=SyncOp.DELETE,
                    )
                )


def _mark_gtfs_calendar(gtfs: AgencyBundle, db: AgencyBundle | None) -> None:
    """Raw calendar tables are replaced wholesale when any row changes."""
    db_cals = db.gtfs_calendars if db else []
    db_dates = db.gtfs_calendar_dates if db else []
    if (
        len(gtfs.gtfs_calendars) != len(db_cals)
        or len(gtfs.gtfs_calendar_dates) != len(db_dates)
    ):
        for c in gtfs.gtfs_calendars:
            c.sync_op = SyncOp.ADD
        for d in gtfs.gtfs_calendar_dates:
            d.sync_op = SyncOp.ADD
        return
    cal_key = lambda c: (c.service_id, c.start_date, c.end_date, c.monday, c.friday)  # noqa: E731
    if {cal_key(c) for c in gtfs.gtfs_calendars} != {cal_key(c) for c in db_cals}:
        for c in gtfs.gtfs_calendars:
            c.sync_op = SyncOp.ADD
    date_key = lambda d: (d.service_id, d.service_date, d.exception_type)  # noqa: E731
    if {date_key(d) for d in gtfs.gtfs_calendar_dates} != {date_key(d) for d in db_dates}:
        for d in gtfs.gtfs_calendar_dates:
            d.sync_op = SyncOp.ADD


def mark_sync_operations(gtfs: AgencyBundle, db: AgencyBundle | None) -> AgencyBundle:
    _mark_agency(gtfs, db)
    _mark_nodes(gtfs, db)
    _mark_shapes(gtfs, db)
    _mark_calendar_services(gtfs, db)
    _mark_gtfs_calendar(gtfs, db)
    _mark_routes_and_trips(gtfs, db)
    return gtfs


def should_skip_agency(
    session: Session, agency_account_id: str, feed_updated: datetime
) -> bool:
    account = session.get(AgencyAccount, agency_account_id)
    if not account:
        return False
    db_ts = account.last_updated_date
    if db_ts.tzinfo is None:
        db_ts = db_ts.replace(tzinfo=timezone.utc)
    feed_ts = feed_updated if feed_updated.tzinfo else feed_updated.replace(tzinfo=timezone.utc)
    return feed_ts <= db_ts
