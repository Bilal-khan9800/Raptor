"""
AZ3 Smart Transportation integration endpoints for the RAPTOR engine.

Exposes nearest-stop lookup and raw journey search for the Node.js backend.
"""

from __future__ import annotations

from typing import Any, Callable

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from config import CONFIG
from raptor_engine import haversine

router = APIRouter(prefix="/api/az3", tags=["az3"])

# Prevent duplicate route registration when server.py is imported twice (__main__ + server).
_az3_routes_attached = False


def _format_hms(seconds: int) -> str:
    s = int(seconds) % CONFIG.SECONDS_PER_DAY
    return f"{s // 3600:02d}:{(s % 3600) // 60:02d}:{s % 60:02d}"


def _parse_hms(value: str) -> int:
    parts = (value or "00:00:00").split(":")
    h = int(parts[0]) if len(parts) > 0 else 0
    m = int(parts[1]) if len(parts) > 1 else 0
    s = int(parts[2]) if len(parts) > 2 else 0
    return h * 3600 + m * 60 + s


class Az3SearchBody(BaseModel):
    source_stop_id: str | None = None
    target_stop_id: str | None = None
    source_lat: float | None = None
    source_lon: float | None = None
    target_lat: float | None = None
    target_lon: float | None = None
    departure_time: str = Field(..., description="HH:MM:SS departure anchor")
    window_before_sec: int = CONFIG.AZ3_DEFAULT_WINDOW_BEFORE_SEC
    window_after_sec: int = CONFIG.AZ3_DEFAULT_WINDOW_AFTER_SEC
    max_results: int = 50


def _nearest_stops(router, stops_cache: dict, lat: float, lon: float, limit: int = 5, max_walk_m: float | None = None):
    """Spatial-index nearest stops (fast); falls back to linear scan if needed."""
    if router is not None and hasattr(router, "find_nearest_stops"):
        return router.find_nearest_stops(lat, lon, limit=limit, max_walk_m=max_walk_m)
    max_walk_m = max_walk_m if max_walk_m is not None else CONFIG.AZ3_ADDRESS_STOP_SEARCH_M
    ranked: list[tuple[float, str, Any]] = []
    for sid, stop in stops_cache.items():
        dist_m = haversine(lat, lon, stop.lat, stop.lon) * 1000.0
        if dist_m <= max_walk_m:
            ranked.append((dist_m, sid, stop))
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


def _journey_is_acceptable(legs) -> bool:
    """Match standalone Raptor/backend journey quality rules."""
    transit_legs = sum(1 for leg in legs if leg.get("type") == "transit")
    if max(0, transit_legs - 1) > CONFIG.MAX_TRANSFERS:
        return False
    for i in range(len(legs) - 1):
        if legs[i].get("type") != "transit" and legs[i + 1].get("type") != "transit":
            return False
    for leg in legs:
        if leg.get("type") != "transit":
            duration = leg["arrival_time"] - leg["departure_time"]
            if duration < 0:
                duration += CONFIG.SECONDS_PER_DAY
            if duration > CONFIG.MAX_WALK_LEG_SEC:
                return False
    return True


def _slice_shape(shape_pts, from_lat, from_lon, to_lat, to_lon):
    """Extract sub-polyline between two stops on a GTFS/OSRM shape (lat, lon) points."""
    if not shape_pts or len(shape_pts) < 2:
        return [[from_lat, from_lon], [to_lat, to_lon]]

    def nearest_idx(lat, lon, lo=0, hi=None):
        hi = hi if hi is not None else len(shape_pts)
        best_i, best_d = lo, float("inf")
        for i in range(lo, hi):
            d = (shape_pts[i][0] - lat) ** 2 + (shape_pts[i][1] - lon) ** 2
            if d < best_d:
                best_d, best_i = d, i
        return best_i

    s = nearest_idx(from_lat, from_lon)
    e = nearest_idx(to_lat, to_lon, lo=s)
    if e < s:
        s, e = e, s
    inner = shape_pts[s : e + 1]
    if len(inner) < 2:
        return [[from_lat, from_lon], [to_lat, to_lon]]
    return [[from_lat, from_lon], *inner[1:-1], [to_lat, to_lon]]


