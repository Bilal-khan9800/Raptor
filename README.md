# RAPTOR Engine — How It Works (Simple Guide)

This explains the **RAPTOR engine** that powers trip search in AZ3.

**Source file:** `backend/raptor_engine.py` (this repo). Running and deploying are at the end of this file.

**What you will learn:**
1. How GTFS data gets loaded into memory
2. What objects exist in memory (stops, routes, trips)
3. How the engine searches for journeys from A to B
4. How transfers and walking work

---

## The big picture (30-second version)

```
GTFS files  →  load into RAM  →  build lookup tables  →  search when user asks
```

When AZ3 needs a trip, it sends:
- **Origin stop** (e.g. `BART:80011`)
- **Destination stop** (e.g. `VTA:1234`)
- **Departure time** (e.g. `08:30:00`)
- **Time window** (e.g. ±1 hour flexibility)

The engine answers: *"What are the best ways to get from stop A to stop B?"*

```mermaid
flowchart TB
    subgraph STARTUP["At server start (once)"]
        GTFS[GTFS CSV files] --> LOAD[load_all_data]
        LOAD --> MEM[Everything in RAM]
        MEM --> INDEX[Build lookup tables]
    end

    subgraph SEARCH["When user searches"]
        REQ[AZ3 sends origin + destination + time] --> Q[query_range]
        Q --> ALGO[RAPTOR algorithm]
        ALGO --> OUT[List of journeys with legs]
    end

    INDEX --> ALGO
```

---

## Part 1 — Loading GTFS into memory

### Where the files live

> The engine now loads GTFS from Postgres at startup (`db_loader.py`) and refreshes it with the daily
> sync (`DbSync.py`, `gtfs_sync/`); the folder layout below shows the GTFS file format the data comes from.

```
gtfs_data/
  BART/
    stops.txt
    routes.txt
    trips.txt
    stop_times.txt
    calendar.txt
  VTA/
    ...
  AC_TRANSIT/
    ...
```

Each folder = one transit agency (BART, VTA, etc.).

### What happens at startup

```mermaid
flowchart TD
    A[Server starts] --> B[Read each agency folder]
    B --> C{Is this trip running today?}
    C -->|Yes| D[Load stops, trips, times]
    C -->|No| E[Skip that trip]
    D --> F[Group trips into routes]
    F --> G[Compute walking links between nearby stops]
    G --> H[Build lookup tables]
    H --> I[Ready to search]
```

**Step by step in plain English:**

1. **Pick today's date** (California timezone). Only load trips that actually run today (`calendar.txt`).
2. **Read all stops** — name, latitude, longitude.
3. **Read all trips** — each trip is one bus/train run (e.g. "Route 51 at 8:00 AM").
4. **Read stop_times** — for each trip, the ordered list of stops and when the vehicle arrives/leaves.
5. **Build routes** — group trips that follow the **same stop sequence** (see below).
6. **Build footpaths** — for each stop, find other stops within **800 meters** and store walk time.
7. **Build indexes** — fast lookups so search is quick (see Part 3).

> **Note:** Everything stays in RAM. No database during search. That is why it is fast.

### Important: GTFS "route" vs RAPTOR "route"

This confuses people. They are **not the same thing**.

| | GTFS route | RAPTOR route |
|---|-----------|--------------|
| **What it is** | A line name like "Route 51" | A **fixed path** of stops in order |
| **Example** | BART Yellow Line | Stop A → Stop B → Stop C → Stop D |

One GTFS route can become **multiple** RAPTOR routes if it has different stop patterns (express vs local, different branches).

```
GTFS Route "51" might become:

  RAPTOR Route "51:p0"  →  A → B → C → D
  RAPTOR Route "51:p1"  →  A → B → E → D   (different branch)
```

---

## Part 2 — What is stored in memory

Think of memory as **four main boxes** plus **three lookup tables**.

### Box 1: Stops (`stops_dict`)

Every bus/train stop in the system.

```
Stop: BART:80011
├── name:     "Downtown Berkeley"
├── lat/lon:  37.869, -122.268
├── agency:   BART
└── footpaths: [
      (BART:80012, 120 sec),   ← can walk to this stop in 2 min
      (BART:80013, 180 sec),   ← can walk to this stop in 3 min
    ]
```

**Footpaths** = precomputed walks between nearby stops (within 800 m).  
These are **not** walks from your home address — AZ3 handles that separately with OSRM.

```mermaid
graph LR
    S1[Stop A] ---|walk 2 min| S2[Stop B]
    S1 ---|walk 3 min| S3[Stop C]
    S2 ---|walk 1 min| S3
```

