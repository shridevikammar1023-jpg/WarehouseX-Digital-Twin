// =====================================================
// WarehouseX Path Planner
// -----------------------------------------------------
// 1. Occupancy grid (0.5 m cells) with shelves, the
//    charger and the packing table as obstacles, inflated
//    by the robot radius.
// 2. BFS distance fields: true walking distance used for
//    task allocation and as the A* heuristic.
// 3. Space-time A* (cooperative A* / prioritised
//    planning): every robot plans around the timed routes
//    other robots have already reserved, so routes never
//    bring two robots closer than SEPARATION metres.
// =====================================================

import { DRIVE_BOUNDS } from "./warehouse_layout.js";

export const CELL = 0.5;

const X_MIN = DRIVE_BOUNDS.xMin;
const X_MAX = DRIVE_BOUNDS.xMax;
const Z_MIN = DRIVE_BOUNDS.zMin;
const Z_MAX = DRIVE_BOUNDS.zMax;

export const COLS = Math.round((X_MAX - X_MIN) / CELL) + 1;
export const ROWS = Math.round((Z_MAX - Z_MIN) / CELL) + 1;
const CELL_COUNT = COLS * ROWS;

const ROBOT_RADIUS = 0.8;

// Minimum centre distance between robots in a plan (m)
export const SEPARATION = 2.4;

const TURN_PENALTY = 0.4;
const WAIT_COST = 1.05;
const MAX_EXPANSIONS = 200000;
const MAX_STEPS = 1600;             // 1600 steps × 0.5 m: enough for any route here

// A search that runs longer than this gives up and is retried
// a moment later (keeps the animation smooth)
const TIME_BUDGET_MS = 40;

// Weighted A*: trusting the distance heuristic a little more
// than plain A* makes searches on this big floor far faster;
// routes stay within a few percent of the shortest.
const H = globalThis.__PLANNER_H ?? 1.15;

// 4-connected moves: +x, -x, +z, -z
const MOVES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const NO_DIR = 4;


// -----------------------------------------------------
// Cell helpers
// -----------------------------------------------------

export function cellOf(x, z) {
    const i = Math.min(COLS - 1, Math.max(0, Math.round((x - X_MIN) / CELL)));
    const j = Math.min(ROWS - 1, Math.max(0, Math.round((z - Z_MIN) / CELL)));
    return j * COLS + i;
}

export function cellX(cell) {
    return X_MIN + (cell % COLS) * CELL;
}

export function cellZ(cell) {
    return Z_MIN + Math.floor(cell / COLS) * CELL;
}

function distance(x1, z1, x2, z2) {
    return Math.hypot(x1 - x2, z1 - z2);
}


// -----------------------------------------------------
// Min-heap for A*
// -----------------------------------------------------

// Lower f first; on a tie prefer the node that got further (higher g)
const before = (a, b) => a.f < b.f || (a.f === b.f && a.g > b.g);

class MinHeap {

    constructor() {
        this.items = [];
    }

    get size() {
        return this.items.length;
    }

    push(node) {
        const items = this.items;
        items.push(node);
        let i = items.length - 1;
        while (i > 0) {
            const parent = (i - 1) >> 1;
            if (!before(node, items[parent])) break;
            items[i] = items[parent];
            i = parent;
        }
        items[i] = node;
    }

    pop() {
        const items = this.items;
        const top = items[0];
        const last = items.pop();
        if (items.length) {
            let i = 0;
            const n = items.length;
            while (true) {
                let child = 2 * i + 1;
                if (child >= n) break;
                if (child + 1 < n && before(items[child + 1], items[child])) child++;
                if (!before(items[child], last)) break;
                items[i] = items[child];
                i = child;
            }
            items[i] = last;
        }
        return top;
    }
}


// -----------------------------------------------------
// Planner
// -----------------------------------------------------

