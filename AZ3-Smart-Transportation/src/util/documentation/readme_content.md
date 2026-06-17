# AZ3 Smart Transportation

**AZ3 Smart Transportation** is a state-of-the-art logistics and transportation management platform designed to
streamline complex routing, user management, and real-time transit operations. This system connects administrators,
drivers, and riders through a unified, high-performance architecture.

This project solves the challenge of managing dynamic transportation networks by providing real-time route optimization,
seamless dispatching, and robust data analytics. It is built for scalability and is currently in production use.

---

## Project Overview

The AZ3 Smart Transportation ecosystem is composed of three primary interfaces:

1. **Admin Panel (Web)**: For dispatchers and system administrators to monitor fleets, manage users, and analyze system
   performance.
2. **Core Server (Backend)**: The central brain of the operation, handling business logic, API routing, and data
   processing.
3. **Mobile App (iOS)**: A native application for end-users (riders) to book trips, view schedules, and track vehicles.

---

## Tech Stack Overview

<p align="left">
  <a href="https://skillicons.dev">
    <img src="https://skillicons.dev/icons?i=react,vite,nodejs,ts,postgres,redis,swift,docker,git,github&theme=dark" />
  </a>
</p>

### Routing & Mapping

<div className="icon-row">
  <img src="/src/assets/icons/google-maps.png" height="50" alt="Google Maps" title="Google Maps" />
  <img src="/src/assets/icons/osrm.png" height="50" alt="OSRM" title="OSRM" />
  <img src="/src/assets/icons/mapbox.png" height="50" alt="Mapbox" title="Mapbox" />
</div>


Our technology stack was carefully selected to prioritize **performance**, **scalability**, and **developer experience
**.

| Component          | Technology                        | Role                                                       |
|:-------------------|:----------------------------------|:-----------------------------------------------------------|
| **Frontend**       | Vite + React                      | High-performance Admin Dashboard                           |
| **Backend**        | Node.js + TypeScript              | Core API and Business Logic                                |
| **Primary DB**     | PostgreSQL                        | Relational Data Storage (Users, Trips)                     |
| **Route DB**       | Neo4j (Graph Database)            | Graph-Based Route Searching & Optimization                 |
| **Cache/Keys**     | KeyDB                             | High-speed Caching & Key Storage                           |
| **Mobile iOS**     | Swift                             | Native iOS User Experience                                 |
| **Infrastructure** | DigitalOcean                      | Cloud Hosting & Deployment                                 |
| **Routing**        | OSRM (Docker — Driving & Walking) | Street-Level Routing, Distance & Walk Duration Calculation |

---

## Transit Data & Agency Integration <img src="/src/assets/icons/agency.png" width="30" align="center" />

A core strength of AZ3 is its ability to ingest, normalize, and route across heterogeneous transit data sources. The
platform seamlessly merges public transit feeds with proprietary fleet data, enabling a unified, multi-agency routing
experience.

### GTFS Data Integration

The system is built on the **General Transit Feed Specification (GTFS)**, the global standard for public transportation
schedules and geographic information.

- **Ingestion**: Our backend proactively consumes static GTFS feeds (routes, stops, trips, stop_times, calendar, shapes)
  from agency publishers.
- **Processing**: This data is parsed, normalized, and stored in our **PostgreSQL** cluster for relational consistency,
  while route topologies are projected into our **Neo4j Graph Database** as traversable graph structures.
- **Why GTFS?**: It allows us to interoperate with virtually any public transit agency worldwide without custom
  adapters, ensuring maximum coverage and extensibility.

### 511 & Non-511 Agency Support

Real-world transit networks are a mix of public standards and private fleets. We support both:

1. **511 Agencies**: Standardized agencies whose data is aggregated via 511 regional systems (e.g., the Bay Area's 511
   API).
2. **Non-511 Agencies**: Private shuttles, specialized transit providers, or small municipalities that do not publish
   public GTFS feeds.
    - **Admin Upload**: Operations teams can upload custom route data via the Admin Panel.
    - **Validation**: This data passes through strict validation logic to ensure it conforms to our internal graph
      standards before being projected into the live graph.

---

## Frontend – Admin Panel <img src="/src/assets/icons/dashboard.svg" width="30" align="center" />

