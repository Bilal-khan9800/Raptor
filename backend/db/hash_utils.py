"""
Content-hash helpers mirroring AZ3's generateHash() logic for incremental sync.

Hashes are SHA-256 digests of canonical JSON representations so that only
changed rows are written during GTFS sync.
"""

from __future__ import annotations

import hashlib
import json
from typing import Any, Mapping


def _digest(data: Mapping[str, Any]) -> str:
    payload = json.dumps(data, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def agency_account_hash(*, agency_name: str | None, phone_number: str | None) -> str:
    return _digest({"agencyName": agency_name, "phoneNumber": phone_number})


def agency_node_hash(
    *,
    agency_node_name: str | None,
    description: str | None,
    latitude: float | None,
    longitude: float | None,
    agency_node_type: str,
    agency_parent_node_gtfs_id: str | None,
    zone_id: str | None,
) -> str:
    return _digest(
        {
            "agencyNodeName": agency_node_name,
            "description": description,
            "latitude": latitude,
            "longitude": longitude,
            "agencyNodeType": agency_node_type,
            "agencyParentNodeId": agency_parent_node_gtfs_id,
            "zoneId": zone_id,
        }
    )


def route_hash(
    *,
    route_short_name: str | None,
    route_long_name: str | None,
    route_type: str,
    route_color: str | None,
    route_description: str | None,
) -> str:
    return _digest(
        {
            "routeShortName": route_short_name,
            "routeLongName": route_long_name,
            "routeType": route_type,
            "routeColor": route_color,
            "routeDescription": route_description,
        }
    )


def trip_hash(
    *,
    trip_name: str | None,
    departure_time: str | None,
    head_sign: str | None,
    direction: str | None,
    shape_gtfs_id: str | None,
    calendar_service_gtfs_id: str | None,
    origin_gtfs_stop_id: str | None,
    destination_gtfs_stop_id: str | None,
) -> str:
    return _digest(
        {
            "tripName": trip_name,
            "departureTime": departure_time,
            "headSign": head_sign,
            "direction": direction,
            "shapeId": shape_gtfs_id,
            "calendarServiceId": calendar_service_gtfs_id,
            "originNodeId": origin_gtfs_stop_id,
            "destinationNodeId": destination_gtfs_stop_id,
        }
    )


def trip_node_hash(
    *,
    arrival_time: str | None,
    departure_time: str | None,
    cum_distance: float | None,
    status: str,
    agency_node_gtfs_id: str | None,
    arrival_day: int | None,
    departure_day: int | None,
) -> str:
    cum = int(cum_distance) if cum_distance is not None else None
    return _digest(
        {
            "arrivalTime": arrival_time,
            "departureTime": departure_time,
            "cumDistance": cum,
            "status": status,
            "agencyNodeId": agency_node_gtfs_id,
            "arrivalDay": arrival_day,
            "departureDay": departure_day,
        }
    )


def shape_points_hash(points: list[dict[str, Any]]) -> str:
    ordered = sorted(points, key=lambda p: p["sequence"])
    return _digest(
        {
            "points": [
                {
                    "latitude": p["latitude"],
                    "longitude": p["longitude"],
                    "sequence": p["sequence"],
                    "distanceTravelled": p.get("distance_travelled"),
                }
                for p in ordered
            ]
        }
    )


def calendar_service_hash(*, service_description: str | None) -> str:
    return _digest({"serviceDescription": service_description})
