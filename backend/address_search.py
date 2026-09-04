"""
Address / coordinate-based journey planning helpers.

This is the glue layer between the user's "pin on a map" (an arbitrary lat/lon
or an address that just got geocoded) and the in-memory RAPTOR router that
only knows about stop_ids.

Responsibilities
----------------
1. Translate (lat, lon) -> K nearest GTFS stops, with walking seconds for each.
2. Optionally use OSRM walking to compute the ACCURATE walking polyline and
   duration from the pin to the chosen entry/exit stop (used purely for
   visualisation + for the precise walking minutes shown to the user).
3. Build the source_seeds / target_seeds dicts that the RAPTOR engine needs.
4. Attach the address-pin <-> first/last-stop walking legs to the final
   journey so the frontend can draw a single continuous polyline.

Falls back to straight-line haversine if OSRM is unreachable.
"""

from __future__ import annotations

import asyncio
from typing import Dict, List, Optional, Tuple

from config import CONFIG
from osrm_client import driving_client, haversine_km, walking_client


# --------------------------------------------------------------------------- #
# Data shapes
# --------------------------------------------------------------------------- #
class EndPoint:
    """
    Either a known transit stop (`stop_id`) or an arbitrary pinned coordinate
    (lat, lon, optional address label).

    The four routing cases (node->node, node->addr, addr->node, addr->addr)
    are all handled by combining two EndPoints.
    """
    __slots__ = ("kind", "stop_id", "lat", "lon", "address")

    def __init__(self, kind: str, stop_id: Optional[str] = None,
                 lat: Optional[float] = None, lon: Optional[float] = None,
                 address: Optional[str] = None):
        if kind not in ("stop", "coords"):
            raise ValueError(f"Invalid EndPoint kind: {kind}")
        self.kind = kind
        self.stop_id = stop_id
        self.lat = lat
        self.lon = lon
        self.address = address

    @classmethod
    def from_dict(cls, raw: dict) -> "EndPoint":
        if not isinstance(raw, dict):
            raise ValueError("Endpoint must be an object")
        if raw.get("stop_id"):
            return cls(kind="stop", stop_id=str(raw["stop_id"]))
        lat = raw.get("lat") if "lat" in raw else (raw.get("coords") or {}).get("lat")
        lon = raw.get("lon") if "lon" in raw else (raw.get("coords") or {}).get("lon")
        if lat is None or lon is None:
            raise ValueError("Endpoint requires either stop_id or {lat, lon}")
        return cls(kind="coords", lat=float(lat), lon=float(lon),
                   address=raw.get("address"))

    @property
    def is_coords(self) -> bool:
        return self.kind == "coords"

    def display_label(self, stops_cache) -> str:
        if self.kind == "stop":
            s = stops_cache.get(self.stop_id)
            return s.name if s else (self.stop_id or "")
        return self.address or f"{self.lat:.5f}, {self.lon:.5f}"


# --------------------------------------------------------------------------- #
# Seed building
# --------------------------------------------------------------------------- #
def _expand_seeds_from_point(
    router, lat: float, lon: float, k: int, max_radius_m: float, cap: int,
    *, log_label: str = "point",
) -> Dict[str, int]:
    """
    Shared K-NN + route-coverage seed expansion, anchored at an arbitrary
    (lat, lon). Used both for address pins (build_seeds) and for the
    node-mode fallback (build_node_fallback_seeds), which anchors at the
    picked stop's own coordinates instead of a pin's.

    Two complementary seed sets, merged and capped:
      1. **K nearest stops** — local access, small walk seconds. Feeds
         the common case where the anchor is next to a stop.
      2. **Route-coverage set** — the CLOSEST stop of every distinct
         route within ``max_radius_m``. Guarantees that a direct ride
         starting from a farther stop is not missed just because K
         nearest exhausted on a dense cluster serving only 1-2 routes.

    Total seed count is capped at ``cap`` — the closest entries win.
    """
    tiers = [t for t in CONFIG.nearest_stops_tiers() if t <= max_radius_m]
    if not tiers or tiers[-1] < max_radius_m:
        tiers.append(max_radius_m)

    nearest = router.nearest_stops_progressive(lat, lon, k, tiers)
    if not nearest and tiers:
        nearest = router.nearest_stops(lat, lon, k, tiers[-1])

    coverage = router.stops_covering_routes_within(lat, lon, max_radius_m)

    seeds: Dict[str, int] = {}
    for sid, _d_m, walk_s in nearest:
        seeds[sid] = min(seeds.get(sid, walk_s), walk_s)
    added_from_coverage = 0
    for sid, _d_m, walk_s in coverage:
        if sid in seeds:
            continue
        seeds[sid] = walk_s
        added_from_coverage += 1

    cap = max(1, int(cap))
    if len(seeds) > cap:
        # Keep the closest cap entries (smallest walk_seconds wins).
        trimmed = sorted(seeds.items(), key=lambda kv: kv[1])[:cap]
        seeds = dict(trimmed)

    print(
        f"[seeds] {log_label} ({lat:.5f},{lon:.5f}) "
        f"nearest={len(nearest)} route_coverage_added={added_from_coverage} "
        f"total_seeds={len(seeds)} radius_m={int(max_radius_m)}"
    )

    return seeds


