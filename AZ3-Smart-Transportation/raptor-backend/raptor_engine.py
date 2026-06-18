"""
High-performance in-memory RAPTOR / Range-RAPTOR transit router.

Key properties (vs. the previous implementation):
  * Range RAPTOR: a single incremental sweep over all departures in the window,
    replacing up to 100 independent full RAPTOR runs spread across a process pool.
  * Zero database / IPC on the hot path. All GTFS lives in compact in-memory
    indexes (stop -> routes, route -> ordered stops, route/pos -> sorted trips).
  * Service-day filtering (calendar.txt + calendar_dates.txt) with weekday-aware
    auto-snap for stale feeds.
  * Configurable footpaths, transfer buffer, search window, rounds, pruning.
  * Single process: no per-worker duplication of the (multi-GB) GTFS data.

All tunables come from `config.CONFIG`.
"""

import csv
import os
import math
from collections import defaultdict, OrderedDict
from datetime import datetime, date, timedelta
from bisect import bisect_left, bisect_right
from typing import Dict, List, Tuple, Optional

from config import CONFIG, CALIF_TZ

INF = float("inf")


def _time_in_window(t: int, win_start: int, win_end: int) -> bool:
    """True if t lies in [win_start, win_end], including windows that cross midnight."""
    if win_start <= win_end:
        return win_start <= t <= win_end
    return t >= win_start or t <= win_end % CONFIG.SECONDS_PER_DAY


# --------------------------------------------------------------------------- #
# Data model (slotted for memory efficiency)
# --------------------------------------------------------------------------- #
class TransitStop:
    __slots__ = ("stop_id", "name", "lat", "lon", "agency_id", "footpaths")

    def __init__(self, stop_id, name, lat, lon, agency_id):
        self.stop_id = stop_id
        self.name = name
        self.lat = lat
        self.lon = lon
        self.agency_id = agency_id
        self.footpaths: List[Tuple[str, int]] = []  # (to_stop_id, walk_seconds)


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
    """
    Pick the service date to use for one operator.

    If `target` falls inside the feed's [min start, max end] range it is used
    as-is. Otherwise (stale feed) and when auto-snap is enabled, snap to the most
    recent in-range date sharing `target`'s weekday so weekday/weekend semantics
    are preserved.
    """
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

    # Snap: walk back from max_end to the same weekday, clamped to the range.
    candidate = max_end
    for _ in range(7):
        if candidate.weekday() == target.weekday() and candidate >= min_start:
            return candidate
        candidate -= timedelta(days=1)
    return max_end


_WEEKDAY_COLUMNS = ("monday", "tuesday", "wednesday", "thursday",
                    "friday", "saturday", "sunday")


