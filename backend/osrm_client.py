"""
Thin async OSRM client used by the carpool engine.

Talks to the local OSRM HTTP API (driving on :5000, walking on :5001) via a
single pooled httpx client per profile.  Results are LRU-cached in memory.

Falls back to a haversine straight-line estimate only when `allow_fallback=True`
(general routing).  Carpool creation passes `allow_fallback=False` so rides
always use real OSRM road geometry.
"""

from __future__ import annotations

import math
from collections import OrderedDict
from typing import List, Optional, Tuple

import httpx

from config import CONFIG

_EARTH_KM = 6371.0


class OSRMUnavailableError(RuntimeError):
    """Raised when OSRM is unreachable and fallback is disabled."""


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    d_lat = math.radians(lat2 - lat1)
    d_lon = math.radians(lon2 - lon1)
    a = (math.sin(d_lat / 2) ** 2
         + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(d_lon / 2) ** 2)
    return _EARTH_KM * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


class _LRU(OrderedDict):
    def __init__(self, capacity: int):
        super().__init__()
        self.capacity = max(1, capacity)

    def get_or(self, key, default=None):
        v = self.get(key, default)
        if v is not default:
            self.move_to_end(key)
        return v

    def put(self, key, value):
        self[key] = value
        self.move_to_end(key)
        while len(self) > self.capacity:
            self.popitem(last=False)