def build_seeds(endpoint: EndPoint, router, *, k: Optional[int] = None,
                max_radius_m: Optional[float] = None) -> Dict[str, int]:
    """
    Build the {stop_id: walk_seconds} dict that the RAPTOR engine consumes.

    * NODE mode (stop endpoint):
        -> ``{stop_id: 0}``. Only the picked node itself is seeded; the
        RAPTOR engine then relaxes footpaths, which are built exclusively
        from same-system-node membership, so the search naturally walks
        between agency nodes that share a system node without any long
        cross-system walks. If this yields no usable journey, the caller
        falls back to ``build_node_fallback_seeds()`` below.

    * ADDRESS mode (coords endpoint):
        K nearest stops + route-coverage stops via ``_expand_seeds_from_point``,
        capped at ``ADDRESS_ACCESS_MAX_SEEDS`` (60 by default).

    The straight-line walk seconds are sufficient for the engine — accurate
    OSRM walking is only computed for the chosen entry/exit stops in the
    post-processing pass (at most 2 OSRM calls per query).
    """
    if endpoint.kind == "stop":
        if endpoint.stop_id not in router.stops:
            raise ValueError(f"Unknown stop: {endpoint.stop_id}")
        return {endpoint.stop_id: 0}

    k = k or CONFIG.NEAREST_STOPS_K

    address_cap = float(CONFIG.ADDRESS_ACCESS_WALK_MAX_M)
    effective_max = max_radius_m if (max_radius_m is not None and max_radius_m > 0) else address_cap
    effective_max = min(float(effective_max), address_cap)

    return _expand_seeds_from_point(
        router, endpoint.lat, endpoint.lon, k, effective_max,
        CONFIG.ADDRESS_ACCESS_MAX_SEEDS, log_label="address pin",
    )


def build_node_fallback_seeds(endpoint: EndPoint, router, *, k: Optional[int] = None,
                              max_radius_m: Optional[float] = None) -> Dict[str, int]:
    """
    Fallback seed set for a NODE endpoint whose primary ``{stop_id: 0}`` seed
    produced zero usable journeys. Mirrors the address-mode K-NN +
    route-coverage expansion, anchored at the picked stop's own coordinates
    instead of a pin's, always keeping the originally picked stop seeded at
    walk-cost 0 alongside the nearby alternatives.
    """
    if endpoint.kind != "stop":
        raise ValueError("build_node_fallback_seeds requires a stop endpoint")
    if endpoint.stop_id not in router.stops:
        raise ValueError(f"Unknown stop: {endpoint.stop_id}")

    stop = router.stops[endpoint.stop_id]
    k = k or CONFIG.NODE_FALLBACK_K
    max_r = float(max_radius_m or CONFIG.NODE_FALLBACK_WALK_MAX_M)

    expanded = _expand_seeds_from_point(
        router, stop.lat, stop.lon, k, max_r,
        CONFIG.NODE_FALLBACK_MAX_SEEDS, log_label=f"node fallback ({endpoint.stop_id})",
    )

    seeds: Dict[str, int] = {endpoint.stop_id: 0}
    for sid, walk_s in expanded.items():
        if sid != endpoint.stop_id:
            seeds[sid] = walk_s

    cap = max(1, int(CONFIG.NODE_FALLBACK_MAX_SEEDS))
    if len(seeds) > cap:
        rest = sorted((kv for kv in seeds.items() if kv[0] != endpoint.stop_id), key=lambda kv: kv[1])
        seeds = {endpoint.stop_id: 0, **dict(rest[:cap - 1])}

    return seeds


