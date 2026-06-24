#!/usr/bin/env python3
"""
GTFS → PostgreSQL synchronisation for RAPTOR.

Workflow (mirrors AZ3 dbGtfsSync.process.ts):
  1. Download each operator's GTFS zip from 511.org
  2. Parse CSV files into structured domain objects
  3. Compare last-updated timestamp — skip unchanged feeds
  4. Diff against existing PostgreSQL rows (content hashes)
  5. Upsert only changed entities inside a per-agency transaction
  6. rebuild_all_system_nodes() — AZ3-style clustering (same-name merge, stations, footpath groups)

Stop identity:
  agency_nodes.id (auto-increment integer) is the globally unique stop key.

Fresh install: drop the raptor database, then run ``python DbSync.py``.

Usage:
  python DbSync.py                  # sync all default operators
  python DbSync.py --operators BA AC SF
  python DbSync.py --init-db        # create tables only
"""

from __future__ import annotations

import argparse
import sys
import time
import traceback
from typing import Sequence

from db.base import SessionLocal, init_db
from db.models import AgencyAccount
from gtfs_sync.differ import (
    load_db_agency_bundle,
    mark_sync_operations,
    should_skip_agency,
)
from gtfs_sync.downloader import DEFAULT_OPERATORS, download_and_parse
from gtfs_sync.reader import feed_to_agency_bundle
from gtfs_sync.repository import persist_agency_bundle
from system_nodes import rebuild_all_system_nodes


def _count_ops(bundle) -> dict[str, int]:
    from gtfs_sync.domain import SyncOp

    counts = {"add": 0, "update": 0, "delete": 0}
    entities = (
        [bundle]
        + bundle.agency_nodes
        + bundle.routes
        + bundle.shapes
        + bundle.calendar_services
        + bundle.trips
    )
    for trip in bundle.trips:
        entities.extend(trip.trip_nodes)
    for entity in entities:
        op = getattr(entity, "sync_op", None)
        if op in (SyncOp.ADD, SyncOp.UPDATE, SyncOp.DELETE):
            counts[op.value] += 1
    return counts


def sync_operator(operator_id: str, *, force: bool = False) -> dict:
    print(f"\n[DbSync] === {operator_id} ===")
    feed = download_and_parse(operator_id)
    gtfs_bundle = feed_to_agency_bundle(feed)

    session = SessionLocal()
    try:
        if not force and should_skip_agency(session, operator_id, feed.last_updated_date):
            print(f"[DbSync] {operator_id}: no changes (feed <= DB last_updated_date)")
            return {"operator": operator_id, "status": "skipped"}

        db_bundle = load_db_agency_bundle(session, operator_id)
        mark_sync_operations(gtfs_bundle, db_bundle)
        counts = _count_ops(gtfs_bundle)
        print(f"[DbSync] {operator_id}: add={counts['add']} update={counts['update']} delete={counts['delete']}")

        if counts == {"add": 0, "update": 0, "delete": 0} and db_bundle is not None:
            session.execute(
                AgencyAccount.__table__.update()
                .where(AgencyAccount.agency_account_id == operator_id)
                .values(last_updated_date=feed.last_updated_date)
            )
            session.commit()
            print(f"[DbSync] {operator_id}: hash-unchanged, timestamp bumped")
            return {"operator": operator_id, "status": "unchanged"}

        persist_agency_bundle(session, gtfs_bundle)
        session.commit()
        print(f"[DbSync] {operator_id}: sync complete")
        return {"operator": operator_id, "status": "synced", **counts}
    except Exception:
        session.rollback()
        traceback.print_exc()
        return {"operator": operator_id, "status": "error"}
    finally:
        session.close()


def run_sync(operators: Sequence[str] | None = None, *, force: bool = False) -> list[dict]:
    init_db()
    ids = list(operators or DEFAULT_OPERATORS)
    results: list[dict] = []
    started = time.perf_counter()
    print(f"[DbSync] starting sync for {len(ids)} operator(s)")
    for op in ids:
        results.append(sync_operator(op, force=force))

    errors = sum(1 for r in results if r.get("status") == "error")
    if errors:
        print(f"\n[DbSync] skipping system nodes — {errors} operator error(s)")
    else:
        print("\n[DbSync] === building system nodes (all agencies) ===")
        session = SessionLocal()
        try:
            rebuild_all_system_nodes(session)
        except Exception:
            session.rollback()
            traceback.print_exc()
            return results
        finally:
            session.close()

    elapsed = time.perf_counter() - started
    synced = sum(1 for r in results if r.get("status") == "synced")
    skipped = sum(1 for r in results if r.get("status") in ("skipped", "unchanged"))
    print(f"\n[DbSync] finished in {elapsed:.1f}s — synced={synced} skipped={skipped} errors={errors}")
    return results


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Sync GTFS feeds into RAPTOR PostgreSQL")
    parser.add_argument(
        "--operators", nargs="*", help="Operator IDs to sync (default: all Bay Area operators)"
    )
    parser.add_argument("--force", action="store_true", help="Ignore last_updated_date and re-diff")
    parser.add_argument("--init-db", action="store_true", help="Create database tables and exit")
    parser.add_argument(
        "--system-nodes-only",
        action="store_true",
        help="Rebuild system nodes from existing agency_nodes (skip GTFS download)",
    )
    args = parser.parse_args(argv)

    if args.init_db:
        init_db()
        print("[DbSync] database tables created")
        return 0

    if args.system_nodes_only:
        init_db()
        session = SessionLocal()
        try:
            rebuild_all_system_nodes(session)
        except Exception:
            session.rollback()
            traceback.print_exc()
            return 1
        finally:
            session.close()
        return 0

    results = run_sync(args.operators, force=args.force)
    return 1 if any(r.get("status") == "error" for r in results) else 0


if __name__ == "__main__":
    sys.exit(main())
