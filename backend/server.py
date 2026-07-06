"""
FastAPI + Socket.IO server exposing the in-memory RAPTOR router.

The hot path supports four request shapes:
    /api/route                  — classic stop-to-stop (HTTP GET)
    /api/route-by-coords        — universal stop|address -> stop|address (POST)
    /api/places/autocomplete    — proxied Google Places autocomplete
    /api/places/details         — proxied Google Place details
"""

import asyncio
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from typing import List, Optional, Tuple

import socketio
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from config import CONFIG, CALIF_TZ, GTFS_DATA_DIR
from raptor_engine import load_all_data, RaptorRouter
from db_loader import load_all_data_from_db
from carpool import CarpoolService
from osrm_client import close_all as close_osrm
from address_search import EndPoint, build_seeds, compute_walking_legs_batch
import geocoding

# --------------------------------------------------------------------------- #
# Global state
# --------------------------------------------------------------------------- #
router_instance: RaptorRouter | None = None
carpool_service: CarpoolService | None = None
stops_cache: dict = {}
shapes_cache: dict = {}
system_nodes_cache: list = []
system_links_cache: list = []
data_loaded = False

sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins="*")


async def _load_data_task():
    """Load GTFS once at startup (off the event loop thread)."""
    global router_instance, carpool_service, stops_cache, shapes_cache
    global system_nodes_cache, system_links_cache, data_loaded
    try:
        if CONFIG.use_postgresql():
            print("--- Loading transit data from AZ3 PostgreSQL ---")
            (
                stops,
                routes,
                trips,
                shapes,
                system_nodes_cache,
                system_links_cache,
            ) = await asyncio.to_thread(load_all_data_from_db)
        else:
            print(f"--- LOADING GTFS from {GTFS_DATA_DIR} ---")
            stops, routes, trips, shapes = await asyncio.to_thread(load_all_data, str(GTFS_DATA_DIR))
            system_nodes_cache = []
            system_links_cache = []
        router_instance = await asyncio.to_thread(RaptorRouter, stops, routes, trips, shapes)
        stops_cache = stops
        shapes_cache = shapes
        data_loaded = True
        print(
            f"LOAD COMPLETE. Stops: {len(stops)}, "
            f"System nodes: {len(system_nodes_cache)}"
        )

        if CONFIG.CARPOOL_ENABLED:
            carpool_service = CarpoolService(router_instance)
            try:
                if CONFIG.CARPOOL_CLEAR_ON_STARTUP:
                    await carpool_service.clear_all()
                else:
                    await carpool_service.load(stops_cache)
            except Exception as exc:
                print(f"[carpool] init failed: {exc}")

        await sio.emit("sync_complete", {"total_stops": len(stops)})
    except Exception as exc:
        import traceback
        print(f"ERROR LOADING DATA: {exc}")
        traceback.print_exc()


@asynccontextmanager
async def lifespan(app: FastAPI):
    await _load_data_task()
    try:
        yield
    finally:
        await close_osrm()
        await geocoding.close()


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
    """Format seconds since midnight, wrapping correctly across day boundaries."""
    s = int(seconds) % CONFIG.SECONDS_PER_DAY
    return f"{s // 3600:02d}:{(s % 3600) // 60:02d}:{s % 60:02d}"


def slice_shape(shape_pts, from_lat, from_lon, to_lat, to_lon):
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
        step["Mode"] = "walk"
    return step


def _enrich_walk_step(step: dict, walk_info: dict) -> None:
    """Replace a walk step's straight-line Shape with an OSRM road geometry."""
    shape = walk_info.get("shape") or []
    if len(shape) >= 2:
        step["Shape"] = shape
    step["WalkSource"] = walk_info.get("source", "osrm")
    step["WalkDistanceMeters"] = float(walk_info.get("distance_m", 0.0))


async def _batch_walk_geometries(specs: dict) -> dict:
    """Run OSRM for every unique walk spec in parallel. specs: key -> (lat,lon)*2."""
    if not specs:
        return {}
    keys = list(specs.keys())
    results = await compute_walking_legs_batch([specs[k] for k in keys])
    return {k: r for k, r in zip(keys, results)}