def build_long_access_seeds(
    endpoint: EndPoint,
    router,
    base_seeds: Optional[Dict[str, int]] = None,
    *,
    k: Optional[int] = None,
    max_radius_m: Optional[float] = None,
) -> Tuple[Dict[str, int], set]:
    """
    Seed set for the "transit desert" fallback: the pin has no usable transit
    inside ``ADDRESS_ACCESS_WALK_MAX_M``, so reach out to
    ``LONG_ACCESS_MAX_M`` (AZ3's `hubNodeDistance`) and let the rider get to
    that far stop by RIDESHARE rather than on foot.

    Returns ``(seeds, ride_access_stop_ids)``.

    Seed cost is priced by mode, which is the whole point of this function:

      * within ``LONG_ACCESS_RIDE_THRESHOLD_M``  -> walk seconds (unchanged)
      * beyond it                                -> DRIVE seconds

    Pricing a 7.9 mi access leg as a walk would put the rider on the road ~3.5
    hours before the train they are supposed to catch, and
    ``_collect_departures`` would enumerate boardings 3.5 hours into the
    future. Driving it (~13 min) reproduces AZ3's graph search exactly: leave
    home at 21:15, rideshare to West Dublin/Pleasanton, board BART at 21:28.

    ``base_seeds`` (the normal address seeds the primary attempt already
    computed) are merged in at their original cost, so the returned set is a
    strict superset of what was already tried — the retry can only add
    journeys, never remove them.
    """
    if endpoint.kind == "stop":
        stop = router.stops.get(endpoint.stop_id)
        if stop is None:
            raise ValueError(f"Unknown stop: {endpoint.stop_id}")
        lat, lon, label = stop.lat, stop.lon, f"node {endpoint.stop_id}"
    else:
        lat, lon, label = endpoint.lat, endpoint.lon, "address pin"

    k = k or CONFIG.LONG_ACCESS_K
    max_r = float(max_radius_m or CONFIG.LONG_ACCESS_MAX_M)
    ride_threshold_m = float(CONFIG.LONG_ACCESS_RIDE_THRESHOLD_M)
    drive_speed = max(float(CONFIG.LONG_ACCESS_DRIVE_SPEED_MPS), 0.1)
    walk_speed = max(float(CONFIG.WALK_SPEED_MPS), 0.1)

    # Closest distance per candidate stop, from both the K-NN pass (local
    # access) and the route-coverage pass (the closest stop of every distinct
    # route in range — this is what actually reaches a far BART station).
    nearest = router.nearest_stops(lat, lon, k, max_r)
    coverage = router.stops_covering_routes_within(lat, lon, max_r)

    distance_by_stop: Dict[str, float] = {}
    for sid, d_m, _walk_s in list(nearest) + list(coverage):
        prev = distance_by_stop.get(sid)
        if prev is None or d_m < prev:
            distance_by_stop[sid] = d_m

    # Trim by DISTANCE, not by cost: a drive-priced 6 mi stop is "cheaper" in
    # seconds than a walk-priced 1 km one, so a cost-based trim would evict the
    # nearby stops first — exactly backwards.
    cap = max(1, int(CONFIG.LONG_ACCESS_MAX_SEEDS))
    ordered = sorted(distance_by_stop.items(), key=lambda kv: kv[1])[:cap]

    seeds: Dict[str, int] = {}
    ride_access_stop_ids: set = set()
    far_count = 0
    for sid, d_m in ordered:
        if d_m > ride_threshold_m:
            seeds[sid] = max(1, int(d_m / drive_speed))
            ride_access_stop_ids.add(sid)
            far_count += 1
        else:
            seeds[sid] = max(0, int(d_m / walk_speed))

    # Merge the already-tried near seeds back in at their original (walk) cost.
    for sid, cost in (base_seeds or {}).items():
        existing = seeds.get(sid)
        if existing is None or int(cost) < existing:
            seeds[sid] = int(cost)
        ride_access_stop_ids.discard(sid)

    print(
        f"[long-access] {label} ({lat:.5f},{lon:.5f}) "
        f"seeds={len(seeds)} (ride-access={far_count}) "
        f"radius_m={int(max_r)} ride_threshold_m={int(ride_threshold_m)}"
    )

    return seeds, ride_access_stop_ids


