"""
Download GTFS zip archives from 511.org and parse them into memory.
"""

from __future__ import annotations

import csv
import io
import os
import zipfile
from datetime import datetime, timezone
from typing import Iterable

import requests

from config import CONFIG
from gtfs_sync.domain import GtfsFeed

BASE_URL = "https://api.511.org/transit/datafeeds"

ALLOWED_GTFS_FILES = frozenset(
    {
        "agency",
        "calendar",
        "calendar_attributes",
        "calendar_dates",
        "directions",
        "routes",
        "route_attributes",
        "shapes",
        "stops",
        "stop_times",
        "trips",
    }
)

DEFAULT_OPERATORS: tuple[str, ...] = (
    "CE", "SS", "PE", "SR", "SA", "CT", "MA", "CM", "BA", "CC", "SC", "SM", "AC", "EE", "GP", "SF"
)


def _parse_csv_text(text: str) -> list[dict[str, str]]:
    text = text.lstrip("\ufeff")
    reader = csv.DictReader(io.StringIO(text))
    return [{k: (v or "").strip() for k, v in row.items() if k} for row in reader]


def _zip_last_modified(zip_file: zipfile.ZipFile) -> datetime:
    latest = 0.0
    for info in zip_file.infolist():
        if info.date_time:
            ts = datetime(*info.date_time, tzinfo=timezone.utc).timestamp()
            latest = max(latest, ts)
    if latest:
        return datetime.fromtimestamp(latest, tz=timezone.utc)
    return datetime.now(timezone.utc)


def download_gtfs_zip(operator_id: str, api_key: str | None = None) -> bytes:
    key = api_key or CONFIG.TRANSIT_API_KEY
    if not key:
        raise RuntimeError("TRANSIT_API_KEY is not configured")

    params = {"api_key": key, "operator_id": operator_id, "status": "active"}
    last_error: Exception | None = None
    for attempt in range(3):
        try:
            response = requests.get(BASE_URL, params=params, timeout=120)
            response.raise_for_status()
            if not response.content:
                raise RuntimeError("empty response body")
            return response.content
        except Exception as exc:
            last_error = exc
    raise RuntimeError(f"failed to download GTFS for {operator_id}: {last_error}") from last_error


def parse_gtfs_zip(operator_id: str, zip_bytes: bytes) -> GtfsFeed:
    files: dict[str, list[dict[str, str]]] = {}
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        last_updated = _zip_last_modified(zf)
        for entry in zf.infolist():
            if not entry.filename.endswith(".txt"):
                continue
            stem = os.path.basename(entry.filename)[:-4]
            if stem not in ALLOWED_GTFS_FILES:
                continue
            raw = zf.read(entry).decode("utf-8-sig", errors="replace")
            files[stem] = _parse_csv_text(raw)
    return GtfsFeed(operator_id=operator_id, last_updated_date=last_updated, files=files)


def download_and_parse(operator_id: str) -> GtfsFeed:
    return parse_gtfs_zip(operator_id, download_gtfs_zip(operator_id))


def download_operators(operator_ids: Iterable[str] | None = None) -> list[GtfsFeed]:
    ids = list(operator_ids or DEFAULT_OPERATORS)
    feeds: list[GtfsFeed] = []
    for op in ids:
        print(f"[gtfs] downloading {op}...")
        feeds.append(download_and_parse(op))
        print(f"[gtfs] {op}: {len(feeds[-1].files)} file(s), updated {feeds[-1].last_updated_date.isoformat()}")
    return feeds
