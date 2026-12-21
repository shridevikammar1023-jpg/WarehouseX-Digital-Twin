// =====================================================
// Route Optimization page
// -----------------------------------------------------
// The robots run in the Dashboard tab. That tab sends a snapshot of
// every route calculation, the genetic algorithm decisions and the
// safety numbers twice a second (BroadcastChannel). This page only
// draws them. Opened later, it starts from the last saved snapshot.
// =====================================================

const ROUTES_KEY = "warehousex-routes";
const STALE_MS = 3000;

const channel = "BroadcastChannel" in window ? new BroadcastChannel(ROUTES_KEY) : null;

const ui = {
    status: document.getElementById("live-status"),
    safety: document.getElementById("route-safety"),
    body: document.getElementById("route-fleet-body"),
    foot: document.getElementById("route-fleet-foot"),
    detail: document.getElementById("route-detail"),
    capacity: document.getElementById("route-capacity"),
    method: document.getElementById("alloc-method"),
    population: document.getElementById("ga-population"),
    summary: document.getElementById("ga-summary"),
    chart: document.getElementById("ga-chart"),
    runs: document.getElementById("ga-runs"),
    summaryBody: document.getElementById("run-summary-body"),
    summaryFoot: document.getElementById("run-summary-foot")
};

let snap = null;
let selected = 0;

