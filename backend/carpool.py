"""
Production carpool service.

Architecture: a carpool ride is a first-class TransitRoute with a single
TransitTrip.  Once registered it participates in RAPTOR exactly like a train -
no parallel search path, no special-casing in the hot path.

Lifecycle
=========
    POST /api/carpool/offer
        1. Fetch driving polyline from OSRM (origin -> destination).
        2. Detect corridor stops with `_corridor_stops_for_polyline`:
              - perpendicular projection onto the OSRM polyline
              - bbox + spatial grid (only stops near the route are checked)
              - all on-route GTFS stops within the buffer (no thinning by default)
        3. Build a full timetable from OSRM leg-durations (one HTTP call).
        4. Inject as a Route+Trip via RaptorRouter.add_ride (incremental).
        5. Persist to JSON so it survives restarts.

    DELETE /api/carpool/rides/{ride_id}
        Removes from router indexes and from disk.

Everything else (boarding optimisation, transfer feasibility, deduplication,
target pruning) happens for free inside RAPTOR.
"""

from __future__ import annotations

import asyncio
import json
import math
import os
import time
import uuid
from dataclasses import dataclass, asdict, field
from datetime import date
from pathlib import Path
from typing import Iterable, List, Optional, Tuple

from config import CONFIG

# Seat capacity is AZ3's business, not the router's. AZ3 never sends a seat
# count when it registers a flex route, and it never calls the seats endpoint
# either — it tracks bookings in its own database. RAPTOR only needs a non-zero
# number so a ride it was told about stays routable; the seat plumbing below
# exists for the standalone Raptor frontend, which does manage its own rides.
# This replaced a CARPOOL_DEFAULT_SEATS env var: a deployment-level knob for a
# value the deployment has no opinion about was just another thing to get wrong.
DEFAULT_SEATS = 4
from osrm_client import driving_client, haversine_km, OSRMUnavailableError
from raptor_engine import RaptorRouter, build_spatial_grid


# --------------------------------------------------------------------------- #
# Data model
# --------------------------------------------------------------------------- #
@dataclass
class CarpoolRide:
    ride_id: str
    route_id: str
    trip_id: str
    route_name: str
    origin_stop_id: str
    destination_stop_id: str
    stop_ids: List[str]
    departure_times: List[int]   # seconds since midnight, per stop
    arrival_times: List[int]
    total_seats: int
    available_seats: int
    shape_id: str
    shape_coords: List[Tuple[float, float]] = field(default_factory=list)
    created_at: float = field(default_factory=time.time)
    status: str = "active"  # 'active' | 'cancelled' | 'full'
    # Set when the ride was registered by an external system (e.g. AZ3 flex
    # routes) instead of built here from origin/destination. Used to make
    # upsert/delete idempotent from the caller's own primary key.
    external_id: Optional[str] = None
    source: str = "raptor"  # 'raptor' | 'external'
    # The ride's own service date (YYYY-MM-DD) for external rides. Their times
    # are seconds from THAT midnight (past 86400 after midnight); the router
    # gets them moved onto the loaded day (see CarpoolService._place).
    service_date: Optional[str] = None

    def to_public(self, stops_cache) -> dict:
        def fmt(s):
            s = int(s)
            return f"{(s // 3600) % 24:02d}:{(s // 60) % 60:02d}:{s % 60:02d}"
        return {
            "ride_id": self.ride_id,
            "route_id": self.route_id,
            "trip_id": self.trip_id,
            "route_name": self.route_name,
            "status": self.status,
            "total_seats": self.total_seats,
            "available_seats": self.available_seats,
            "origin": {"stop_id": self.origin_stop_id,
                       "name": stops_cache[self.origin_stop_id].name if self.origin_stop_id in stops_cache else self.origin_stop_id},
            "destination": {"stop_id": self.destination_stop_id,
                            "name": stops_cache[self.destination_stop_id].name if self.destination_stop_id in stops_cache else self.destination_stop_id},
            "start_time": fmt(self.departure_times[0]) if self.departure_times else None,
            "end_time": fmt(self.arrival_times[-1]) if self.arrival_times else None,
            "stops": [
                {
                    "stop_id": sid,
                    "name": stops_cache[sid].name if sid in stops_cache else sid,
                    "lat": stops_cache[sid].lat if sid in stops_cache else None,
                    "lon": stops_cache[sid].lon if sid in stops_cache else None,
                    "departure": fmt(self.departure_times[i]) if i < len(self.departure_times) else None,
                    "arrival":   fmt(self.arrival_times[i])   if i < len(self.arrival_times) else None,
                }
                for i, sid in enumerate(self.stop_ids)
            ],
            "stop_markers": [
                {"stop_id": sid,
                 "name": stops_cache[sid].name if sid in stops_cache else sid,
                 "lat": stops_cache[sid].lat if sid in stops_cache else None,
                 "lon": stops_cache[sid].lon if sid in stops_cache else None}
                for sid in self.stop_ids
            ],
            "shape": [[lat, lon] for lat, lon in self.shape_coords],
        }


