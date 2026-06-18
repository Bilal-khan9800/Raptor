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
from osrm_client import haversine_km, walking_client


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
def build_seeds(endpoint: EndPoint, router, *, k: Optional[int] = None,
                max_radius_m: Optional[float] = None) -> Dict[str, int]:
    """
    Build the {stop_id: walk_seconds} dict that the RAPTOR engine consumes.

    For a stop endpoint -> {stop_id: 0}.
    For a coords endpoint -> K nearest stops, found via progressive radius
        expansion (`CONFIG.nearest_stops_tiers()`). The tier list starts
        small (~1.2 km) and stretches out to ~25 mi so that:
          * dense-urban pins finish in microseconds with truly nearby stops,
          * sparse / rural pins still receive far-away seeds rather than 0
            results (matches the graph-DB behaviour of "always find a ride").

    The straight-line walk seconds are sufficient for the engine — accurate
    OSRM walking is only computed for the chosen entry/exit stops in the
    post-processing pass (at most 2 OSRM calls per query).
    """
    if endpoint.kind == "stop":
        if endpoint.stop_id not in router.stops:
            raise ValueError(f"Unknown stop: {endpoint.stop_id}")
        return {endpoint.stop_id: 0}

    k = k or CONFIG.NEAREST_STOPS_K

    # Honour an explicit max_radius_m override (test harness, fine-grained UI)
    # by building a single-tier list capped at that radius; otherwise use the
    # full progressive tier ladder from CONFIG.
    if max_radius_m is not None and max_radius_m > 0:
        tiers = [t for t in CONFIG.nearest_stops_tiers() if t <= max_radius_m]
        if not tiers or tiers[-1] < max_radius_m:
            tiers.append(max_radius_m)
    else:
        tiers = CONFIG.nearest_stops_tiers()

    nearest = router.nearest_stops_progressive(endpoint.lat, endpoint.lon, k, tiers)

    # Absolute last-resort fallback: even at the largest tier we found nothing
    # (e.g. the pin is in the middle of the ocean). Try one expansion at 3x
    # the largest tier so we *always* return something usable for diagnostics.
    if not nearest and tiers:
        nearest = router.nearest_stops(endpoint.lat, endpoint.lon, k, tiers[-1] * 3.0)

    return {sid: walk_s for sid, _d_m, walk_s in nearest}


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
