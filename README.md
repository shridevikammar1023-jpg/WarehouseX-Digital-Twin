# WarehouseX: Autonomous Warehouse Digital Twin

**An AI-optimised digital twin for robot-run warehouses.** A fleet of 8 autonomous mobile robots
(AMRs) picks orders inside a live 3D model of an 80 m × 60 m fulfilment centre. A **genetic
algorithm** decides which robot takes which orders, **Held-Karp** finds the shortest route through
the shelves, and **space-time A\*** keeps every robot on a collision-free path. Operators watch it
all live and can see exactly why each decision was made.

Built with Flask, MySQL and Three.js. It runs in a browser on one PC, with no cloud service needed.

![Dashboard: live 3D warehouse with the robot fleet](docs/screenshots/dashboard.png)

## ▶ Watch the demo

A 4-minute narrated walkthrough: inventory, creating orders, **96 random orders**, the genetic
algorithm assigning them to **all 8 robots**, robots picking and delivering with **0 collisions**,
route optimization, the warehouse map, analytics, reports and settings.

[![WarehouseX demo: click to watch the full video with voice](docs/demo/preview.gif)](https://github.com/shridevikammar1023-jpg/WarehouseX-Digital-Twin/raw/main/docs/demo/WarehouseX_demo.mp4)

**[▶ Watch the full demo video with voice (MP4, 4 min)](https://github.com/shridevikammar1023-jpg/WarehouseX-Digital-Twin/raw/main/docs/demo/WarehouseX_demo.mp4)**

## Why WarehouseX?

Warehouses are adding robots fast, but many still dispatch them with simple rules: "give the next
order to the nearest free robot". That wastes a large share of every robot's driving. And when
something goes wrong, nobody can see why the system chose what it did.

| In many warehouses today | With WarehouseX |
|---|---|
| One robot per order, or orders handed out first-come, first-served. Robots criss-cross the floor. | Orders are **batched across the whole fleet** by a genetic algorithm. In testing, 80 orders needed **36% fewer metres** than the greedy method. |
| The robot visits shelves in the order the orders arrived. | **Held-Karp** dynamic programming gives the guaranteed shortest shelf sequence for each trip (up to 12 stops). |
| Robots stop and wait, or need large safety gaps, when their paths cross. | **Space-time A\*** plans each path in space *and* time, so robots stay at least 2.4 m apart. |
| Dispatching is a black box: managers can't tell why a robot got a job. | The **Route Optimization** page shows each robot's orders, route, distance and the GA-against-greedy comparison as it happens. |
| Changing the layout or buying more robots is a guess, tested on the real floor. | Try fleet sizes, trip capacities and order volumes in the **digital twin first**, with no risk to live operations. |
| Stock, orders and robot status live in separate tools. | Inventory, orders, a 2D floor map, the 3D live view, analytics and reports share **one database**. |

### Who it's for

- **E-commerce and retail fulfilment:** handle sale-day order bursts by batching small orders, so more ship per hour with the same fleet
- **Third-party logistics (3PL):** plan robot work for several clients in one building and share KPIs and reports with them
- **Manufacturing and spare-parts stores:** deliver parts to the line in the shortest order; low-stock alerts flag parts before they run out
- **Pharmacy and FMCG distribution:** urgent orders always go first, with a full order history for audits
- **Automation planning teams:** work out how many AMRs and which layout a site needs before buying hardware
- **Students and researchers:** a working, visual example of genetic algorithms, dynamic programming and multi-robot path planning

### A shift with WarehouseX

1. **09:00:** 96 customer orders arrive. The dashboard shows *96 orders waiting*, 8 robots idle at the depot.
2. **09:00 + 2 s:** The genetic algorithm evolves 60 candidate allocations. It beats the greedy plan (1,431 m against 1,842 m, 22% shorter) and the robots set off, each with up to 10 orders.
3. **09:01:** Each robot follows its Held-Karp route shelf by shelf. Paths cross in the aisles, but no two robots ever come closer than 2.4 m.
4. **09:02:** A new *Urgent* order comes in. It is dispatched first, ahead of the normal queue.
5. **09:03:** All 96 orders are delivered to the pack stations. The run summary shows packs, items and metres per robot, and the safety panel shows **0 collisions**.
6. **End of day:** The manager downloads the orders report as CSV or PDF and checks robot workload on the Analytics page.

### Benefits

- **Less driving:** shorter routes mean faster orders, lower energy use and less wear on robots
- **More orders per hour:** batching lets the same fleet handle bigger peaks
- **Safe robot traffic:** collision-free planning, a safety stop and a fleet-wide emergency stop
- **Explainable AI:** every allocation can be checked against the simple method, with the metres saved shown
- **Risk-free planning:** test changes in the twin before touching the warehouse floor
- **Low cost and private:** open source, runs on one PC or server on site, and no data leaves the network

## Features

| | |
|---|---|
| **Dashboard** | Live 3D warehouse (Three.js): racks, pack stations, docks, chargers and 8 animated AMRs. KPIs: robots working, orders waiting, delivered, distance saved, safety. Robot panel: fleet list, battery, current task, **Automatic / Manual** mode with a drive pad, **emergency stop**. |
| **Genetic algorithm allocation** | One gene per order. A population of 60 evolves with tournament selection, uniform crossover, move/swap mutation, capacity repair and elitism, seeded with the greedy plan. Both plans are measured exactly and the shorter one is used. |
| **Route Optimization** | Opens beside the dashboard and updates twice a second. Shows a run summary per robot, each trip's optimized route against three simpler methods, the GA's convergence chart and decisions, a leg-by-leg route for one robot, and the safety record. |
| **Warehouse Map** | 2D floor plan with live stock levels (green / amber / red), shelves with active orders, and the robot route to any shelf. Zoom, pan and full screen. |
| **Orders** | Create orders with priority (Low → Urgent), auto or manual robot assignment, and status tracking from Pending to Packing. **⚡ Random orders** creates 10–96 realistic orders from in-stock items in one click, to test the fleet. |
| **Inventory** | 216 shelves in 12 zones with item, category, priority and stock; search; per-shelf detail page with "locate in 3D". |
| **Analytics and Reports** | Orders per day, by status, priority and robot; top items; stock by zone; restock list. Filtered reports as CSV, or print / save as PDF. |
| **Settings** | Low-stock threshold, default priority, robot fleet, orders per robot trip, and how long completed orders are kept. |

## Results

Measured in the browser on the 80 m × 60 m layout with 8 robots:

| Test | Greedy | Genetic algorithm | Saving |
|---|---|---|---|
| 80 unassigned orders | 1,835 m | 1,171 m | **36%** |
| 96 random orders | 1,842 m | 1,431 m | **22%** |
| 60 random fleets, 5 repeated runs | | | 0 rule violations, never worse than greedy; better in 59–60 of 60 fleets, **28–39%** shorter on average |

- Held-Karp matched brute force on 40 / 40 random trips: 10 stops in about 0.5 ms, 12 stops in about 2.5 ms
- 96 orders delivered in about 3 minutes, closest approach 2.5 m, **0 collisions**
- Batching saved about **76%** of the driving compared with one trip per order (2,398 m driven for 96 packs, 25 m per pack)

## Screenshots

| Route optimization: run summary | Genetic algorithm vs greedy |
|---|---|
| ![Run summary](docs/screenshots/run_summary.png) | ![Genetic algorithm](docs/screenshots/genetic_algorithm.png) |

| Warehouse map | Orders |
|---|---|
| ![Warehouse map](docs/screenshots/warehouse_map.png) | ![Orders](docs/screenshots/orders.png) |

| Inventory | Analytics |
|---|---|
| ![Inventory](docs/screenshots/inventory.png) | ![Analytics](docs/screenshots/analytics.png) |

## How it works

The warehouse is defined in one file,
[warehouse_layout.js](frontend/static/js/warehouse_layout.js). The 3D scene, path planner, robots
and Warehouse Map all read it.

- 12 storage zones (blocks A–L) × 18 rack bays = 216 shelves, each with its own item
- 4 pack stations with 2 drop points each, on a conveyor to 8 outbound dock doors
- Robot depot with 8 parking bays, 4 charging docks and an inbound receiving area
- **Batch picking:** a robot carries several orders per trip (Settings → "Max orders per robot
  trip") and delivers all its totes at one pack station. Urgent orders are dispatched first and
  only share a trip with other urgent orders.
- **Allocation:** [fleet_genetic.js](frontend/static/js/fleet_genetic.js) runs the genetic
  algorithm; [fleet_manager.js](frontend/static/js/fleet_manager.js) compares it with greedy
  and dispatches the robots.
- **Routes:** exact Held-Karp up to 12 stops (the guaranteed shortest route), cheapest
  insertion + 2-opt above that.
- **Paths:** [path_planner.js](frontend/static/js/path_planner.js) runs space-time A\* with
  reservations, so robots never come within 2.4 m of each other.
- The robots run in the Dashboard. Keep it **visible** (for example side by side with Route
  Optimization): browsers put hidden tabs to sleep, which pauses the robots. Only one browser tab
  drives the robots; other dashboard tabs wait on standby.

## Pages

| Page | URL | What it does |
|---|---|---|
| Dashboard | `/` | 3D digital twin, fleet KPIs, auto / manual robot control |
| Route Optimization | `/route-optimization` | Live per-robot routes, run summary, genetic algorithm vs greedy |
| Warehouse Map | `/warehouse-map` | 2D floor plan: stock levels, active orders, robot route to any shelf |
| Orders | `/orders` | Create and manage picking orders |
| Inventory | `/inventory` | Shelf-wise stock |
| Analytics | `/analytics` | Orders per day, by status/priority/robot, top items, stock by block and category, restock list |
| Reports | `/reports` | Filtered orders and inventory reports, CSV download, print / save as PDF |
| Settings | `/settings` | Low-stock threshold, default priority, completed-order retention, robot fleet, trip size |

Settings are stored in the `settings` table, which is created automatically.

## Run locally

```bash
pip install -r requirements.txt
cp .env.example .env        # then fill in your MySQL password
python app.py
```

Open http://localhost:5000. The `orders` table is created automatically on first start.
Check the database connection at http://localhost:5000/test-db.

## Deploy to Railway (app + MySQL)

1. Push this folder to a GitHub repository (`.env` is ignored, so your password is not uploaded).
2. Go to https://railway.app, then **New Project → Deploy from GitHub repo** and pick the repo.
   Railway finds the `Dockerfile` and builds it.
3. In the same project, click **+ New → Database → MySQL**.
4. Open the app service, then **Variables → Add Reference** and add these from the MySQL service:
   `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, `MYSQLDATABASE`.
   Also add `SECRET_KEY` with any long random string.
5. Open **Settings → Networking → Generate Domain** to get your public URL.
6. Visit `https://<your-domain>/test-db` to confirm the database is connected.

## Deploy elsewhere (Render, Fly.io, a VPS…)

Any host that can run a Dockerfile works. Set these environment variables to point at a MySQL database:

| Variable | Example |
|---|---|
| `MYSQL_HOST` | `db.example.com` |
| `MYSQL_PORT` | `3306` |
| `MYSQL_USER` | `warehousex` |
| `MYSQL_PASSWORD` | `…` |
| `MYSQL_DB` | `warehousex` |
| `SECRET_KEY` | long random string |

The container listens on `$PORT` (default 8000).

## Database

`schema.sql` holds the table definition plus an optional MySQL event that deletes completed
orders after 7 days. The event needs the event scheduler turned on, which some hosted
databases don't allow.
