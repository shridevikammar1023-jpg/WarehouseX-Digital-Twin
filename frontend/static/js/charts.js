// =====================================================
// Small chart helpers (no external libraries)
// Single-series charts in the accent blue, with hover
// tooltips and a table view for every chart.
// =====================================================

import { escapeHtml, showTooltip, hideTooltip } from "./app_settings.js";


// -----------------------------------------------------
// Horizontal bar chart
// rows: [{ label, value }]
// -----------------------------------------------------

export function barChart(container, rows, options = {}) {

    const unit = options.unit || "";
    const emptyText = options.emptyText || "No data yet.";

    if (!rows.length || rows.every(row => row.value === 0)) {
        container.innerHTML = `<p class="chart-empty">${escapeHtml(emptyText)}</p>`;
        return;
    }

    const max = Math.max(...rows.map(row => row.value), 1);
    const total = rows.reduce((sum, row) => sum + row.value, 0);

    container.innerHTML = `
        <div class="bar-chart" role="list">
            ${rows.map((row, index) => `
                <div class="bar-row" role="listitem" data-index="${index}">
                    <span class="bar-label">${escapeHtml(row.label)}</span>
                    <span class="bar-track">
                        <span class="bar-fill" style="width: ${(row.value / max) * 100}%"></span>
                    </span>
                    <span class="bar-value">${row.value.toLocaleString()}</span>
                </div>
            `).join("")}
        </div>
        ${tableView(rows, options.valueLabel || "Value")}
    `;

    container.querySelectorAll(".bar-row").forEach(element => {

        const row = rows[Number(element.dataset.index)];
        const share = total ? ((row.value / total) * 100).toFixed(1) : 0;

        element.addEventListener("mousemove", event => {
            showTooltip(
                event,
                `<strong>${escapeHtml(row.label)}</strong><br>` +
                `${row.value.toLocaleString()} ${escapeHtml(unit)} · ${share}% of total`
            );
        });

        element.addEventListener("mouseleave", hideTooltip);
    });
}


// -----------------------------------------------------
// Line chart (one series over time)
// rows: [{ label: "YYYY-MM-DD", value }]
// -----------------------------------------------------

