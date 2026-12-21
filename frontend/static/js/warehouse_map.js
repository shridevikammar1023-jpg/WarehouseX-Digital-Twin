import { getInventoryData } from "./inventory_manager.js";
import {
    loadSettings,
    readJson,
    stockLevel,
    escapeHtml,
    showTooltip,
    hideTooltip
} from "./app_settings.js";


import {
    FLOOR,
    ZONES,
    PACK_STATIONS,
    CONVEYOR,
    DEPOT,
    CHARGERS,
    INBOUND,
    shelfSlots,
    layoutObstacles
} from "./warehouse_layout.js";
import { createPathPlanner, cellX, cellZ, CELL } from "./path_planner.js";


// =====================================================
// Warehouse layout (metres, same as the 3D scene)
// =====================================================

const SVG_NS = "http://www.w3.org/2000/svg";

// Drawn slightly larger than the real 1.85 × 0.9 m bays so the ids are readable
const SHELF_WIDTH = 2.05;
const SHELF_DEPTH = 1.25;

// Highways (same as the floor markings in the 3D scene)
const HIGHWAYS_Z = [-18.5, -3.3, 10.7, 23.5];
const LANES_X = [-37, -18.4, 0, 18.4, 37];

const ACTIVE_STATUSES = ["Pending", "In Progress", "Packing"];


// =====================================================
// State
// =====================================================

const inventory = getInventoryData();

let settings = null;
let activeOrdersByShelf = {};
let selectedShelfId = null;

const shelves = buildShelves();

const svg = document.getElementById("warehouse-map");
const routeLayer = createSvg("g", { id: "route-layer" });
const messageBox = document.getElementById("page-message");


// =====================================================
// Shelf positions
// =====================================================

function buildShelves() {

    return shelfSlots().map(slot => {

        const stockInfo =
            inventory.find(item => item.shelfId === slot.shelfId) || {};

        return {
            shelfId: slot.shelfId,
            block: ZONES.find(zone => zone.name === slot.block),
            row: slot.row,
            column: slot.column,
            x: slot.x,
            z: slot.z,
            stop: slot.stop,
            item: stockInfo.item || "Empty",
            category: stockInfo.category || "-",
            priority: stockInfo.priority || "-",
            stock: Number(stockInfo.stock || 0)
        };
    });
}


// =====================================================
// SVG helpers
// =====================================================

function createSvg(tag, attributes = {}, text = null) {

    const element = document.createElementNS(SVG_NS, tag);

    Object.entries(attributes).forEach(([key, value]) => {
        element.setAttribute(key, value);
    });

    if (text !== null) {
        element.textContent = text;
    }

    return element;
}

function centeredRect(x, z, width, depth, attributes = {}) {

    return createSvg("rect", {
        x: x - width / 2,
        y: z - depth / 2,
        width,
        height: depth,
        ...attributes
    });
}


// =====================================================
// Draw the static floor plan
// =====================================================