# --------------------------------------------------------------------------- #
# Corridor detector
# --------------------------------------------------------------------------- #
def _segment_length_km(p1, p2):
    return haversine_km(p1[1], p1[0], p2[1], p2[0])


def _project_stop_to_segment(stop_lat, stop_lon, lon1, lat1, lon2, lat2):
    """
    Project (stop_lat, stop_lon) onto segment ((lon1,lat1) -> (lon2,lat2)) in
    a metric-equivalent local plane (scale lon by cos(lat)).
    Returns (t, proj_lat, proj_lon, perp_m).
    """
    cos_lat = math.cos(math.radians((lat1 + lat2) * 0.5))
    dlon = (lon2 - lon1) * cos_lat
    dlat = (lat2 - lat1)
    seg_sq = dlon * dlon + dlat * dlat
    if seg_sq < 1e-18:
        return 0.0, lat1, lon1, haversine_km(stop_lat, stop_lon, lat1, lon1) * 1000.0
    px = (stop_lon - lon1) * cos_lat
    py = (stop_lat - lat1)
    t = max(0.0, min(1.0, (px * dlon + py * dlat) / seg_sq))
    proj_lon = lon1 + t * (lon2 - lon1)
    proj_lat = lat1 + t * (lat2 - lat1)
    perp_m = haversine_km(stop_lat, stop_lon, proj_lat, proj_lon) * 1000.0
    return t, proj_lat, proj_lon, perp_m


