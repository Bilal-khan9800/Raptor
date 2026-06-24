"""
System-node clustering — port of AZ3 createSystemNodes / findAgencyNodesWithSameName.

Runs at the end of DbSync.py (after all agencies are loaded) and persists to
``system_nodes`` + ``agency_nodes.system_parent_node_id``.  The server only reads
these assignments at startup — it does not recompute them.
"""

from __future__ import annotations

import math
import time
import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Dict, Iterable, List, Optional, Set

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from db.models import AgencyNode, SystemNode
from raptor_engine import haversine_m

SAME_NAME_RADIUS_M = 250
STATION_NEARBY_M = 500
WALK_FILTER_M = 150
MERGE_SYSTEM_NODES_M = 150
ATTACH_EXISTING_SN_M = 500

FOOTPATH_EXCLUDED_TYPES = frozenset({"ENTRANCE/EXIT"})
INHERIT_PARENT_TYPES = frozenset({"PLATFORM", "ENTRANCE/EXIT", "GENERIC"})
ORPHAN_SKIP_TYPES = frozenset({"PLATFORM", "STATION", "ENTRANCE/EXIT", "GENERIC"})


def _normalize_stop_name(name: str | None) -> str:
    if not name:
        return ""
    parts = name.lower().replace(" and ", " & ").split("&")
    return " & ".join(sorted(p.strip() for p in parts))


def _new_system_node_id() -> str:
    try:
        return str(uuid.uuid7())
    except AttributeError:
        return str(uuid.uuid4())


@dataclass
class AgencyNodeRecord:
    id: int
    agency_node_id: str
    agency_node_name: str | None
    latitude: float
    longitude: float
    agency_node_type: str
    agency_parent_node_id: int | None
    agency_account_id: str
    system_parent_node_id: str | None = None
    _parent: Optional["AgencyNodeRecord"] = field(default=None, repr=False)


@dataclass
class SystemNodeRecord:
    system_node_id: str
    latitude: float
    longitude: float
    agency_nodes: List[AgencyNodeRecord] = field(default_factory=list)
    is_new: bool = True
    deleted: bool = False


def _centroid(nodes: Iterable[AgencyNodeRecord]) -> tuple[float, float]:
    pts = list(nodes)
    if not pts:
        return 0.0, 0.0
    return sum(n.latitude for n in pts) / len(pts), sum(n.longitude for n in pts) / len(pts)


class _SpatialGrid:
    def __init__(self, nodes: List[AgencyNodeRecord], cell_m: float = 600.0):
        self.cell_deg = max(cell_m / 111_000.0, 1e-5)
        self._grid: dict[tuple[int, int], list[AgencyNodeRecord]] = defaultdict(list)
        for n in nodes:
            self._grid[self._key(n)].append(n)

    def _key(self, n: AgencyNodeRecord) -> tuple[int, int]:
        return int(n.latitude / self.cell_deg), int(n.longitude / self.cell_deg)

    def within(
        self,
        node: AgencyNodeRecord,
        radius_m: float,
        *,
        predicate=None,
    ) -> List[AgencyNodeRecord]:
        gx, gy = self._key(node)
        cells = int(math.ceil(radius_m / (self.cell_deg * 111_000.0))) + 1
        out: List[AgencyNodeRecord] = []
        for dx in range(-cells, cells + 1):
            for dy in range(-cells, cells + 1):
                for other in self._grid.get((gx + dx, gy + dy), ()):
                    if other.id == node.id:
                        continue
                    if predicate and not predicate(other):
                        continue
                    if haversine_m(node.latitude, node.longitude, other.latitude, other.longitude) <= radius_m:
                        out.append(other)
        return out