def _active_service_ids(op_path: str, target: date) -> Optional[set]:
    """
    Compute the set of active service_ids for `target` (already resolved per op).
    Returns None when no calendar data exists (=> caller keeps all trips).
    """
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

    # Exceptions: type 1 = service added, type 2 = service removed.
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
    """
    Load all operators into in-memory structures, applying service-day filtering.
    Returns (stops_dict, routes_dict, trips_dict, shapes_dict).
    """
    stops_dict: Dict[str, TransitStop] = {}
    routes_base: Dict[str, dict] = {}
    trips_dict: Dict[str, TransitTrip] = {}
    shapes_dict: Dict[str, list] = {}

    # Resolve the desired service date once (CA today, or explicit override).
    if CONFIG.SERVICE_DATE:
        target_base = _parse_gtfs_date(CONFIG.SERVICE_DATE) or datetime.now(CALIF_TZ).date()
    else:
        target_base = datetime.now(CALIF_TZ).date()

    for operator in sorted(os.listdir(data_dir)):
        op_path = os.path.join(data_dir, operator)
        if not os.path.isdir(op_path):
            continue

        # --- service-day filtering (decide BEFORE the expensive reads) ---
        active_services: Optional[set] = None
        if CONFIG.SERVICE_DAY_FILTER:
            resolved = _resolve_service_date(op_path, target_base)
            active_services = _active_service_ids(op_path, resolved)
            if active_services is not None and len(active_services) == 0:
                # Stale / empty -> fall back to keeping all trips for this op.
                print(f"[load] {operator}: no active services for {resolved}; keeping all.")
                active_services = None

        # --- stops ---
        _read_stops(op_path, operator, stops_dict)
        # --- routes (metadata only) ---
        _read_routes(op_path, operator, routes_base)
        # --- shapes ---
        _read_shapes(op_path, operator, shapes_dict)
        # --- trips (service-filtered) ---
        kept_trip_ids = _read_trips(op_path, operator, trips_dict, active_services)
        # --- stop_times (only for kept trips) ---
        _read_stop_times(op_path, operator, trips_dict, kept_trip_ids)

    # Drop trips that ended up with no stop times.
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
    """Stream stop_times.txt with csv.reader (much faster than DictReader)."""
    path = os.path.join(op_path, "stop_times.txt")
    if not os.path.exists(path):
        return

    grouped = defaultdict(list)  # tid -> list of (seq, stop_id, arr, dep)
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
    """Collapse trips into RAPTOR routes keyed by (base route, stop pattern)."""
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
    of {(gx, gy): [TransitStop, ...]}. Used both by footpath construction and
    by the carpool corridor detector.
    """
    cell_size_deg = max(cell_size_deg, 1e-4)
    grid = defaultdict(list)
    for stop in stops_dict.values():
        grid[(int(stop.lat / cell_size_deg), int(stop.lon / cell_size_deg))].append(stop)
    return grid, cell_size_deg


def _compute_footpaths(stops_dict):
    """Build walking transfers using a spatial grid (configurable radius, capped fan-out)."""
    max_dist_km = CONFIG.MAX_WALK_DISTANCE_M / 1000.0
    cell = max(CONFIG.MAX_WALK_DISTANCE_M / 111000.0, 1e-4)
    grid, cell = build_spatial_grid(stops_dict, cell)
    walk_speed = CONFIG.WALK_SPEED_MPS
    max_fanout = max(8, CONFIG.MAX_FOOTPATHS_PER_STOP)
    # Cover diagonal neighbours when the walk radius spans multiple cells.
    cell_radius = max(1, int(math.ceil(max_dist_km / (cell * 111.0))))

    for stop in stops_dict.values():
        gx = int(stop.lat / cell)
        gy = int(stop.lon / cell)
        candidates: List[Tuple[int, str]] = []
        for dx in range(-cell_radius, cell_radius + 1):
            for dy in range(-cell_radius, cell_radius + 1):
                for other in grid.get((gx + dx, gy + dy), ()):
                    if other.stop_id == stop.stop_id:
                        continue
                    dist_km = haversine(stop.lat, stop.lon, other.lat, other.lon)
                    if dist_km <= max_dist_km:
                        walk_time = int((dist_km * 1000.0) / walk_speed)
                        candidates.append((walk_time, other.stop_id))
        if not candidates:
            continue
        candidates.sort(key=lambda x: x[0])
        stop.footpaths = [(sid, t) for t, sid in candidates[:max_fanout]]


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
        self.stop_to_routes = self._build_stop_to_routes()
        self.route_stop_index = self._build_route_stop_index()
        # route_id -> list over positions of (sorted_dep_times, aligned_trip_ids)
        self.route_pos_trips = self._build_route_pos_trips()

        self._query_cache: "OrderedDict[tuple, tuple]" = OrderedDict()
        self._stop_spatial_grid, self._stop_spatial_cell = build_spatial_grid(
            self.stops,
            max(CONFIG.AZ3_ADDRESS_EXPANDED_SEARCH_M / 111000.0, 2e-3),
        )
        print("[router] ready.")

    def find_nearest_stops(
        self,
        lat: float,
        lon: float,
        limit: int = 5,
        max_walk_m: float | None = None,
    ) -> list:
        """
        O(local cells) nearest-stop lookup for AZ3 coordinate anchoring.
        Replaces the previous O(all-stops) scan in az3_api.
        """
        max_walk_m = max_walk_m if max_walk_m is not None else CONFIG.AZ3_ADDRESS_STOP_SEARCH_M
        max_dist_km = max_walk_m / 1000.0
        cell = self._stop_spatial_cell
        gx = int(lat / cell)
        gy = int(lon / cell)
        cell_radius = max(1, int(math.ceil(max_dist_km / (cell * 111.0))))

        ranked: list[tuple[float, str, TransitStop]] = []
        for dx in range(-cell_radius, cell_radius + 1):
            for dy in range(-cell_radius, cell_radius + 1):
                for stop in self._stop_spatial_grid.get((gx + dx, gy + dy), ()):
                    dist_m = haversine(lat, lon, stop.lat, stop.lon) * 1000.0
                    if dist_m <= max_walk_m:
                        ranked.append((dist_m, stop.stop_id, stop))
        ranked.sort(key=lambda x: x[0])

        out = []
        for dist_m, sid, stop in ranked[:limit]:
            walk_sec = int(dist_m / CONFIG.WALK_SPEED_MPS) if CONFIG.WALK_SPEED_MPS > 0 else 0
            out.append({
                "stop_id": sid,
                "name": stop.name,
                "agency_id": stop.agency_id,
                "lat": stop.lat,
                "lon": stop.lon,
                "distance_m": round(dist_m, 1),
                "walk_seconds": walk_sec,
            })
        return out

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

    def _build_route_pos_trips(self):
        """
        For each route position, store departure times sorted ascending with the
        trip ids aligned. This guarantees a correct (FIFO-safe) binary search even
        if trips overtake one another between stops.
        """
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
        """
        Inject a brand-new route + single trip into the in-memory indexes WITHOUT
        rebuilding anything else. O(N) in the length of the new route.

        All stop_ids must already exist in self.stops. shape_coords is optional
        [(lat, lon), ...]; if provided it is registered under shape_id so the
        formatter can render the polyline.
        """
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
        for sid in route.stops:
            lst = self.stop_to_routes.get(sid)
            if lst:
                self.stop_to_routes[sid] = [r for r in lst if r != route_id]
                if not self.stop_to_routes[sid]:
                    del self.stop_to_routes[sid]
        if self._query_cache:
            self._query_cache.clear()
        return True

    # ----- public query ----- #
    def query_range(self, source_stop_id, target_stop_id,
                    departure_time_seconds=None, window_after=None, window_before=None):
        """
        Range RAPTOR earliest-arrival profile from source to target inside the
        configurable dynamic time window around the departure time.
        """
        if source_stop_id not in self.stops or target_stop_id not in self.stops:
            return {"journeys": []}

        if departure_time_seconds is None and window_before is None and window_after is None:
            # Default path: dynamic, current-time anchored window from config.
            win_start, win_end = CONFIG.window_bounds()
            seed = win_start
        else:
            dep = CONFIG.departure_seconds() if departure_time_seconds is None else departure_time_seconds
            before = CONFIG.TIME_WINDOW_BEFORE_SEC if window_before is None else window_before
            after = CONFIG.TIME_WINDOW_AFTER_SEC if window_after is None else window_after
            win_start = dep - before
            win_end = dep + after
            seed = dep

        # ---- query cache (OD pair + minute bucket) ----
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

        departures = self._collect_departures(source_stop_id, win_start, win_end)
        if not departures:
            departures = [seed]

        result = self._run_range_raptor(source_stop_id, target_stop_id, departures, win_start, win_end)

        if cache_key is not None:
            self._query_cache[cache_key] = (CONFIG.now_seconds(), result)
            self._query_cache.move_to_end(cache_key)
            while len(self._query_cache) > CONFIG.QUERY_CACHE_SIZE:
                self._query_cache.popitem(last=False)
        return result

    # ----- departure enumeration (time-window pre-filter) ----- #
    def _collect_departures(self, source_stop_id, win_start, win_end):
        deps = set()

        def add_from(stop_id, walk):
            for rid in self.stop_to_routes.get(stop_id, ()):  # routes serving this stop
                pos = self.route_stop_index[rid][stop_id]
                dep_list, _ = self.route_pos_trips[rid][pos]
                lo = bisect_left(dep_list, win_start + walk)
                hi = bisect_right(dep_list, win_end + walk)
                for d in dep_list[lo:hi]:
                    deps.add(d - walk)  # equivalent source departure time

        add_from(source_stop_id, 0)
        for to_stop_id, walk_time in self.stops[source_stop_id].footpaths:
            add_from(to_stop_id, walk_time)

        ordered = sorted(deps, reverse=True)  # process latest -> earliest (rRAPTOR)
        if len(ordered) > CONFIG.MAX_DEPARTURES:
            step = len(ordered) / CONFIG.MAX_DEPARTURES
            ordered = [ordered[int(i * step)] for i in range(CONFIG.MAX_DEPARTURES)]
        return ordered

    # ----- the incremental Range RAPTOR sweep ----- #
    def _run_range_raptor(self, source, target, departures_desc, win_start, win_end):
        stops = self.stops
        routes = self.routes
        trips = self.trips
        stop_to_routes = self.stop_to_routes
        route_stop_index = self.route_stop_index
        route_pos_trips = self.route_pos_trips

        max_rounds = CONFIG.effective_max_rounds()
        buffer = CONFIG.TRANSFER_BUFFER_SEC
        astar = CONFIG.ENABLE_ASTAR_PRUNING
        max_speed = CONFIG.ASTAR_MAX_SPEED_MPS
        carpool_max_wait = CONFIG.CARPOOL_MAX_WAIT_SEC

        # Labels persist across departures (this is what makes Range RAPTOR cheap).
        arrival = [dict() for _ in range(max_rounds + 1)]
        best = {}
        parent = [dict() for _ in range(max_rounds + 1)]

        t_stop = stops[target]
        t_lat, t_lon = t_stop.lat, t_stop.lon

        def heuristic_seconds(stop_id):
            s = stops[stop_id]
            d_lat = math.radians(t_lat - s.lat)
            d_lon = math.radians(t_lon - s.lon)
            a = (math.sin(d_lat / 2) ** 2
                 + math.cos(math.radians(s.lat)) * math.cos(math.radians(t_lat)) * math.sin(d_lon / 2) ** 2)
            dist_m = 6371000.0 * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
            return dist_m / max_speed

        results = []
        seen = set()

        for dep_time in departures_desc:
            # Seed round 0: the source and its walking neighbourhood.
            if arrival[0].get(source, INF) > dep_time:
                arrival[0][source] = dep_time
                best[source] = min(best.get(source, INF), dep_time)
            marked = {source}
            for to_stop_id, walk_time in stops[source].footpaths:
                arr = dep_time + walk_time
                if arr < arrival[0].get(to_stop_id, INF):
                    arrival[0][to_stop_id] = arr
                    best[to_stop_id] = min(best.get(to_stop_id, INF), arr)
                    parent[0][to_stop_id] = (source, None, None, "walk", dep_time, arr, 0)
                    marked.add(to_stop_id)

            for k in range(1, max_rounds + 1):
                # 1) collect routes to scan from marked stops (route marking).
                routes_to_scan = {}
                prev_arrival = arrival[k - 1]
                best_target = best.get(target, INF)
                for stop_id in marked:
                    if astar and best_target < INF:
                        ca = prev_arrival.get(stop_id, INF)
                        if ca + heuristic_seconds(stop_id) > best_target:
                            continue  # cannot possibly beat the best -> prune
                    for rid in stop_to_routes.get(stop_id, ()):  # noqa
                        pos = route_stop_index[rid][stop_id]
                        cur = routes_to_scan.get(rid)
                        if cur is None or pos < cur:
                            routes_to_scan[rid] = pos

                # 2) scan each marked route once.
                marked = set()
                cur_arrival = arrival[k]
                cur_parent = parent[k]
                for rid, start_pos in routes_to_scan.items():
                    route = routes[rid]
                    route_stops = route.stops
                    pos_trips = route_pos_trips[rid]
                    is_carpool = route.agency_id == "CARPOOL"
                    cur_trip = None
                    board_stop = None
                    board_time = None
                    board_delay = 0
                    trip_arr = None

                    for pos in range(start_pos, len(route_stops)):
                        stop_id = route_stops[pos]

                        # alight: improve arrival if the boarded trip is better.
                        # For a delayed carpool the whole schedule shifts by
                        # board_delay, so add it to every downstream arrival.
                        if cur_trip is not None:
                            arr_time = trip_arr[pos] + board_delay
                            bound = best.get(stop_id, INF)
                            tbound = best.get(target, INF)
                            if arr_time < bound and arr_time < tbound:
                                cur_arrival[stop_id] = arr_time
                                best[stop_id] = arr_time
                                cur_parent[stop_id] = (board_stop, cur_trip, board_stop,
                                                       "transit", board_time, arr_time, board_delay)
                                marked.add(stop_id)

                        # board: can we catch an earlier trip from a prior round?
                        prev = prev_arrival.get(stop_id, INF)
                        if prev < INF:
                            min_dep = prev + (buffer if k > 1 else 0)
                            dep_list, tid_list = pos_trips[pos]
                            idx = bisect_left(dep_list, min_dep)
                            if idx < len(dep_list):
                                # on-time boarding: trip departs at/after arrival.
                                cand_time = dep_list[idx]
                                if cur_trip is None or cand_time < board_time:
                                    cur_trip = tid_list[idx]
                                    board_stop = stop_id
                                    board_time = cand_time
                                    board_delay = 0
                                    trip_arr = trips[cur_trip].arrival_times
                            elif is_carpool and dep_list:
                                # flexible carpool: passenger is late, driver
                                # waits up to carpool_max_wait -> schedule delay.
                                sched_dep = dep_list[-1]
                                wait = min_dep - sched_dep
                                if 0 < wait <= carpool_max_wait:
                                    if cur_trip is None or min_dep < board_time:
                                        cur_trip = tid_list[-1]
                                        board_stop = stop_id
                                        board_time = min_dep
                                        board_delay = wait
                                        trip_arr = trips[cur_trip].arrival_times

                # 3) footpath relaxation on newly improved stops.
                for stop_id in list(marked):
                    base_arr = cur_arrival.get(stop_id, INF)
                    if base_arr is INF:
                        continue
                    for to_stop_id, walk_time in stops[stop_id].footpaths:
                        new_arr = base_arr + walk_time
                        if new_arr < best.get(to_stop_id, INF) and new_arr < best.get(target, INF):
                            cur_arrival[to_stop_id] = new_arr
                            best[to_stop_id] = new_arr
                            cur_parent[to_stop_id] = (stop_id, None, None, "walk", base_arr, new_arr, 0)
                            marked.add(to_stop_id)

                if not marked:
                    break  # early termination: nothing improved this round

            # Harvest journeys to target for this departure.
            raw = []
            for k in range(1, max_rounds + 1):
                arr = arrival[k].get(target, INF)
                if arr < INF:
                    raw.append({"arrival_time": arr, "num_transfers": k - 1, "round": k})
            for j in _filter_pareto_optimal(raw):
                if j["num_transfers"] > CONFIG.MAX_TRANSFERS:
                    continue
                legs = self._reconstruct_path(target, j["round"], parent, source)
                if not legs:
                    continue
                if sum(1 for leg in legs if leg["type"] == "transit") - 1 > CONFIG.MAX_TRANSFERS:
                    continue
                first_dep = legs[0]["departure_time"]
                if not _time_in_window(first_dep, win_start, win_end):
                    continue
                sig = (first_dep, j["arrival_time"],
                       tuple(leg.get("trip_id") or "walk" for leg in legs))
                if sig in seen:
                    continue
                seen.add(sig)
                results.append({
                    "arrival_time": j["arrival_time"],
                    "num_transfers": j["num_transfers"],
                    "legs": legs,
                })

        results.sort(key=lambda r: r["legs"][0]["departure_time"])
        return {"journeys": results}

    # ----- path reconstruction ----- #
    def _reconstruct_path(self, target, last_round, parent, source):
        path = []
        current_stop = target
        current_round = last_round
        guard = 0
        max_guard = (CONFIG.MAX_ROUNDS + 1) * 4

        while current_stop != source and current_round > 0 and guard < max_guard:
            guard += 1
            link = parent[current_round].get(current_stop)
            if link is None:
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
                path.append({
                    "type": "walk",
                    "from_stop_id": prev_stop,
                    "to_stop_id": current_stop,
                    "departure_time": dep_t,
                    "arrival_time": arr_t,
                })
                current_stop = prev_stop
        return list(reversed(path))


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