function drawFloor() {

    svg.innerHTML = "";

    svg.appendChild(createSvg("rect", {
        class: "map-floor", rx: 0.4,
        x: FLOOR.xMin, y: FLOOR.zMin, width: FLOOR.width, height: FLOOR.depth
    }));

    // Highways and north-south aisles
    HIGHWAYS_Z.forEach(z => {
        svg.appendChild(centeredRect(0, z, FLOOR.width - 2, 3, { class: "map-aisle" }));
        svg.appendChild(createSvg("line", {
            class: "map-aisle-line",
            x1: FLOOR.xMin + 1, x2: FLOOR.xMax - 1, y1: z, y2: z
        }));
    });

    LANES_X.forEach(x => {
        svg.appendChild(centeredRect(x, 0, 3, FLOOR.depth - 6, { class: "map-aisle" }));
    });

    // Zone floors and labels
    ZONES.forEach(zone => {

        svg.appendChild(createSvg("rect", {
            class: "map-block", rx: 0.3,
            x: zone.x - zone.width / 2, y: zone.zMin,
            width: zone.width, height: zone.zMax - zone.zMin
        }));

        svg.appendChild(createSvg("text", {
            class: "map-block-label",
            x: zone.x - zone.width / 2 + 0.2,
            y: zone.zMin - 0.45
        }, `Block ${zone.name} · ${zone.category}`));
    });

    // Stations
    const station = (kind, x, z, width, depth, label) => {
        const group = createSvg("g", { class: `map-station ${kind}` });
        group.appendChild(centeredRect(x, z, width, depth, { rx: 0.3 }));
        if (label) group.appendChild(createSvg("text", { x, y: z }, label));
        svg.appendChild(group);
    };

    station("conveyor", (CONVEYOR.xMin + CONVEYOR.xMax) / 2, CONVEYOR.z,
        CONVEYOR.xMax - CONVEYOR.xMin, CONVEYOR.halfZ * 2, "Conveyor to outbound docks");

    PACK_STATIONS.forEach(pack => {
        station("packing", pack.x, pack.z, 5.4, 2, pack.id.replace("-", " "));
        pack.drops.forEach(drop => svg.appendChild(createSvg("circle", {
            class: "map-drop", cx: drop.x, cy: drop.z, r: 0.7
        })));
    });

    const bayXs = DEPOT.bays.map(b => b.x);
    station("depot", (Math.min(...bayXs) + Math.max(...bayXs)) / 2, DEPOT.z,
        Math.max(...bayXs) - Math.min(...bayXs) + 3, 3, "Robot Depot · 8 bays");

    const chargerXs = CHARGERS.map(c => c.x);
    station("charging", (Math.min(...chargerXs) + Math.max(...chargerXs)) / 2, 28,
        Math.max(...chargerXs) - Math.min(...chargerXs) + 3.4, 3, "Charging · 4 docks");

    station("inbound", INBOUND.x + 2.5, INBOUND.z, 18, 2.6, "Inbound Receiving");

    svg.appendChild(routeLayer);

    // Shelves
    shelves.forEach(shelf => {

        const group = createSvg("g", {
            class: "map-shelf",
            tabindex: "0",
            role: "button",
            "data-shelf": shelf.shelfId
        });

        group.appendChild(centeredRect(
            shelf.x, shelf.z, SHELF_WIDTH + 0.8, SHELF_DEPTH + 1,
            { class: "hit" }
        ));

        group.appendChild(centeredRect(
            shelf.x, shelf.z, SHELF_WIDTH, SHELF_DEPTH,
            { class: "body", rx: 0.2 }
        ));

        group.appendChild(centeredRect(
            shelf.x, shelf.z, SHELF_WIDTH + 0.5, SHELF_DEPTH + 0.5,
            { class: "ring", rx: 0.3, visibility: "hidden" }
        ));

        group.appendChild(createSvg("text", {
            x: shelf.x,
            y: shelf.z
        }, shelf.shelfId));


        group.addEventListener("click", () => selectShelf(shelf.shelfId));

        group.addEventListener("keydown", event => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                selectShelf(shelf.shelfId);
            }
        });

        group.addEventListener("mousemove", event => {
            showTooltip(event, shelfTooltip(shelf));
        });

        group.addEventListener("mouseleave", hideTooltip);

        shelf.element = group;
        svg.appendChild(group);
    });
}


// =====================================================
// Update shelf colours, rings and labels
// =====================================================

function updateShelves() {

    const threshold = settings.low_stock_threshold;

    shelves.forEach(shelf => {

        const level = stockLevel(shelf.stock, threshold);
        const orders = activeOrdersByShelf[shelf.shelfId] || [];

        shelf.level = level;
        shelf.activeOrders = orders;

        shelf.element.setAttribute(
            "class",
            [
                "map-shelf",
                level.key,
                shelf.shelfId === selectedShelfId ? "selected" : "",
                shelf.dimmed ? "dimmed" : ""
            ].join(" ").trim()
        );

        shelf.element.querySelector(".ring").setAttribute(
            "visibility",
            orders.length || shelf.shelfId === selectedShelfId
                ? "visible"
                : "hidden"
        );

        shelf.element.setAttribute(
            "aria-label",
            `Shelf ${shelf.shelfId}, ${shelf.item}, ${shelf.stock} units, ` +
            `${level.label}, ${orders.length} active orders`
        );
    });

    updateSummary();
    updateBlockTable();

    if (selectedShelfId) {
        renderDetails(selectedShelfId);
    }
}

function shelfTooltip(shelf) {

    const orders = (activeOrdersByShelf[shelf.shelfId] || []).length;
    const level = stockLevel(shelf.stock, settings.low_stock_threshold);

    return (
        `<strong>Shelf ${escapeHtml(shelf.shelfId)}</strong><br>` +
        `${escapeHtml(shelf.item)}<br>` +
        `Stock: ${shelf.stock} units (${level.label})<br>` +
        `Active orders: ${orders}`
    );
}


