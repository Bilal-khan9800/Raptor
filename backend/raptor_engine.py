"""
High-performance in-memory RAPTOR / Range-RAPTOR transit router.

Key properties:
  * Range RAPTOR: a single incremental sweep over all departures in the window,
    replacing up to 100 independent full RAPTOR runs spread across a process pool.
  * Zero database / IPC on the hot path. All GTFS lives in compact in-memory
    indexes (stop -> routes, route -> ordered stops, route/pos -> sorted trips).
  * Service-day filtering (calendar.txt + calendar_dates.txt) with weekday-aware
    auto-snap for stale feeds.
  * Multi-source seeding: walk from an arbitrary lat/lon (an address pin) to
    K nearest stops in one RAPTOR pass instead of K independent searches.
  * Early Pruning (Rohovyi/Abuaisha/Walsh, WCTR 2026): footpaths are pre-sorted
    by duration and relaxation terminates as soon as a candidate cannot beat the
    best-known target arrival. Up to ~57% reduction on dense transfer graphs.
  * Array-indexed labels: stops are reassigned dense integer ids and arrival /
    best / parent live in plain lists. Lookups are O(1) without hashing strings.
  * Single process: no per-worker duplication of the (multi-GB) GTFS data.

All tunables come from `config.CONFIG`.
"""

from __future__ import annotations

import csv
import math
import os
from bisect import bisect_left, bisect_right
from collections import defaultdict, OrderedDict
from datetime import date, datetime, timedelta
from typing import Dict, Iterable, List, Optional, Tuple

from config import CALIF_TZ, CONFIG

INF = float("inf")


# --------------------------------------------------------------------------- #
# Data model (slotted for memory efficiency)
# --------------------------------------------------------------------------- #
class TransitStop:
    __slots__ = ("stop_id", "name", "lat", "lon", "agency_id", "system_node_id",
                 "footpaths", "idx", "rider_transit_time_sec")

    def __init__(self, stop_id, name, lat, lon, agency_id, system_node_id=None,
                 rider_transit_time_sec: int = 0):
        self.stop_id = stop_id
        self.name = name
        self.lat = lat
        self.lon = lon
        self.agency_id = agency_id
        self.system_node_id = system_node_id
        # Sorted by walk_seconds (ascending) so Early Pruning can break out fast.
        self.footpaths: List[Tuple[str, int]] = []  # (to_stop_id, walk_seconds)
        self.idx: int = -1  # dense integer id, assigned in RaptorRouter.__init__
        # Seconds a rider needs to get from the platform/entrance to actually
        # board a vehicle here, or from alighting to fully exit. Mirrors AZ3's
        # Neo4j `agency_nodes.rider_transit_time` (sourced from node_templates).
        # Defaults to 0 for the GTFS-file loading path (no AZ3 templates there).
        self.rider_transit_time_sec: int = rider_transit_time_sec


class TransitTrip:
    __slots__ = ("trip_id", "route_id", "service_id", "arrival_times",
                 "departure_times", "stop_sequence", "shape_id")

    def __init__(self, trip_id, route_id, service_id):
        self.trip_id = trip_id
        self.route_id = route_id
        self.service_id = service_id
        self.arrival_times: List[int] = []
        self.departure_times: List[int] = []
        self.stop_sequence: List[str] = []
        self.shape_id: Optional[str] = None


class TransitRoute:
    """A RAPTOR "route" = a unique ordered stop pattern."""
    __slots__ = ("route_id", "agency_id", "route_name", "stops", "trips")

    def __init__(self, route_id, agency_id, route_name):
        self.route_id = route_id
        self.agency_id = agency_id
        self.route_name = route_name
        self.stops: List[str] = []
        self.trips: List[str] = []


# --------------------------------------------------------------------------- #
# Geometry helpers
# --------------------------------------------------------------------------- #
def haversine(lat1, lon1, lat2, lon2):
    """Great-circle distance in kilometres."""
    R = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lon = math.radians(lon2 - lon1)
    a = (math.sin(d_lat / 2) ** 2
         + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(d_lon / 2) ** 2)
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def haversine_m(lat1, lon1, lat2, lon2):
    return haversine(lat1, lon1, lat2, lon2) * 1000.0


def _time_to_seconds(value: str) -> int:
    if not value:
        return 0
    parts = value.split(":")
    h = int(parts[0])
    m = int(parts[1]) if len(parts) > 1 else 0
    s = int(parts[2]) if len(parts) > 2 else 0
    return h * 3600 + m * 60 + s


# --------------------------------------------------------------------------- #
# Service-day filtering
# --------------------------------------------------------------------------- #
def _parse_gtfs_date(value: str) -> Optional[date]:
    value = (value or "").strip()
    if len(value) != 8 or not value.isdigit():
        return None
    return date(int(value[:4]), int(value[4:6]), int(value[6:8]))


def _resolve_service_date(op_path: str, target: date) -> date:
    calendar_file = os.path.join(op_path, "calendar.txt")
    if not (CONFIG.AUTO_SNAP_SERVICE_DATE and os.path.exists(calendar_file)):
        return target

    min_start: Optional[date] = None
    max_end: Optional[date] = None
    with open(calendar_file, encoding="utf-8-sig") as fh:
        for row in csv.DictReader(fh):
            s = _parse_gtfs_date(row.get("start_date", ""))
            e = _parse_gtfs_date(row.get("end_date", ""))
            if s and (min_start is None or s < min_start):
                min_start = s
            if e and (max_end is None or e > max_end):
                max_end = e

    if min_start is None or max_end is None:
        return target
    if min_start <= target <= max_end:
        return target

    candidate = max_end
    for _ in range(7):
        if candidate.weekday() == target.weekday() and candidate >= min_start:
            return candidate
        candidate -= timedelta(days=1)
    return max_end


_WEEKDAY_COLUMNS = ("monday", "tuesday", "wednesday", "thursday",
                    "friday", "saturday", "sunday")


def _active_service_ids(op_path: str, target: date) -> Optional[set]:
    calendar_file = os.path.join(op_path, "calendar.txt")
    dates_file = os.path.join(op_path, "calendar_dates.txt")
    if not os.path.exists(calendar_file) and not os.path.exists(dates_file):
        return None

    target_str = target.strftime("%Y%m%d")
    weekday_col = _WEEKDAY_COLUMNS[target.weekday()]
    active: set = set()

    if os.path.exists(calendar_file):
        with open(calendar_file, encoding="utf-8-sig") as fh:
            for row in csv.DictReader(fh):
                start = _parse_gtfs_date(row.get("start_date", ""))
                end = _parse_gtfs_date(row.get("end_date", ""))
                if start and end and start <= target <= end and row.get(weekday_col) == "1":
                    active.add(row["service_id"])

    if os.path.exists(dates_file):
        with open(dates_file, encoding="utf-8-sig") as fh:
            for row in csv.DictReader(fh):
                if row.get("date") != target_str:
                    continue
                sid = row.get("service_id")
                exc = row.get("exception_type")
                if exc == "1":
                    active.add(sid)
                elif exc == "2":
                    active.discard(sid)

    return active