class _SystemGrid:
    """Spatial index for system-node merge (avoids O(n²) scans)."""

    def __init__(self, systems: List[SystemNodeRecord], cell_m: float = 200.0):
        self.cell_deg = max(cell_m / 111_000.0, 1e-5)
        self._grid: dict[tuple[int, int], list[SystemNodeRecord]] = defaultdict(list)
        for s in systems:
            if not s.deleted:
                self._grid[self._key(s)].append(s)

    def _key(self, s: SystemNodeRecord) -> tuple[int, int]:
        return int(s.latitude / self.cell_deg), int(s.longitude / self.cell_deg)

    def neighbors(self, sn: SystemNodeRecord, radius_m: float) -> List[SystemNodeRecord]:
        gx, gy = self._key(sn)
        cells = int(math.ceil(radius_m / (self.cell_deg * 111_000.0))) + 1
        out: List[SystemNodeRecord] = []
        for dx in range(-cells, cells + 1):
            for dy in range(-cells, cells + 1):
                for other in self._grid.get((gx + dx, gy + dy), ()):
                    if other.system_node_id == sn.system_node_id or other.deleted:
                        continue
                    if haversine_m(sn.latitude, sn.longitude, other.latitude, other.longitude) <= radius_m:
                        out.append(other)
        return out


def _walk_filter(node: AgencyNodeRecord, candidates: List[AgencyNodeRecord]) -> List[AgencyNodeRecord]:
    return [
        c for c in candidates
        if haversine_m(node.latitude, node.longitude, c.latitude, c.longitude) <= WALK_FILTER_M
    ]


def _assign(system: SystemNodeRecord, members: Iterable[AgencyNodeRecord], sys_map: Dict[str, SystemNodeRecord]) -> None:
    for n in members:
        n.system_parent_node_id = system.system_node_id
        if n not in system.agency_nodes:
            system.agency_nodes.append(n)
    sys_map[system.system_node_id] = system


def _closest_system(
    lat: float, lon: float, systems: List[SystemNodeRecord], radius_m: float
) -> SystemNodeRecord | None:
    best: SystemNodeRecord | None = None
    best_d = radius_m + 1.0
    for s in systems:
        if s.deleted:
            continue
        d = haversine_m(lat, lon, s.latitude, s.longitude)
        if d <= radius_m and d < best_d:
            best, best_d = s, d
    return best