# --------------------------------------------------------------------------- #
# Leg helpers — endpoint walks attach to the true board/alight stops, not
# necessarily legs[0] / legs[-1] (those can be same-system-node footpaths).
# --------------------------------------------------------------------------- #
def _first_transit_board_stop_id(legs: List[dict]) -> Optional[str]:
    for leg in legs:
        if leg.get("type") == "transit":
            return leg.get("from_stop_id")
    return legs[0].get("from_stop_id") if legs else None


def _last_transit_alight_stop_id(legs: List[dict]) -> Optional[str]:
    for leg in reversed(legs):
        if leg.get("type") == "transit":
            return leg.get("to_stop_id")
    return legs[-1].get("to_stop_id") if legs else None


def _egress_stop_id(journey: dict, legs: List[dict]) -> Optional[str]:
    """Stop the rider walks FROM to reach the destination pin."""
    return journey.get("target_stop_id") or _last_transit_alight_stop_id(legs)


# --------------------------------------------------------------------------- #
# Accurate walking legs (OSRM)
# --------------------------------------------------------------------------- #
async def compute_walking_leg(
    from_lat: float, from_lon: float,
    to_lat: float, to_lon: float,
) -> dict:
    """
    Return {'duration_s', 'distance_m', 'shape': [[lat, lon], ...], 'source'}.
    Always attempts OSRM walking when enabled so map polylines follow roads.
    Falls back to a haversine straight line only when OSRM is unreachable or
    returns no route.
    """
    straight_dist_m = haversine_km(from_lat, from_lon, to_lat, to_lon) * 1000.0

    if CONFIG.ADDRESS_OSRM_WALK_ENABLED:
        try:
            walker = walking_client()
            res = await walker.route(
                [(from_lon, from_lat), (to_lon, to_lat)],
                allow_fallback=False,
            )
            shape = [[lat, lon] for lon, lat in res["geometry"]]
            if len(shape) >= 2:
                return {
                    "duration_s": float(res["duration_s"]),
                    "distance_m": float(res["distance_m"]),
                    "shape": shape,
                    "source": "osrm",
                }
        except Exception as exc:
            print(f"[address] OSRM walk failed ({straight_dist_m:.0f}m): {exc}; using straight line.")

    return {
        "duration_s": straight_dist_m / max(CONFIG.WALK_SPEED_MPS, 0.1),
        "distance_m": straight_dist_m,
        "shape": [[from_lat, from_lon], [to_lat, to_lon]],
        "source": "haversine",
    }


async def compute_walking_legs_batch(specs: List[Tuple[float, float, float, float]]) -> List[dict]:
    """Run several OSRM walking calls in parallel via asyncio.gather."""
    if not specs:
        return []
    coros = [compute_walking_leg(a, b, c, d) for a, b, c, d in specs]
    return list(await asyncio.gather(*coros, return_exceptions=False))


