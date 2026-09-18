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
import heapq
from typing import Dict, List, Optional, Tuple

from config import CONFIG, DEFAULT_SETTINGS, RuntimeSettings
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
def access_radius_ladder(settings: RuntimeSettings) -> List[float]:
    """
    The radii an access search escalates through, nearest first.

    One ladder replaces what used to be three separate seed builders — normal
    address seeds, a node-mode fallback, and a long-access "transit desert"
    retry — each with its own K, radius and cap (eleven settings between them).
    They all did the same thing at different distances, so they are now the
    same function called with a different radius.

    The rider's access leg is not capped at walking distance, because a long
    one becomes a rideshare rather than a walk: anything past
    ``ride_threshold_m`` is priced as a drive and flagged for AZ3 to convert.
    The outer limit is AZ3's own hubNodeDistance.
    """
    start = max(200.0, float(settings.access_start_radius_m))
    outer = max(start, float(settings.access_max_m))
    ladder = [start]
    while ladder[-1] * 4 < outer:
        ladder.append(ladder[-1] * 4)
    ladder.append(outer)
    return ladder


def build_access_seeds(
    endpoint: EndPoint,
    router,
    settings: RuntimeSettings,
    radius_m: float,
    *,
    anchor_stop_first: bool = True,
) -> Tuple[Dict[str, int], set]:
    """
    Seeds reachable from one endpoint within ``radius_m``.

    Returns ``({stop_id: access_seconds}, ride_access_stop_ids)``.

    Two complementary candidate sets, because either alone loses journeys:

      1. **Nearest stops** — ordinary local access. Enough whenever the rider
         is standing near transit.
      2. **Route coverage** — the closest stop of every distinct route inside
         the radius. This is the guarantee that no viable option is skipped: a
         dense cluster of nearby stops all serving the same two lines can
         exhaust a nearest-K search and hide a direct ride from a stop half a
         mile further out. Seeding one stop per route makes that impossible.

    Cost is by mode, which matters more than it looks. Pricing an 8-mile access
    leg as a walk would have the rider set off three and a half hours before
    the train they are meant to catch, and the departure enumeration would then
    look for boardings three and a half hours out. Pricing it as a drive (~13
    min) reproduces what AZ3's graph search does: leave home at 21:15,
    rideshare to the station, board at 21:28.
    """
    if endpoint.kind == "stop":
        stop = router.stops.get(endpoint.stop_id)
        if stop is None:
            raise ValueError(f"Unknown stop: {endpoint.stop_id}")
        lat, lon, label = stop.lat, stop.lon, f"node {endpoint.stop_id}"
    else:
        lat, lon, label = endpoint.lat, endpoint.lon, "address pin"

    radius_m = max(1.0, float(radius_m))
    ride_threshold_m = max(0.0, float(settings.ride_threshold_m))
    walk_speed = max(CONFIG.WALK_SPEED_MPS, 0.1)
    drive_speed = max(CONFIG.DRIVE_SPEED_MPS, 0.1)
    cap = max(1, int(CONFIG.MAX_SEEDS_CEILING))

    # K scales with the radius rather than being configured: a wider search is
    # only useful if it is allowed to return the extra stops it finds.
    k = max(8, min(cap, int(radius_m / 200.0)))

    nearest = router.nearest_stops(lat, lon, k, radius_m)
    coverage = router.stops_covering_routes_within(lat, lon, radius_m)

    distance_by_stop: Dict[str, float] = {}
    for sid, d_m, _walk_s in list(nearest) + list(coverage):
        prev = distance_by_stop.get(sid)
        if prev is None or d_m < prev:
            distance_by_stop[sid] = d_m

    # Trim by DISTANCE, never by cost: a drive-priced 6-mile stop is "cheaper"
    # in seconds than a walk-priced 1 km one, so a cost-based trim evicts the
    # near stops first — exactly backwards.
    ordered = sorted(distance_by_stop.items(), key=lambda kv: kv[1])[:cap]

    seeds: Dict[str, int] = {}
    ride_access_stop_ids: set = set()
    for sid, d_m in ordered:
        if d_m > ride_threshold_m:
            seeds[sid] = max(1, int(d_m / drive_speed))
            ride_access_stop_ids.add(sid)
        else:
            seeds[sid] = max(0, int(d_m / walk_speed))

    # The picked node always stays seeded at zero cost: the rider is standing
    # on it, and a fallback must never quietly move them somewhere else.
    if endpoint.kind == "stop" and anchor_stop_first:
        seeds[endpoint.stop_id] = 0
        ride_access_stop_ids.discard(endpoint.stop_id)

    print(
        f"[seeds] {label} ({lat:.5f},{lon:.5f}) radius_m={int(radius_m)} "
        f"k={k} nearest={len(nearest)} route_coverage={len(coverage)} "
        f"seeds={len(seeds)} ride_access={len(ride_access_stop_ids)}"
    )
    return seeds, ride_access_stop_ids


