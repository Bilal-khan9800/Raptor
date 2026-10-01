"""
High-performance in-memory RAPTOR transit router.

The schedule always comes from AZ3's PostgreSQL (see db_loader.py). The GTFS
text-file loader that used to live here was unreachable — `use_postgresql()`
returned a literal True — and has been removed along with the settings that
only steered it.

Key properties:
  * Round-based scan: round k holds the best arrival reachable with exactly k
    vehicle boardings, so the round number IS the transfer count.
  * Per-query label reuse: arrival / best / parent arrays are allocated once
    per query and reset by touched-index list between departures, instead of
    rebuilding a (rounds x stops) table for every departure in the window.
  * A*-style admissible pruning: a stop is skipped when even a straight-line
    trip at ASTAR_MAX_SPEED_MPS could not beat the best known arrival. The
    bound is the MINIMUM over target seeds, which is what makes it admissible
    when the destination is an address with many seed stops.
  * Early Pruning (Rohovyi/Abuaisha/Walsh, WCTR 2026): footpaths are pre-sorted
    by duration and relaxation breaks as soon as a candidate cannot beat the
    best-known target arrival.
  * k+1 rounds: the scan stops one round past the shallowest journey found, so
    a one-transfer alternative to a direct trip is still discovered (it may
    involve far less walking) without paying for a full-depth sweep.
  * Array-indexed labels: stops are reassigned dense integer ids and arrival /
    best / parent live in plain lists. Lookups are O(1) without hashing strings.

Deployment facts and physics come from `config.CONFIG`; search policy comes
from a per-request `RuntimeSettings` (AZ3 owns those values).
"""

from __future__ import annotations

import math
from bisect import bisect_left, bisect_right
from collections import defaultdict, OrderedDict
from typing import Dict, List, Optional, Tuple

from config import CONFIG, DEFAULT_SETTINGS, RuntimeSettings

INF = float("inf")


def _lower_bounds(bounds: List[float], rides: int, value: float) -> None:
    """Record a target arrival reached with `rides` vehicles.

    bounds[k] = best arrival using at most k rides, so it is non-increasing in
    k and a journey with `rides` rides bounds every round from `rides` on. Stop
    at the first round already at or below `value`: every later one is too.
    """
    for k in range(rides, len(bounds)):
        if value >= bounds[k]:
            break
        bounds[k] = value

# Spatial-grid cell size for coordinate lookups. A property of how the ring
# expansion works, not a tunable: fine cells let it terminate early.
_GRID_CELL_M = 1000.0


# --------------------------------------------------------------------------- #
# Data model (slotted for memory efficiency)
# --------------------------------------------------------------------------- #
class TransitStop:
    __slots__ = ("stop_id", "name", "lat", "lon", "agency_id", "system_node_id",
                 "footpaths", "footpath_idx", "idx", "rider_transit_time_sec")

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
        # Same list with the neighbour's dense index already resolved, built
        # once by the router. The relaxation loop runs on this: looking the
        # stop id up again on every visit cost more than the relaxation did.
        self.footpath_idx: List[Tuple[int, int]] = []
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


