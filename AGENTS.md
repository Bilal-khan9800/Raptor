# Raptor — Agent Guide

RAPTOR (Round-based Public Transit Routing) journey-planning engine: the trip-search algorithm AZ3 uses to answer "best ways to get from stop A to stop B." See root [`../AGENTS.md`](../AGENTS.md) for how this fits with the main backend and iOS app.

**Read [`README.md`](README.md) first** — it's a full walkthrough of the algorithm (GTFS loading, in-memory model, search, transfers) with diagrams. Don't reimplement or "fix" the algorithm without reading it; RAPTOR's correctness depends on subtle invariants (round-based relaxation, footpath handling) that aren't obvious from the code alone.

## Layout

```
backend/                     Python engine + API server
  raptor_engine.py           Core RAPTOR algorithm
  server.py                  API server exposing trip search
  gtfs_sync/, db_loader.py, DbSync.py    GTFS ingestion into the in-memory/db model
  address_search.py, geocoding.py, osrm_client.py   Supporting lookups
  system_nodes.py, footpath_sync.py, time_utils.py, carpool.py
  config.py, env.production
  db/                         DB access helpers
  POSTGRES_SCHEMA.txt         Schema reference for the Postgres tables this reads

Frontend/                    Vite + React frontend for this engine (separate from the main admin panel)
```

## How this relates to the main backend

`AZ3-Smart-Transportation` (the main Node/TS backend) calls into this engine for trip search rather than reimplementing pathfinding itself. If you change the engine's request/response shape in `server.py`, check whether `AZ3-Smart-Transportation/src/service` (map/trip/route services) needs a corresponding update — there's no shared type contract between the two repos, so mismatches only surface at runtime.

## Tech stack

- **Python** — engine + sync scripts (`requirements.txt` for deps).
- **PostgreSQL** — GTFS data source (`POSTGRES_SCHEMA.txt` documents the tables read).
- **OSRM** (`osrm_client.py`) — same routing engine the main backend uses, for street-level distances/footpaths.
- **Vite + React** (`Frontend/`) — standalone UI for exercising/visualizing the engine, separate codebase from the main admin dashboard in `AZ3-Smart-Transportation/frontend-vite`.

## What to read before making changes

- `README.md` for the algorithm.
- `raptor_engine.py` — the actual search implementation.
- `gtfs_sync/` + `db_loader.py` — how GTFS data becomes the in-memory model the engine searches over. Bugs in trip results are more often data-loading issues here than algorithm bugs.

## What NOT to touch casually

- `raptor_engine.py`'s core round-based loop — this is the algorithmically sensitive part; changes need to be validated against known-good trip queries, not just "it runs."
- `env.production` — production config, treat as secret-adjacent.
