"""
FastAPI + Socket.IO server exposing the in-memory RAPTOR router.

The hot path (`/api/route`) performs a single Range RAPTOR sweep over the
configurable dynamic time window around the "leave now" departure time. No
database access, no process pool, no per-request data duplication.
"""

import asyncio
from contextlib import asynccontextmanager
from datetime import datetime

import socketio
import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from config import CONFIG, CALIF_TZ
from raptor_engine import load_all_data, RaptorRouter
from carpool import CarpoolService
from osrm_client import close_all as close_osrm
from az3_api import register_az3_routes

# --------------------------------------------------------------------------- #
# Global state
# --------------------------------------------------------------------------- #
router_instance: RaptorRouter | None = None
carpool_service: CarpoolService | None = None
stops_cache: dict = {}
shapes_cache: dict = {}
data_loaded = False


def get_stops_snapshot() -> dict:
    """Return loaded stops; fall back to router memory if module globals were reset."""
    if stops_cache:
        return stops_cache
    if router_instance is not None and getattr(router_instance, "stops", None):
        return router_instance.stops
    return {}


def get_router_snapshot():
    return router_instance


def get_shapes_snapshot() -> dict:
    if shapes_cache:
        return shapes_cache
    if router_instance is not None and getattr(router_instance, "shapes", None):
        return router_instance.shapes
    return {}


def is_data_ready() -> bool:
    return bool(get_stops_snapshot()) and router_instance is not None


sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins="*")


async def _load_data_task():
    """Load GTFS once at startup (off the event loop thread)."""
    global router_instance, carpool_service, stops_cache, shapes_cache, data_loaded
    try:
        print("--- LOADING GTFS (service-day filtered, in-memory) ---")
        stops, routes, trips, shapes = await asyncio.to_thread(load_all_data, CONFIG.DATA_DIR)
        router_instance = await asyncio.to_thread(RaptorRouter, stops, routes, trips, shapes)
        stops_cache = stops
        shapes_cache = shapes
        data_loaded = True
        print(f"LOAD COMPLETE. Stops: {len(stops)}")

        if CONFIG.CARPOOL_ENABLED:
            carpool_service = CarpoolService(router_instance)
            try:
                await carpool_service.load(stops_cache)
            except Exception as exc:
                print(f"[carpool] load failed: {exc}")

        await sio.emit("sync_complete", {"total_stops": len(stops)})
    except Exception as exc:  # pragma: no cover - defensive
        import traceback
        print(f"ERROR LOADING DATA: {exc}")
        traceback.print_exc()


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("--- RAPTOR SERVER (Range RAPTOR + Carpool, in-memory) ---")
    # Block until GTFS is in memory so /api/az3/* never returns 503 during load.
    await _load_data_task()
    try:
        yield
    finally:
        await close_osrm()


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in CONFIG.CORS_ORIGINS.split(",")] if CONFIG.CORS_ORIGINS != "*" else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
socket_app = socketio.ASGIApp(sio, app)


# --------------------------------------------------------------------------- #
# Formatting helpers
# --------------------------------------------------------------------------- #
def format_time(seconds: int) -> str:
    s = int(seconds)
    total_minutes = s // 60
    return f"{(total_minutes // 60) % 24:02d}:{total_minutes % 60:02d}:{s % 60:02d}"


def slice_shape(shape_pts, from_lat, from_lon, to_lat, to_lon):
    """
    Extract the road sub-polyline between two stops on a dense OSRM geometry.
    shape_pts are (lat, lon).
    """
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
    inner = shape_pts[s:e + 1]
    if len(inner) < 2:
        return [[from_lat, from_lon], [to_lat, to_lon]]
    return [[from_lat, from_lon], *inner[1:-1], [to_lat, to_lon]]


