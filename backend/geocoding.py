"""
Google Places / Geocoding proxy.

Primary path: Places API (New) REST v1.
Fallback: classic Places Autocomplete + Place Details + Geocoding API — used
automatically when Places API (New) is not enabled on the Google Cloud project
(the most common setup issue).

The frontend never sees the API key.
"""

from __future__ import annotations

import asyncio
from typing import List, Optional

import httpx

from config import CONFIG

_AUTOCOMPLETE_NEW = "https://places.googleapis.com/v1/places:autocomplete"
_DETAILS_NEW_FMT = "https://places.googleapis.com/v1/places/{place_id}"
_AUTOCOMPLETE_LEGACY = "https://maps.googleapis.com/maps/api/place/autocomplete/json"
_DETAILS_LEGACY = "https://maps.googleapis.com/maps/api/place/details/json"
_GEOCODE_LEGACY = "https://maps.googleapis.com/maps/api/geocode/json"
_HTTP_TIMEOUT_S = 8.0


class GeocodingError(RuntimeError):
    """Raised when the upstream Places/Geocoding API fails or no key is configured."""


_client: Optional[httpx.AsyncClient] = None
_lock = asyncio.Lock()
_use_legacy_only: Optional[bool] = None  # None = unknown, True/False cached after first call


async def _http() -> httpx.AsyncClient:
    global _client
    if _client is None:
        async with _lock:
            if _client is None:
                _client = httpx.AsyncClient(
                    timeout=_HTTP_TIMEOUT_S,
                    limits=httpx.Limits(max_keepalive_connections=10, max_connections=20),
                )
    return _client


async def close() -> None:
    global _client, _use_legacy_only
    if _client is not None:
        await _client.aclose()
        _client = None
    _use_legacy_only = None


def _require_key() -> str:
    key = (CONFIG.GOOGLE_MAPS_API_KEY or "").strip()
    if not key:
        raise GeocodingError(
            "GOOGLE_MAPS_API_KEY is not configured. "
            "Set it in backend/.env and enable Geocoding API + Places API in Google Cloud."
        )
    return key


def geocoding_available() -> bool:
    return bool((CONFIG.GOOGLE_MAPS_API_KEY or "").strip())


# --------------------------------------------------------------------------- #
# Autocomplete
# --------------------------------------------------------------------------- #
async def autocomplete(input_text: str, *,
                       session_token: Optional[str] = None,
                       limit: int = 8) -> List[dict]:
    """
    Return [{place_id, primary, secondary, types, description}, ...].
    Tries Places API (New), falls back to classic Autocomplete on 403/disabled.
    """
    text = (input_text or "").strip()
    if not text:
        return []

    global _use_legacy_only
    if _use_legacy_only:
        return await _autocomplete_legacy(text, limit=limit)

    try:
        results = await _autocomplete_new(text, session_token=session_token, limit=limit)
        return results
    except GeocodingError as exc:
        if _should_use_legacy_fallback(exc):
            print(f"[geocoding] Places API (New) unavailable, using legacy Autocomplete")
            _use_legacy_only = True
            return await _autocomplete_legacy(text, limit=limit)
        raise


def _should_use_legacy_fallback(exc: GeocodingError) -> bool:
    msg = str(exc).lower()
    return any(x in msg for x in ("403", "not been used", "disabled", "permission denied"))


async def _autocomplete_new(input_text: str, *,
                            session_token: Optional[str] = None,
                            limit: int = 8) -> List[dict]:
    key = _require_key()
    body = {
        "input": input_text,
        "languageCode": CONFIG.PLACES_LANGUAGE_CODE,
        "regionCode": CONFIG.PLACES_REGION_CODE,
        "locationBias": {
            "circle": {
                "center": {
                    "latitude": CONFIG.PLACES_BIAS_LAT,
                    "longitude": CONFIG.PLACES_BIAS_LON,
                },
                "radius": float(CONFIG.PLACES_BIAS_RADIUS_M),
            }
        },
    }
    if session_token:
        body["sessionToken"] = session_token

    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": (
            "suggestions.placePrediction.placeId,"
            "suggestions.placePrediction.text,"
            "suggestions.placePrediction.structuredFormat,"
            "suggestions.placePrediction.types"
        ),
    }

    client = await _http()
    resp = await client.post(_AUTOCOMPLETE_NEW, json=body, headers=headers)
    if resp.status_code != 200:
        raise GeocodingError(
            f"Places autocomplete HTTP {resp.status_code}: {resp.text[:280]}"
        )

    data = resp.json() or {}
    out: List[dict] = []
    for s in (data.get("suggestions") or [])[:limit]:
        pred = s.get("placePrediction") or {}
        sf = pred.get("structuredFormat") or {}
        primary = (sf.get("mainText") or {}).get("text", "")
        secondary = (sf.get("secondaryText") or {}).get("text", "")
        description = (pred.get("text") or {}).get("text", "")
        pid = pred.get("placeId")
        if pid:
            out.append({
                "place_id": pid,
                "primary": primary,
                "secondary": secondary,
                "description": description,
                "types": pred.get("types") or [],
            })
    return out