def _corridor_stops_for_polyline(
    polyline_lonlat: List[Tuple[float, float]],
    stops_cache: dict,
    buffer_m: float,
    exclude_ids: Iterable[str],
):
    """
    Find every GTFS stop within `buffer_m` of the driving polyline.

    Efficient: spatial grids on both stops and route segments so each stop only
    checks nearby polyline pieces (not all 1000+ OSRM points).  Returns
        [(cum_dist_m, stop_id, perp_m, seg_idx, t), ...]
    sorted by distance along the route.
    """
    if len(polyline_lonlat) < 2:
        return []

    cell_deg = max((buffer_m * 1.5) / 111000.0, 1e-4)
    stop_grid, cell_deg = build_spatial_grid(stops_cache, cell_deg)
    buf_deg = buffer_m / 111000.0

    segments = []
    seg_grid: dict = {}
    cum = 0.0
    for i, (p1, p2) in enumerate(zip(polyline_lonlat, polyline_lonlat[1:])):
        lon1, lat1 = p1
        lon2, lat2 = p2
        seg_m = haversine_km(lat1, lon1, lat2, lon2) * 1000.0
        s_min_lat = min(lat1, lat2) - buf_deg
        s_max_lat = max(lat1, lat2) + buf_deg
        s_min_lon = min(lon1, lon2) - buf_deg
        s_max_lon = max(lon1, lon2) + buf_deg
        seg = (lon1, lat1, lon2, lat2, cum, seg_m, i,
               s_min_lat, s_max_lat, s_min_lon, s_max_lon)
        segments.append(seg)
        gx_lo = int(s_min_lat / cell_deg)
        gx_hi = int(s_max_lat / cell_deg)
        gy_lo = int(s_min_lon / cell_deg)
        gy_hi = int(s_max_lon / cell_deg)
        for gx in range(gx_lo, gx_hi + 1):
            for gy in range(gy_lo, gy_hi + 1):
                seg_grid.setdefault((gx, gy), []).append(seg)
        cum += seg_m

    lats = [p[1] for p in polyline_lonlat]
    lons = [p[0] for p in polyline_lonlat]
    gx_lo = int((min(lats) - buf_deg) / cell_deg)
    gx_hi = int((max(lats) + buf_deg) / cell_deg)
    gy_lo = int((min(lons) - buf_deg) / cell_deg)
    gy_hi = int((max(lons) + buf_deg) / cell_deg)

    excluded = set(exclude_ids)
    best: dict = {}  # stop_id -> (perp_m, cum_dist_m, seg_idx, t)

    for gx in range(gx_lo, gx_hi + 1):
        for gy in range(gy_lo, gy_hi + 1):
            for stop in stop_grid.get((gx, gy), ()):
                sid = stop.stop_id
                if sid in excluded:
                    continue
                slat, slon = stop.lat, stop.lon
                best_perp = float("inf")
                best_cum = 0.0
                best_seg = 0
                best_t = 0.0
                for dx in (-1, 0, 1):
                    for dy in (-1, 0, 1):
                        for (lon1, lat1, lon2, lat2, cum_start, seg_m, seg_idx,
                             s_min_lat, s_max_lat, s_min_lon, s_max_lon) in seg_grid.get((gx + dx, gy + dy), ()):
                            if slat < s_min_lat or slat > s_max_lat or slon < s_min_lon or slon > s_max_lon:
                                continue
                            t, _, _, perp_m = _project_stop_to_segment(
                                slat, slon, lon1, lat1, lon2, lat2)
                            if perp_m < best_perp:
                                best_perp = perp_m
                                best_cum = cum_start + t * seg_m
                                best_seg = seg_idx
                                best_t = t
                if best_perp <= buffer_m:
                    best[sid] = (best_perp, best_cum, best_seg, best_t)

    return sorted(
        ((cum_d, sid, perp_m, seg_idx, t)
         for sid, (perp_m, cum_d, seg_idx, t) in best.items()),
        key=lambda x: x[0],
    )


def _limit_corridor(candidates: list, max_n: int) -> list:
    """Optional cap (max_n > 0). 0 means keep every stop on the route."""
    if max_n <= 0 or len(candidates) <= max_n:
        return candidates
    step = len(candidates) / max_n
    return [candidates[min(int(i * step), len(candidates) - 1)] for i in range(max_n)]


class RideNotOnServiceDay(Exception):
    """A valid external ride the loaded service day cannot use.

    reason: 'ended' (over before the day began) or 'later' (runs on a later
    day). AZ3 re-sends its open carpools every 15 minutes and RAPTOR reloads
    them from PostgreSQL on every memory sync, so a 'later' ride goes live on
    its own day without being kept here.
    """

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


