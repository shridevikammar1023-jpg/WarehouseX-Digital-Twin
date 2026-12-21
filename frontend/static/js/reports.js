import { getInventoryData } from "./inventory_manager.js";
import { ZONES } from "./warehouse_layout.js";
import { loadSettings, readJson, stockLevel, escapeHtml } from "./app_settings.js";

// Block filter options: one per storage zone
document.getElementById("block-filter").insertAdjacentHTML("beforeend",
    ZONES.map(zone => `<option value="${zone.name}">Block ${zone.name} · ${zone.category}</option>`).join(""));


const inventory = getInventoryData();
const messageBox = document.getElementById("page-message");

const startInput = document.getElementById("start-date");
const endInput = document.getElementById("end-date");
const statusFilter = document.getElementById("status-filter");
const priorityFilter = document.getElementById("priority-filter");
const csvLink = document.getElementById("orders-csv");

let settings = null;
let inventoryRows = [];


// =====================================================
// Helpers
// =====================================================

function toDateInput(date) {

    const pad = n => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function readableDate(value) {

    if (!value) return "";
    const [y, m, d] = value.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
        day: "numeric", month: "short", year: "numeric"
    });
}

function chip(label, value) {

    return `<span class="summary-chip">${escapeHtml(label)}<strong>${escapeHtml(value)}</strong></span>`;
}

function showError(text) {

    messageBox.textContent = text;
    messageBox.className = "page-message error";
}

function clearMessage() {

    messageBox.textContent = "";
    messageBox.className = "page-message";
}


// =====================================================
// Tabs
// =====================================================

document.querySelectorAll(".tab").forEach(tab => {

    tab.addEventListener("click", () => {

        document.querySelectorAll(".tab").forEach(other => {
            const active = other === tab;
            other.classList.toggle("active", active);
            other.setAttribute("aria-selected", String(active));
            document.getElementById(`tab-${other.dataset.tab}`).hidden = !active;
        });
    });
});

document.querySelectorAll(".print-btn").forEach(button => {
    button.addEventListener("click", () => window.print());
});


// =====================================================
// Orders report
// =====================================================

function orderQuery() {

    const params = new URLSearchParams();

    if (startInput.value) params.set("start", startInput.value);
    if (endInput.value) params.set("end", endInput.value);
    if (statusFilter.value) params.set("status", statusFilter.value);
    if (priorityFilter.value) params.set("priority", priorityFilter.value);

    return params;
}

async function runOrdersReport() {

    if (startInput.value && endInput.value && startInput.value > endInput.value) {
        showError("The 'From' date must be on or before the 'To' date.");
        return;
    }

    const params = orderQuery();

    const csvParams = new URLSearchParams(params);
    csvParams.set("format", "csv");
    csvLink.href = `/api/reports/orders?${csvParams}`;

    const range = startInput.value || endInput.value
        ? `${startInput.value ? readableDate(startInput.value) : "Start"} – ${endInput.value ? readableDate(endInput.value) : "today"}`
        : "All dates";

    const extras = [statusFilter.value, priorityFilter.value && `${priorityFilter.value} priority`]
        .filter(Boolean).join(" · ");

    document.getElementById("orders-report-range").textContent =
        extras ? `${range} · ${extras}` : range;

    const body = document.getElementById("orders-report-body");
    const summary = document.getElementById("orders-summary");

    try {

        const response = await fetch(`/api/reports/orders?${params}`);
        const data = await readJson(response);

        if (!data.success) {
            throw new Error(data.message);
        }

        clearMessage();

        const orders = data.orders;
        const units = orders.reduce((sum, order) => sum + Number(order.quantity), 0);
        const count = status => orders.filter(order => order.status === status).length;

        summary.innerHTML =
            chip("Orders", orders.length) +
            chip("Units", units) +
            chip("Pending", count("Pending")) +
            chip("In Progress", count("In Progress") + count("Packing")) +
            chip("Completed", count("Completed")) +
            chip("Cancelled", count("Cancelled"));

        if (!orders.length) {
            body.innerHTML =
                `<tr><td colspan="9" class="empty-message">No orders match these filters.</td></tr>`;
            return;
        }

        body.innerHTML = orders.map(order => `
            <tr>
                <td><a href="/order/${encodeURIComponent(order.order_id)}" style="color: var(--accent);">${escapeHtml(order.order_id)}</a></td>
                <td>${escapeHtml(order.item)}</td>
                <td>${escapeHtml(order.shelf_id)}</td>
                <td class="number">${order.quantity}</td>
                <td>${escapeHtml(order.robot || "Unassigned")}</td>
                <td>${escapeHtml(order.priority)}</td>
                <td>${escapeHtml(order.status)}</td>
                <td>${escapeHtml(order.created_at || "")}</td>
                <td>${escapeHtml(order.completed_at || "–")}</td>
            </tr>
        `).join("");

    } catch (error) {

        showError(`Could not build the orders report: ${error.message}`);
        body.innerHTML =
            `<tr><td colspan="9" class="empty-message">Report unavailable.</td></tr>`;
        summary.innerHTML = "";
    }
}