# --------------------------------------------------------------------------- #
# GTFS loading
# --------------------------------------------------------------------------- #
def load_all_data(data_dir: str):
    stops_dict: Dict[str, TransitStop] = {}
    routes_base: Dict[str, dict] = {}
    trips_dict: Dict[str, TransitTrip] = {}
    shapes_dict: Dict[str, list] = {}

    target_base = CONFIG.today_california()

    print(f"[load] GTFS service date (California): {target_base.isoformat()} "
          f"({'explicit override' if CONFIG.SERVICE_DATE else 'today'})")

    for operator in sorted(os.listdir(data_dir)):
        op_path = os.path.join(data_dir, operator)
        if not os.path.isdir(op_path):
            continue

        active_services: Optional[set] = None
        if CONFIG.SERVICE_DAY_FILTER:
            resolved = _resolve_service_date(op_path, target_base)
            active_services = _active_service_ids(op_path, resolved)
            if active_services is not None:
                print(f"[load] {operator}: service date {resolved} -> {len(active_services)} active service(s)")
            if active_services is not None and len(active_services) == 0:
                print(f"[load] {operator}: no active services for {resolved}; keeping all.")
                active_services = None

        _read_stops(op_path, operator, stops_dict)
        _read_routes(op_path, operator, routes_base)
        _read_shapes(op_path, operator, shapes_dict)
        kept_trip_ids = _read_trips(op_path, operator, trips_dict, active_services)
        _read_stop_times(op_path, operator, trips_dict, kept_trip_ids)

    empty = [tid for tid, t in trips_dict.items() if not t.departure_times]
    for tid in empty:
        del trips_dict[tid]

    final_routes = _build_routes_from_patterns(trips_dict, routes_base)
    _compute_footpaths(stops_dict)

    print(f"[load] stops={len(stops_dict)} routes={len(final_routes)} trips={len(trips_dict)}")
    return stops_dict, final_routes, trips_dict, shapes_dict


def _read_stops(op_path, operator, stops_dict):
    path = os.path.join(op_path, "stops.txt")
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8-sig") as fh:
        for row in csv.DictReader(fh):
            try:
                sid = f"{operator}:{row['stop_id']}"
                stops_dict[sid] = TransitStop(
                    sid, row.get("stop_name", sid),
                    float(row["stop_lat"]), float(row["stop_lon"]), operator)
            except (KeyError, ValueError):
                continue


def _read_routes(op_path, operator, routes_base):
    path = os.path.join(op_path, "routes.txt")
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8-sig") as fh:
        for row in csv.DictReader(fh):
            rid = f"{operator}:{row['route_id']}"
            name = row.get("route_short_name") or row.get("route_long_name") or rid
            routes_base[rid] = {"name": name, "agency": operator}


def _read_shapes(op_path, operator, shapes_dict):
    path = os.path.join(op_path, "shapes.txt")
    if not os.path.exists(path):
        return
    temp = defaultdict(list)
    with open(path, encoding="utf-8-sig") as fh:
        for row in csv.DictReader(fh):
            try:
                shape_id = f"{operator}:{row['shape_id']}"
                temp[shape_id].append((
                    float(row["shape_pt_lat"]),
                    float(row["shape_pt_lon"]),
                    int(row["shape_pt_sequence"]),
                ))
            except (KeyError, ValueError):
                continue
    for sid, pts in temp.items():
        pts.sort(key=lambda x: x[2])
        shapes_dict[sid] = [(p[0], p[1]) for p in pts]


def _read_trips(op_path, operator, trips_dict, active_services) -> set:
    path = os.path.join(op_path, "trips.txt")
    kept = set()
    if not os.path.exists(path):
        return kept
    with open(path, encoding="utf-8-sig") as fh:
        for row in csv.DictReader(fh):
            service_id = row.get("service_id")
            if active_services is not None and service_id not in active_services:
                continue
            tid = f"{operator}:{row['trip_id']}"
            trip = TransitTrip(tid, f"{operator}:{row['route_id']}", service_id)
            if row.get("shape_id"):
                trip.shape_id = f"{operator}:{row['shape_id']}"
            trips_dict[tid] = trip
            kept.add(tid)
    return kept


def _read_stop_times(op_path, operator, trips_dict, kept_trip_ids):
    path = os.path.join(op_path, "stop_times.txt")
    if not os.path.exists(path):
        return

    grouped = defaultdict(list)
    with open(path, encoding="utf-8-sig", newline="") as fh:
        reader = csv.reader(fh)
        header = next(reader, None)
        if not header:
            return
        idx = {name: i for i, name in enumerate(header)}
        i_trip = idx.get("trip_id")
        i_arr = idx.get("arrival_time")
        i_dep = idx.get("departure_time")
        i_stop = idx.get("stop_id")
        i_seq = idx.get("stop_sequence")
        if None in (i_trip, i_arr, i_dep, i_stop, i_seq):
            return

        for parts in reader:
            if len(parts) <= i_seq:
                continue
            raw_tid = parts[i_trip]
            tid = f"{operator}:{raw_tid}"
            if tid not in kept_trip_ids:
                continue
            try:
                seq = int(parts[i_seq])
            except ValueError:
                continue
            grouped[tid].append((
                seq,
                f"{operator}:{parts[i_stop]}",
                _time_to_seconds(parts[i_arr]),
                _time_to_seconds(parts[i_dep]),
            ))

    for tid, rows in grouped.items():
        rows.sort(key=lambda r: r[0])
        trip = trips_dict[tid]
        trip.stop_sequence = [r[1] for r in rows]
        trip.arrival_times = [r[2] for r in rows]
        trip.departure_times = [r[3] for r in rows]


def _build_routes_from_patterns(trips_dict, routes_base):
    final_routes: Dict[str, TransitRoute] = {}
    pattern_to_route_id: Dict[Tuple[str, tuple], str] = {}

    for tid, trip in trips_dict.items():
        if not trip.stop_sequence:
            continue
        pattern = tuple(trip.stop_sequence)
        key = (trip.route_id, pattern)
        rid = pattern_to_route_id.get(key)
        if rid is None:
            rid = f"{trip.route_id}:p{len(pattern_to_route_id)}"
            base = routes_base.get(trip.route_id, {"name": "Unknown", "agency": "Unknown"})
            route = TransitRoute(rid, base["agency"], base["name"])
            route.stops = list(pattern)
            final_routes[rid] = route
            pattern_to_route_id[key] = rid
        trip.route_id = rid
        final_routes[rid].trips.append(tid)

    for route in final_routes.values():
        route.trips.sort(key=lambda tid: trips_dict[tid].departure_times[0])
    return final_routes


def build_spatial_grid(stops_dict, cell_size_deg: float):
    """
    Generic geographic grid: returns (grid, cell_size_deg) where grid is a dict
    of {(gx, gy): [TransitStop, ...]}.
    """
    cell_size_deg = max(cell_size_deg, 1e-4)
    grid = defaultdict(list)
    for stop in stops_dict.values():
        grid[(int(stop.lat / cell_size_deg), int(stop.lon / cell_size_deg))].append(stop)
    return grid, cell_size_deg


def _compute_footpaths_from_system_nodes(
    stops_dict: Dict[str, TransitStop],
    system_members: Dict[str, List[str]],
) -> None:
    """
    Build footpaths between every pair of agency stops that share a system node
    (AZ3 / migration-doc behaviour — replaces distance-grid footpaths).
    """
    walk_speed = CONFIG.WALK_SPEED_MPS
    for _sid, member_ids in system_members.items():
        if len(member_ids) < 2:
            continue
        for i, id_a in enumerate(member_ids):
            stop_a = stops_dict.get(id_a)
            if not stop_a:
                continue
            for id_b in member_ids[i + 1:]:
                stop_b = stops_dict.get(id_b)
                if not stop_b:
                    continue
                dist_m = haversine_m(stop_a.lat, stop_a.lon, stop_b.lat, stop_b.lon)
                walk_time = max(1, int(dist_m / walk_speed))
                stop_a.footpaths.append((id_b, walk_time))
                stop_b.footpaths.append((id_a, walk_time))
    for stop in stops_dict.values():
        stop.footpaths.sort(key=lambda x: x[1])