const esc = text => String(text ?? "").replace(/[&<>"']/g, ch =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
const finite = value => typeof value === "number" && Number.isFinite(value);
const m0 = metres => finite(metres) ? `${Math.round(metres).toLocaleString()} m` : "–";
const m1 = metres => finite(metres) ? `${metres.toFixed(1)} m` : "–";
const pct = (part, whole) => whole > 0 ? Math.round(100 * part / whole) : 0;


// -----------------------------------------------------
// Live / not live
// -----------------------------------------------------

function renderStatus() {
    if (!ui.status) return;
    const age = snap ? Date.now() - snap.time : Infinity;
    if (age < STALE_MS) {
        ui.status.className = "live-banner live";
        ui.status.innerHTML = `<span class="live-dot"></span>Live from the Dashboard · ${snap.robots.length} robots`;
    } else if (snap) {
        ui.status.className = "live-banner stale";
        ui.status.innerHTML = `Showing the last data from ${new Date(snap.time).toLocaleTimeString()}. ` +
            `The robots only run while the Dashboard is open <b>and visible</b>: the browser puts hidden tabs to sleep. ` +
            `Keep the Dashboard window next to this one, or <a href="/" target="_blank" rel="noopener">open the Dashboard ↗</a>.`;
    } else {
        ui.status.className = "live-banner stale";
        ui.status.innerHTML = `No data yet. The robots run in the Dashboard: ` +
            `<a href="/" target="_blank" rel="noopener">open the Dashboard ↗</a> and keep it open next to this page.`;
    }
}


// -----------------------------------------------------
// Safety line
// -----------------------------------------------------

function renderSafety() {
    if (!ui.safety) return;
    const s = snap.safety;
    const L = snap.limits;
    const closest = finite(s.closest) ? s.closest : null;
    const ok = s.collisions === 0;
    ui.safety.innerHTML =
        `<span class="route-safety-badge ${ok ? "ok" : "bad"}">${ok ? "✔ 0 collisions" : `✖ ${s.collisions} collision${s.collisions > 1 ? "s" : ""}`}</span>` +
        `<span>Closest two robots right now: <b>${m1(s.now)}</b></span>` +
        `<span>Closest ever: <b>${closest ? m1(closest) : "–"}</b>${closest ? ` (${esc(s.closestPair)})` : ""}</span>` +
        `<span>Planner keeps <b>${L.separation} m</b> apart · safety stop below <b>${L.safeDistance} m</b> ` +
        `(${s.closeEvents} time${s.closeEvents === 1 ? "" : "s"}) · bodies touch below <b>${L.touch.toFixed(1)} m</b></span>`;
}


// -----------------------------------------------------
// Fleet table
// -----------------------------------------------------

function renderFleet() {

    if (ui.capacity) ui.capacity.textContent = String(snap.capacity);

    const totals = { orders: 0, optimized: 0, entered: 0, nearest: 0, separate: 0, driven: 0, delivered: 0 };

    ui.body.innerHTML = snap.robots.map((robot, i) => {

        const view = robot.view;
        totals.delivered += robot.delivered;
        const selectedCls = i === selected ? "selected" : "";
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

    if (ui.foot) {
        const saved = totals.separate - totals.optimized;
        ui.foot.innerHTML = totals.orders
            ? `<tr><td>Fleet</td><td></td><td>${totals.orders}</td><td class="best">${m0(totals.optimized)}</td>` +
              `<td>${m0(totals.entered)}</td><td>${m0(totals.nearest)}</td><td>${m0(totals.separate)}</td>` +
              `<td class="saved">${m0(saved)} <small>(${pct(saved, totals.separate)}%)</small></td>` +
              `<td>${m0(totals.driven)}</td><td>${totals.delivered}</td></tr>`
            : "";
    }
}


// -----------------------------------------------------
// Run summary: what each robot did since the Dashboard opened
// -----------------------------------------------------

function renderSummary() {

    if (!ui.summaryBody) return;

    const robots = snap.robots;
    const maxPacks = Math.max(1, ...robots.map(r => r.delivered + (r.carrying || 0)));
    const maxMetres = Math.max(1, ...robots.map(r => r.odometer || 0));
    const totals = { trips: 0, packs: 0, carrying: 0, items: 0, metres: 0 };

    const bar = (value, max, color, label) =>
        `<span class="inline-bar"><span class="inline-track"><span style="width:${(100 * value / max).toFixed(1)}%;background:${color}"></span></span>` +
        `<span class="inline-value">${label}</span></span>`;

    ui.summaryBody.innerHTML = robots.map((robot, i) => {
        const carrying = robot.carrying || 0;
        const metres = robot.odometer || 0;
        totals.trips += robot.trips || 0;
        totals.packs += robot.delivered;
        totals.carrying += carrying;
        totals.items += robot.items || 0;
        totals.metres += metres;
        const packsLabel = `${robot.delivered}${carrying ? ` <small>+${carrying} on board</small>` : ""}`;
        return `<tr data-robot="${i}" class="${i === selected ? "selected" : ""}">` +
            `<td><span class="route-dot" style="background:${robot.css}"></span>${esc(robot.name)}</td>` +
            `<td>${robot.trips || 0}${robot.onTrip ? ` <small>(on trip ${(robot.trips || 0) + 1})</small>` : ""}</td>` +
            `<td class="bar-col">${bar(robot.delivered + carrying, maxPacks, robot.css, packsLabel)}</td>` +
            `<td>${robot.items || 0}</td>` +
            `<td class="bar-col">${bar(metres, maxMetres, robot.css, m0(metres))}</td>` +
            `<td>${robot.delivered ? m1(metres / robot.delivered) : "–"}</td></tr>`;
    }).join("");

    if (ui.summaryFoot) {
        ui.summaryFoot.innerHTML =
            `<tr><td>Fleet</td><td>${totals.trips}</td>` +
            `<td class="bar-col">${totals.packs}${totals.carrying ? ` <small>+${totals.carrying} on board</small>` : ""}</td>` +
            `<td>${totals.items}</td><td class="bar-col">${m0(totals.metres)}</td>` +
            `<td>${totals.packs ? m1(totals.metres / totals.packs) : "–"}</td></tr>`;
    }
}


// -----------------------------------------------------
// One robot's calculation
// -----------------------------------------------------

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
        return `<b>Cheapest insertion + 2-opt</b> — more than ${snap.limits.exactStops} stops, so a fast near-optimal method is used.`;
    }
    return "Single stop: nothing to order.";
}

function renderDetail() {

    if (!ui.detail) return;

    const robot = snap.robots[selected] || snap.robots[0];
    const view = robot.view;

    if (!view) {
        ui.detail.innerHTML =
            `<h3><span class="route-dot" style="background:${robot.css}"></span>${esc(robot.name)}</h3>` +
            `<p class="muted">No trip yet. Pick another robot in “Fleet routes”, or give ${esc(robot.name)} some orders.</p>`;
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

    ui.detail.innerHTML =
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


// -----------------------------------------------------
// Genetic algorithm vs greedy
// -----------------------------------------------------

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

function renderGa() {

    const a = snap.allocation;
    const saved = a.greedyTotal - a.gaTotal;
    const last = a.runs[0];

    if (ui.population) ui.population.textContent = String(a.population);
    if (ui.method && document.activeElement !== ui.method) ui.method.value = a.method;

    ui.summary.innerHTML = [
        ["Decisions compared", a.decisions],
        ["Fleet metres · greedy", m0(a.greedyTotal)],
        ["Fleet metres · genetic", m0(a.gaTotal)],
        ["Genetic saves", a.decisions ? `${m0(saved)} (${pct(saved, a.greedyTotal)}%)` : "–"],
        ["Last run", last ? `${last.generations} generations · ${last.evaluations.toLocaleString()} allocations tried · ${Math.round(last.ms)} ms` : "waiting for orders"]
    ].map(([label, value]) => `<div class="ga-stat"><span>${label}</span><b>${value}</b></div>`).join("");

    ui.chart.innerHTML = last
        ? convergenceChart(last) +
          `<p class="ga-note">Line: shortest allocation found so far (quick route estimate inside the algorithm). ` +
          `The table measures both final answers exactly.</p>`
        : `<p class="muted">The chart appears when at least 2 orders can go to 2 or more robots.</p>`;

    ui.runs.innerHTML = a.runs.length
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


// -----------------------------------------------------
// Draw, receive, interact
// -----------------------------------------------------

function render() {
    renderStatus();
    if (!snap) return;
    if (selected >= snap.robots.length) selected = 0;
    renderSafety();
    renderSummary();
    renderFleet();
    renderDetail();
    renderGa();
}

// Last saved snapshot first, then live updates
try {
    const saved = localStorage.getItem(ROUTES_KEY);
    if (saved) snap = JSON.parse(saved);
} catch { /* ignore */ }

if (channel) {
    channel.onmessage = event => {
        if (event.data?.type === "snapshot") {
            snap = event.data.snapshot;
            render();
        }
    };
    channel.postMessage({ type: "hello" });
}

// Keeps the live / not-live line correct when no data arrives
setInterval(renderStatus, 1000);

[ui.body, ui.summaryBody].forEach(table => table?.addEventListener("click", event => {
    const row = event.target.closest("tr[data-robot]");
    if (!row) return;
    selected = Number(row.dataset.robot);
    render();
    document.getElementById("tab-btn-robot")?.click();
}));

ui.method?.addEventListener("change", () => {
    const method = ui.method.value === "greedy" ? "greedy" : "ga";
    localStorage.setItem("warehousex-allocation", method);
    channel?.postMessage({ type: "method", method });
});

render();
