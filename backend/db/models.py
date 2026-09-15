"""
ORM models for RAPTOR GTFS persistence.

Schema mirrors AZ3 Smart Transportation patterns:
  * agency_nodes.id  — globally unique stop identifier (auto-increment integer)
  * agency_node_id   — GTFS stop_id within an operator
  * agency_account_id — 511.org operator code (CE, BA, AC, …)

Raw GTFS calendar tables (gtfs_calendars / gtfs_calendar_dates) are kept for
RAPTOR service-day filtering without requiring AZ3's calendar-service transform.
"""

from __future__ import annotations

from datetime import date, datetime, time

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    Time,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from db.base import Base


class SystemNode(Base):
    """Merged transit location — groups agency stops that represent the same place."""

    __tablename__ = "system_nodes"
    __table_args__ = (
        Index("idx_system_nodes_lat_lng", "latitude", "longitude"),
    )

    system_node_id: Mapped[str] = mapped_column(Text, primary_key=True)
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    n2n_calculated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    child_agency_nodes: Mapped[list["AgencyNode"]] = relationship(
        back_populates="system_parent_node", foreign_keys="AgencyNode.system_parent_node_id"
    )


class AgencyAccount(Base):
    __tablename__ = "agency_accounts"

    agency_account_id: Mapped[str] = mapped_column(Text, primary_key=True)
    agency_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    phone_number: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_updated_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    is_gtfs: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_out_of_service: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    agency_nodes: Mapped[list["AgencyNode"]] = relationship(back_populates="agency_account")
    gtfs_calendars: Mapped[list["GtfsCalendar"]] = relationship(back_populates="agency_account")

    # `routes`, `shapes` and `calendar_services` are deliberately absent. Those
    # three tables are keyed by `account_id` (-> accounts), not by the 511
    # operator code, so they cannot be collections of an AgencyAccount — the
    # models used to declare an `agency_account_id` column that does not exist,
    # which made every ORM query against them fail with UndefinedColumn.


class Account(Base):
    """
    AZ3's internal account row. Only needed because `zones` is scoped by
    `account_id` rather than by the 511 operator code, so resolving a stop's
    fare zone means going through here.
    """

    __tablename__ = "accounts"

    account_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    agency_account_id: Mapped[str | None] = mapped_column(Text, nullable=True)