def create_system_nodes(nodes: List[AgencyNodeRecord]) -> List[SystemNodeRecord]:
    if not nodes:
        return []

    by_id = {n.id: n for n in nodes}
    for n in nodes:
        if n.agency_parent_node_id:
            n._parent = by_id.get(n.agency_parent_node_id)

    grid = _SpatialGrid(nodes)
    systems: List[SystemNodeRecord] = []
    sys_map: Dict[str, SystemNodeRecord] = {}

    # --- Same normalized name within 250 m (multi-agency merge) ---
    name_groups: dict[str, List[AgencyNodeRecord]] = defaultdict(list)
    active_name_keys: set[str] = set()
    for n in nodes:
        if n.agency_node_type == "STOP(AGENCY)" and n.agency_parent_node_id is None and n.agency_node_name:
            name_groups[_normalize_stop_name(n.agency_node_name)].append(n)

    for key, members in name_groups.items():
        if len(members) < 2:
            continue
        clat, clon = _centroid(members)
        filtered = [m for m in members if haversine_m(m.latitude, m.longitude, clat, clon) <= SAME_NAME_RADIUS_M]
        if len(filtered) < 2:
            continue
        active_name_keys.add(key)
        slat, slon = _centroid(filtered)
        sn = SystemNodeRecord(_new_system_node_id(), slat, slon, list(filtered))
        _assign(sn, filtered, sys_map)
        systems.append(sn)

    def in_name_group(n: AgencyNodeRecord) -> bool:
        return _normalize_stop_name(n.agency_node_name) in active_name_keys

    # --- STATION complexes ---
    for node in nodes:
        if node.system_parent_node_id or node.agency_node_type != "STATION":
            continue
        children = [c for c in nodes if c.agency_parent_node_id == node.id and not c.system_parent_node_id]
        near = grid.within(
            node, STATION_NEARBY_M,
            predicate=lambda c: (
                not c.agency_parent_node_id and not c.system_parent_node_id
                and c.agency_node_type != "STATION" and not in_name_group(c)
            ),
        )
        near = _walk_filter(node, near)
        members = [node, *children, *near]

        existing = _closest_system(node.latitude, node.longitude, systems, ATTACH_EXISTING_SN_M)
        if existing:
            _assign(existing, members, sys_map)
        else:
            slat, slon = _centroid(members)
            sn = SystemNodeRecord(_new_system_node_id(), slat, slon)
            _assign(sn, members, sys_map)
            systems.append(sn)

    # --- Inherit from agency parent ---
    for n in nodes:
        if n.system_parent_node_id or n.agency_node_type not in INHERIT_PARENT_TYPES:
            continue
        if n._parent and n._parent.system_parent_node_id:
            parent_sys = sys_map.get(n._parent.system_parent_node_id)
            if parent_sys:
                _assign(parent_sys, [n], sys_map)

    # --- Orphan STOP(AGENCY): batch cluster unassigned nodes ---
    processed: Set[int] = set()
    for seed in nodes:
        if (
            seed.id in processed
            or seed.system_parent_node_id
            or seed.agency_parent_node_id
            or seed.agency_node_type in ORPHAN_SKIP_TYPES
        ):
            continue
        cluster = [seed]
        processed.add(seed.id)
        near = grid.within(
            seed, STATION_NEARBY_M,
            predicate=lambda c: (
                c.id not in processed
                and not c.system_parent_node_id
                and not c.agency_parent_node_id
                and c.agency_node_type not in ORPHAN_SKIP_TYPES
                and not in_name_group(c)
            ),
        )
        near = _walk_filter(seed, near)
        for c in near:
            cluster.append(c)
            processed.add(c.id)

        existing = _closest_system(seed.latitude, seed.longitude, systems, ATTACH_EXISTING_SN_M)
        if existing:
            _assign(existing, cluster, sys_map)
        else:
            slat, slon = _centroid(cluster)
            sn = SystemNodeRecord(_new_system_node_id(), slat, slon)
            _assign(sn, cluster, sys_map)
            systems.append(sn)

    # --- Singleton system nodes for anything still unassigned ---
    for n in nodes:
        if not n.system_parent_node_id:
            sn = SystemNodeRecord(_new_system_node_id(), n.latitude, n.longitude, [n])
            n.system_parent_node_id = sn.system_node_id
            sys_map[sn.system_node_id] = sn
            systems.append(sn)

    # --- Merge system nodes within 150 m (spatial index) ---
    for _ in range(20):
        active = [s for s in systems if not s.deleted]
        if len(active) < 2:
            break
        sgrid = _SystemGrid(active, cell_m=MERGE_SYSTEM_NODES_M)
        merged_any = False
        consumed: Set[str] = set()
        new_batch: List[SystemNodeRecord] = []

        for sn in active:
            if sn.system_node_id in consumed:
                continue
            neighbors = [nb for nb in sgrid.neighbors(sn, MERGE_SYSTEM_NODES_M) if nb.system_node_id not in consumed]
            if neighbors:
                group = [sn, *neighbors]
                for g in group:
                    consumed.add(g.system_node_id)
                    g.deleted = True
                all_members = [n for g in group for n in g.agency_nodes]
                slat, slon = _centroid(all_members)
                merged = SystemNodeRecord(_new_system_node_id(), slat, slon)
                _assign(merged, all_members, sys_map)
                new_batch.append(merged)
                merged_any = True
            else:
                consumed.add(sn.system_node_id)
                new_batch.append(sn)

        systems = new_batch
        if not merged_any:
            break

    final: List[SystemNodeRecord] = []
    for sn in systems:
        if sn.deleted:
            continue
        sn.agency_nodes = [n for n in nodes if n.system_parent_node_id == sn.system_node_id]
        if sn.agency_nodes:
            sn.latitude, sn.longitude = _centroid(sn.agency_nodes)
            final.append(sn)
    return final