The Admin Panel is built using **Vite + React**, serving as the central command center for dispatchers and system
administrators.

### Why Vite?

We chose Vite over traditional bundlers (like Webpack) for its superior performance and developer experience.

- **Instant Server Start**: Vite uses native ES modules to serve code instantly, regardless of the app's size.
- **Hot Module Replacement (HMR)**: Changes are reflected in the browser almost immediately, significantly speeding up
  the development loop.
- **Modern Tooling**: It provides a lean, modern build pipeline that produces highly optimized static assets for
  production.

**Responsibilities:**

- Visualizing real-time fleet positions and active trip status.
- Managing patron accounts, driver schedules, and system configurations.
- Communicating with the backend via RESTful APIs to fetch and update system state.
- Providing trip search debugging tools for operations teams.

### Routing Visualization

The Admin Panel integrates dynamic maps to visualize routes.

- **Mapbox Integration**: Utilizes **Mapbox GL JS** for high-performance vector map rendering.
- **Routing Layer**: Displays complex route polylines fetched from our OSRM backend directly on top of Mapbox tiles.
- **Frontend-Backend Flow**: When an admin views a route, the Frontend queries the Node.js API → Node.js queries the
  OSRM Docker Service → Response is sent back to Frontend for rendering on the Mapbox layer.

---

## Backend – Core Server

The server is engineered using **Node.js** with **TypeScript**, forming the backbone of all business operations, API
routing, and data orchestration.

### Why Node.js & TypeScript?

- **Node.js**: Its event-driven, non-blocking I/O model is ideal for real-time applications that handle concurrent
  connections, such as tracking live vehicle updates and processing simultaneous trip search requests.
- **TypeScript**: We strictly use TypeScript to ensure type safety across our large codebase. This drastically reduces
  runtime errors, improves code maintainability through self-documentation, and enhances specialized tooling support (
  autocompletion, refactoring) compared to plain JavaScript.

**Responsibilities:**

- **API Gateway**: Serves endpoints for both the Admin Panel and the iOS App.
- **Business Logic**: Executes complex algorithms for ride matching, trip scoring, and fare calculation.
- **Integrations**: Manages connections to third-party services (APNS for push notifications, etc.).
- **Routing Proxy**: Acts as the intermediary for OSRM queries (driving & walking profiles).

### Routing Engine: OSRM (Dockerized — Dual Profile)

For detailed street-level routing, distance validation, and pedestrian walk-time estimation, the backend leverages **two
dedicated OSRM (Open Source Routing Machine)** instances running in separate Docker containers.

- **Dual OSRM Deployment**:
    - **Driving Profile** (`osrm-driving`): Used for calculating vehicle route distances and durations between stops.
      This provides the basis for trip time estimates and direct-distance calculations.
    - **Walking Profile** (`osrm-walking`): Used for calculating **walk durations between agency nodes** that are
      grouped under the same system node in PostgreSQL. These walk durations determine realistic transfer times and
      origin/destination walking estimates for riders.
- **Walk Duration Cross-Matrix**: During the graph synchronization process, the system computes a full **cross-matrix of
  walking durations** between every pair of agency nodes that share the same system node cluster. The computed durations
  are stored directly as `walk_duration` properties on `WALK` relationship edges in Neo4j. If a `WALK` edge exists
  between two agency nodes, it carries the OSRM-calculated walk duration in seconds.
- **Coordinate Snapping**: Before calling OSRM, coordinates are **snapped via Nominatim reverse-geocode** to ensure
  accuracy against the road/pedestrian network.
- **Fallback Strategy**: If the OSRM walking service is unavailable, the system falls back to a crow-fly distance
  calculation divided by the standard walking speed constant (`1.34 m/s`) to ensure uninterrupted operation. The final
  walk duration is always the **maximum** of the OSRM result and the crow-fly fallback, preventing underestimates.
- **Why OSRM?**:
    - **Granular Control**: Ability to customize routing profiles for specific vehicle types and pedestrian movement.
    - **Cost Efficiency**: Handles high-volume requests without external API costs.
- **Independence**: By containerizing OSRM, the routing engine is decoupled from the main application logic, allowing
  independent updates and scaling.