async def compute_driving_leg(
    from_lat: float, from_lon: float,
    to_lat: float, to_lon: float,
) -> dict:
    """
    Driving equivalent of :func:`compute_walking_leg`, used for a long access
    leg the rider covers by rideshare rather than on foot (see
    ``build_long_access_seeds``). Same return shape, so both modes flow through
    the same post-processing.
    """
    straight_dist_m = haversine_km(from_lat, from_lon, to_lat, to_lon) * 1000.0
    try:
        driver = driving_client()
        res = await driver.route(
            [(from_lon, from_lat), (to_lon, to_lat)],
            allow_fallback=False,
        )
        shape = [[lat, lon] for lon, lat in res["geometry"]]
        if len(shape) >= 2:
            return {
                "duration_s": float(res["duration_s"]),
                "distance_m": float(res["distance_m"]),
                "shape": shape,
                "source": "osrm",
            }
    except Exception as exc:
        print(f"[address] OSRM drive failed ({straight_dist_m:.0f}m): {exc}; using straight line.")

    return {
        "duration_s": straight_dist_m / max(CONFIG.LONG_ACCESS_DRIVE_SPEED_MPS, 0.1),
        "distance_m": straight_dist_m,
        "shape": [[from_lat, from_lon], [to_lat, to_lon]],
        "source": "haversine",
    }


# --------------------------------------------------------------------------- #
# Destination egress simplification (drop useless final transfer legs)
# --------------------------------------------------------------------------- #
def _walk_seconds_if_reachable(
    from_lat: float,
    from_lon: float,
    to_lat: float,
    to_lon: float,
) -> Optional[int]:
    """Walk seconds from a stop to the destination pin, or None if beyond cap."""
    dist_m = haversine_km(from_lat, from_lon, to_lat, to_lon) * 1000.0
    if dist_m > float(CONFIG.ADDRESS_ACCESS_WALK_MAX_M):
        return None
    return max(1, int(dist_m / max(CONFIG.WALK_SPEED_MPS, 0.1)))


def simplify_journey_destination_egress(
    journey: dict,
    dest_lat: float,
    dest_lon: float,
    stops,
) -> dict:
    """
    If the rider can walk from an earlier stop to the destination pin, drop
    any remaining transit legs (the "useless second leg" case).

    Example (Google-style):
        bus leg 1 -> walk to destination
    instead of:
        bus leg 1 -> walk transfer -> bus leg 2 -> walk to destination
    when the transfer point is already within walking distance of the pin.
    """
    legs = journey.get("legs") or []
    if len(legs) < 2:
        return journey

    transit_total = sum(1 for leg in legs if leg.get("type") == "transit")
    if transit_total < 2:
        return journey

    for i, leg in enumerate(legs[:-1]):
        if leg.get("type") not in ("transit", "walk"):
            continue
        stop_id = leg.get("to_stop_id")
        if not stop_id:
            continue
        stop = stops.get(stop_id)
        if stop is None:
            continue

        walk_s = _walk_seconds_if_reachable(stop.lat, stop.lon, dest_lat, dest_lon)
        if walk_s is None:
            continue

        transit_before = sum(1 for l in legs[: i + 1] if l.get("type") == "transit")
        if transit_before < 1 or transit_before >= transit_total:
            continue

        arr = int(leg.get("arrival_time", 0))
        # The simplified journey now ends at an EARLIER stop than the
        # original search target, so its egress rider transit time (get off
        # + out) must be recomputed for THIS stop — the original journey's
        # target_egress_rider_transit_seconds belongs to a different stop.
        egress_rtt = int(getattr(stop, "rider_transit_time_sec", 0) or 0)
        simplified = dict(journey)
        simplified["legs"] = legs[: i + 1]
        simplified["num_transfers"] = max(0, transit_before - 1)
        simplified["target_stop_id"] = stop_id
        simplified["target_walk_seconds"] = walk_s
        simplified["target_egress_rider_transit_seconds"] = egress_rtt
        simplified["stop_arrival"] = arr
        simplified["arrival_time"] = arr + egress_rtt + walk_s
        simplified["egress_simplified"] = True
        print(
            f"[egress] simplified {transit_total}-leg journey -> "
            f"{transit_before} transit leg(s) + {walk_s}s walk to pin "
            f"(stop {stop_id})"
        )
        return simplified

    return journey


def simplify_journeys_destination_egress(
    journeys: List[dict],
    dest_lat: float,
    dest_lon: float,
    stops,
) -> List[dict]:
    if not journeys:
        return []
    return [
        simplify_journey_destination_egress(j, dest_lat, dest_lon, stops)
        for j in journeys
    ]


