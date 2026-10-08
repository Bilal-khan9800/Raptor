"""
FastAPI + Socket.IO server exposing the in-memory RAPTOR router.

The hot path supports four request shapes:
    /api/route                  — classic stop-to-stop (HTTP GET)
    /api/route-by-coords        — universal stop|address -> stop|address (POST)
    /api/places/autocomplete    — proxied Google Places autocomplete
    /api/places/details         — proxied Google Place details
"""

import asyncio
import os
import sys
import threading
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from pathlib import Path
from typing import List, Optional, Tuple

import socketio
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from config import CONFIG, CALIF_TZ, DEFAULT_SETTINGS, RuntimeSettings
from raptor_engine import RaptorRouter
from db_loader import load_all_data_from_db, load_active_carpool_trips
from footpath_sync import refresh_footpaths_incremental
from carpool import CarpoolService, RideNotOnServiceDay
from osrm_client import close_all as close_osrm
from address_search import (
    EndPoint,
    access_radius_ladder,
    build_access_seeds,
    build_seeds,
    compute_walking_legs_batch,
    postprocess_address_destination_journeys,
    _first_transit_board_stop_id,
    _egress_stop_id,
)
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
# Memory-sync state: True while an in-process reload of the schedule from the
# AZ3 PostgreSQL DB is running (triggered from the AZ3 frontend). Callers poll
# /api/status to know when the new service-date trips are live in memory.
sync_in_progress = False
last_sync_error: str | None = None
last_sync_finished_at: str | None = None
router_lock = threading.Lock()

sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins="*")


async def _load_data_task():
    """Load GTFS once at startup (off the event loop thread)."""
    global router_instance, carpool_service, stops_cache, shapes_cache
    global system_nodes_cache, system_links_cache, data_loaded
    try:
        print("--- Loading transit data from AZ3 PostgreSQL ---")
        (
            stops,
            routes,
            trips,
            shapes,
            system_nodes_cache,
            system_links_cache,
        ) = await asyncio.to_thread(load_all_data_from_db)
        router_instance = await asyncio.to_thread(RaptorRouter, stops, routes, trips, shapes)
        stops_cache = stops
        shapes_cache = shapes
        data_loaded = True
        print(
            f"LOAD COMPLETE. Stops: {len(stops)}, "
            f"System nodes: {len(system_nodes_cache)}"
        )
        print("[server] incremental footpath refresh: POST /api/footpaths/refresh")

        if CONFIG.CARPOOL_ENABLED:
            carpool_service = CarpoolService(router_instance)
            try:
                if CONFIG.CARPOOL_CLEAR_ON_STARTUP:
                    await carpool_service.clear_all()
                else:
                    await carpool_service.load(stops_cache)
            except Exception as exc:
                print(f"[carpool] init failed: {exc}")

            # Postgres is the source of truth for carpool (flex route) trips —
            # load them directly here, the same way every other trip is
            # loaded, instead of only relying on AZ3 to push them over HTTP.
            # This is what makes a carpool ride survive a RAPTOR-only restart:
            # no need to wait for AZ3's next push or its periodic resync.
            try:
                db_carpool_trips = await asyncio.to_thread(load_active_carpool_trips)
                loaded_from_db = 0
                for trip in db_carpool_trips:
                    try:
                        await carpool_service.register_external_ride(
                            external_id=str(trip["trip_db_id"]),
                            route_name=f"Flex {trip['trip_db_id']}",
                            stop_ids=trip["stop_ids"],
                            departure_times=trip["departure_times"],
                            arrival_times=trip["arrival_times"],
                            shape_coords=trip["shape_coords"],
                            service_date=trip["service_date"],
                        )
                        loaded_from_db += 1
                    except RideNotOnServiceDay:
                        # Yesterday's carpool already over: only the ones still
                        # running past midnight are loaded.
                        pass
                    except ValueError as exc:
                        print(f"[carpool] skip PostgreSQL trip {trip['trip_db_id']}: {exc}")
                print(f"[carpool] loaded {loaded_from_db} carpool trip(s) from PostgreSQL")
            except Exception as exc:
                print(f"[carpool] PostgreSQL carpool load failed: {exc}")

            active_carpool_rides = sum(1 for r in carpool_service.rides.values() if r.status == "active")
            print(f"[carpool] {active_carpool_rides} carpool ride(s) in memory after load/sync")

        await sio.emit("sync_complete", {"total_stops": len(stops)})
    except Exception as exc:
        import traceback
        print(f"ERROR LOADING DATA: {exc}")
        traceback.print_exc()


