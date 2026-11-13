# Raptor — Agent Guide

RAPTOR (Round-based Public Transit Routing) journey-planning engine: the trip-search algorithm AZ3 uses to answer "best ways to get from stop A to stop B." See root [`../AGENTS.md`](../AGENTS.md) for how this fits with the main backend and iOS app.

**Read [`README.md`](README.md) first** — it's a full walkthrough of the algorithm (GTFS loading, in-memory model, search, transfers) with diagrams. Don't reimplement or "fix" the algorithm without reading it; RAPTOR's correctness depends on subtle invariants (round-based relaxation, footpath handling) that aren't obvious from the code alone.

## Layout

```
backend/                     Python engine + API server (FastAPI, Python 3.12)
  raptor_engine.py           Core RAPTOR algorithm
  server.py                  API server; also serves the map page from dist/ when present
  db_loader.py, DbSync.py, gtfs_sync/   GTFS from Postgres into memory, and the daily sync
  address_search.py, geocoding.py, osrm_client.py   Supporting lookups
  system_nodes.py, footpath_sync.py, time_utils.py, carpool.py
  config.py                  Every setting and its default (read from backend/.env)
  db/                        DB models and helpers
  tests/                     Unit tests (npm test), no database needed
  requirements.txt           Direct dependencies
  requirements.lock          Exact versions production runs
  .env.example               Setting names (production values live only on the server)
  POSTGRES_SCHEMA.txt        Schema reference for the Postgres tables this reads

Frontend/                    Map test page (Vite + React), built into the release's dist/
scripts/python.mjs           Runs backend/.venv's Python (npm test, npm run dev:backend)
scripts/release/             This repo's release tool (release.mjs here, server.sh on the droplet)
```

## How this relates to the main backend

`AZ3-Smart-Transportation` (the main Node/TS backend) calls into this engine for trip search rather than reimplementing pathfinding itself. If you change the engine's request/response shape in `server.py`, check whether `AZ3-Smart-Transportation/src/service` (map/trip/route services) needs a corresponding update — there's no shared type contract between the two repos, so mismatches only surface at runtime.

## Tech stack

- **Python 3.12** — engine + sync scripts (`requirements.txt` direct deps, `requirements.lock` exact versions).
- **PostgreSQL** — GTFS data source (`POSTGRES_SCHEMA.txt` documents the tables read).
- **OSRM** (`osrm_client.py`) — same routing engine the main backend uses, for street-level distances/footpaths.
- **Vite + React** (`Frontend/`) — standalone UI for exercising/visualizing the engine, separate codebase from the main admin dashboard in `AZ3-Smart-Transportation/frontend-vite`.

## What to read before making changes

- `README.md` for the algorithm.
- `raptor_engine.py` — the actual search implementation.
- `gtfs_sync/` + `db_loader.py` — how GTFS data becomes the in-memory model the engine searches over. Bugs in trip results are more often data-loading issues here than algorithm bugs.

## What NOT to touch casually

- `raptor_engine.py`'s core round-based loop — this is the algorithmically sensitive part; changes need to be validated against known-good trip queries, not just "it runs."
- `requirements.lock` — production installs exactly this; refresh it from a working venv when `requirements.txt` changes.

## Running and deploying

See the end of [`README.md`](README.md). In short: `npm test`, `npm run lint`, and
`npm run release` from `origin/main` (this repo's own `scripts/release/`: `release.mjs` here,
`server.sh` on the droplet as `~/deploy/raptor.sh`; no other repo needed).

- Raptor runs on **its own droplet** (SSH alias `az3-raptor-deploy`, user `deployer`), as the
  systemd service `raptor` on 127.0.0.1:5004 behind nginx (`raptor.az3tech.com`).
- Server layout: `~/raptor/releases/<id>`, `~/raptor/current`, `~/raptor/shared/` (`.env`,
  `frontend.env`, `venvs/<hash>`). A release links its Python environment and `.env` in.
- Startup loads every agency from Postgres; the health check waits for
  `/health` to report `"data_loaded":true` and rolls back otherwise.
- Production settings differ from local ones and live only on the server. Never `git pull`,
  `pip install` or build on the server, and never upload a local `.env`.