// =====================================================
// Summary cards and block table
// =====================================================

function updateSummary() {

    const low = shelves.filter(s => s.level.key !== "good").length;
    const withOrders = shelves.filter(s => s.activeOrders.length).length;
    const activeCount = Object.values(activeOrdersByShelf)
        .reduce((sum, list) => sum + list.length, 0);

    document.getElementById("total-shelves").textContent = shelves.length;
    document.getElementById("low-shelves").textContent = low;
    document.getElementById("active-shelves").textContent = withOrders;
    document.getElementById("active-orders").textContent = activeCount;
    document.getElementById("threshold-note").textContent =
        `Low at ${settings.low_stock_threshold} units or fewer`;
}

function updateBlockTable() {

    const body = document.getElementById("block-table-body");

    body.innerHTML = ZONES.map(block => {

        const blockShelves = shelves.filter(s => s.block.name === block.name);
        const categories = [...new Set(blockShelves.map(s => s.category))];
        const stock = blockShelves.reduce((sum, s) => sum + s.stock, 0);
        const low = blockShelves.filter(s => s.level.key !== "good").length;
        const orders = blockShelves.reduce(
            (sum, s) => sum + s.activeOrders.length, 0
        );

        return `
            <tr>
                <td><strong>Block ${block.name}</strong></td>
                <td>${escapeHtml(categories.join(", "))}</td>
                <td class="number">${stock}</td>
                <td class="number">${low}</td>
                <td class="number">${orders}</td>
            </tr>
        `;
    }).join("");
}


// =====================================================
// Robot route along the aisles
// =====================================================

// The same grid planner the robots use (no other robots here)
let planner = null;

function getPlanner() {
    planner ||= createPathPlanner({ obstacles: layoutObstacles() });
    return planner;
}

function toPoints(path) {

    // Keep only the corners of the route
    const points = path.map(cell => [cellX(cell), cellZ(cell)]);

    return points.filter((point, i) => {
        if (i === 0 || i === points.length - 1) return true;
        const a = points[i - 1], b = points[i + 1];
        return !((a[0] === point[0] && point[0] === b[0]) || (a[1] === point[1] && point[1] === b[1]));
    });
}

function planRoute(shelf) {

    const grid = getPlanner();

    // From the middle depot bay to the picking aisle in front of the bay
    const bay = DEPOT.bays[Math.floor(DEPOT.bays.length / 2)];
    const start = grid.nearestFreeCell(bay.x, bay.z);
    const stop = grid.nearestFreeCell(shelf.stop.x, shelf.stop.z);

    // Then to the nearest pack-station drop point
    const drops = PACK_STATIONS.flatMap(pack => pack.drops.map(drop => ({
        pack, cell: grid.nearestFreeCell(drop.x, drop.z)
    })));

    const drop = drops.reduce((best, d) =>
        grid.walkingDistance(stop, d.cell) < grid.walkingDistance(stop, best.cell) ? d : best);

    const toShelf = grid.plan(start, stop, [], 1000).path || [start, stop];
    const toPacking = grid.plan(stop, drop.cell, [], 1000).path || [stop, drop.cell];

    return {
        toShelf: toPoints(toShelf),
        toPacking: toPoints(toPacking),
        packId: drop.pack.id,
        distanceToShelf: (toShelf.length - 1) * CELL,
        distanceToPacking: (toPacking.length - 1) * CELL
    };
}

function drawRoute(route) {

    routeLayer.innerHTML = "";

    if (!route) {
        return;
    }

    const toAttr = points => points.map(p => p.join(",")).join(" ");

    routeLayer.appendChild(createSvg("polyline", {
        class: "map-route return",
        points: toAttr(route.toPacking)
    }));

    routeLayer.appendChild(createSvg("polyline", {
        class: "map-route",
        points: toAttr(route.toShelf)
    }));

    const start = route.toShelf[0];
    const stop = route.toShelf[route.toShelf.length - 1];

    [start, stop].forEach(point => {
        routeLayer.appendChild(createSvg("circle", {
            class: "map-route-dot",
            cx: point[0],
            cy: point[1],
            r: 0.4
        }));
    });
}


// =====================================================
// Shelf details panel
// =====================================================