def _collect_journey_walk_specs(journeys, src, dst, src_lat, src_lon, dst_lat, dst_lon):
    """
    Gather every unique walk leg that needs an OSRM polyline:
      * address pin -> first stop / last stop -> address pin
      * inter-stop transfer walks inside RAPTOR legs
    Returns (walk_specs dict, journey_meta list).
    """
    walk_specs: dict = {}
    journey_meta: list = []

    for journey in journeys:
        legs = journey.get("legs") or []
        if not legs:
            journey_meta.append({"entry_key": None, "exit_key": None, "leg_keys": []})
            continue

        entry_key = exit_key = None
        leg_keys: list = []

        if src.is_coords:
            entry_stop_id = legs[0]["from_stop_id"]
            entry_stop = stops_cache.get(entry_stop_id)
            if entry_stop:
                entry_key = ("src", entry_stop_id)
                walk_specs.setdefault(
                    entry_key,
                    (src_lat, src_lon, entry_stop.lat, entry_stop.lon),
                )

        if dst.is_coords:
            exit_stop_id = legs[-1]["to_stop_id"]
            exit_stop = stops_cache.get(exit_stop_id)
            if exit_stop:
                exit_key = ("dst", exit_stop_id)
                walk_specs.setdefault(
                    exit_key,
                    (exit_stop.lat, exit_stop.lon, dst_lat, dst_lon),
                )

        for leg in legs:
            if leg.get("type") != "walk":
                continue
            from_stop = stops_cache.get(leg["from_stop_id"])
            to_stop = stops_cache.get(leg["to_stop_id"])
            if not from_stop or not to_stop:
                continue
            leg_key = ("leg", leg["from_stop_id"], leg["to_stop_id"])
            leg_keys.append(leg_key)
            walk_specs.setdefault(
                leg_key,
                (from_stop.lat, from_stop.lon, to_stop.lat, to_stop.lon),
            )

        journey_meta.append({"entry_key": entry_key, "exit_key": exit_key, "leg_keys": leg_keys})

    return walk_specs, journey_meta


def _collect_stop_route_walk_specs(journeys):
    """Walk specs for classic stop-to-stop /api/route (no address pins)."""
    walk_specs: dict = {}
    journey_leg_keys: list = []
    for journey in journeys:
        legs = journey.get("legs") or []
        leg_keys: list = []
        for leg in legs:
            if leg.get("type") != "walk":
                continue
            from_stop = stops_cache.get(leg["from_stop_id"])
            to_stop = stops_cache.get(leg["to_stop_id"])
            if not from_stop or not to_stop:
                continue
            leg_key = ("leg", leg["from_stop_id"], leg["to_stop_id"])
            leg_keys.append(leg_key)
            walk_specs.setdefault(
                leg_key,
                (from_stop.lat, from_stop.lon, to_stop.lat, to_stop.lon),
            )
        journey_leg_keys.append(leg_keys)
    return walk_specs, journey_leg_keys


def _build_address_walk_step(
    *,
    from_label: str,
    from_lat: float,
    from_lon: float,
    to_label: str,
    to_lat: float,
    to_lon: float,
    departure_time_seconds: int,
    walk_info: dict,
    from_address: bool = True,
    to_address: bool = False,
    from_stop_id: Optional[str] = None,
    to_stop_id: Optional[str] = None,
) -> dict:
    """
    Build a Step-shaped dict for the walking leg between the user-pinned
    address and the first/last transit stop. Mirrors `_build_step` so the
    frontend can render it without special-casing.
    """
    arrival_time_seconds = int(departure_time_seconds + (walk_info["duration_s"] or 0))
    return {
        "FromStop": from_label,
        "FromStopId": from_stop_id or "__ADDRESS__",
        "FromStopCoords": {"lat": from_lat, "lon": from_lon},
        "ToStop": to_label,
        "ToStopId": to_stop_id or "__ADDRESS__",
        "ToStopCoords": {"lat": to_lat, "lon": to_lon},
        "DepartureTime": format_time(departure_time_seconds),
        "ArrivalTime": format_time(arrival_time_seconds),
        "Mode": "walk",
        "RouteId": None,
        "Shape": walk_info.get("shape") or [[from_lat, from_lon], [to_lat, to_lon]],
        "WalkSource": walk_info.get("source", "osrm"),
        "WalkDistanceMeters": float(walk_info.get("distance_m", 0.0)),
        "IsAddressLeg": True,
        "FromAddress": bool(from_address),
        "ToAddress": bool(to_address),
    }