def _build_step(leg):
    from_stop = stops_cache.get(leg["from_stop_id"])
    to_stop = stops_cache.get(leg["to_stop_id"])
    if not from_stop or not to_stop:
        return None

    step = {
        "FromStop": from_stop.name,
        "FromStopId": leg["from_stop_id"],
        "FromStopCoords": {"lat": from_stop.lat, "lon": from_stop.lon},
        "ToStop": to_stop.name,
        "ToStopId": leg["to_stop_id"],
        "ToStopCoords": {"lat": to_stop.lat, "lon": to_stop.lon},
        "DepartureTime": format_time(leg["departure_time"]),
        "ArrivalTime": format_time(leg["arrival_time"]),
        "Mode": leg.get("mode", leg.get("type", "transit")),
    }
    if leg["type"] == "transit":
        step["RouteId"] = leg.get("route_name", "")
        step["RouteLongId"] = leg.get("route_id", "")
        step["AgencyId"] = leg.get("agency_id", "")
        step["DelaySeconds"] = int(leg.get("delay_seconds", 0) or 0)
        shape_id = leg.get("shape_id")
        if shape_id and shape_id in shapes_cache:
            step["Shape"] = slice_shape(shapes_cache[shape_id],
                                        from_stop.lat, from_stop.lon,
                                        to_stop.lat, to_stop.lon)
        else:
            step["Shape"] = [[from_stop.lat, from_stop.lon], [to_stop.lat, to_stop.lon]]
    else:
        step["RouteId"] = None
        step["Shape"] = [[from_stop.lat, from_stop.lon], [to_stop.lat, to_stop.lon]]
    return step


def _count_transfers_from_steps(steps: list) -> int:
    """Transfers = number of transit/carpool legs minus one."""
    transit_legs = sum(1 for s in steps if s.get("RouteId"))
    return max(0, transit_legs - 1)


def _count_transfers_raw(legs: list) -> int:
    transit_legs = sum(1 for leg in legs if leg.get("type") == "transit")
    return max(0, transit_legs - 1)


def _journey_signature(steps: list) -> tuple:
    """Ordered leg signature — keeps distinct carpool boarding/alighting combos."""
    return tuple(
        (
            s.get("Mode") or "walk",
            s.get("RouteLongId") or "walk",
            s.get("FromStopId"),
            s.get("ToStopId"),
        )
        for s in steps
    )


def _has_carpool(steps: list) -> bool:
    return any(
        s.get("Mode") == "carpool" or s.get("AgencyId") == "CARPOOL"
        for s in steps
    )


def _journey_sort_key(steps: list) -> tuple:
    return (steps[0]["DepartureTime"], steps[-1]["ArrivalTime"])


def _finalize_journeys(journeys: list) -> list:
    """
    Apply transfer cap, dedupe by ordered leg pattern, and return up to
    MAX_CARPOOL_JOURNEY_OPTIONS distinct carpool combinations plus all
    qualifying pure-transit options.
    """
    best_by_sig: dict = {}
    for steps in journeys:
        if not steps:
            continue
        if _count_transfers_from_steps(steps) > CONFIG.MAX_TRANSFERS:
            continue
        sig = _journey_signature(steps)
        dep = steps[0]["DepartureTime"]
        prev = best_by_sig.get(sig)
        if prev is None or dep < prev[0]:
            best_by_sig[sig] = (dep, steps)

    unique = [v[1] for v in best_by_sig.values()]
    carpool = sorted([s for s in unique if _has_carpool(s)], key=_journey_sort_key)
    plain = sorted([s for s in unique if not _has_carpool(s)], key=_journey_sort_key)

    carpool = carpool[: CONFIG.MAX_CARPOOL_JOURNEY_OPTIONS]
    combined = plain + carpool
    combined.sort(key=_journey_sort_key)
    return combined


def _journey_is_acceptable(legs) -> bool:
    """Reject journeys with back-to-back walks, long walks, or too many transfers."""
    if _count_transfers_raw(legs) > CONFIG.MAX_TRANSFERS:
        return False
    for i in range(len(legs) - 1):
        if legs[i]["type"] != "transit" and legs[i + 1]["type"] != "transit":
            return False
    for leg in legs:
        if leg["type"] != "transit":
            duration = leg["arrival_time"] - leg["departure_time"]
            if duration < 0:
                duration += CONFIG.SECONDS_PER_DAY
            if duration > CONFIG.MAX_WALK_LEG_SEC:
                return False
    return True


# --------------------------------------------------------------------------- #
# Endpoints
# --------------------------------------------------------------------------- #
@app.get("/api/status")
async def get_status():
    now = datetime.now(CALIF_TZ)
    return {
        "server_time": now.strftime("%H:%M:%S"),
        "search_window": CONFIG.window_label(),
        "leave_now": CONFIG.LEAVE_NOW,
        "data_loaded": data_loaded,
        "max_transfers": CONFIG.MAX_TRANSFERS,
        "max_carpool_options": CONFIG.MAX_CARPOOL_JOURNEY_OPTIONS,
    }


