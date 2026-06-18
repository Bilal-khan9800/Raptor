"""
Download GTFS feeds from Vercel Blob when local data is missing.

Preferred layout (upload with scripts/upload_gtfs_to_blob.ps1):
  gtfs/{operator}/stops.txt
  gtfs/{operator}/routes.txt
  ...

Env:
  GTFS_BLOB_BASE_URL=https://<store>.private.blob.vercel-storage.com
  GTFS_BLOB_PREFIX=gtfs
  BLOB_READ_WRITE_TOKEN=vercel_blob_rw_...

Legacy fallback: GTFS_BLOB_URL pointing at gtfs_data.zip
"""

from __future__ import annotations

import io
import os
import zipfile
from pathlib import Path

import httpx

from config import CONFIG, GTFS_DATA_DIR

# Same operator set as data_downloader.py
OPERATORS = [
    "CE", "SS", "PE", "SR", "SA", "CT", "MA", "CM", "BA", "CC", "SC", "SM", "AC", "EE", "GP", "SF",
]

GTFS_FILES = (
    "agency.txt",
    "stops.txt",
    "routes.txt",
    "trips.txt",
    "stop_times.txt",
    "shapes.txt",
    "calendar.txt",
    "calendar_dates.txt",
    "feed_info.txt",
)


def _has_gtfs_data(data_dir: Path) -> bool:
    if not data_dir.is_dir():
        return False
    present = {p.name for p in data_dir.iterdir() if p.is_dir()}
    if not present:
        return False
    for operator in OPERATORS:
        if operator not in present:
            return False
        if not (data_dir / operator / "stops.txt").is_file():
            return False
        if not (data_dir / operator / "stop_times.txt").is_file():
            return False
    return True


def _blob_auth_headers() -> dict[str, str]:
    token = os.environ.get("BLOB_READ_WRITE_TOKEN", "").strip()
    if not token:
        return {}
    return {"Authorization": f"Bearer {token}"}


def _blob_base_url() -> str:
    base = (CONFIG.GTFS_BLOB_BASE_URL or os.environ.get("GTFS_BLOB_BASE_URL", "")).strip().rstrip("/")
    if base:
        return base
    zip_url = (CONFIG.GTFS_BLOB_URL or os.environ.get("GTFS_BLOB_URL", "")).strip()
    if zip_url.endswith("gtfs_data.zip"):
        return zip_url[: -len("gtfs_data.zip")].rstrip("/")
    return ""


def _download_blob_file(client: httpx.Client, url: str, dest: Path, headers: dict[str, str]) -> bool:
    if dest.is_file():
        return True
    dest.parent.mkdir(parents=True, exist_ok=True)
    response = client.get(url, headers=headers)
    if response.status_code == 404:
        return False
    response.raise_for_status()
    dest.write_bytes(response.content)
    return True


def _download_individual_files(data_dir: Path, base_url: str, prefix: str, headers: dict[str, str]) -> None:
    downloaded = 0
    skipped = 0
    missing = 0
    with httpx.Client(timeout=120.0, follow_redirects=True) as client:
        for operator in OPERATORS:
            for filename in GTFS_FILES:
                dest = data_dir / operator / filename
                if dest.is_file():
                    skipped += 1
                    continue
                url = f"{base_url}/{prefix}/{operator}/{filename}"
                if _download_blob_file(client, url, dest, headers):
                    downloaded += 1
                else:
                    missing += 1
    print(
        f"[gtfs-blob] files downloaded={downloaded} skipped={skipped} "
        f"not_in_blob={missing} -> {data_dir}"
    )


def _download_zip_archive(data_dir: Path, zip_url: str, headers: dict[str, str]) -> None:
    print(f"[gtfs-blob] downloading GTFS zip archive...")
    data_dir.mkdir(parents=True, exist_ok=True)
    with httpx.Client(timeout=600.0, follow_redirects=True) as client:
        response = client.get(zip_url, headers=headers)
        response.raise_for_status()
        payload = response.content
    print(f"[gtfs-blob] downloaded {len(payload) / (1024 * 1024):.1f} MB, extracting...")
    with zipfile.ZipFile(io.BytesIO(payload)) as archive:
        archive.extractall(data_dir)
    operators = [p.name for p in data_dir.iterdir() if p.is_dir()]
    print(f"[gtfs-blob] extracted {len(operators)} operator folder(s) to {data_dir}")


def ensure_gtfs_data() -> None:
    """Populate GTFS dir from Vercel Blob when not present locally."""
    data_dir = Path(GTFS_DATA_DIR)
    if _has_gtfs_data(data_dir):
        print(f"[gtfs-blob] using existing data at {data_dir}")
        return

    headers = _blob_auth_headers()
    if not headers:
        print("[gtfs-blob] BLOB_READ_WRITE_TOKEN not set; cannot download from blob")
        return

    base_url = _blob_base_url()
    prefix = (CONFIG.GTFS_BLOB_PREFIX or "gtfs").strip().strip("/")
    if base_url:
        _download_individual_files(data_dir, base_url, prefix, headers)
        if _has_gtfs_data(data_dir):
            return
        print("[gtfs-blob] individual file download incomplete; trying zip fallback if configured")

    zip_url = (CONFIG.GTFS_BLOB_URL or os.environ.get("GTFS_BLOB_URL", "")).strip()
    if zip_url:
        _download_zip_archive(data_dir, zip_url, headers)
        return

    print("[gtfs-blob] GTFS_BLOB_BASE_URL / GTFS_BLOB_URL not configured; cannot fetch feeds")