def _compute_footpaths(stops_dict):
    """Build short walking transfers using a spatial grid. Sorted ascending by walk_seconds (Early Pruning prerequisite)."""
    max_dist_km = CONFIG.MAX_WALK_DISTANCE_M / 1000.0
    cell = max(CONFIG.MAX_WALK_DISTANCE_M / 111000.0, 1e-4)
    grid, cell = build_spatial_grid(stops_dict, cell)
    walk_speed = CONFIG.WALK_SPEED_MPS

    for stop in stops_dict.values():
        gx = int(stop.lat / cell)
        gy = int(stop.lon / cell)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for other in grid.get((gx + dx, gy + dy), ()):
                    if other.stop_id == stop.stop_id:
                        continue
                    dist_km = haversine(stop.lat, stop.lon, other.lat, other.lon)
                    if dist_km <= max_dist_km:
                        walk_time = int((dist_km * 1000.0) / walk_speed)
                        stop.footpaths.append((other.stop_id, walk_time))
        # PRE-SORT by walk_seconds — required for the Early Pruning loop break.
        stop.footpaths.sort(key=lambda x: x[1])


# --------------------------------------------------------------------------- #
# Router
# --------------------------------------------------------------------------- #
class RaptorRouter:
    def __init__(self, stops_dict, routes_dict, trips_dict, shapes_dict=None):
        self.stops = stops_dict
        self.routes = routes_dict
        self.trips = trips_dict
        self.shapes = shapes_dict or {}

        print("[router] building acceleration structures...")
        # Assign dense integer ids to every stop -> arrays beat dict hashing on
        # the inner loop. Stays stable for the lifetime of the router; carpool
        # additions extend the mapping (see add_ride).
        self._assign_stop_indices()
        self.stop_to_routes = self._build_stop_to_routes()
        self.route_stop_index = self._build_route_stop_index()
        self.route_pos_trips = self._build_route_pos_trips()
        # Pre-cache integer stop indices per route position so the hot loop
        # never hashes a stop_id string.
        self.route_stop_idx_seq: Dict[str, List[int]] = self._build_route_stop_idx_seq()

        # Spatial grid for fast (lat, lon) -> nearest-stops queries (address mode).
        self._coord_grid_cell_deg = max(
            CONFIG.NEAREST_STOPS_MAX_RADIUS_M / 111000.0, 1e-4
        )
        self._coord_grid, _ = build_spatial_grid(stops_dict, self._coord_grid_cell_deg)

        self._query_cache: "OrderedDict[tuple, tuple]" = OrderedDict()
        print(f"[router] ready. {len(self.stops)} stops, "
              f"{len(self.routes)} routes, {len(self.trips)} trips.")

    # ----- stop indexing ----- #
    def _assign_stop_indices(self):
        self._idx_to_stop_id: List[str] = []
        for sid, stop in self.stops.items():
            stop.idx = len(self._idx_to_stop_id)
            self._idx_to_stop_id.append(sid)

    def _ensure_stop_idx(self, stop_id: str) -> int:
        stop = self.stops.get(stop_id)
        if stop is None:
            raise KeyError(stop_id)
        if stop.idx < 0:
            stop.idx = len(self._idx_to_stop_id)
            self._idx_to_stop_id.append(stop_id)
            # Insert into spatial grid so coordinate searches see new stops.
            gx = int(stop.lat / self._coord_grid_cell_deg)
            gy = int(stop.lon / self._coord_grid_cell_deg)
            self._coord_grid.setdefault((gx, gy), []).append(stop)
        return stop.idx

    @property
    def num_stops(self) -> int:
        return len(self._idx_to_stop_id)

    def stop_id_for_idx(self, idx: int) -> str:
        return self._idx_to_stop_id[idx]

    # ----- index construction ----- #
    def _build_stop_to_routes(self):
        mapping = defaultdict(list)
        for rid, route in self.routes.items():
            for stop_id in route.stops:
                mapping[stop_id].append(rid)
        return dict(mapping)

    def _build_route_stop_index(self):
        return {
            rid: {stop_id: pos for pos, stop_id in enumerate(route.stops)}
            for rid, route in self.routes.items()
        }

    def _build_route_stop_idx_seq(self) -> Dict[str, List[int]]:
        """Map each route to a list of dense stop indices aligned with route.stops."""
        out: Dict[str, List[int]] = {}
        for rid, route in self.routes.items():
            out[rid] = [self._ensure_stop_idx(sid) for sid in route.stops]
        return out

    def _build_route_pos_trips(self):
        cache = {}
        for rid, route in self.routes.items():
            cache[rid] = self._build_route_pos_trips_for(route)
        return cache

    def _build_route_pos_trips_for(self, route):
        per_pos = []
        n_stops = len(route.stops)
        for pos in range(n_stops):
            pairs = []
            for tid in route.trips:
                dep = self.trips[tid].departure_times
                if pos < len(dep):
                    pairs.append((dep[pos], tid))
            pairs.sort(key=lambda x: x[0])
            per_pos.append(([p[0] for p in pairs], [p[1] for p in pairs]))
        return per_pos

    # ----- incremental ride injection (carpool, ad-hoc trips) ----- #
    def add_ride(self, route_id, trip_id, stop_ids, departure_times,
                 arrival_times, route_name, agency_id="CARPOOL",
                 shape_id=None, shape_coords=None):
        if any(sid not in self.stops for sid in stop_ids):
            missing = [sid for sid in stop_ids if sid not in self.stops]
            raise ValueError(f"Unknown stop ids: {missing[:3]}")

        if route_id in self.routes:
            raise ValueError(f"Route already exists: {route_id}")
        if trip_id in self.trips:
            raise ValueError(f"Trip already exists: {trip_id}")

        route = TransitRoute(route_id, agency_id, route_name)
        route.stops = list(stop_ids)
        route.trips = [trip_id]

        trip = TransitTrip(trip_id, route_id, agency_id)
        trip.stop_sequence = list(stop_ids)
        trip.arrival_times = list(arrival_times)
        trip.departure_times = list(departure_times)
        trip.shape_id = shape_id

        self.routes[route_id] = route
        self.trips[trip_id] = trip
        if shape_id and shape_coords:
            self.shapes[shape_id] = list(shape_coords)

        self.route_stop_index[route_id] = {sid: pos for pos, sid in enumerate(stop_ids)}
        self.route_pos_trips[route_id] = self._build_route_pos_trips_for(route)
        self.route_stop_idx_seq[route_id] = [self._ensure_stop_idx(sid) for sid in stop_ids]
        for sid in stop_ids:
            self.stop_to_routes.setdefault(sid, []).append(route_id)

        if self._query_cache:
            self._query_cache.clear()

    def remove_ride(self, route_id) -> bool:
        route = self.routes.pop(route_id, None)
        if route is None:
            return False
        for tid in route.trips:
            self.trips.pop(tid, None)
        self.route_stop_index.pop(route_id, None)
        self.route_pos_trips.pop(route_id, None)
        self.route_stop_idx_seq.pop(route_id, None)
        for sid in route.stops:
            lst = self.stop_to_routes.get(sid)
            if lst:
                self.stop_to_routes[sid] = [r for r in lst if r != route_id]
                if not self.stop_to_routes[sid]:
                    del self.stop_to_routes[sid]
        if self._query_cache:
            self._query_cache.clear()
        return True

    # ----- nearest-stops (address mode) ----- #
    def nearest_stops(self, lat: float, lon: float, k: int,
                      max_radius_m: float) -> List[Tuple[str, float, float]]:
        """
        Return up to k nearest stops to (lat, lon) within max_radius_m,
        sorted by haversine distance ascending.
        Returns [(stop_id, distance_m, walk_seconds), ...].

        Uses provably-correct progressive ring expansion over the spatial
        grid: scans one ring of cells at a time and only stops once we have
        K candidates AND the K-th candidate is provably the K-th closest
        (i.e. inside the already-scanned region). This is fast in dense
        areas (only nearby cells scanned) and still finds far stops in
        sparse areas (rings keep expanding until we hit max_radius_m).
        """
        cell = self._coord_grid_cell_deg
        if cell <= 0:
            return []
        gx = int(lat / cell)
        gy = int(lon / cell)
        cell_m = cell * 111000.0
        max_cells = max(1, int(math.ceil(max_radius_m / cell_m)) + 1)

        seen: set = set()
        candidates: list = []
        walk_speed = CONFIG.WALK_SPEED_MPS or 1.0

        for r in range(0, max_cells + 1):
            if r == 0:
                ring = ((0, 0),)
            else:
                ring = []
                # Only the outer ring at each radius (interior already scanned).
                for dx in range(-r, r + 1):
                    ring.append((dx, -r))
                    ring.append((dx, r))
                for dy in range(-r + 1, r):
                    ring.append((-r, dy))
                    ring.append((r, dy))

            for dx, dy in ring:
                for stop in self._coord_grid.get((gx + dx, gy + dy), ()):
                    if stop.stop_id in seen:
                        continue
                    seen.add(stop.stop_id)
                    d_m = haversine_m(lat, lon, stop.lat, stop.lon)
                    if d_m <= max_radius_m:
                        walk_s = int(d_m / walk_speed)
                        candidates.append((stop.stop_id, d_m, walk_s))

            # Provable stop: any stop in a ring strictly outside r is at
            # haversine distance >= r * cell_m. If our K-th best is closer
            # than that, no further ring can produce a better candidate.
            if len(candidates) >= k:
                candidates.sort(key=lambda x: x[1])
                kth_dist = candidates[k - 1][1]
                if kth_dist <= r * cell_m:
                    return candidates[:k]

        candidates.sort(key=lambda x: x[1])
        return candidates[:k]

    def stops_covering_routes_within(
        self,
        lat: float,
        lon: float,
        max_radius_m: float,
    ) -> List[Tuple[str, float, int]]:
        """
        For every distinct route with at least one stop within ``max_radius_m``
        of (lat, lon), return the CLOSEST such stop.

        Purpose (address-mode seed coverage): guarantee that a direct-route
        journey via a far stop can be discovered without exploding the seed
        count. Using K nearest alone can starve on a dense cluster of stops
        that all serve the same handful of routes, leaving farther routes
        unreachable even if a direct ride exists.

        Returns [(stop_id, dist_m, walk_seconds), ...] sorted by distance.
        Never returns duplicates.
        """
        cell = self._coord_grid_cell_deg
        if cell <= 0 or max_radius_m <= 0:
            return []

        walk_speed = CONFIG.WALK_SPEED_MPS or 1.0
        gx = int(lat / cell)
        gy = int(lon / cell)
        cell_m = cell * 111000.0
        max_cells = max(1, int(math.ceil(max_radius_m / cell_m)) + 1)

        best_per_route: Dict[str, Tuple[str, float, int]] = {}
        seen_stops: set = set()

        for dx in range(-max_cells, max_cells + 1):
            for dy in range(-max_cells, max_cells + 1):
                for stop in self._coord_grid.get((gx + dx, gy + dy), ()):
                    sid = stop.stop_id
                    if sid in seen_stops:
                        continue
                    seen_stops.add(sid)
                    d_m = haversine_m(lat, lon, stop.lat, stop.lon)
                    if d_m > max_radius_m:
                        continue
                    walk_s = int(d_m / walk_speed)
                    for rid in self.stop_to_routes.get(sid, ()):
                        prev = best_per_route.get(rid)
                        if prev is None or d_m < prev[1]:
                            best_per_route[rid] = (sid, d_m, walk_s)

        seen_out: set = set()
        out: List[Tuple[str, float, int]] = []
        for sid, d_m, walk_s in best_per_route.values():
            if sid in seen_out:
                continue
            seen_out.add(sid)
            out.append((sid, d_m, walk_s))
        out.sort(key=lambda x: x[1])
        return out

    def nearest_stops_progressive(self, lat: float, lon: float, k: int,
                                  tiers_m) -> List[Tuple[str, float, float]]:
        """
        Tiered nearest-stop search. Calls nearest_stops() with each tier
        radius in turn and returns the first tier that produces >= k stops.
        If no tier reaches k, returns the largest non-empty result (which
        will be at most max(tiers_m) wide). Lets dense urban queries finish
        in microseconds while still letting rural pins reach distant
        stations on a second / third pass.
        """
        last: List[Tuple[str, float, float]] = []
        for radius in tiers_m:
            result = self.nearest_stops(lat, lon, k, radius)
            if result:
                last = result
            if len(result) >= k:
                return result
        return last

    # ----- public query (single source -> single target) ----- #
    def query_range(self, source_stop_id, target_stop_id,
                    departure_time_seconds=None, window_after=None, window_before=None,
                    min_transfers: int = 0, max_transfers: Optional[int] = None):
        if source_stop_id not in self.stops or target_stop_id not in self.stops:
            return {"journeys": []}

        if departure_time_seconds is None and window_before is None and window_after is None:
            win_start, win_end = CONFIG.window_bounds()
            seed = win_start
            user_requested_dep = None
        elif window_before is not None or window_after is not None:
            dep = (CONFIG.departure_seconds() if departure_time_seconds is None
                   else int(departure_time_seconds))
            before = CONFIG.TIME_WINDOW_BEFORE_SEC if window_before is None else window_before
            after = CONFIG.TIME_WINDOW_AFTER_SEC if window_after is None else window_after
            win_start = dep - before
            win_end = dep + after
            seed = dep
            user_requested_dep = dep
        else:
            win_start, win_end = CONFIG.window_bounds(departure_time_seconds)
            seed = win_start
            user_requested_dep = departure_time_seconds

        cache_key = None
        if CONFIG.QUERY_CACHE_ENABLED:
            cache_key = (source_stop_id, target_stop_id, win_start // 60, win_end // 60)
            hit = self._query_cache.get(cache_key)
            if hit is not None:
                ts, payload = hit
                if (CONFIG.now_seconds() - ts) % CONFIG.SECONDS_PER_DAY < CONFIG.QUERY_CACHE_TTL_SEC:
                    self._query_cache.move_to_end(cache_key)
                    return payload
                del self._query_cache[cache_key]

        # Source seed = source itself + all reachable stops via footpath (walk 0
        # for source, walk_time for neighbours).
        source_seeds: Dict[str, int] = {source_stop_id: 0}
        for to_sid, walk_s in self.stops[source_stop_id].footpaths:
            source_seeds[to_sid] = min(source_seeds.get(to_sid, INF), walk_s)
        target_seeds: Dict[str, int] = {target_stop_id: 0}

        departures = self._collect_departures(
            source_seeds, win_start, win_end, user_requested_dep_sec=user_requested_dep
        )
        if not departures:
            departures = [seed]

        result = self._run_profile(
            source_seeds=source_seeds,
            target_seeds=target_seeds,
            departures=departures,
            win_start=win_start,
            win_end=win_end,
            min_transfers=min_transfers,
            max_transfers=max_transfers,
            user_requested_dep_sec=user_requested_dep,
        )

        if cache_key is not None:
            self._query_cache[cache_key] = (CONFIG.now_seconds(), result)
            self._query_cache.move_to_end(cache_key)
            while len(self._query_cache) > CONFIG.QUERY_CACHE_SIZE:
                self._query_cache.popitem(last=False)
        return result

    # ----- public query (coordinate-based, multi-source seeds) ----- #
    def query_by_coords(self,
                        source_seeds: Dict[str, int],
                        target_seeds: Dict[str, int],
                        departure_time_seconds: Optional[int] = None,
                        window_before: Optional[int] = None,
                        window_after: Optional[int] = None,
                        min_transfers: int = 0,
                        max_transfers: Optional[int] = None,
                        exhaustive: bool = False):
        """
        Coordinate-aware RAPTOR.

        source_seeds: {stop_id: walk_seconds_from_pin_to_stop}
        target_seeds: {stop_id: walk_seconds_from_stop_to_pin}

        Both 'pure-node' (single-entry dict with value 0) and 'pure-address'
        (dict of K nearest stops) seeds funnel through here, so all four cases
        (node->node, node->addr, addr->node, addr->addr) share one code path.

        `exhaustive=True` disables EARLY_STOP_FIRST_JOURNEY for this query, so
        every round is scanned even after a target seed has been reached. The
        long-access fallback needs it: its widened target seeds can put a far
        stop within reach on round 1 via a 77-minute egress walk, and early
        stop would then never scan round 2 — hiding the transfer that actually
        drops the rider at the door 38 minutes sooner.

        Returns the same shape as query_range. The route reconstruction emits
        legs between actual stops; the caller is responsible for prepending /
        appending walking legs from the pin to the first/last stop.
        """
        if not source_seeds or not target_seeds:
            return {"journeys": []}

        # Drop unknown stops defensively.
        source_seeds = {sid: int(w) for sid, w in source_seeds.items() if sid in self.stops}
        target_seeds = {sid: int(w) for sid, w in target_seeds.items() if sid in self.stops}
        if not source_seeds or not target_seeds:
            return {"journeys": []}

        user_requested_dep = None
        if departure_time_seconds is None and window_before is None and window_after is None:
            win_start, win_end = CONFIG.window_bounds()
            seed = win_start
        elif window_before is not None or window_after is not None:
            dep = (CONFIG.departure_seconds() if departure_time_seconds is None
                   else int(departure_time_seconds))
            before = CONFIG.TIME_WINDOW_BEFORE_SEC if window_before is None else int(window_before)
            after = CONFIG.TIME_WINDOW_AFTER_SEC if window_after is None else int(window_after)
            win_start = dep - before
            win_end = dep + after
            seed = dep
            user_requested_dep = dep
        else:
            win_start, win_end = CONFIG.window_bounds(departure_time_seconds)
            seed = win_start
            user_requested_dep = departure_time_seconds

        departures = self._collect_departures(
            source_seeds, win_start, win_end, user_requested_dep_sec=user_requested_dep
        )
        if not departures:
            departures = [seed]
        return self._run_profile(
            source_seeds=source_seeds,
            target_seeds=target_seeds,
            departures=departures,
            win_start=win_start,
            win_end=win_end,
            min_transfers=min_transfers,
            max_transfers=max_transfers,
            user_requested_dep_sec=user_requested_dep,
            exhaustive=exhaustive,
        )

    # ----- departure enumeration (time-window pre-filter) ----- #
    def _collect_departures(self, source_seeds: Dict[str, int],
                            win_start: int, win_end: int,
                            user_requested_dep_sec: Optional[int] = None) -> List[int]:
        deps = set()
        carpool_max_wait = CONFIG.CARPOOL_MAX_WAIT_SEC
        routes = self.routes

        # Always sweep the caller's exact requested departure when it falls in
        # the window — required for late carpool boarding (ride at 12:05,
        # user searches 12:08).
        if user_requested_dep_sec is not None:
            if win_start <= int(user_requested_dep_sec) <= win_end:
                deps.add(int(user_requested_dep_sec))

        # For each seed stop, find every route departure inside the window
        # and translate it back to an effective source departure time
        # (subtract the walk leading to that stop AND the rider transit time
        # needed to actually board once there — otherwise a candidate
        # departure could be enumerated that the hot-loop boarding check in
        # `_run_range_raptor` would then reject, silently losing journeys).
        for stop_id, walk in source_seeds.items():
            stop = self.stops.get(stop_id)
            access = walk + (stop.rider_transit_time_sec if stop is not None else 0)
            for rid in self.stop_to_routes.get(stop_id, ()):
                route = routes.get(rid)
                pos = self.route_stop_index[rid][stop_id]
                dep_list, _ = self.route_pos_trips[rid][pos]
                is_carpool = route is not None and route.agency_id == "CARPOOL"
                if is_carpool:
                    # Include scheduled carpool deps the rider can still catch:
                    # leave at (sched - access) and board up to carpool_max_wait
                    # after the scheduled departure.
                    for d in dep_list:
                        eff = d - access
                        if eff <= win_end and (d + carpool_max_wait) >= (win_start + access):
                            deps.add(eff)
                else:
                    lo = bisect_left(dep_list, win_start + access)
                    hi = bisect_right(dep_list, win_end + access)
                    for d in dep_list[lo:hi]:
                        deps.add(d - access)

        ordered = sorted(deps, reverse=True)  # latest -> earliest (rRAPTOR sweep)
        if len(ordered) > CONFIG.MAX_DEPARTURES:
            step = len(ordered) / CONFIG.MAX_DEPARTURES
            ordered = [ordered[int(i * step)] for i in range(CONFIG.MAX_DEPARTURES)]
        return ordered

    # ----- profile query: every distinct departure variant in the window ----- #
    def _run_profile(self, source_seeds, target_seeds, departures,
                     win_start, win_end,
                     min_transfers: int = 0, max_transfers: Optional[int] = None,
                     user_requested_dep_sec: Optional[int] = None,
                     exhaustive: bool = False):
        """
        Return EVERY distinct journey whose first-leg departure falls inside the
        window — not just the single earliest-arrival one.

        The incremental range-RAPTOR sweep shares one arrival/best state across
        all departures and only records a journey when it *strictly* improves the
        target arrival. When several first-leg departures connect to the same
        later legs they arrive at the same final time, so all but the first are
        silently dropped. To surface each departure variant, we run an
        independent (fresh-state) earliest-arrival RAPTOR per departure and merge
        the distinct results. ``_run_range_raptor`` allocates its own labels on
        every call, so single-departure invocations are fully self-contained.
        """
        merged: List[dict] = []
        seen: set = set()
        # Earliest departure first so the merged list is naturally time-ordered.
        for dep in sorted(set(departures)):
            res = self._run_range_raptor(
                source_seeds=source_seeds,
                target_seeds=target_seeds,
                departures_desc=[dep],
                win_start=win_start,
                win_end=win_end,
                min_transfers=min_transfers,
                max_transfers=max_transfers,
                user_requested_dep_sec=user_requested_dep_sec,
                exhaustive=exhaustive,
            )
            for j in res["journeys"]:
                legs = j["legs"]
                if not legs:
                    continue
                sig = (
                    legs[0]["departure_time"],
                    j["arrival_time"],
                    tuple(leg.get("trip_id") or "walk" for leg in legs),
                    j.get("target_stop_id"),
                    j.get("target_walk_seconds", 0),
                )
                if sig in seen:
                    continue
                seen.add(sig)
                merged.append(j)

        # Independent departure sweeps can each find their own way to the same
        # single-instance ride (most notably a carpool trip, which has exactly
        # one real-world departure) and board it after waiting a different
        # amount of slack time. Those aren't distinct journeys — same trips,
        # same target — just computed from different starting points in the
        # window. Keep only the earliest-arriving (= least-wait/least-delay)
        # variant per exact trip sequence + target combination.
        best_by_trip_seq: Dict[tuple, dict] = {}
        for j in merged:
            key = (
                tuple(leg.get("trip_id") for leg in j["legs"] if leg.get("type") == "transit"),
                j.get("target_stop_id"),
                j.get("target_walk_seconds", 0),
            )
            prev = best_by_trip_seq.get(key)
            if prev is None or j["arrival_time"] < prev["arrival_time"]:
                best_by_trip_seq[key] = j
        merged = list(best_by_trip_seq.values())

        merged.sort(key=lambda r: r["legs"][0]["departure_time"])
        return {"journeys": merged}

    # ----- the incremental Range RAPTOR sweep ----- #
    def _run_range_raptor(self, source_seeds, target_seeds,
                          departures_desc, win_start, win_end,
                          min_transfers: int = 0, max_transfers: Optional[int] = None,
                          user_requested_dep_sec: Optional[int] = None,
                          exhaustive: bool = False):
        # Local bindings for the hot loop.
        stops = self.stops
        routes = self.routes
        trips = self.trips
        stop_to_routes = self.stop_to_routes
        route_stop_index = self.route_stop_index
        route_pos_trips = self.route_pos_trips
        route_stop_idx_seq = self.route_stop_idx_seq
        idx_to_sid = self._idx_to_stop_id
        n_stops = len(idx_to_sid)

        max_rounds = CONFIG.effective_max_rounds()
        if max_transfers is not None:
            max_rounds = min(max_rounds, int(max_transfers) + 1)
        buffer = CONFIG.TRANSFER_BUFFER_SEC
        astar = CONFIG.ENABLE_ASTAR_PRUNING
        max_speed = CONFIG.ASTAR_MAX_SPEED_MPS
        carpool_max_wait = CONFIG.CARPOOL_MAX_WAIT_SEC

        # Array-indexed labels (much faster than dicts on the inner loop).
        # `INF` sentinel; the algorithm only writes strictly-smaller values.
        arrival = [[INF] * n_stops for _ in range(max_rounds + 1)]
        best = [INF] * n_stops
        parent = [dict() for _ in range(max_rounds + 1)]

        # Pre-compute the effective target "ghost stop" using haversine to the
        # closest target seed stop — keeps the A* heuristic correct when the
        # destination is an address (multiple target stops, each with a walk).
        target_idx_to_walk: Dict[int, int] = {}
        for sid, walk in target_seeds.items():
            try:
                t_idx = self._ensure_stop_idx(sid)
            except KeyError:
                continue
            target_idx_to_walk[t_idx] = min(target_idx_to_walk.get(t_idx, INF), int(walk))

        # Heuristic anchor: average lat/lon of target seeds, weighted lightly.
        if target_seeds:
            t_lats = [stops[sid].lat for sid in target_seeds if sid in stops]
            t_lons = [stops[sid].lon for sid in target_seeds if sid in stops]
            t_lat = sum(t_lats) / len(t_lats)
            t_lon = sum(t_lons) / len(t_lons)
        else:
            t_lat = t_lon = 0.0

        # Precompute heuristic per stop ONCE (target doesn't move during query).
        if astar:
            heuristic = [0.0] * n_stops
            cos_t = math.cos(math.radians(t_lat))
            for stop in stops.values():
                if stop.idx < 0 or stop.idx >= n_stops:
                    continue
                d_lat = math.radians(t_lat - stop.lat)
                d_lon = math.radians(t_lon - stop.lon)
                a = (math.sin(d_lat / 2) ** 2
                     + math.cos(math.radians(stop.lat)) * cos_t * math.sin(d_lon / 2) ** 2)
                dist_m = 6371000.0 * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
                heuristic[stop.idx] = dist_m / max_speed
        else:
            heuristic = None

        def best_target_arrival() -> float:
            """Pin-arrival = stop-arrival + walk from that stop to pin."""
            ba = INF
            for t_idx, walk in target_idx_to_walk.items():
                v = best[t_idx] + walk
                if v < ba:
                    ba = v
            return ba

        results: List[dict] = []
        seen: set = set()

        # Resolve source seed ids once.
        source_seed_items: List[Tuple[int, str, int]] = []
        source_zero_walk: set = set()
        for sid, walk in source_seeds.items():
            try:
                s_idx = self._ensure_stop_idx(sid)
                source_seed_items.append((s_idx, sid, int(walk)))
                if int(walk) == 0:
                    source_zero_walk.add(s_idx)
            except KeyError:
                continue

        # When AZ3 (or any caller) asks for journeys with transfers, keep scanning
        # past the first direct hit instead of bailing on EARLY_STOP_FIRST_JOURNEY.
        early_stop = (
            CONFIG.EARLY_STOP_FIRST_JOURNEY
            and not exhaustive
            and int(min_transfers) == 0
            and (max_transfers is None or int(max_transfers) == 0)
        )
        extra_rounds = max(0, CONFIG.EARLY_STOP_EXTRA_ROUNDS)
        target_indices = list(target_idx_to_walk.keys())

        for dep_time in departures_desc:
            # ---- Seed round 0: pin -> each source-side stop ---- #
            marked: set = set()
            r0 = arrival[0]
            p0 = parent[0]
            for s_idx, sid, walk in source_seed_items:
                arr = dep_time + walk
                if arr < r0[s_idx]:
                    r0[s_idx] = arr
                    if arr < best[s_idx]:
                        best[s_idx] = arr
                    # walk parent = None means it's a virtual source pin entry.
                    if walk > 0:
                        # Encoded as a walk from the *origin pin* (special).
                        p0[s_idx] = ("__PIN__", None, None, "walk", dep_time, arr, 0)
                    else:
                        p0[s_idx] = None  # genuine starting stop
                    marked.add(s_idx)

            # Footpath relaxation on the round-0 frontier (sorted -> Early Pruning).
            best_target = best_target_arrival()
            for s_idx in list(marked):
                base_arr = r0[s_idx]
                if base_arr >= INF:
                    continue
                src_stop = stops[idx_to_sid[s_idx]]
                budget = best_target - base_arr
                for to_sid, walk_s in src_stop.footpaths:
                    # EARLY PRUNING: footpaths are sorted ascending by walk_s.
                    if walk_s >= budget:
                        break
                    n_idx = self._ensure_stop_idx(to_sid)
                    new_arr = base_arr + walk_s
                    if new_arr < r0[n_idx]:
                        r0[n_idx] = new_arr
                        if new_arr < best[n_idx]:
                            best[n_idx] = new_arr
                            best_target = best_target_arrival()
                            budget = best_target - base_arr
                        p0[n_idx] = (idx_to_sid[s_idx], None, None, "walk",
                                     base_arr, new_arr, 0)
                        marked.add(n_idx)

            # ---- Main rounds ---- #
            first_hit_round: Optional[int] = None
            for k in range(1, max_rounds + 1):
                routes_to_scan: Dict[str, int] = {}
                prev_arrival = arrival[k - 1]
                prev_parent = parent[k - 1]
                bt = best_target_arrival()

                # Rider-transit-time-adjusted "ready to board" time per marked
                # stop for this round. Round 1 = origin access (boarding
                # stop's own rider transit time, once). Rounds >= 2 = a
                # transfer: alighting stop's rider transit time (get off +
                # out) + boarding stop's rider transit time (in + onto the
                # next vehicle) — same stop on both sides if it was a direct,
                # walk-free transfer. Mirrors AZ3's Neo4j `rider_transit_time`
                # handling on origin boarding and transfer legs.
                board_ready: Dict[int, float] = {}
                for s_idx in marked:
                    if astar and bt < INF:
                        ca = prev_arrival[s_idx]
                        if ca + heuristic[s_idx] > bt:
                            continue

                    raw_arr = prev_arrival[s_idx]
                    if raw_arr < INF:
                        board_rtt = stops[idx_to_sid[s_idx]].rider_transit_time_sec
                        if k == 1:
                            board_ready[s_idx] = raw_arr + board_rtt
                        else:
                            link = prev_parent.get(s_idx)
                            if link is not None and link[3] == "walk" and link[0] != "__PIN__":
                                alight_stop = stops.get(link[0])
                                alight_rtt = alight_stop.rider_transit_time_sec if alight_stop is not None else 0
                                board_ready[s_idx] = raw_arr + alight_rtt + board_rtt
                            else:
                                # Direct alight (no footpath) — same physical
                                # stop is both the "from" and "to" side.
                                board_ready[s_idx] = raw_arr + 2 * board_rtt

                    s_id = idx_to_sid[s_idx]
                    for rid in stop_to_routes.get(s_id, ()):
                        pos = route_stop_index[rid][s_id]
                        cur = routes_to_scan.get(rid)
                        if cur is None or pos < cur:
                            routes_to_scan[rid] = pos

                marked = set()
                cur_arrival = arrival[k]
                cur_parent = parent[k]

                for rid, start_pos in routes_to_scan.items():
                    route = routes[rid]
                    route_stops = route.stops
                    stop_idx_seq = route_stop_idx_seq[rid]
                    pos_trips = route_pos_trips[rid]
                    is_carpool = route.agency_id == "CARPOOL"
                    cur_trip = None
                    board_stop_id = None
                    board_time = None
                    board_delay = 0
                    trip_arr = None
                    n_route_stops = len(route_stops)

                    for pos in range(start_pos, n_route_stops):
                        stop_id = route_stops[pos]
                        s_idx = stop_idx_seq[pos]

                        # alight: improve arrival if the boarded trip is better.
                        if cur_trip is not None:
                            arr_time = trip_arr[pos] + board_delay
                            if arr_time < best[s_idx] and arr_time < bt:
                                cur_arrival[s_idx] = arr_time
                                best[s_idx] = arr_time
                                cur_parent[s_idx] = (board_stop_id, cur_trip, board_stop_id,
                                                     "transit", board_time, arr_time, board_delay)
                                marked.add(s_idx)
                                bt = best_target_arrival()

                        # board: catch an earlier trip from a prior round?
                        prev = prev_arrival[s_idx]
                        if prev < INF:
                            min_dep = board_ready.get(s_idx, prev) + (buffer if k > 1 else 0)
                            # At the picked boarding node (walk=0), the rider is
                            # already at the stop at the sweep departure — do not
                            # require rider-transit-time before a flex carpool board.
                            if is_carpool and k == 1 and s_idx in source_zero_walk:
                                min_dep = prev + (buffer if k > 1 else 0)
                                if user_requested_dep_sec is not None:
                                    min_dep = max(min_dep, int(user_requested_dep_sec))
                            dep_list, tid_list = pos_trips[pos]
                            i = bisect_left(dep_list, min_dep)
                            if i < len(dep_list):
                                cand_time = dep_list[i]
                                if cur_trip is None or cand_time < board_time:
                                    cur_trip = tid_list[i]
                                    board_stop_id = stop_id
                                    board_time = cand_time
                                    board_delay = 0
                                    trip_arr = trips[cur_trip].arrival_times
                            elif is_carpool and dep_list:
                                sched_dep = dep_list[-1]
                                target_board = min_dep
                                if (user_requested_dep_sec is not None
                                        and k == 1
                                        and s_idx in source_zero_walk
                                        and user_requested_dep_sec >= sched_dep):
                                    target_board = max(min_dep, int(user_requested_dep_sec))
                                wait = target_board - sched_dep
                                if 0 <= wait <= carpool_max_wait:
                                    if cur_trip is None or target_board < board_time:
                                        cur_trip = tid_list[-1]
                                        board_stop_id = stop_id
                                        board_time = target_board if wait > 0 else sched_dep
                                        board_delay = wait
                                        trip_arr = trips[cur_trip].arrival_times

                # footpath relaxation on newly-improved stops (sorted -> Early Pruning).
                bt = best_target_arrival()
                for s_idx in list(marked):
                    base_arr = cur_arrival[s_idx]
                    if base_arr >= INF:
                        continue
                    src_stop = stops[idx_to_sid[s_idx]]
                    budget = bt - base_arr
                    if budget <= 0:
                        continue
                    for to_sid, walk_s in src_stop.footpaths:
                        if walk_s >= budget:  # sorted -> nothing else can help
                            break
                        n_idx = self._ensure_stop_idx(to_sid)
                        new_arr = base_arr + walk_s
                        if new_arr < best[n_idx]:
                            cur_arrival[n_idx] = new_arr
                            best[n_idx] = new_arr
                            cur_parent[n_idx] = (idx_to_sid[s_idx], None, None, "walk",
                                                 base_arr, new_arr, 0)
                            marked.add(n_idx)
                            bt = best_target_arrival()
                            budget = bt - base_arr
                            if budget <= 0:
                                break

                if not marked:
                    break  # nothing improved this round → done

                # ---- Early stop: as soon as ANY target seed has been reached
                # (in this round or earlier), stop scanning higher-round
                # alternatives. User explicitly prefers the fewest-transfer
                # journey, even if a deeper search might shave seconds.
                # Adding extra_rounds (default 0) keeps a small safety margin
                # for catching a faster, slightly-deeper alternative.
                if early_stop:
                    if first_hit_round is None:
                        for t_idx in target_indices:
                            if arrival[k][t_idx] < INF:
                                first_hit_round = k
                                break
                    if first_hit_round is not None and k >= first_hit_round + extra_rounds:
                        break

            # ---- Harvest journeys to any target-seed stop for this departure ---- #
            raw: List[dict] = []
            for k in range(1, max_rounds + 1):
                arr_k = arrival[k]
                for t_idx, walk in target_idx_to_walk.items():
                    arr = arr_k[t_idx]
                    if arr < INF:
                        # Egress rider transit time: time to get off the
                        # vehicle and out of the stop before the rider can
                        # continue (walk to the pin, or be "arrived" for a
                        # node-mode search). Applied on the LAST/final node,
                        # mirroring the origin-side rider transit time.
                        egress_rtt = stops[idx_to_sid[t_idx]].rider_transit_time_sec
                        raw.append({
                            "arrival_time": arr + egress_rtt + walk,  # pin-effective arrival
                            "stop_arrival": arr,
                            "target_stop_idx": t_idx,
                            "target_walk": walk,
                            "target_egress_rtt": egress_rtt,
                            "num_transfers": k - 1,
                            "round": k,
                        })
            for j in _filter_pareto_optimal(raw):
                if j["num_transfers"] > CONFIG.MAX_TRANSFERS:
                    continue
                if j["num_transfers"] < int(min_transfers):
                    continue
                if max_transfers is not None and j["num_transfers"] > int(max_transfers):
                    continue
                tgt_sid = idx_to_sid[j["target_stop_idx"]]
                legs = self._reconstruct_path(tgt_sid, j["round"], parent, source_seeds)
                if not legs:
                    continue
                if sum(1 for leg in legs if leg["type"] == "transit") - 1 > CONFIG.MAX_TRANSFERS:
                    continue
                self._normalize_carpool_output_legs(legs, user_requested_dep_sec)
                first_dep = legs[0]["departure_time"]
                # Keep only journeys whose EFFECTIVE ORIGIN DEPARTURE (the moment
                # the traveler leaves the origin) is inside the window. That is the
                # first-leg time minus the access walk from the origin/source seed
                # to the first boarded stop — NOT the raw board time. Otherwise a
                # journey that leaves at 17:56 but only boards its first bus at
                # 18:10 (after a 14 min walk) would be wrongly dropped by an
                # 18:00 board-time cutoff. Arrival/end time is never checked.
                # Rider transit time applies at the true boarding stop of the
                # first TRANSIT leg (not necessarily legs[0], which can be a
                # same-system-node footpath walk preceding the first ride).
                first_transit_leg = next((leg for leg in legs if leg.get("type") == "transit"), legs[0])
                access_walk = int(source_seeds.get(first_transit_leg.get("from_stop_id"), 0))
                board_stop = stops.get(first_transit_leg.get("from_stop_id"))
                access_rtt = board_stop.rider_transit_time_sec if board_stop is not None else 0
                if user_requested_dep_sec is not None:
                    # Caller anchor (e.g. AZ3 search time) is the origin departure;
                    # do not re-subtract RTT after carpool delay normalisation.
                    eff_dep = int(user_requested_dep_sec)
                else:
                    eff_dep = first_dep - access_walk - access_rtt
                if not (win_start <= eff_dep <= win_end):
                    continue
                sig = (first_dep, j["arrival_time"],
                       tuple(leg.get("trip_id") or "walk" for leg in legs),
                       tgt_sid, j["target_walk"])
                if sig in seen:
                    continue
                seen.add(sig)
                pin_arrival = self._pin_arrival_from_legs(
                    legs, tgt_sid, j["target_walk"], j["target_egress_rtt"]
                )
                results.append({
                    "arrival_time": pin_arrival,
                    "stop_arrival": j["stop_arrival"],
                    "target_stop_id": tgt_sid,
                    "target_walk_seconds": j["target_walk"],
                    "target_egress_rider_transit_seconds": j["target_egress_rtt"],
                    "source_rider_transit_seconds": access_rtt,
                    "user_requested_departure_sec": user_requested_dep_sec,
                    "num_transfers": j["num_transfers"],
                    "legs": legs,
                })

        results.sort(key=lambda r: r["legs"][0]["departure_time"])
        return {"journeys": results}

  # ----- carpool delay normalisation (output only) ----- #
    def _normalize_carpool_output_legs(self, legs: List[dict],
                                       user_requested_dep_sec: Optional[int]) -> None:
        """
        Rewrite CARPOOL leg times for the API response.

        Delay semantics (matches AZ3 graph-search flex routes):
          delay = max(0, user_requested_departure - scheduled_departure)
        e.g. user searches 12:04, ride scheduled 12:05 -> delay 0, dep 12:05.
             user searches 12:08, ride scheduled 12:05 -> delay 3 min, dep 12:08.

        The internal RAPTOR search may have used rider-transit-time-adjusted
        boarding readiness; this pass overwrites only the exported leg times
        so AZ3 can display them without re-deriving or double-counting delay.
        """
        primary_delay = 0
        first_carpool_seen = False
        routes = self.routes
        trips = self.trips

        for leg in legs:
            if leg.get("type") != "transit":
                continue
            trip = trips.get(leg.get("trip_id"))
            if trip is None:
                continue
            route = routes.get(trip.route_id)
            if route is None or route.agency_id != "CARPOOL":
                leg["delay_seconds"] = int(leg.get("delay_seconds") or 0)
                continue

            try:
                board_pos = trip.stop_sequence.index(leg["from_stop_id"])
                alight_pos = trip.stop_sequence.index(leg["to_stop_id"])
            except ValueError:
                continue

            sched_dep = int(trip.departure_times[board_pos])
            sched_arr = int(trip.arrival_times[alight_pos])

            if not first_carpool_seen and user_requested_dep_sec is not None:
                delay = max(0, int(user_requested_dep_sec) - sched_dep)
                first_carpool_seen = True
                primary_delay = delay
            else:
                delay = primary_delay

            leg["scheduled_departure_time"] = sched_dep
            leg["scheduled_arrival_time"] = sched_arr
            leg["delay_seconds"] = delay
            leg["departure_time"] = sched_dep + delay
            leg["arrival_time"] = sched_arr + delay

    def _pin_arrival_from_legs(self, legs: List[dict], target_stop_id: str,
                               target_walk: int, egress_rtt: int) -> int:
        """Pin-effective arrival from the (normalised) last transit leg."""
        last_transit = None
        for leg in reversed(legs):
            if leg.get("type") == "transit":
                last_transit = leg
                break
        if last_transit is None:
            return 0
        alight_sid = last_transit.get("to_stop_id")
        if alight_sid != target_stop_id:
            # Journey ends with a walk after the last ride; use last transit arr.
            pass
        return int(last_transit["arrival_time"]) + int(egress_rtt or 0) + int(target_walk or 0)

    # ----- path reconstruction ----- #
    def _reconstruct_path(self, target_stop_id, last_round, parent, source_seeds):
        path = []
        current_stop = target_stop_id
        current_round = last_round
        guard = 0
        max_guard = (CONFIG.MAX_ROUNDS + 1) * 4
        source_id_set = set(source_seeds.keys())

        while current_round > 0 and guard < max_guard:
            guard += 1
            cur_idx = self._stop_id_to_idx(current_stop)
            link = parent[current_round].get(cur_idx) if cur_idx >= 0 else None
            if link is None:
                if current_stop in source_id_set:
                    break
                current_round -= 1
                continue
            prev_stop, trip_id, board_stop, link_type, dep_t, arr_t, delay = link
            if link_type == "transit":
                trip = self.trips[trip_id]
                route = self.routes[trip.route_id]
                path.append({
                    "type": "transit",
                    "mode": "carpool" if route.agency_id == "CARPOOL" else "transit",
                    "trip_id": trip_id,
                    "route_id": trip.route_id,
                    "route_name": route.route_name,
                    "agency_id": route.agency_id,
                    "from_stop_id": board_stop,
                    "to_stop_id": current_stop,
                    "departure_time": dep_t,
                    "arrival_time": arr_t,
                    "delay_seconds": delay,
                    "shape_id": trip.shape_id,
                })
                current_stop = board_stop
                current_round -= 1
            else:
                if prev_stop == "__PIN__":
                    # Reached the virtual pin seed — stop here. The caller will
                    # prepend a real walking polyline from the address to current_stop.
                    break
                path.append({
                    "type": "walk",
                    "from_stop_id": prev_stop,
                    "to_stop_id": current_stop,
                    "departure_time": dep_t,
                    "arrival_time": arr_t,
                })
                current_stop = prev_stop
                if current_stop in source_id_set:
                    break
        return list(reversed(path))

    def _stop_id_to_idx(self, stop_id: str) -> int:
        stop = self.stops.get(stop_id)
        if stop is None:
            return -1
        return stop.idx


def _filter_pareto_optimal(journeys):
    """Keep journeys non-dominated on (arrival_time, num_transfers)."""
    if not journeys:
        return []
    journeys.sort(key=lambda x: x["arrival_time"])
    pareto = []
    for j in journeys:
        dominated = any(
            p["arrival_time"] <= j["arrival_time"] and p["num_transfers"] <= j["num_transfers"]
            for p in pareto
        )
        if not dominated:
            pareto = [p for p in pareto
                      if not (j["arrival_time"] <= p["arrival_time"]
                              and j["num_transfers"] <= p["num_transfers"])]
            pareto.append(j)
    return pareto
