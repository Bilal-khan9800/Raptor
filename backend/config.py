"""
Central configuration layer for the RAPTOR transit router.

Two tiers, deliberately separated:

  * ``Config`` — deployment facts and engine physics. Ports, URLs, credentials,
    walking speed, the A* speed bound. These are properties of the machine or
    of the world, not policy, and nobody tunes them per search.

  * ``RuntimeSettings`` — search policy: how far a rider will travel to reach
    transit, how long a walk may be before it becomes a rideshare, how many
    transfers are acceptable. AZ3 owns these (Database Control page, stored in
    globalConfig.json) and sends them with each query. The values here are
    only the fallback for when a caller says nothing.

The split exists because the same numbers used to live in two places — AZ3's
globalConfig.json and this file's .env — and drifted. RAPTOR was searching
7.5 miles for a hub while AZ3 believed it was searching 15. Anything a
product person might want to change now travels with the request instead of
being duplicated here.

Zero external dependencies (a tiny .env loader is included).
"""

import os
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Mapping, Optional

from pytz import timezone

CALIF_TZ = timezone("America/Los_Angeles")
BACKEND_DIR = Path(__file__).resolve().parent

MILES_TO_M = 1609.344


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

    In DEV (default) the .env file OVERRIDES any value already present in the
    shell environment, so "edit .env -> restart" always works and a stale shell
    variable cannot silently shadow the new value. Set
    RAPTOR_ENV_FILE_OVERRIDES=false for strict production "env-vars win"
    semantics (see .env.production).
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
    """Deployment facts and engine physics. Not search policy — see RuntimeSettings."""

    # ----- Server --------------------------------------------------------- #
    HOST: str = _get_str("RAPTOR_HOST", "127.0.0.1")
    PORT: int = _get_int("RAPTOR_PORT", 5003)
    CORS_ORIGINS: str = _get_str("RAPTOR_CORS_ORIGINS", "*")

    # ----- OSRM endpoints ------------------------------------------------- #
    OSRM_DRIVING_URL: str = _get_str("OSRM_DRIVING_URL", "http://127.0.0.1:5000")
    OSRM_WALKING_URL: str = _get_str("OSRM_WALKING_URL", "http://127.0.0.1:5001")
    OSRM_TIMEOUT_SEC: float = _get_float("OSRM_TIMEOUT_SEC", 30.0)
    OSRM_CACHE_SIZE: int = _get_int("OSRM_CACHE_SIZE", 4096)
    # Measure the pin<->stop legs on the real road network. Off falls back to
    # straight-line distance, which under-reports every walk.
    ADDRESS_OSRM_WALK_ENABLED: bool = _get_bool("RAPTOR_ADDRESS_OSRM_WALK_ENABLED", True)

    # ----- Physics -------------------------------------------------------- #
    # Walking pace, ~4.8 km/h. A property of people, not a preference — and it
    # has to be the SAME property on both sides of the wire: AZ3 estimates the
    # same crow-flies walks at 1.34 (`util/shared/travel.constants.ts`,
    # CROW_WALK_SPEED_MPS), so a different value here made the two engines
    # disagree about the same walk. Raptor sat at 1.1 until 2026-09-18.
    WALK_SPEED_MPS: float = _get_float("RAPTOR_WALK_SPEED_MPS", 1.34)
    # Upper bound on how fast ANY vehicle in the network moves, used by the A*
    # admissibility test. It must over-estimate to stay correct: if this were
    # ever slower than a real vehicle the heuristic would prune valid journeys.
    # 36 m/s = 130 km/h, comfortably above BART's top speed.
    ASTAR_MAX_SPEED_MPS: float = _get_float("RAPTOR_ASTAR_MAX_SPEED_MPS", 36.0)
    # Seed-time drive estimate (~30 mph) for ranking long-access candidates.
    # The leg actually shown to the rider is re-measured with OSRM driving.
    DRIVE_SPEED_MPS: float = _get_float("RAPTOR_DRIVE_SPEED_MPS", 13.4)
    # How far OSRM may move a requested point onto its network before the answer
    # stops being about the point we asked about. The foot network does not reach
    # every address — around Oakland airport it snapped a destination 1121 m away
    # and returned a confident 279 m "walk" between two places 1295 m apart.
    OSRM_MAX_SNAP_M: float = _get_float("RAPTOR_OSRM_MAX_SNAP_M", 150.0)

    # ----- Carpool infrastructure ----------------------------------------- #
    CARPOOL_ENABLED: bool = _get_bool("CARPOOL_ENABLED", True)
    CARPOOL_CORRIDOR_BUFFER_M: float = _get_float("CARPOOL_CORRIDOR_BUFFER_M", 500.0)
    # Max corridor stops (origin + dest always included). 0 = all GTFS stops on route.
    CARPOOL_MAX_CORRIDOR_STOPS: int = _get_int("CARPOOL_MAX_CORRIDOR_STOPS", 0)
    # Speed fallback if OSRM is unreachable (km/h).
    CARPOOL_FALLBACK_KMH: float = _get_float("CARPOOL_FALLBACK_KMH", 32.0)
    CARPOOL_PERSIST_PATH: str = str(CARPOOL_PERSIST_PATH)
    CARPOOL_CLEAR_ON_STARTUP: bool = _get_bool("CARPOOL_CLEAR_ON_STARTUP", True)

    # ----- Departure / "leave now" ---------------------------------------- #
    # Only used by the standalone Raptor frontend. AZ3 always sends an explicit
    # departure and window, which take precedence over everything here.
    LEAVE_NOW: bool = _get_bool("RAPTOR_LEAVE_NOW", True)
    DEFAULT_DEPARTURE: str = _get_str("RAPTOR_DEFAULT_DEPARTURE", "21:00:00")
    TIME_WINDOW_BEFORE_SEC: int = _get_int("RAPTOR_WINDOW_BEFORE_SEC", 3600)
    TIME_WINDOW_AFTER_SEC: int = _get_int("RAPTOR_WINDOW_AFTER_SEC", 7200)
    FIXED_DEPARTURE_WINDOW_SEC: int = _get_int("RAPTOR_FIXED_DEPARTURE_WINDOW_SEC", 3600)
    ROUND_DOWN_TO_HOUR: bool = _get_bool("RAPTOR_ROUND_DOWN_TO_HOUR", True)

    # ----- Safety valves (not tuning knobs) -------------------------------- #
    # The round loop terminates on its own: it stops when a round improves
    # nothing, and the k+1 rule stops it one level past the best journey found.
    # These caps exist so a pathological feed cannot spin forever. If you find
    # yourself lowering them to make searches faster, the fix is elsewhere.
    MAX_ROUNDS_CEILING: int = _get_int("RAPTOR_MAX_ROUNDS_CEILING", 12)
    MAX_DEPARTURES_CEILING: int = _get_int("RAPTOR_MAX_DEPARTURES_CEILING", 60)
    MAX_SEEDS_CEILING: int = _get_int("RAPTOR_MAX_SEEDS_CEILING", 120)

    # ----- Rider transit time --------------------------------------------- #
    # Fallback for stops with no node_template row. Mirrors AZ3's own
    # "Default Node Template" (5 minutes) so behaviour matches the graph search.
    DEFAULT_RIDER_TRANSIT_TIME_MIN: int = _get_int("RAPTOR_DEFAULT_RIDER_TRANSIT_TIME_MIN", 5)

    # ----- Service day ----------------------------------------------------- #
    # Explicit YYYYMMDD override for which day's schedule to load; empty => today.
    SERVICE_DATE: str = _get_str("RAPTOR_SERVICE_DATE", "")

    # ----- Query result cache ---------------------------------------------- #
    QUERY_CACHE_ENABLED: bool = _get_bool("RAPTOR_QUERY_CACHE_ENABLED", True)
    QUERY_CACHE_TTL_SEC: int = _get_int("RAPTOR_QUERY_CACHE_TTL_SEC", 60)
    QUERY_CACHE_SIZE: int = _get_int("RAPTOR_QUERY_CACHE_SIZE", 512)

    # ----- Google Places (address autocomplete proxy) ---------------------- #
    GOOGLE_MAPS_API_KEY: str = _get_str("GOOGLE_MAPS_API_KEY", "")
    PLACES_BIAS_LAT: float = _get_float("RAPTOR_PLACES_BIAS_LAT", 37.7749)
    PLACES_BIAS_LON: float = _get_float("RAPTOR_PLACES_BIAS_LON", -122.4194)
    PLACES_BIAS_RADIUS_M: float = _get_float("RAPTOR_PLACES_BIAS_RADIUS_M", 100000.0)
    PLACES_REGION_CODE: str = _get_str("RAPTOR_PLACES_REGION_CODE", "us")
    PLACES_LANGUAGE_CODE: str = _get_str("RAPTOR_PLACES_LANGUAGE_CODE", "en")

    # ----- PostgreSQL (the only schedule source) --------------------------- #
    PG_HOST: str = _get_str("PG_HOST", "localhost")
    PG_PORT: int = _get_int("PG_PORT", 5432)
    PG_USER: str = _get_str("PG_USER", "postgres")
    PG_PASSWORD: str = _get_str("PG_PASSWORD", "")
    PG_DATABASE: str = _get_str("PG_DATABASE", "az3")
    PG_SSLMODE: str = _default_pg_sslmode()
    PG_ECHO: bool = _get_bool("PG_ECHO", False)

    # ----- 511.org GTFS API (feed sync only) -------------------------------- #
    TRANSIT_API_KEY: str = _get_str("TRANSIT_API_KEY", "")

    SECONDS_PER_DAY: int = 86400

    # ----- Time helpers ----------------------------------------------------- #
    @staticmethod
    def now_california() -> datetime:
        return datetime.now(CALIF_TZ)

    @classmethod
    def today_california(cls):
        """Service date to load (California). RAPTOR_SERVICE_DATE overrides today."""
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
        now = Config.now_california()
        return now.hour * 3600 + now.minute * 60 + now.second

    @classmethod
    def departure_seconds(cls) -> int:
        if cls.LEAVE_NOW:
            return cls.now_seconds()
        return cls._hms_to_seconds(cls.DEFAULT_DEPARTURE)

    @classmethod
    def anchor_seconds(cls, departure_seconds: Optional[int] = None) -> int:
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
    def window_bounds(cls, departure_seconds: Optional[int] = None) -> tuple:
        """
        (win_start, win_end) in seconds since midnight. A journey is kept when
        its effective origin departure falls in this inclusive range.
        """
        if cls.LEAVE_NOW and departure_seconds is None:
            anchor = cls.anchor_seconds()
            return anchor - cls.TIME_WINDOW_BEFORE_SEC, anchor + cls.TIME_WINDOW_AFTER_SEC
        dep = int(departure_seconds) if departure_seconds is not None else cls.departure_seconds()
        return dep, dep + cls.FIXED_DEPARTURE_WINDOW_SEC

    @classmethod
    def anchor_time_label(cls, departure_seconds: Optional[int] = None) -> str:
        if cls.LEAVE_NOW and departure_seconds is None:
            return cls._seconds_to_hm(cls.anchor_seconds())
        dep = int(departure_seconds) if departure_seconds is not None else cls.departure_seconds()
        return cls._seconds_to_hm(dep)

    @classmethod
    def window_label(cls, departure_seconds: Optional[int] = None) -> str:
        start, end = cls.window_bounds(departure_seconds)
        return f"{cls._seconds_to_hm(start)} - {cls._seconds_to_hm(end)}"


