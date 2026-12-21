import { readJson, escapeHtml, DEFAULT_SETTINGS } from "./app_settings.js";


const form = document.getElementById("settings-form");
const messageBox = document.getElementById("page-message");
const saveButton = document.getElementById("save-btn");
const robotList = document.getElementById("robot-list");
const robotInput = document.getElementById("robot-input");
const dbStatus = document.getElementById("db-status");

const NUMBER_FIELDS = ["low_stock_threshold", "completed_retention_days", "refresh_seconds", "trip_capacity"];

let robots = [];
let defaults = { ...DEFAULT_SETTINGS };


// =====================================================
// Messages
// =====================================================

function showMessage(text, type) {

    messageBox.textContent = text;
    messageBox.className = `page-message ${type}`;
    messageBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
}


// =====================================================
// Fill the form
// =====================================================

function fillForm(settings) {

    NUMBER_FIELDS.forEach(name => {
        form.elements[name].value = settings[name];
    });

    form.elements.default_priority.value = settings.default_priority;

    robots = [...settings.robots];
    renderRobots();
}


// =====================================================
// Robot list
// =====================================================

function renderRobots() {

    robotList.innerHTML = robots.map((robot, index) => `
        <span class="robot-chip">
            ${escapeHtml(robot)}
            <button type="button" data-index="${index}" aria-label="Remove ${escapeHtml(robot)}">×</button>
        </span>
    `).join("");

    robotList.querySelectorAll("button").forEach(button => {
        button.addEventListener("click", () => {
            if (robots.length === 1) {
                showMessage("Keep at least one robot in the fleet.", "error");
                return;
            }
            robots.splice(Number(button.dataset.index), 1);
            renderRobots();
        });
    });
}

function addRobot() {

    const name = robotInput.value.trim().toUpperCase();

    if (!name) {
        return;
    }

    if (name.includes(",")) {
        showMessage("Robot names cannot contain commas.", "error");
        return;
    }

    if (robots.includes(name)) {
        showMessage(`${name} is already in the fleet.`, "error");
        return;
    }

    robots.push(name);
    robotInput.value = "";
    renderRobots();
    robotInput.focus();
}

document.getElementById("add-robot-btn").addEventListener("click", addRobot);

robotInput.addEventListener("keydown", event => {
    if (event.key === "Enter") {
        event.preventDefault();
        addRobot();
    }
});


// =====================================================
// Save / reset
// =====================================================

function collect() {

    const values = {};

    for (const name of NUMBER_FIELDS) {

        const input = form.elements[name];
        input.classList.remove("invalid");

        if (!input.checkValidity() || input.value === "") {
            input.classList.add("invalid");
            input.focus();
            const label = form.querySelector(`label[for="${name}"]`).textContent;
            throw new Error(`${label}: enter a whole number between ${input.min} and ${input.max}.`);
        }

        values[name] = Number(input.value);
    }

    values.default_priority = form.elements.default_priority.value;
    values.robots = robots;

    return values;
}

async function save(values) {

    saveButton.disabled = true;

    try {

        const response = await fetch("/api/settings", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(values)
        });

        const data = await readJson(response);

        if (!data.success) {
            throw new Error(data.message);
        }

        fillForm(data.settings);
        showMessage("Settings saved.", "success");

    } catch (error) {

        showMessage(`Could not save settings: ${error.message}`, "error");

    } finally {

        saveButton.disabled = false;
    }
}

form.addEventListener("submit", event => {

    event.preventDefault();

    try {
        save(collect());
    } catch (error) {
        showMessage(error.message, "error");
    }
});

document.getElementById("reset-btn").addEventListener("click", () => {

    if (confirm("Reset all settings to their default values?")) {
        save({ ...defaults });
    }
});


// =====================================================
// Start
// =====================================================

async function start() {

    try {

        const response = await fetch("/api/settings");
        const data = await readJson(response);

        if (!data.success) {
            throw new Error(data.message);
        }

        defaults = data.defaults;
        fillForm(data.settings);
        dbStatus.innerHTML = `<span class="badge good">Connected</span>`;

    } catch (error) {

        fillForm(DEFAULT_SETTINGS);
        dbStatus.innerHTML = `<span class="badge critical">Not connected</span>`;
        showMessage(
            `Could not load saved settings: ${error.message}. Showing defaults; saving needs the database.`,
            "error"
        );
    }
}

start();