---

## Databases & Data Architecture

To ensure optimal performance for different data types, we utilize a **polyglot persistence architecture** involving
three distinct databases, each purpose-built for its workload.

### 1. PostgreSQL (Primary Relational Database)

- **Role**: Stores the core application data, including User Profiles, Trip Histories, Billing Information, Route
  Definitions, Agency Accounts, System Node clusters, and Configuration Logs.
- **Why it was chosen**: PostgreSQL is the industry standard for relational data. It ensures **ACID compliance** (
  Atomicity, Consistency, Isolation, Durability), which is critical for transactional data like payments and reliable
  user record keeping.
- **Relationship to Graph**: PostgreSQL serves as the **source of truth** for all trip, route, stop, and system node
  data. During graph synchronization, the relevant relational data (agency nodes, trip schedules, stop sequences) is
  projected into Neo4j as a traversable graph topology. System node clustering logic and agency node metadata live
  exclusively in PostgreSQL.

### 2. Neo4j (Graph Database)

- **Role**: Dedicated exclusively to **high-performance route searching**, network traversal, and pathfinding across the
  entire multi-agency transit network.
- **Graph Contents**: Neo4j stores only **agency nodes** as graph nodes, connected by three relationship types: `WALK` (
  pedestrian transfers), `DRIVE` (transit legs), and `PATTERN` (route pattern edges). This lean schema maximizes
  traversal speed by keeping the graph focused purely on the data needed for pathfinding.
- **Why it was chosen**: Transportation networks are inherently graph-like (nodes = stops, edges = transit legs and
  walkable connections). Neo4j allows us to traverse these connections in milliseconds using native graph algorithms and
  **Cypher Quantified Path Patterns (QPP)** — orders of magnitude faster than equivalent recursive SQL `JOIN`
  operations.
- **Cypher QPP**: Our queries leverage Neo4j's advanced quantified path pattern syntax for variable-length path matching
  with inline predicates, enabling single-query multi-hop route discovery.

### 3. KeyDB

- **Role**: Used for **storing keys**, session management, and ephemeral data.
- **Why it was chosen**: KeyDB is a high-performance fork of Redis. It offers multithreading, making it significantly
  faster than standard Redis implementations. We use it to store active session tokens, frequently accessed
  configuration keys, and transient trip search caches — reducing the load on the primary database and ensuring
  sub-millisecond data retrieval.

---

## Routing & Search Architecture <img src="/src/assets/icons/routes.png" width="30" align="center" />

The core differentiator of AZ3 Smart Transportation is how it calculates the optimal path through a massive web of
stops, schedules, and multi-agency connections. This section provides a deep dive into the graph-powered routing engine
that makes real-time trip search possible.

### Backend Routing (Graph Database) <img src="/src/assets/icons/nodes.png" width="25" align="center" />

While PostgreSQL holds the authoritative relational data, the **Neo4j Graph Database** understands the *network
topology* — how stops are connected, which routes serve them, and how riders can walk between nearby stops to transfer
between agencies.

#### Graph Schema

The transit network is modeled as a lean, high-performance property graph. Neo4j contains a **single node type** —
`agency_nodes` — connected by three distinct relationship types. This minimalist schema is intentional: it keeps the
graph focused purely on traversal data, maximizing query speed for real-time pathfinding.

**Node Type:**

| Label          | Key Property               | Description                                                                                                                                                                                                                                                                                                  |
|:---------------|:---------------------------|:-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `agency_nodes` | `agency_node_id` (integer) | Individual transit stops, stations, or platforms from transit agencies. This is the sole node type in the graph and the primary traversal unit. Each agency node maps 1:1 to an agency node record in PostgreSQL, which holds the full metadata (latitude, longitude, type, name, system parent node, etc.). |

**Relationship Types:**

