import * as THREE from "three";

import { createRobot } from "./robot_builder.js";

import {
    createPathPlanner,
    cellOf,
    cellX,
    cellZ,
    SEPARATION
} from "./path_planner.js";

import {
    DRIVE_BOUNDS,
    PACK_STATIONS,
    DEPOT,
    CHARGERS,
    layoutObstacles
} from "./warehouse_layout.js";

import { setShelfHighlight } from "./warehouse_builder.js";

import { geneticAllocate, GA_DEFAULTS } from "./fleet_genetic.js";


// =====================================================
// WarehouseX Fleet Manager
// -----------------------------------------------------
// - Up to 8 robots, each with its own colour, depot bay
//   and Automatic / Manual mode.
// - 4 pack stations (2 drop points each) and 4 chargers.
// - Orders are allocated by priority; among free robots the
//   pairing with the shortest total walking distance wins.
// - Batch picking: a robot carries several orders per trip
//   (Settings: max orders per trip), visits the shelves in the
//   shortest order and delivers all totes at once.
// - Allocation minimises total driving: an order joins the trip
//   (running or new) where it adds the fewest metres, so nearby
//   orders share one robot and new orders join trips under way.
//   Urgent orders only share a trip with other Urgent orders.
// - Routes come from space-time A* (path_planner.js), so
//   robots plan around each other's timed routes.
// - A safety layer holds a robot if anything (for example a
//   manually driven robot) gets too close, and replans if
//   the hold lasts.
// =====================================================

// Categorical palette, dark-mode steps (validated on the dashboard surface)
const FLEET_CSS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"];
const FLEET_COLORS = FLEET_CSS.map(css => parseInt(css.slice(1), 16));
const MAX_FLEET = Math.min(FLEET_CSS.length, DEPOT.bays.length);
const DEFAULT_NAMES = Array.from({ length: MAX_FLEET }, (_, i) => `AMR-${String(i + 1).padStart(2, "0")}`);

const STEP_SECONDS = 0.2;           // one 0.5 m cell per step = 2.5 m/s
const SAFE_DISTANCE = 2.1;          // safety layer (m), below the planning separation
const HOLD_BEFORE_REPLAN = 1.2;     // s
const RETRY_SECONDS = 1.0;          // retry a failed plan
const POLL_MS = 3000;

const PICK_SECONDS = 2.0;
const DEFAULT_CAPACITY = 8;         // orders per trip (Settings → Robots)
const EXACT_STOPS = 12;             // up to 12 stops the route is exact (Held-Karp)
const PLACE_SECONDS = 0.9;

const BATTERY_PER_METRE = 0.06;
const LOW_BATTERY = 25;
const CHARGE_RATE = 12;             // % per second

const MANUAL_SPEED = 2.0;
const MANUAL_TURN = 1.8;
const TURN_RATE = 8;                // rad/s, cosmetic turning while driving

const ROBOT_RADIUS = 0.8;
const PRIORITY_RANK = { Urgent: 4, High: 3, Medium: 2, Low: 1 };

const KEY_COMMANDS = {
    ArrowUp: "forward", w: "forward", W: "forward",
    ArrowDown: "backward", s: "backward", S: "backward",
    ArrowLeft: "left", a: "left", A: "left",
    ArrowRight: "right", d: "right", D: "right",
    q: "rotateLeft", Q: "rotateLeft",
    e: "rotateRight", E: "rotateRight"
};

const COMMAND_LABELS = {
    forward: "Forward", backward: "Backward", left: "Left",
    right: "Right", rotateLeft: "Rotate Left", rotateRight: "Rotate Right"
};