class OSRMClient:
    """
    Pooled async client for a single OSRM profile (driving or walking).

    `route(coords)` returns:
        {
            "ok":          bool,
            "duration_s":  float,            # total trip seconds
            "distance_m":  float,            # total trip metres
            "geometry":    [[lon, lat], ...] # full polyline (lon-lat order)
            "legs":        [{"duration_s": ..., "distance_m": ...}, ...]
        }
    """

    def __init__(self, base_url: str, profile: str = "driving",
                 timeout_s: float = 4.0, cache_size: int = 4096,
                 fallback_kmh: float = 30.0):
        self.base_url = base_url.rstrip("/")
        self.profile = profile
        self.timeout_s = timeout_s
        self.fallback_kmh = fallback_kmh
        self._client: Optional[httpx.AsyncClient] = None
        self._cache = _LRU(cache_size)

    async def _client_(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                timeout=self.timeout_s,
                limits=httpx.Limits(max_keepalive_connections=20, max_connections=40),
            )
        return self._client

    async def close(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    # ---- public API ---------------------------------------------------- #
    async def route(self, coords: List[Tuple[float, float]],
                    with_annotations: bool = False,
                    allow_fallback: bool = True) -> dict:
        """
        coords: list of (lon, lat) waypoints (>=2).

        Returns a dict with a road-following GeoJSON polyline when OSRM succeeds
        (`overview=full`, `geometries=geojson`).  Set `allow_fallback=False` for
        carpool creation so a failed OSRM call raises OSRMUnavailableError instead
        of returning a straight line.
        """
        if len(coords) < 2:
            if allow_fallback:
                return self._fallback(coords, with_annotations)
            raise OSRMUnavailableError("At least two coordinates required")

        key = (self.profile, with_annotations, allow_fallback,
               tuple((round(lon, 5), round(lat, 5)) for lon, lat in coords))
        cached = self._cache.get_or(key)
        if cached is not None:
            return cached

        coord_str = ";".join(f"{lon:.6f},{lat:.6f}" for lon, lat in coords)
        # Standard OSRM driving route — full road geometry, not a straight line.
        url = (f"{self.base_url}/route/v1/{self.profile}/{coord_str}"
               f"?overview=full&geometries=geojson&steps=false")
        if with_annotations:
            url += "&annotations=duration"

        try:
            client = await self._client_()
            resp = await client.get(url)
            if resp.status_code != 200:
                raise RuntimeError(f"OSRM HTTP {resp.status_code}")
            data = resp.json()
            if data.get("code") != "Ok" or not data.get("routes"):
                raise RuntimeError(f"OSRM no route: {data.get('code')}")
            r0 = data["routes"][0]
            geometry = list(r0["geometry"]["coordinates"])
            # Walking legs can legitimately be two-point geometries; driving
            # routes need richer polylines for carpool corridor matching.
            min_pts = 2 if self.profile in ("walking", "foot") else 3
            if len(geometry) < min_pts:
                raise RuntimeError(f"OSRM returned degenerate geometry ({len(geometry)} pts)")
            payload = {
                "ok": True,
                "duration_s": float(r0.get("duration", 0.0)),
                "distance_m": float(r0.get("distance", 0.0)),
                "geometry": geometry,
                # How far OSRM had to move each requested point to reach its
                # network. A route is only about the points it was asked for if
                # these are small — see `_snapped_far_from_request`.
                "snap_distances_m": [
                    float(wp.get("distance") or 0.0)
                    for wp in (data.get("waypoints") or [])
                ],
                "legs": [
                    {"duration_s": float(leg.get("duration", 0.0)),
                     "distance_m": float(leg.get("distance", 0.0))}
                    for leg in r0.get("legs", [])
                ],
            }
            if with_annotations:
                node_durs: List[float] = []
                for leg in r0.get("legs", []):
                    ann_obj = leg.get("annotation") or {}
                    node_durs.extend(float(d) for d in (ann_obj.get("duration") or []))
                payload["node_durations"] = node_durs
            self._cache.put(key, payload)
            return payload
        except Exception as exc:
            if not allow_fallback:
                raise OSRMUnavailableError(
                    f"OSRM {self.profile} at {self.base_url} failed: {exc}. "
                    f"Ensure the driving container is running on port 5000."
                ) from exc
            print(f"[osrm:{self.profile}] fallback: {exc}")
            payload = self._fallback(coords, with_annotations)
            self._cache.put(key, payload)
            return payload

    # ---- fallback ------------------------------------------------------ #
    def _fallback(self, coords: List[Tuple[float, float]],
                  with_annotations: bool = False) -> dict:
        speed_ms = (self.fallback_kmh * 1000.0) / 3600.0
        legs = []
        node_durs = []
        total_m = 0.0
        for (lon1, lat1), (lon2, lat2) in zip(coords, coords[1:]):
            d_m = haversine_km(lat1, lon1, lat2, lon2) * 1000.0
            total_m += d_m
            dur = d_m / speed_ms
            legs.append({"duration_s": dur, "distance_m": d_m})
            node_durs.append(dur)
        payload = {
            "ok": False,
            "duration_s": total_m / speed_ms,
            "distance_m": total_m,
            "geometry": [list(c) for c in coords],
            "legs": legs,
        }
        if with_annotations:
            payload["node_durations"] = node_durs
        return payload


# --------------------------------------------------------------------------- #
# Module-level singletons (created lazily on first use)
# --------------------------------------------------------------------------- #
_driving: Optional[OSRMClient] = None
_walking: Optional[OSRMClient] = None


def driving_client() -> OSRMClient:
    global _driving
    if _driving is None:
        _driving = OSRMClient(
            CONFIG.OSRM_DRIVING_URL, "driving",
            CONFIG.OSRM_TIMEOUT_SEC, CONFIG.OSRM_CACHE_SIZE,
            fallback_kmh=CONFIG.CARPOOL_FALLBACK_KMH,
        )
    return _driving


def walking_client() -> OSRMClient:
    global _walking
    if _walking is None:
        _walking = OSRMClient(
            CONFIG.OSRM_WALKING_URL, "walking",
            CONFIG.OSRM_TIMEOUT_SEC, CONFIG.OSRM_CACHE_SIZE,
            fallback_kmh=4.0,
        )
    return _walking


async def close_all() -> None:
    global _driving, _walking
    if _driving is not None:
        await _driving.close()
        _driving = None
    if _walking is not None:
        await _walking.close()
        _walking = None