def build_seeds(endpoint: EndPoint, router, settings: Optional[RuntimeSettings] = None,
                *, radius_m: Optional[float] = None) -> Dict[str, int]:
    """
    First-attempt seeds.

    A picked node seeds as itself alone: the rider chose that stop, and the
    engine still relaxes footpaths from it, so same-system-node siblings are
    reached without inventing a walk. Only if that yields nothing does the
    caller escalate up the radius ladder.
    """
    settings = settings or DEFAULT_SETTINGS
    if endpoint.kind == "stop":
        if endpoint.stop_id not in router.stops:
            raise ValueError(f"Unknown stop: {endpoint.stop_id}")
        return {endpoint.stop_id: 0}

    seeds, _ride = build_access_seeds(
        endpoint, router, settings,
        radius_m if radius_m is not None else settings.access_start_radius_m,
    )
    return seeds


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
def _measurement_is_about_this_pair(res: dict, label: str, straight_dist_m: float) -> bool:
    """
    False when OSRM answered about somewhere other than the points we asked about.

    OSRM always snaps a requested coordinate to its own network and never says it
    could not reach it. Where the network does not cover an address — the foot
    graph around Oakland airport, for one — it silently moves the pin to the
    nearest routable edge and prices the route to THAT point: a confident 279 m
    "walk" between two places 1295 m apart, the destination having been snapped
    1121 m away.

    Two independent checks, because either can catch a case the other misses:

      1. **The snap distance**, reported per waypoint by OSRM itself. Precise, but
         only available when the server returns `waypoints`.
      2. **A route shorter than the straight line between the same two points**,
         which is geometrically impossible and needs nothing from the server. This
         is the check to keep if only one survives.

    A straight line is a poor estimate, but it is an estimate of the right journey,
    which a precise measurement of a different journey is not.
    """
    measured_m = float(res.get("distance_m") or 0.0)
    limit = max(1.0, float(CONFIG.OSRM_MAX_SNAP_M))
    worst_snap = max((float(d) for d in (res.get("snap_distances_m") or [])), default=0.0)

    if worst_snap > limit:
        print(
            f"[address] OSRM {label} snapped a point {worst_snap:.0f}m (limit "
            f"{limit:.0f}m) and returned {measured_m:.0f}m for a "
            f"{straight_dist_m:.0f}m straight line; using the straight line."
        )
        return False

    # 2% tolerance: the straight line is geodesic and OSRM's distance is summed
    # over projected segments, so they disagree slightly on a route that really
    # does run straight.
    if measured_m > 0 and measured_m < straight_dist_m * 0.98:
        print(
            f"[address] OSRM {label} returned {measured_m:.0f}m, shorter than the "
            f"{straight_dist_m:.0f}m straight line between the same points; "
            f"using the straight line."
        )
        return False

    return True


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
            if len(shape) >= 2 and _measurement_is_about_this_pair(
                res, "walk", straight_dist_m
            ):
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
        if len(shape) >= 2 and _measurement_is_about_this_pair(
            res, "drive", straight_dist_m
        ):
            return {
                "duration_s": float(res["duration_s"]),
                "distance_m": float(res["distance_m"]),
                "shape": shape,
                "source": "osrm",
            }
    except Exception as exc:
        print(f"[address] OSRM drive failed ({straight_dist_m:.0f}m): {exc}; using straight line.")

    return {
        "duration_s": straight_dist_m / max(CONFIG.DRIVE_SPEED_MPS, 0.1),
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
    settings: Optional[RuntimeSettings] = None,
) -> Optional[int]:
    """
    Walk seconds from a stop to the destination pin, or None if that walk is
    too long to be worth replacing the final transit leg with.

    The bound is the rider's own on-demand threshold: a walk longer than the
    point at which AZ3 would offer a ride is not a simplification, it is a
    worse journey.
    """
    settings = settings or DEFAULT_SETTINGS
    walk_speed = max(CONFIG.WALK_SPEED_MPS, 0.1)
    dist_m = haversine_km(from_lat, from_lon, to_lat, to_lon) * 1000.0
    if dist_m / walk_speed > float(settings.ondemand_walk_threshold_sec):
        return None
    return max(1, int(dist_m / walk_speed))