document.getElementById("orders-filter").addEventListener("submit", event => {
    event.preventDefault();
    runOrdersReport();
});


// =====================================================
// Inventory report
// =====================================================

function runInventoryReport() {

    const threshold = settings.low_stock_threshold;
    const block = document.getElementById("block-filter").value;
    const levelFilter = document.getElementById("level-filter").value;

    inventoryRows = inventory
        .map(item => ({
            ...item,
            stock: Number(item.stock),
            level: stockLevel(Number(item.stock), threshold)
        }))
        .filter(item => !block || item.block === block)
        .filter(item => {
            if (levelFilter === "low") return item.level.key !== "good";
            if (levelFilter === "critical") return item.level.key === "critical";
            return true;
        });

    document.getElementById("inventory-report-note").textContent =
        `${block ? `Block ${block}` : "All blocks"} · Low stock at ${threshold} units or fewer`;

    const units = inventoryRows.reduce((sum, item) => sum + item.stock, 0);

    document.getElementById("inventory-summary").innerHTML =
        chip("Shelves", inventoryRows.length) +
        chip("Units", units) +
        chip("Low", inventoryRows.filter(i => i.level.key === "warning").length) +
        chip("Critical", inventoryRows.filter(i => i.level.key === "critical").length);

    const body = document.getElementById("inventory-report-body");

    if (!inventoryRows.length) {
        body.innerHTML =
            `<tr><td colspan="7" class="empty-message">No shelves match these filters.</td></tr>`;
        return;
    }

    body.innerHTML = inventoryRows.map(item => `
        <tr>
            <td>${escapeHtml(item.shelfId)}</td>
            <td>${escapeHtml(item.block)}</td>
            <td>${escapeHtml(item.item)}</td>
            <td>${escapeHtml(item.category)}</td>
            <td>${escapeHtml(item.priority)}</td>
            <td class="number">${item.stock}</td>
            <td><span class="badge ${item.level.key}">${item.level.label}</span></td>
        </tr>
    `).join("");
}

function csvCell(value) {

    const text = String(value ?? "");
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function downloadInventoryCsv() {

    const header = ["shelf_id", "block", "item", "category", "pick_priority", "stock", "level"];

    const lines = [header.join(",")].concat(
        inventoryRows.map(item => [
            item.shelfId, item.block, item.item, item.category,
            item.priority, item.stock, item.level.label
        ].map(csvCell).join(","))
    );

    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `warehousex_inventory_${toDateInput(new Date()).replaceAll("-", "")}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
}

document.getElementById("block-filter").addEventListener("change", runInventoryReport);
document.getElementById("level-filter").addEventListener("change", runInventoryReport);
document.getElementById("inventory-csv").addEventListener("click", downloadInventoryCsv);


// =====================================================
// Start
// =====================================================

async function start() {

    settings = await loadSettings();

    const today = new Date();
    const monthAgo = new Date();
    monthAgo.setDate(today.getDate() - 29);

    startInput.value = toDateInput(monthAgo);
    endInput.value = toDateInput(today);

    document.getElementById("generated-at").textContent = new Date().toLocaleString();

    runInventoryReport();
    await runOrdersReport();
}

start();