function selectShelf(shelfId) {

    selectedShelfId = shelfId;

    const url = new URL(window.location.href);
    url.searchParams.set("shelf", shelfId);
    history.replaceState(null, "", url);

    updateShelves();
}

function renderDetails(shelfId) {

    const shelf = shelves.find(s => s.shelfId === shelfId);
    const container = document.getElementById("shelf-details");

    if (!shelf) {
        container.innerHTML =
            `<h2>Shelf Details</h2><p class="details-empty">Select a shelf on the map.</p>`;
        drawRoute(null);
        return;
    }

    const route = planRoute(shelf);
    drawRoute(route);

    const orders = shelf.activeOrders || [];

    const ordersHtml = orders.length
        ? orders.map(order => `
            <a class="order-mini" href="/order/${encodeURIComponent(order.order_id)}">
                <span><strong>${escapeHtml(order.order_id)}</strong> · ${order.quantity} units</span>
                <span>${escapeHtml(order.status)}</span>
            </a>
        `).join("")
        : `<p class="details-empty">No active orders for this shelf.</p>`;

    container.innerHTML = `
        <h2>Shelf ${escapeHtml(shelf.shelfId)}</h2>

        <dl class="detail-list">
            <dt>Item</dt><dd>${escapeHtml(shelf.item)}</dd>
            <dt>Category</dt><dd>${escapeHtml(shelf.category)}</dd>
            <dt>Stock</dt><dd>${shelf.stock} units</dd>
            <dt>Level</dt><dd><span class="badge ${shelf.level.key}">${shelf.level.label}</span></dd>
            <dt>Location</dt><dd>Block ${shelf.block.name}, row ${shelf.row}, column ${shelf.column}</dd>
            <dt>Pick priority</dt><dd>${escapeHtml(shelf.priority)}</dd>
        </dl>

        <h3>Active Orders (${orders.length})</h3>
        ${ordersHtml}

        <h3>Robot Route</h3>
        <p class="route-note">
            Depot → shelf: <strong>${route.distanceToShelf.toFixed(1)} m</strong><br>
            Shelf → ${escapeHtml(route.packId)}: <strong>${route.distanceToPacking.toFixed(1)} m</strong><br>
            Solid line to the shelf, dashed line to the nearest pack station.
            Shortest route on the robots' planning grid; live robots may wait or detour around each other.
        </p>

        <div class="details-actions">
            <a class="button" href="/shelf/${encodeURIComponent(shelf.shelfId)}">Open Shelf Page</a>
        </div>
    `;
}


// =====================================================
// Search
// =====================================================

document.getElementById("map-search").addEventListener("input", event => {

    const term = event.target.value.trim().toLowerCase();

    shelves.forEach(shelf => {
        shelf.dimmed = term !== "" &&
            !shelf.shelfId.toLowerCase().includes(term) &&
            !shelf.item.toLowerCase().includes(term) &&
            !shelf.category.toLowerCase().includes(term);
    });

    const matches = shelves.filter(s => !s.dimmed);

    if (term && matches.length === 1) {
        selectedShelfId = matches[0].shelfId;
    }

    updateShelves();
});


// =====================================================
// Load active orders
// =====================================================

async function loadActiveOrders() {

    try {

        const response = await fetch("/api/orders");
        const data = await readJson(response);

        if (!data.success) {
            throw new Error(data.message);
        }

        activeOrdersByShelf = {};

        data.orders
            .filter(order => ACTIVE_STATUSES.includes(order.status))
            .forEach(order => {
                const key = String(order.shelf_id).toUpperCase();
                (activeOrdersByShelf[key] ||= []).push(order);
            });

        messageBox.textContent = "";
        messageBox.className = "page-message";

        document.getElementById("last-updated").textContent =
            `Updated ${new Date().toLocaleTimeString()}`;

    } catch (error) {

        messageBox.textContent =
            `Could not load orders: ${error.message}. Showing stock only.`;
        messageBox.className = "page-message error";
    }

    updateShelves();
}


// =====================================================
// Start
// =====================================================

async function start() {

    settings = await loadSettings();

    drawFloor();

    const requested = new URL(window.location.href)
        .searchParams.get("shelf");

    if (requested && shelves.some(s => s.shelfId === requested.toUpperCase())) {
        selectedShelfId = requested.toUpperCase();
    }

    await loadActiveOrders();

    setInterval(loadActiveOrders, settings.refresh_seconds * 1000);
}

start();
