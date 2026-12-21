// =====================================================
// Shared helpers for WarehouseX pages
// =====================================================

export const DEFAULT_SETTINGS = {
    low_stock_threshold: 10,
    completed_retention_days: 7,
    default_priority: "Medium",
    robots: ["AMR-01", "AMR-02", "AMR-03", "AMR-04", "AMR-05", "AMR-06", "AMR-07", "AMR-08"],
    refresh_seconds: 30,
    trip_capacity: 8
};


// Load the settings saved on the Settings page.
// Falls back to the defaults so pages still work if the
// database is unreachable.

export async function loadSettings() {

    try {

        const response = await fetch("/api/settings");
        const data = await response.json();

        if (data.success) {
            return { ...DEFAULT_SETTINGS, ...data.settings };
        }

    } catch (error) {
        console.warn("Using default settings:", error);
    }

    return { ...DEFAULT_SETTINGS };
}


// Read a JSON response safely. If the server sends back an
// HTML error page, show a readable message instead of
// "Unexpected token '<'".

export async function readJson(response) {

    const text = await response.text();

    try {
        return JSON.parse(text);
    } catch {
        return {
            success: false,
            message: `Server error (${response.status}). Check the terminal running app.py.`
        };
    }
}


// Stock level for a shelf, using the threshold from Settings.

export function stockLevel(stock, threshold) {

    if (stock <= Math.max(1, Math.floor(threshold / 2))) {
        return { key: "critical", label: "Critical" };
    }

    if (stock <= threshold) {
        return { key: "warning", label: "Low" };
    }

    return { key: "good", label: "In stock" };
}


export function escapeHtml(value) {

    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
}


// Shared floating tooltip

let tooltipElement = null;

export function showTooltip(event, html) {

    if (!tooltipElement) {
        tooltipElement = document.createElement("div");
        tooltipElement.className = "tooltip";
        tooltipElement.setAttribute("role", "status");
        document.body.appendChild(tooltipElement);
    }

    tooltipElement.innerHTML = html;
    tooltipElement.classList.add("visible");

    const box = tooltipElement.getBoundingClientRect();
    let left = event.clientX + 14;
    let top = event.clientY + 14;

    if (left + box.width > window.innerWidth - 8) {
        left = event.clientX - box.width - 14;
    }

    if (top + box.height > window.innerHeight - 8) {
        top = event.clientY - box.height - 14;
    }

    tooltipElement.style.left = `${left}px`;
    tooltipElement.style.top = `${top}px`;
}

export function hideTooltip() {

    if (tooltipElement) {
        tooltipElement.classList.remove("visible");
    }
}