def _count_transfers_from_steps(steps: list) -> int:
    transit_legs = sum(1 for s in steps if s.get("RouteId"))
    return max(0, transit_legs - 1)


def _count_transfers_raw(legs: list) -> int:
    transit_legs = sum(1 for leg in legs if leg.get("type") == "transit")
    return max(0, transit_legs - 1)


def _journey_signature(steps: list) -> tuple:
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
# Status / data endpoints
# --------------------------------------------------------------------------- #
@app.get("/api/status")
async def get_status():
    now = CONFIG.now_california()
    win_start, win_end = CONFIG.window_bounds()
    default_dep = CONFIG.DEFAULT_DEPARTURE
    if len(default_dep.split(":")) == 2:
        default_dep = f"{default_dep}:00"
    return {
        "server_time": now.strftime("%H:%M:%S"),
        "california_date": CONFIG.today_california().isoformat(),
        "california_datetime": now.strftime("%Y-%m-%d %H:%M:%S %Z"),
        "search_window": CONFIG.window_label(),
        "window_anchor": CONFIG.anchor_time_label(),
        "window_start_sec": win_start,
        "window_end_sec": win_end,
        "window_filters_by": "journey_start_time",
        "leave_now": CONFIG.LEAVE_NOW,
        "search_departure": CONFIG.anchor_time_label() if not CONFIG.LEAVE_NOW else None,
        "default_departure": default_dep[:5] if not CONFIG.LEAVE_NOW else None,
        "search_departure_fixed": not CONFIG.LEAVE_NOW,
        "data_loaded": data_loaded,
        "max_transfers": CONFIG.MAX_TRANSFERS,
        "max_rounds": CONFIG.effective_max_rounds(),
        "max_carpool_options": CONFIG.MAX_CARPOOL_JOURNEY_OPTIONS,
        "address_search_enabled": True,
        "nearest_stops_k": CONFIG.NEAREST_STOPS_K,
        "nearest_stops_max_radius_m": CONFIG.NEAREST_STOPS_MAX_RADIUS_M,
        "nearest_stops_tiers_m": CONFIG.nearest_stops_tiers(),
        "early_stop_first_journey": CONFIG.EARLY_STOP_FIRST_JOURNEY,
        "early_stop_extra_rounds": CONFIG.EARLY_STOP_EXTRA_ROUNDS,
        "places_enabled": geocoding.geocoding_available(),
        "service_day_filter": CONFIG.SERVICE_DAY_FILTER,
    }


@app.get("/api/window-for-departure")
async def window_for_departure(departure: str):
    """Preview the search window for a user-chosen departure time (PT)."""
    try:
        dep_sec = _parse_hms(departure)
    except (ValueError, IndexError):
        return JSONResponse({"error": "Invalid departure time. Use HH:MM or HH:MM:SS."},
                            status_code=400)
    win_start, win_end = CONFIG.window_bounds(dep_sec)
    return {
        "departure": departure,
        "departure_sec": dep_sec,
        "search_window": CONFIG.window_label(dep_sec),
        "window_anchor": CONFIG.anchor_time_label(dep_sec),
        "window_start_sec": win_start,
        "window_end_sec": win_end,
    }


@app.get("/api/all-stops-geojson")
async def get_all_stops():
    if not stops_cache:
        return {"type": "FeatureCollection", "features": []}
    features = [
        {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [stop.lon, stop.lat]},
            "properties": {
                "id": sid,
                "name": stop.name,
                "agency": stop.agency_id,
                "system_node_id": getattr(stop, "system_node_id", None),
            },
        }
        for sid, stop in stops_cache.items()
    ]
    return {"type": "FeatureCollection", "features": features}


@app.get("/api/system-nodes-geojson")
async def get_system_nodes_geojson():
    if not system_nodes_cache:
        return {"type": "FeatureCollection", "features": []}
    features = [
        {
            "type": "Feature",
            "geometry": {
                "type": "Point",
                "coordinates": [sn["lon"], sn["lat"]],
            },
            "properties": {
                "system_node_id": sn["system_node_id"],
                "member_count": sn["member_count"],
                "agencies": ",".join(sn.get("agencies") or []),
            },
        }
        for sn in system_nodes_cache
    ]
    return {"type": "FeatureCollection", "features": features}


