"""
Incremental in-memory footpath refresh for RAPTOR.

When AZ3 changes system-node membership in PostgreSQL (merge, detach, new
agency node), this module patches the live router instead of reloading the
full schedule from the database.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Dict, List, Optional, Set, Tuple

from sqlalchemy import text
from sqlalchemy.orm import Session

from config import CONFIG
from db.base import SessionLocal
from raptor_engine import RaptorRouter, TransitStop, haversine_m, _compute_footpaths_from_system_nodes
from system_nodes import load_system_nodes_from_db


def _remove_stops_from_router(router: RaptorRouter, stop_ids: Set[str]) -> int:
    """Drop deleted agency stops from the live router and spatial index."""
    if not stop_ids:
        return 0
    _clear_footpaths_involving(router.stops, stop_ids)
    removed = 0
    cell_deg = getattr(router, "_coord_grid_cell_deg", 0)
    for sid in stop_ids:
        stop = router.stops.pop(sid, None)
        if stop is None:
            continue
        removed += 1
        if cell_deg > 0 and getattr(router, "_coord_grid", None):
            gx = int(stop.lat / cell_deg)
            gy = int(stop.lon / cell_deg)
            cell = router._coord_grid.get((gx, gy))
            if cell:
                router._coord_grid[(gx, gy)] = [
                    s for s in cell if s.stop_id != sid
                ]
                if not router._coord_grid[(gx, gy)]:
                    del router._coord_grid[(gx, gy)]
    return removed


def _clear_footpaths_involving(stops_dict: Dict[str, TransitStop], stop_ids: Set[str]) -> None:
    """Remove every footpath edge touching any stop in *stop_ids* (both directions)."""
    if not stop_ids:
        return
    for sid in stop_ids:
        stop = stops_dict.get(sid)
        if stop is not None:
            stop.footpaths = [(to, t) for to, t in stop.footpaths if to not in stop_ids]
    for stop in stops_dict.values():
        if stop.stop_id in stop_ids:
            continue
        stop.footpaths = [(to, t) for to, t in stop.footpaths if to not in stop_ids]


def _fetch_members_by_system_node(
    session: Session, system_node_ids: List[str]
) -> Dict[str, List[str]]:
    if not system_node_ids:
        return {}
    rows = session.execute(
        text(
            """
            SELECT id, system_parent_node_id
            FROM agency_nodes
            WHERE is_out_of_service = false
              AND system_parent_node_id::text = ANY(:sn_ids)
              AND latitude IS NOT NULL
              AND longitude IS NOT NULL
            """
        ),
        {"sn_ids": system_node_ids},
    ).mappings().all()
    out: Dict[str, List[str]] = defaultdict(list)
    for row in rows:
        sn_id = row["system_parent_node_id"]
        if sn_id:
            out[str(sn_id)].append(str(row["id"]))
    return dict(out)


def _fetch_stop_rows(session: Session, stop_ids: List[str]) -> List[dict]:
    if not stop_ids:
        return []
    return session.execute(
        text(
            """
            SELECT an.id, an.agency_node_name, an.latitude, an.longitude,
                   an.agency_account_id, an.system_parent_node_id,
                   COALESCE(nt.rider_transit_time, :default_rtt_min) AS rider_transit_time
            FROM agency_nodes an
            LEFT OUTER JOIN node_templates nt ON an.node_template_id = nt.node_template_id
            WHERE an.id = ANY(:ids)
              AND an.is_out_of_service = false
              AND an.latitude IS NOT NULL
              AND an.longitude IS NOT NULL
            """
        ),
        {"ids": [int(s) for s in stop_ids], "default_rtt_min": CONFIG.DEFAULT_RIDER_TRANSIT_TIME_MIN},
    ).mappings().all()


def _upsert_stops_in_router(router: RaptorRouter, rows: List[dict]) -> List[str]:
    """Add or update agency stops in the live router (for newly created nodes)."""
    touched: List[str] = []
    for row in rows:
        stop_key = str(row["id"])
        sn_id = row["system_parent_node_id"]
        lat = float(row["latitude"])
        lon = float(row["longitude"])
        rtt_sec = int(row["rider_transit_time"] or 0) * 60
        existing = router.stops.get(stop_key)
        if existing is None:
            router.stops[stop_key] = TransitStop(
                stop_key,
                row["agency_node_name"] or stop_key,
                lat,
                lon,
                row["agency_account_id"],
                system_node_id=str(sn_id) if sn_id else None,
                rider_transit_time_sec=rtt_sec,
            )
            router._ensure_stop_idx(stop_key)
        else:
            existing.name = row["agency_node_name"] or stop_key
            existing.lat = lat
            existing.lon = lon
            existing.agency_id = row["agency_account_id"]
            existing.system_node_id = str(sn_id) if sn_id else None
            existing.rider_transit_time_sec = rtt_sec
        touched.append(stop_key)
    return touched


def refresh_footpaths_incremental(
    router: RaptorRouter,
    *,
    system_node_ids: Optional[List[str]] = None,
    new_stop_ids: Optional[List[str]] = None,
    removed_stop_ids: Optional[List[str]] = None,
    removed_system_node_ids: Optional[List[str]] = None,
    session: Session | None = None,
) -> Tuple[dict, List[dict], List[dict]]:
    """
    Patch footpaths for the given system nodes using current PostgreSQL state.

    Returns (stats_dict, system_nodes_out, system_links_out).
    """
    own_session = session is None
    session = session or SessionLocal()
    system_node_ids = list(dict.fromkeys(system_node_ids or []))
    new_stop_ids = [str(s) for s in (new_stop_ids or [])]
    removed_stop_ids = [str(s) for s in (removed_stop_ids or [])]
    removed_system_node_ids = list(dict.fromkeys(removed_system_node_ids or []))

    try:
        removed_stops = _remove_stops_from_router(router, set(removed_stop_ids))

        if new_stop_ids:
            rows = _fetch_stop_rows(session, new_stop_ids)
            _upsert_stops_in_router(router, rows)

        members_by_sn = _fetch_members_by_system_node(session, system_node_ids)
        affected_stop_ids: Set[str] = set(new_stop_ids)
        for members in members_by_sn.values():
            affected_stop_ids.update(members)

        _clear_footpaths_involving(router.stops, affected_stop_ids)

        edges_added = 0
        if members_by_sn:
            before = sum(len(s.footpaths) for s in router.stops.values())
            _compute_footpaths_from_system_nodes(router.stops, members_by_sn)
            after = sum(len(s.footpaths) for s in router.stops.values())
            edges_added = max(0, (after - before) // 2)

        # The search reads footpaths through a cache of resolved stop indices,
        # so rebuilding the edges without rebuilding that cache would leave the
        # router relaxing the OLD transfer graph.
        router._build_footpath_indices()

        for sid in affected_stop_ids:
            stop = router.stops.get(sid)
            if stop is None:
                continue
            for sn_id, members in members_by_sn.items():
                if sid in members:
                    stop.system_node_id = sn_id
                    break

        system_nodes_out, system_links_out = load_system_nodes_from_db(session)

        stats = {
            "system_nodes_refreshed": len(system_node_ids),
            "removed_system_nodes": removed_system_node_ids,
            "affected_stops": len(affected_stop_ids),
            "footpath_edges_added": edges_added,
            "new_stops_upserted": len(new_stop_ids),
            "removed_stops": removed_stops,
        }
        print(
            f"[footpath_sync] refreshed SN={system_node_ids} "
            f"affected_stops={len(affected_stop_ids)} removed_stops={removed_stops} "
            f"edges_added~{edges_added}"
        )
        return stats, system_nodes_out, system_links_out
    finally:
        if own_session:
            session.close()