export function lineChart(container, rows, options = {}) {

    const unit = options.unit || "";

    const draw = () => {

        const width = Math.max(container.clientWidth, 280);
        const height = 260;
        const margin = { top: 16, right: 18, bottom: 34, left: 40 };
        const plotWidth = width - margin.left - margin.right;
        const plotHeight = height - margin.top - margin.bottom;

        const maxValue = Math.max(...rows.map(row => row.value), 0);
        const yMax = niceMax(maxValue);
        const ticks = yTicks(yMax);

        const x = index => margin.left +
            (rows.length === 1 ? plotWidth / 2 : (index / (rows.length - 1)) * plotWidth);
        const y = value => margin.top + plotHeight - (value / yMax) * plotHeight;

        const points = rows.map((row, index) => [x(index), y(row.value)]);
        const path = points.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
        const area = `${path}L${points[points.length - 1][0].toFixed(1)},${y(0)}L${points[0][0].toFixed(1)},${y(0)}Z`;

        // Show about 6 date labels
        const labelEvery = Math.max(1, Math.ceil(rows.length / 6));

        const svg = `
            <svg class="line-chart" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"
                 role="img" aria-label="${escapeHtml(options.ariaLabel || "Line chart")}">

                ${ticks.map(tick => `
                    <line class="grid" x1="${margin.left}" x2="${width - margin.right}"
                          y1="${y(tick)}" y2="${y(tick)}"></line>
                    <text class="tick" x="${margin.left - 8}" y="${y(tick)}"
                          text-anchor="end" dominant-baseline="central">${tick}</text>
                `).join("")}

                <line class="axis" x1="${margin.left}" x2="${width - margin.right}"
                      y1="${y(0)}" y2="${y(0)}"></line>

                ${rows.map((row, index) => index % labelEvery === 0 || index === rows.length - 1 ? `
                    <text class="tick" x="${x(index)}" y="${height - 10}" text-anchor="middle">
                        ${shortDate(row.label)}
                    </text>` : "").join("")}

                <path class="line-area" d="${area}"></path>
                <path class="line-path" d="${path}"></path>

                <line class="crosshair" y1="${margin.top}" y2="${y(0)}" visibility="hidden"></line>
                <circle class="line-dot" r="5" visibility="hidden"></circle>

                <rect class="hit-area" x="${margin.left}" y="${margin.top}"
                      width="${plotWidth}" height="${plotHeight}"></rect>
            </svg>
        `;

        container.innerHTML = svg + tableView(rows, options.valueLabel || "Value", true);

        const svgElement = container.querySelector("svg");
        const crosshair = svgElement.querySelector(".crosshair");
        const dot = svgElement.querySelector(".line-dot");
        const hit = svgElement.querySelector(".hit-area");

        hit.addEventListener("mousemove", event => {

            const box = svgElement.getBoundingClientRect();
            const mouseX = (event.clientX - box.left) * (width / box.width);

            let nearest = 0;
            points.forEach((point, index) => {
                if (Math.abs(point[0] - mouseX) < Math.abs(points[nearest][0] - mouseX)) {
                    nearest = index;
                }
            });

            const [px, py] = points[nearest];
            crosshair.setAttribute("x1", px);
            crosshair.setAttribute("x2", px);
            crosshair.setAttribute("visibility", "visible");
            dot.setAttribute("cx", px);
            dot.setAttribute("cy", py);
            dot.setAttribute("visibility", "visible");

            const row = rows[nearest];
            showTooltip(
                event,
                `<strong>${longDate(row.label)}</strong><br>${row.value} ${escapeHtml(unit)}`
            );
        });

        hit.addEventListener("mouseleave", () => {
            crosshair.setAttribute("visibility", "hidden");
            dot.setAttribute("visibility", "hidden");
            hideTooltip();
        });
    };

    draw();

    // Redraw when the panel changes size
    if (container._resizeObserver) {
        container._resizeObserver.disconnect();
    }

    let lastWidth = container.clientWidth;
    container._resizeObserver = new ResizeObserver(() => {
        if (Math.abs(container.clientWidth - lastWidth) > 4) {
            lastWidth = container.clientWidth;
            draw();
        }
    });
    container._resizeObserver.observe(container);
}


// -----------------------------------------------------
// Helpers
// -----------------------------------------------------

function tableView(rows, valueLabel, isDate = false) {

    return `
        <details class="chart-table">
            <summary>Show as table</summary>
            <table>
                <thead><tr><th>${isDate ? "Date" : "Name"}</th><th class="number">${escapeHtml(valueLabel)}</th></tr></thead>
                <tbody>
                    ${rows.map(row => `
                        <tr>
                            <td>${escapeHtml(isDate ? longDate(row.label) : row.label)}</td>
                            <td class="number">${row.value.toLocaleString()}</td>
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        </details>
    `;
}

function niceMax(value) {

    if (value <= 4) return 4;

    const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
    const steps = [1, 2, 2.5, 5, 10];

    for (const step of steps) {
        if (step * magnitude >= value) {
            return step * magnitude;
        }
    }

    return 10 * magnitude;
}

function yTicks(max) {

    const step = max / 4;
    return [0, 1, 2, 3, 4].map(i => Math.round(i * step * 10) / 10);
}

function parseDay(label) {

    const [year, month, day] = label.split("-").map(Number);
    return new Date(year, month - 1, day);
}

function shortDate(label) {

    return parseDay(label).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function longDate(label) {

    return parseDay(label).toLocaleDateString(undefined, {
        weekday: "short", day: "numeric", month: "short", year: "numeric"
    });
}