@app.get("/api/system-node-links-geojson")
async def get_system_node_links_geojson(system_node_id: str | None = None):
    """LineStrings from each system node to its member agency stops (for map hover)."""
    links = system_links_cache
    if system_node_id:
        links = [lk for lk in links if lk["system_node_id"] == system_node_id]
    sn_coords = {sn["system_node_id"]: (sn["lon"], sn["lat"]) for sn in system_nodes_cache}
    features = []
    for lk in links:
        slon, slat = sn_coords.get(lk["system_node_id"], (lk["lon"], lk["lat"]))
        features.append(
            {
                "type": "Feature",
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[slon, slat], [lk["lon"], lk["lat"]]],
                },
                "properties": {
                    "system_node_id": lk["system_node_id"],
                    "agency_node_id": lk["agency_node_id"],
                    "agency": lk["agency"],
                    "name": lk["name"],
                },
            }
        )
    return {"type": "FeatureCollection", "features": features}


# --------------------------------------------------------------------------- #
# Classic stop-to-stop route (kept for back-compat with older callers)
# --------------------------------------------------------------------------- #
@app.get("/api/route")
async def get_route(source: str, target: str, earliest_dep: str | None = None):
    if not router_instance:
        return JSONResponse({"error": "Router not initialized"}, status_code=503)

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
    walk_specs, journey_leg_keys = _collect_stop_route_walk_specs(result["journeys"])
    walk_results = await _batch_walk_geometries(walk_specs)

    for journey, leg_keys in zip(result["journeys"], journey_leg_keys):
        legs = journey["legs"]
        if not _journey_is_acceptable(legs):
            continue
        steps = []
        for leg in legs:
            step = _build_step(leg)
            if not step:
                continue
            if leg.get("type") == "walk":
                leg_key = ("leg", leg["from_stop_id"], leg["to_stop_id"])
                if leg_key in walk_results:
                    _enrich_walk_step(step, walk_results[leg_key])
            steps.append(step)
        if steps:
            formatted.append(steps)
    return _finalize_journeys(formatted)