# --------------------------------------------------------------------------- #
# Daily memory sync (cron)
# --------------------------------------------------------------------------- #
# Reload the in-memory schedule from PostgreSQL every day at a fixed California
# wall-clock time so trips for the new service date go live automatically —
# without a manual "Memory Sync" click or a process restart.
DAILY_SYNC_ENABLED = os.environ.get("RAPTOR_DAILY_SYNC_ENABLED", "true").strip().lower() in ("1", "true", "yes")
DAILY_SYNC_TIME = os.environ.get("RAPTOR_DAILY_SYNC_TIME", "00:05").strip()  # HH:MM, California time


def _parse_daily_sync_time(value: str) -> Tuple[int, int]:
    """Parse an HH:MM string into (hour, minute); falls back to 00:05."""
    try:
        h_str, m_str = value.split(":")
        hour, minute = int(h_str), int(m_str)
        if 0 <= hour <= 23 and 0 <= minute <= 59:
            return hour, minute
    except (ValueError, AttributeError):
        pass
    print(f"[cron] invalid RAPTOR_DAILY_SYNC_TIME '{value}', defaulting to 00:05")
    return 0, 5


def _seconds_until_next_daily_sync(hour: int, minute: int) -> float:
    """Seconds from now until the next California-local occurrence of hour:minute.

    Uses pytz.localize() on a naive datetime so the result stays correct across
    daylight-saving transitions (fixed-offset .replace() would drift by an hour).
    """
    now = CONFIG.now_california()
    naive_now = now.replace(tzinfo=None)
    naive_target = naive_now.replace(hour=hour, minute=minute, second=0, microsecond=0)
    if naive_target <= naive_now:
        naive_target += timedelta(days=1)
    target = CALIF_TZ.localize(naive_target)
    return max(1.0, (target - now).total_seconds())


async def _daily_memory_sync_scheduler():
    """Background task: sleep until the configured California time, then run an
    in-process memory sync. Repeats forever. Cancelled on shutdown."""
    global sync_in_progress, last_sync_error
    hour, minute = _parse_daily_sync_time(DAILY_SYNC_TIME)
    print(f"[cron] daily memory sync scheduled for {hour:02d}:{minute:02d} America/Los_Angeles")
    while True:
        wait = _seconds_until_next_daily_sync(hour, minute)
        next_run = CONFIG.now_california() + timedelta(seconds=wait)
        print(f"[cron] next memory sync at {next_run.strftime('%Y-%m-%d %H:%M:%S %Z')} (in {wait/3600:.2f}h)")
        try:
            await asyncio.sleep(wait)
        except asyncio.CancelledError:
            print("[cron] daily memory sync scheduler stopped")
            raise
        if sync_in_progress:
            # A manual sync is already running — skip this tick.
            print("[cron] skipping scheduled sync (a memory sync is already in progress)")
            continue
        print("[cron] triggering scheduled daily memory sync")
        sync_in_progress = True
        last_sync_error = None
        try:
            await _run_memory_sync()
        except Exception as exc:  # noqa: BLE001 — never let the scheduler die
            print(f"[cron] scheduled memory sync error: {exc}")
        # Small guard so we don't immediately re-enter the same minute.
        await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await _load_data_task()
    cron_task: Optional[asyncio.Task] = None
    if DAILY_SYNC_ENABLED:
        cron_task = asyncio.create_task(_daily_memory_sync_scheduler())
    else:
        print("[cron] daily memory sync disabled (RAPTOR_DAILY_SYNC_ENABLED=false)")
    try:
        yield
    finally:
        if cron_task is not None:
            cron_task.cancel()
            try:
                await cron_task
            except asyncio.CancelledError:
                pass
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


def _needs_access_walk(ep: EndPoint, actual_stop_id: Optional[str]) -> bool:
    """
    True when a walk leg is needed between an endpoint's own anchor point
    (address pin, or the originally picked node) and the stop a journey
    actually starts/ends at.

    * coords endpoint: always true (a pin is never "the same as" a stop).
    * stop endpoint: only true when the journey's actual entry/exit stop
      differs from the one the user picked - i.e. node-fallback kicked in.
    """
    if ep.is_coords:
        return True
    return ep.kind == "stop" and actual_stop_id is not None and actual_stop_id != ep.stop_id


