"""
Central configuration layer for the RAPTOR transit router.

Every tunable value that used to be hardcoded across the engine / server now lives
here and can be overridden via environment variables (or a backend/.env file).

Design goals:
  * One source of truth for all magic numbers (penalties, buffers, windows, radii).
  * Safe, typed parsing with sensible production defaults.
  * Zero external dependencies (a tiny .env loader is included).
"""

import os
from datetime import datetime
from pathlib import Path
from pytz import timezone

CALIF_TZ = timezone("America/Los_Angeles")
BACKEND_DIR = Path(__file__).resolve().parent


def _resolve_gtfs_data_dir() -> Path:
    """GTFS directory next to server.py (override with RAPTOR_DATA_DIR)."""
    raw = os.environ.get("RAPTOR_DATA_DIR", "").strip()
    if raw:
        candidate = Path(raw)
        return candidate if candidate.is_absolute() else BACKEND_DIR / candidate
    return BACKEND_DIR / "gtfs_data"


def _resolve_carpool_persist_path() -> Path:
    raw = os.environ.get("CARPOOL_PERSIST_PATH", "").strip()
    if raw:
        p = Path(raw)
        return p if p.is_absolute() else BACKEND_DIR / p
    return BACKEND_DIR / "carpool_rides.json"


# --------------------------------------------------------------------------- #
# Minimal .env loader (no python-dotenv dependency required)
# --------------------------------------------------------------------------- #
def _load_dotenv() -> None:
    """
    Read backend/.env into os.environ.

    Behaviour:
      * In DEV (default) the .env file OVERRIDES any value already present in
        the shell environment. This makes "edit .env -> restart" the obvious,
        always-works dev loop (otherwise a stale shell variable from a
        previous run silently shadows the new .env value, which is exactly
        the trap we hit before).
      * To restore strict-production "env-vars win" semantics, set
        RAPTOR_ENV_FILE_OVERRIDES=false in the real environment BEFORE
        importing config.
    """
    env_path = os.path.join(os.path.dirname(__file__), ".env")
    if not os.path.exists(env_path):
        return

    override = os.environ.get("RAPTOR_ENV_FILE_OVERRIDES", "true").strip().lower() \
        in ("1", "true", "yes", "on")

    try:
        with open(env_path, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, _, value = line.partition("=")
                key, value = key.strip(), value.strip().strip('"').strip("'")
                if override or key not in os.environ:
                    os.environ[key] = value
    except Exception as exc:  # pragma: no cover - defensive
        print(f"[config] Failed to read .env: {exc}")


_load_dotenv()

GTFS_DATA_DIR = _resolve_gtfs_data_dir()
CARPOOL_PERSIST_PATH = _resolve_carpool_persist_path()


# --------------------------------------------------------------------------- #
# Typed getters
# --------------------------------------------------------------------------- #
def _get_str(key: str, default: str) -> str:
    return os.environ.get(key, default)


def _get_int(key: str, default: int) -> int:
    try:
        return int(os.environ.get(key, default))
    except (TypeError, ValueError):
        return default


def _get_float(key: str, default: float) -> float:
    try:
        return float(os.environ.get(key, default))
    except (TypeError, ValueError):
        return default


def _get_bool(key: str, default: bool) -> bool:
    raw = os.environ.get(key)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _default_pg_sslmode() -> str:
    """
    DigitalOcean managed PostgreSQL rejects non-SSL connections.
    Local dev keeps libpq 'prefer' (SSL if available, else plain).
    """
    explicit = os.environ.get("PG_SSLMODE", "").strip()
    if explicit:
        return explicit
    host = os.environ.get("PG_HOST", "localhost").strip().lower()
    if host in ("localhost", "127.0.0.1", "::1"):
        return "prefer"
    return "require"


class Config:
    """Immutable-ish container for all runtime configuration."""

    # ----- Paths / server ------------------------------------------------- #
    DATA_DIR: str = str(GTFS_DATA_DIR)
    HOST: str = _get_str("RAPTOR_HOST", "127.0.0.1")
    PORT: int = _get_int("RAPTOR_PORT", 5003)
    CORS_ORIGINS: str = _get_str("RAPTOR_CORS_ORIGINS", "*")

    # ----- OSRM endpoints ----------------------------------------------- #
    OSRM_DRIVING_URL: str = _get_str("OSRM_DRIVING_URL", "http://127.0.0.1:5000")
    OSRM_WALKING_URL: str = _get_str("OSRM_WALKING_URL", "http://127.0.0.1:5001")
    OSRM_TIMEOUT_SEC: float = _get_float("OSRM_TIMEOUT_SEC", 30.0)
    OSRM_CACHE_SIZE: int = _get_int("OSRM_CACHE_SIZE", 4096)

    # ----- Carpool -------------------------------------------------------- #
    CARPOOL_ENABLED: bool = _get_bool("CARPOOL_ENABLED", True)
    # Half-width of the corridor (perpendicular distance) used to pick up
    # GTFS stops along a driver route.  Sweet spot per benchmarks:
    #   250 m  -> high precision, fewer matches  (dense urban)
    #   500 m  -> balanced (DEFAULT)
    #   1000 m -> high coverage, can over-stop on highways
    CARPOOL_CORRIDOR_BUFFER_M: float = _get_float("CARPOOL_CORRIDOR_BUFFER_M", 500.0)
    # Max corridor stops (origin + dest always included). 0 = all GTFS stops on route.
    CARPOOL_MAX_CORRIDOR_STOPS: int = _get_int("CARPOOL_MAX_CORRIDOR_STOPS", 0)
    # Seconds the driver dwells at each pickup point.
    CARPOOL_STOP_DWELL_SEC: int = _get_int("CARPOOL_STOP_DWELL_SEC", 30)
    CARPOOL_DEFAULT_SEATS: int = _get_int("CARPOOL_DEFAULT_SEATS", 4)
    # Driver flexibility: if a passenger reaches the pickup AFTER the carpool's
    # scheduled departure, the driver waits up to this many seconds. The whole
    # downstream schedule then shifts by that wait (shown as a delay).
    CARPOOL_MAX_WAIT_SEC: int = _get_int("CARPOOL_MAX_WAIT_SEC", 600)
    # On-disk persistence (JSON). Cleared on each server start by default.
    CARPOOL_PERSIST_PATH: str = str(CARPOOL_PERSIST_PATH)
    CARPOOL_CLEAR_ON_STARTUP: bool = _get_bool("CARPOOL_CLEAR_ON_STARTUP", True)
    # Speed fallback if OSRM is unreachable (km/h).
    CARPOOL_FALLBACK_KMH: float = _get_float("CARPOOL_FALLBACK_KMH", 32.0)

    # ----- Departure / "leave now" --------------------------------------- #
    # When True the search departs at the current California wall-clock time.
    LEAVE_NOW: bool = _get_bool("RAPTOR_LEAVE_NOW", True)
    # Fallback / override departure ("HH:MM:SS") used when LEAVE_NOW is False.
    DEFAULT_DEPARTURE: str = _get_str("RAPTOR_DEFAULT_DEPARTURE", "21:00:00")

    # ----- Dynamic time window (search-space reduction) ------------------- #
    # Leave-now mode: Range RAPTOR enumerates journeys whose FIRST transit
    # departure falls in [anchor - BEFORE, anchor + AFTER] where anchor is
    # current California time floored to the hour when ROUND_DOWN_TO_HOUR=true.
    #
    # Fixed / user-entered departure: window is exactly [departure, departure + 1h].
    # Example: departure 08:15 -> search window 08:15 - 09:15.
    TIME_WINDOW_BEFORE_SEC: int = _get_int("RAPTOR_WINDOW_BEFORE_SEC", 3600)   # 1 hour
    TIME_WINDOW_AFTER_SEC: int = _get_int("RAPTOR_WINDOW_AFTER_SEC", 7200)     # 2 hours
    FIXED_DEPARTURE_WINDOW_SEC: int = _get_int("RAPTOR_FIXED_DEPARTURE_WINDOW_SEC", 3600)

    # Anchor the window on California time floored to the hour, then apply
    # BEFORE/AFTER around that anchor (not around raw now).
    ROUND_DOWN_TO_HOUR: bool = _get_bool("RAPTOR_ROUND_DOWN_TO_HOUR", True)

    # Cap on distinct source departures evaluated per query (Range RAPTOR is
    # incremental, so each extra departure is cheap, but this bounds worst case).
    MAX_DEPARTURES: int = _get_int("RAPTOR_MAX_DEPARTURES", 60)

    # ----- TESTING ONLY: fixed search window -------------------------------- #
    # When enabled, ignores LEAVE_NOW / ROUND_DOWN_TO_HOUR and uses a fixed
    # [START, END] window for every query. Set RAPTOR_TEST_FIXED_WINDOW=false
    # (or delete this block from .env) to restore dynamic current-time windows.
    TEST_FIXED_WINDOW_ENABLED: bool = _get_bool("RAPTOR_TEST_FIXED_WINDOW", False)
    TEST_WINDOW_START: str = _get_str("RAPTOR_TEST_WINDOW_START", "17:00:00")
    TEST_WINDOW_END: str = _get_str("RAPTOR_TEST_WINDOW_END", "20:00:00")

    # ----- RAPTOR core ---------------------------------------------------- #
    # Hard cap on vehicle changes (train <-> carpool <-> train). Walks do not
    # count as transfers. 2 transfers => at most 3 transit legs per journey.
    # We keep the cap high (any reachable journey beats no journey at all)
    # and rely on EARLY_STOP_FIRST_JOURNEY to terminate as soon as the
    # destination is reached so longer multi-transfer scans are skipped.
    MAX_TRANSFERS: int = _get_int("RAPTOR_MAX_TRANSFERS", 20)
    MAX_ROUNDS: int = _get_int("RAPTOR_MAX_ROUNDS", 22)          # upper bound on RAPTOR rounds
    TRANSFER_BUFFER_SEC: int = _get_int("RAPTOR_TRANSFER_BUFFER_SEC", 120)

    # ----- Rider transit time (per-stop access/egress buffer) ------------- #
    # Minutes a rider needs to get from the platform/entrance to actually
    # board a vehicle at a stop, or from alighting to fully exit it. Sourced
    # per-stop from AZ3's `node_templates.rider_transit_time` (joined via
    # `agency_nodes.node_template_id`). This is the SQL fallback used only
    # when a stop has no matching node_template row — mirrors node_templates'
    # own "Default Node Template" (5 minutes), so behaviour stays identical
    # to AZ3's Neo4j graph search even for nodes missing a template.
    DEFAULT_RIDER_TRANSIT_TIME_MIN: int = _get_int("RAPTOR_DEFAULT_RIDER_TRANSIT_TIME_MIN", 5)

    # Per-departure round termination: as soon as ANY journey to ANY target
    # seed is found at round k, skip rounds k+1..MAX_ROUNDS for that departure.
    # The user explicitly prefers fewer-transfer journeys even if a deeper
    # search might find a faster one (and the rounds we skip are the slow part
    # of RAPTOR). Disable to get the strict Pareto-optimal multi-round sweep.
    EARLY_STOP_FIRST_JOURNEY: bool = _get_bool("RAPTOR_EARLY_STOP_FIRST_JOURNEY", True)
    # Optional safety buffer: keep scanning this many extra rounds after the
    # first journey is found (catches the occasional faster-but-deeper option
    # without blowing up the search). 0 = strict early stop.
    EARLY_STOP_EXTRA_ROUNDS: int = _get_int("RAPTOR_EARLY_STOP_EXTRA_ROUNDS", 0)

    # How many distinct carpool+transit combination journeys to return.
    MAX_CARPOOL_JOURNEY_OPTIONS: int = _get_int("RAPTOR_MAX_CARPOOL_OPTIONS", 3)

    @classmethod
    def effective_max_rounds(cls) -> int:
        """RAPTOR rounds = max transfers + 1 (one transit leg per round)."""
        return min(cls.MAX_ROUNDS, cls.MAX_TRANSFERS + 1)

    # A* style geometric pruning of the marked-stop frontier.
    ENABLE_ASTAR_PRUNING: bool = _get_bool("RAPTOR_ENABLE_ASTAR", True)
    ASTAR_MAX_SPEED_MPS: float = _get_float("RAPTOR_ASTAR_MAX_SPEED_MPS", 36.0)

    # ----- Footpaths / walking ------------------------------------------- #
    WALK_SPEED_MPS: float = _get_float("RAPTOR_WALK_SPEED_MPS", 1.1)        # ~4 km/h
    MAX_WALK_DISTANCE_M: float = _get_float("RAPTOR_MAX_WALK_DISTANCE_M", 800.0)
    # Reject journeys containing a single walking leg longer than this.
    MAX_WALK_LEG_SEC: int = _get_int("RAPTOR_MAX_WALK_LEG_SEC", 900)

    # ----- On-demand ride recommendation ---------------------------------- #
    # Mirrors AZ3's graph-search behaviour: when an access/egress walk leg
    # (address-pin walk OR node-fallback walk, see NODE_FALLBACK_* below)
    # exceeds this duration, the leg is flagged so the caller (AZ3 / the
    # frontend) can offer an on-demand ride instead of / alongside walking.
    # Purely additive metadata - no journey is dropped, no ride is fabricated.
    ONDEMAND_RIDE_ENABLED: bool = _get_bool("RAPTOR_ONDEMAND_RIDE_ENABLED", True)
    ONDEMAND_WALK_THRESHOLD_SEC: int = _get_int("RAPTOR_ONDEMAND_WALK_THRESHOLD_SEC", 900)

    # ----- Address / coordinate-based queries ---------------------------- #
    # When the user pins an address, RAPTOR seeds at the K nearest stops
    # within NEAREST_STOPS_MAX_RADIUS_M and (later) walks the road network
    # to the chosen entry stop via OSRM.
    #
    # We INTENTIONALLY allow very long pin->stop walks (up to ~25 mi / 40 km)
    # so that an address with no nearby transit can still seed the search.
    # The Pareto filter prefers short-walk journeys when they exist; the long
    # walks only "win" when no closer option leads anywhere — exactly the
    # graph-DB behaviour the user is matching.
    NEAREST_STOPS_K: int = _get_int("RAPTOR_NEAREST_STOPS_K", 12)
    NEAREST_STOPS_MAX_RADIUS_M: float = _get_float("RAPTOR_NEAREST_STOPS_MAX_RADIUS_M", 40000.0)
    # Progressive radius tiers (metres). build_seeds() tries each tier in turn
    # and stops at the first tier that returns >= K stops — keeps dense-urban
    # queries fast while still letting sparse rural pins reach far stations.
    # Comma-separated string of integers (metres), ascending.
    NEAREST_STOPS_TIERS_M: str = _get_str(
        "RAPTOR_NEAREST_STOPS_TIERS_M",
        "1200,2500,5000,10000,20000,40000",
    )
    # ----- Address-mode access walk cap (origin + destination) --------- #
    # Hard cap on the pin<->stop walk when the endpoint is an address (NOT
    # an agency node). Also drives the "route coverage" seed strategy:
    # for every unique route that has a stop within this radius, seed the
    # CLOSEST stop of that route. That way a direct-route option 4 miles
    # away is never missed just because 12 closer stops exhausted the
    # nearest-K search.
    #
    # NODE mode ignores this entirely: seeds are the picked node + its
    # same-system-node siblings (via footpaths). No long access walk.
    # 5 miles = 8046.72 m.
    ADDRESS_ACCESS_WALK_MAX_M: float = _get_float("RAPTOR_ADDRESS_ACCESS_WALK_MAX_M", 8046.72)
    # Hard cap on total address-mode seeds per side (safety valve for
    # very dense areas where 5 mi contains hundreds of routes).
    ADDRESS_ACCESS_MAX_SEEDS: int = _get_int("RAPTOR_ADDRESS_ACCESS_MAX_SEEDS", 60)
    # After search, prefer fewer-transfer journeys when a simpler walk-to-
    # destination option arrives within this many seconds of a multi-transfer
    # alternative (Google Maps-style "just walk from the last stop").
    TRANSFER_PREFERENCE_BUFFER_SEC: int = _get_int("RAPTOR_TRANSFER_PREFERENCE_BUFFER_SEC", 900)
    # Use OSRM walking profile (if available) to compute the actual walking
    # polyline / duration between the pin and entry/exit stops. Falls back to
    # straight-line + WALK_SPEED_MPS otherwise.
    ADDRESS_OSRM_WALK_ENABLED: bool = _get_bool("RAPTOR_ADDRESS_OSRM_WALK_ENABLED", True)

    # ----- Node-mode fallback (nearby-node search) ------------------------ #
    # NODE mode normally seeds only the picked stop (see build_seeds()). If
    # that yields zero usable journeys, fall back to the same K-nearest +
    # route-coverage technique address mode uses, anchored at the picked
    # stop's own coordinates instead of a pin. Kept deliberately tighter than
    # ADDRESS_ACCESS_WALK_MAX_M - the user picked this exact node, so a
    # fallback should stay genuinely "nearby", not jump miles away.
    NODE_FALLBACK_ENABLED: bool = _get_bool("RAPTOR_NODE_FALLBACK_ENABLED", True)
    NODE_FALLBACK_K: int = _get_int("RAPTOR_NODE_FALLBACK_K", 8)
    NODE_FALLBACK_WALK_MAX_M: float = _get_float("RAPTOR_NODE_FALLBACK_WALK_MAX_M", 3218.7)  # ~2 mi
    NODE_FALLBACK_MAX_SEEDS: int = _get_int("RAPTOR_NODE_FALLBACK_MAX_SEEDS", 20)

    # ----- Long-access fallback (address pin in a transit desert) --------- #
    # AZ3's Neo4j graph search never limits a rider's access leg to walking
    # distance. It resolves a Primary / Station / Hub node per side (the Hub
    # radius is AZ3's global `hubNodeDistance`, 7.5 mi at the time of writing)
    # and, when that pin->node leg is longer than the global
    # `rideOnDemandTriggerDistanceThreshold` (5 mi), it re-measures the leg with
    # the DRIVING profile and offers it as a rideshare instead of a walk.
    #
    # RAPTOR's address seeds stop at ADDRESS_ACCESS_WALK_MAX_M, so a pin with no
    # transit inside that radius returns zero journeys while the graph search
    # returns "rideshare 7.9 mi to West Dublin/Pleasanton BART, then BART".
    # This fallback closes that gap: it re-seeds the pin side(s) out to
    # LONG_ACCESS_MAX_M and prices every seed beyond LONG_ACCESS_RIDE_THRESHOLD_M
    # as a DRIVE (that leg is a rideshare, not a walk), so the departure
    # enumeration boards the rider ~13 minutes after they leave home rather than
    # ~3 hours later.
    #
    # It runs ONLY after the normal search produced zero acceptable journeys, so
    # the happy path costs exactly nothing. The expanded seed set is a superset
    # of the normal one, so the retry can only ever find more journeys.
    LONG_ACCESS_ENABLED: bool = _get_bool("RAPTOR_LONG_ACCESS_ENABLED", True)
    # Keep in step with AZ3's `hubNodeDistance` (miles -> metres).
    LONG_ACCESS_MAX_M: float = _get_float("RAPTOR_LONG_ACCESS_MAX_M", 12070.08)  # 7.5 mi
    LONG_ACCESS_K: int = _get_int("RAPTOR_LONG_ACCESS_K", 12)
    LONG_ACCESS_MAX_SEEDS: int = _get_int("RAPTOR_LONG_ACCESS_MAX_SEEDS", 40)
    # Keep in step with AZ3's `rideOnDemandTriggerDistanceThreshold` (miles -> metres).
    # Seeds farther than this are drive-priced and reported as ride-on-demand access.
    LONG_ACCESS_RIDE_THRESHOLD_M: float = _get_float("RAPTOR_LONG_ACCESS_RIDE_THRESHOLD_M", 8046.72)  # 5 mi
    # Seed-time drive speed estimate (~30 mph). Only used to rank/enumerate
    # departures; the leg actually shown to the rider is re-measured with OSRM
    # driving in compute_accurate_endpoint_walks (and again by AZ3).
    LONG_ACCESS_DRIVE_SPEED_MPS: float = _get_float("RAPTOR_LONG_ACCESS_DRIVE_SPEED_MPS", 13.4)

    @classmethod
    def nearest_stops_tiers(cls) -> list:
        """Parsed ascending tier list, capped by NEAREST_STOPS_MAX_RADIUS_M."""
        try:
            raw = [float(x.strip()) for x in cls.NEAREST_STOPS_TIERS_M.split(",") if x.strip()]
        except ValueError:
            raw = [1200.0, 2500.0, 5000.0, 10000.0, 20000.0, 40000.0]
        cap = cls.NEAREST_STOPS_MAX_RADIUS_M
        tiers = sorted({min(r, cap) for r in raw if r > 0})
        if not tiers:
            return [cap]
        if tiers[-1] < cap:
            tiers.append(cap)
        return tiers

    # ----- Google Places (address autocomplete proxy) -------------------- #
    GOOGLE_MAPS_API_KEY: str = _get_str("GOOGLE_MAPS_API_KEY", "")
    # Bias autocomplete to the GTFS feed region. SF Bay Area defaults.
    PLACES_BIAS_LAT: float = _get_float("RAPTOR_PLACES_BIAS_LAT", 37.7749)
    PLACES_BIAS_LON: float = _get_float("RAPTOR_PLACES_BIAS_LON", -122.4194)
    PLACES_BIAS_RADIUS_M: float = _get_float("RAPTOR_PLACES_BIAS_RADIUS_M", 100000.0)
    PLACES_REGION_CODE: str = _get_str("RAPTOR_PLACES_REGION_CODE", "us")
    PLACES_LANGUAGE_CODE: str = _get_str("RAPTOR_PLACES_LANGUAGE_CODE", "en")

    # ----- Service-day filtering ----------------------------------------- #
    SERVICE_DAY_FILTER: bool = _get_bool("RAPTOR_SERVICE_DAY_FILTER", True)
    # Explicit YYYYMMDD override; empty => use today's CA date.
    SERVICE_DATE: str = _get_str("RAPTOR_SERVICE_DATE", "")
    # If the requested date is outside the feed's validity, snap to the nearest
    # in-range date with the same weekday (handles stale GTFS feeds gracefully).
    AUTO_SNAP_SERVICE_DATE: bool = _get_bool("RAPTOR_AUTO_SNAP_SERVICE_DATE", True)

    # ----- Query result cache -------------------------------------------- #
    QUERY_CACHE_ENABLED: bool = _get_bool("RAPTOR_QUERY_CACHE_ENABLED", True)
    QUERY_CACHE_TTL_SEC: int = _get_int("RAPTOR_QUERY_CACHE_TTL_SEC", 60)
    QUERY_CACHE_SIZE: int = _get_int("RAPTOR_QUERY_CACHE_SIZE", 512)

    # ----- PostgreSQL (GTFS persistence) ---------------------------------- #
    PG_HOST: str = _get_str("PG_HOST", "localhost")
    PG_PORT: int = _get_int("PG_PORT", 5432)
    PG_USER: str = _get_str("PG_USER", "postgres")
    PG_PASSWORD: str = _get_str("PG_PASSWORD", "")
    PG_DATABASE: str = _get_str("PG_DATABASE", "az3")
    PG_SSLMODE: str = _default_pg_sslmode()
    PG_ECHO: bool = _get_bool("PG_ECHO", False)

    # ----- 511.org GTFS API --------------------------------------------- #
    TRANSIT_API_KEY: str = _get_str("TRANSIT_API_KEY", "")

    # ----- Output formatting --------------------------------------------- #
    SECONDS_PER_DAY: int = 86400

    @classmethod
    def use_postgresql(cls) -> bool:
        """Transit schedule is always loaded from AZ3 PostgreSQL at startup."""
        return True

    @staticmethod
    def now_california() -> datetime:
        """Current wall-clock time in America/Los_Angeles."""
        return datetime.now(CALIF_TZ)

    @classmethod
    def today_california(cls) -> "date":
        """Today's calendar date in California (used for GTFS service-day filtering)."""
        from datetime import date
        if cls.SERVICE_DATE:
            parsed = cls._parse_service_date(cls.SERVICE_DATE)
            if parsed is not None:
                return parsed
        return cls.now_california().date()

    @staticmethod
    def _parse_service_date(value: str):
        from datetime import date
        value = (value or "").strip()
        if len(value) != 8 or not value.isdigit():
            return None
        return date(int(value[:4]), int(value[4:6]), int(value[6:8]))

    @staticmethod
    def now_seconds() -> int:
        """Current California time expressed as seconds since midnight."""
        now = Config.now_california()
        return now.hour * 3600 + now.minute * 60 + now.second

    @classmethod
    def departure_seconds(cls) -> int:
        """Resolve the departure time (seconds since midnight) for a new query."""
        if cls.LEAVE_NOW:
            return cls.now_seconds()
        parts = cls.DEFAULT_DEPARTURE.split(":")
        h = int(parts[0]) if len(parts) > 0 else 0
        m = int(parts[1]) if len(parts) > 1 else 0
        s = int(parts[2]) if len(parts) > 2 else 0
        return h * 3600 + m * 60 + s

    @classmethod
    def anchor_seconds(cls, departure_seconds: int | None = None) -> int:
        """
        Window anchor: the current time (or fixed departure) optionally floored
        to the start of the hour. Pass departure_seconds to anchor on an
        explicit user-chosen departure instead of the server default.
        """
        if departure_seconds is not None:
            base = int(departure_seconds)
        else:
            base = cls.now_seconds() if cls.LEAVE_NOW else cls.departure_seconds()
        if cls.ROUND_DOWN_TO_HOUR:
            base = (base // 3600) * 3600
        return base

    @staticmethod
    def _hms_to_seconds(value: str) -> int:
        parts = (value or "00:00:00").split(":")
        h = int(parts[0]) if len(parts) > 0 else 0
        m = int(parts[1]) if len(parts) > 1 else 0
        s = int(parts[2]) if len(parts) > 2 else 0
        return h * 3600 + m * 60 + s

    @staticmethod
    def _seconds_to_hm(sec: int) -> str:
        sec %= Config.SECONDS_PER_DAY
        return f"{sec // 3600:02d}:{(sec % 3600) // 60:02d}"

    @classmethod
    def _fixed_departure_seconds(cls, departure_seconds: int | None = None) -> int:
        """Exact departure instant for fixed / user-entered searches."""
        if departure_seconds is not None:
            return int(departure_seconds)
        return cls.departure_seconds()

    @classmethod
    def window_bounds(cls, departure_seconds: int | None = None) -> tuple:
        """
        Return (win_start, win_end) in seconds since midnight.

        Journeys are kept only when their first-leg departure time falls in
        this inclusive range. End/arrival time is not used for filtering.
        """
        if cls.TEST_FIXED_WINDOW_ENABLED:
            return (
                cls._hms_to_seconds(cls.TEST_WINDOW_START),
                cls._hms_to_seconds(cls.TEST_WINDOW_END),
            )
        if cls.LEAVE_NOW and departure_seconds is None:
            anchor = cls.anchor_seconds()
            return anchor - cls.TIME_WINDOW_BEFORE_SEC, anchor + cls.TIME_WINDOW_AFTER_SEC
        dep = cls._fixed_departure_seconds(departure_seconds)
        return dep, dep + cls.FIXED_DEPARTURE_WINDOW_SEC

    @classmethod
    def anchor_time_label(cls, departure_seconds: int | None = None) -> str:
        """Human-readable window start / departure anchor."""
        if cls.LEAVE_NOW and departure_seconds is None:
            return cls._seconds_to_hm(cls.anchor_seconds())
        return cls._seconds_to_hm(cls._fixed_departure_seconds(departure_seconds))

    @classmethod
    def window_label(cls, departure_seconds: int | None = None) -> str:
        """Human-readable departure search window, e.g. '11:00 - 14:00'."""
        start, end = cls.window_bounds(departure_seconds)
        return f"{cls._seconds_to_hm(start)} - {cls._seconds_to_hm(end)}"


CONFIG = Config()