@app.get("/api/all-stops-geojson")
async def get_all_stops():
    if not stops_cache:
        return {"type": "FeatureCollection", "features": []}
    features = [
        {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [stop.lon, stop.lat]},
            "properties": {"id": sid, "name": stop.name, "agency": stop.agency_id},
        }
        for sid, stop in stops_cache.items()
    ]
    return {"type": "FeatureCollection", "features": features}


@app.get("/api/route")
async def get_route(source: str, target: str, earliest_dep: str | None = None):
    if not router_instance:
        return JSONResponse({"error": "Router not initialized"}, status_code=503)

    # Default: dynamic current-time anchored window from config.
    # An explicit HH:MM:SS query param overrides it for ad-hoc searches.
    if earliest_dep:
        parts = earliest_dep.split(":")
        dep_seconds = int(parts[0]) * 3600 + int(parts[1]) * 60 + (int(parts[2]) if len(parts) > 2 else 0)
        result = await asyncio.to_thread(
            router_instance.query_range, source, target, dep_seconds
        )
    else:
        result = await asyncio.to_thread(
            router_instance.query_range, source, target
        )

    formatted = []
    for journey in result["journeys"]:
        legs = journey["legs"]
        if not _journey_is_acceptable(legs):
            continue
        steps = [s for s in (_build_step(leg) for leg in legs) if s]
        if steps:
            formatted.append(steps)
    return _finalize_journeys(formatted)


# --------------------------------------------------------------------------- #
# Carpool endpoints
# --------------------------------------------------------------------------- #
class CarpoolOfferBody(BaseModel):
    origin_stop_id: str
    destination_stop_id: str
    departure_time: str          # "HH:MM" or "HH:MM:SS"
    seats: int | None = None
    corridor_buffer_m: float | None = None
    max_corridor_stops: int | None = None


def _parse_hms(value: str) -> int:
    parts = (value or "").split(":")
    h = int(parts[0]) if len(parts) > 0 else 0
    m = int(parts[1]) if len(parts) > 1 else 0
    s = int(parts[2]) if len(parts) > 2 else 0
    return h * 3600 + m * 60 + s


@app.get("/api/carpool/rides")
async def list_carpool_rides():
    if not carpool_service:
        return []
    return carpool_service.list_rides(stops_cache)


@app.post("/api/carpool/offer")
async def offer_carpool(body: CarpoolOfferBody):
    if not carpool_service or not router_instance:
        return JSONResponse({"error": "Carpool service not ready"}, status_code=503)
    try:
        ride = await carpool_service.offer_ride(
            origin_stop_id=body.origin_stop_id,
            destination_stop_id=body.destination_stop_id,
            departure_seconds=_parse_hms(body.departure_time),
            seats=body.seats,
            buffer_m=body.corridor_buffer_m,
            max_corridor_stops=body.max_corridor_stops,
        )
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)
    public = ride.to_public(stops_cache)
    await sio.emit("carpool_ride_added", {"ride_id": ride.ride_id})
    return public


@app.delete("/api/carpool/rides/{ride_id}")
async def cancel_carpool(ride_id: str):
    if not carpool_service:
        return JSONResponse({"error": "Carpool service not ready"}, status_code=503)
    ok = await carpool_service.cancel_ride(ride_id)
    if not ok:
        return JSONResponse({"error": "Ride not found"}, status_code=404)
    await sio.emit("carpool_ride_removed", {"ride_id": ride_id})
    return {"status": "cancelled", "ride_id": ride_id}


class SeatUpdate(BaseModel):
    delta: int


@app.patch("/api/carpool/rides/{ride_id}/seats")
async def update_carpool_seats(ride_id: str, body: SeatUpdate):
    if not carpool_service:
        return JSONResponse({"error": "Carpool service not ready"}, status_code=503)
    ride = await carpool_service.update_seats(ride_id, body.delta)
    if ride is None:
        return JSONResponse({"error": "Ride not found"}, status_code=404)
    return ride.to_public(stops_cache)


@app.get("/health")
async def health():
    return {"status": "ok", "data_loaded": data_loaded}


register_az3_routes(
    app,
    get_router=get_router_snapshot,
    get_stops=get_stops_snapshot,
    get_shapes=get_shapes_snapshot,
    get_data_loaded=is_data_ready,
)


if __name__ == "__main__":
    # Pass the app object directly — do NOT use "server:socket_app" string import,
    # which loads this file twice (__main__ + server) and breaks AZ3 route handlers.
    uvicorn.run(socket_app, host=CONFIG.HOST, port=CONFIG.PORT, reload=False)