### Box 2: Trips (`trips_dict`)

One trip = one scheduled vehicle run.

```
Trip: BART:trip_123
├── route:      BART:ROUTE1:p0
├── stops:      [80011, 80012, 80013, 80014]
├── departures: [28800, 29100, 29400, 29700]   ← seconds since midnight
└── arrivals:   [28800, 29100, 29400, 29700]
                 08:00   08:05   08:10   08:15
```

Times are stored as **seconds since midnight**:
- `08:00:00` = 28,800 seconds
- `08:30:00` = 30,600 seconds

### Box 3: Routes (`routes_dict`)

A route = one stop pattern + all trips that follow it.

```
Route: BART:ROUTE1:p0
├── name:   "Yellow Line"
├── agency: BART
├── stops:  [80011 → 80012 → 80013 → 80014]   ← fixed order
└── trips:  [trip_123, trip_456, trip_789]       ← sorted by first departure
```

```mermaid
flowchart LR
    subgraph Route["Route BART:ROUTE1:p0"]
        direction LR
        S1[80011] --> S2[80012] --> S3[80013] --> S4[80014]
    end

    subgraph Trips["Trips on this route"]
        T1["Trip 123 — leaves 08:00"]
        T2["Trip 456 — leaves 08:15"]
        T3["Trip 789 — leaves 08:30"]
    end

    Route --- Trips
```

### Box 4: Shapes (`shapes_dict`)

Map polylines for drawing routes on a map. **Not used for routing.** AZ3 search ignores this.

### How the three boxes connect

```mermaid
erDiagram
    STOP ||--o{ FOOTPATH : "walk to nearby"
    STOP ||--o{ ROUTE : "visited by"
    ROUTE ||--|{ TRIP : "has many"
    TRIP ||--|{ STOP_TIME : "visits in order"

    STOP {
        string stop_id
        string name
        float lat
        float lon
    }
    ROUTE {
        string route_id
        string route_name
        list stops_ordered
    }
    TRIP {
        string trip_id
        list stop_sequence
        list departure_times
        list arrival_times
    }
```

**There is no big graph database.**  
Stops connect to each other in only two ways:
1. **Ride** — same trip, from an earlier stop to a later stop
2. **Walk** — footpath to a nearby stop

---

## Part 3 — Lookup tables (how search stays fast)

After loading, the engine builds three indexes. You do not need to memorize these — just know **why** they exist.

```mermaid
flowchart TB
    subgraph INDEXES["Built once at startup"]
        I1["stop_to_routes<br/>Which routes visit this stop?"]
        I2["route_stop_index<br/>What position is this stop on the route?"]
        I3["route_pos_trips<br/>What trips depart from this stop position, and when?"]
    end

    SEARCH[During search] --> I1
    SEARCH --> I2
    SEARCH --> I3
```

### Index 1: `stop_to_routes`

**Question it answers:** "I'm at stop X — which bus lines pass through here?"

```
stop BART:80011 → [BART:ROUTE1:p0, BART:ROUTE2:p0, AC:ROUTE5:p1]
```

### Index 2: `route_stop_index`

**Question it answers:** "On route Y, where is stop X in the sequence?"

```
route BART:ROUTE1:p0 → { 80011: position 0, 80012: position 1, ... }
```

Position 0 = first stop on the line. Position 2 = third stop.

### Index 3: `route_pos_trips`

**Question it answers:** "At stop position 2 on route Y, what trips can I catch, and when do they leave?"

```
route BART:ROUTE1:p0, position 2:
  departures: [29400, 29700, 30000]   ← 08:10, 08:15, 08:20
  trip_ids:   [trip_123, trip_456, trip_789]
```

This list is **sorted by time**, so the engine can quickly find "the first trip I can still catch."

---

## Part 4 — How a search works (the RAPTOR algorithm)

This is the heart of the engine. RAPTOR searches in **rounds**. Each round = **at most one new bus/train ride**.

### The idea in one sentence

> Start at the origin stop. In each round, try to ride one more vehicle. After each ride, you can walk to nearby stops. Repeat until you reach the destination or run out of allowed transfers.

### Default limits

| Setting | Default | Meaning |
|---------|---------|---------|
| Max transfers | 2 | You can change vehicles at most **2 times** |
| Max rounds | 3 | Round 1 = first ride, Round 2 = second ride, Round 3 = third ride |
| Transfer wait | 120 sec | After getting off, wait **2 minutes** before boarding the next vehicle |
| Walk between stops | 800 m max | Precomputed at load time |