@app.get("/api/query-raw")
async def query_raw(
    source: str | None = None,
    target: str | None = None,
    source_lat: float | None = None,
    source_lon: float | None = None,
    target_lat: float | None = None,
    target_lon: float | None = None,
    earliest_dep: str | None = None,
    window_before_sec: int | None = None,
    window_after_sec: int | None = None,
    min_transfers: int = 0,
    max_transfers: int | None = None,
):
    """
    Raw RAPTOR journeys for AZ3 integration.

    Accepts EITHER stop ids (``source`` / ``target``) OR address pins
    (``source_lat`` + ``source_lon`` / ``target_lat`` + ``target_lon``).
    Mixed is allowed (address on one side, stop id on the other).

    Returns unformatted legs (trip_id, route_id, stop ids, epoch-second times)
    so callers can map to their own trip schema.  For coord seeds each journey
    also carries ``source_walk_seconds`` / ``target_walk_seconds`` describing
    the pin-to-first-stop and last-stop-to-pin walk.

    Unknown stop ids resolve to an empty journey list (never 400) so that
    callers can iterate over many candidate stop pairs without special-casing
    missing nodes.
    """
    if not router_instance:
        return JSONResponse({"error": "Router not initialized"}, status_code=503)

    src_is_coords = source_lat is not None and source_lon is not None
    tgt_is_coords = target_lat is not None and target_lon is not None

    if not src_is_coords and not source:
        return JSONResponse(
            {"error": "Provide either source (stop id) or source_lat+source_lon."},
            status_code=400,
        )
    if not tgt_is_coords and not target:
        return JSONResponse(
            {"error": "Provide either target (stop id) or target_lat+target_lon."},
            status_code=400,
        )

    dep_seconds = None
    if earliest_dep:
        try:
            dep_seconds = _parse_hms(earliest_dep)
        except (ValueError, IndexError):
            return JSONResponse(
                {"error": "Invalid earliest_dep. Use HH:MM or HH:MM:SS."},
                status_code=400,
            )

    diagnostics: dict = {
        "source": {"lat": source_lat, "lon": source_lon} if src_is_coords else {"stop_id": source},
        "target": {"lat": target_lat, "lon": target_lon} if tgt_is_coords else {"stop_id": target},
    }

    # Fast-path: both endpoints are known stop ids -> use query_range (single-seed).
    if not src_is_coords and not tgt_is_coords:
        src_known = source in stops_cache
        tgt_known = target in stops_cache
        if not src_known or not tgt_known:
            diagnostics["known"] = {"source": src_known, "target": tgt_known}
            print(f"[query-raw] unknown stop id(s) source={source} target={target} — returning empty journeys")
            return {"journeys": [], "diagnostics": {**diagnostics, "reason": "unknown_stop"}}

        result = await asyncio.to_thread(
            router_instance.query_range,
            source,
            target,
            dep_seconds,
            window_after_sec,
            window_before_sec,
            min_transfers,
            max_transfers,
        )
        journey_count = len(result.get("journeys", [])) if isinstance(result, dict) else 0
        print(
            f"[query-raw] source={source} target={target} earliest_dep={earliest_dep} "
            f"win_before={window_before_sec} win_after={window_after_sec} "
            f"min_transfers={min_transfers} max_transfers={max_transfers} -> {journey_count} journeys"
        )
        result["diagnostics"] = {**diagnostics, "journey_count": journey_count}
        return result

    # Coord path (at least one endpoint is a pin).
    try:
        src_ep = (
            EndPoint(kind="coords", lat=float(source_lat), lon=float(source_lon))
            if src_is_coords else EndPoint(kind="stop", stop_id=source)
        )
        dst_ep = (
            EndPoint(kind="coords", lat=float(target_lat), lon=float(target_lon))
            if tgt_is_coords else EndPoint(kind="stop", stop_id=target)
        )
        source_seeds = build_seeds(src_ep, router_instance)
        target_seeds = build_seeds(dst_ep, router_instance)
    except ValueError as exc:
        print(f"[query-raw] seed-building failed: {exc} — returning empty journeys")
        return {"journeys": [], "diagnostics": {**diagnostics, "reason": "seed_error", "error": str(exc)}}

    if not source_seeds or not target_seeds:
        print(f"[query-raw] empty seeds src={len(source_seeds)} tgt={len(target_seeds)} — no journeys")
        return {"journeys": [], "diagnostics": {**diagnostics, "reason": "no_seeds"}}

    result = await asyncio.to_thread(
        router_instance.query_by_coords,
        source_seeds,
        target_seeds,
        dep_seconds,
        window_before_sec,
        window_after_sec,
        min_transfers,
        max_transfers,
    )

    # Annotate each journey with the pin->boarding-stop walk seconds so AZ3
    # can populate its "origin walk duration" without re-running geometry.
    for journey in result.get("journeys", []):
        legs = journey.get("legs", [])
        if not legs:
            continue
        first_stop = legs[0].get("from_stop_id")
        if first_stop and first_stop in source_seeds:
            journey["source_walk_seconds"] = int(source_seeds[first_stop])
        # target_walk_seconds is already emitted by _run_range_raptor for coord
        # seeds; fall back to the seed dict if it's missing for any reason.
        if "target_walk_seconds" not in journey:
            last_stop = legs[-1].get("to_stop_id")
            if last_stop and last_stop in target_seeds:
                journey["target_walk_seconds"] = int(target_seeds[last_stop])

    journey_count = len(result.get("journeys", []))
    print(
        f"[query-raw] source={diagnostics['source']} target={diagnostics['target']} "
        f"earliest_dep={earliest_dep} win_before={window_before_sec} win_after={window_after_sec} "
        f"min_transfers={min_transfers} max_transfers={max_transfers} -> {journey_count} journeys"
    )
    result["diagnostics"] = {**diagnostics, "journey_count": journey_count}
    return result


# --------------------------------------------------------------------------- #
# Universal route-by-coords endpoint (handles all four cases)
# --------------------------------------------------------------------------- #
class EndpointModel(BaseModel):
    stop_id: Optional[str] = None
    lat: Optional[float] = None
    lon: Optional[float] = None
    address: Optional[str] = None


class RouteByCoordsBody(BaseModel):
    source: EndpointModel
    target: EndpointModel
    earliest_dep: Optional[str] = None  # "HH:MM" or "HH:MM:SS"
    nearest_k: Optional[int] = None
    nearest_radius_m: Optional[float] = None


