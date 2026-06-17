# AZ3 Smart Transportation

**AZ3 Smart Transportation** is a state-of-the-art logistics and transportation management platform designed to
streamline complex routing, user management, and real-time transit operations. This system connects administrators,
drivers, and riders through a unified, high-performance architecture.

This project solves the challenge of managing dynamic transportation networks by providing real-time route optimization,
seamless dispatching, and robust data analytics. It is built for scalability and is currently in production use.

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

<p align="left">
  <img src="./frontend-vite/src/assets/icons/google-maps.png" height="50" alt="Google Maps" title="Google Maps" style="margin-right: 20px" /> &nbsp;
  <img src="./frontend-vite/src/assets/icons/osrm.png" height="50" alt="OSRM" title="OSRM" style="margin-right: 20px" /> &nbsp;
  <img src="./frontend-vite/src/assets/icons/mapbox.png" height="50" alt="Mapbox" title="Mapbox" />
</p>


Our technology stack was carefully selected to prioritize **performance**, **scalability**, and **developer experience
**.

| Component          | Technology             | Role                                   |
|:-------------------|:-----------------------|:---------------------------------------|
| **Frontend**       | Vite + React           | High-performance Admin Dashboard       |
| **Backend**        | Node.js + TypeScript   | Core API and Business Logic            |
| **Primary DB**     | PostgreSQL             | Relational Data Storage (Users, Trips) |
| **Route DB**       | Graph Database (Neo4j) | Complex Route Searching & Optimization |
| **Cache/Keys**     | KeyDB                  | High-speed Caching & Key Storage       |
| **Mobile iOS**     | Swift                  | Native iOS User Experience             |
| **Infrastructure** | DigitalOcean           | Cloud Hosting & Deployment             |
| **Routing**        | OSRM (Docker)          | Detailed Street Routing & Distance     |

---

## Transit Data & Agency Integration

A core strength of AZ3 is its ability to ingest, normalize, and route across heterogeneous transit data sources.

### GTFS Data Integration

The system is built on the **General Transit Feed Specification (GTFS)**, the global standard for public transportation
schedules and geographic information.

- **Ingestion**: Our backend proactively consumes static GTFS feeds (routes, stops, trips, stop_times) from agency
  publishers.
- **Processing**: This data is parsed, normalized, and stored in our **PostgreSQL** cluster for relational consistency,
  while route topologies are projected into our **Graph Database**.
- **Why GTFS?**: It allows us to interoperate with virtually any public transit agency worldwide without custom
  adapters.

### 511 & Non-511 Agency Support

Real-world transit networks are a mix of public standards and private fleets. We support both:

1. **511 Agencies**: Standardized agencies whose data is aggregated via 511 regional systems.
2. **Non-511 Agencies**: Private shuttles, specialized transit providers, or small municipalities that do not publish
   public GTFS feeds.
    - **Admin Upload**: Operations teams can upload custom route data via the Admin Panel.
    - **Validation**: This data passes through strict validation logic to ensure it conforms to our internal graph
      standards before being live.

---

## Frontend – Admin Panel <img src="./frontend-vite/src/assets/icons/dashboard.svg" width="30" align="center" />

**Location:** `frontend-vite/`

The Admin Panel is built using **Vite**.

### Why Vite?

We chose Vite over traditional bundlers (like Webpack) for its superior performance and developer experience.

- **Instant Server Start**: Vite uses native ES modules to serve code instantly, regardless of the app's size.
- **Hot Module Replacement (HMR)**: Changes are reflected in the browser almost immediately, significantly speeding up
  the development loop.
- **Modern Tooling**: It provides a lean, modern build pipeline that produces highly optimized static assets for
  production.

**Responsibilities:**

- Visualizing real-time fleet positions.
- Managing patron accounts, driver schedules, and system configurations.
- Communicating with the backend via RESTful APIs to fetch and update system state.

### Routing Visualization

The Admin Panel integrates dynamic maps to visualize routes.

- **Mapbox Integration**: Utilizes **Mapbox GL JS** for high-performance vector map rendering.
- **Routing Layer**: Displays complex route poly-lines fetched from our OSRM backend directly on top of Mapbox tiles.
- **Frontend-Backend Flow**: When an admin views a route, the Frontend queries the Node.js API -> Node.js queries the
  OSRM Docker Service -> Response is sent back to Frontend for rendering on the Mapbox layer.

---

## Backend – Core Server

**Location:** `src/`

The server is engineered using **Node.js** with **TypeScript**.

### Why Node.js & TypeScript?

- **Node.js**: Its event-driven, non-blocking I/O model is ideal for real-time applications that handle concurrent
  connections, such as tracking live vehicle updates.
- **TypeScript**: We strictly use TypeScript to ensure type safety across our large codebase. This drastically reduces
  runtime errors, improves code maintainability through self-documentation, and enhances specialized tooling support (
  autocompletion, refactoring) compared to plain JavaScript.

**Responsibilities:**

- **API Gateway**: Serves endpoints for both the Admin Panel and the iOS App.
- **Business Logic**: Executes complex algorithms for ride matching and fare calculation.
- **Integrations**: Manages connections to third-party services (APNS for notifications, etc.).
- **Routing Proxy**: Acts as the intermediary for OSRM queries.

### Routing Engine: OSRM (Dockerized)

For detailed street-level routing and distance validation, the backend leverages **OSRM (Open Source Routing Machine)**
running in a Docker container.