# --------------------------------------------------------------------------- #
# Service
# --------------------------------------------------------------------------- #
class CarpoolService:
    def __init__(self, router: RaptorRouter, persist_path: Optional[str] = None):
        self.router = router
        # The day the router was loaded for; ride times are placed on it.
        self.service_date: date = CONFIG.today_california()
        self.persist_path = persist_path or CONFIG.CARPOOL_PERSIST_PATH
        self.rides: dict[str, CarpoolRide] = {}
        # external_id (e.g. AZ3 flex route id) -> ride_id, for idempotent upsert/delete.
        self._external_index: dict[str, str] = {}
        self._lock = asyncio.Lock()

    async def _refresh_road_geometry(self, ride: CarpoolRide, stops_cache) -> bool:
        """Re-fetch OSRM road polyline for rides saved with straight-line fallback."""
        if len(ride.shape_coords) >= 10:
            return False
        origin = stops_cache.get(ride.origin_stop_id)
        dest = stops_cache.get(ride.destination_stop_id)
        if not origin or not dest:
            return False
        try:
            res = await driving_client().route(
                [(origin.lon, origin.lat), (dest.lon, dest.lat)],
                allow_fallback=False,
            )
            polyline = res["geometry"]
            if len(polyline) < 10:
                return False
            ride.shape_coords = [(lat, lon) for lon, lat in polyline]
            self.router.shapes[ride.shape_id] = list(ride.shape_coords)
            print(f"[carpool] refreshed road geometry for {ride.ride_id}: "
                  f"{len(ride.shape_coords)} points")
            return True
        except Exception as exc:
            print(f"[carpool] geometry refresh failed for {ride.ride_id}: {exc}")
            return False

    def _place(self, service_date: Optional[str], departure_times: List[int],
               arrival_times: List[int]) -> Tuple[List[int], List[int]]:
        """
        Move a ride's times (seconds from midnight of its own service date)
        onto the loaded day: -24 h for yesterday's ride, so a drive that started
        last night is still boardable after midnight, +24 h for tomorrow's.
        Raises RideNotOnServiceDay when the loaded day cannot use the ride.
        Rides without a service date are taken as the loaded day's.
        """
        if not service_date:
            return list(departure_times), list(arrival_times)
        try:
            ride_day = date.fromisoformat(str(service_date)[:10])
        except ValueError:
            raise ValueError(f"Invalid service_date: {service_date}")
        shift = (ride_day - self.service_date).days * CONFIG.SECONDS_PER_DAY
        deps = [int(t) + shift for t in departure_times]
        arrs = [int(t) + shift for t in arrival_times]
        if max(deps[-1], arrs[-1]) < 0:
            raise RideNotOnServiceDay("ended")
        if min(deps[0], arrs[0]) >= CONFIG.SECONDS_PER_DAY:
            raise RideNotOnServiceDay("later")
        return deps, arrs

    # ---- persistence -------------------------------------------------- #
    async def clear_all(self) -> None:
        """Remove every carpool ride from memory, router, and disk."""
        async with self._lock:
            for ride in list(self.rides.values()):
                if ride.status == "active":
                    self.router.remove_ride(ride.route_id)
            self.rides.clear()
            self._external_index.clear()
            try:
                path = Path(self.persist_path)
                if path.is_file():
                    path.unlink()
            except OSError as exc:
                print(f"[carpool] could not delete persist file: {exc}")
            print("[carpool] cleared all rides (fresh start)")

    async def load(self, stops_cache=None) -> int:
        if not os.path.exists(self.persist_path):
            return 0
        try:
            with open(self.persist_path, encoding="utf-8") as fh:
                data = json.load(fh)
        except Exception as exc:
            print(f"[carpool] failed to read persistence: {exc}")
            return 0

        loaded = 0
        for raw in data.get("rides", []):
            try:
                ride = CarpoolRide(**raw)
                ride.shape_coords = [tuple(c) for c in (ride.shape_coords or [])]
                if ride.status != "active":
                    self.rides[ride.ride_id] = ride
                    continue
                try:
                    deps, arrs = self._place(ride.service_date, ride.departure_times, ride.arrival_times)
                except RideNotOnServiceDay as exc:
                    print(f"[carpool] skip saved ride {ride.ride_id}: not on {self.service_date} ({exc.reason})")
                    continue
                self.router.add_ride(
                    route_id=ride.route_id,
                    trip_id=ride.trip_id,
                    stop_ids=ride.stop_ids,
                    departure_times=deps,
                    arrival_times=arrs,
                    route_name=ride.route_name,
                    agency_id="CARPOOL",
                    shape_id=ride.shape_id,
                    shape_coords=ride.shape_coords,
                )
                self.rides[ride.ride_id] = ride
                if ride.external_id:
                    self._external_index[ride.external_id] = ride.ride_id
                loaded += 1
                if stops_cache and ride.source != "external":
                    if await self._refresh_road_geometry(ride, stops_cache):
                        self._persist()
            except Exception as exc:
                print(f"[carpool] skip ride {raw.get('ride_id')}: {exc}")
        print(f"[carpool] loaded {loaded} active ride(s) from disk")
        return loaded

    def _persist(self) -> None:
        payload = {"rides": [asdict(r) for r in self.rides.values()]}
        tmp = self.persist_path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, indent=2)
        os.replace(tmp, self.persist_path)

    # ---- public API --------------------------------------------------- #
    def list_rides(self, stops_cache) -> list:
        return [
            r.to_public(stops_cache)
            for r in self.rides.values()
            if r.status == "active"
        ]

    async def cancel_ride(self, ride_id: str) -> bool:
        async with self._lock:
            ride = self.rides.get(ride_id)
            if ride is None:
                return False
            self.router.remove_ride(ride.route_id)
            ride.status = "cancelled"
            self._persist()
            return True

    async def offer_ride(
        self,
        origin_stop_id: str,
        destination_stop_id: str,
        departure_seconds: int,
        seats: Optional[int] = None,
        buffer_m: Optional[float] = None,
        max_corridor_stops: Optional[int] = None,
    ) -> CarpoolRide:
        """
        Build and register a brand-new ride. Raises ValueError on invalid input.
        """
        if not CONFIG.CARPOOL_ENABLED:
            raise ValueError("Carpool feature disabled")
        if origin_stop_id == destination_stop_id:
            raise ValueError("Origin and destination must differ")

        stops_cache = self.router.stops
        if origin_stop_id not in stops_cache or destination_stop_id not in stops_cache:
            raise ValueError("Unknown origin or destination stop id")

        seats = seats or DEFAULT_SEATS
        buf = buffer_m if buffer_m is not None else CONFIG.CARPOOL_CORRIDOR_BUFFER_M
        # 0 = unlimited (all on-route stops).  Avoid `x or default` — 0 is valid.
        if max_corridor_stops is not None:
            stop_cap = max_corridor_stops
        else:
            stop_cap = CONFIG.CARPOOL_MAX_CORRIDOR_STOPS

        origin = stops_cache[origin_stop_id]
        dest = stops_cache[destination_stop_id]

        # 1) OSRM driving route: real shortest road path origin -> destination.
        #    `overview=full` returns hundreds of points that follow streets —
        #    never a straight line.  Fallback is disabled for carpool creation.
        driving = driving_client()
        try:
            route_res = await driving.route(
                [(origin.lon, origin.lat), (dest.lon, dest.lat)],
                with_annotations=True,
                allow_fallback=False,
            )
        except OSRMUnavailableError as exc:
            raise ValueError(str(exc)) from exc

        polyline = route_res["geometry"]
        if len(polyline) < 3:
            raise ValueError(
                "OSRM returned insufficient road geometry. "
                "Check that the driving OSRM container is running on port 5000."
            )
        print(f"[carpool] OSRM road route: {len(polyline)} points, "
              f"{route_res['distance_m']:.0f}m, {route_res['duration_s']:.0f}s")
        total_dur = route_res.get("duration_s", 0.0)
        node_durations = route_res.get("node_durations") or []

        # Cumulative driving seconds at each polyline node.
        cum_time = [0.0]
        for d in node_durations:
            cum_time.append(cum_time[-1] + d)
        have_node_times = len(node_durations) == max(0, len(polyline) - 1) and cum_time[-1] > 0
        if not have_node_times and total_dur <= 0:
            # Last-resort fallback duration from straight-line distance.
            total_dur = (haversine_km(origin.lat, origin.lon, dest.lat, dest.lon)
                         * 1000.0) / ((CONFIG.CARPOOL_FALLBACK_KMH * 1000.0) / 3600.0)

        # Total polyline length (for distance-proportional time fallback).
        total_dist = 0.0
        seg_len = []
        for (lon1, lat1), (lon2, lat2) in zip(polyline, polyline[1:]):
            d = haversine_km(lat1, lon1, lat2, lon2) * 1000.0
            seg_len.append(d)
            total_dist += d

        def time_offset(seg_idx: int, t: float, cum_d: float) -> float:
            """Seconds from origin to a point at fraction t of segment seg_idx."""
            if have_node_times and seg_idx < len(node_durations):
                return cum_time[seg_idx] + t * node_durations[seg_idx]
            if total_dist > 0:
                return (cum_d / total_dist) * total_dur
            return 0.0

        # 2) Corridor candidates projected onto the shortest path.
        cands = _corridor_stops_for_polyline(
            polyline_lonlat=[(lon, lat) for lon, lat in polyline],
            stops_cache=stops_cache,
            buffer_m=buf,
            exclude_ids=(origin_stop_id, destination_stop_id),
        )
        # All GTFS stops along the road (stop_cap=0) unless explicitly capped.
        if stop_cap > 0:
            corridor = _limit_corridor(cands, max(0, stop_cap - 2))
        else:
            corridor = cands
        print(f"[carpool] corridor: {len(corridor)} stops on route "
              f"({len(cands)} within {buf:.0f}m buffer, cap={stop_cap or 'none'})")

        # 3) Timetable: pass-through times from OSRM offsets (driver does not
        #    physically stop at every GTFS pole — only when a passenger boards).
        all_stop_ids = [origin_stop_id]
        offsets = [0.0]
        for cum_d, sid, _perp, seg_idx, t in corridor:
            all_stop_ids.append(sid)
            offsets.append(time_offset(seg_idx, t, cum_d))
        all_stop_ids.append(destination_stop_id)
        offsets.append(total_dur if total_dur > 0 else (cum_time[-1] if have_node_times else 0.0))

        # Enforce monotonic non-decreasing offsets (projection can jitter).
        for i in range(1, len(offsets)):
            if offsets[i] < offsets[i - 1]:
                offsets[i] = offsets[i - 1]

        arrival_times = []
        departure_times = []
        for off in offsets:
            t = departure_seconds + int(round(off))
            arrival_times.append(t)
            departure_times.append(t)

        # 4) Register in the router (no full rebuild).
        ride_id = f"cp-{uuid.uuid4().hex[:8]}"
        route_id = f"CARPOOL:{ride_id}:p0"
        trip_id = f"CARPOOL:{ride_id}:t0"
        shape_id = f"CARPOOL:{ride_id}"
        shape_coords = [(lat, lon) for lon, lat in polyline]
        route_name = f"Carpool {ride_id[-4:].upper()}"

        async with self._lock:
            self.router.add_ride(
                route_id=route_id,
                trip_id=trip_id,
                stop_ids=all_stop_ids,
                departure_times=departure_times,
                arrival_times=arrival_times,
                route_name=route_name,
                agency_id="CARPOOL",
                shape_id=shape_id,
                shape_coords=shape_coords,
            )
            ride = CarpoolRide(
                ride_id=ride_id,
                route_id=route_id,
                trip_id=trip_id,
                route_name=route_name,
                origin_stop_id=origin_stop_id,
                destination_stop_id=destination_stop_id,
                stop_ids=all_stop_ids,
                departure_times=departure_times,
                arrival_times=arrival_times,
                total_seats=seats,
                available_seats=seats,
                shape_id=shape_id,
                shape_coords=shape_coords,
            )
            self.rides[ride_id] = ride
            self._persist()
        return ride

    async def register_external_ride(
        self,
        external_id: str,
        route_name: str,
        stop_ids: List[str],
        departure_times: List[int],
        arrival_times: List[int],
        seats: Optional[int] = None,
        shape_coords: Optional[List[Tuple[float, float]]] = None,
        service_date: Optional[str] = None,
    ) -> CarpoolRide:
        """
        Register/replace a ride whose stops and timetable were already computed
        by an external system (AZ3 flex routes). Times are seconds from midnight
        of `service_date` (the ride's own day; past 86400 after midnight) and
        are placed on the loaded day; RideNotOnServiceDay is raised, after any
        earlier registration is dropped, when the loaded day cannot use it. Unlike `offer_ride`, no OSRM
        call or corridor detection happens here — the caller supplies the full
        stop sequence and timetable. Upsert is keyed on `external_id`, so
        calling this again for the same flex route (e.g. after Raptor's memory
        sync wiped in-memory state) safely replaces the old registration.
        """
        if not CONFIG.CARPOOL_ENABLED:
            raise ValueError("Carpool feature disabled")
        if not external_id:
            raise ValueError("external_id is required")
        if len(stop_ids) < 2:
            raise ValueError("Need at least 2 stops")
        if not (len(stop_ids) == len(departure_times) == len(arrival_times)):
            raise ValueError("stop_ids/departure_times/arrival_times length mismatch")

        stops_cache = self.router.stops
        for sid in stop_ids:
            if sid not in stops_cache:
                raise ValueError(f"Unknown stop id: {sid}")

        seats = seats if seats is not None else DEFAULT_SEATS
        coords = list(shape_coords or [])

        async with self._lock:
            existing_ride_id = self._external_index.get(external_id)
            if existing_ride_id is not None:
                old = self.rides.get(existing_ride_id)
                if old is not None and old.status == "active":
                    self.router.remove_ride(old.route_id)
                self.rides.pop(existing_ride_id, None)

            try:
                router_deps, router_arrs = self._place(service_date, departure_times, arrival_times)
            except RideNotOnServiceDay:
                if existing_ride_id is not None:
                    self._external_index.pop(external_id, None)
                    self._persist()
                raise

            ride_id = f"ext-{external_id}"
            route_id = f"CARPOOL:{ride_id}:p0"
            trip_id = f"CARPOOL:{ride_id}:t0"
            shape_id = f"CARPOOL:{ride_id}"

            self.router.add_ride(
                route_id=route_id,
                trip_id=trip_id,
                stop_ids=stop_ids,
                departure_times=router_deps,
                arrival_times=router_arrs,
                route_name=route_name,
                agency_id="CARPOOL",
                shape_id=shape_id,
                shape_coords=coords,
            )
            ride = CarpoolRide(
                ride_id=ride_id,
                route_id=route_id,
                trip_id=trip_id,
                route_name=route_name,
                origin_stop_id=stop_ids[0],
                destination_stop_id=stop_ids[-1],
                stop_ids=list(stop_ids),
                departure_times=list(departure_times),
                arrival_times=list(arrival_times),
                total_seats=seats,
                available_seats=seats,
                shape_id=shape_id,
                shape_coords=coords,
                external_id=external_id,
                source="external",
                service_date=str(service_date)[:10] if service_date else None,
            )
            self.rides[ride_id] = ride
            self._external_index[external_id] = ride_id
            self._persist()
            return ride

    async def cancel_external_ride(self, external_id: str) -> bool:
        """Remove a previously-registered external ride by the caller's own id."""
        async with self._lock:
            ride_id = self._external_index.get(external_id)
            if ride_id is None:
                return False
            ride = self.rides.get(ride_id)
            if ride is None:
                self._external_index.pop(external_id, None)
                return False
            if ride.status == "active":
                self.router.remove_ride(ride.route_id)
            ride.status = "cancelled"
            self._external_index.pop(external_id, None)
            self._persist()
            return True

    async def update_seats(self, ride_id: str, delta: int) -> Optional[CarpoolRide]:
        """
        Decrement (delta<0) or restore (delta>0) seats; if it reaches 0 the ride
        is yanked from the routing indexes immediately (boarding pruning).
        """
        async with self._lock:
            ride = self.rides.get(ride_id)
            if ride is None:
                return None
            ride.available_seats = max(0, ride.available_seats + delta)
            if ride.available_seats == 0 and ride.status == "active":
                self.router.remove_ride(ride.route_id)
                ride.status = "full"
            elif ride.available_seats > 0 and ride.status == "full":
                try:
                    deps, arrs = self._place(ride.service_date, ride.departure_times, ride.arrival_times)
                except RideNotOnServiceDay:
                    self._persist()
                    return ride
                self.router.add_ride(
                    route_id=ride.route_id,
                    trip_id=ride.trip_id,
                    stop_ids=ride.stop_ids,
                    departure_times=deps,
                    arrival_times=arrs,
                    route_name=ride.route_name,
                    agency_id="CARPOOL",
                    shape_id=ride.shape_id,
                    shape_coords=ride.shape_coords,
                )
                ride.status = "active"
            self._persist()
            return ride