| Relationship | Direction  | From → To                       | Key Properties                                                                                                                                                                                                                                                                                                                  |
|:-------------|:-----------|:--------------------------------|:--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `WALK`       | Undirected | `agency_nodes` ↔ `agency_nodes` | `walk_duration` — Walking time **in seconds** between two nearby agency nodes, computed via the deployed OSRM walking instance. A `WALK` edge only exists between agency nodes that share the same system node cluster in PostgreSQL and are within walkable distance.                                                          |
| `DRIVE`      | Directed   | `agency_nodes` → `agency_nodes` | `trip_id`, `pattern_id`, `route_id`, `account_id`, `departure_time` (datetime), `arrival_time` (datetime), `rank` (stop sequence position), `trip_date`, `rider_transit_time`, `stop_penalty`, `confirmed_stop`. Each `DRIVE` edge represents one leg of a vehicle's journey between two consecutive stops on a scheduled trip. |
| `PATTERN`    | Directed   | `agency_nodes` → `agency_nodes` | `pattern_id` (MD5 hash), `rank`, `route_id`. Represents the route pattern topology — the ordered sequence of agency nodes that a route follows, independent of any specific trip or departure time. Used for **backward reachability pre-computation** to prune the search space before executing full traversals.              |

**Neo4j Indexes & Constraints:**

The graph is optimized with targeted indexes for fast lookups during traversal:

- **Unique constraint** on `agency_nodes.agency_node_id` — ensures no duplicate nodes.
- **Composite indexes** on `DRIVE(departure_time)`, `DRIVE(trip_id)`, `DRIVE(pattern_id)`,
  `DRIVE(pattern_id, departure_time)`, `DRIVE(trip_id, rank)` — accelerates time-window filtering and trip-following
  traversals.
- **Indexes** on `PATTERN(pattern_id)`, `PATTERN(pattern_id, rank)`, `PATTERN(route_id)` — speeds up backward
  reachability pre-computation.

#### Walk Duration Calculation (OSRM-Powered)

A critical component of accurate routing is knowing how long it takes a rider to **walk between nearby transit stops** —
for example, when transferring between two buses that stop at different agency nodes within the same intersection or
transit center.

During the **graph synchronization** process, the system:

1. Identifies all agency nodes belonging to the same **system node cluster** (a PostgreSQL-level grouping of
   geographically proximate stops).
2. Computes a full **cross-matrix of walking durations** between every pair of agency nodes in that cluster using the
   dedicated **OSRM walking instance** (`osrm-walking` in Docker).
3. Stores these walking times directly as `walk_duration` properties on the `WALK` relationship edges in Neo4j (in
   seconds).
4. **Fallback**: If OSRM returns an error or is unreachable for a given pair, the system computes a crow-fly distance
   divided by the walking speed constant (`1.34 m/s`). The final stored value is always
   `max(OSRM duration, crow-fly fallback)` to prevent underestimates.

This OSRM-powered walk calculation ensures that transfer times between agencies and stops are **street-network-aware** —
accounting for actual sidewalks, crosswalks, and pedestrian paths rather than naive straight-line distance. The walk
duration on each `WALK` edge is directly consumed by the Cypher search queries when computing transfer feasibility and
total trip time.

#### System Node Clustering (PostgreSQL)

While system nodes do not exist in the Neo4j graph, they play a vital role in the **PostgreSQL data layer** as a
clustering mechanism. System nodes group geographically proximate agency nodes into logical stops, which determines:

- **Which agency nodes get `WALK` edges** between them in Neo4j (only nodes sharing the same system node cluster).
- **Pattern hashing** — the ordered sequence of system node IDs forms the basis for route pattern identification.

The clustering algorithm is a multi-pass process:

1. **Station Priority**: Station-type agency nodes receive priority grouping — their children (PLATFORM, ENTRANCE/EXIT,
   GENERIC) are co-located automatically.
2. **Name-Based Grouping**: Stops sharing the same normalized name within 250m geodesic distance are clustered together.
3. **Proximity Clustering**: Remaining orphan stops within 500m geodesic AND 150m OSRM walking distance are merged.
4. **Centroid Calculation**: System node coordinates are computed as the centroid of all member agency nodes.
5. **Existing Cluster Reuse**: If an existing system node is within 500m, new agency nodes attach to it rather than
   spawning a new cluster.

#### Pattern Identification

Routes are deduplicated into **patterns** using MD5 hashing of the ordered system node ID sequence (from PostgreSQL).
Trips following the same physical path through the same system nodes (regardless of departure time) share a single
`pattern_id`. Both forward and reverse hashes are checked to correctly handle bidirectional routes — if a trip's stop
sequence is the reverse of an existing pattern, it merges into that pattern rather than creating a duplicate.