async def _run_query_raw(
    src: "EndPoint",
    dst: "EndPoint",
    *,
    earliest_dep: Optional[str],
    nearest_k: Optional[int] = None,
    nearest_radius_m: Optional[float] = None,
) -> dict:
    """
    Run the same RAPTOR query as ``POST /api/route-by-coords`` but return raw
    journeys (for AZ3 to map into its own trip format).
    """
    diagnostics: dict = {
        "source": (
            {"lat": src.lat, "lon": src.lon} if src.kind == "coords"
            else {"stop_id": src.stop_id}
        ),
        "target": (
            {"lat": dst.lat, "lon": dst.lon} if dst.kind == "coords"
            else {"stop_id": dst.stop_id}
        ),
    }

    try:
        source_seeds = build_seeds(
            src, router_instance, k=nearest_k, max_radius_m=nearest_radius_m
        )
        target_seeds = build_seeds(
            dst, router_instance, k=nearest_k, max_radius_m=nearest_radius_m
        )
    except ValueError as exc:
        print(f"[query-raw] seed-building failed: {exc}")
        return {"journeys": [], "diagnostics": {**diagnostics, "reason": "seed_error", "error": str(exc)}}

    if not source_seeds or not target_seeds:
        print(f"[query-raw] empty seeds src={len(source_seeds)} tgt={len(target_seeds)}")
        return {"journeys": [], "diagnostics": {**diagnostics, "reason": "no_seeds"}}

    dep_seconds = None
    if earliest_dep:
        try:
            dep_seconds = _parse_hms(earliest_dep)
        except (ValueError, IndexError):
            return JSONResponse(
                {"error": "Invalid earliest_dep. Use HH:MM or HH:MM:SS."},
                status_code=400,
            )

    # Identical call to route_by_coords — window + max transfers from CONFIG env.
    result = await asyncio.to_thread(
        router_instance.query_by_coords,
        source_seeds,
        target_seeds,
        dep_seconds,
    )

    for journey in result.get("journeys", []):
        legs = journey.get("legs", [])
        if not legs:
            continue
        first_stop = legs[0].get("from_stop_id")
        if first_stop and first_stop in source_seeds:
            journey["source_walk_seconds"] = int(source_seeds[first_stop])
        if "target_walk_seconds" not in journey:
            last_stop = legs[-1].get("to_stop_id")
            if last_stop and last_stop in target_seeds:
                journey["target_walk_seconds"] = int(target_seeds[last_stop])

    journey_count = len(result.get("journeys", [])) if isinstance(result, dict) else 0
    print(
        f"[query-raw] source={diagnostics['source']} target={diagnostics['target']} "
        f"earliest_dep={earliest_dep} -> {journey_count} journeys"
    )
    result["diagnostics"] = {**diagnostics, "journey_count": journey_count}
    return result


@app.post("/api/query-raw")
async def query_raw_post(body: RouteByCoordsBody):
    """
    Raw RAPTOR journeys — POST body is **identical** to the Raptor frontend's
    ``POST /api/route-by-coords`` (``source``, ``target``, optional
    ``earliest_dep``).  Time window and transfer limits come from Raptor's
    own env vars (``RAPTOR_WINDOW_*``, ``RAPTOR_MAX_TRANSFERS``).
    """
    if not router_instance:
        return JSONResponse({"error": "Router not initialized"}, status_code=503)

    try:
        src = EndPoint.from_dict(body.source.model_dump(exclude_none=True))
        dst = EndPoint.from_dict(body.target.model_dump(exclude_none=True))
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)

    if src.kind == "stop" and dst.kind == "stop" and src.stop_id == dst.stop_id:
        return JSONResponse(
            {"error": "Source and destination are the same stop"},
            status_code=400,
        )

    return await _run_query_raw(
        src, dst,
        earliest_dep=body.earliest_dep,
        nearest_k=body.nearest_k,
        nearest_radius_m=body.nearest_radius_m,
    )


def _parse_hms(value: str) -> int:
    parts = (value or "").split(":")
    h = int(parts[0]) if len(parts) > 0 else 0
    m = int(parts[1]) if len(parts) > 1 else 0
    s = int(parts[2]) if len(parts) > 2 else 0
    return h * 3600 + m * 60 + s


def _endpoint_pin_coords(ep: EndPoint) -> Tuple[float, float, str]:
    """Return (lat, lon, label) for an address pin (coords endpoint)."""
    if ep.kind == "stop":
        s = stops_cache.get(ep.stop_id)
        return (s.lat, s.lon, s.name) if s else (0.0, 0.0, ep.stop_id or "")
    return (ep.lat, ep.lon, ep.address or f"{ep.lat:.5f}, {ep.lon:.5f}")