def simplify_journey_destination_egress(
    journey: dict,
    dest_lat: float,
    dest_lon: float,
    stops,
    settings: Optional[RuntimeSettings] = None,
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

        walk_s = _walk_seconds_if_reachable(stop.lat, stop.lon, dest_lat, dest_lon, settings)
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
    settings: Optional[RuntimeSettings] = None,
) -> List[dict]:
    if not journeys:
        return []
    return [
        simplify_journey_destination_egress(j, dest_lat, dest_lon, stops, settings)
        for j in journeys
    ]


def _journey_identity_key(journey: dict) -> tuple:
    """
    What makes two journeys the same journey.

    Arrival time and transfer count are part of the key, not just the trips and
    the departure. Without them, two genuinely different journeys collide
    whenever their legs carry no trip ids — and the de-duplication then deletes
    a real alternative rather than a duplicate.
    """
    legs = journey.get("legs") or []
    transit = tuple(
        leg.get("trip_id") or leg.get("from_stop_id")
        for leg in legs
        if leg.get("type") == "transit"
    )
    first_dep = legs[0].get("departure_time") if legs else None
    return (
        first_dep,
        transit,
        journey.get("target_stop_id"),
        journey.get("arrival_time"),
        journey.get("num_transfers"),
    )


def journey_walk_seconds(journey: dict) -> int:
    """
    Total time the rider spends on their own feet: the access leg, the egress
    leg, and every walking transfer in between.

    An access or egress leg covered by a rideshare is not walking and does not
    count — that is the whole point of converting it.
    """
    total = 0
    if journey.get("source_access_mode") != "car":
        total += int(journey.get("source_walk_seconds", 0) or 0)
    if journey.get("target_access_mode") != "car":
        total += int(journey.get("target_walk_seconds", 0) or 0)
    for leg in journey.get("legs") or []:
        if leg.get("type") == "transit":
            continue
        duration = int(leg.get("arrival_time", 0)) - int(leg.get("departure_time", 0))
        if duration < 0:
            duration += CONFIG.SECONDS_PER_DAY
        total += duration
    return total


def rank_journeys(journeys: List[dict]) -> List[dict]:
    """
    Keep every journey a rider could reasonably prefer, ordered so the one they
    most likely want is first.

    This replaces a rule that dropped any multi-transfer journey whenever a
    simpler one arrived within 15 minutes. That rule threw away the exact
    option it was most important to keep: a direct trip stranding the rider
    with a 20-minute walk at each end loses to a one-transfer trip that drops
    them at the door, and the 15-minute cutoff deleted the second one for
    arriving slightly later.

    A journey now survives unless another beats it on ALL of departure time,
    arrival time, transfer count and time spent walking — genuinely no worse in
    any way a rider measures, and better in at least one. Survivors are ordered
    fewest-transfers first, then earliest arrival, so the simplest option still
    leads.

    Departure time belongs in that comparison. Without it, two identical
    journeys an hour apart would dominate each other and the rider would be
    shown a single departure instead of the timetable they asked for: leaving
    later is itself a benefit, so a journey is only beaten by one that leaves
    no earlier.
    """
    if not journeys:
        return []

    def departure_of(j: dict) -> int:
        legs = j.get("legs") or []
        return int(legs[0].get("departure_time", 0)) if legs else 0

    scored = [
        (
            j,
            departure_of(j),
            int(j.get("arrival_time", 0)),
            int(j.get("num_transfers", 0)),
            journey_walk_seconds(j),
        )
        for j in journeys
    ]

    kept: List[dict] = []
    for j, dep, arr, nt, walk in scored:
        dominated = False
        for other, o_dep, o_arr, o_nt, o_walk in scored:
            if other is j:
                continue
            if (o_dep >= dep and o_arr <= arr and o_nt <= nt and o_walk <= walk
                    and (o_dep > dep or o_arr < arr or o_nt < nt or o_walk < walk)):
                dominated = True
                break
        if not dominated:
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

    unique.sort(key=lambda j: (int(j.get("num_transfers", 0)),
                               int(j.get("arrival_time", 0))))
    return unique


# Kept under the old name so existing callers keep working.
filter_prefer_fewer_transfers = rank_journeys