export function createFleet({
    scene,
    camera,
    canvas,
    warehouseShelves,
    stationPositions,
    robotNames,
    tripCapacity
}) {

    const capacity = Math.max(1, Math.min(10, Number(tripCapacity) || DEFAULT_CAPACITY));

    // -------------------------------------------------
    // Map, obstacles and planner
    // -------------------------------------------------

    // Racks, pack tables, conveyor, chargers and pallets
    const obstacles = layoutObstacles();

    const planner = createPathPlanner({ obstacles });

    const freeCell = (x, z) => planner.nearestFreeCell(x, z);

    const homeCells = DEPOT.bays.map(bay => freeCell(bay.x, bay.z));

    // Drop points in front of every pack station
    const packingSpots = PACK_STATIONS.flatMap(station =>
        station.drops.map(drop => ({ cell: freeCell(drop.x, drop.z), station })));
    const packingCells = packingSpots.map(spot => spot.cell);

    const chargerCells = CHARGERS.map(charger => freeCell(charger.dock.x, charger.dock.z));

    // Stop in the picking aisle in front of the rack bay
    const stopCache = new Map();

    function shelfStopCell(shelf) {
        if (!stopCache.has(shelf.shelfId)) {
            const stop = shelf.stop || { x: shelf.position.x, z: shelf.position.z + 1.7 };
            stopCache.set(shelf.shelfId, freeCell(stop.x, stop.z));
        }
        return stopCache.get(shelf.shelfId);
    }


    // -------------------------------------------------
    // Robots
    // -------------------------------------------------

    const names = (robotNames && robotNames.length ? robotNames : DEFAULT_NAMES)
        .slice(0, MAX_FLEET);

    const fleet = names.map((name, index) => {

        const home = homeCells[index];

        const mesh = createRobot(scene, {
            name,
            color: FLEET_COLORS[index],
            position: { x: cellX(home), z: cellZ(home) },
            rotation: 0
        });

        const label = makeLabel(name, FLEET_CSS[index]);
        label.position.set(0, 2.8, 0);
        mesh.add(label);

        return {
            index,
            name,
            color: FLEET_COLORS[index],
            css: FLEET_CSS[index],
            mesh,
            homeCell: home,

            mode: "auto",
            state: "idle",
            status: "Idle",
            task: "Waiting for orders",

            cell: home,
            goal: home,
            path: null,
            idx: 0,
            frac: 0,
            hold: 0,
            blocker: null,
            onArrive: null,
            pendingRoute: null,
            retryAt: 0,
            interrupt: null,

            mission: null,
            promisedOrders: [],
            busyTries: 0,
            packStation: null,
            chargerCell: null,
            timer: 0,
            highlight: null,
            packages: [],
            routeLine: null,

            manualCommand: null,
            battery: 100,
            speed: 0,
            lastX: mesh.position.x,
            lastZ: mesh.position.z,

            odometer: 0,          // metres driven since the page opened
            delivered: 0,         // orders delivered since the page opened
            trips: 0,
            lastCalc: null        // route calculation of the last finished trip
        };
    });

    let clock = 0;
    let emergency = false;
    let selected = 0;
    let queueCount = 0;
    let dispatching = false;
    let driving = false;
    let dispatchTimer = null;
    let uiTimer = 0;
    let calcTimer = 0;
    const placedBoxes = [];
    const planStats = { count: 0, totalMs: 0, slowest: { ms: 0 }, failures: [] };

    // Fleet allocation: genetic algorithm against greedy
    const ALLOC_KEY = "warehousex-allocation";
    const allocation = {
        method: localStorage.getItem(ALLOC_KEY) === "greedy" ? "greedy" : "ga",
        runs: [],                 // latest decisions, newest first
        decisions: 0,
        greedyTotal: 0,           // exact metres of the greedy answers
        gaTotal: 0,               // exact metres of the genetic algorithm answers
        usedSaved: 0              // metres saved by the answers actually used
    };

    // Robot-to-robot distances, checked every frame
    const safety = {
        now: Infinity,            // closest pair right now (m)
        closest: Infinity,        // closest pair ever (m)
        closestPair: "",
        closeEvents: 0,           // times a pair came inside SAFE_DISTANCE
        collisions: 0,            // times two robot bodies touched
        insideSafe: new Set(),
        touching: new Set()
    };


    // -------------------------------------------------
    // Small helpers
    // -------------------------------------------------

    function apiJson(url, options) {
        return fetch(url, options).then(async response => {
            const text = await response.text();
            let data;
            try { data = JSON.parse(text); } catch { throw new Error(`Server error ${response.status}`); }
            if (!response.ok || !data.success) throw new Error(data.message || `Request failed (${response.status})`);
            return data;
        });
    }

    function setOrderStatus(orderId, status, robot) {
        const body = { status };
        if (robot !== undefined) body.robot = robot;
        return apiJson(`/api/orders/${encodeURIComponent(orderId)}/status`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });
    }

    function say(robot, status, task = robot.task) {
        robot.status = status;
        robot.task = task;
        robot.mesh.userData.status = status;
    }

    function cellPos(cell) {
        return [cellX(cell), cellZ(cell)];
    }

    function dist(x1, z1, x2, z2) {
        return Math.hypot(x1 - x2, z1 - z2);
    }

    function others(robot) {
        return fleet.filter(other => other !== robot);
    }

    function findShelf(shelfId) {
        const id = String(shelfId || "").trim().toUpperCase();
        return warehouseShelves.find(s => String(s.shelfId).toUpperCase() === id) || null;
    }

    function makeLabel(text, color) {
        const canvasEl = document.createElement("canvas");
        canvasEl.width = 256;
        canvasEl.height = 96;
        const ctx = canvasEl.getContext("2d");
        ctx.fillStyle = "rgba(8, 17, 31, 0.85)";
        ctx.beginPath();
        ctx.roundRect(8, 14, 240, 68, 18);
        ctx.fill();
        ctx.lineWidth = 6;
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 40px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, 128, 50);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: new THREE.CanvasTexture(canvasEl),
            depthTest: false
        }));
        sprite.scale.set(3.2, 1.2, 1);
        sprite.renderOrder = 10;
        return sprite;
    }


    // -------------------------------------------------
    // Route lines (show each robot's planned route)
    // -------------------------------------------------

    function clearRouteLine(robot) {
        if (!robot.routeLine) return;
        scene.remove(robot.routeLine);
        robot.routeLine.geometry.dispose();
        robot.routeLine.material.dispose();
        robot.routeLine = null;
    }

    function drawRouteLine(robot) {

        clearRouteLine(robot);
        if (!robot.path || robot.path.length < 2) return;

        // Keep only the corners of the route
        const cells = robot.path.filter((cell, i, all) => i === 0 || cell !== all[i - 1]);
        const corners = cells.filter((cell, i) => {
            if (i === 0 || i === cells.length - 1) return true;
            const a = cells[i - 1], b = cells[i + 1];
            return !((cellX(a) === cellX(cell) && cellX(cell) === cellX(b)) ||
                     (cellZ(a) === cellZ(cell) && cellZ(cell) === cellZ(b)));
        });

        const points = corners.map(cell => new THREE.Vector3(cellX(cell), 0.32, cellZ(cell)));

        robot.routeLine = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(points),
            new THREE.LineBasicMaterial({ color: robot.color, transparent: true, opacity: 0.85 })
        );

        scene.add(robot.routeLine);
    }


    // -------------------------------------------------
    // Shelf highlight (shared safely between robots)
    // -------------------------------------------------

    function highlightShelf(robot, shelf) {

        const object = shelf.object3D;
        if (!object) return;

        object.userData.highlightCount = (object.userData.highlightCount || 0) + 1;

        if (object.userData.highlightCount === 1) setShelfHighlight(object, true);

        robot.highlight = object;
    }

    function clearHighlight(robot) {

        const object = robot.highlight;
        if (!object) return;
        robot.highlight = null;

        object.userData.highlightCount = Math.max(0, (object.userData.highlightCount || 1) - 1);

        if (object.userData.highlightCount === 0) setShelfHighlight(object, false);
    }


    // -------------------------------------------------
    // Packages
    // -------------------------------------------------

    function makeBox(size = [0.62, 0.32, 0.5]) {
        const box = new THREE.Mesh(
            new THREE.BoxGeometry(...size),
            new THREE.MeshStandardMaterial({ color: 0xd18a3f, roughness: 0.7 })
        );
        box.castShadow = true;
        return box;
    }

    function disposeBox(box) {
        box.geometry.dispose();
        box.material.dispose();
    }

    // One tote per picked order, stacked on the robot
    function loadPackage(robot) {
        const n = robot.packages.length;
        const box = makeBox([0.55, 0.28, 0.5]);
        box.position.set(n % 2 ? 0.3 : -0.3, 1.4 + Math.floor(n / 2) * 0.3, 0);
        robot.mesh.add(box);
        robot.packages.push(box);
    }

    function dropPackages(robot) {
        robot.packages.forEach(box => {
            robot.mesh.remove(box);
            disposeBox(box);
        });
        robot.packages = [];
    }

    function placeBoxesOnTable(robot) {

        const count = robot.packages.length;
        dropPackages(robot);

        const station = robot.packStation || PACK_STATIONS[0];

        for (let i = 0; i < count; i++) {
            const slot = (station.placed = (station.placed || 0) + 1) % 10;
            const box = makeBox();
            box.position.set(
                station.x + (slot % 5 - 2) * 0.55,
                1.07 + (slot >= 5 ? 0.33 : 0),
                station.z + 0.1
            );
            scene.add(box);
            placedBoxes.push(box);
        }

        while (placedBoxes.length > 40) {
            const old = placedBoxes.shift();
            scene.remove(old);
            disposeBox(old);
        }
    }


    // -------------------------------------------------
    // Planning
    // -------------------------------------------------

    // What another robot will occupy over the coming steps
    function reservationOf(robot) {

        const x = robot.mesh.position.x;
        const z = robot.mesh.position.z;

        if (robot.mode === "manual" || !robot.path) {
            return { timeline: [], final: [x, z] };
        }

        const remaining = robot.path.slice(robot.idx);
        const timeline = remaining.map((cell, t) => {
            const next = remaining[Math.min(t + 1, remaining.length - 1)];
            const points = [cellPos(cell), cellPos(next)];
            if (t === 0) points.push([x, z]);
            return points;
        });

        return { timeline, final: cellPos(remaining[remaining.length - 1]) };
    }

    function planRoute(robot, goal, onArrive) {

        robot.goal = goal;
        robot.onArrive = onArrive;
        robot.hold = 0;

        // A search that ran out of time gets a bigger budget on the
        // next try (40 → 80 → 160 ms): one short hitch is better than
        // a robot waiting for a long time
        const budget = 40 * 2 ** Math.min(robot.busyTries, 2);

        const started = performance.now();
        const result = planner.plan(robot.cell, goal, others(robot).map(reservationOf), budget);
        robot.busyTries = result.reason?.startsWith("Busy") ? robot.busyTries + 1 : 0;
        const ms = performance.now() - started;

        planStats.count++;
        planStats.totalMs += ms;
        if (ms > planStats.slowest.ms) {
            planStats.slowest = { ms: Math.round(ms), robot: robot.name, ok: Boolean(result.path), reason: result.reason, expansions: result.expansions };
        }
        if (!result.path) planStats.failures.push(`${robot.name}: ${result.reason} (${Math.round(ms)} ms, ${result.expansions} nodes)`);

        if (!result.path) {
            robot.path = null;
            robot.pendingRoute = { goal, onArrive, reason: result.reason };
            robot.retryAt = clock + RETRY_SECONDS;
            clearRouteLine(robot);
            return false;
        }

        robot.pendingRoute = null;
        robot.path = result.path;
        robot.idx = 0;
        robot.frac = 0;
        drawRouteLine(robot);

        if (result.path.length === 1) arrive(robot);
        return true;
    }

    function arrive(robot) {

        robot.path = null;
        robot.frac = 0;
        robot.hold = 0;
        robot.cell = robot.goal;
        robot.mesh.position.x = cellX(robot.goal);
        robot.mesh.position.z = cellZ(robot.goal);
        clearRouteLine(robot);

        const callback = robot.onArrive;
        robot.onArrive = null;
        callback?.();
    }

    // Safety layer: is it safe to start the next step?
    function stepBlocker(robot, nextCell) {

        const [nx, nz] = cellPos(nextCell);

        for (const other of others(robot)) {
            const p = other.mesh.position;
            if (dist(nx, nz, p.x, p.z) < SAFE_DISTANCE) return other;
            if (other.path && other.idx < other.path.length - 1) {
                const [ox, oz] = cellPos(other.path[other.idx + 1]);
                if (dist(nx, nz, ox, oz) < SAFE_DISTANCE) return other;
            }
        }

        return null;
    }

    function turnTowards(robot, dx, dz, dt) {
        if (Math.abs(dx) + Math.abs(dz) < 1e-6) return;
        const target = Math.atan2(-dx, -dz);
        let turn = target - robot.mesh.rotation.y;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        const max = TURN_RATE * dt;
        robot.mesh.rotation.y += Math.max(-max, Math.min(max, turn));
    }

    function faceTowards(robot, x, z) {
        const dx = x - robot.mesh.position.x;
        const dz = z - robot.mesh.position.z;
        if (Math.abs(dx) + Math.abs(dz) > 0.01) robot.mesh.rotation.y = Math.atan2(-dx, -dz);
    }

    function advance(robot, dt) {

        const path = robot.path;

        if (robot.frac === 0) {

            // A new job was given while driving home
            if (robot.interrupt) {
                const job = robot.interrupt;
                robot.interrupt = null;
                robot.promisedOrders = [];
                robot.path = null;
                clearRouteLine(robot);
                robot.cell = path[robot.idx];
                job();
                return;
            }

            if (robot.idx >= path.length - 1) {
                arrive(robot);
                return;
            }

            const next = path[robot.idx + 1];

            if (next !== path[robot.idx]) {

                const blocker = stepBlocker(robot, next);

                if (blocker) {
                    robot.hold += dt;
                    robot.blocker = blocker;

                    if (robot.hold > HOLD_BEFORE_REPLAN) {
                        // Plan a new route around the blocker
                        robot.cell = path[robot.idx];
                        planRoute(robot, robot.goal, robot.onArrive);
                    }
                    return;
                }
            }

            robot.hold = 0;
            robot.blocker = null;
        }

        robot.frac += dt / STEP_SECONDS;

        if (robot.frac >= 1) {

            robot.idx++;
            robot.frac -= 1;
            robot.cell = path[robot.idx];

            if (robot.idx >= path.length - 1) {
                robot.frac = 0;
                arrive(robot);
                return;
            }

            const next = path[robot.idx + 1];
            if (robot.interrupt || (next !== path[robot.idx] && stepBlocker(robot, next))) {
                robot.frac = 0;  // re-check at the cell boundary next frame
            }
        }

        const a = path[robot.idx];
        const b = path[Math.min(robot.idx + 1, path.length - 1)];
        const ax = cellX(a), az = cellZ(a), bx = cellX(b), bz = cellZ(b);

        robot.mesh.position.x = ax + (bx - ax) * robot.frac;
        robot.mesh.position.z = az + (bz - az) * robot.frac;

        turnTowards(robot, bx - ax, bz - az, dt);
    }


    // -------------------------------------------------
    // Missions
    // -------------------------------------------------

    // A trip (mission) is a batch of orders: the robot visits the
    // shelves in the shortest order, picks one tote at each, then
    // delivers them all at one pack station.

    const walk = (a, b) => planner.walkingDistance(a, b);

    function nearestDrop(cell) {
        return packingCells.reduce((best, drop) => walk(cell, drop) < walk(cell, best) ? drop : best);
    }

    // Metres for: start → stops in this order → nearest drop point
    function tourMetres(startCell, seq) {
        let metres = 0;
        let at = startCell;
        for (const stop of seq) {
            metres += walk(at, stop.cell);
            at = stop.cell;
        }
        return metres + walk(at, nearestDrop(at));
    }

    // Shortest visiting order: start → every stop once → nearest drop.
    // Up to EXACT_STOPS stops: Held-Karp dynamic programming, which is
    // exact (the guaranteed shortest of all n! orders) but only needs
    // 2^n·n sub-routes. Above that: cheapest insertion + 2-opt.
    function bestStopOrder(startCell, stops) {

        const t0 = performance.now();
        const n = stops.length;

        if (n === 0) {
            return { order: [], metres: walk(startCell, nearestDrop(startCell)), method: "none", states: 0, ms: 0 };
        }

        if (n <= EXACT_STOPS) {

            // Walking distances (BFS on the 0.5 m grid, around racks)
            const S = stops.map(s => walk(startCell, s.cell));                 // start → stop
            const D = stops.map(a => stops.map(b => walk(a.cell, b.cell)));    // stop → stop
            const F = stops.map(s => walk(s.cell, nearestDrop(s.cell)));       // stop → drop

            // dp[mask][j]: shortest route from the start that visits
            // exactly the stops in mask and ends at stop j
            const size = 1 << n;
            const dp = new Float64Array(size * n).fill(Infinity);
            const from = new Int8Array(size * n).fill(-1);
            for (let j = 0; j < n; j++) dp[(1 << j) * n + j] = S[j];

            let states = 0;
            for (let mask = 1; mask < size; mask++) {
                for (let j = 0; j < n; j++) {
                    const here = dp[mask * n + j];
                    if (!(mask & (1 << j)) || here === Infinity) continue;
                    states++;
                    for (let k = 0; k < n; k++) {
                        if (mask & (1 << k)) continue;
                        const next = (mask | (1 << k)) * n + k;
                        const metres = here + D[j][k];
                        if (metres < dp[next]) { dp[next] = metres; from[next] = j; }
                    }
                }
            }

            const full = size - 1;
            let last = 0;
            for (let j = 1; j < n; j++) {
                if (dp[full * n + j] + F[j] < dp[full * n + last] + F[last]) last = j;
            }
            const metres = dp[full * n + last] + F[last];

            const order = [];
            for (let mask = full, j = last; j >= 0;) {
                order.unshift(stops[j]);
                const prev = from[mask * n + j];
                mask &= ~(1 << j);
                j = prev;
            }

            return { order, metres, method: "held-karp", states, ms: performance.now() - t0 };
        }

        let order = [];
        for (const stop of stops) order = cheapestInsertion(startCell, order, stop).order;

        let metres = tourMetres(startCell, order);
        for (let improved = true; improved;) {
            improved = false;
            for (let i = 0; i < order.length - 1; i++) {
                for (let j = i + 1; j < order.length; j++) {
                    const trial = [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)];
                    const m = tourMetres(startCell, trial);
                    if (m < metres - 0.01) { order = trial; metres = m; improved = true; }
                }
            }
        }
        return { order, metres, method: "insertion-2opt", states: 0, ms: performance.now() - t0 };
    }

    // Greedy "always go to the closest shelf next" (for comparison)
    function nearestNextMetres(startCell, stops) {
        let left = [...stops];
        let at = startCell;
        let metres = 0;
        while (left.length) {
            const next = left.reduce((a, b) => walk(at, b.cell) < walk(at, a.cell) ? b : a);
            metres += walk(at, next.cell);
            at = next.cell;
            left = left.filter(s => s !== next);
        }
        return metres + walk(at, nearestDrop(at));
    }

    function placeName(cell) {
        const bay = homeCells.indexOf(cell);
        if (bay >= 0) return `Depot bay ${bay + 1}`;
        const spot = packingSpots.find(s => s.cell === cell);
        if (spot) return `${spot.station.id} drop`;
        const charger = chargerCells.indexOf(cell);
        if (charger >= 0) return `Charger ${charger + 1}`;
        return `Aisle (${cellX(cell).toFixed(1)}, ${cellZ(cell).toFixed(1)})`;
    }

    const factorial = n => { let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; };

    // Everything the dashboard shows about a trip's route, measured
    // from where the trip started, for the stops in their final order
    function updateTripCalc(robot, opt, scope) {

        const mission = robot.mission;
        const start = mission.tripStart;
        const legs = [];
        let at = start;
        let fromName = placeName(start);
        let total = 0;

        mission.stops.forEach(stop => {
            const metres = walk(at, stop.cell);
            total += metres;
            legs.push({
                from: fromName, to: stop.shelf.shelfId, metres, total,
                order: stop.order.order_id, item: stop.order.item, picked: stop.picked
            });
            at = stop.cell;
            fromName = stop.shelf.shelfId;
        });

        const drop = nearestDrop(at);
        const station = packingSpots.find(s => s.cell === drop).station;
        total += walk(at, drop);
        legs.push({ from: fromName, to: `${station.id} (pack)`, metres: walk(at, drop), total, pack: true });

        // The order the orders were entered in (order number)
        const entered = [...mission.stops].sort((a, b) =>
            String(a.order.order_id).localeCompare(String(b.order.order_id), undefined, { numeric: true }));

        mission.calc = {
            robot: robot.name,
            startName: placeName(start),
            stops: mission.stops.length,
            possible: factorial(mission.stops.length),
            method: opt.method,
            states: opt.states,
            ms: opt.ms,
            scope,                                  // "all" or the number of stops re-planned
            optimized: total,
            entered: tourMetres(start, entered),
            enteredOrder: entered.map(s => s.shelf.shelfId),
            nearest: nearestNextMetres(start, mission.stops),
            separate: separateTripsMetres(start, entered),
            legs,
            startOdometer: mission.startOdometer
        };

        mission.routeMetres = total;
        mission.separateMetres = mission.calc.separate;
    }

    // Put one more stop where it adds the least distance
    // (positions before fromIndex stay as they are)
    function cheapestInsertion(startCell, order, stop, fromIndex = 0) {
        let best = null;
        for (let i = fromIndex; i <= order.length; i++) {
            const trial = [...order.slice(0, i), stop, ...order.slice(i)];
            const metres = tourMetres(startCell, trial);
            if (!best || metres < best.metres) best = { order: trial, metres };
        }
        return best;
    }

    // Distance if the same orders were done one trip at a time
    // (for comparison on the dashboard)
    function separateTripsMetres(startCell, stops) {
        let metres = 0;
        let at = startCell;
        for (const stop of stops) {
            const drop = nearestDrop(stop.cell);
            metres += walk(at, stop.cell) + walk(stop.cell, drop);
            at = drop;
        }
        return metres;
    }

    function makeStops(orders) {
        return orders
            .map(order => ({ order, shelf: findShelf(order.shelf_id) }))
            .filter(stop => stop.shelf)
            .map(stop => ({ ...stop, cell: shelfStopCell(stop.shelf), picked: false }));
    }

    function routeText(mission) {
        return mission.stops.map((stop, i) =>
            stop.picked ? `${stop.shelf.shelfId} ✓` : i === mission.index ? `[${stop.shelf.shelfId}]` : stop.shelf.shelfId
        ).join(" → ") + " → Pack";
    }

    function savingText(mission) {
        const saved = mission.separateMetres - mission.routeMetres;
        return mission.stops.length > 1 && saved > 1
            ? `${Math.round(mission.routeMetres)} m instead of ${Math.round(mission.separateMetres)} m`
            : `${Math.round(mission.routeMetres)} m`;
    }

    function assignBatch(robot, orders) {

        // Given order (priority, then oldest first) is kept for comparison
        const given = makeStops(orders);

        if (!given.length) {
            say(robot, "Idle", `Shelf not found for ${orders.map(o => o.order_id).join(", ")}`);
            return;
        }

        // Cancel any waiting "drive home" retry
        robot.pendingRoute = null;

        const best = bestStopOrder(robot.cell, given);

        const mission = {
            stops: best.order,
            index: 0,
            routeMetres: best.metres,
            separateMetres: separateTripsMetres(robot.cell, given),
            tripStart: robot.cell,
            startOdometer: robot.odometer,
            claimed: new Set(),
            // Pending orders keep their robot assignment if handed back
            originalRobot: new Map(given.map(s => [s.order.order_id,
                s.order.status === "Pending" ? (s.order.robot || "") : ""])),
            stage: "starting"
        };

        robot.mission = mission;
        updateTripCalc(robot, best, "all");
        robot.state = "starting";
        say(robot, "Starting Trip",
            `${mission.stops.length} order${mission.stops.length > 1 ? "s" : ""} · ${routeText(mission)}`);

        Promise.allSettled(mission.stops.map(stop =>
            setOrderStatus(stop.order.order_id, "In Progress", robot.name)))
            .then(results => {

                const claimedIds = mission.stops
                    .filter((stop, i) => results[i].status === "fulfilled")
                    .map(stop => stop.order.order_id);

                if (robot.mission !== mission || robot.mode !== "auto" || emergency) {
                    if (robot.mission === mission) robot.mission = null;
                    claimedIds.forEach(id =>
                        setOrderStatus(id, "Pending", mission.originalRobot.get(id)).catch(console.error));
                    return;
                }

                claimedIds.forEach(id => mission.claimed.add(id));

                if (!claimedIds.length) {
                    robot.mission = null;
                    robot.state = "idle";
                    const error = results.find(r => r.status === "rejected")?.reason;
                    say(robot, "Idle", `Could not start trip: ${error?.message || "orders unavailable"}`);
                    return;
                }

                // Some orders could not be claimed: re-plan the rest
                if (claimedIds.length < mission.stops.length) {
                    const kept = mission.stops.filter(stop => mission.claimed.has(stop.order.order_id));
                    const again = bestStopOrder(mission.tripStart, kept);
                    mission.stops = again.order;
                    updateTripCalc(robot, again, "all");
                }

                goToNextStop(robot);
            });
    }

    function goToNextStop(robot) {

        const mission = robot.mission;
        const stop = mission.stops[mission.index];
        const { order, shelf } = stop;
        const count = `${mission.index + 1}/${mission.stops.length}`;

        robot.state = "toShelf";
        mission.stage = "toShelf";
        say(robot, "Moving to Shelf",
            `Stop ${count} · ${order.item} (${order.order_id}) · ${routeText(mission)} · ${savingText(mission)}`);

        planRoute(robot, stop.cell, () => {
            faceTowards(robot, shelf.position.x, shelf.position.z);
            highlightShelf(robot, shelf);
            robot.state = "picking";
            mission.stage = "picking";
            robot.timer = clock + PICK_SECONDS;
            say(robot, "Picking", `Stop ${count} · ${order.quantity} × ${order.item} at ${shelf.shelfId}`);
        });
    }

    // Stops still to visit, and where the robot's route to them starts
    function remainingTrip(robot) {
        const mission = robot.mission;
        const left = mission.stops.slice(mission.index);
        // While driving to (or picking at) a shelf, that stop stays next
        const fixed = ["toShelf", "picking"].includes(mission.stage) ? 1 : 0;
        return { left, fixed };
    }

    // Can this robot's running trip still take more orders?
    function canExtend(robot) {
        const mission = robot.mission;
        return robot.mode === "auto" && mission && mission.claimed.size > 0 &&
            ["toShelf", "picking", "toPacking"].includes(mission.stage) &&
            mission.stops.length < capacity;
    }

    // Add new orders to a trip that is already under way
    function addToTrip(robot, orders) {

        const mission = robot.mission;
        const added = makeStops(orders);

        Promise.allSettled(added.map(stop =>
            setOrderStatus(stop.order.order_id, "In Progress", robot.name)))
            .then(results => {

                const ok = added.filter((stop, i) => results[i].status === "fulfilled");
                robot.promisedOrders = robot.promisedOrders.filter(id => !added.some(s => s.order.order_id === id));

                // The trip moved on meanwhile (placed, stopped...): hand back
                if (robot.mission !== mission || !canExtend(robot) || emergency) {
                    ok.forEach(stop => setOrderStatus(stop.order.order_id, "Pending",
                        stop.order.status === "Pending" ? (stop.order.robot || "") : "").catch(console.error));
                    requestDispatch();
                    return;
                }

                const room = capacity - mission.stops.length;
                const take = ok.slice(0, room);
                ok.slice(room).forEach(stop => setOrderStatus(stop.order.order_id, "Pending",
                    stop.order.status === "Pending" ? (stop.order.robot || "") : "").catch(console.error));
                if (!take.length) return;

                take.forEach(stop => {
                    mission.claimed.add(stop.order.order_id);
                    mission.originalRobot.set(stop.order.order_id,
                        stop.order.status === "Pending" ? (stop.order.robot || "") : "");
                });

                const { left, fixed } = remainingTrip(robot);
                const head = left.slice(0, fixed);
                const startCell = fixed ? head[0].cell : robot.cell;
                const best = bestStopOrder(startCell, [...left.slice(fixed), ...take]);
                const newLeft = [...head, ...best.order];

                mission.stops = [...mission.stops.slice(0, mission.index), ...newLeft];
                // Nothing picked yet: the whole trip was re-planned
                updateTripCalc(robot, best, mission.index + fixed === 0 ? "all" : best.order.length);

                const names = take.map(stop => stop.shelf.shelfId).join(", ");

                if (mission.stage === "toPacking") {
                    // Turn back for the new shelves before packing
                    mission.stage = "toShelf";
                    if (robot.path) {
                        robot.interrupt = () => goToNextStop(robot);
                    } else {
                        robot.pendingRoute = null;
                        goToNextStop(robot);
                    }
                    say(robot, "Moving to Shelf", `Added ${names} to this trip · ${routeText(mission)}`);
                } else if (mission.stage === "toShelf") {
                    say(robot, "Moving to Shelf", `Added ${names} to this trip · ${routeText(mission)} · ${savingText(mission)}`);
                }
            });
    }

    function choosePackingCell(robot) {

        const taken = cell => others(robot).some(other =>
            other.goal === cell ||
            other.pendingRoute?.goal === cell ||
            dist(cellX(cell), cellZ(cell), other.mesh.position.x, other.mesh.position.z) < SEPARATION
        );

        const free = packingSpots.filter(spot => !taken(spot.cell));
        const choices = free.length ? free : packingSpots;

        // Nearest drop point by walking distance, then on to the
        // depot, so robots spread over the pack stations
        return choices.reduce((best, spot) =>
            planner.walkingDistance(robot.cell, spot.cell) < planner.walkingDistance(robot.cell, best.cell) ? spot : best);
    }

    function finishPicking(robot) {

        const mission = robot.mission;

        clearHighlight(robot);
        loadPackage(robot);
        mission.stops[mission.index].picked = true;
        mission.index++;

        if (mission.index < mission.stops.length) {
            goToNextStop(robot);
            return;
        }

        const totes = mission.stops.length;

        robot.state = "toPacking";
        mission.stage = "toPacking";
        say(robot, "Moving to Packing", `Carrying ${totes} tote${totes > 1 ? "s" : ""} · ${routeText(mission)}`);

        const spot = choosePackingCell(robot);
        robot.packStation = spot.station;

        planRoute(robot, spot.cell, () => {
            faceTowards(robot, robot.mesh.position.x, spot.station.z);
            robot.state = "placing";
            mission.stage = "placing";
            robot.timer = clock + PLACE_SECONDS;
            say(robot, "Placing", `Placing ${totes} tote${totes > 1 ? "s" : ""} at ${spot.station.id}`);
        });
    }

    function finishPlacing(robot) {

        const mission = robot.mission;

        placeBoxesOnTable(robot);
        robot.state = "saving";
        mission.stage = "saving";

        Promise.allSettled(mission.stops.map(stop => setOrderStatus(stop.order.order_id, "Packing")))
            .then(results => {
                if (robot.mission !== mission) return;
                const failed = results.filter(r => r.status === "rejected").length;
                const n = mission.stops.length;
                robot.delivered += n;
                robot.trips++;
                if (mission.calc) {
                    robot.lastCalc = { ...mission.calc, driven: robot.odometer - mission.startOdometer, done: true };
                }
                robot.mission = null;
                robot.state = "idle";
                say(robot, "Idle",
                    `Delivered ${n} order${n > 1 ? "s" : ""} · ${savingText(mission)}` +
                    (failed ? ` · ${failed} status not saved` : ""));
                requestDispatch();
            });
    }

    // Unfinished orders go back to the queue
    function releaseMission(robot) {

        const mission = robot.mission;
        robot.mission = null;

        clearHighlight(robot);
        dropPackages(robot);

        if (mission && mission.stage !== "saving") {
            mission.claimed.forEach(id =>
                setOrderStatus(id, "Pending", mission.originalRobot.get(id))
                    .catch(error => console.error("Could not return order to Pending:", error)));
        }

        return Boolean(mission);
    }

    function goHome(robot, note = "Returning to depot") {

        robot.state = "toHome";
        say(robot, "Returning", note);

        planRoute(robot, robot.homeCell, () => {
            robot.mesh.rotation.y = 0;
            robot.state = "idle";
            say(robot, "Idle", "At depot · waiting for orders");
        });
    }

    function freeCharger(robot) {
        const taken = cell => others(robot).some(other =>
            other.chargerCell === cell || other.goal === cell || other.pendingRoute?.goal === cell);
        const free = chargerCells.filter(cell => !taken(cell));
        if (!free.length) return null;
        return free.reduce((best, cell) =>
            planner.walkingDistance(robot.cell, cell) < planner.walkingDistance(robot.cell, best) ? cell : best);
    }

    function chargerBusy(robot) {
        return freeCharger(robot) === null;
    }

    function goCharge(robot) {

        const chargerCell = freeCharger(robot);

        if (chargerCell === null) {
            if (robot.cell !== robot.homeCell && robot.state !== "toHome") {
                goHome(robot, "Waiting for the charger");
            } else {
                say(robot, "Waiting", `Battery ${Math.round(robot.battery)}% · charger in use`);
            }
            return;
        }

        robot.state = "toCharger";
        robot.chargerCell = chargerCell;
        say(robot, "Going to Charge", `Battery ${Math.round(robot.battery)}%`);

        planRoute(robot, chargerCell, () => {
            robot.mesh.rotation.y = 0;
            robot.state = "charging";
            say(robot, "Charging", "Charging battery");
        });
    }


    // -------------------------------------------------
    // Order allocation
    // -------------------------------------------------

    function sortOrders(orders) {
        return [...orders].sort((a, b) =>
            (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0) ||
            String(a.created_at).localeCompare(String(b.created_at)) ||
            a.id - b.id);
    }

    function requestDispatch(delay = 200) {
        clearTimeout(dispatchTimer);
        dispatchTimer = setTimeout(dispatch, delay);
    }

    // Exact extra metres of a trip for its new orders: Held-Karp
    // route with the new stops minus the route without them
    function exactExtraMetres(trip) {
        if (!trip.orders.length) return 0;
        const base = trip.baseStops || [];
        const route = stops => trip.fixed.length
            ? walk(trip.start, trip.fixed[0].cell) + bestStopOrder(trip.fixed[0].cell, stops).metres
            : bestStopOrder(trip.start, stops).metres;
        return route(trip.stops) - (trip.running ? route(base) : 0);
    }

    const exactFleetMetres = tripList => tripList.reduce((m, trip) => m + exactExtraMetres(trip), 0);

    const splitText = (tripList, before) => tripList
        .map((trip, k) => [trip.robot.name, trip.orders.length - before[k].orders.length])
        .filter(([, n]) => n > 0)
        .map(([name, n]) => `${name.replace("AMR-", "")}×${n}`)
        .join(" ");
    const assignedCount = tripList => tripList.reduce((n, trip) => n + trip.orders.length, 0);

    // Run the genetic algorithm on the non-urgent orders and compare it
    // with the greedy answer. Returns null when there is no real choice
    // (one robot, one order, or every order fixed to one robot).
    async function geneticDecision(trips, greedyTrips, normal, stopFor) {

        // Trips that can take normal orders
        const open = trips
            .map((trip, index) => ({ trip, index }))
            .filter(({ trip }) => trip.urgent !== true && (trip.size || 0) + trip.orders.length < capacity);

        if (normal.length < 2 || open.length < 2) return null;

        const allowed = normal.map(order => {
            const assigned = String(order.robot || "").toUpperCase();
            return open.map((o, t) => (!assigned || o.trip.robot.name === assigned) ? t : -1).filter(t => t >= 0);
        });
        if (!allowed.some(list => list.length > 1)) return null;

        // Items: waiting orders, then stops already on running trips
        const items = normal.map(order => ({ cell: stopFor(order).cell }));
        const pinnedTrip = normal.map(() => -1);
        open.forEach(({ trip }, t) => trip.stops.forEach(stop => { items.push({ cell: stop.cell }); pinnedTrip.push(t); }));

        // Greedy answer as the first chromosome
        const seed = normal.map(order => {
            const k = greedyTrips.findIndex(trip => trip.orders.includes(order));
            return open.findIndex(o => o.index === k);
        });

        const result = await geneticAllocate({
            items,
            orderCount: normal.length,
            pinnedTrip,
            trips: open.map(({ trip }) => ({
                anchor: trip.fixed.length ? trip.fixed[0].cell : trip.start,
                room: capacity - (trip.size || 0) - trip.orders.length
            })),
            allowed,
            penalty: normal.map(order => 5000 + 1000 * (PRIORITY_RANK[order.priority] || 1)),
            walk,
            dropMetres: cell => walk(cell, nearestDrop(cell))
        }, seed, { yield: () => new Promise(resolve => setTimeout(resolve, 0)) });

        // Trips as the genetic algorithm wants them
        const gaTrips = trips.map(trip => ({ ...trip, stops: [...trip.stops], orders: [...trip.orders] }));
        result.genes.forEach((gene, i) => {
            if (gene < 0) return;
            const trip = gaTrips[open[gene].index];
            trip.orders.push(normal[i]);
            trip.stops.push(stopFor(normal[i]));
            trip.urgent = false;
        });

        // Measure both answers the same exact way
        // (metres of urgent orders handed out before are the same in both)
        const before = exactFleetMetres(trips);
        const greedyMetres = exactFleetMetres(greedyTrips) - before;
        const gaMetres = exactFleetMetres(gaTrips) - before;
        const greedyCount = assignedCount(greedyTrips);
        const gaCount = assignedCount(gaTrips);
        const gaBetter = gaCount > greedyCount || (gaCount === greedyCount && gaMetres < greedyMetres - 0.01);
        const used = allocation.method === "ga" && gaBetter ? "ga" : "greedy";

        const run = {
            time: new Date().toLocaleTimeString(),
            orders: normal.length,
            robots: open.length,
            greedy: greedyMetres,
            ga: gaMetres,
            comparable: gaCount === greedyCount,
            used,
            generations: result.generations,
            evaluations: result.evaluations,
            population: result.population,
            ms: result.ms,
            history: result.history,
            greedyEstimate: result.greedyFitness,
            // orders per robot in each answer
            gaSplit: splitText(gaTrips, trips),
            greedySplit: splitText(greedyTrips, trips)
        };

        allocation.runs.unshift(run);
        allocation.runs.length = Math.min(allocation.runs.length, 12);
        if (run.comparable) {
            allocation.decisions++;
            allocation.greedyTotal += greedyMetres;
            allocation.gaTotal += gaMetres;
            allocation.usedSaved += used === "ga" ? greedyMetres - gaMetres : 0;
        }

        return { used, trips: gaTrips };
    }

    async function dispatch() {

        if (dispatching || emergency || !driving) return;
        dispatching = true;

        try {

            const isAvailable = robot =>
                robot.mode === "auto" && !robot.mission && !robot.interrupt &&
                (robot.state === "idle" || robot.state === "toHome");

            // Low battery robots charge before taking work
            fleet.filter(r => isAvailable(r) && r.battery < LOW_BATTERY).forEach(robot => {
                if (robot.state === "toHome" && robot.path) {
                    if (!chargerBusy(robot)) robot.interrupt = () => goCharge(robot);
                } else {
                    goCharge(robot);
                }
            });

            const data = await apiJson("/api/orders");
            if (emergency) return;

            // Re-check after waiting for the server
            const available = fleet.filter(r => isAvailable(r) && r.battery >= LOW_BATTERY);

            const fleetNames = new Set(fleet.map(r => r.name));
            // Orders being worked on, or promised to a robot that is
            // still finishing its current step
            const active = new Set([
                ...fleet.filter(r => r.mission).flatMap(r => r.mission.stops.map(s => s.order.order_id)),
                ...fleet.flatMap(r => r.promisedOrders)
            ]);

            const candidates = sortOrders(data.orders.filter(order => {
                if (active.has(order.order_id)) return false;
                const assigned = String(order.robot || "").toUpperCase();
                if (assigned && !fleetNames.has(assigned)) return false;
                // Pending orders, plus In Progress orders left over
                // from a closed page (no robot here is working on them)
                return order.status === "Pending" || order.status === "In Progress";
            }));

            const shelfOk = order => Boolean(findShelf(order.shelf_id));

            // Urgent orders are never slowed down by normal ones
            const urgent = order => order.priority === "Urgent";

            // Trips an order can go to: new trips for free robots and
            // running trips that still have room. Each order (highest
            // priority first) goes where it adds the fewest metres.
            const trips = [
                ...available.map(robot => ({
                    robot, running: false, start: robot.cell, fixed: [], stops: [], orders: [], urgent: null
                })),
                ...fleet.filter(canExtend).map(robot => {
                    const { left, fixed } = remainingTrip(robot);
                    return {
                        robot, running: true, start: robot.cell,
                        fixed: left.slice(0, fixed), stops: left.slice(fixed), orders: [],
                        baseStops: left.slice(fixed),
                        size: robot.mission.stops.length,
                        urgent: urgent(robot.mission.stops[0].order)
                    };
                })
            ];

            const tripCost = trip => tourMetres(trip.start, [...trip.fixed, ...trip.stops]);
            const stopOf = new Map();
            const stopFor = order => {
                if (!stopOf.has(order.order_id)) stopOf.set(order.order_id, makeStops([order])[0]);
                return stopOf.get(order.order_id);
            };

            // Greedy: orders one by one (highest priority first), each
            // to the trip where it adds the fewest metres
            const greedyAllocate = (tripList, orders) => {
                for (const order of orders) {

                    const stop = stopFor(order);
                    const assigned = String(order.robot || "").toUpperCase();
                    let best = null;

                    for (const trip of tripList) {
                        if (assigned && trip.robot.name !== assigned) continue;
                        if ((trip.size || 0) + trip.orders.length >= capacity) continue;
                        if (trip.urgent !== null && trip.urgent !== urgent(order)) continue;

                        const now = trip.orders.length || trip.running ? tripCost(trip) : 0;
                        const ins = cheapestInsertion(trip.start, [...trip.fixed, ...trip.stops], stop, trip.fixed.length);
                        const extra = ins.metres - now;

                        if (!best || extra < best.extra) best = { trip, extra, order: ins.order };
                    }

                    if (!best) continue;                 // no room right now: waits in the queue

                    const trip = best.trip;
                    trip.stops = best.order.slice(trip.fixed.length);
                    trip.orders.push(order);
                    trip.urgent = urgent(order);
                }
            };

            const ready = candidates.filter(shelfOk);

            // Urgent orders first, always greedy (fastest decision)
            greedyAllocate(trips, ready.filter(urgent));

            // Other orders: greedy and the genetic algorithm both split
            // them between the robots; the shorter answer is used
            const normal = ready.filter(order => !urgent(order));
            const copyTrips = list => list.map(trip => ({ ...trip, stops: [...trip.stops], orders: [...trip.orders] }));

            const greedyTrips = copyTrips(trips);
            greedyAllocate(greedyTrips, normal);

            let chosen = greedyTrips;
            const decision = await geneticDecision(trips, greedyTrips, normal, stopFor);
            if (emergency) return;
            if (decision && decision.used === "ga") chosen = decision.trips;

            trips.splice(0, trips.length, ...chosen);

            const used = trips.filter(trip => trip.orders.length && (trip.running ? canExtend(trip.robot) : isAvailable(trip.robot)));
            queueCount = candidates.length - used.reduce((n, trip) => n + trip.orders.length, 0);

            for (const trip of used) {
                const robot = trip.robot;
                robot.promisedOrders = trip.orders.map(o => o.order_id);
                if (trip.running) {
                    addToTrip(robot, trip.orders);
                } else if (robot.state === "toHome" && robot.path) {
                    robot.interrupt = () => assignBatch(robot, trip.orders);
                } else {
                    robot.promisedOrders = [];
                    assignBatch(robot, trip.orders);
                }
            }

            const freeRobots = available.filter(robot => !used.some(trip => trip.robot === robot));

            // Nothing to do: go back to the depot bay
            for (const robot of freeRobots) {
                if (robot.state === "idle" && robot.cell !== robot.homeCell) goHome(robot);
            }

        } catch (error) {

            fleet.filter(r => r.mode === "auto" && r.state === "idle")
                .forEach(r => say(r, "Idle", `Cannot reach orders: ${error.message}`));

        } finally {
            dispatching = false;
        }
    }


    // -------------------------------------------------
    // Modes, emergency, reset
    // -------------------------------------------------

    function stopAutomatic(robot) {
        robot.path = null;
        robot.pendingRoute = null;
        robot.interrupt = null;
        robot.promisedOrders = [];
        robot.onArrive = null;
        robot.chargerCell = null;
        robot.frac = 0;
        robot.hold = 0;
        clearRouteLine(robot);
    }

    function setManual(robot) {

        if (emergency || robot.mode === "manual") return;

        stopAutomatic(robot);
        const hadOrder = releaseMission(robot);

        robot.mode = "manual";
        robot.state = "manual";
        robot.manualCommand = null;

        say(robot, "Manual Control",
            hadOrder ? "Order returned to queue · hold a button to drive" : "Hold a button or use W A S D");
    }

    function setAutomatic(robot) {

        if (emergency || robot.mode === "auto") return;

        robot.manualCommand = null;

        // Snap back onto the planning grid, clear of other robots
        const p = robot.mesh.position;
        const snap = planner.nearestFreeCell(p.x, p.z, cell =>
            others(robot).every(o =>
                dist(cellX(cell), cellZ(cell), o.mesh.position.x, o.mesh.position.z) >= SEPARATION));

        if (snap !== null) {
            robot.cell = snap;
            p.x = cellX(snap);
            p.z = cellZ(snap);
        }

        robot.goal = robot.cell;
        robot.mode = "auto";
        robot.state = "idle";
        say(robot, "Automatic", "Looking for orders");
        requestDispatch(100);
    }

    function emergencyStop() {

        emergency = true;

        fleet.forEach(robot => {
            stopAutomatic(robot);
            releaseMission(robot);
            robot.manualCommand = null;
            robot.speed = 0;
            say(robot, "Emergency Stop", "Stopped · press Reset Fleet");
        });
    }

    function resetFleet() {

        emergency = false;

        fleet.forEach(robot => {
            stopAutomatic(robot);
            releaseMission(robot);
            robot.mode = "auto";
            robot.state = "idle";
            robot.manualCommand = null;
            robot.cell = robot.goal = robot.homeCell;
            robot.mesh.position.x = cellX(robot.homeCell);
            robot.mesh.position.z = cellZ(robot.homeCell);
            robot.mesh.rotation.y = 0;
            robot.lastX = robot.mesh.position.x;
            robot.lastZ = robot.mesh.position.z;
            say(robot, "Idle", "At depot · waiting for orders");
        });

        requestDispatch(100);
    }


    // -------------------------------------------------
    // Manual driving
    // -------------------------------------------------

    function blockedForManual(robot, x, z) {

        if (x < DRIVE_BOUNDS.xMin || x > DRIVE_BOUNDS.xMax ||
            z < DRIVE_BOUNDS.zMin || z > DRIVE_BOUNDS.zMax) return true;

        if (obstacles.some(o =>
            Math.abs(x - o.x) < o.halfX + ROBOT_RADIUS &&
            Math.abs(z - o.z) < o.halfZ + ROBOT_RADIUS)) return true;

        // Do not get closer than the safe distance to another robot
        const p = robot.mesh.position;
        return others(robot).some(o => {
            const q = o.mesh.position;
            const after = dist(x, z, q.x, q.z);
            return after < SAFE_DISTANCE && after < dist(p.x, p.z, q.x, q.z);
        });
    }

    function updateManual(robot, dt) {

        const command = robot.manualCommand;
        if (!command) return;

        const angle = robot.mesh.rotation.y;

        if (command === "rotateLeft") { robot.mesh.rotation.y += MANUAL_TURN * dt; return; }
        if (command === "rotateRight") { robot.mesh.rotation.y -= MANUAL_TURN * dt; return; }

        const fx = -Math.sin(angle), fz = -Math.cos(angle);   // front is local -Z
        const rx = Math.cos(angle), rz = -Math.sin(angle);
        const step = MANUAL_SPEED * dt;

        let mx = 0, mz = 0;
        if (command === "forward") { mx = fx * step; mz = fz * step; }
        if (command === "backward") { mx = -fx * step; mz = -fz * step; }
        if (command === "left") { mx = -rx * step; mz = -rz * step; }
        if (command === "right") { mx = rx * step; mz = rz * step; }

        const p = robot.mesh.position;

        if (!blockedForManual(robot, p.x + mx, p.z + mz)) {
            p.x += mx; p.z += mz;
        } else if (!blockedForManual(robot, p.x + mx, p.z)) {
            p.x += mx;
        } else if (!blockedForManual(robot, p.x, p.z + mz)) {
            p.z += mz;
        } else {
            say(robot, "Manual Driving", "Blocked");
        }
    }

    function startDriving(command) {
        const robot = fleet[selected];
        if (emergency || robot.mode !== "manual") return;
        robot.manualCommand = command;
        say(robot, "Manual Driving", COMMAND_LABELS[command]);
    }

    function stopDriving() {
        const robot = fleet[selected];
        if (!robot.manualCommand) return;
        robot.manualCommand = null;
        if (robot.mode === "manual" && !emergency) say(robot, "Manual Control", "Stopped");
    }


    // -------------------------------------------------
    // Dashboard
    // -------------------------------------------------

    const ui = {
        list: document.getElementById("fleet-list"),
        title: document.getElementById("selected-robot-title"),
        status: document.getElementById("robot-status"),
        name: document.getElementById("robot-name"),
        battery: document.getElementById("robot-battery"),
        speed: document.getElementById("robot-speed"),
        task: document.getElementById("robot-task"),
        queue: document.getElementById("robot-queue"),
        autoMode: document.getElementById("auto-mode"),
        manualMode: document.getElementById("manual-mode"),
        autoLabel: document.getElementById("auto-mode-label"),
        manualLabel: document.getElementById("manual-mode-label"),
        manualStatus: document.getElementById("manual-control-status"),
        stop: document.getElementById("stop"),
        emergency: document.getElementById("emergency-stop"),
        reset: document.getElementById("reset-robot")
    };

    const driveButtons = {
        forward: document.getElementById("forward"),
        backward: document.getElementById("backward"),
        left: document.getElementById("left"),
        right: document.getElementById("right"),
        rotateLeft: document.getElementById("rotate-left"),
        rotateRight: document.getElementById("rotate-right")
    };

    const listItems = fleet.map(robot => {

        const button = document.createElement("button");
        button.type = "button";
        button.className = "fleet-item";
        button.innerHTML = `
            <span class="fleet-dot" style="background:${robot.css}"></span>
            <span class="fleet-name">${robot.name}</span>
            <span class="fleet-state"></span>
            <span class="fleet-battery"></span>
        `;
        button.addEventListener("click", () => selectRobot(robot.index));
        ui.list?.appendChild(button);
        return button;
    });

    function selectRobot(index) {
        stopDriving();
        selected = index;
        renderDashboard();
    }

    function liveStatus(robot) {
        if (emergency) return ["Emergency Stop", robot.task];
        if (robot.pendingRoute) return ["Waiting for Route", robot.pendingRoute.reason];
        if (robot.hold > 0.25 && robot.blocker) return ["Giving Way", `Letting ${robot.blocker.name} pass · ${robot.task}`];
        return [robot.status, robot.task];
    }

    function renderDashboard() {

        fleet.forEach((robot, i) => {
            const item = listItems[i];
            const [status] = liveStatus(robot);
            item.classList.toggle("selected", i === selected);
            item.setAttribute("aria-pressed", String(i === selected));
            item.querySelector(".fleet-state").textContent =
                robot.mode === "manual" ? `Manual · ${status}` : status;
            item.querySelector(".fleet-battery").textContent = `${Math.round(robot.battery)}%`;
        });

        const robot = fleet[selected];
        const [status, task] = liveStatus(robot);

        if (ui.title) {
            ui.title.textContent = robot.name;
            ui.title.style.borderColor = robot.css;
        }
        if (ui.status) ui.status.textContent = status;
        if (ui.name) ui.name.textContent = robot.name;
        if (ui.battery) ui.battery.textContent = `${Math.round(robot.battery)}%`;
        if (ui.speed) ui.speed.textContent = `${robot.speed.toFixed(1)} m/s`;
        if (ui.task) ui.task.textContent = task;
        if (ui.queue) ui.queue.textContent = driving
            ? `${queueCount} waiting`
            : "Robots are being driven in another tab";

        const manualActive = robot.mode === "manual" && !emergency;

        Object.values(driveButtons).forEach(button => { if (button) button.disabled = !manualActive; });
        if (ui.stop) ui.stop.disabled = !manualActive;

        if (ui.manualStatus) {
            ui.manualStatus.textContent = emergency ? "⛔ Emergency"
                : manualActive ? `🔓 Driving ${robot.name}` : "🔒 Locked";
        }

        if (ui.autoMode) { ui.autoMode.checked = robot.mode === "auto"; ui.autoMode.disabled = emergency; }
        if (ui.manualMode) { ui.manualMode.checked = robot.mode === "manual"; ui.manualMode.disabled = emergency; }
        ui.autoLabel?.classList.toggle("active", robot.mode === "auto");
        ui.manualLabel?.classList.toggle("active", robot.mode === "manual");
    }


    // -------------------------------------------------
    // Safety: how close robots get to each other
    // -------------------------------------------------

    function checkSeparation() {

        let now = Infinity;

        for (let i = 0; i < fleet.length; i++) {
            for (let j = i + 1; j < fleet.length; j++) {

                const a = fleet[i].mesh.position;
                const b = fleet[j].mesh.position;
                const d = dist(a.x, a.z, b.x, b.z);
                const key = `${i}-${j}`;

                if (d < now) now = d;
                if (d < safety.closest) {
                    safety.closest = d;
                    safety.closestPair = `${fleet[i].name} & ${fleet[j].name}`;
                }

                // Count each time a pair comes inside the limit (not every frame)
                if (d < SAFE_DISTANCE) {
                    if (!safety.insideSafe.has(key)) { safety.insideSafe.add(key); safety.closeEvents++; }
                } else {
                    safety.insideSafe.delete(key);
                }

                if (d < 2 * ROBOT_RADIUS) {
                    if (!safety.touching.has(key)) { safety.touching.add(key); safety.collisions++; }
                } else {
                    safety.touching.delete(key);
                }
            }
        }

        safety.now = now;
    }


    // -------------------------------------------------
    // Route optimization panel (below the 3D view)
    // -------------------------------------------------

    const routePanel = {
        safety: document.getElementById("route-safety"),
        body: document.getElementById("route-fleet-body"),
        foot: document.getElementById("route-fleet-foot"),
        detail: document.getElementById("route-detail"),
        capacity: document.getElementById("route-capacity")
    };

    const esc = text => String(text ?? "").replace(/[&<>"']/g, ch =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
    const m0 = metres => Number.isFinite(metres) ? `${Math.round(metres).toLocaleString()} m` : "–";
    const m1 = metres => Number.isFinite(metres) ? `${metres.toFixed(1)} m` : "–";
    const pct = (part, whole) => whole > 0 ? Math.round(100 * part / whole) : 0;

    function tripView(robot) {
        const mission = robot.mission;
        if (mission?.calc) {
            const picked = mission.index;
            return {
                calc: mission.calc,
                live: true,
                picked,
                driven: robot.odometer - mission.startOdometer,
                state: mission.stage === "toPacking" || mission.stage === "placing" || mission.stage === "saving"
                    ? `Delivering ${mission.stops.length}`
                    : `Picking ${picked}/${mission.stops.length}`
            };
        }
        if (robot.lastCalc) {
            return { calc: robot.lastCalc, live: false, picked: robot.lastCalc.stops, driven: robot.lastCalc.driven, state: "Last trip done" };
        }
        return null;
    }

    function methodText(calc) {
        const n = calc.stops;
        if (calc.method === "held-karp" && calc.scope === "all") {
            return `<b>Held-Karp dynamic programming</b> — ${n} stops can be visited in ` +
                `${n}! = <b>${calc.possible.toLocaleString()}</b> different orders. Instead of trying each one, ` +
                `it builds the shortest route to every subset of stops ending at every stop ` +
                `(${calc.states.toLocaleString()} sub-routes, ${calc.ms.toFixed(1)} ms) and keeps the best. ` +
                `Result: the <b>guaranteed shortest</b> route.`;
        }
        if (calc.method === "held-karp") {
            return `<b>Re-planned mid-trip</b> — new orders joined while the robot was working, so the ` +
                `${calc.scope} stops not yet started were re-ordered exactly with Held-Karp ` +
                `(${calc.states.toLocaleString()} sub-routes, ${calc.ms.toFixed(1)} ms). Shelves already visited keep their place.`;
        }
        if (calc.method === "insertion-2opt") {
            return `<b>Cheapest insertion + 2-opt</b> — more than ${EXACT_STOPS} stops, so a fast near-optimal method is used.`;
        }
        return "Single stop: nothing to order.";
    }

    function renderRoutePanel() {

        if (!routePanel.body) return;

        renderGaPanel();

        if (routePanel.capacity) routePanel.capacity.textContent = String(capacity);

        // Safety line
        if (routePanel.safety) {
            const closest = Number.isFinite(safety.closest) ? safety.closest : null;
            const ok = safety.collisions === 0;
            routePanel.safety.innerHTML =
                `<span class="route-safety-badge ${ok ? "ok" : "bad"}">${ok ? "✔ 0 collisions" : `✖ ${safety.collisions} collision${safety.collisions > 1 ? "s" : ""}`}</span>` +
                `<span>Closest two robots right now: <b>${m1(safety.now)}</b></span>` +
                `<span>Closest ever: <b>${closest ? m1(closest) : "–"}</b>${closest ? ` (${esc(safety.closestPair)})` : ""}</span>` +
                `<span>Planner keeps <b>${SEPARATION} m</b> apart · safety stop below <b>${SAFE_DISTANCE} m</b> ` +
                `(${safety.closeEvents} time${safety.closeEvents === 1 ? "" : "s"}) · bodies touch below <b>${(2 * ROBOT_RADIUS).toFixed(1)} m</b></span>`;
        }

        // Fleet table
        const totals = { orders: 0, optimized: 0, entered: 0, nearest: 0, separate: 0, driven: 0, delivered: 0 };

        routePanel.body.innerHTML = fleet.map((robot, i) => {

            const view = tripView(robot);
            totals.delivered += robot.delivered;
            const selectedCls = i === selected ? " selected" : "";
            const name = `<td><span class="route-dot" style="background:${robot.css}"></span>${esc(robot.name)}</td>`;

            if (!view) {
                return `<tr data-robot="${i}" class="${selectedCls}">${name}<td class="muted">${esc(robot.status)}</td>` +
                    `<td colspan="7" class="muted">No trip yet</td><td>${robot.delivered}</td></tr>`;
            }

            const c = view.calc;
            totals.orders += c.stops;
            totals.optimized += c.optimized;
            totals.entered += c.entered;
            totals.nearest += c.nearest;
            totals.separate += c.separate;
            totals.driven += view.driven;

            const saved = c.separate - c.optimized;

            return `<tr data-robot="${i}" class="${selectedCls}">${name}` +
                `<td>${esc(view.state)}</td>` +
                `<td>${c.stops}</td>` +
                `<td class="best">${m0(c.optimized)}</td>` +
                `<td>${m0(c.entered)}</td>` +
                `<td>${m0(c.nearest)}</td>` +
                `<td>${m0(c.separate)}</td>` +
                `<td class="saved">${m0(saved)} <small>(${pct(saved, c.separate)}%)</small></td>` +
                `<td>${m0(view.driven)}</td>` +
                `<td>${robot.delivered}</td></tr>`;
        }).join("");

        if (routePanel.foot) {
            const saved = totals.separate - totals.optimized;
            routePanel.foot.innerHTML = totals.orders
                ? `<tr><td>Fleet</td><td></td><td>${totals.orders}</td><td class="best">${m0(totals.optimized)}</td>` +
                  `<td>${m0(totals.entered)}</td><td>${m0(totals.nearest)}</td><td>${m0(totals.separate)}</td>` +
                  `<td class="saved">${m0(saved)} <small>(${pct(saved, totals.separate)}%)</small></td>` +
                  `<td>${m0(totals.driven)}</td><td>${totals.delivered}</td></tr>`
                : "";
        }

        // Selected robot: full calculation
        if (!routePanel.detail) return;

        const robot = fleet[selected];
        const view = tripView(robot);

        if (!view) {
            routePanel.detail.innerHTML =
                `<h3><span class="route-dot" style="background:${robot.css}"></span>${esc(robot.name)}</h3>` +
                `<p class="muted">No trip yet. Click another robot in the table, or give ${esc(robot.name)} some orders.</p>`;
            return;
        }

        const c = view.calc;
        const bars = [
            ["Optimized route (used)", c.optimized, true],
            ["Nearest shelf next (greedy)", c.nearest, false],
            ["In the order entered", c.entered, false],
            ["One trip per order", c.separate, false]
        ];
        const longest = Math.max(...bars.map(b => b[1]));

        const legRows = c.legs.map((leg, k) => {
            const done = view.live ? (leg.pack ? false : k < view.picked) : true;
            return `<tr class="${done ? "done" : ""}${view.live && k === view.picked ? " current" : ""}">` +
                `<td>${k + 1}</td><td>${esc(leg.from)}</td><td>${esc(leg.to)}</td>` +
                `<td>${leg.pack ? "Drop all totes" : `${esc(leg.item)} <small>${esc(leg.order)}</small>`}</td>` +
                `<td>${m1(leg.metres)}</td><td>${m1(leg.total)}</td>` +
                `<td>${done ? "✓" : view.live && k === view.picked ? "▶" : ""}</td></tr>`;
        }).join("");

        routePanel.detail.innerHTML =
            `<h3><span class="route-dot" style="background:${robot.css}"></span>${esc(robot.name)} · ` +
            `${view.live ? "current trip" : "last trip"} · ${c.stops} order${c.stops > 1 ? "s" : ""} from ${esc(c.startName)}</h3>` +

            `<p class="route-method">${methodText(c)}</p>` +

            `<div class="route-compare">` + bars.map(([label, metres, best]) =>
                `<div class="route-bar-row"><span class="route-bar-label">${label}</span>` +
                `<span class="route-bar-track"><span class="route-bar${best ? " best" : ""}" ` +
                `style="width:${(100 * metres / longest).toFixed(1)}%;${best ? `background:${robot.css}` : ""}"></span></span>` +
                `<span class="route-bar-value">${m0(metres)}${best ? "" : ` <small>+${pct(metres - c.optimized, c.optimized)}%</small>`}</span></div>`
            ).join("") + `</div>` +

            `<p class="route-formula">Saving = one trip per order − optimized = ${m0(c.separate)} − ${m0(c.optimized)} = ` +
            `<b>${m0(c.separate - c.optimized)}</b> (${pct(c.separate - c.optimized, c.separate)}% less driving). ` +
            `Versus driving in the order entered (${esc(c.enteredOrder.join(" → "))}): ` +
            `<b>${m0(c.entered - c.optimized)}</b> shorter.</p>` +

            `<p class="route-formula">Planned ${m0(c.optimized)} · driven ${view.live ? "so far" : ""} <b>${m0(view.driven)}</b>` +
            `${view.live ? "" : ` (difference ${view.driven >= c.optimized ? "+" : "−"}${m0(Math.abs(view.driven - c.optimized))}: giving way to other robots and the free pack-station spot it used)`}. ` +
            `Distances are walking metres on the 0.5 m floor grid around the racks, not straight lines.</p>` +

            `<table class="route-legs"><thead><tr><th>#</th><th>From</th><th>To</th><th>Item</th>` +
            `<th>Leg</th><th>Total</th><th></th></tr></thead><tbody>${legRows}</tbody></table>`;
    }

    // Genetic algorithm vs greedy
    const gaPanel = {
        method: document.getElementById("alloc-method"),
        population: document.getElementById("ga-population"),
        summary: document.getElementById("ga-summary"),
        chart: document.getElementById("ga-chart"),
        runs: document.getElementById("ga-runs")
    };

    if (gaPanel.method) {
        gaPanel.method.value = allocation.method;
        gaPanel.method.addEventListener("change", () => {
            allocation.method = gaPanel.method.value === "greedy" ? "greedy" : "ga";
            localStorage.setItem(ALLOC_KEY, allocation.method);
        });
    }
    if (gaPanel.population) gaPanel.population.textContent = String(GA_DEFAULTS.population);

    function convergenceChart(run) {

        const W = 560, H = 210, L = 58, R = 110, TOP = 14, B = 34;
        const values = run.history;
        const top = Math.max(run.greedyEstimate, ...values);
        const bottom = Math.min(...values);
        const pad = Math.max(1, (top - bottom) * 0.15);
        const y0 = bottom - pad, y1 = top + pad;
        const x = g => L + (W - L - R) * (values.length > 1 ? g / (values.length - 1) : 0);
        const y = v => TOP + (H - TOP - B) * (1 - (v - y0) / (y1 - y0));
        const points = values.map((v, g) => `${x(g).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
        const last = values[values.length - 1];
        const ticks = [y0 + pad, (y0 + y1) / 2, y1 - pad];

        return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Best allocation metres per generation: ` +
            `from ${Math.round(values[0])} m to ${Math.round(last)} m over ${values.length - 1} generations; greedy ${Math.round(run.greedyEstimate)} m">` +
            ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="ga-grid"/>` +
                `<text x="${L - 8}" y="${y(v) + 4}" class="ga-axis" text-anchor="end">${Math.round(v)} m</text>`).join("") +
            `<line x1="${L}" x2="${W - R}" y1="${y(run.greedyEstimate)}" y2="${y(run.greedyEstimate)}" class="ga-greedy"/>` +
            `<text x="${W - R + 8}" y="${y(run.greedyEstimate) + 4}" class="ga-label">Greedy ${Math.round(run.greedyEstimate)} m</text>` +
            `<polyline points="${points}" class="ga-line"/>` +
            `<circle cx="${x(values.length - 1)}" cy="${y(last)}" r="4" class="ga-dot"/>` +
            `<text x="${W - R + 8}" y="${y(last) + (Math.abs(y(last) - y(run.greedyEstimate)) < 14 ? 16 : 4)}" class="ga-label strong">GA ${Math.round(last)} m</text>` +
            `<text x="${L}" y="${H - 10}" class="ga-axis">generation 0</text>` +
            `<text x="${W - R}" y="${H - 10}" class="ga-axis" text-anchor="end">${values.length - 1}</text>` +
            `</svg>`;
    }

    function renderGaPanel() {

        if (!gaPanel.summary) return;

        const a = allocation;
        const saved = a.greedyTotal - a.gaTotal;
        const last = a.runs[0];

        gaPanel.summary.innerHTML = [
            ["Decisions compared", a.decisions],
            ["Fleet metres · greedy", m0(a.greedyTotal)],
            ["Fleet metres · genetic", m0(a.gaTotal)],
            ["Genetic saves", a.decisions ? `${m0(saved)} (${pct(saved, a.greedyTotal)}%)` : "–"],
            ["Last run", last ? `${last.generations} generations · ${last.evaluations.toLocaleString()} allocations tried · ${Math.round(last.ms)} ms` : "waiting for orders"]
        ].map(([label, value]) => `<div class="ga-stat"><span>${label}</span><b>${value}</b></div>`).join("");

        if (gaPanel.chart) {
            gaPanel.chart.innerHTML = last
                ? convergenceChart(last) +
                  `<p class="ga-note">Line: shortest allocation found so far (quick route estimate inside the algorithm). ` +
                  `The table measures both final answers exactly.</p>`
                : `<p class="muted">The chart appears when at least 2 orders can go to 2 or more robots.</p>`;
        }

        if (gaPanel.runs) {
            gaPanel.runs.innerHTML = a.runs.length
                ? a.runs.map(run => {
                    const d = run.greedy - run.ga;
                    return `<tr title="Greedy: ${esc(run.greedySplit)} | Genetic: ${esc(run.gaSplit)}">` +
                        `<td>${esc(run.time)}</td><td>${run.orders}</td><td>${run.robots}</td>` +
                        `<td>${m0(run.greedy)}</td><td class="best">${m0(run.ga)}</td>` +
                        `<td class="${d > 0.5 ? "saved" : ""}">${run.comparable ? `${m0(d)} <small>(${pct(d, run.greedy)}%)</small>` : "<small>more orders placed</small>"}</td>` +
                        `<td>${run.generations} <small>${Math.round(run.ms)} ms</small></td>` +
                        `<td><span class="ga-used ${run.used}">${run.used === "ga" ? "Genetic" : "Greedy"}</span></td></tr>`;
                }).join("")
                : `<tr><td colspan="8" class="muted">No decision yet</td></tr>`;
        }
    }

    routePanel.body?.addEventListener("click", event => {
        const row = event.target.closest("tr[data-robot]");
        if (row) { selectRobot(Number(row.dataset.robot)); renderRoutePanel(); }
    });


    // -------------------------------------------------
    // Event listeners
    // -------------------------------------------------

    ui.autoMode?.addEventListener("change", () => {
        if (ui.autoMode.checked) setAutomatic(fleet[selected]);
        renderDashboard();
    });

    ui.manualMode?.addEventListener("change", () => {
        if (ui.manualMode.checked) setManual(fleet[selected]);
        renderDashboard();
    });

    Object.entries(driveButtons).forEach(([command, button]) => {
        if (!button) return;
        button.addEventListener("pointerdown", event => {
            event.preventDefault();
            button.setPointerCapture?.(event.pointerId);
            startDriving(command);
        });
        ["pointerup", "pointercancel", "lostpointercapture"].forEach(type =>
            button.addEventListener(type, stopDriving));
        button.addEventListener("keydown", event => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); startDriving(command); }
        });
        button.addEventListener("keyup", event => {
            if (event.key === "Enter" || event.key === " ") stopDriving();
        });
    });

    ui.stop?.addEventListener("click", stopDriving);
    ui.emergency?.addEventListener("click", () => { emergencyStop(); renderDashboard(); });
    ui.reset?.addEventListener("click", () => { resetFleet(); renderDashboard(); });

    const typing = target => target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);

    window.addEventListener("keydown", event => {
        const robot = fleet[selected];
        if (robot.mode !== "manual" || emergency || typing(event.target)) return;
        if (event.key === " ") { event.preventDefault(); stopDriving(); return; }
        const command = KEY_COMMANDS[event.key];
        if (command) {
            event.preventDefault();
            if (robot.manualCommand !== command) startDriving(command);
        }
    });

    window.addEventListener("keyup", event => {
        if (KEY_COMMANDS[event.key] === fleet[selected].manualCommand) stopDriving();
    });

    window.addEventListener("blur", stopDriving);

    // Click a robot in the 3D view to select it
    if (canvas && camera) {

        const raycaster = new THREE.Raycaster();
        const pointer = new THREE.Vector2();
        let downAt = null;

        canvas.addEventListener("pointerdown", e => { downAt = [e.clientX, e.clientY]; });

        canvas.addEventListener("pointerup", e => {
            // Ignore drags (camera orbit)
            if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
            const box = canvas.getBoundingClientRect();
            pointer.x = ((e.clientX - box.left) / box.width) * 2 - 1;
            pointer.y = -((e.clientY - box.top) / box.height) * 2 + 1;
            raycaster.setFromCamera(pointer, camera);
            const hit = raycaster.intersectObjects(fleet.map(r => r.mesh), true)[0];
            if (!hit) return;
            const robot = fleet.find(r => { let o = hit.object; while (o) { if (o === r.mesh) return true; o = o.parent; } return false; });
            if (robot) selectRobot(robot.index);
        });
    }


    // -------------------------------------------------
    // Frame update
    // -------------------------------------------------

    function update(dt) {

        clock += dt;

        for (const robot of fleet) {

            if (!emergency) {

                if (robot.mode === "manual") {
                    updateManual(robot, dt);
                } else if (robot.path) {
                    advance(robot, dt);
                } else if (robot.pendingRoute && clock >= robot.retryAt) {
                    const { goal, onArrive } = robot.pendingRoute;
                    planRoute(robot, goal, onArrive);
                }

                if (robot.state === "picking" && clock >= robot.timer) finishPicking(robot);
                else if (robot.state === "placing" && clock >= robot.timer) finishPlacing(robot);
                else if (robot.state === "charging") {
                    robot.battery = Math.min(100, robot.battery + CHARGE_RATE * dt);
                    if (robot.battery >= 100) {
                        robot.state = "idle";
                        robot.chargerCell = null;
                        say(robot, "Idle", "Fully charged");
                        requestDispatch();
                    }
                }
            }

            // Speed and battery from the distance actually travelled
            const p = robot.mesh.position;
            const travelled = Math.hypot(p.x - robot.lastX, p.z - robot.lastZ);
            robot.lastX = p.x;
            robot.lastZ = p.z;

            if (dt > 0) {
                robot.speed = robot.speed * 0.85 + (travelled / dt) * 0.15;
                if (robot.speed < 0.05) robot.speed = 0;
            }

            robot.battery = Math.max(0, robot.battery - travelled * BATTERY_PER_METRE);
            robot.odometer += travelled;
        }

        if (driving) checkSeparation();

        uiTimer += dt;
        if (uiTimer > 0.15) {
            uiTimer = 0;
            renderDashboard();
        }

        calcTimer += dt;
        if (calcTimer > 0.5) {
            calcTimer = 0;
            renderRoutePanel();
        }
    }


    // -------------------------------------------------
    // Start
    // -------------------------------------------------

    // An order opened from Order Details (?order=...) is picked up
    // by the normal allocation, so just tidy the address bar.
    if (new URLSearchParams(window.location.search).has("order")) {
        history.replaceState(null, "", window.location.pathname);
    }

    // Only one browser tab may drive the fleet; otherwise two tabs
    // would each run their own robots and claim the same orders.
    // Other tabs wait and take over when the driving tab closes.
    function takeOverFleet() {
        driving = true;
        fleet.forEach(robot => { if (robot.state === "idle") say(robot, "Idle", "At depot · waiting for orders"); });
        renderDashboard();
        requestDispatch(300);
    }

    if (navigator.locks) {
        fleet.forEach(robot => say(robot, "Standby", "Fleet is running in another tab of this dashboard"));
        navigator.locks.request("warehousex-fleet-driver", () => {
            takeOverFleet();
            return new Promise(() => {});      // hold the lock while this tab is open
        });
    } else {
        takeOverFleet();
    }

    renderDashboard();
    renderRoutePanel();
    setInterval(() => requestDispatch(0), POLL_MS);

    // For debugging and tests
    window.warehouseFleet = {
        robots: fleet,
        planStats,
        safety,
        allocation,
        positions: () => fleet.map(r => ({
            name: r.name, x: r.mesh.position.x, z: r.mesh.position.z,
            state: r.state, mode: r.mode, holding: r.hold > 0
        }))
    };

    return { update, robots: fleet };
}