The `pattern_id` is stored on both `PATTERN` relationships (for pre-computation) and `DRIVE` relationships (for
filtering during traversal).

#### Graph Synchronization Pipeline

The full sync pipeline that keeps Neo4j in lockstep with PostgreSQL runs on a scheduled basis, projecting the current
day's transit data into the graph:

1. **Setup Indexes** — Creates or verifies all Neo4j constraints and indexes.
2. **Clear Existing Data** — Batch-deletes all existing relationships (`DRIVE`, `WALK`, `PATTERN`) and nodes (
   `agency_nodes`) for a clean slate.
3. **Create `agency_nodes`** — Inserts all agency nodes (excluding ENTRANCE/EXIT types) into Neo4j using `MERGE`
   operations.
4. **Compute WALK Cross-Matrix** — For each system node cluster in PostgreSQL, calculates the walking duration between
   every pair of member agency nodes via the OSRM walking instance. Dense clusters (> 5 agency nodes) are processed
   sequentially with high API concurrency; sparse clusters are processed in parallel.
5. **Create `WALK` Relationships** — Inserts the computed walk durations as undirected `WALK` edges between agency node
   pairs.
6. **Create `DRIVE` Relationships** — Queries PostgreSQL for all trip nodes active on the current day (based on calendar
   service dates), computes arrival/departure timestamps with day-boundary handling, and creates directed `DRIVE` edges
   between consecutive stops.
7. **Extract Patterns & Create `PATTERN` Relationships** — Computes MD5 pattern hashes for all current-day trips,
   deduplicates forward/reverse patterns, and creates `PATTERN` edges between agency nodes.
8. **Stamp `pattern_id` on `DRIVE` Relationships** — Assigns the computed `pattern_id` to every `DRIVE` edge, enabling
   fast pattern-based filtering during search queries.

---

## Deployment & Infrastructure

The entire backend infrastructure is hosted on **DigitalOcean**, engineered for low latency and operational simplicity.

- **Consolidated Environment**: The Node.js server, PostgreSQL, Neo4j Graph Database, KeyDB, and both OSRM Docker
  containers (driving + walking) are hosted within the same environment/VPC.
- **Why DigitalOcean**: It offers a balance of simplicity, performance, and predictable pricing ideal for a production
  transit platform.
- **Performance Benefits**: Hosting all services in close proximity (same datacenter region) minimizes network latency.
  Communication between the API server and the databases is virtually instantaneous, which is crucial for real-time
  operations like ride dispatching and live graph queries.
- **Scalability**: The infrastructure allows us to scale individual components (e.g., resizing the database droplet,
  adding OSRM replicas) as traffic grows without architectural overhauls.

---

## iOS Mobile App

The rider-facing mobile application is developed natively using **Swift**, delivering a seamless and responsive
experience for booking trips and tracking transit in real time.

- **Why Swift**: Native development allows us to fully leverage the iOS ecosystem, resulting in a smoother, more
  responsive user interface compared to cross-platform frameworks. It creates a "premium" feel that users expect from a
  daily-use transit app.
- **App Store**: The application is fully polished and published on the Apple App Store, serving real users daily.

### Mapping & Navigation <img src="/src/assets/icons/map.png" width="25" align="center" />

The iOS app utilizes the **Google Maps SDK** for customer-facing maps.

- **Role**: Visualizing the user's current location, trip path, and nearby stops.
- **Why Google Maps?**: For the end-user, familiarity is key. Google Maps offers the most reliable, recognizable, and
  user-friendly mapping experience on mobile devices.
- **Architecture Separation**: Note that while the iOS app *displays* the map using Google, the *actual route logic* (
  which bus to take, where to transfer) comes entirely from our Backend Graph Engine powered by Neo4j.

---

## End-to-End System Flow

How a schedule update becomes a ride — the complete data journey:

1. **Ingestion**: GTFS data is pulled from 511 APIs or uploaded by Admins (Non-511) → Parsed and stored into *
   *PostgreSQL**.