# --------------------------------------------------------------------------- #
# Per-query label storage
# --------------------------------------------------------------------------- #
class _SearchState:
    """
    Arrival / best / parent labels, allocated once per query and reused for
    every departure in it.

    A query sweeps up to a few hundred departure instants, and each one needs a
    clean (rounds x stops) label table. Rebuilding that table per departure cost
    more than the search itself: at 17k stops and 12 rounds it is ~200k list
    slots allocated before a single route is scanned, times every departure.

    Instead the tables live here and each departure records which indices it
    wrote. Resetting means walking those indices back to INF — proportional to
    the work actually done, not to the size of the network.
    """

    __slots__ = ("n_stops", "max_rounds", "arrival", "best", "parent",
                 "touched", "touched_best")

    def __init__(self, n_stops: int, max_rounds: int):
        self.n_stops = n_stops
        self.max_rounds = max_rounds
        self.arrival: List[List[float]] = [[INF] * n_stops for _ in range(max_rounds + 1)]
        self.best: List[float] = [INF] * n_stops
        self.parent: List[dict] = [dict() for _ in range(max_rounds + 1)]
        self.touched: List[List[int]] = [[] for _ in range(max_rounds + 1)]
        self.touched_best: List[int] = []

    def reset(self) -> None:
        for k, written in enumerate(self.touched):
            if written:
                arr = self.arrival[k]
                for idx in written:
                    arr[idx] = INF
                written.clear()
            self.parent[k].clear()
        best = self.best
        for idx in self.touched_best:
            best[idx] = INF
        self.touched_best.clear()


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
        self._build_footpath_indices()

        # Spatial grid for fast (lat, lon) -> nearest-stops queries (address mode).
        # 1 km cells: the ring expansion in nearest_stops() stops as soon as the
        # K-th candidate is provably closest, so fine cells mean it can stop
        # early. The old cell was sized from the maximum search radius (~40 km),
        # which put most of the network in a single cell and made every
        # "nearby stops" lookup a full scan.
        self._coord_grid_cell_deg = _GRID_CELL_M / 111000.0
        self._coord_grid, _ = build_spatial_grid(stops_dict, self._coord_grid_cell_deg)

        # Reusable per-query label storage (see _SearchState).
        self._search_state: Optional[_SearchState] = None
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

    def _build_footpath_indices(self) -> None:
        """Resolve every footpath's destination to its dense index, once."""
        for stop in self.stops.values():
            stop.footpath_idx = [
                (self._ensure_stop_idx(to_sid), walk_s)
                for to_sid, walk_s in stop.footpaths
                if to_sid in self.stops
            ]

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

    # ----- public query (single source -> single target) ----- #
    def query_range(self, source_stop_id, target_stop_id,
                    departure_time_seconds=None, window_after=None, window_before=None,
                    min_transfers: int = 0, max_transfers: Optional[int] = None,
                    settings: Optional[RuntimeSettings] = None):
        if source_stop_id not in self.stops or target_stop_id not in self.stops:
            return {"journeys": []}

        settings = settings or DEFAULT_SETTINGS
        win_start, win_end, user_requested_dep, seed = self._resolve_window(
            departure_time_seconds, window_before, window_after
        )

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

        # Source seed = source itself + every stop reachable by footpath.
        source_seeds: Dict[str, int] = {source_stop_id: 0}
        for to_sid, walk_s in self.stops[source_stop_id].footpaths:
            source_seeds[to_sid] = min(source_seeds.get(to_sid, INF), walk_s)
        target_seeds: Dict[str, int] = {target_stop_id: 0}

        departures = self._collect_departures(
            source_seeds, win_start, win_end, settings,
            user_requested_dep_sec=user_requested_dep,
        )
        if not departures:
            departures = [seed]

        result = self._run_profile(
            source_seeds=source_seeds,
            target_seeds=target_seeds,
            departures=departures,
            win_start=win_start,
            win_end=win_end,
            settings=settings,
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
                        exhaustive: bool = False,
                        settings: Optional[RuntimeSettings] = None):
        """
        Coordinate-aware RAPTOR.

        source_seeds: {stop_id: access_seconds_from_pin_to_stop}
        target_seeds: {stop_id: egress_seconds_from_stop_to_pin}

        Both 'pure-node' (single-entry dict with value 0) and 'pure-address'
        (dict of many nearby stops) seeds funnel through here, so all four
        cases (node->node, node->addr, addr->node, addr->addr) share one path.

        `exhaustive=True` disables the k+1 round stop for this query, scanning
        every round up to the ceiling. The long-access fallback needs it: its
        widened target seeds can put a far stop within reach on round 1 behind
        a very long egress leg, and stopping early would hide the transfer that
        actually drops the rider at the door.

        Returns legs between real stops; the caller prepends/appends the
        walking (or rideshare) legs from the pin to the first/last stop.
        """
        if not source_seeds or not target_seeds:
            return {"journeys": []}

        settings = settings or DEFAULT_SETTINGS

        # Drop unknown stops defensively.
        source_seeds = {sid: int(w) for sid, w in source_seeds.items() if sid in self.stops}
        target_seeds = {sid: int(w) for sid, w in target_seeds.items() if sid in self.stops}
        if not source_seeds or not target_seeds:
            return {"journeys": []}

        win_start, win_end, user_requested_dep, seed = self._resolve_window(
            departure_time_seconds, window_before, window_after
        )

        departures = self._collect_departures(
            source_seeds, win_start, win_end, settings,
            user_requested_dep_sec=user_requested_dep,
        )
        if not departures:
            departures = [seed]

        return self._run_profile(
            source_seeds=source_seeds,
            target_seeds=target_seeds,
            departures=departures,
            win_start=win_start,
            win_end=win_end,
            settings=settings,
            min_transfers=min_transfers,
            max_transfers=max_transfers,
            user_requested_dep_sec=user_requested_dep,
            exhaustive=exhaustive,
        )

    # ----- window resolution ----- #
    @staticmethod
    def _resolve_window(departure_time_seconds, window_before, window_after):
        """
        (win_start, win_end, user_requested_dep, fallback_seed).

        A caller-supplied window (AZ3 always sends one) wins over anything in
        the env. `user_requested_dep` is the exact instant the rider asked to
        leave, which carpool boarding and the window filter both key off.
        """
        if departure_time_seconds is None and window_before is None and window_after is None:
            win_start, win_end = CONFIG.window_bounds()
            return win_start, win_end, None, win_start

        if window_before is not None or window_after is not None:
            dep = (CONFIG.departure_seconds() if departure_time_seconds is None
                   else int(departure_time_seconds))
            before = CONFIG.TIME_WINDOW_BEFORE_SEC if window_before is None else int(window_before)
            after = CONFIG.TIME_WINDOW_AFTER_SEC if window_after is None else int(window_after)
            return dep - before, dep + after, dep, dep

        win_start, win_end = CONFIG.window_bounds(departure_time_seconds)
        return win_start, win_end, departure_time_seconds, win_start

    # ----- departure enumeration (time-window pre-filter) ----- #
    def _collect_departures(self, source_seeds: Dict[str, int],
                            win_start: int, win_end: int,
                            settings: RuntimeSettings,
                            user_requested_dep_sec: Optional[int] = None) -> List[int]:
        deps = set()
        carpool_max_wait = settings.carpool_max_wait_sec
        routes = self.routes

        # Always sweep the caller's exact requested departure when it falls in
        # the window — required for late carpool boarding (ride at 12:05, user
        # searches 12:08).
        if user_requested_dep_sec is not None:
            if win_start <= int(user_requested_dep_sec) <= win_end:
                deps.add(int(user_requested_dep_sec))

        # For each seed stop, translate every route departure inside the window
        # back into an effective origin departure: subtract the access leg AND
        # the rider transit time needed to actually board once there. Skipping
        # the latter would enumerate departures the hot-loop boarding check
        # then rejects, silently losing journeys.
        for stop_id, walk in source_seeds.items():
            stop = self.stops.get(stop_id)
            access = walk + (stop.rider_transit_time_sec if stop is not None else 0)
            for rid in self.stop_to_routes.get(stop_id, ()):
                route = routes.get(rid)
                pos = self.route_stop_index[rid][stop_id]
                dep_list, _ = self.route_pos_trips[rid][pos]
                is_carpool = route is not None and route.agency_id == "CARPOOL"
                if is_carpool:
                    # A carpool driver waits, so a ride whose scheduled time has
                    # already passed is still catchable within carpool_max_wait.
                    for d in dep_list:
                        eff = d - access
                        if eff <= win_end and (d + carpool_max_wait) >= (win_start + access):
                            deps.add(eff)
                else:
                    lo = bisect_left(dep_list, win_start + access)
                    hi = bisect_right(dep_list, win_end + access)
                    for d in dep_list[lo:hi]:
                        deps.add(d - access)

        # Collapse departures a rider could not tell apart. Seed stops each have
        # their own access time, so one trip generates a different "leave by"
        # instant per seed — the raw list here runs to hundreds of entries a
        # median 27 seconds apart, and each one costs a full scan that then
        # produces a journey already found. Flooring to the minute is safe in
        # the direction that matters: leaving slightly earlier can only ever
        # catch strictly more vehicles, never fewer.
        exact = int(user_requested_dep_sec) if user_requested_dep_sec is not None else None
        by_minute: Dict[int, int] = {}
        for d in deps:
            minute = d // 60
            prev = by_minute.get(minute)
            if prev is None or d < prev:
                by_minute[minute] = d
        if exact is not None and win_start <= exact <= win_end:
            by_minute[exact // 60] = exact  # never lose the rider's own time

        ordered = sorted(by_minute.values())
        ceiling = max(1, CONFIG.MAX_DEPARTURES_CEILING)
        if len(ordered) > ceiling:
            # Thin evenly across the window rather than truncating one end, so
            # both early and late options survive.
            step = len(ordered) / ceiling
            thinned = [ordered[int(i * step)] for i in range(ceiling)]
            if exact is not None and exact in by_minute.values() and exact not in thinned:
                thinned[0] = exact
            ordered = sorted(set(thinned))
        return ordered

    # ----- per-query search state (allocated once, reused per departure) ----- #
    def _build_state(self, n_stops: int, max_rounds: int) -> "_SearchState":
        state = self._search_state
        if (state is None or state.n_stops < n_stops or state.max_rounds < max_rounds):
            state = _SearchState(n_stops, max_rounds)
            self._search_state = state
        else:
            state.reset()
        return state

    def _build_heuristic(self, target_seeds: Dict[str, int], n_stops: int) -> Optional[List[float]]:
        """
        Admissible lower bound on remaining travel time, one entry per stop.

        The bound has to hold for the CLOSEST target seed, not the average of
        them — an address destination can have dozens of seeds spread over
        kilometres, and a centroid-only bound overestimates for stops sitting
        near one edge of that spread, which prunes journeys that were valid.

        Computing a true per-stop minimum would cost stops x targets haversines
        (over a million on a real query). The triangle inequality gives the
        same guarantee for the price of one haversine per stop:

            dist(stop, nearest_target) >= dist(stop, centroid) - spread

        where `spread` is the farthest any target seed sits from the centroid.
        Dividing by a speed no vehicle exceeds turns the distance into a time
        that is never an over-estimate, which is exactly what admissibility
        requires.
        """
        stops = self.stops
        t_stops = [stops[sid] for sid in target_seeds if sid in stops]
        if not t_stops:
            return None

        t_lat = sum(s.lat for s in t_stops) / len(t_stops)
        t_lon = sum(s.lon for s in t_stops) / len(t_stops)
        spread_m = 0.0
        for s in t_stops:
            d = haversine_m(t_lat, t_lon, s.lat, s.lon)
            if d > spread_m:
                spread_m = d

        max_speed = CONFIG.ASTAR_MAX_SPEED_MPS
        heuristic = [0.0] * n_stops
        cos_t = math.cos(math.radians(t_lat))
        rad = math.radians
        sin = math.sin
        atan2 = math.atan2
        sqrt = math.sqrt
        for stop in stops.values():
            idx = stop.idx
            if idx < 0 or idx >= n_stops:
                continue
            d_lat = rad(t_lat - stop.lat)
            d_lon = rad(t_lon - stop.lon)
            a = (sin(d_lat / 2) ** 2
                 + math.cos(rad(stop.lat)) * cos_t * sin(d_lon / 2) ** 2)
            dist_m = 6371000.0 * 2 * atan2(sqrt(a), sqrt(1 - a)) - spread_m
            heuristic[idx] = dist_m / max_speed if dist_m > 0.0 else 0.0
        return heuristic

    # ----- profile query: every distinct departure variant in the window ----- #
    def _run_profile(self, source_seeds, target_seeds, departures,
                     win_start, win_end,
                     settings: RuntimeSettings,
                     min_transfers: int = 0, max_transfers: Optional[int] = None,
                     user_requested_dep_sec: Optional[int] = None,
                     exhaustive: bool = False):
        """
        Return every distinct journey whose effective origin departure falls
        inside the window — not just the single earliest-arrival one.

        Each departure gets its own earliest-arrival scan so that departure
        variants stay distinct (a shared-state sweep collapses journeys that
        reach the target at the same time). The expensive part of that used to
        be rebuilding a rounds x stops label table and an all-stops heuristic
        per departure; both are now built once per query and reused, which is
        where the bulk of the old runtime went.
        """
        n_stops = len(self._idx_to_stop_id)
        max_rounds = settings.round_ceiling()
        if max_transfers is not None:
            max_rounds = min(max_rounds, int(max_transfers) + 1)
        max_rounds = max(1, max_rounds)

        state = self._build_state(n_stops, max_rounds)
        heuristic = self._build_heuristic(target_seeds, n_stops)

        # Resolve seed ids once for the whole query.
        source_seed_items: List[Tuple[int, str, int]] = []
        source_zero_walk: set = set()
        for sid, walk in source_seeds.items():
            try:
                s_idx = self._ensure_stop_idx(sid)
            except KeyError:
                continue
            source_seed_items.append((s_idx, sid, int(walk)))
            if int(walk) == 0:
                source_zero_walk.add(s_idx)

        target_idx_to_walk: Dict[int, int] = {}
        for sid, walk in target_seeds.items():
            try:
                t_idx = self._ensure_stop_idx(sid)
            except KeyError:
                continue
            prev = target_idx_to_walk.get(t_idx)
            if prev is None or int(walk) < prev:
                target_idx_to_walk[t_idx] = int(walk)

        if not source_seed_items or not target_idx_to_walk:
            return {"journeys": []}

        merged: List[dict] = []
        seen: set = set()

        # Sweep departures latest-first and carry an arrival bound forward.
        #
        # A rider leaving EARLIER can always take the journey a later departure
        # found — just wait at the origin — so the best arrival for a later
        # departure is a valid upper bound for every earlier one. Handing that
        # bound to the next scan lets the A* test prune from the first round
        # instead of only after the scan has found something itself, which is
        # most of the work on a long cross-region trip.
        #
        # The bound carries slack worth one walk threshold. Without it the scan
        # would prune any journey arriving later than the best so far, which is
        # exactly where a slower option that saves the rider a long walk lives —
        # and those are the ones worth surfacing. Slack keeps them reachable
        # while still cutting off the genuinely hopeless.
        #
        # The bound is kept PER ROUND: arrival_bounds[k] is the best arrival of
        # any later journey using at most k rides. A single scalar let a later
        # 3-transfer journey prune an earlier 1-transfer one that arrives a few
        # minutes after it — Pareto-optimal on (arrival, transfers), yet cut —
        # so the rider was shown the same lines one run later, with long waits.
        bound_slack = max(0, settings.ondemand_walk_threshold_sec)
        arrival_bounds = [INF] * (max_rounds + 1)

        for dep in sorted(departures, reverse=True):
            state.reset()
            found = self._run_departure(
                state=state,
                heuristic=heuristic,
                dep_time=dep,
                arrival_bounds=list(arrival_bounds),
                source_seed_items=source_seed_items,
                source_zero_walk=source_zero_walk,
                target_idx_to_walk=target_idx_to_walk,
                source_seeds=source_seeds,
                settings=settings,
                max_rounds=max_rounds,
                win_start=win_start,
                win_end=win_end,
                min_transfers=min_transfers,
                max_transfers=max_transfers,
                user_requested_dep_sec=user_requested_dep_sec,
                exhaustive=exhaustive,
            )
            for j in found:
                rides = sum(1 for leg in j["legs"] if leg.get("type") == "transit")
                _lower_bounds(arrival_bounds, min(rides, max_rounds),
                              j["arrival_time"] + bound_slack)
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

        # Collapse journeys that ride the same vehicles.
        #
        # A GTFS trip_id identifies one specific run, so two journeys sharing a
        # trip sequence are the same vehicles boarded via slightly different
        # stops — different departure sweeps finding their own way onto the same
        # train, or the same train reached through neighbouring seed stops. A
        # rider sees one option, not sixteen differing by six seconds of walking.
        #
        # The survivor is the one that gets them to their door soonest;
        # arrival_time already includes the egress walk, so less walking wins
        # ties on its own. Successive runs of the same route keep their own
        # identity because they are genuinely different trips.
        best_by_trip_seq: Dict[tuple, dict] = {}
        for j in merged:
            key = tuple(leg.get("trip_id") for leg in j["legs"] if leg.get("type") == "transit")
            prev = best_by_trip_seq.get(key)
            if prev is None or (j["arrival_time"], j.get("target_walk_seconds", 0)) < \
                    (prev["arrival_time"], prev.get("target_walk_seconds", 0)):
                best_by_trip_seq[key] = j

        out = list(best_by_trip_seq.values())
        out.sort(key=lambda r: r["legs"][0]["departure_time"])
        return {"journeys": out}

    # ----- one earliest-arrival scan from one departure instant ----- #
    def _run_departure(self, *, state, heuristic, dep_time, arrival_bounds,
                       source_seed_items, source_zero_walk, target_idx_to_walk,
                       source_seeds, settings: RuntimeSettings, max_rounds,
                       win_start, win_end, min_transfers, max_transfers,
                       user_requested_dep_sec, exhaustive) -> List[dict]:
        # Local bindings for the hot loop.
        stops = self.stops
        routes = self.routes
        trips = self.trips
        stop_to_routes = self.stop_to_routes
        route_stop_index = self.route_stop_index
        route_pos_trips = self.route_pos_trips
        route_stop_idx_seq = self.route_stop_idx_seq
        idx_to_sid = self._idx_to_stop_id
        ensure_idx = self._ensure_stop_idx

        arrival = state.arrival
        best = state.best
        parent = state.parent
        touched = state.touched
        touched_best = state.touched_best

        buffer = settings.transfer_buffer_sec
        carpool_max_wait = settings.carpool_max_wait_sec
        astar = heuristic is not None

        # Best pin-effective arrival found so far, maintained incrementally.
        # The old code recomputed this by looping every target seed after every
        # single improvement, inside the innermost route scan.
        # Seeded from the previous (later) departure — see _run_profile.
        # bts[k] bounds journeys of at most k rides; `bt` is the bound for the
        # round being scanned, since a label in round k can only end in a
        # journey of k rides or more and bts is non-increasing in k.
        bts = arrival_bounds
        bt = bts[0]
        target_walk_of = target_idx_to_walk.get

        # ---- Seed round 0: origin -> each source-side stop ---- #
        marked: set = set()
        r0 = arrival[0]
        p0 = parent[0]
        t0 = touched[0]
        for s_idx, sid, walk in source_seed_items:
            arr = dep_time + walk
            if arr < r0[s_idx]:
                r0[s_idx] = arr
                t0.append(s_idx)
                if arr < best[s_idx]:
                    best[s_idx] = arr
                    touched_best.append(s_idx)
                    t_walk = target_walk_of(s_idx)
                    if t_walk is not None and arr + t_walk < bt:
                        _lower_bounds(bts, 0, arr + t_walk)
                        bt = bts[0]
                # A walk>0 parent marks a virtual entry from the origin pin;
                # the caller replaces it with a real walking / rideshare leg.
                p0[s_idx] = (("__PIN__", None, None, "walk", dep_time, arr, 0)
                             if walk > 0 else None)
                marked.add(s_idx)

        # Footpath relaxation on the round-0 frontier (sorted -> Early Pruning).
        for s_idx in list(marked):
            base_arr = r0[s_idx]
            if base_arr >= INF:
                continue
            budget = bt - base_arr
            for n_idx, walk_s in stops[idx_to_sid[s_idx]].footpath_idx:
                if walk_s >= budget:  # sorted ascending -> nothing later helps
                    break
                new_arr = base_arr + walk_s
                if new_arr < r0[n_idx]:
                    r0[n_idx] = new_arr
                    t0.append(n_idx)
                    if new_arr < best[n_idx]:
                        best[n_idx] = new_arr
                        touched_best.append(n_idx)
                        t_walk = target_walk_of(n_idx)
                        if t_walk is not None and new_arr + t_walk < bt:
                            _lower_bounds(bts, 0, new_arr + t_walk)
                            bt = bts[0]
                        budget = bt - base_arr
                    p0[n_idx] = (idx_to_sid[s_idx], None, None, "walk",
                                 base_arr, new_arr, 0)
                    marked.add(n_idx)

        # ---- Main rounds ---- #
        # k+1 rule: once the shallowest journey is found at round k, keep
        # scanning `extra_transfer_rounds` more rounds and then stop. A direct
        # trip that leaves the rider with a long walk at both ends can lose to
        # a one-transfer trip that drops them at the door, so the level below
        # the first hit is always worth looking at — the levels below THAT
        # almost never are, and they are what made deep searches slow.
        #
        # "Stop" counts from the last round that got the rider to the
        # destination SOONER, not from the first hit: a slow one-transfer trip
        # must not end the search before the three-transfer trip that arrives
        # twenty minutes earlier. (The old single arrival bound hid shallow hits
        # and so extended the search by accident; per-round bounds expose them.)
        extra_rounds = 0 if exhaustive else max(0, settings.extra_transfer_rounds)
        first_hit_round: Optional[int] = None
        last_gain_round = 0

        for k in range(1, max_rounds + 1):
            routes_to_scan: Dict[str, int] = {}
            bt = bts[k]
            round_start_bt = bt
            prev_arrival = arrival[k - 1]
            prev_parent = parent[k - 1]

            # "Ready to board" time per marked stop for this round. Round 1 is
            # origin access (the boarding stop's own rider transit time, once).
            # Rounds >= 2 are transfers: alighting stop's rider transit time
            # (off the vehicle and out) plus the boarding stop's (in and onto
            # the next) — the same stop on both sides when the transfer needed
            # no walk. Mirrors AZ3's Neo4j rider_transit_time handling.
            board_ready: Dict[int, float] = {}
            for s_idx in marked:
                raw_arr = prev_arrival[s_idx]
                if raw_arr >= INF:
                    continue
                if astar and bt < INF and raw_arr + heuristic[s_idx] > bt:
                    continue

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
            cur_touched = touched[k]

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

                for pos in range(start_pos, len(route_stops)):
                    stop_id = route_stops[pos]
                    s_idx = stop_idx_seq[pos]

                    # alight: improve arrival if the boarded trip gets here sooner
                    if cur_trip is not None:
                        arr_time = trip_arr[pos] + board_delay
                        if arr_time < best[s_idx] and arr_time < bt:
                            cur_arrival[s_idx] = arr_time
                            cur_touched.append(s_idx)
                            best[s_idx] = arr_time
                            touched_best.append(s_idx)
                            cur_parent[s_idx] = (board_stop_id, cur_trip, board_stop_id,
                                                 "transit", board_time, arr_time, board_delay)
                            marked.add(s_idx)
                            t_walk = target_walk_of(s_idx)
                            if t_walk is not None and arr_time + t_walk < bt:
                                _lower_bounds(bts, k, arr_time + t_walk)
                                bt = bts[k]

                    # board: can an earlier trip be caught from a prior round?
                    prev = prev_arrival[s_idx]
                    if prev < INF:
                        min_dep = board_ready.get(s_idx, prev) + (buffer if k > 1 else 0)
                        # At the picked boarding node (walk=0) the rider is
                        # already standing there at the sweep departure, so no
                        # rider transit time before a flex carpool board.
                        if is_carpool and k == 1 and s_idx in source_zero_walk:
                            min_dep = prev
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
                            # Every scheduled departure has passed, but a driver
                            # waits: board late and shift the whole ride by the
                            # wait, which is reported to the rider as a delay.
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

            # footpath relaxation on newly-improved stops (Early Pruning again)
            for s_idx in list(marked):
                base_arr = cur_arrival[s_idx]
                if base_arr >= INF:
                    continue
                budget = bt - base_arr
                if budget <= 0:
                    continue
                for n_idx, walk_s in stops[idx_to_sid[s_idx]].footpath_idx:
                    if walk_s >= budget:
                        break
                    new_arr = base_arr + walk_s
                    if new_arr < best[n_idx]:
                        cur_arrival[n_idx] = new_arr
                        cur_touched.append(n_idx)
                        best[n_idx] = new_arr
                        touched_best.append(n_idx)
                        cur_parent[n_idx] = (idx_to_sid[s_idx], None, None, "walk",
                                             base_arr, new_arr, 0)
                        marked.add(n_idx)
                        t_walk = target_walk_of(n_idx)
                        if t_walk is not None and new_arr + t_walk < bt:
                            _lower_bounds(bts, k, new_arr + t_walk)
                            bt = bts[k]
                        budget = bt - base_arr
                        if budget <= 0:
                            break

            if not marked:
                break  # nothing improved this round -> the search is exhausted

            if bt < round_start_bt:
                last_gain_round = k

            if not exhaustive:
                if first_hit_round is None and (k - 1) >= int(min_transfers):
                    for t_idx in target_idx_to_walk:
                        if arrival[k][t_idx] < INF:
                            first_hit_round = k
                            break
                if (first_hit_round is not None
                        and k >= max(first_hit_round, last_gain_round) + extra_rounds):
                    break

        # ---- Harvest journeys to any target seed ---- #
        raw: List[dict] = []
        for k in range(1, max_rounds + 1):
            arr_k = arrival[k]
            for t_idx, walk in target_idx_to_walk.items():
                arr = arr_k[t_idx]
                if arr >= INF:
                    continue
                # Egress rider transit time: off the vehicle and out of the
                # stop before the rider can walk to the pin. Mirrors the
                # origin-side charge.
                egress_rtt = stops[idx_to_sid[t_idx]].rider_transit_time_sec
                raw.append({
                    "arrival_time": arr + egress_rtt + walk,   # pin-effective
                    "stop_arrival": arr,
                    "target_stop_idx": t_idx,
                    "target_walk": walk,
                    "target_egress_rtt": egress_rtt,
                    "num_transfers": k - 1,
                    "round": k,
                })

        # Reconstruct BEFORE filtering. The access walk is only knowable once
        # the path exists (it depends which stop the journey actually boards
        # at), and it is the deciding number in the case that matters most:
        # a direct train reached after a 20-minute walk versus a bus two
        # minutes away that connects to the same train. Filtering on the
        # egress walk alone — all this could see beforehand — dropped the bus
        # option as "more transfers, later arrival, same final walk" without
        # ever noticing it saved the rider eighteen minutes on foot.
        candidates: List[dict] = []
        for j in raw:
            if j["num_transfers"] < int(min_transfers):
                continue
            if max_transfers is not None and j["num_transfers"] > int(max_transfers):
                continue
            if settings.max_transfers is not None and j["num_transfers"] > settings.max_transfers:
                continue
            tgt_sid = idx_to_sid[j["target_stop_idx"]]
            legs = self._reconstruct_path(tgt_sid, j["round"], parent, source_seeds)
            if not legs:
                continue
            first_transit = next((leg for leg in legs if leg.get("type") == "transit"), legs[0])
            j["legs"] = legs
            j["target_stop_id"] = tgt_sid
            j["access_walk"] = int(source_seeds.get(first_transit.get("from_stop_id"), 0))
            j["total_walk"] = j["access_walk"] + j["target_walk"]
            candidates.append(j)

        results: List[dict] = []
        for j in _filter_pareto_optimal(candidates):
            legs = j["legs"]
            tgt_sid = j["target_stop_id"]
            self._normalize_carpool_output_legs(legs, user_requested_dep_sec)

            # Keep only journeys whose EFFECTIVE ORIGIN DEPARTURE — the moment
            # the rider leaves the origin — is inside the window. That is the
            # first transit leg's departure minus the access leg and the
            # boarding stop's rider transit time, not the raw board time:
            # otherwise a journey that leaves at 17:56 and boards at 18:10
            # after a 14-minute walk is wrongly dropped by an 18:00 cutoff.
            # Arrival time is never used for filtering.
            first_transit_leg = next((leg for leg in legs if leg.get("type") == "transit"), legs[0])
            access_walk = j["access_walk"]
            board_stop = stops.get(first_transit_leg.get("from_stop_id"))
            access_rtt = board_stop.rider_transit_time_sec if board_stop is not None else 0
            if user_requested_dep_sec is not None:
                # The caller's anchor IS the origin departure; do not
                # re-subtract access after carpool delay normalisation.
                eff_dep = int(user_requested_dep_sec)
            else:
                eff_dep = legs[0]["departure_time"] - access_walk - access_rtt
            if not (win_start <= eff_dep <= win_end):
                continue

            results.append({
                "arrival_time": self._pin_arrival_from_legs(
                    legs, tgt_sid, j["target_walk"], j["target_egress_rtt"]
                ),
                "stop_arrival": j["stop_arrival"],
                "target_stop_id": tgt_sid,
                "target_walk_seconds": j["target_walk"],
                "target_egress_rider_transit_seconds": j["target_egress_rtt"],
                "source_rider_transit_seconds": access_rtt,
                "user_requested_departure_sec": user_requested_dep_sec,
                "num_transfers": j["num_transfers"],
                "legs": legs,
            })
        return results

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
        max_guard = (CONFIG.MAX_ROUNDS_CEILING + 1) * 4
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
    """
    Keep journeys non-dominated on (arrival_time, num_transfers, egress walk).

    Walking is the third criterion for a reason. On (arrival, transfers) alone
    this filter threw away exactly the journey the rider most wanted to see: a
    direct trip that leaves them a 20-minute walk at the end beats a
    one-transfer trip on both counts, so the one-transfer option that drops
    them at the door was deleted here — before the walk-aware ranking further
    downstream ever got to look at it.

    Walk here is the rider's TOTAL time on foot — access plus egress — which
    is why the caller reconstructs the legs before calling this. The server
    then applies the same rule with departure time added, once journeys from
    every departure in the window sit side by side.

    The candidate list is rounds x target seeds — tens of entries — so the
    pairwise comparison is cheaper than the sort it replaces would need to be.
    """
    if not journeys:
        return []
    scored = [(j, j["arrival_time"], j["num_transfers"],
               j.get("total_walk", j.get("target_walk", 0)))
              for j in journeys]
    pareto = []
    for j, arr, nt, walk in scored:
        dominated = False
        for other, o_arr, o_nt, o_walk in scored:
            if other is j:
                continue
            if (o_arr <= arr and o_nt <= nt and o_walk <= walk
                    and (o_arr < arr or o_nt < nt or o_walk < walk)):
                dominated = True
                break
        if not dominated:
            pareto.append(j)
    return pareto
