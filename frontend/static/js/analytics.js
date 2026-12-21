import { getInventoryData } from "./inventory_manager.js";
import { loadSettings, readJson, stockLevel, escapeHtml } from "./app_settings.js";
import { barChart, lineChart } from "./charts.js";


const inventory = getInventoryData();
const messageBox = document.getElementById("page-message");
const daysSelect = document.getElementById("days-select");
const refreshButton = document.getElementById("refresh-btn");

let settings = null;


// =====================================================
// Order analytics (from MySQL)
// =====================================================

async function loadOrderAnalytics() {

    const days = Number(daysSelect.value);

    refreshButton.disabled = true;

    try {

        const response = await fetch(`/api/analytics?days=${days}`);
        const data = await readJson(response);

        if (!data.success) {
            throw new Error(data.message);
        }

        renderKpis(data.totals);

        document.getElementById("per-day-subtitle").textContent =
            `Last ${days} days · ${data.per_day.reduce((s, r) => s + r.value, 0)} orders`;

        lineChart(document.getElementById("chart-per-day"), data.per_day, {
            unit: "orders",
            valueLabel: "Orders",
            ariaLabel: `Orders created per day, last ${days} days`
        });

        barChart(document.getElementById("chart-status"), data.by_status, {
            unit: "orders", valueLabel: "Orders", emptyText: "No orders yet."
        });

        barChart(document.getElementById("chart-priority"), data.by_priority, {
            unit: "orders", valueLabel: "Orders", emptyText: "No orders yet."
        });

        barChart(document.getElementById("chart-robot"), data.by_robot, {
            unit: "orders", valueLabel: "Orders", emptyText: "No orders yet."
        });

        barChart(document.getElementById("chart-items"), data.top_items, {
            unit: "units", valueLabel: "Units", emptyText: "No orders yet."
        });

        messageBox.textContent = "";
        messageBox.className = "page-message";

    } catch (error) {

        messageBox.textContent = `Could not load order analytics: ${error.message}`;
        messageBox.className = "page-message error";

    } finally {

        refreshButton.disabled = false;
    }
}

function renderKpis(totals) {

    document.getElementById("kpi-total").textContent = totals.total.toLocaleString();
    document.getElementById("kpi-active").textContent = totals.active.toLocaleString();
    document.getElementById("kpi-rate").textContent = `${totals.completion_rate}%`;
    document.getElementById("kpi-rate-note").textContent =
        `${totals.completed} completed · ${totals.cancelled} cancelled`;
    document.getElementById("kpi-time").textContent =
        formatMinutes(totals.avg_completion_minutes);
    document.getElementById("kpi-units").textContent = totals.units.toLocaleString();
}

function formatMinutes(minutes) {

    if (minutes === null || minutes === undefined) {
        return "No data";
    }

    if (minutes < 60) {
        return `${Math.round(minutes)} min`;
    }

    if (minutes < 60 * 24) {
        return `${(minutes / 60).toFixed(1)} h`;
    }

    return `${(minutes / 60 / 24).toFixed(1)} days`;
}


// =====================================================
// Inventory analytics (from inventory data)
// =====================================================

function renderInventory() {

    const sumBy = key => {
        const totals = {};
        inventory.forEach(item => {
            totals[item[key]] = (totals[item[key]] || 0) + Number(item.stock);
        });
        return Object.entries(totals).map(([label, value]) => ({ label, value }));
    };

    const byBlock = sumBy("block")
        .sort((a, b) => a.label.localeCompare(b.label))
        .map(row => ({ ...row, label: `Block ${row.label}` }));

    const byCategory = sumBy("category").sort((a, b) => b.value - a.value);

    barChart(document.getElementById("chart-block"), byBlock, {
        unit: "units", valueLabel: "Units"
    });

    barChart(document.getElementById("chart-category"), byCategory, {
        unit: "units", valueLabel: "Units"
    });

    const threshold = settings.low_stock_threshold;

    document.getElementById("restock-subtitle").textContent =
        `Shelves with ${threshold} units or fewer (change this in Settings)`;

    const lowItems = inventory
        .filter(item => Number(item.stock) <= threshold)
        .sort((a, b) => a.stock - b.stock);

    const body = document.getElementById("restock-body");

    if (!lowItems.length) {
        body.innerHTML =
            `<tr><td colspan="5" class="empty-message">All shelves are above the threshold.</td></tr>`;
        return;
    }

    body.innerHTML = lowItems.map(item => {

        const level = stockLevel(Number(item.stock), threshold);

        return `
            <tr>
                <td><a href="/warehouse-map?shelf=${encodeURIComponent(item.shelfId)}" style="color: var(--accent);">${escapeHtml(item.shelfId)}</a></td>
                <td>${escapeHtml(item.item)}</td>
                <td>${escapeHtml(item.category)}</td>
                <td class="number">${item.stock}</td>
                <td><span class="badge ${level.key}">${level.label}</span></td>
            </tr>
        `;
    }).join("");
}


// =====================================================
// Start
// =====================================================

daysSelect.addEventListener("change", loadOrderAnalytics);
refreshButton.addEventListener("click", loadOrderAnalytics);

async function start() {

    settings = await loadSettings();

    renderInventory();
    await loadOrderAnalytics();

    setInterval(loadOrderAnalytics, settings.refresh_seconds * 1000);
}

start();