2. **Graph Sync**: Agency nodes and trip schedules are projected into the **Neo4j Graph Database**. WALK durations are
   computed between co-located agency nodes via the **OSRM walking** instance. Route patterns are extracted and indexed.
3. **Request**: A Rider opens the **iOS App** and requests a trip with origin, destination, and departure time.
4. **Node Resolution**: The **Node.js** server identifies the nearest Primary, Station, and Hub nodes to the rider's
   origin and destination using geodesic distance and OSRM.
5. **Graph Search**: The server executes multi-depth, multi-transfer Cypher queries against **Neo4j** — searching
   Direct, 1-Transfer, and 2-Transfer routes across all agencies in parallel.
6. **Enrichment**: Trip details are fetched from **PostgreSQL** — including full stop sequences, agency accounts, and
   route metadata.
7. **Execution**: The trip is booked, stored in **PostgreSQL**, and confirmed to the user via push notification (APNS).
8. **Monitoring**: Dispatchers watch the active trip on the **Admin Panel**. The visualization data is fetched from the
   **Backend**, which retrieves the exact path from the **OSRM Docker Container**.

> **In Summary:** AZ3 Smart Transportation is a cohesive, engineered system. By choosing the right tool for each job —
> Neo4j for graph-powered routing, OSRM for street-network-aware walking & driving distances, KeyDB for speed, and
> TypeScript for reliability — we have built a platform that is robust, maintainable, and ready for the future of smart
> transit.

---

## Graph Search Algorithms

The core of our routing engine is the `RiderDriverRouteMatchingStrategy` — a sophisticated, multi-layered search
algorithm that finds the best possible trips by combining graph traversal with intelligent pre-computation, cascading
depth strategies, and parallel execution. This section provides a comprehensive technical breakdown of every stage.

### Node Identification & Classification

Before any graph search begins, the system must identify the most relevant transit nodes relative to the rider's origin
and destination. This is a critical pre-processing step that determines which entry and exit points are used for the
graph traversal.

For both the **origin** and **destination**, the system resolves three categories of nodes:

- **Primary Nodes**: The physically closest agency stops to the rider's coordinates. These are found by searching for
  the nearest `STOP(AZ3)`, `STOP(AGENCY)`, or `STATION` node types using an expanding radius search (starting at 1 mile,
  expanding up to 10 miles). OSRM walking distance is used for precision.
- **Station Nodes**: The nearest nodes of type `STATION` specifically — parent-level transit stations that typically
  serve as multi-route connectors (e.g., a train station or major bus terminal). Station nodes may coincide with the
  Primary node, in which case the system detects this overlap and avoids redundant searches.
- **Hub Nodes**: High-priority transit hubs identified by `nodeTemplate.priority = 1` in the system configuration. Hub
  nodes are searched within a configurable radius (`systemHubDistance`). These represent the highest-traffic connectors
  in the network — central bus terminals, intermodal facilities, etc.

The system employs an **equality detection engine** to determine which of these resolved nodes are identical. If, for
example, the origin's Primary node, Station node, and Hub node all resolve to the same physical stop, the algorithm
recognizes this overlap and intelligently skips redundant search depth combinations to avoid duplicate results.

### Search Depth Strategy

The search operates across **six depth levels** (Depth 0–5), each targeting a different combination of the resolved
origin and destination node categories. This ensures maximum coverage — from broad hub-to-hub connections down to the
most granular stop-to-stop routes.

| Depth        | Origin Node | Destination Node | Description                                                                                                                                                                |
|:-------------|:------------|:-----------------|:---------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Depth 0**  | Hub         | Hub              | **Hub-to-Hub**: Searches for direct or connected trips between the highest-traffic transit hubs. Broadest coverage, most likely to find long-distance inter-agency routes. |
| **Depth 1A** | Hub         | Station          | **Hub-to-Station**: Connects a major hub to a destination-area station.                                                                                                    |
| **Depth 1B** | Station     | Hub              | **Station-to-Hub**: Connects an origin-area station to a destination hub.                                                                                                  |
| **Depth 2**  | Station     | Station          | **Station-to-Station**: Searches between standard transit stations — good for mid-range cross-agency trips.                                                                |
| **Depth 3**  | Primary     | Primary          | **Primary-to-Primary**: The most granular search, using the rider's absolute closest stops. Best for nearby, local trips.                                                  |
| **Depth 4A** | Primary     | Hub              | **Primary-to-Hub**: Connects the rider's closest origin stop to a destination-area hub.                                                                                    |
| **Depth 4B** | Hub         | Primary          | **Hub-to-Primary**: Connects an origin hub to the rider's closest destination stop.                                                                                        |
| **Depth 5A** | Primary     | Station          | **Primary-to-Station**: Connects the rider's closest origin stop to a destination-area station.                                                                            |
| **Depth 5B** | Station     | Primary          | **Station-to-Primary**: Connects an origin station to the rider's closest destination stop.                                                                                |