- **Deployment**: OSRM is deployed as a microservice using **Docker**. This ensures it runs in an isolated, reproducible
  environment on the same DigitalOcean infrastructure.
- **Why OSRM?**:
    - **Granular Control**: Ability to customize routing profiles for specific vehicle types.
    - **Cost Efficiency**: Handles high-volume requests without external API costs.
- **Independence**: By containerizing OSRM, the routing engine is decoupled from the main application logic, allowing
  independent updates and scaling.

---

## Databases & Data Architecture

To ensure optimal performance for different data types, we utilize a polyglot persistence architecture involving three
distinct databases.

### 1. PostgreSQL (Primary Relational Database)

- **Role**: Stores the core application data, including User Profiles, Trip Histories, Billing Information, and
  Configuration Logs.
- **Why it was chosen**: PostgreSQL is the industry standard for relational data. It ensures **ACID compliance** (
  Atomicity, Consistency, Isolation, Durability), which is critical for transactional data like payments and reliable
  user record keeping.

### 2. Graph Database

- **Role**: Dedicated exclusively to **fast route searching** and network analysis.
- **Why it was chosen**: Transportation networks are inherently graph-like (nodes = stops, edges = routes). A Graph
  Database allows us to traverse these connections millseconds faster than complex SQL `JOIN` operations. It stores the
  relationships between stops, routes, and schedules to enable rapid pathfinding algorithms.

### 3. KeyDB

- **Role**: Used for **storing keys**, session management, and ephemeral data.
- **Why it was chosen**: KeyDB is a high-performance fork of Redis. It offers multithreading, making it significantly
  faster than standard Redis implementations. We use it to store active session tokens and frequently accessed
  configuration keys, reducing the load on the primary database and ensuring sub-millisecond data retrieval.

---

## Routing & Search Architecture <img src="./frontend-vite/src/assets/icons/routes.png" width="30" align="center" />

The "secret sauce" of AZ3 Smart Transportation is how it calculates the optimal path through a massive web of stops and
schedules.

### Backend Routing (Graph Database) <img src="./frontend-vite/src/assets/icons/nodes.png" width="25" align="center" />

While PostgreSQL holds the data, the **Graph Database (Neo4j)** understands the *network*.

- **Graph Traversal**: We model the transit network as a graph where **Nodes** are physical stops and **Edges** are
  transit legs with weights representing time or cost.
- **Optimization**: Standard SQL queries struggle with recursive pathfinding ("Find me a path from A to B with < 3
  transfers"). Our Graph implementation performs these traversals natively, returning complex multi-leg routes in
  milliseconds.

---

## Deployment & Infrastructure

The entire backend infrastructure is hosted on **DigitalOcean**.

- **Consolidated Environment**: The Node.js server, PostgreSQL, Graph Database, and KeyDB instances are hosted within
  the same environment/VPC.
- **Why DigitalOcean**: It offers a balance of simplicity, performance, and predictable pricing.
- **Performance Benefits**: Hosting all services in close proximity (same datacenter region) minimizes network latency.
  Communication between the API server and the databases is virtually instantaneous, which is crucial for real-time
  operations like ride dispatching.
- **Scalability**: The infrastructure allows us to scale individual components (e.g., resizing the database droplet) as
  traffic grows without architectural overhauls.

---

## iOS Mobile App

The rider-facing mobile application is developed natively using **Swift**.

> *Note: The source code for the iOS application is actively maintained but is not included in this repository.*

- **Why Swift**: Native development allows us to fully leverage the iOS ecosystem, resulting in a smoother, more
  responsive user interface compared to cross-platform frameworks. It creates a "premium" feel that users expect.
- **Why Swift**: Native development allows us to fully leverage the iOS ecosystem, resulting in a smoother, more
  responsive user interface compared to cross-platform frameworks. It creates a "premium" feel that users expect.
- **App Store**: The application is fully polished and published on the Apple App Store, serving real users daily.

### Mapping & Navigation <img src="./frontend-vite/src/assets/icons/map.png" width="25" align="center" />

The iOS app utilizes the **Google Maps SDK** for customer-facing maps.

- **Role**: Visualizing the user's current location, trip path, and nearby stops.
- **Why Google Maps?**: For the end-user, familiarity is key. Google Maps offers the most reliable, recognizable, and
  user-friendly mapping experience on mobile devices.
- **Architecture Separation**: Note that while the iOS app *displays* the map using Google, the *actual route logic* (
  which bus to take, where to transfer) comes entirely from our Backend Graph Engine.

---

## End-to-End System Flow

How a schedule update becomes a ride:

1. **Ingestion**: GTFS data is pulled from 511 APIs or uploaded by Admins (Non-511) -> Parsed into **PostgreSQL**.
2. **Modeling**: Routes and stops are synced to the **Graph Database** for pathfinding.
3. **Request**: A Rider opens the **iOS App** and requests a trip.
4. **Routing**: The **Node.js** server queries the **Graph DB** to find the optimal multi-leg route across all agencies.
5. **Execution**: The trip is booked, stored in **PostgreSQL**, and confirmed to the user.
6. **Monitoring**: Dispatchers watch the active trip on the **Admin Panel**. The visualization data is fetched from the
   **Backend**, which retrieves the exact path from the **OSRM Docker Container**.

**Conclusion**: AZ3 Smart Transportation is not just a collection of scripts; it is a cohesive, engineered system. By
choosing the right tool for each job—Graph DBs for routing, KeyDB for speed, and TypeScript for reliability—we have
built a platform that is robust, maintainable, and ready for the future of smart transit.