def register_az3_routes(
    app,
    *,
    get_router: Callable[[], Any],
    get_stops: Callable[[], dict],
    get_shapes: Callable[[], dict],
    get_data_loaded: Callable[[], bool],
):
    """Attach AZ3 routes; accessors read live router state from server.py."""
    global _az3_routes_attached
    if _az3_routes_attached:
        return
    _az3_routes_attached = True

    @router.get("/health")
    async def az3_health():
        stops = get_stops()
        return {"status": "ok", "data_loaded": get_data_loaded(), "stops": len(stops)}

    @router.get("/nearest-stops")
    async def nearest_stops(lat: float, lon: float, limit: int = 5, max_walk_m: float | None = None):
        stops_cache = get_stops()
        router_instance = get_router()
        if not stops_cache:
            return JSONResponse(
                {"error": "Stops not loaded yet"},
                status_code=503,
            )
        return {"stops": _nearest_stops(router_instance, stops_cache, lat, lon, limit=limit, max_walk_m=max_walk_m)}

    @router.get("/stop/{stop_id}")
    async def get_stop(stop_id: str):
        stops_cache = get_stops()
        stop = stops_cache.get(stop_id)
        if not stop:
            return JSONResponse({"error": "Stop not found"}, status_code=404)
        operator, _, raw_id = stop_id.partition(":")
        return {
            "stop_id": stop_id,
            "gtfs_stop_id": raw_id or stop_id,
            "operator": operator or stop.agency_id,
            "name": stop.name,
            "agency_id": stop.agency_id,
            "lat": stop.lat,
            "lon": stop.lon,
        }

    @router.get("/leg-geometry")
    async def leg_geometry(
        from_stop_id: str,
        to_stop_id: str,
        shape_id: str | None = None,
    ):
        """Return [lon, lat] coordinates for one transit leg (shape slice or stop-to-stop)."""
        stops_cache = get_stops()
        shapes_cache = get_shapes()
        from_stop = stops_cache.get(from_stop_id)
        to_stop = stops_cache.get(to_stop_id)
        if not from_stop or not to_stop:
            return JSONResponse({"error": "Stop not found"}, status_code=404)

        shape_pts = shapes_cache.get(shape_id) if shape_id else None
        if shape_pts:
            lat_lon_pts = _slice_shape(
                shape_pts,
                from_stop.lat,
                from_stop.lon,
                to_stop.lat,
                to_stop.lon,
            )
        else:
            lat_lon_pts = [
                [from_stop.lat, from_stop.lon],
                [to_stop.lat, to_stop.lon],
            ]

        coordinates = [[pt[1], pt[0]] for pt in lat_lon_pts]
        return {"coordinates": coordinates}

    @router.post("/search")
    async def az3_search(body: Az3SearchBody):
        router_instance = get_router()
        stops_cache = get_stops()
        if not router_instance or not get_data_loaded():
            return JSONResponse({"error": "Router not initialized"}, status_code=503)

        source = body.source_stop_id
        target = body.target_stop_id

        if not source and body.source_lat is not None and body.source_lon is not None:
            nearest = _nearest_stops(router_instance, stops_cache, body.source_lat, body.source_lon, limit=1)
            source = nearest[0]["stop_id"] if nearest else None

        if not target and body.target_lat is not None and body.target_lon is not None:
            nearest = _nearest_stops(router_instance, stops_cache, body.target_lat, body.target_lon, limit=1)
            target = nearest[0]["stop_id"] if nearest else None

        if not source or not target:
            return JSONResponse({"error": "Could not resolve source/target stops"}, status_code=400)

        if source not in stops_cache or target not in stops_cache:
            return JSONResponse({"error": "Invalid stop id(s)"}, status_code=400)

        dep_sec = _parse_hms(body.departure_time)
        result = router_instance.query_range(
            source,
            target,
            departure_time_seconds=dep_sec,
            window_before=body.window_before_sec,
            window_after=body.window_after_sec,
        )

        journeys_out = []
        for journey in result.get("journeys", [])[: body.max_results]:
            legs = journey.get("legs") or []
            if not _journey_is_acceptable(legs):
                continue
            formatted_legs = []
            for leg in legs:
                item = dict(leg)
                item["departure_time_hms"] = _format_hms(leg["departure_time"])
                item["arrival_time_hms"] = _format_hms(leg["arrival_time"])
                if leg.get("type") == "transit":
                    operator, _, raw_trip = str(leg.get("trip_id", "")).partition(":")
                    item["gtfs_trip_id"] = raw_trip or leg.get("trip_id")
                    item["operator"] = operator or leg.get("agency_id")
                formatted_legs.append(item)

            journeys_out.append({
                "arrival_time": journey.get("arrival_time"),
                "arrival_time_hms": _format_hms(journey.get("arrival_time", 0)),
                "num_transfers": journey.get("num_transfers", 0),
                "source_stop_id": source,
                "target_stop_id": target,
                "legs": formatted_legs,
            })

        return {
            "source_stop_id": source,
            "target_stop_id": target,
            "departure_time": body.departure_time,
            "journeys": journeys_out,
        }

    app.include_router(router)
