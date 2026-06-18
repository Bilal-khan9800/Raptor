"""
Download GTFS data from Vercel Blob when local backend/gtfs_data is missing.

Production env:
  GTFS_BLOB_URL=https://<store>.private.blob.vercel-storage.com/gtfs_data.zip
  BLOB_READ_WRITE_TOKEN=vercel_blob_rw_...
"""

from __future__ import annotations

import io
import os
import zipfile
from pathlib import Path

import httpx

from config import GTFS_DATA_DIR


def _has_gtfs_data(data_dir: Path) -> bool:
    if not data_dir.is_dir():
        return False
    return any(p.is_dir() for p in data_dir.iterdir())


def ensure_gtfs_data() -> None:
    """Populate backend/gtfs_data from Vercel Blob when not present locally."""
    data_dir = Path(GTFS_DATA_DIR)
    if _has_gtfs_data(data_dir):
        print(f"[gtfs-blob] using existing data at {data_dir}")
        return

    blob_url = os.environ.get("GTFS_BLOB_URL", "").strip()
    blob_token = os.environ.get("BLOB_READ_WRITE_TOKEN", "").strip()
    if not blob_url:
        print("[gtfs-blob] GTFS_BLOB_URL not set and no local gtfs_data; cannot fetch feeds")
        return
    if not blob_token:
        print("[gtfs-blob] BLOB_READ_WRITE_TOKEN not set; cannot download private blob")
        return

    print(f"[gtfs-blob] downloading GTFS archive from blob...")
    data_dir.mkdir(parents=True, exist_ok=True)

    headers = {"Authorization": f"Bearer {blob_token}"}
    with httpx.Client(timeout=600.0, follow_redirects=True) as client:
        response = client.get(blob_url, headers=headers)
        response.raise_for_status()
        payload = response.content

    print(f"[gtfs-blob] downloaded {len(payload) / (1024 * 1024):.1f} MB, extracting...")
    with zipfile.ZipFile(io.BytesIO(payload)) as archive:
        archive.extractall(data_dir)

    operators = [p.name for p in data_dir.iterdir() if p.is_dir()]
    print(f"[gtfs-blob] extracted {len(operators)} operator folder(s) to {data_dir}")