def _journey_identity_key(journey: dict) -> tuple:
    legs = journey.get("legs") or []
    transit = tuple(
        leg.get("trip_id") or leg.get("from_stop_id")
        for leg in legs
        if leg.get("type") == "transit"
    )
    first_dep = legs[0].get("departure_time") if legs else None
    return (first_dep, transit, journey.get("target_stop_id"))


def filter_prefer_fewer_transfers(journeys: List[dict]) -> List[dict]:
    """
    Drop multi-transfer journeys when a fewer-transfer option arrives within
    TRANSFER_PREFERENCE_BUFFER_SEC (default 15 min) — matches Google Maps
    tendency to show walk-to-destination instead of a redundant last leg.
    """
    if not journeys:
        return []

    buffer_sec = max(0, int(CONFIG.TRANSFER_PREFERENCE_BUFFER_SEC))
    ordered = sorted(
        journeys,
        key=lambda j: (j.get("num_transfers", 99), j.get("arrival_time", 0)),
    )
    kept: List[dict] = []
    for j in ordered:
        nt = int(j.get("num_transfers", 0))
        arr = int(j.get("arrival_time", 0))
        dominated = any(
            int(k.get("num_transfers", 0)) < nt
            and int(k.get("arrival_time", 0)) <= arr + buffer_sec
            for k in kept
        )
        if dominated:
            continue
        kept.append(j)

    # De-duplicate identical simplified / original pairs.
    seen: set = set()
    unique: List[dict] = []
    for j in kept:
        key = _journey_identity_key(j)
        if key in seen:
            continue
        seen.add(key)
        unique.append(j)
    return unique


def annotate_journey_walk_seconds(
    journeys: List[dict],
    source_seeds: Dict[str, int],
    target_seeds: Dict[str, int],
    source_ride_stop_ids: Optional[set] = None,
    target_ride_stop_ids: Optional[set] = None,
) -> None:
    """
    Fill source_walk_seconds / target_walk_seconds on each journey in place,
    plus on-demand-ride recommendation flags (mirrors AZ3's own graph-search
    behaviour of offering a ride instead of walking once the access/egress
    walk exceeds a threshold). Raw-journey consumers (AZ3 via /api/query-raw)
    read these directly; formatted consumers (route-by-coords) get the
    equivalent flag on the Step via _build_address_walk_step.

    These are the STRAIGHT-LINE (haversine / WALK_SPEED_MPS) seed estimates
    RAPTOR uses internally for search performance — good enough to decide
    which stops are reachable, but they systematically UNDER-estimate real
    walking time/distance on anything but a perfectly straight street grid.
    `compute_accurate_endpoint_walks` below overwrites these with real OSRM
    walking-route values for the legs actually shown to the rider.
    """
    threshold = CONFIG.ONDEMAND_WALK_THRESHOLD_SEC
    source_ride_stop_ids = source_ride_stop_ids or set()
    target_ride_stop_ids = target_ride_stop_ids or set()
    for journey in journeys:
        legs = journey.get("legs") or []
        if not legs:
            continue
        board_stop = _first_transit_board_stop_id(legs)
        if board_stop and board_stop in source_seeds:
            journey["source_walk_seconds"] = int(source_seeds[board_stop])
        egress_stop = _egress_stop_id(journey, legs)
        if "target_walk_seconds" not in journey:
            if egress_stop and egress_stop in target_seeds:
                journey["target_walk_seconds"] = int(target_seeds[egress_stop])
        # Access legs seeded by the long-access fallback are covered by
        # rideshare, not on foot — their seed seconds are DRIVE seconds. Say so
        # explicitly so nothing downstream re-reads them as walking time.
        if board_stop and board_stop in source_ride_stop_ids:
            journey["source_access_mode"] = "car"
            journey["offer_pre_transit_ride_on_demand"] = True
        if egress_stop and egress_stop in target_ride_stop_ids:
            journey["target_access_mode"] = "car"
            journey["offer_post_transit_ride_on_demand"] = True
        if CONFIG.ONDEMAND_RIDE_ENABLED:
            journey["source_ondemand_recommended"] = (
                journey.get("source_access_mode") == "car"
                or journey.get("source_walk_seconds", 0) >= threshold
            )
            journey["target_ondemand_recommended"] = (
                journey.get("target_access_mode") == "car"
                or journey.get("target_walk_seconds", 0) >= threshold
            )