@app.post("/api/route-by-coords")
async def route_by_coords(body: RouteByCoordsBody):
    if not router_instance:
        return JSONResponse({"error": "Router not initialized"}, status_code=503)

    try:
        src = EndPoint.from_dict(body.source.model_dump(exclude_none=True))
        dst = EndPoint.from_dict(body.target.model_dump(exclude_none=True))
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)

    if src.kind == "stop" and dst.kind == "stop" and src.stop_id == dst.stop_id:
        return JSONResponse({"error": "Source and destination are the same stop"},
                            status_code=400)

    # Build per-endpoint seed dicts (single stop or K nearest stops).
    try:
        source_seeds = build_seeds(src, router_instance,
                                   k=body.nearest_k, max_radius_m=body.nearest_radius_m)
        target_seeds = build_seeds(dst, router_instance,
                                   k=body.nearest_k, max_radius_m=body.nearest_radius_m)
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)

    if not source_seeds:
        return JSONResponse({
            "error": "No transit stops within walking distance of source. "
                     "Try widening nearest_radius_m or picking a different pin."
        }, status_code=400)
    if not target_seeds:
        return JSONResponse({
            "error": "No transit stops within walking distance of destination. "
                     "Try widening nearest_radius_m or picking a different pin."
        }, status_code=400)

    dep_seconds = _parse_hms(body.earliest_dep) if body.earliest_dep else None

    result = await asyncio.to_thread(
        router_instance.query_by_coords,
        source_seeds, target_seeds, dep_seconds,
    )

    src_lat, src_lon, src_label = _endpoint_pin_coords(src)
    dst_lat, dst_lon, dst_label = _endpoint_pin_coords(dst)

    walk_specs, journey_meta = _collect_journey_walk_specs(
        result["journeys"], src, dst, src_lat, src_lon, dst_lat, dst_lon,
    )
    walk_results = await _batch_walk_geometries(walk_specs)

    # Build the final journey list with OSRM road polylines on every walk leg.
    formatted: List[list] = []
    for journey, meta in zip(result["journeys"], journey_meta):
        legs = journey["legs"]
        if not _journey_is_acceptable(legs):
            continue
        steps = []
        for leg in legs:
            step = _build_step(leg)
            if not step:
                continue
            if leg.get("type") == "walk":
                leg_key = ("leg", leg["from_stop_id"], leg["to_stop_id"])
                if leg_key in walk_results:
                    _enrich_walk_step(step, walk_results[leg_key])
            steps.append(step)
        if not steps:
            continue

        entry_key = meta["entry_key"]
        exit_key = meta["exit_key"]

        # Prepend the walk from the source-address pin to the first stop.
        if entry_key and entry_key in walk_results:
            entry_stop_id = entry_key[1]
            entry_stop = stops_cache.get(entry_stop_id)
            if entry_stop:
                walk_info = walk_results[entry_key]
                first_dep_str = steps[0]["DepartureTime"]
                first_dep_sec = _parse_hms(first_dep_str)
                # Keep timeline aligned with RAPTOR (seeds use haversine walk seconds).
                seed_walk = int(source_seeds.get(entry_stop_id, walk_info["duration_s"]))
                walk_dur = max(int(walk_info["duration_s"]), seed_walk)
                walk_start_sec = first_dep_sec - walk_dur
                walk_info_display = {**walk_info, "duration_s": float(walk_dur)}
                steps.insert(0, _build_address_walk_step(
                    from_label=src_label, from_lat=src_lat, from_lon=src_lon,
                    to_label=entry_stop.name, to_lat=entry_stop.lat, to_lon=entry_stop.lon,
                    departure_time_seconds=walk_start_sec,
                    walk_info=walk_info_display,
                    from_address=True, to_address=False,
                    to_stop_id=entry_stop_id,
                ))

        # Append the walk from the last stop to the destination-address pin.
        if exit_key and exit_key in walk_results:
            exit_stop_id = exit_key[1]
            exit_stop = stops_cache.get(exit_stop_id)
            if exit_stop:
                walk_info = walk_results[exit_key]
                last_arr_str = steps[-1]["ArrivalTime"]
                last_arr_sec = _parse_hms(last_arr_str)
                seed_walk = int(target_seeds.get(exit_stop_id, walk_info["duration_s"]))
                walk_dur = max(int(walk_info["duration_s"]), seed_walk)
                walk_info_display = {**walk_info, "duration_s": float(walk_dur)}
                steps.append(_build_address_walk_step(
                    from_label=exit_stop.name, from_lat=exit_stop.lat, from_lon=exit_stop.lon,
                    to_label=dst_label, to_lat=dst_lat, to_lon=dst_lon,
                    departure_time_seconds=last_arr_sec,
                    walk_info=walk_info_display,
                    from_address=False, to_address=True,
                    from_stop_id=exit_stop_id,
                ))

        formatted.append(steps)

    return {
        "source": {
            "kind": src.kind,
            "label": src_label,
            "lat": src_lat,
            "lon": src_lon,
            "stop_id": src.stop_id,
        },
        "target": {
            "kind": dst.kind,
            "label": dst_label,
            "lat": dst_lat,
            "lon": dst_lon,
            "stop_id": dst.stop_id,
        },
        "journeys": _finalize_journeys(formatted),
    }