### Visual: rounds explained

```mermaid
flowchart TD
    START[You are at origin stop<br/>departure time 08:30] --> R0

    subgraph R0["Round 0 — Get ready"]
        W0[Walk to nearby stops if needed]
    end

    R0 --> R1

    subgraph R1["Round 1 — First ride"]
        B1[Board a trip at origin area]
        RIDE1[Ride to some stop]
        AL1[Get off]
        W1[Walk to nearby stops]
    end

    R1 --> R2

    subgraph R2["Round 2 — Transfer (optional)"]
        B2[Board a different route]
        RIDE2[Ride closer to destination]
        AL2[Get off]
        W2[Walk to nearby stops]
    end

    R2 --> R3

    subgraph R3["Round 3 — Second transfer (optional)"]
        B3[Board another route]
        RIDE3[Ride to destination area]
    end

    R3 --> END[Arrive at destination stop]
```

### Example journey (real scenario)

You want to go from **Berkeley BART** to **San Jose Diridon**.

```
08:25  WALK   Berkeley BART → nearby AC Transit stop (3 min walk)
08:28  RIDE   AC Transit Route 51: Berkeley → Fremont BART (45 min)
09:13  WALK   Fremont BART → BART platform (2 min walk)
09:15  RIDE   BART: Fremont → San Jose Diridon (35 min)
09:50  ARRIVE San Jose Diridon

Transfers: 1 (AC Transit → BART)
```

```mermaid
sequenceDiagram
    participant You
    participant StopA as Origin stop
    participant Bus as AC Transit 51
    participant StopB as Fremont BART
    participant Train as BART
    participant StopC as Destination

    You->>StopA: Walk (round 0)
    You->>Bus: Board (round 1)
    Bus->>StopB: Ride 45 min
    You->>StopB: Alight + walk
    Note over You,StopB: Wait 2 min transfer buffer
    You->>Train: Board (round 2)
    Train->>StopC: Ride 35 min
    You->>StopC: Arrive
```

---

## Part 5 — Step by step inside one search

When AZ3 calls `query_range(source, target, departure_time, window)`:

```mermaid
flowchart TD
    A[Receive search request] --> B[Define time window<br/>e.g. 07:30 to 09:30]
    B --> C[Find all possible departure times<br/>from origin stop in that window]
    C --> D[For each departure time...]
    D --> E[Run RAPTOR rounds]
    E --> F{Reached destination?}
    F -->|Yes| G[Save this journey]
    F -->|No| H{More rounds allowed?}
    H -->|Yes| E
    H -->|No| I[Try next departure time]
    G --> I
    I --> J[Return all good journeys]
```

### Step 1 — Set the time window

If user wants to leave around **08:30** with **±1 hour** flexibility:

```
Window: 07:30 ────────── 08:30 ────────── 09:30
              win_start    anchor         win_end
```

The engine looks for journeys that **start** somewhere in this window.

### Step 2 — Round 0: Starting position

You "appear" at the origin stop at the departure time.

The engine also checks **footpath neighbors** — nearby stops you could walk to before catching a bus:

```
Origin stop arrival time = 08:30

Footpath to Stop B (2 min walk) → arrival at Stop B = 08:32
Footpath to Stop C (4 min walk) → arrival at Stop C = 08:34
```

Now the engine knows: "From 08:30, I can be at the origin or these nearby stops."

### Step 3 — Round 1: First bus/train ride

**3a. Find routes to scan**

Look at every stop reached in Round 0. For each stop, ask index `stop_to_routes`: *"What routes pass here?"*

**3b. Scan each route**

Walk through the route's stops **in order** (like the vehicle moves):

```
For each stop on the route:
  1. If I'm already on a trip → can I get off here? (update arrival time)
  2. Can I board a new trip here? (find earliest trip departing after I arrive)
  3. Keep riding on the best trip I boarded
```

**Boarding rule:** Find the **first trip** that departs **at or after** your arrival time at that stop.

**3c. Walk to nearby stops**

After riding, at every stop where you arrived, try walking via footpaths to neighbor stops (same as Round 0).

### Step 4 — Round 2+: Transfers

Same as Round 1, but with one extra rule:

> You must wait **120 seconds** (2 minutes) after arriving before you can board the next vehicle.

This models real-world transfer time (walk to another platform, wait, etc.).

```
Arrive at transfer stop: 09:13
Earliest next boarding:  09:15  (09:13 + 2 min buffer)
```

Each new round = one more vehicle ride. After **2 transfers** (3 rides total), the engine stops.