CONFIG = Config()


# --------------------------------------------------------------------------- #
# Per-request search policy
# --------------------------------------------------------------------------- #
def _pick(payload: Mapping[str, Any], key: str, default, cast, minimum=None):
    """Read one override from a request payload, falling back to the default."""
    if not payload or key not in payload or payload[key] is None:
        return default
    try:
        value = cast(payload[key])
    except (TypeError, ValueError):
        return default
    if minimum is not None and value < minimum:
        return minimum
    return value


@dataclass(frozen=True)
class RuntimeSettings:
    """
    Search policy for one query.

    Every field here is something a product decision could reasonably change,
    and every one of them is owned by AZ3. The defaults exist so the standalone
    Raptor frontend and ad-hoc curl calls still work; AZ3 overrides them per
    request from globalConfig.json (Database Control page).
    """

    # --- transfers ---------------------------------------------------------- #
    # None = decide dynamically. The round loop stops when a round improves
    # nothing, and the k+1 rule below stops it one level past the shallowest
    # journey found. A number here is an explicit ceiling for that query.
    max_transfers: Optional[int] = None
    # How many rounds to keep scanning after the shallowest journey is found.
    # 1 implements "if I found a direct trip, still check one-transfer trips —
    # one of them may involve far less walking".
    extra_transfer_rounds: int = 1
    # Minimum gap between alighting and boarding the next vehicle, on top of
    # each stop's own rider transit time.
    transfer_buffer_sec: int = 120

    # --- access / egress ---------------------------------------------------- #
    # Where the adaptive seed expansion starts. It doubles from here until the
    # search finds journeys or reaches access_max_m.
    access_start_radius_m: float = 1200.0
    # Hard outer limit on how far a rider will be sent to reach transit.
    # AZ3: hubNodeDistance (miles).
    access_max_m: float = 15 * MILES_TO_M
    # Past this distance an access leg is priced as a DRIVE and flagged for
    # AZ3 to convert into a rideshare. AZ3: rideOnDemandTriggerDistanceThreshold.
    ride_threshold_m: float = 15 * MILES_TO_M
    # An access/egress walk this long is offered as an on-demand ride instead.
    # AZ3: rideShareConversionWalkMinutes (minutes).
    ondemand_walk_threshold_sec: int = 900

    # --- walking ------------------------------------------------------------ #
    # Reject a journey containing a single walking leg longer than this. This is
    # the *inter-leg* transfer walk, not the access/egress walk, which has no
    # cap because it can always become a rideshare.
    max_walk_leg_sec: int = 900

    # --- result shaping ------------------------------------------------------ #
    # How many departures to keep per distinct travel pattern. RAPTOR searches a
    # window, so the same route between the same two stops legitimately comes
    # back once per scheduled run — six results that are one bus line six times
    # over. A rider only acts on the next couple of departures; the rest are
    # timetable, not options. 0 disables the cap.
    max_departures_per_pattern: int = 2

    # --- carpool ------------------------------------------------------------ #
    # A carpool driver waits this long for a late passenger; the whole
    # downstream schedule then shifts by the wait.
    carpool_max_wait_sec: int = 600

    @classmethod
    def defaults(cls) -> "RuntimeSettings":
        """Env-configured defaults, used when a caller sends no settings."""
        return cls(
            max_transfers=(_get_int("RAPTOR_MAX_TRANSFERS", 0) or None),
            extra_transfer_rounds=_get_int("RAPTOR_EXTRA_TRANSFER_ROUNDS", 1),
            transfer_buffer_sec=_get_int("RAPTOR_TRANSFER_BUFFER_SEC", 120),
            access_start_radius_m=_get_float("RAPTOR_ACCESS_START_RADIUS_M", 1200.0),
            access_max_m=_get_float("RAPTOR_ACCESS_MAX_M", 15 * MILES_TO_M),
            ride_threshold_m=_get_float("RAPTOR_RIDE_THRESHOLD_M", 15 * MILES_TO_M),
            ondemand_walk_threshold_sec=_get_int("RAPTOR_ONDEMAND_WALK_THRESHOLD_SEC", 900),
            max_walk_leg_sec=_get_int("RAPTOR_MAX_WALK_LEG_SEC", 900),
            max_departures_per_pattern=_get_int("RAPTOR_MAX_DEPARTURES_PER_PATTERN", 2),
            carpool_max_wait_sec=_get_int("CARPOOL_MAX_WAIT_SEC", 600),
        )

    @classmethod
    def from_request(cls, payload: Optional[Mapping[str, Any]]) -> "RuntimeSettings":
        """
        Build settings for one query from an optional request ``settings`` object.

        Unknown keys are ignored, bad values fall back to the default rather
        than failing the search — a malformed setting should never cost a rider
        their trip plan.
        """
        base = cls.defaults()
        if not payload:
            return base

        max_transfers = base.max_transfers
        if "max_transfers" in payload and payload["max_transfers"] is not None:
            try:
                raw = int(payload["max_transfers"])
                max_transfers = raw if raw >= 0 else None
            except (TypeError, ValueError):
                pass

        return cls(
            max_transfers=max_transfers,
            extra_transfer_rounds=_pick(payload, "extra_transfer_rounds",
                                        base.extra_transfer_rounds, int, 0),
            transfer_buffer_sec=_pick(payload, "transfer_buffer_sec",
                                      base.transfer_buffer_sec, int, 0),
            access_start_radius_m=_pick(payload, "access_start_radius_m",
                                        base.access_start_radius_m, float, 1.0),
            access_max_m=_pick(payload, "access_max_m", base.access_max_m, float, 1.0),
            ride_threshold_m=_pick(payload, "ride_threshold_m",
                                   base.ride_threshold_m, float, 0.0),
            ondemand_walk_threshold_sec=_pick(payload, "ondemand_walk_threshold_sec",
                                              base.ondemand_walk_threshold_sec, int, 0),
            max_walk_leg_sec=_pick(payload, "max_walk_leg_sec",
                                   base.max_walk_leg_sec, int, 0),
            max_departures_per_pattern=_pick(payload, "max_departures_per_pattern",
                                             base.max_departures_per_pattern, int, 0),
            carpool_max_wait_sec=_pick(payload, "carpool_max_wait_sec",
                                       base.carpool_max_wait_sec, int, 0),
        )

    def round_ceiling(self) -> int:
        """Hard upper bound on RAPTOR rounds for this query (safety valve)."""
        if self.max_transfers is not None:
            return max(1, min(CONFIG.MAX_ROUNDS_CEILING, self.max_transfers + 1))
        return max(1, CONFIG.MAX_ROUNDS_CEILING)

    def as_dict(self) -> dict:
        return {
            "max_transfers": self.max_transfers,
            "extra_transfer_rounds": self.extra_transfer_rounds,
            "transfer_buffer_sec": self.transfer_buffer_sec,
            "access_start_radius_m": self.access_start_radius_m,
            "access_max_m": self.access_max_m,
            "ride_threshold_m": self.ride_threshold_m,
            "ondemand_walk_threshold_sec": self.ondemand_walk_threshold_sec,
            "max_walk_leg_sec": self.max_walk_leg_sec,
            "max_departures_per_pattern": self.max_departures_per_pattern,
            "carpool_max_wait_sec": self.carpool_max_wait_sec,
        }


DEFAULT_SETTINGS = RuntimeSettings.defaults()