#### Smart Depth Pruning (Logic Engine)

Not all depth combinations need to be searched. The system's **Logic Engine** pre-computes equality flags between all
resolved nodes and determines which depth/sub-route combinations are **non-redundant**. For example:

- If `originHub === originStation === originPrimary`, depths 0, 1, and 2 are redundant with depth 3 — only depth 3 is
  searched.
- If `originHub === originStation` but `primaryOrigin` is different, depth 2 is skipped (it would duplicate depth 0) but
  depths 3, 4, and 5 are all searched.

This pruning can reduce the total number of Neo4j queries by up to **60–70%** in dense urban networks where many node
types resolve to the same physical stop.

#### Cascading Search (iOS vs. Admin)

The search strategy differs by client type:

- **iOS (Mobile)**: Searches from the **highest depth down to 0**, stopping as soon as ANY depth yields results. This
  prioritizes speed — the broadest (hub-to-hub) searches are tried first, and if they produce trips, more granular
  depths are skipped entirely.
- **Admin (Web)**: Searches only the **specific depth** selected by the dispatcher. This gives operations teams
  fine-grained control for debugging and analysis.

### Route Search Strategies (Transfer Types)

At each depth level, the algorithm searches for three types of routes in sequence. Each route type maps to increasingly
complex graph traversals using **Cypher Quantified Path Patterns (QPP)**. All transfer types at a given depth run in *
*parallel** for maximum throughput.

#### 1. Direct Paths — No Transfers (Primary Classification)

The simplest route: a single vehicle carries the rider from origin to destination on one trip, with no transfers
required.

**Graph Traversal Pattern:**

```
Origin Agency Node -[WALK]{0,1}- (entry) -[DRIVE]-> ... -[DRIVE]-> (exit) -[WALK]{0,1}- Destination Agency Node
```

- The rider may **optionally walk** (0 or 1 `WALK` hops) from the origin agency node to a nearby sibling node to board
  the vehicle. The walk duration is read directly from the `WALK` edge's `walk_duration` property.
- The vehicle then follows a chain of `DRIVE` relationships (same `trip_id`, increasing `rank`) to the destination area.
- The rider may **optionally walk** again from the alighting stop to the destination agency node.
- **Pre-computation Pruning**: Before the forward search, the system executes a backward reachability query from the
  destination — walking 0–1 `WALK` hops backward, then collecting all `DRIVE` edges arriving at those nodes. The
  `pattern_id` values from those edges form the `validLastPatterns` set. Only trips matching these patterns are explored
  in the forward search, **dramatically reducing the search space**.

#### 2. One-Transfer Routes — 1 Transfer (Secondary Classification)

A two-leg trip where the rider boards one vehicle, walks to a transfer point, and boards a second vehicle.

**Graph Traversal Pattern:**

```
Origin -[WALK]{0,1}- (entry) -[DRIVE*]-> (preTransfer) -[WALK]{1,1}- (postTransfer) -[DRIVE*]-> (exit) -[WALK]{0,1}- Destination
```

- **Leg 1**: The rider walks (optionally) to the first vehicle, rides to a transfer point.
- **Transfer**: Exactly one **mandatory `WALK` hop** — the rider physically walks between two agency nodes to transfer.
  The `walk_duration` from this `WALK` edge determines the minimum time before the rider can board the next vehicle.
- **Leg 2**: The rider boards a second vehicle (different `pattern_id`) and rides to the destination area, with an
  optional final walk.