class Zone(Base):
    """
    A fare zone.

    Since AZ3 migration 20260914120000 the primary key is a surrogate `id` and
    the feed's own `zone_id` is unique only within an account — two agencies may
    both use zone "1". Read `zone_id` for the GTFS value; join on `id`.
    """

    __tablename__ = "zones"
    __table_args__ = (
        UniqueConstraint("zone_id", "account_id", name="unique_zones_zoneId_accountId"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    zone_id: Mapped[str] = mapped_column(Text, nullable=False)
    zone_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    account_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("accounts.account_id", ondelete="CASCADE"), nullable=False
    )


class AgencyNode(Base):
    """
    Transit stop / station node.

    The integer ``id`` column is the globally unique stop identifier used by
    RAPTOR (equivalent to AZ3 agency_nodes.id).
    """

    __tablename__ = "agency_nodes"
    __table_args__ = (
        UniqueConstraint("agency_node_id", "agency_account_id", name="uq_agency_nodes_gtfs_id"),
        Index("idx_agency_nodes_account", "agency_account_id"),
        Index("idx_agency_nodes_lat_lng", "latitude", "longitude"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    agency_node_id: Mapped[str] = mapped_column(Text, nullable=False)
    agency_account_id: Mapped[str] = mapped_column(
        Text, ForeignKey("agency_accounts.agency_account_id", ondelete="CASCADE"), nullable=False
    )
    agency_node_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    agency_node_type: Mapped[str] = mapped_column(Text, nullable=False, default="STOP(AGENCY)")
    agency_parent_node_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("agency_nodes.id", ondelete="CASCADE"), nullable=True
    )
    # The surrogate zones.id, NOT the GTFS zone_id.
    #
    # AZ3 migration 20260914120000 made `zones` agency-scoped: its primary key
    # is now a surrogate `id` and the feed's own `zone_id` is unique only per
    # account, so it can no longer carry a foreign key. The stop's GTFS zone_id
    # is reached through `zone` (see `zone_gtfs_id`), which is what the sync hash
    # compares — that value must stay the feed's string, or every stop with a
    # zone reports as modified against the AZ3 backend's hash of the same row.
    zone_ref: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("zones.id", ondelete="RESTRICT"), nullable=True
    )
    system_parent_node_id: Mapped[str | None] = mapped_column(
        Text, ForeignKey("system_nodes.system_node_id", ondelete="SET NULL"), nullable=True
    )
    is_out_of_service: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    zone: Mapped["Zone | None"] = relationship(foreign_keys=[zone_ref], lazy="joined")

    @property
    def zone_gtfs_id(self) -> str | None:
        """The feed's own zone_id, or None. What hashing and export need."""
        return self.zone.zone_id if self.zone else None

    agency_account: Mapped["AgencyAccount"] = relationship(back_populates="agency_nodes")
    parent_node: Mapped["AgencyNode | None"] = relationship(
        remote_side="AgencyNode.id", foreign_keys=[agency_parent_node_id]
    )
    system_parent_node: Mapped["SystemNode | None"] = relationship(
        back_populates="child_agency_nodes", foreign_keys=[system_parent_node_id]
    )
    trip_nodes: Mapped[list["TripNode"]] = relationship(back_populates="agency_node")


class Route(Base):
    __tablename__ = "routes"
    __table_args__ = (
        UniqueConstraint("route_id", "account_id", name="unique_routes_routeId_accountId"),
        Index("idx_routes_account", "account_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    route_id: Mapped[str] = mapped_column(Text, nullable=False)
    # Scoped by `account_id` (-> accounts), not by the 511 operator code. Note a
    # FLEXIBLE_CAR_ROUTE belongs to a PATRON's account, which has no agency at
    # all — another reason this cannot key on agency_account_id.
    account_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("accounts.account_id", ondelete="CASCADE"), nullable=False
    )
    route_short_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    route_long_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    route_description: Mapped[str | None] = mapped_column(Text, nullable=True)
    route_color: Mapped[str | None] = mapped_column(Text, nullable=True)
    route_type: Mapped[str] = mapped_column(Text, nullable=False, default="BUS(LONG)")
    is_out_of_service: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    trips: Mapped[list["Trip"]] = relationship(back_populates="route", cascade="all, delete-orphan")


class CalendarService(Base):
    """Service calendar bucket (maps to GTFS service_id)."""

    __tablename__ = "calendar_services"
    __table_args__ = (
        UniqueConstraint(
            "calendar_service_id", "account_id",
            name="unique_calendarServices_calendarServiceId_accountId"
        ),
    )

    service_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    calendar_service_id: Mapped[str] = mapped_column(String(255), nullable=False)
    # Scoped by `account_id` (-> accounts), not by the 511 operator code. The
    # feed's own id is unique per account, so two agencies may each have a
    # calendar called "WEEKEND" — which is why anything deleting one must key on
    # the surrogate `service_id`.
    account_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("accounts.account_id", ondelete="CASCADE"), nullable=False
    )
    service_description: Mapped[str | None] = mapped_column(Text, nullable=True)

    trips: Mapped[list["Trip"]] = relationship(back_populates="calendar_service")


class GtfsCalendar(Base):
    """Raw GTFS calendar.txt row — used by RAPTOR for weekday service filtering."""

    __tablename__ = "gtfs_calendars"
    __table_args__ = (
        UniqueConstraint("agency_account_id", "service_id", name="uq_gtfs_calendars"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    agency_account_id: Mapped[str] = mapped_column(
        Text, ForeignKey("agency_accounts.agency_account_id", ondelete="CASCADE"), nullable=False
    )
    service_id: Mapped[str] = mapped_column(Text, nullable=False)
    monday: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    tuesday: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    wednesday: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    thursday: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    friday: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    saturday: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    sunday: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)

    agency_account: Mapped["AgencyAccount"] = relationship(back_populates="gtfs_calendars")


class GtfsCalendarDate(Base):
    """Raw GTFS calendar_dates.txt exception row."""

    __tablename__ = "gtfs_calendar_dates"
    __table_args__ = (
        UniqueConstraint("agency_account_id", "service_id", "service_date", name="uq_gtfs_calendar_dates"),
        Index("idx_gtfs_calendar_dates_date", "service_date"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    agency_account_id: Mapped[str] = mapped_column(
        Text, ForeignKey("agency_accounts.agency_account_id", ondelete="CASCADE"), nullable=False
    )
    service_id: Mapped[str] = mapped_column(Text, nullable=False)
    service_date: Mapped[date] = mapped_column(Date, nullable=False)
    exception_type: Mapped[int] = mapped_column(SmallInteger, nullable=False)


class Shape(Base):
    __tablename__ = "shapes"
    __table_args__ = (
        UniqueConstraint("shape_id", "account_id", name="unique_shapes_shapeId_accountId"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    shape_id: Mapped[str] = mapped_column(Text, nullable=False)
    # Scoped by `account_id` (-> accounts), not by the 511 operator code.
    account_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("accounts.account_id", ondelete="CASCADE"), nullable=False
    )

    shape_points: Mapped[list["ShapePoint"]] = relationship(
        back_populates="shape", cascade="all, delete-orphan", order_by="ShapePoint.sequence"
    )
    trips: Mapped[list["Trip"]] = relationship(back_populates="shape")


class ShapePoint(Base):
    __tablename__ = "shape_points"
    __table_args__ = (Index("idx_shape_points_shape_seq", "shape_id", "sequence"),)

    shape_point_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    shape_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("shapes.id", ondelete="CASCADE"), nullable=False
    )
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    sequence: Mapped[int] = mapped_column(Integer, nullable=False)
    distance_travelled: Mapped[float | None] = mapped_column(Float, nullable=True)

    shape: Mapped["Shape"] = relationship(back_populates="shape_points")


class Trip(Base):
    __tablename__ = "trips"
    __table_args__ = (
        UniqueConstraint("trip_id", "route_id", name="uq_trips_gtfs_id"),
        Index("idx_trips_route", "route_id"),
        Index("idx_trips_service", "service_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trip_id: Mapped[str] = mapped_column(Text, nullable=False)
    trip_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    departure_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    head_sign: Mapped[str | None] = mapped_column(Text, nullable=True)
    direction: Mapped[str | None] = mapped_column(Text, nullable=True)
    route_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("routes.id", ondelete="CASCADE"), nullable=False
    )
    service_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("calendar_services.service_id", ondelete="RESTRICT"), nullable=True
    )
    shape_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("shapes.id", ondelete="SET NULL"), nullable=True
    )
    origin_node_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("agency_nodes.id", ondelete="RESTRICT"), nullable=True
    )
    destination_node_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("agency_nodes.id", ondelete="RESTRICT"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="NEW")
    fixed_trip: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    route: Mapped["Route"] = relationship(back_populates="trips")
    calendar_service: Mapped["CalendarService | None"] = relationship(back_populates="trips")
    shape: Mapped["Shape | None"] = relationship(back_populates="trips")
    origin_node: Mapped["AgencyNode | None"] = relationship(foreign_keys=[origin_node_id])
    destination_node: Mapped["AgencyNode | None"] = relationship(foreign_keys=[destination_node_id])
    trip_nodes: Mapped[list["TripNode"]] = relationship(
        back_populates="trip", cascade="all, delete-orphan", order_by="TripNode.rank"
    )


class TripNode(Base):
    __tablename__ = "trip_nodes"
    __table_args__ = (
        UniqueConstraint("trip_id", "rank", name="uq_trip_nodes_trip_rank"),
        Index("idx_trip_nodes_agency_node", "agency_node_id"),
    )

    trip_node_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trip_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("trips.id", ondelete="CASCADE"), nullable=False
    )
    agency_node_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("agency_nodes.id", ondelete="RESTRICT"), nullable=True
    )
    rank: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    arrival_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    departure_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    cum_distance: Mapped[float | None] = mapped_column(Float, nullable=True)
    cum_time: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="SCHEDULED")
    arrival_day: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    departure_day: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)

    trip: Mapped["Trip"] = relationship(back_populates="trip_nodes")
    agency_node: Mapped["AgencyNode | None"] = relationship(back_populates="trip_nodes")