def _journey_pattern_key(journey: dict) -> tuple:
    """
    What makes two journeys "the same trip, a few minutes apart".

    The transit legs in order, each identified by its route and the stops it is
    ridden between — deliberately NOT the trip id, which differs for every
    scheduled run and would make each departure look unique. Route id carries
    the GTFS pattern suffix, so route 9 and route 9R, or two branches of one
    line, stay separate keys the way a rider would separate them.

    Walk-only journeys collapse to the empty tuple, which is correct: there is
    only ever one way to walk the whole distance.
    """
    return tuple(
        (leg.get("route_id"), leg.get("from_stop_id"), leg.get("to_stop_id"))
        for leg in journey.get("legs") or []
        if leg.get("type") == "transit"
    )


def limit_departures_per_pattern(journeys: List[dict], limit: int = 2) -> List[dict]:
    """
    Keep only the first ``limit`` departures of each distinct travel pattern.

    RAPTOR searches a departure window, so one bus line running every fifteen
    minutes comes back once per run. Those are not alternatives — they are the
    same ride, and the dominance filter in :func:`rank_journeys` keeps them all
    on purpose, because a later departure is genuinely a benefit to someone.
    The rider still only acts on the next one or two; past that it is a
    timetable. A different route keeps its own quota, so capping here never
    costs the rider a real alternative, only repeats of one they already have.

    Ordering of the survivors is preserved, so the caller's sort (fewest
    transfers, then earliest arrival) still holds.

    Runs in one pass over the journeys plus a sort of each small group, and
    goes BEFORE the OSRM endpoint-walk measurement in
    :func:`postprocess_address_destination_journeys` — so it removes work from
    the request rather than adding any.
    """
    if limit <= 0 or len(journeys) <= limit:
        return journeys

    groups: Dict[tuple, List[Tuple[int, int]]] = {}
    for index, journey in enumerate(journeys):
        legs = journey.get("legs") or []
        departure = int(legs[0].get("departure_time", 0)) if legs else 0
        groups.setdefault(_journey_pattern_key(journey), []).append((departure, index))

    keep: set = set()
    for entries in groups.values():
        if len(entries) <= limit:
            keep.update(index for _, index in entries)
        else:
            keep.update(index for _, index in heapq.nsmallest(limit, entries))

    return [journey for index, journey in enumerate(journeys) if index in keep]


def annotate_journey_walk_seconds(
    journeys: List[dict],
    source_seeds: Dict[str, int],
    target_seeds: Dict[str, int],
    source_ride_stop_ids: Optional[set] = None,
    target_ride_stop_ids: Optional[set] = None,
    settings: Optional[RuntimeSettings] = None,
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
    threshold = (settings or DEFAULT_SETTINGS).ondemand_walk_threshold_sec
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
        # Purely additive metadata: nothing is dropped and no ride is
        # fabricated, AZ3 just gets told when a walk is long enough that
        # offering a ride instead is the better rider experience.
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
    settings: Optional[RuntimeSettings] = None,
) -> dict:
    """
    Simplify egress walks, annotate walking time, rank, then measure the
    surviving endpoint legs on the real road network.

    Order matters here. Walk seconds are annotated BEFORE ranking because
    ranking compares journeys on how much walking they involve — running it
    first (as this used to) meant every journey looked like it had zero
    walking, and the walk criterion did nothing. Accurate OSRM measurement
    stays last so it only runs for journeys that survived.
    """
    settings = settings or DEFAULT_SETTINGS
    journeys = result.get("journeys") or []

    if dst_ep.kind == "coords":
        before = len(journeys)
        journeys = simplify_journeys_destination_egress(
            journeys, dst_ep.lat, dst_ep.lon, stops, settings
        )
        if len(journeys) != before:
            print(f"[egress] journeys {before} -> {len(journeys)} after simplification")

    annotate_journey_walk_seconds(
        journeys, source_seeds, target_seeds,
        source_ride_stop_ids, target_ride_stop_ids, settings,
    )

    before = len(journeys)
    journeys = rank_journeys(journeys)
    if len(journeys) != before:
        print(f"[rank] journeys {before} -> {len(journeys)} after dominance filter")

    # Ahead of the OSRM walk measurement below, so the repeats never cost a
    # road-network call.
    before = len(journeys)
    journeys = limit_departures_per_pattern(
        journeys, settings.max_departures_per_pattern
    )
    if len(journeys) != before:
        print(
            f"[pattern-cap] journeys {before} -> {len(journeys)} "
            f"keeping {settings.max_departures_per_pattern} departures per pattern"
        )

    await compute_accurate_endpoint_walks(
        journeys, src_ep, dst_ep, stops, source_seeds, target_seeds,
        source_ride_stop_ids, target_ride_stop_ids,
    )
    result["journeys"] = journeys
    return result