### Step 5 — Did we reach the destination?

After each round, check: *"What is my earliest arrival time at the destination stop?"*

If yes → record this journey (how many transfers, what trips, what times).

### Step 6 — Build the answer

The engine walks **backwards** from destination to origin using stored "parent" links (like breadcrumbs) and builds the journey as a list of **legs**:

```
Journey:
  Leg 1: walk   — Stop A → Stop B     (08:25 - 08:28)
  Leg 2: transit — Stop B → Stop C    (08:28 - 09:13)  Route 51, Trip 123
  Leg 3: walk   — Stop C → Stop D     (09:13 - 09:15)
  Leg 4: transit — Stop D → Stop E    (09:15 - 09:50)  BART, Trip 456

num_transfers: 1
arrival_time: 09:50
```

```mermaid
flowchart LR
    subgraph OUTPUT["Journey returned to AZ3"]
        L1["🚶 Walk leg"]
        L2["🚌 Transit leg"]
        L3["🚶 Walk leg"]
        L4["🚌 Transit leg"]
    end
    L1 --> L2 --> L3 --> L4
```

---

## Part 6 — Transfers and walking (clear rules)

### What counts as a transfer?

| Action | Counts as transfer? |
|--------|---------------------|
| Get off bus, board another bus/train | **Yes** |
| Walk between nearby stops (footpath) | **No** |
| Walk from your address to a stop | **No** (handled by AZ3/OSRM, not the engine) |

**Transfer count** = number of transit legs minus 1.

```
1 transit leg  → 0 transfers (direct)
2 transit legs → 1 transfer
3 transit legs → 2 transfers
```

### How does the engine pick where to transfer?

It does **not** use a fixed list of "transfer hubs."

It tries **every possibility**:
- Every stop you can reach
- Every route through that stop
- Every trip you can catch (respecting schedules and the 2-minute buffer)

The **best journey** is whichever combination gets you to the destination **earliest**.

```mermaid
flowchart TD
    A[You arrive at Stop X at 09:00] --> B{What routes pass Stop X?}
    B --> C[Route 51]
    B --> D[Route 52]
    B --> E[BART Yellow]
    C --> F[Try boarding next trip on each]
    D --> F
    E --> F
    F --> G[Pick whichever gets to destination soonest]
```

### Walking inside the engine vs walking in AZ3

```mermaid
flowchart TB
    subgraph ENGINE["RAPTOR engine handles"]
        E1[Walk between GTFS stops<br/>within 800 m]
        E2[Precomputed footpaths]
    end

    subgraph AZ3["AZ3 Node backend handles"]
        A1[Walk from your home address to nearest stop]
        A2[Walk from stop to your destination address]
        A3[Uses OSRM for real street paths]
    end

    HOME[Your address] -->|OSRM| NEAR[Nearest stop]
    NEAR --> ENGINE
    ENGINE --> FAR[Destination stop]
    FAR -->|OSRM| DEST[Your destination address]
```

---

## Part 7 — How AZ3 uses the engine

The engine only knows **stop to stop**. AZ3 adds the address layer.

```mermaid
sequenceDiagram
    participant User
    participant AZ3 as AZ3 Node backend
    participant Raptor as RAPTOR engine (port 5003)

    User->>AZ3: Search from home to work at 8:30 AM
    AZ3->>AZ3: Find 3 nearest stops to home (OSRM)
    AZ3->>AZ3: Find 3 nearest stops to work (OSRM)
    Note over AZ3: 3×3 = up to 9 stop pairs

    loop Each stop pair
        AZ3->>Raptor: POST /api/az3/search
        Raptor->>Raptor: query_range(origin_stop, dest_stop, time)
        Raptor-->>AZ3: Journeys with legs
    end

    AZ3->>AZ3: Merge, dedupe, rank results
    AZ3-->>User: Show route options on map
```

**What the engine receives per call:**

```json
{
  "source_stop_id": "BART:80011",
  "target_stop_id": "VTA:67890",
  "departure_time": "08:30:00",
  "window_before_sec": 3600,
  "window_after_sec": 3600
}
```

**What the engine returns:**

```json
{
  "journeys": [
    {
      "arrival_time": 35400,
      "num_transfers": 1,
      "legs": [
        { "type": "walk", "from_stop_id": "...", "to_stop_id": "...", "departure_time": 30600, "arrival_time": 30780 },
        { "type": "transit", "route_name": "51", "trip_id": "AC:123", "from_stop_id": "...", "to_stop_id": "...", "departure_time": 30780, "arrival_time": 33000 }
      ]
    }
  ]
}
```