export function createPathPlanner({ obstacles }) {

    // Static occupancy grid
    const blocked = new Uint8Array(CELL_COUNT);

    for (let cell = 0; cell < CELL_COUNT; cell++) {
        const x = cellX(cell);
        const z = cellZ(cell);
        blocked[cell] = obstacles.some(o =>
            Math.abs(x - o.x) < o.halfX + ROBOT_RADIUS &&
            Math.abs(z - o.z) < o.halfZ + ROBOT_RADIUS
        ) ? 1 : 0;
    }

    // Precomputed lookup tables (fast inner loop)
    const XS = new Float64Array(CELL_COUNT);
    const ZS = new Float64Array(CELL_COUNT);
    const NEIGHBOUR = new Int32Array(CELL_COUNT * 4).fill(-1);

    for (let cell = 0; cell < CELL_COUNT; cell++) {
        XS[cell] = cellX(cell);
        ZS[cell] = cellZ(cell);
        const i = cell % COLS;
        const j = Math.floor(cell / COLS);
        for (let d = 0; d < 4; d++) {
            const ni = i + MOVES[d][0];
            const nj = j + MOVES[d][1];
            if (ni < 0 || nj < 0 || ni >= COLS || nj >= ROWS) continue;
            const next = nj * COLS + ni;
            if (!blocked[next]) NEIGHBOUR[cell * 4 + d] = next;
        }
    }

    function neighbours(cell) {
        const result = [];
        for (let d = 0; d < 4; d++) {
            const next = NEIGHBOUR[cell * 4 + d];
            if (next >= 0) result.push([next, d]);
        }
        return result;
    }

    // Nearest free cell to a point (used for stop points and
    // for snapping a manually driven robot back onto the grid)
    function nearestFreeCell(x, z, isOk = () => true) {

        const start = cellOf(x, z);
        const seen = new Uint8Array(CELL_COUNT);
        const queue = [start];
        seen[start] = 1;

        for (let head = 0; head < queue.length; head++) {
            const cell = queue[head];
            if (!blocked[cell] && isOk(cell)) return cell;
            const i = cell % COLS;
            const j = Math.floor(cell / COLS);
            for (const [di, dj] of MOVES) {
                const ni = i + di;
                const nj = j + dj;
                if (ni < 0 || nj < 0 || ni >= COLS || nj >= ROWS) continue;
                const next = nj * COLS + ni;
                if (!seen[next]) {
                    seen[next] = 1;
                    queue.push(next);
                }
            }
        }

        return null;
    }

    // BFS distance field (in cells) to a goal, cached
    const fieldCache = new Map();

    function distanceField(goal) {

        if (fieldCache.has(goal)) return fieldCache.get(goal);

        const field = new Float64Array(CELL_COUNT).fill(Infinity);
        field[goal] = 0;
        const queue = [goal];

        for (let head = 0; head < queue.length; head++) {
            const cell = queue[head];
            for (const [next] of neighbours(cell)) {
                if (field[next] === Infinity) {
                    field[next] = field[cell] + 1;
                    queue.push(next);
                }
            }
        }

        fieldCache.set(goal, field);
        return field;
    }

    // BFS from start to goal avoiding cells too close to the
    // given stationary robots
    const seenStamp = new Uint32Array(CELL_COUNT);
    let stamp = 0;

    function reachableAround(start, goal, still, tooCloseTo) {

        stamp++;
        const queue = [start];
        seenStamp[start] = stamp;

        for (let head = 0; head < queue.length; head++) {
            const cell = queue[head];
            if (cell === goal) return true;
            for (let d = 0; d < 4; d++) {
                const next = NEIGHBOUR[cell * 4 + d];
                if (next < 0 || seenStamp[next] === stamp) continue;
                seenStamp[next] = stamp;
                if (still.some(o => tooCloseTo(next, o.point, o.limitSq))) continue;
                queue.push(next);
            }
        }

        return false;
    }

    // Walking distance in metres (Infinity if unreachable)
    function walkingDistance(fromCell, toCell) {
        return distanceField(toCell)[fromCell] * CELL;
    }


    // -------------------------------------------------
    // Space-time A*
    // others: [{ timeline: [[x,z][]...], final: [x,z] }]
    //   timeline[t] = points the other robot may occupy
    //   during step t; after the timeline it stays at final.
    // Returns an array of cells (repeats = waiting) or null.
    // -------------------------------------------------

    function plan(start, goal, others = [], budgetMs = TIME_BUDGET_MS) {

        const deadline = performance.now() + budgetMs;

        if (blocked[goal]) return { path: null, reason: "Goal is inside an obstacle" };

        const field = distanceField(goal);

        if (field[start] === Infinity) return { path: null, reason: "No route to goal" };

        // Flatten the other robots' reservations: steps[k][t] is a
        // Float64Array of x,z pairs; after the last step they stay
        // at their final point.
        const steps = others.map(other => {
            const list = other.timeline.map(points => Float64Array.from(points.flat()));
            list.push(Float64Array.from(other.final));
            return list;
        });

        const pointsAt = (k, t) => {
            const list = steps[k];
            return list[t < 0 ? 0 : (t < list.length ? t : list.length - 1)];
        };

        // After every reservation has ended the world is static:
        // time no longer matters, so states can be merged.
        const staticFrom = Math.max(0, ...steps.map(list => list.length)) + 1;

        const sx = XS[start];
        const sz = ZS[start];

        // If we already start too close to a robot (e.g. one that is
        // being driven by hand), we may move away from it but never
        // closer: its limit is our current distance.
        const limitsSq = steps.map((list, k) => {
            const p = pointsAt(k, 0);
            let nearest = Infinity;
            for (let i = 0; i < p.length; i += 2) {
                nearest = Math.min(nearest, distance(sx, sz, p[i], p[i + 1]));
            }
            const limit = Math.min(SEPARATION, nearest - 0.01);
            return limit > 0 ? limit * limit : 0;
        });

        const tooCloseTo = (cell, p, limitSq) => {
            const x = XS[cell];
            const z = ZS[cell];
            for (let i = 0; i < p.length; i += 2) {
                const dx = x - p[i];
                const dz = z - p[i + 1];
                if (dx * dx + dz * dz < limitSq) return true;
            }
            return false;
        };

        const SEP_SQ = SEPARATION * SEPARATION;

        // The goal must stay free once we arrive (we park there)
        let goalFreeFrom = 0;

        for (let k = 0; k < steps.length; k++) {
            const list = steps[k];
            if (tooCloseTo(goal, list[list.length - 1], SEP_SQ)) {
                return { path: null, reason: "Destination is occupied", expansions: 0 };
            }
            for (let t = list.length - 2; t >= 0; t--) {
                if (tooCloseTo(goal, list[t], SEP_SQ)) {
                    goalFreeFrom = Math.max(goalFreeFrom, t + 2);
                    break;
                }
            }
        }

        // Quick check: robots that are standing still (picking,
        // parked, driven by hand) are fixed obstacles. If they wall
        // off the goal there is no point in a long space-time search.
        const still = steps
            .map((list, k) => ({ point: list[list.length - 1], limitSq: limitsSq[k], moving: list.length > 1 }))
            .filter(other => !other.moving);

        if (still.length && !reachableAround(start, goal, still, tooCloseTo)) {
            return { path: null, reason: "Aisle blocked by a stopped robot", expansions: 0 };
        }

        const conflict = (cell, prevCell, t) => {
            for (let k = 0; k < steps.length; k++) {
                const limitSq = limitsSq[k];
                if (tooCloseTo(cell, pointsAt(k, t), limitSq)) return true;
                if (tooCloseTo(cell, pointsAt(k, t - 1), limitSq)) return true;
                if (prevCell !== cell && tooCloseTo(prevCell, pointsAt(k, t), limitSq)) return true;
            }
            return false;
        };

        // Lower bound on the steps still needed: the distance to the
        // goal, but never arriving before the goal is free
        const hOf = (cell, t) => H * Math.max(field[cell], goalFreeFrom - t);

        let expansions = 0;

        function search(delay, until) {

            const heap = new MinHeap();
            const closed = new Set();

            // Optionally wait at the start first (see below)
            let first = { cell: start, dir: NO_DIR, t: 0, g: 0, f: hOf(start, 0), parent: null };
            for (let t = 1; t <= delay && !conflict(start, start, t); t++) {
                const g = first.g + WAIT_COST;
                first = { cell: start, dir: NO_DIR, t, g, f: g + hOf(start, t), parent: first };
            }
            heap.push(first);

            while (heap.size) {

                const node = heap.pop();

                if (node.cell === goal && node.t >= goalFreeFrom) {
                    const path = [];
                    for (let n = node; n; n = n.parent) path.push(n.cell);
                    return { path: path.reverse(), reason: null, expansions };
                }

                // Merge states once the world is static
                const tKey = node.t < staticFrom ? node.t : staticFrom;
                const key = (tKey * CELL_COUNT + node.cell) * 5 + node.dir;
                if (closed.has(key)) continue;
                closed.add(key);

                if (++expansions > MAX_EXPANSIONS) break;
                if ((expansions & 1023) === 0 && performance.now() > until) {
                    return { path: null, reason: "Busy junction, trying again", expansions };
                }
                if (node.t >= MAX_STEPS) continue;

                const t = node.t + 1;

                // Wait in place (pointless once nothing else moves,
                // unless the goal is not free yet)
                if ((node.t < staticFrom || node.t < goalFreeFrom) &&
                    !conflict(node.cell, node.cell, t)) {
                    const g = node.g + WAIT_COST;
                    heap.push({
                        cell: node.cell, dir: node.dir, t, g,
                        f: g + hOf(node.cell, t), parent: node
                    });
                }

                // Move to a neighbour
                for (let dir = 0; dir < 4; dir++) {

                    const next = NEIGHBOUR[node.cell * 4 + dir];
                    if (next < 0) continue;

                    if (conflict(next, node.cell, t)) continue;

                    const turn = node.dir !== NO_DIR && node.dir !== dir ? TURN_PENALTY : 0;
                    const g = node.g + 1 + turn;

                    heap.push({
                        cell: next, dir, t, g,
                        f: g + hOf(next, t), parent: node
                    });
                }
            }

            return { path: null, reason: "No collision-free route right now", expansions };
        }

        // If another robot will pass the goal later (so we may only
        // arrive after it), searching every place we could wait is
        // very slow on a big floor. Try waiting at the start first,
        // leaving a few steps of slack for detours.
        const delay = goalFreeFrom - field[start] - 8;

        if (delay > 0) {
            const early = search(delay, performance.now() + budgetMs / 2);
            if (early.path) return early;
        }

        return search(0, deadline);
    }

    return {
        plan,
        walkingDistance,
        nearestFreeCell,
        isBlocked: cell => blocked[cell] === 1
    };
}
