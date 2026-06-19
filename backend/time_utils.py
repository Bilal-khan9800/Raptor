"""Time parsing and formatting helpers for API responses."""

from __future__ import annotations

from config import CONFIG


def format_time(seconds: int) -> str:
    """Format seconds since midnight, wrapping correctly across day boundaries."""
    s = int(seconds) % CONFIG.SECONDS_PER_DAY
    return f"{s // 3600:02d}:{(s % 3600) // 60:02d}:{s % 60:02d}"


def parse_hms(value: str) -> int:
    """Parse ``HH:MM`` or ``HH:MM:SS`` into seconds since midnight."""
    parts = (value or "").split(":")
    h = int(parts[0]) if len(parts) > 0 else 0
    m = int(parts[1]) if len(parts) > 1 else 0
    s = int(parts[2]) if len(parts) > 2 else 0
    return h * 3600 + m * 60 + s
