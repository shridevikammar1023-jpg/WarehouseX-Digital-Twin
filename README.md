# WarehouseX – Autonomous Warehouse Digital Twin

**AI-optimised autonomous warehouse digital twin.** A fleet of 8 AMR robots works a live 3D
model of an 80 m × 60 m fulfilment centre. A **genetic algorithm** decides which robot gets which
orders across the whole fleet, **Held-Karp** dynamic programming finds the shortest shelf order on
each trip, and **space-time A\*** plans collision-free paths. The genetic answer is compared live
against a greedy baseline, and the metres saved are shown on the dashboard.

Built with Flask, MySQL and Three.js. Every page shares one dark, dashboard-style design: a sticky
top bar with navigation, KPI cards, and clean tables and forms.

**Highlights**
- Genetic algorithm fleet allocation (population 60, tournament selection, crossover, mutation, elitism):
  36% fewer metres than greedy on an 80-order test
- Exact Held-Karp route per trip (up to 12 stops), batch picking with capacity limits
- Collision-free multi-robot motion (space-time A\*, 2.4 m separation), auto and manual drive modes
- Live Route Optimization page: per-robot packs, distance, route maths and GA convergence chart
- Inventory, orders, 2D warehouse map, analytics, reports (CSV / PDF) and settings

## Pages

| Page | URL | What it does |
|---|---|---|
| Dashboard | `/` | 3D digital twin, fleet KPIs, auto / manual robot control |
| Route Optimization | `/route-optimization` | Live per-robot routes, run summary, genetic algorithm vs greedy |
| Inventory | `/inventory` | Shelf-wise stock |
| Orders | `/orders` | Create and manage picking orders |
| Warehouse Map | `/warehouse-map` | 2D floor plan: stock levels, active orders, robot route to any shelf |
| Analytics | `/analytics` | Orders per day, by status/priority/robot, top items, stock by block and category, restock list |
| Reports | `/reports` | Filtered orders report and inventory report, CSV download, print / save as PDF |
| Settings | `/settings` | Low stock threshold, default priority, completed-order retention, robot fleet, refresh interval |

Settings are stored in the `settings` table, which is created automatically.

## The warehouse

A fulfillment centre of 80 m × 60 m, defined in one file: `frontend/static/js/warehouse_layout.js`
(the 3D scene, path planner, robots and Warehouse Map all read it).

- 12 storage zones (blocks A–L) × 18 rack bays = 216 shelves, each with its own item
- 4 pack stations with 2 drop points each, on a conveyor to 8 outbound dock doors
- Robot depot with 8 parking bays, 4 charging docks, inbound receiving area
- Up to 8 robots (AMR-01 … AMR-08, set on the Settings page). Orders go to the nearest free
  robot; routes come from space-time A*, so robots never come within 2.4 m of each other.
- Batch picking: a robot carries several orders per trip (Settings → "Max orders per robot
  trip", default 8), visits the shelves in the shortest order and delivers all totes at once.
  Each order goes to the trip where it adds the fewest metres, including trips already under
  way, so nearby orders share one robot instead of sending many. Urgent orders only share a
  trip with other Urgent orders.
- Which robot gets which orders: a **genetic algorithm**
  ([fleet_genetic.js](frontend/static/js/fleet_genetic.js)). One gene per order = its robot;
  a population of 60 allocations evolves with tournament selection, uniform crossover,
  mutation (move / swap orders), capacity repair and elitism, seeded with the greedy answer.
  Both answers are measured exactly and the shorter one is used. In a test with 80 orders
  for 8 robots the genetic algorithm needed 1,171 m against 1,835 m for greedy (36% less).
- Shelf order: exact Held-Karp dynamic programming up to 12 stops (the guaranteed shortest
  route), cheapest insertion + 2-opt above that.
- The **Dashboard** shows the 3D warehouse, live numbers (robots working, orders waiting,
  delivered, distance saved, safety) and the robot panel (fleet, selected robot, Automatic /
  Manual mode, manual drive pad, emergency stop).
- The **Route Optimization** page (top bar → "Route Optimization ↗") opens in its own window
  next to the Dashboard and updates twice a second from it:
  - Run summary: trips, packs delivered, items, distance driven and metres per pack per robot.
  - Fleet routes: each trip's optimized distance against the order entered /
    nearest-shelf-next / one trip per order, metres saved, planned vs driven.
  - Genetic algorithm: every allocation decision against greedy (metres, generations,
    convergence chart), with a switch between the two.
  - Robot calculation: one robot's route leg by leg.
  - Safety: closest distance between robots and collision count.
- The robots run in the Dashboard. Keep it **visible** (for example side by side with Route
  Optimization): browsers put hidden tabs to sleep, which pauses the robots.
- Only one browser tab drives the robots; other tabs of the dashboard wait on standby.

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