- **Time Constraints**: Leg 2's departure must occur **after** Leg 1's arrival plus the walk transfer duration, and *
  *before** Leg 1's arrival plus the configurable `maxTransferWaitTime`.
- **Pre-computation**: Two-layer backward reachability — `validLastPatterns` (patterns reaching the destination) and
  `validFirstPatterns` (patterns that reach the entry points of leg-2 via a WALK hop).

#### 3. Two-Transfer Routes — 2 Transfers (Tertiary Classification)

The most complex route type: three legs connected by two mandatory walk transfers. Reserved for long-distance,
cross-network trips.

**Graph Traversal Pattern:**

```
Origin -[WALK]{0,1}- (entry) -[DRIVE*]-> (preTransfer1) -[WALK]{1,1}- (postTransfer1) -[DRIVE*]-> (preTransfer2) -[WALK]{1,1}- (postTransfer2) -[DRIVE*]-> (exit) -[WALK]{0,1}- Destination
```

- **Leg 1**: Ride from origin to the first transfer point.
- **Transfer 1**: Walk to the second vehicle's boarding stop (walk duration from the `WALK` edge).
- **Leg 2**: Ride to the second transfer point (different `pattern_id` than Leg 1).
- **Transfer 2**: Walk to the third vehicle's boarding stop.
- **Leg 3**: Ride to the destination (different `pattern_id` than Legs 1 and 2).
- **Pre-computation**: Three-layer backward reachability — `validLastPatterns`, `validMiddlePatterns`, and entry points
  for the first leg.
- **Restriction**: Two-transfer searches are only executed at **Depth 3 or higher** (Primary-to-Primary and mixed) to
  avoid excessive computation on broad hub-level searches.

### Flexible Trips (Single-Trip Sync)

For areas with less fixed-route coverage, the system supports **Flexible Trips** — on-demand or zone-based routes that
don't follow a fixed schedule. These are typically private shuttles, paratransit services, or small municipal operators
that create trips dynamically.

#### How Flexible Trips Differ

Unlike fixed-route trips that are synced in bulk during the daily graph synchronization, flexible trips are synced to
Neo4j **individually** via the **Single-Trip Sync** pipeline. This allows new flexible trips to be added to the live
graph in real-time without triggering a full graph rebuild.

#### Single-Trip Sync Pipeline

When a flexible trip is created or updated, the following steps execute:

1. **Create `DRIVE` Relationships**: The trip's stop sequence is read from PostgreSQL (including computed
   arrival/departure timestamps with day-boundary handling). Directed `DRIVE` edges are created between each consecutive
   pair of agency nodes in the trip's route.
2. **Pattern Resolution**: The system computes the MD5 hash of the trip's system node sequence (forward and reverse). It
   then queries Neo4j to check if a `PATTERN` with either hash already exists in the graph:
    - **Existing pattern found**: The trip inherits the existing `pattern_id`. No new `PATTERN` relationships are
      created — the trip simply reuses the established route topology.
    - **New pattern**: `PATTERN` relationships are created between consecutive agency nodes, and the new `pattern_id` is
      stored.
3. **Stamp `pattern_id`**: The resolved `pattern_id` is assigned to all `DRIVE` edges belonging to this trip, enabling
   it to be discovered by the same pre-computation pruning logic used for fixed-route searches.

#### Data Structure

A flexible trip in the graph has the **identical structure** to a fixed-route trip — the same `agency_nodes` connected
by `DRIVE` and `PATTERN` relationships with the same properties. The graph search algorithm treats them identically; it
does not distinguish between fixed and flexible trips during traversal. The only difference is **how** they enter the
graph (single-trip sync vs. bulk sync) and their scheduling semantics at the application layer.

This design means flexible trips are **automatically discoverable** by the same Direct, 1-Transfer, and 2-Transfer
search queries that find fixed-route trips. A rider's trip result might seamlessly combine a fixed-route bus leg with a
flexible shuttle leg, all resolved in a single graph traversal.

### Data Structure

The relationship between a Trip, its Nodes, and Stops is critical for accurate display and tracking. Each trip returned
by the graph engine is enriched with full stop-sequence data from PostgreSQL — including arrival/departure times,
cumulative distances, capacity information, and agency account metadata.