def records_from_orm(rows: Iterable[AgencyNode]) -> List[AgencyNodeRecord]:
    return [
        AgencyNodeRecord(
            id=row.id,
            agency_node_id=row.agency_node_id,
            agency_node_name=row.agency_node_name,
            latitude=row.latitude,
            longitude=row.longitude,
            agency_node_type=row.agency_node_type,
            agency_parent_node_id=row.agency_parent_node_id,
            agency_account_id=row.agency_account_id,
            system_parent_node_id=row.system_parent_node_id,
        )
        for row in rows
        if row.latitude is not None and row.longitude is not None and not row.is_out_of_service
    ]


def persist_system_nodes(session: Session, systems: List[SystemNodeRecord]) -> None:
    session.execute(AgencyNode.__table__.update().values(system_parent_node_id=None))
    session.execute(delete(SystemNode))
    session.flush()

    session.bulk_insert_mappings(
        SystemNode,
        [
            {
                "system_node_id": sn.system_node_id,
                "latitude": sn.latitude,
                "longitude": sn.longitude,
                "n2n_calculated": True,
            }
            for sn in systems
        ],
    )
    session.flush()

    updates = [
        {"id": an.id, "system_parent_node_id": sn.system_node_id}
        for sn in systems
        for an in sn.agency_nodes
    ]
    batch_size = 5000
    for i in range(0, len(updates), batch_size):
        session.bulk_update_mappings(AgencyNode, updates[i : i + batch_size])
        session.flush()


def rebuild_all_system_nodes(session: Session) -> List[SystemNodeRecord]:
    """Recompute and persist system nodes for every agency stop (call after DbSync)."""
    t0 = time.perf_counter()
    rows = session.scalars(
        select(AgencyNode).where(AgencyNode.is_out_of_service.is_(False))
    ).all()
    records = records_from_orm(rows)
    print(f"[system_nodes] clustering {len(records)} agency stop(s)...")
    systems = create_system_nodes(records)
    persist_system_nodes(session, systems)
    session.commit()
    multi = sum(1 for s in systems if len(s.agency_nodes) > 1)
    print(
        f"[system_nodes] {len(systems)} system node(s) "
        f"({multi} multi-stop) in {time.perf_counter() - t0:.1f}s"
    )
    return systems


def load_system_nodes_from_db(session: Session) -> tuple[List[dict], List[dict]]:
    """
    Read persisted system nodes for map display and footpath grouping.
    Returns (system_nodes_list, system_links_list).
    """
    sn_rows = session.scalars(select(SystemNode)).all()
    if not sn_rows:
        return [], []

    nodes = session.scalars(
        select(AgencyNode)
        .where(AgencyNode.is_out_of_service.is_(False))
        .where(AgencyNode.system_parent_node_id.isnot(None))
    ).all()

    members_by_sn: dict[str, list[AgencyNode]] = defaultdict(list)
    for n in nodes:
        if n.system_parent_node_id and n.latitude is not None:
            members_by_sn[n.system_parent_node_id].append(n)

    system_nodes_out: List[dict] = []
    system_links_out: List[dict] = []

    for sn in sn_rows:
        mems = members_by_sn.get(sn.system_node_id, [])
        member_ids = [str(m.id) for m in mems if m.agency_node_type not in FOOTPATH_EXCLUDED_TYPES]
        agencies = sorted({m.agency_account_id for m in mems})
        lat = sn.latitude if sn.latitude is not None else (mems[0].latitude if mems else 0.0)
        lon = sn.longitude if sn.longitude is not None else (mems[0].longitude if mems else 0.0)
        system_nodes_out.append(
            {
                "system_node_id": sn.system_node_id,
                "lat": lat,
                "lon": lon,
                "member_count": len(member_ids),
                "member_ids": member_ids,
                "agencies": agencies,
            }
        )
        for m in mems:
            if m.agency_node_type in FOOTPATH_EXCLUDED_TYPES:
                continue
            system_links_out.append(
                {
                    "system_node_id": sn.system_node_id,
                    "agency_node_id": str(m.id),
                    "agency": m.agency_account_id,
                    "name": m.agency_node_name or str(m.id),
                    "lat": m.latitude,
                    "lon": m.longitude,
                }
            )

    return system_nodes_out, system_links_out