async def _autocomplete_legacy(input_text: str, *, limit: int = 8) -> List[dict]:
    key = _require_key()
    params = {
        "input": input_text,
        "key": key,
        "language": CONFIG.PLACES_LANGUAGE_CODE,
        "components": f"country:{CONFIG.PLACES_REGION_CODE}",
        "location": f"{CONFIG.PLACES_BIAS_LAT},{CONFIG.PLACES_BIAS_LON}",
        "radius": int(CONFIG.PLACES_BIAS_RADIUS_M),
        "types": "address",
    }
    client = await _http()
    resp = await client.get(_AUTOCOMPLETE_LEGACY, params=params)
    if resp.status_code != 200:
        raise GeocodingError(f"Legacy autocomplete HTTP {resp.status_code}: {resp.text[:280]}")

    data = resp.json() or {}
    status = data.get("status")
    if status not in ("OK", "ZERO_RESULTS"):
        raise GeocodingError(f"Legacy autocomplete status {status}: {data.get('error_message', '')}")

    out: List[dict] = []
    for p in (data.get("predictions") or [])[:limit]:
        sf = p.get("structured_formatting") or {}
        out.append({
            "place_id": p.get("place_id"),
            "primary": sf.get("main_text") or p.get("description", ""),
            "secondary": sf.get("secondary_text") or "",
            "description": p.get("description") or "",
            "types": p.get("types") or [],
        })
    return [s for s in out if s.get("place_id")]


# --------------------------------------------------------------------------- #
# Place details
# --------------------------------------------------------------------------- #
async def place_details(place_id: str, *,
                        session_token: Optional[str] = None) -> dict:
    """Return {place_id, address, display_name, lat, lon}."""
    place_id = (place_id or "").strip()
    if not place_id:
        raise GeocodingError("place_id is required")

    global _use_legacy_only
    if _use_legacy_only is True:
        return await _place_details_legacy(place_id)

    if _use_legacy_only is False:
        return await _place_details_new(place_id, session_token=session_token)

    try:
        return await _place_details_new(place_id, session_token=session_token)
    except GeocodingError as exc:
        if _should_use_legacy_fallback(exc):
            _use_legacy_only = True
            return await _place_details_legacy(place_id)
        # New API may reject legacy place_ids — try legacy details anyway
        try:
            return await _place_details_legacy(place_id)
        except GeocodingError:
            raise exc


async def _place_details_new(place_id: str, *,
                             session_token: Optional[str] = None) -> dict:
    key = _require_key()
    url = _DETAILS_NEW_FMT.format(place_id=place_id)
    params = {}
    if session_token:
        params["sessionToken"] = session_token

    headers = {
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "id,location,formattedAddress,displayName,shortFormattedAddress",
    }
    client = await _http()
    resp = await client.get(url, headers=headers, params=params)
    if resp.status_code != 200:
        raise GeocodingError(f"Place details HTTP {resp.status_code}: {resp.text[:280]}")

    data = resp.json() or {}
    location = data.get("location") or {}
    lat = location.get("latitude")
    lon = location.get("longitude")
    if lat is None or lon is None:
        raise GeocodingError("Place details response missing location coordinates")

    display = (data.get("displayName") or {}).get("text") if isinstance(data.get("displayName"), dict) \
        else data.get("displayName")
    return {
        "place_id": data.get("id") or place_id,
        "address": data.get("formattedAddress") or data.get("shortFormattedAddress") or "",
        "display_name": display or "",
        "lat": float(lat),
        "lon": float(lon),
    }


async def _place_details_legacy(place_id: str) -> dict:
    key = _require_key()
    params = {
        "place_id": place_id,
        "key": key,
        "fields": "formatted_address,geometry,name",
        "language": CONFIG.PLACES_LANGUAGE_CODE,
    }
    client = await _http()
    resp = await client.get(_DETAILS_LEGACY, params=params)
    if resp.status_code != 200:
        raise GeocodingError(f"Legacy place details HTTP {resp.status_code}: {resp.text[:280]}")

    data = resp.json() or {}
    if data.get("status") != "OK":
        raise GeocodingError(
            f"Legacy place details status {data.get('status')}: {data.get('error_message', '')}"
        )

    result = data.get("result") or {}
    loc = (result.get("geometry") or {}).get("location") or {}
    lat, lon = loc.get("lat"), loc.get("lng")
    if lat is None or lon is None:
        raise GeocodingError("Legacy place details missing coordinates")

    return {
        "place_id": place_id,
        "address": result.get("formatted_address") or "",
        "display_name": result.get("name") or "",
        "lat": float(lat),
        "lon": float(lon),
    }


