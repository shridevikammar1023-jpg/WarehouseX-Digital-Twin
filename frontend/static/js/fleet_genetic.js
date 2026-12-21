// =====================================================
// Genetic algorithm: which robot gets which orders
// =====================================================
//
// The fleet has some trips that can take orders: new trips for free
// robots and trips already running that still have room. Every
// waiting order must go to one trip (or wait for the next round if
// there is no room). The goal is the fewest metres driven by the
// whole fleet.
//
// Chromosome: one gene per order = the trip it goes to (-1 = waits).
// Fitness:    metres the fleet drives for these trips (lower is
//             better), plus a large penalty for every order left
//             waiting while there is room for it.
//
// Each generation: tournament selection → uniform crossover →
// mutation (move one order / swap two orders) → repair (capacity and
// "only this robot" rules) → elitism keeps the best solutions.
// The population is seeded with the greedy allocation, so the result
// is never worse than greedy.
//
// The route of a trip inside the fitness is estimated quickly
// (farthest insertion + 2-opt on a distance matrix). The fleet then
// re-plans every chosen trip exactly with Held-Karp.
//
// No three.js and no DOM here, so it also runs in Node for tests.

export const GA_DEFAULTS = {
    population: 60,
    maxGenerations: 250,
    stallGenerations: 60,     // stop after this many generations without improvement
    budgetMs: 1500,           // stop after this much computing time (page keeps drawing)
    tournament: 3,
    crossoverRate: 0.9,
    mutationRate: 0.6,
    elite: 2
};