def _collect_journey_walk_specs(journeys, src, dst, src_lat, src_lon, dst_lat, dst_lon):
    """
    Gather every unique walk leg that needs an OSRM polyline:
      * address pin / picked-node anchor -> actual entry stop
      * actual exit stop -> address pin / picked-node anchor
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

        entry_stop_id = _first_transit_board_stop_id(legs)
        if entry_stop_id and _needs_access_walk(src, entry_stop_id):
            entry_stop = stops_cache.get(entry_stop_id)
            if entry_stop:
                entry_key = ("src", entry_stop_id)
                walk_specs.setdefault(
                    entry_key,
                    (src_lat, src_lon, entry_stop.lat, entry_stop.lon),
                )

        exit_stop_id = _egress_stop_id(journey, legs)
        if exit_stop_id and _needs_access_walk(dst, exit_stop_id):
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
    leg_kind: str = "address",
) -> dict:
    """
    Build a Step-shaped dict for an access/egress walk leg: either between
    the user-pinned address and the first/last transit stop (leg_kind
    "address"), or between a picked node and the nearby stop the search
    actually used after node-mode fallback (leg_kind "node_fallback").
    Mirrors `_build_step` so the frontend can render it without special-casing.
    """
    duration_s = walk_info["duration_s"] or 0
    arrival_time_seconds = int(departure_time_seconds + duration_s)
    ondemand = bool(
        duration_s >= DEFAULT_SETTINGS.ondemand_walk_threshold_sec
    )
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
        "IsAddressLeg": leg_kind == "address",
        "IsNodeFallbackLeg": leg_kind == "node_fallback",
        "FromAddress": bool(from_address),
        "ToAddress": bool(to_address),
        "OnDemandRecommended": ondemand,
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


def _carpool_ride_identity(steps: list) -> tuple:
    """
    What physically distinguishes one carpool journey from another: which
    driver's ride(s) it uses, where it ends, and when it gets there.

    Two journeys sharing all three are not two options — they are the same car
    boarded at two different points along its route. That is the case worth
    collapsing, and it is a property of the journeys themselves, so no cap on
    how many carpool results may be shown is needed to detect it.
    """
    rides = tuple(
        s.get("RouteLongId") or s.get("RouteId")
        for s in steps
        if s.get("Mode") == "carpool" or s.get("AgencyId") == "CARPOOL"
    )
    return (rides, steps[-1].get("ToStopId"), steps[-1].get("ArrivalTime"))


def _first_carpool_board_seconds(steps: list) -> int:
    for s in steps:
        if s.get("Mode") == "carpool" or s.get("AgencyId") == "CARPOOL":
            return _parse_hms(s["DepartureTime"])
    return 0


def _collapse_duplicate_carpool_rides(journeys: list) -> list:
    """
    Collapse journeys that ride the same car to the same place at the same time.

    The case this exists for: a carpool runs D -> E -> F while a train runs
    A -> D -> E. RAPTOR correctly finds both "train to D, carpool D->F" and
    "train to E, carpool E->F". Same driver, same arrival — one real option
    presented twice.

    The survivor is the one that boards the carpool LATEST: it spends less time
    in the car and rides the scheduled service further, which is both the
    better trip and the one a rider recognises as sensible. Fewer transfers
    still wins first.

    Journeys using genuinely different rides keep their own identity and all
    survive — this replaces a rule that discarded every carpool result but one,
    which also hid second drivers and later departures.
    """
    if not journeys:
        return []
    best: dict = {}
    for steps in journeys:
        key = _carpool_ride_identity(steps)
        rank = (_count_transfers_from_steps(steps), -_first_carpool_board_seconds(steps))
        prev = best.get(key)
        if prev is None or rank < prev[0]:
            best[key] = (rank, steps)
    return [v[1] for v in best.values()]


def _finalize_journeys(journeys: list, settings: RuntimeSettings = DEFAULT_SETTINGS) -> list:
    max_transfers = settings.max_transfers
    best_by_sig: dict = {}
    for steps in journeys:
        if not steps:
            continue
        if max_transfers is not None and _count_transfers_from_steps(steps) > max_transfers:
            continue
        sig = _journey_signature(steps)
        dep = steps[0]["DepartureTime"]
        prev = best_by_sig.get(sig)
        if prev is None or dep < prev[0]:
            best_by_sig[sig] = (dep, steps)

    unique = [v[1] for v in best_by_sig.values()]
    plain = [s for s in unique if not _has_carpool(s)]
    carpool = _collapse_duplicate_carpool_rides([s for s in unique if _has_carpool(s)])

    combined = plain + carpool
    combined.sort(key=_journey_sort_key)
    return combined


def _journey_is_acceptable(legs, settings: RuntimeSettings = DEFAULT_SETTINGS) -> bool:
    if settings.max_transfers is not None and _count_transfers_raw(legs) > settings.max_transfers:
        return False
    for i in range(len(legs) - 1):
        if legs[i]["type"] != "transit" and legs[i + 1]["type"] != "transit":
            return False
    for leg in legs:
        if leg["type"] != "transit":
            duration = leg["arrival_time"] - leg["departure_time"]
            if duration < 0:
                duration += CONFIG.SECONDS_PER_DAY
            # The cap is on a transfer walk between two stops. The access and
            # egress legs are not in `legs` and are deliberately uncapped —
            # a long one becomes a rideshare rather than disqualifying the trip.
            if duration > settings.max_walk_leg_sec:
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
        "sync_in_progress": sync_in_progress,
        "last_sync_error": last_sync_error,
        "last_sync_finished_at": last_sync_finished_at,
        "address_search_enabled": True,
        "places_enabled": geocoding.geocoding_available(),
        # Search policy defaults. AZ3 overrides these per request from its
        # Database Control page; these are what applies when nobody says.
        "default_settings": DEFAULT_SETTINGS.as_dict(),
        "access_radius_ladder_m": [int(r) for r in access_radius_ladder(DEFAULT_SETTINGS)],
        # Safety valves, not tuning knobs.
        "max_rounds_ceiling": CONFIG.MAX_ROUNDS_CEILING,
        "max_departures_ceiling": CONFIG.MAX_DEPARTURES_CEILING,
        "max_seeds_ceiling": CONFIG.MAX_SEEDS_CEILING,
    }


async def _run_memory_sync():
    """Reload the schedule for the current service date and rebuild the router
    in-process. Runs off the event loop; guarded by the sync_in_progress flag."""
    global sync_in_progress, last_sync_error, last_sync_finished_at
    from datetime import datetime, timezone
    try:
        print("--- MEMORY SYNC: reloading schedule from AZ3 PostgreSQL ---")
        await _load_data_task()
        last_sync_error = None
        print("--- MEMORY SYNC: complete ---")
    except Exception as exc:  # noqa: BLE001
        import traceback
        last_sync_error = str(exc)
        print(f"--- MEMORY SYNC FAILED: {exc} ---")
        traceback.print_exc()
    finally:
        last_sync_finished_at = datetime.now(timezone.utc).isoformat()
        sync_in_progress = False


class FootpathRefreshBody(BaseModel):
    system_node_ids: List[str] = []
    new_stop_ids: List[str] = []
    removed_stop_ids: List[str] = []
    removed_system_node_ids: List[str] = []


class ReloadBody(BaseModel):
    """Optional body for POST /api/reload.

    mode=full (default): reload entire schedule from PostgreSQL.
    mode=footpaths: incremental footpath patch only (system-node changes).
    """
    mode: str = "full"
    system_node_ids: List[str] = []
    new_stop_ids: List[str] = []
    removed_stop_ids: List[str] = []
    removed_system_node_ids: List[str] = []


@app.post("/api/reload")
async def reload_data(body: ReloadBody | None = None):
    """Trigger reload. Default: full in-process memory sync from PostgreSQL.

    Pass ``{"mode": "footpaths", "system_node_ids": [...]}`` for incremental
    footpath-only updates after AZ3 system-node merge/detach/create.
    """
    payload = body or ReloadBody()
    if payload.mode == "footpaths":
        if not payload.system_node_ids and not payload.new_stop_ids and not payload.removed_stop_ids:
            return JSONResponse(
                {"error": "footpaths mode requires system_node_ids, new_stop_ids, or removed_stop_ids"},
                status_code=400,
            )
        fp_body = FootpathRefreshBody(
            system_node_ids=payload.system_node_ids,
            new_stop_ids=payload.new_stop_ids,
            removed_stop_ids=payload.removed_stop_ids,
            removed_system_node_ids=payload.removed_system_node_ids,
        )
        try:
            result = await asyncio.to_thread(_do_footpath_refresh, fp_body)
        except Exception as exc:  # noqa: BLE001
            import traceback
            traceback.print_exc()
            return JSONResponse({"error": str(exc)}, status_code=500)
        if result.get("status") == "not_loaded":
            return JSONResponse(result, status_code=503)
        return result

    global sync_in_progress, last_sync_error
    if sync_in_progress:
        return {"status": "already_running", "sync_in_progress": True}
    sync_in_progress = True
    last_sync_error = None
    asyncio.create_task(_run_memory_sync())
    return {
        "status": "started",
        "sync_in_progress": True,
        "service_date": CONFIG.today_california().isoformat(),
    }


def _do_footpath_refresh(body: FootpathRefreshBody) -> dict:
    """Run incremental footpath patch on the live router (thread-safe)."""
    global system_nodes_cache, system_links_cache
    if router_instance is None or not data_loaded:
        return {"status": "not_loaded", "message": "RAPTOR data not loaded yet"}
    with router_lock:
        stats, sn_out, sl_out = refresh_footpaths_incremental(
            router_instance,
            system_node_ids=body.system_node_ids,
            new_stop_ids=body.new_stop_ids,
            removed_stop_ids=body.removed_stop_ids,
            removed_system_node_ids=body.removed_system_node_ids,
        )
        system_nodes_cache = sn_out
        system_links_cache = sl_out
        return {"status": "ok", **stats}


@app.post("/api/footpaths/refresh")
async def refresh_footpaths(body: FootpathRefreshBody):
    """Incremental in-memory footpath update after AZ3 system-node changes.

    Re-reads membership for the listed system nodes from PostgreSQL, clears
    stale footpaths among affected agency stops, and rebuilds pairwise
    footpaths within each system node — without a full schedule reload.
    """
    if not body.system_node_ids and not body.new_stop_ids and not body.removed_stop_ids:
        return JSONResponse(
            {"error": "At least one of system_node_ids, new_stop_ids, or removed_stop_ids is required"},
            status_code=400,
        )
    try:
        result = await asyncio.to_thread(_do_footpath_refresh, body)
    except Exception as exc:  # noqa: BLE001
        import traceback
        traceback.print_exc()
        return JSONResponse({"error": str(exc)}, status_code=500)
    if result.get("status") == "not_loaded":
        return JSONResponse(result, status_code=503)
    return result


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

    result = await postprocess_address_destination_journeys(
        result, src_ep, dst_ep, source_seeds, target_seeds, stops_cache
    )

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
    # Optional caller-supplied departure window (seconds). When provided (e.g. by
    # AZ3), RAPTOR uses [earliest_dep - window_before_sec, earliest_dep +
    # window_after_sec] instead of its own env-configured window, so external
    # callers can force an identical search window for fair comparisons.
    window_before_sec: Optional[int] = None
    window_after_sec: Optional[int] = None
    # Search policy from AZ3's Database Control page (globalConfig.json). These
    # used to live in RAPTOR's own .env as a second copy that drifted out of
    # step with AZ3 — RAPTOR was searching 7.5 miles for a hub while AZ3
    # believed it was searching 15. Sending them per request means there is one
    # source of truth and a threshold change needs no RAPTOR restart. Anything
    # omitted falls back to RAPTOR's defaults.
    settings: Optional[dict] = None


async def _run_query_raw(
    src: "EndPoint",
    dst: "EndPoint",
    *,
    earliest_dep: Optional[str],
    settings: Optional[RuntimeSettings] = None,
    window_before_sec: Optional[int] = None,
    window_after_sec: Optional[int] = None,
) -> dict:
    """
    Run the same RAPTOR query as ``POST /api/route-by-coords`` but return raw
    journeys (for AZ3 to map into its own trip format).
    """
    settings = settings or DEFAULT_SETTINGS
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
        source_seeds = build_seeds(src, router_instance, settings)
        target_seeds = build_seeds(dst, router_instance, settings)
    except ValueError as exc:
        print(f"[query-raw] seed-building failed: {exc}")
        return {"journeys": [], "diagnostics": {**diagnostics, "reason": "seed_error", "error": str(exc)}}

    if not source_seeds or not target_seeds:
        # An address with NO stop inside the normal walk radius is precisely the
        # transit-desert case the long-access fallback exists for, so don't bail
        # here — let _search_with_node_fallback widen the radius and price the
        # access leg as a rideshare. Only give up when that is switched off.
        # Not fatal: the escalating search widens the radius and prices a
        # long access leg as a rideshare, which is the transit-desert case.
        print(f"[query-raw] empty seeds src={len(source_seeds)} tgt={len(target_seeds)}")

    dep_seconds = None
    if earliest_dep:
        try:
            dep_seconds = _parse_hms(earliest_dep)
        except (ValueError, IndexError):
            return JSONResponse(
                {"error": "Invalid earliest_dep. Use HH:MM or HH:MM:SS."},
                status_code=400,
            )

    # --- Departure window selection ---------------------------------------
    # PREVIOUS behaviour (kept for reference): the window came entirely from the
    # RAPTOR server env (RAPTOR_WINDOW_* / RAPTOR_FIXED_DEPARTURE_WINDOW_SEC),
    # i.e. query_by_coords was called with no window override:
    #
    #     result = await asyncio.to_thread(
    #         router_instance.query_by_coords,
    #         source_seeds,
    #         target_seeds,
    #         dep_seconds,
    #     )
    #
    # NEW behaviour: when the caller (AZ3) supplies a window, use it so both the
    # AZ3 graph search and RAPTOR search the exact same time range. If the caller
    # omits it, window_before/after stay None and query_by_coords falls back to
    # the server env window (original behaviour preserved for other callers).
    #
    # The seed dicts built above are reused as-is (passed straight through) so
    # _search_with_node_fallback doesn't redo the same K-NN + route-coverage
    # expansion a second time; on zero acceptable journeys it still expands to
    # nearby stops internally. diagnostics.source/target still report the
    # originally-selected node/pin (built from src/dst directly, above),
    # independent of any fallback.
    (
        result, source_seeds, target_seeds, fallback_used,
        source_ride_stop_ids, target_ride_stop_ids,
    ) = await _search_with_node_fallback(
        src, dst, settings=settings,
        dep_seconds=dep_seconds,
        window_before_sec=window_before_sec, window_after_sec=window_after_sec,
        source_seeds=source_seeds, target_seeds=target_seeds,
    )

    result = await postprocess_address_destination_journeys(
        result, src, dst, source_seeds, target_seeds, router_instance.stops,
        source_ride_stop_ids, target_ride_stop_ids, settings,
    )

    journey_count = len(result.get("journeys", [])) if isinstance(result, dict) else 0
    print(
        f"[query-raw] source={diagnostics['source']} target={diagnostics['target']} "
        f"earliest_dep={earliest_dep} -> {journey_count} journeys "
        f"node_fallback_used={fallback_used}"
    )
    result["diagnostics"] = {
        **diagnostics,
        "journey_count": journey_count,
        "settings": settings.as_dict(),
        "node_fallback_used": fallback_used,
        "long_access_used": bool(fallback_used.get("long_access")),
        "ride_access_stops": {
            "source": sorted(source_ride_stop_ids),
            "target": sorted(target_ride_stop_ids),
        },
    }
    return result


# --------------------------------------------------------------------------- #
# Process restart
# --------------------------------------------------------------------------- #
# Set by the endpoint below and read after uvicorn's event loop returns, in the
# __main__ block. A restart cannot happen inside the request that asks for it:
# the port has to be released first, or the replacement process would fail to
# bind it.
_restart_requested = False
# The uvicorn Server instance, so a request handler can ask it to shut down.
# Only set when the server was started from this file's __main__ block.
_uvicorn_server = None


async def _shutdown_for_restart() -> None:
    """
    Let the HTTP response flush, then ask uvicorn to stop.

    `should_exit` is a graceful stop: uvicorn finishes the requests already in
    flight before returning from `Server.run()`, so a search running at the
    moment the button is pressed still gets its answer.
    """
    await asyncio.sleep(0.5)
    if _uvicorn_server is not None:
        _uvicorn_server.should_exit = True


@app.post("/api/restart")
async def restart_server():
    """
    Restart this process from scratch: new Python interpreter, code re-imported,
    schedule reloaded from Postgres.

    Distinct from /api/reload, which refreshes the in-memory timetable inside
    the running process. Use this one after a code change; use /api/reload for
    a new service date.

    Under RAPTOR_RELOAD=true uvicorn owns the process through its own reloader,
    so there is nothing here to hand a restart to — the reloader already
    restarts on file changes.
    """
    global _restart_requested

    if _uvicorn_server is None:
        return JSONResponse(
            {
                "error": "Restart unavailable: server was not started by server.py "
                         "(auto-reload mode or an external process manager owns it).",
            },
            status_code=503,
        )

    _restart_requested = True
    asyncio.create_task(_shutdown_for_restart())
    return {
        "restarting": True,
        "message": "RAPTOR server restarting. It will be unavailable until the "
                   "schedule finishes loading.",
    }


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
        settings=RuntimeSettings.from_request(body.settings),
        window_before_sec=body.window_before_sec,
        window_after_sec=body.window_after_sec,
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


async def _search_with_node_fallback(
    src: EndPoint, dst: EndPoint, *,
    settings: RuntimeSettings,
    dep_seconds: Optional[int],
    window_before_sec: Optional[int] = None,
    window_after_sec: Optional[int] = None,
    source_seeds: Optional[dict] = None,
    target_seeds: Optional[dict] = None,
):
    """
    Search, widening the rider's access reach only as far as it takes to find
    something.

    One escalating loop replaces what used to be three bolted-together
    fallbacks — normal seeds, a node-mode retry, then a long-access retry —
    each with its own radius, K and seed cap. They differed only in how far
    they looked, so they are now the same call at successive radii from
    `access_radius_ladder()`.

    Attempt 1 is deliberately narrow: a picked node is seeded alone at zero
    cost, so a rider standing at a stop is never told to walk somewhere else
    when their own stop works. Each later attempt widens both sides, and past
    the rider's ride threshold a seed is priced as a drive and flagged for AZ3
    to offer as a rideshare — which is why the reach is not capped at walking
    distance. Whatever is found first wins, so a wide search only happens when
    a narrow one came back empty.

    The last attempt runs exhaustively (no k+1 early stop): its widened target
    seeds can put a far stop within reach on round 1 behind a very long egress
    leg, and stopping there would hide the transfer that actually drops the
    rider at the door.

    Returns (result, source_seeds, target_seeds, attempts_used,
             source_ride_stop_ids, target_ride_stop_ids).
    """
    ladder = access_radius_ladder(settings)
    fallback_used = {"source": False, "target": False, "long_access": False}
    source_ride_stop_ids: set = set()
    target_ride_stop_ids: set = set()

    # Attempt 1 — as picked. A node stays a node; a pin gets its local seeds.
    if source_seeds is None:
        source_seeds = build_seeds(src, router_instance, settings)
    if target_seeds is None:
        target_seeds = build_seeds(dst, router_instance, settings)

    result = {"journeys": []}
    acceptable: list = []

    if source_seeds and target_seeds:
        result = await asyncio.to_thread(
            router_instance.query_by_coords,
            source_seeds, target_seeds, dep_seconds,
            window_before_sec, window_after_sec,
            0, None, False, settings,
        )
        acceptable = [
            j for j in result.get("journeys", [])
            if _journey_is_acceptable(j["legs"], settings)
        ]

    if acceptable:
        return (result, source_seeds, target_seeds, fallback_used,
                source_ride_stop_ids, target_ride_stop_ids)

    # Attempts 2..n — widen both sides one rung at a time.
    for rung, radius_m in enumerate(ladder, start=1):
        is_last = rung == len(ladder)
        try:
            wide_source, src_ride = build_access_seeds(src, router_instance, settings, radius_m)
            wide_target, tgt_ride = build_access_seeds(dst, router_instance, settings, radius_m)
        except ValueError as exc:
            print(f"[search] seed expansion failed at {int(radius_m)}m: {exc}")
            break

        # Never lose ground: the narrower attempt's seeds stay in at their own
        # (cheaper) cost, so a wider retry can only ever add journeys.
        for sid, cost in (source_seeds or {}).items():
            if sid not in wide_source or int(cost) < wide_source[sid]:
                wide_source[sid] = int(cost)
                src_ride.discard(sid)
        for sid, cost in (target_seeds or {}).items():
            if sid not in wide_target or int(cost) < wide_target[sid]:
                wide_target[sid] = int(cost)
                tgt_ride.discard(sid)

        if wide_source == source_seeds and wide_target == target_seeds and not is_last:
            continue  # this rung adds nothing; save the search

        wide_result = await asyncio.to_thread(
            router_instance.query_by_coords,
            wide_source, wide_target, dep_seconds,
            window_before_sec, window_after_sec,
            0, None, is_last, settings,
        )
        wide_acceptable = [
            j for j in wide_result.get("journeys", [])
            if _journey_is_acceptable(j["legs"], settings)
        ]
        if wide_acceptable:
            print(
                f"[search] radius {int(radius_m)}m produced {len(wide_acceptable)} "
                f"journeys (src={src.kind}:{src.stop_id or ''} "
                f"dst={dst.kind}:{dst.stop_id or ''})"
            )
            fallback_used = {
                "source": True,
                "target": True,
                "long_access": bool(src_ride or tgt_ride),
                "radius_m": int(radius_m),
            }
            return (wide_result, wide_source, wide_target, fallback_used,
                    src_ride, tgt_ride)

        # Carry the widened seeds forward so the next rung builds on them.
        result = wide_result
        source_seeds, target_seeds = wide_source, wide_target
        source_ride_stop_ids, target_ride_stop_ids = src_ride, tgt_ride

    return (result, source_seeds, target_seeds, fallback_used,
            source_ride_stop_ids, target_ride_stop_ids)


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

    settings = RuntimeSettings.from_request(body.settings)

    # First-attempt seeds. Empty ones are not fatal: the escalating search
    # widens the radius and prices a long access leg as a rideshare, which is
    # exactly the transit-desert case.
    try:
        source_seeds = build_seeds(src, router_instance, settings)
        target_seeds = build_seeds(dst, router_instance, settings)
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)

    dep_seconds = _parse_hms(body.earliest_dep) if body.earliest_dep else None

    (
        result, source_seeds, target_seeds, fallback_used,
        source_ride_stop_ids, target_ride_stop_ids,
    ) = await _search_with_node_fallback(
        src, dst, settings=settings,
        dep_seconds=dep_seconds,
        source_seeds=source_seeds, target_seeds=target_seeds,
    )

    result = await postprocess_address_destination_journeys(
        result, src, dst, source_seeds, target_seeds, stops_cache,
        source_ride_stop_ids, target_ride_stop_ids, settings,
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
        if not _journey_is_acceptable(legs, settings):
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

        # Prepend the walk from the source anchor (address pin, or the
        # originally picked node when fallback kicked in) to the first stop.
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
                src_leg_kind = "address" if src.is_coords else "node_fallback"
                steps.insert(0, _build_address_walk_step(
                    from_label=src_label, from_lat=src_lat, from_lon=src_lon,
                    to_label=entry_stop.name, to_lat=entry_stop.lat, to_lon=entry_stop.lon,
                    departure_time_seconds=walk_start_sec,
                    walk_info=walk_info_display,
                    from_address=src.is_coords, to_address=False,
                    from_stop_id=src.stop_id if src.kind == "stop" else None,
                    to_stop_id=entry_stop_id,
                    leg_kind=src_leg_kind,
                ))

        # Append the walk from the last stop to the destination anchor
        # (address pin, or the originally picked node when fallback kicked in).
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
                dst_leg_kind = "address" if dst.is_coords else "node_fallback"
                steps.append(_build_address_walk_step(
                    from_label=exit_stop.name, from_lat=exit_stop.lat, from_lon=exit_stop.lon,
                    to_label=dst_label, to_lat=dst_lat, to_lon=dst_lon,
                    departure_time_seconds=last_arr_sec,
                    walk_info=walk_info_display,
                    from_address=False, to_address=dst.is_coords,
                    from_stop_id=exit_stop_id,
                    to_stop_id=dst.stop_id if dst.kind == "stop" else None,
                    leg_kind=dst_leg_kind,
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
        "node_fallback_used": fallback_used,
        "journeys": _finalize_journeys(formatted, settings),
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


class CarpoolExternalUpsertBody(BaseModel):
    """
    Payload for an AZ3-computed flex route/trip: AZ3 already built the stop
    sequence and timetable (no OSRM call needed here). `external_id` should be
    AZ3's own route/trip id so re-sends (e.g. after a Raptor memory sync) are
    idempotent upserts rather than duplicate rides.
    """
    external_id: str
    route_name: str
    stop_ids: List[str]
    departure_times: List[int]
    arrival_times: List[int]
    seats: int | None = None
    shape_coords: List[Tuple[float, float]] | None = None
    # The ride's own service date (YYYY-MM-DD). Times count from its midnight
    # (past 86400 after midnight) and are placed on the loaded day.
    service_date: str | None = None


@app.post("/api/carpool/external")
async def upsert_external_carpool(body: CarpoolExternalUpsertBody):
    """AZ3 calls this right after creating (or re-syncing) a flex route."""
    if not carpool_service or not router_instance:
        return JSONResponse({"error": "Carpool service not ready"}, status_code=503)
    try:
        ride = await carpool_service.register_external_ride(
            external_id=body.external_id,
            route_name=body.route_name,
            stop_ids=body.stop_ids,
            departure_times=body.departure_times,
            arrival_times=body.arrival_times,
            seats=body.seats,
            shape_coords=body.shape_coords,
            service_date=body.service_date,
        )
    except RideNotOnServiceDay as exc:
        # Valid, just not for the loaded day: 'later' goes live on its own day
        # (memory sync / AZ3's resync), 'ended' is over.
        return {"status": exc.reason, "external_id": body.external_id,
                "service_date": body.service_date,
                "loaded_service_date": carpool_service.service_date.isoformat()}
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)
    public = ride.to_public(stops_cache)
    await sio.emit("carpool_ride_added", {"ride_id": ride.ride_id})
    return public


@app.delete("/api/carpool/external/{external_id}")
async def cancel_external_carpool(external_id: str):
    """AZ3 calls this when a flex route expires or is cancelled."""
    if not carpool_service:
        return JSONResponse({"error": "Carpool service not ready"}, status_code=503)
    ok = await carpool_service.cancel_external_ride(external_id)
    if not ok:
        return JSONResponse({"error": "Ride not found"}, status_code=404)
    await sio.emit("carpool_ride_removed", {"external_id": external_id})
    return {"status": "cancelled", "external_id": external_id}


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
    reload = os.environ.get("RAPTOR_RELOAD", "false").strip().lower() in ("1", "true", "yes")

    if reload:
        # uvicorn's reloader supervises the process itself, so it needs the
        # import string rather than the app object. /api/restart is disabled in
        # this mode because the reloader, not this block, owns the lifecycle.
        uvicorn.run(
            "server:socket_app",
            host=CONFIG.HOST,
            port=CONFIG.PORT,
            reload=True,
        )
    else:
        # Passing the app object (not "server:socket_app") keeps everything in
        # one module instance, so the globals the /api/restart handler sets are
        # the same ones read here.
        _uvicorn_server = uvicorn.Server(
            uvicorn.Config(socket_app, host=CONFIG.HOST, port=CONFIG.PORT)
        )
        _uvicorn_server.run()

        # Only reached once uvicorn has shut down and released the port, which
        # is why the replacement can bind it. execv replaces this process in
        # place: same console, same working directory, no orphan.
        if _restart_requested:
            print("[restart] relaunching RAPTOR server…", flush=True)
            os.execv(sys.executable, [sys.executable, *sys.argv])