# --------------------------------------------------------------------------- #
# Forward geocode (typed address -> coordinates)
# --------------------------------------------------------------------------- #
async def forward_geocode(address: str) -> dict:
    """
    Resolve a free-text address to {place_id, address, display_name, lat, lon}.
    Uses classic Geocoding API (always available when Geocoding API is enabled).
    """
    text = (address or "").strip()
    if not text:
        raise GeocodingError("address is required")

    key = _require_key()
    params = {
        "address": text,
        "key": key,
        "language": CONFIG.PLACES_LANGUAGE_CODE,
        "region": CONFIG.PLACES_REGION_CODE,
        "components": f"country:{CONFIG.PLACES_REGION_CODE}",
    }
    # Bias toward Bay Area / configured center
    params["bounds"] = _viewport_bounds()

    client = await _http()
    resp = await client.get(_GEOCODE_LEGACY, params=params)
    if resp.status_code != 200:
        raise GeocodingError(f"Geocode HTTP {resp.status_code}: {resp.text[:280]}")

    data = resp.json() or {}
    status = data.get("status")
    if status == "ZERO_RESULTS":
        raise GeocodingError(f"No results found for address: {text[:80]}")
    if status != "OK":
        raise GeocodingError(f"Geocode status {status}: {data.get('error_message', '')}")

    best = (data.get("results") or [None])[0]
    if not best:
        raise GeocodingError("Geocode returned no results")

    loc = (best.get("geometry") or {}).get("location") or {}
    lat, lon = loc.get("lat"), loc.get("lng")
    if lat is None or lon is None:
        raise GeocodingError("Geocode result missing coordinates")

    return {
        "place_id": best.get("place_id"),
        "address": best.get("formatted_address") or text,
        "display_name": best.get("formatted_address") or text,
        "lat": float(lat),
        "lon": float(lon),
    }


def _viewport_bounds() -> str:
    """Rough bounding box around the configured bias point (~100 km)."""
    lat = CONFIG.PLACES_BIAS_LAT
    lon = CONFIG.PLACES_BIAS_LON
    d = 0.9  # ~100 km
    return f"{lat - d},{lon - d}|{lat + d},{lon + d}"


# --------------------------------------------------------------------------- #
# Reverse geocode
# --------------------------------------------------------------------------- #
async def reverse_geocode(lat: float, lon: float) -> Optional[str]:
    key = _require_key()
    params = {
        "latlng": f"{lat},{lon}",
        "key": key,
        "language": CONFIG.PLACES_LANGUAGE_CODE,
        "region": CONFIG.PLACES_REGION_CODE,
    }
    client = await _http()
    resp = await client.get(_GEOCODE_LEGACY, params=params)
    if resp.status_code != 200:
        raise GeocodingError(f"Reverse geocode HTTP {resp.status_code}: {resp.text[:280]}")
    data = resp.json() or {}
    if data.get("status") != "OK":
        return None
    results = data.get("results") or []
    if not results:
        return None
    return results[0].get("formatted_address") or None


# --------------------------------------------------------------------------- #
# Street View
# --------------------------------------------------------------------------- #
_STREETVIEW_META = "https://maps.googleapis.com/maps/api/streetview/metadata"


async def streetview_info(lat: float, lon: float) -> dict:
    """Return embed + fallback URLs for Google Street View at a point."""
    maps_url = f"https://www.google.com/maps/@?api=1&map_action=pano&viewpoint={lat},{lon}"
    key = (CONFIG.GOOGLE_MAPS_API_KEY or "").strip()
    if not key:
        return {
            "available": False,
            "embed_url": None,
            "maps_url": maps_url,
            "lat": lat,
            "lon": lon,
        }
    client = await _http()
    resp = await client.get(
        _STREETVIEW_META,
        params={"location": f"{lat},{lon}", "key": key},
    )
    if resp.status_code != 200:
        raise GeocodingError(f"Street View metadata HTTP {resp.status_code}")
    data = resp.json() or {}
    if data.get("status") != "OK":
        return {
            "available": False,
            "embed_url": None,
            "maps_url": maps_url,
            "lat": lat,
            "lon": lon,
        }
    embed_url = (
        f"https://www.google.com/maps/embed/v1/streetview"
        f"?key={key}&location={lat},{lon}&heading=0&pitch=0&fov=80"
    )
    return {
        "available": True,
        "embed_url": embed_url,
        "maps_url": maps_url,
        "lat": lat,
        "lon": lon,
    }