async def compute_accurate_endpoint_walks(
    journeys: List[dict],
    src_ep: EndPoint,
    dst_ep: EndPoint,
    stops,
    source_seeds: Optional[Dict[str, int]] = None,
    target_seeds: Optional[Dict[str, int]] = None,
    source_ride_stop_ids: Optional[set] = None,
    target_ride_stop_ids: Optional[set] = None,
) -> None:
    """
    Replace the straight-line source_walk_seconds / target_walk_seconds (set
    by `annotate_journey_walk_seconds`) with the REAL OSRM walking-route
    duration for the address-pin <-> boarding/alighting-stop legs, and add
    the matching `source_walk_distance_m` / `target_walk_distance_m` fields
    so callers (AZ3) don't have to re-derive distance from a crow-flies
    speed assumption either.

    The displayed duration is floored at the straight-line seed RAPTOR
    actually used to decide boardability (real road distance is never
    shorter than straight-line, so this floor should be a no-op in practice —
    it's just a defensive guard, mirroring `/api/route-by-coords`'s
    `walk_dur = max(osrm, seed)`, so the shown walk never implies the rider
    had *less* time to reach the stop than the search assumed).

    Also covers NODE mode when node-fallback kicked in (the journey's actual
    board/alight stop differs from the picked stop): the rider still needs a
    real walk from the picked node to the stop actually used, so that gets
    the same OSRM road-distance treatment as an address pin. A pure node-mode
    endpoint with NO fallback (boarding at the exact picked stop) stays a
    true no-op — nothing to compute, nothing shown, matching a rider who was
    already standing at the boarding stop.

    No-ops when OSRM is disabled/unreachable (`compute_walking_leg` already
    falls back to haversine in that case, which is at least consistent with
    the seconds it's replacing).

    Batches by unique (anchor, stop) pair — a query returning many journeys
    that all board/alight at the same stop costs exactly one OSRM call per
    side, same as the existing `/api/route-by-coords` polyline pass.
    """
    if not journeys:
        return
    source_seeds = source_seeds or {}
    target_seeds = target_seeds or {}
    source_ride_stop_ids = source_ride_stop_ids or set()
    target_ride_stop_ids = target_ride_stop_ids or set()

    src_anchor = (src_ep.lat, src_ep.lon) if src_ep.is_coords else None
    if not src_ep.is_coords and src_ep.stop_id:
        src_stop = stops.get(src_ep.stop_id)
        src_anchor = (src_stop.lat, src_stop.lon) if src_stop is not None else None

    dst_anchor = (dst_ep.lat, dst_ep.lon) if dst_ep.is_coords else None
    if not dst_ep.is_coords and dst_ep.stop_id:
        dst_stop = stops.get(dst_ep.stop_id)
        dst_anchor = (dst_stop.lat, dst_stop.lon) if dst_stop is not None else None

    if src_anchor is None and dst_anchor is None:
        return

    def _needs_walk(ep: EndPoint, actual_stop_id: Optional[str]) -> bool:
        if ep.is_coords:
            return True
        return actual_stop_id is not None and actual_stop_id != ep.stop_id

    # Split by travel mode: a long access leg produced by the long-access
    # fallback is a rideshare, so it must be measured on the DRIVING profile.
    # Measuring it on foot would report a ~3.5 hour "walk" for a 13 minute ride.
    src_reqs: Dict[str, Tuple[float, float, float, float]] = {}
    dst_reqs: Dict[str, Tuple[float, float, float, float]] = {}
    src_modes: Dict[str, str] = {}
    dst_modes: Dict[str, str] = {}

    for journey in journeys:
        legs = journey.get("legs") or []
        if not legs:
            continue
        if src_anchor is not None:
            board_stop_id = _first_transit_board_stop_id(legs)
            if board_stop_id and _needs_walk(src_ep, board_stop_id):
                stop = stops.get(board_stop_id)
                if stop is not None and board_stop_id not in src_reqs:
                    src_reqs[board_stop_id] = (src_anchor[0], src_anchor[1], stop.lat, stop.lon)
                    src_modes[board_stop_id] = (
                        "car" if board_stop_id in source_ride_stop_ids else "foot"
                    )
        if dst_anchor is not None:
            egress_stop_id = _egress_stop_id(journey, legs)
            if egress_stop_id and _needs_walk(dst_ep, egress_stop_id):
                stop = stops.get(egress_stop_id)
                if stop is not None and egress_stop_id not in dst_reqs:
                    dst_reqs[egress_stop_id] = (stop.lat, stop.lon, dst_anchor[0], dst_anchor[1])
                    dst_modes[egress_stop_id] = (
                        "car" if egress_stop_id in target_ride_stop_ids else "foot"
                    )

    if not src_reqs and not dst_reqs:
        return

    src_keys = list(src_reqs.keys())
    dst_keys = list(dst_reqs.keys())
    coros = (
        [
            (compute_driving_leg if src_modes.get(k) == "car" else compute_walking_leg)(*src_reqs[k])
            for k in src_keys
        ]
        + [
            (compute_driving_leg if dst_modes.get(k) == "car" else compute_walking_leg)(*dst_reqs[k])
            for k in dst_keys
        ]
    )
    results = list(await asyncio.gather(*coros, return_exceptions=False))
    src_results = dict(zip(src_keys, results[: len(src_keys)]))
    dst_results = dict(zip(dst_keys, results[len(src_keys):]))

    for journey in journeys:
        legs = journey.get("legs") or []
        if not legs:
            continue
        entry_stop_id = _first_transit_board_stop_id(legs)
        res = src_results.get(entry_stop_id) if entry_stop_id else None
        if res is not None:
            # Floor at the seed the search itself used — but only within the
            # same travel mode, so a drive-priced seed is never inflated to a
            # walking duration (and vice versa).
            seed = int(source_seeds.get(entry_stop_id, 0))
            journey["source_walk_seconds"] = max(0, seed, int(round(res["duration_s"])))
            journey["source_walk_distance_m"] = float(res["distance_m"])
            journey["source_walk_source"] = res.get("source", "osrm")
            journey["source_access_mode"] = src_modes.get(entry_stop_id, "foot")
        exit_stop_id = _egress_stop_id(journey, legs)
        res = dst_results.get(exit_stop_id) if exit_stop_id else None
        if res is not None:
            seed = int(target_seeds.get(exit_stop_id, 0))
            journey["target_walk_seconds"] = max(0, seed, int(round(res["duration_s"])))
            journey["target_walk_distance_m"] = float(res["distance_m"])
            journey["target_walk_source"] = res.get("source", "osrm")
            journey["target_access_mode"] = dst_modes.get(exit_stop_id, "foot")


async def postprocess_address_destination_journeys(
    result: dict,
    src_ep: EndPoint,
    dst_ep: EndPoint,
    source_seeds: Dict[str, int],
    target_seeds: Dict[str, int],
    stops,
    source_ride_stop_ids: Optional[set] = None,
    target_ride_stop_ids: Optional[set] = None,
) -> dict:
    """Simplify egress walks, prefer fewer transfers, re-annotate walk seconds
    (straight-line first, then real OSRM for the address-pin legs)."""
    journeys = result.get("journeys") or []
    if dst_ep.kind == "coords":
        before = len(journeys)
        journeys = simplify_journeys_destination_egress(
            journeys, dst_ep.lat, dst_ep.lon, stops
        )
        journeys = filter_prefer_fewer_transfers(journeys)
        after = len(journeys)
        if after != before:
            print(f"[egress] journeys {before} -> {after} after simplification")

    annotate_journey_walk_seconds(
        journeys, source_seeds, target_seeds,
        source_ride_stop_ids, target_ride_stop_ids,
    )
    await compute_accurate_endpoint_walks(
        journeys, src_ep, dst_ep, stops, source_seeds, target_seeds,
        source_ride_stop_ids, target_ride_stop_ids,
    )
    result["journeys"] = journeys
    return result
