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
from pytz import timezone

CALIF_TZ = timezone("America/Los_Angeles")


# --------------------------------------------------------------------------- #
# Minimal .env loader (no python-dotenv dependency required)
# --------------------------------------------------------------------------- #
def _load_dotenv() -> None:
    env_path = os.path.join(os.path.dirname(__file__), ".env")
    if not os.path.exists(env_path):
        return
    try:
        with open(env_path, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, _, value = line.partition("=")
                key, value = key.strip(), value.strip().strip('"').strip("'")
                # Do not clobber values already present in the real environment.
                os.environ.setdefault(key, value)
    except Exception as exc:  # pragma: no cover - defensive
        print(f"[config] Failed to read .env: {exc}")


_load_dotenv()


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


class Config:
    """Immutable-ish container for all runtime configuration."""

    # ----- Paths / server ------------------------------------------------- #
    DATA_DIR: str = _get_str(
        "RAPTOR_DATA_DIR",
        os.path.normpath(
            os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "..", "gtfs_data")
        ),
    )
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
    # On-disk persistence (JSON). Cleared via DELETE /api/carpool/rides.
    CARPOOL_PERSIST_PATH: str = _get_str(
        "CARPOOL_PERSIST_PATH",
        os.path.join(os.path.dirname(__file__), "carpool_rides.json"),
    )
    # Speed fallback if OSRM is unreachable (km/h).
    CARPOOL_FALLBACK_KMH: float = _get_float("CARPOOL_FALLBACK_KMH", 32.0)

    # ----- Departure / "leave now" --------------------------------------- #
    # When True the search departs at the current California wall-clock time.
    LEAVE_NOW: bool = _get_bool("RAPTOR_LEAVE_NOW", True)
    # Fallback / override departure ("HH:MM:SS") used when LEAVE_NOW is False.
    DEFAULT_DEPARTURE: str = _get_str("RAPTOR_DEFAULT_DEPARTURE", "21:00:00")

    # ----- Dynamic time window (search-space reduction) ------------------- #
    # Range RAPTOR only enumerates source departures inside
    #   [now - BEFORE, now + AFTER].
    # Benchmark summary (see README/report):
    #   90m / 3h  -> best balance of speed vs route quality  (DEFAULT)
    #   2h  / 4h  -> slightly better coverage, ~30% slower
    #   3h  / 6h  -> diminishing returns, ~2x slower
    TIME_WINDOW_BEFORE_SEC: int = _get_int("RAPTOR_WINDOW_BEFORE_SEC", 90 * 60)
    TIME_WINDOW_AFTER_SEC: int = _get_int("RAPTOR_WINDOW_AFTER_SEC", 180 * 60)

    # Anchor the window on the current time floored to the hour, then apply
    # BEFORE/AFTER around that rounded hour. Example (BEFORE=1h, AFTER=4h):
    #   now 12:20 -> anchor 12:00 -> window 11:00 - 16:00.
    ROUND_DOWN_TO_HOUR: bool = _get_bool("RAPTOR_ROUND_DOWN_TO_HOUR", True)

    # Cap on distinct source departures evaluated per query (Range RAPTOR is
    # incremental, so each extra departure is cheap, but this bounds worst case).
    MAX_DEPARTURES: int = _get_int("RAPTOR_MAX_DEPARTURES", 200)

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
    MAX_TRANSFERS: int = _get_int("RAPTOR_MAX_TRANSFERS", 10)
    MAX_ROUNDS: int = _get_int("RAPTOR_MAX_ROUNDS", 12)          # upper bound on RAPTOR rounds
    TRANSFER_BUFFER_SEC: int = _get_int("RAPTOR_TRANSFER_BUFFER_SEC", 600)

    # How many distinct carpool+transit combination journeys to return.
    MAX_CARPOOL_JOURNEY_OPTIONS: int = _get_int("RAPTOR_MAX_CARPOOL_OPTIONS", 8)

    @classmethod
    def effective_max_rounds(cls) -> int:
        """RAPTOR rounds = max transfers + 1 (one transit leg per round)."""
        return min(cls.MAX_ROUNDS, cls.MAX_TRANSFERS + 1)

    # A* style geometric pruning of the marked-stop frontier.
    ENABLE_ASTAR_PRUNING: bool = _get_bool("RAPTOR_ENABLE_ASTAR", True)
    # Higher speed => looser prune => more transfer options survive (still fast).
    ASTAR_MAX_SPEED_MPS: float = _get_float("RAPTOR_ASTAR_MAX_SPEED_MPS", 55.0)

    # ----- Footpaths / walking ------------------------------------------- #
    WALK_SPEED_MPS: float = _get_float("RAPTOR_WALK_SPEED_MPS", 1.1)        # ~4 km/h
    MAX_WALK_DISTANCE_M: float = _get_float("RAPTOR_MAX_WALK_DISTANCE_M", 1200.0)
    # Cap footpath fan-out per stop (keeps multi-transfer search fast at hubs).
    MAX_FOOTPATHS_PER_STOP: int = _get_int("RAPTOR_MAX_FOOTPATHS_PER_STOP", 32)
    # Reject journeys containing a single walking leg longer than this.
    MAX_WALK_LEG_SEC: int = _get_int("RAPTOR_MAX_WALK_LEG_SEC", 1080)

    # ----- AZ3 integration defaults ------------------------------------ #
    AZ3_DEFAULT_WINDOW_BEFORE_SEC: int = _get_int("RAPTOR_AZ3_WINDOW_BEFORE_SEC", 7200)
    AZ3_DEFAULT_WINDOW_AFTER_SEC: int = _get_int("RAPTOR_AZ3_WINDOW_AFTER_SEC", 7200)
    # Agency-node stop pick (~2 mi).
    AZ3_NEAREST_STOP_SEARCH_M: float = _get_float("RAPTOR_AZ3_NEAREST_STOP_SEARCH_M", 3200.0)
    # Address search: wide radius (~5 mi); access leg can be rideshare.
    AZ3_ADDRESS_STOP_SEARCH_M: float = _get_float("RAPTOR_AZ3_ADDRESS_STOP_SEARCH_M", 8047.0)
    AZ3_ADDRESS_EXPANDED_SEARCH_M: float = _get_float("RAPTOR_AZ3_ADDRESS_EXPANDED_SEARCH_M", 16093.0)

    # ----- Service-day filtering ----------------------------------------- #
    SERVICE_DAY_FILTER: bool = _get_bool("RAPTOR_SERVICE_DAY_FILTER", True)
    # Explicit YYYYMMDD override; empty => use today's CA date.
    SERVICE_DATE: str = _get_str("RAPTOR_SERVICE_DATE", "")
    # If the requested date is outside the feed's validity, snap to the nearest
    # in-range date with the same weekday (handles stale GTFS feeds gracefully).
    AUTO_SNAP_SERVICE_DATE: bool = _get_bool("RAPTOR_AUTO_SNAP_SERVICE_DATE", True)

    # ----- Query result cache -------------------------------------------- #
    QUERY_CACHE_ENABLED: bool = _get_bool("RAPTOR_QUERY_CACHE_ENABLED", True)
    QUERY_CACHE_TTL_SEC: int = _get_int("RAPTOR_QUERY_CACHE_TTL_SEC", 120)
    QUERY_CACHE_SIZE: int = _get_int("RAPTOR_QUERY_CACHE_SIZE", 2048)

    # ----- Output formatting / shapes ------------------------------------ #
    SECONDS_PER_DAY: int = 86400

    @staticmethod
    def now_seconds() -> int:
        """Current California time expressed as seconds since midnight."""
        now = datetime.now(CALIF_TZ)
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
    def anchor_seconds(cls) -> int:
        """
        Window anchor: the current time (or fixed departure) optionally floored
        to the start of the hour.
        """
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

    @classmethod
    def window_bounds(cls) -> tuple:
        """Return (win_start, win_end) in seconds since midnight (may wrap)."""
        if cls.TEST_FIXED_WINDOW_ENABLED:
            return (
                cls._hms_to_seconds(cls.TEST_WINDOW_START),
                cls._hms_to_seconds(cls.TEST_WINDOW_END),
            )
        anchor = cls.anchor_seconds()
        return anchor - cls.TIME_WINDOW_BEFORE_SEC, anchor + cls.TIME_WINDOW_AFTER_SEC

    @classmethod
    def window_label(cls) -> str:
        """Human-readable current search window, e.g. '11:00 - 16:00'."""
        start, end = cls.window_bounds()

        def fmt(sec: int) -> str:
            sec %= cls.SECONDS_PER_DAY
            return f"{sec // 3600:02d}:{(sec % 3600) // 60:02d}"

        return f"{fmt(start)} - {fmt(end)}"


CONFIG = Config()