---

## Part 8 — Complete picture: from files to answer

```mermaid
flowchart TB
    subgraph LOAD["1. LOAD (once at startup)"]
        F1[stops.txt] --> SD[stops_dict]
        F2[trips.txt + stop_times.txt] --> TD[trips_dict]
        F3[routes.txt] --> RD[routes_dict]
        SD --> FP[Compute footpaths<br/>stops within 800m]
        TD --> BR[Build RAPTOR routes<br/>group by stop pattern]
        BR --> RD
        SD --> IDX[Build indexes]
        RD --> IDX
        TD --> IDX
    end

    subgraph SEARCH["2. SEARCH (each user query)"]
        Q[Origin stop + Dest stop + Time] --> WIN[Set time window]
        WIN --> DEP[Collect departure times]
        DEP --> R0[Round 0: start + walk neighbors]
        R0 --> R1[Round 1: ride + walk]
        R1 --> R2[Round 2: transfer + walk]
        R2 --> R3[Round 3: 2nd transfer]
        R3 --> HARVEST[Collect journeys reaching destination]
        HARVEST --> PATH[Rebuild path as legs]
        PATH --> RES[Return JSON journeys]
    end

    IDX --> SEARCH
```

---

## Quick glossary

| Word | Simple meaning |
|------|----------------|
| **Stop** | A bus/train station point in GTFS |
| **Trip** | One scheduled run of a vehicle (e.g. "8:00 AM departure") |
| **Route** | A fixed path of stops + all trips that follow that path |
| **Round** | One step of the algorithm = at most one new vehicle ride |
| **Transfer** | Getting off one vehicle and boarding another |
| **Footpath** | Precomputed walk link between two nearby stops |
| **Leg** | One piece of a journey (either a walk or a transit ride) |
| **Label / arrival time** | The earliest time the algorithm knows you can be at a stop |

---

## Summary — the three things to remember

### 1. Data storage

```
stops_dict   →  every stop + who you can walk to
trips_dict   →  every vehicle run + schedule at each stop
routes_dict  →  every line pattern + which trips use it
+ 3 indexes  →  fast "what can I catch here?" lookups
```

### 2. How search traverses data

```
Start at origin
  → walk to nearby stops (footpaths)
  → board earliest possible trip (index lookup)
  → ride along route, get off at useful stops
  → walk again if needed
  → repeat for up to 2 transfers
  → stop when destination is reached
```

### 3. What you get back

A list of **journeys**, each made of **legs** (walk + transit + walk + transit...), with exact times and which trips to take.

---

*Updated: 2026-06-12 — AZ3 backend: `raptor-backend/raptor_engine.py`*

---

## Running and deploying

### Locally

```bash
py -3.12 -m venv backend/.venv            # once (python3.12 on macOS/Linux)
backend/.venv/Scripts/pip install -r backend/requirements.lock   # backend/.venv/bin/pip elsewhere
npm --prefix Frontend ci                   # once, for the map page
```

Copy `backend/.env.example` to `backend/.env` and fill it in (and `Frontend/.env.example` to
`Frontend/.env`). Then:

```bash
npm run dev:backend      # the engine on 127.0.0.1:5004
npm run dev:frontend     # the map page on :5174
npm test                 # backend tests (backend/tests)
npm run lint             # map page lint
```

`requirements.txt` lists the direct dependencies; `requirements.lock` holds the exact versions
production runs. Change the first, refresh the second from a working venv (`pip freeze`), and
commit both.

### Deploying

Raptor runs on its own droplet, behind nginx at `raptor.az3tech.com`. Release from `origin/main`:

```bash
npm run release              # checks, build, pack, tag, upload, go live, health check
npm run release -- --status  # what is live
npm run release -- --rollback
npm run release -- --logs
npm run release -- --dry-run # everything except tag, upload and deploy
```

The release tool is this repo's own `scripts/release/` and needs no other repo. It runs the tests and lint, builds the map page with the server's own settings, packs the
engine and the page, and on the server (`scripts/release/server.sh`, uploaded as `~/deploy/raptor.sh`): unpacks into
`~/raptor/releases/<id>`, builds or reuses the Python environment for the release's lock file,
moves `~/raptor/current`, restarts the `raptor` service and waits for `/health` to report the
data loaded, rolling back if it does not.

Production settings live only on the server (`~/raptor/shared/.env`, and `frontend.env` for the
map page) and differ from local ones; a release never ships or overwrites them. Never `git pull`,
`pip install` or build on the server.
