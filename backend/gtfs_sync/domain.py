"""In-memory GTFS domain objects used during sync."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime
from enum import Enum
from typing import Any


class SyncOp(str, Enum):
    ADD = "add"
    UPDATE = "update"
    DELETE = "delete"
    IGNORE = "ignore"


@dataclass
class AgencyBundle:
    agency_account_id: str
    agency_name: str | None
    phone_number: str | None
    last_updated_date: datetime
    sync_op: SyncOp = SyncOp.ADD

    agency_nodes: list["AgencyNodeDTO"] = field(default_factory=list)
    routes: list["RouteDTO"] = field(default_factory=list)
    calendar_services: list["CalendarServiceDTO"] = field(default_factory=list)
    gtfs_calendars: list["GtfsCalendarDTO"] = field(default_factory=list)
    gtfs_calendar_dates: list["GtfsCalendarDateDTO"] = field(default_factory=list)
    shapes: list["ShapeDTO"] = field(default_factory=list)
    trips: list["TripDTO"] = field(default_factory=list)


@dataclass
class AgencyNodeDTO:
    agency_node_id: str
    agency_node_name: str | None
    description: str | None
    latitude: float | None
    longitude: float | None
    agency_node_type: str
    parent_gtfs_stop_id: str | None
    zone_id: str | None
    db_id: int | None = None
    sync_op: SyncOp = SyncOp.ADD


@dataclass
class RouteDTO:
    route_id: str
    route_short_name: str | None
    route_long_name: str | None
    route_description: str | None
    route_color: str | None
    route_type: str
    db_id: int | None = None
    sync_op: SyncOp = SyncOp.ADD
    trips: list["TripDTO"] = field(default_factory=list)


@dataclass
class CalendarServiceDTO:
    calendar_service_id: str
    service_description: str | None
    db_service_id: int | None = None
    sync_op: SyncOp = SyncOp.ADD


@dataclass
class GtfsCalendarDTO:
    service_id: str
    monday: bool
    tuesday: bool
    wednesday: bool
    thursday: bool
    friday: bool
    saturday: bool
    sunday: bool
    start_date: date
    end_date: date
    sync_op: SyncOp = SyncOp.ADD


@dataclass
class GtfsCalendarDateDTO:
    service_id: str
    service_date: date
    exception_type: int
    sync_op: SyncOp = SyncOp.ADD


@dataclass
class ShapeDTO:
    shape_id: str
    points: list[dict[str, Any]]
    db_id: int | None = None
    sync_op: SyncOp = SyncOp.ADD


@dataclass
class TripDTO:
    trip_id: str
    trip_name: str | None
    head_sign: str | None
    direction: str | None
    route_gtfs_id: str
    service_gtfs_id: str | None
    shape_gtfs_id: str | None
    db_id: int | None = None
    sync_op: SyncOp = SyncOp.ADD
    trip_nodes: list["TripNodeDTO"] = field(default_factory=list)
    departure_time: str | None = None
    origin_gtfs_stop_id: str | None = None
    destination_gtfs_stop_id: str | None = None


@dataclass
class TripNodeDTO:
    rank: int
    agency_node_gtfs_id: str | None
    arrival_time: str | None
    departure_time: str | None
    cum_distance: float | None
    status: str
    arrival_day: int | None = None
    departure_day: int | None = None
    db_id: int | None = None
    sync_op: SyncOp = SyncOp.ADD


@dataclass
class GtfsFeed:
    """Parsed contents of a single operator GTFS zip."""

    operator_id: str
    last_updated_date: datetime
    files: dict[str, list[dict[str, str]]]