# --------------------------------------------------------------------------- #
# Google Places proxy endpoints
# --------------------------------------------------------------------------- #
class PlacesAutocompleteBody(BaseModel):
    input: str
    session_token: Optional[str] = None
    limit: Optional[int] = 8


class PlacesDetailsBody(BaseModel):
    place_id: str
    session_token: Optional[str] = None


@app.post("/api/places/autocomplete")
async def places_autocomplete(body: PlacesAutocompleteBody):
    try:
        suggestions = await geocoding.autocomplete(
            body.input,
            session_token=body.session_token,
            limit=body.limit or 8,
        )
        return {"suggestions": suggestions}
    except geocoding.GeocodingError as exc:
        return JSONResponse({"error": str(exc), "suggestions": []}, status_code=502)


@app.post("/api/places/details")
async def places_details(body: PlacesDetailsBody):
    try:
        details = await geocoding.place_details(body.place_id, session_token=body.session_token)
        return details
    except geocoding.GeocodingError as exc:
        return JSONResponse({"error": str(exc)}, status_code=502)


class PlacesGeocodeBody(BaseModel):
    address: str


@app.post("/api/places/geocode")
async def places_geocode(body: PlacesGeocodeBody):
    """Forward-geocode a typed address string to lat/lon (classic Geocoding API)."""
    try:
        return await geocoding.forward_geocode(body.address)
    except geocoding.GeocodingError as exc:
        return JSONResponse({"error": str(exc)}, status_code=502)


class ReverseGeocodeBody(BaseModel):
    lat: float
    lon: float


@app.post("/api/places/reverse")
async def places_reverse(body: ReverseGeocodeBody):
    try:
        address = await geocoding.reverse_geocode(body.lat, body.lon)
        return {"address": address}
    except geocoding.GeocodingError as exc:
        return JSONResponse({"error": str(exc), "address": None}, status_code=502)


# --------------------------------------------------------------------------- #
# Carpool endpoints (unchanged)
# --------------------------------------------------------------------------- #
class CarpoolOfferBody(BaseModel):
    origin_stop_id: str
    destination_stop_id: str
    departure_time: str
    seats: int | None = None
    corridor_buffer_m: float | None = None
    max_corridor_stops: int | None = None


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


# --------------------------------------------------------------------------- #
# Frontend static build (Vite dist/)
# --------------------------------------------------------------------------- #
FRONTEND_DIST = Path(__file__).resolve().parent / "dist"

if FRONTEND_DIST.is_dir():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="frontend-assets")

    @app.get("/")
    async def serve_frontend_index():
        return FileResponse(FRONTEND_DIST / "index.html")

    @app.get("/vite.svg")
    async def serve_vite_svg():
        return FileResponse(FRONTEND_DIST / "vite.svg")

    @app.get("/{full_path:path}")
    async def serve_frontend_spa(full_path: str):
        if full_path.startswith(("api/", "socket.io")) or full_path == "health":
            raise HTTPException(status_code=404)
        candidate = FRONTEND_DIST / full_path
        if candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
else:
    print(f"[frontend] dist not found at {FRONTEND_DIST}; static routes disabled")


if __name__ == "__main__":
    import os
    reload = os.environ.get("RAPTOR_RELOAD", "false").strip().lower() in ("1", "true", "yes")
    uvicorn.run(
        "server:socket_app",
        host=CONFIG.HOST,
        port=CONFIG.PORT,
        reload=reload,
    )