// problem = {
//   items:    [{ cell }]                 every stop: waiting orders first, then stops already on running trips
//   orderCount: N                        the first N items are the waiting orders
//   pinnedTrip: Int array (length items) trip of an item already on a running trip, -1 for waiting orders
//   trips:    [{ anchor, room }]         anchor = where the trip's route starts, room = free places
//   allowed:  [[tripIndex...]] per order trips this order may go to
//   penalty:  [metres] per order         cost of leaving the order waiting
//   walk(a, b)                           walking metres between two cells
//   dropMetres(cell)                     metres from a cell to its nearest pack-station drop
// }
// seed: genes of the greedy allocation (Int array, length N)
// options.yield: async function called now and then so the page keeps drawing
export async function geneticAllocate(problem, seed, options = {}) {

    const opt = { ...GA_DEFAULTS, ...options };
    const random = opt.random || Math.random;
    const t0 = now();

    const { items, orderCount: N, pinnedTrip, trips, allowed, penalty } = problem;
    const M = items.length;
    const T = trips.length;

    // ---------- distance tables ----------
    const D = Array.from({ length: M }, (_, i) =>
        Float64Array.from(items, (item, j) => i === j ? 0 : problem.walk(items[i].cell, item.cell)));
    const F = Float64Array.from(items, item => problem.dropMetres(item.cell));
    const A = trips.map(trip => Float64Array.from(items, item => problem.walk(trip.anchor, item.cell)));

    const pinned = Array.from({ length: T }, () => []);
    for (let k = N; k < M; k++) pinned[pinnedTrip[k]].push(k);

    // ---------- route estimate for one trip ----------
    const tourCache = new Map();

    function tourLength(t, seq) {
        if (!seq.length) return 0;
        let metres = A[t][seq[0]];
        for (let i = 1; i < seq.length; i++) metres += D[seq[i - 1]][seq[i]];
        return metres + F[seq[seq.length - 1]];
    }

    function estimateTour(t, list) {
        if (!list.length) return 0;

        const key = t + ":" + list.slice().sort((a, b) => a - b).join(",");
        const hit = tourCache.get(key);
        if (hit !== undefined) return hit;

        // Farthest insertion: far stops first, each where it adds least
        const order = list.slice().sort((a, b) => A[t][b] - A[t][a]);
        let seq = [];
        for (const k of order) {
            let bestPos = 0, bestAdd = Infinity;
            for (let p = 0; p <= seq.length; p++) {
                const before = p === 0 ? A[t][k] : D[seq[p - 1]][k];
                let add;
                if (p === seq.length) {
                    // new last stop: drop distance moves to k
                    add = before + F[k] - (p === 0 ? 0 : F[seq[p - 1]]);
                } else {
                    const prevToNext = p === 0 ? A[t][seq[0]] : D[seq[p - 1]][seq[p]];
                    add = before + D[k][seq[p]] - prevToNext;
                }
                if (add < bestAdd) { bestAdd = add; bestPos = p; }
            }
            seq.splice(bestPos, 0, k);
        }

        // 2-opt: reverse a stretch while it gets shorter
        let metres = tourLength(t, seq);
        for (let improved = true; improved;) {
            improved = false;
            for (let i = 0; i < seq.length - 1; i++) {
                for (let j = i + 1; j < seq.length; j++) {
                    const trial = seq.slice(0, i).concat(seq.slice(i, j + 1).reverse(), seq.slice(j + 1));
                    const m = tourLength(t, trial);
                    if (m < metres - 1e-9) { seq = trial; metres = m; improved = true; }
                }
            }
        }

        tourCache.set(key, metres);
        return metres;
    }

    // Metres a running trip already needs without new orders
    const baseline = trips.map((_, t) => estimateTour(t, pinned[t]));

    // ---------- fitness ----------
    let evaluations = 0;

    function fitness(genes) {
        evaluations++;
        const lists = pinned.map(list => list.slice());
        let cost = 0;
        for (let i = 0; i < N; i++) {
            if (genes[i] < 0) cost += penalty[i];
            else lists[genes[i]].push(i);
        }
        for (let t = 0; t < T; t++) {
            if (lists[t].length > pinned[t].length) cost += estimateTour(t, lists[t]) - baseline[t];
        }
        return cost;
    }

    // ---------- repair: capacity and allowed trips ----------
    function repair(genes) {

        const used = new Int32Array(T);

        // Orders on a trip they may not use go back to waiting
        for (let i = 0; i < N; i++) {
            if (genes[i] >= 0 && !allowed[i].includes(genes[i])) genes[i] = -1;
        }

        // Too many orders on a trip: random ones move out
        const order = shuffled(N, random);
        for (const i of order) {
            const t = genes[i];
            if (t < 0) continue;
            if (used[t] < trips[t].room) used[t]++;
            else genes[i] = -1;
        }

        // Waiting orders go to the nearest allowed trip with room
        for (const i of order) {
            if (genes[i] >= 0) continue;
            let best = -1, bestMetres = Infinity;
            for (const t of allowed[i]) {
                if (used[t] < trips[t].room && A[t][i] < bestMetres) { best = t; bestMetres = A[t][i]; }
            }
            if (best >= 0) { genes[i] = best; used[best]++; }
        }

        return genes;
    }

    // ---------- operators ----------
    function randomGenes() {
        const genes = new Int16Array(N);
        for (let i = 0; i < N; i++) {
            genes[i] = allowed[i].length ? allowed[i][(random() * allowed[i].length) | 0] : -1;
        }
        return repair(genes);
    }

    function mutate(genes, times = 1) {
        for (let n = 0; n < times; n++) {
            const i = (random() * N) | 0;
            if (random() < 0.5 && allowed[i].length > 1) {
                // move one order to another trip
                genes[i] = allowed[i][(random() * allowed[i].length) | 0];
            } else {
                // swap the trips of two orders
                const j = (random() * N) | 0;
                const ti = genes[i], tj = genes[j];
                if (ti !== tj && (tj < 0 || allowed[i].includes(tj)) && (ti < 0 || allowed[j].includes(ti))) {
                    genes[i] = tj;
                    genes[j] = ti;
                }
            }
        }
        return genes;
    }

    function crossover(a, b) {
        const child = new Int16Array(N);
        for (let i = 0; i < N; i++) child[i] = random() < 0.5 ? a[i] : b[i];
        return child;
    }

    function tournament(population) {
        let best = population[(random() * population.length) | 0];
        for (let k = 1; k < opt.tournament; k++) {
            const other = population[(random() * population.length) | 0];
            if (other.fitness < best.fitness) best = other;
        }
        return best;
    }

    // ---------- start population ----------
    const greedyGenes = repair(Int16Array.from(seed));
    const greedyFitness = fitness(greedyGenes);

    let population = [{ genes: greedyGenes, fitness: greedyFitness }];
    while (population.length < opt.population) {
        // half: greedy with a few changes, half: random
        const genes = population.length % 2
            ? repair(mutate(Int16Array.from(greedyGenes), 1 + ((random() * 4) | 0)))
            : randomGenes();
        population.push({ genes, fitness: fitness(genes) });
    }
    population.sort((a, b) => a.fitness - b.fitness);

    const history = [population[0].fitness];
    let generations = 0;
    let stall = 0;
    let lastYield = now();

    // ---------- evolve ----------
    while (generations < opt.maxGenerations && stall < opt.stallGenerations && now() - t0 < opt.budgetMs) {

        const next = population.slice(0, opt.elite);

        while (next.length < opt.population) {
            const a = tournament(population);
            const b = tournament(population);
            let genes = random() < opt.crossoverRate ? crossover(a.genes, b.genes) : Int16Array.from(a.genes);
            if (random() < opt.mutationRate) mutate(genes, 1 + ((random() * 2) | 0));
            genes = repair(genes);
            next.push({ genes, fitness: fitness(genes) });
        }

        next.sort((a, b) => a.fitness - b.fitness);
        generations++;

        if (next[0].fitness < population[0].fitness - 1e-6) stall = 0;
        else stall++;

        population = next;
        history.push(population[0].fitness);

        // Let the page draw a frame now and then
        if (opt.yield && now() - lastYield > 12) {
            await opt.yield();
            lastYield = now();
        }
    }

    return {
        genes: population[0].genes,
        fitness: population[0].fitness,
        greedyGenes,
        greedyFitness,
        generations,
        evaluations,
        population: opt.population,
        history,
        ms: now() - t0
    };
}

function shuffled(n, random) {
    const list = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
        const j = (random() * (i + 1)) | 0;
        [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
}

function now() {
    return globalThis.performance ? performance.now() : Date.now();
}
