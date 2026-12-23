import {
    getInventoryData
} from "./inventory_manager.js";

import {
    loadSettings,
    DEFAULT_SETTINGS
} from "./app_settings.js";


// Robots and default priority come from the Settings page
let appSettings = { ...DEFAULT_SETTINGS };


// =============================================
// Inventory Data
// =============================================

const inventory =
    getInventoryData();


// =============================================
// Orders Data
// =============================================

let orders = [];


// =============================================
// Page Elements
// =============================================

const totalOrdersElement =
    document.getElementById("total-orders");

const pendingOrdersElement =
    document.getElementById("pending-orders");

const progressOrdersElement =
    document.getElementById("progress-orders");

const completedOrdersElement =
    document.getElementById("completed-orders");

const tableBody =
    document.getElementById("orders-table-body");

const searchBox =
    document.getElementById("order-search");

const showDeliveredBox =
    document.getElementById("show-delivered");

const createOrderButton =
    document.getElementById("create-order-btn");


// =============================================
// Modal Elements
// =============================================

const orderModal =
    document.getElementById("order-modal");

const closeModalButton =
    document.getElementById("close-modal-btn");

const cancelOrderButton =
    document.getElementById("cancel-order-btn");

const createOrderForm =
    document.getElementById("create-order-form");

const itemSelect =
    document.getElementById("item-select");

const shelfDisplay =
    document.getElementById("shelf-display");

const availableStock =
    document.getElementById("available-stock");

const quantityInput =
    document.getElementById("quantity-input");

const robotSelect =
    document.getElementById("robot-select");

const prioritySelect =
    document.getElementById("priority-select");

const formMessage =
    document.getElementById("form-message");


// =============================================
// Populate Inventory Items
// =============================================

function populateItemOptions() {

    // One group per block so the long list is easy to scan
    const groups = {};

    inventory.forEach(item => {

        if (!groups[item.block]) {
            groups[item.block] = document.createElement("optgroup");
            groups[item.block].label = `Block ${item.block}`;
            itemSelect.appendChild(groups[item.block]);
        }

        const option =
            document.createElement("option");

        option.value =
            item.shelfId;

        option.textContent =
            `${item.item} — Shelf ${item.shelfId}`;

        groups[item.block].appendChild(option);

    });

}


// =============================================
// Load Orders From MySQL
// =============================================

async function loadOrders() {

    try {

        const response =
            await fetch("/api/orders");

        const data =
            await response.json();

        if (!response.ok || !data.success) {

            throw new Error(
                data.message ||
                "Unable to load orders."
            );

        }

        orders =
            data.orders.map(order => ({

                orderId:
                    order.order_id,

                item:
                    order.item,

                shelfId:
                    order.shelf_id,

                quantity:
                    order.quantity,

                robot:
                    order.robot ||
                    "Not Assigned",

                priority:
                    order.priority,

                status:
                    order.status

            }));

        updateSummary();

        filterAndDisplayOrders(
            searchBox.value
                .trim()
                .toLowerCase()
        );

    } catch (error) {

        console.error(
            "Error loading orders:",
            error
        );

        tableBody.innerHTML = `
            <tr>
                <td
                    colspan="8"
                    class="empty-message"
                >
                    Unable to load orders from the database.
                </td>
            </tr>
        `;

    }

}


// =============================================
// Refresh Orders
// =============================================

function refreshOrders() {

    loadOrders();

}


// =============================================
// Update Order Summary
// =============================================

function updateSummary() {

    totalOrdersElement.textContent =
        orders.length;

    pendingOrdersElement.textContent =
        orders.filter(
            order =>
                order.status === "Pending"
        ).length;

    progressOrdersElement.textContent =
        orders.filter(
            order =>
                order.status === "In Progress"
        ).length;

    completedOrdersElement.textContent =
        orders.filter(isDelivered).length;

}


// =============================================
// Helper Functions
// =============================================

function getStatusClass(status) {

    return String(status)
        .toLowerCase()
        .replaceAll(" ", "-");

}


function getPriorityClass(priority) {

    return String(priority)
        .toLowerCase()
        .replaceAll(" ", "-");

}


// =============================================
// Display Orders
// =============================================

function displayOrders(orderList) {

    tableBody.innerHTML = "";

    if (orderList.length === 0) {

        tableBody.innerHTML = `
            <tr>
                <td
                    colspan="8"
                    class="empty-message"
                >
                    ${searchBox.value.trim() || !orders.length || showDeliveredBox?.checked
                        ? "No matching orders found"
                        : "No open orders · all delivered (tick “Show delivered” to see them)"}
                </td>
            </tr>
        `;

        return;

    }

    orderList.forEach(order => {

        const row =
            document.createElement("tr");

        row.innerHTML = `

            <td>
                ${order.orderId}
            </td>

            <td>
                ${order.item}
            </td>

            <td>
                ${order.shelfId}
            </td>

            <td>
                ${order.quantity}
            </td>

            <td>
                ${order.robot}
            </td>

            <td>

                <span
                    class="
                        priority-badge
                        ${getPriorityClass(
                            order.priority
                        )}
                    "
                >
                    ${order.priority}
                </span>

            </td>

            <td>

                <span
                    class="
                        status-badge
                        ${getStatusClass(
                            order.status
                        )}
                    "
                >
                    ${order.status}
                </span>

            </td>

            <td>

                <button
                    type="button"
                    class="action-button"
                    data-order-id="${order.orderId}"
                >
                    View
                </button>

            </td>

        `;

        tableBody.appendChild(row);

    });

}


// =============================================
// Open Order Details
// =============================================

tableBody.addEventListener(
    "click",
    function (event) {

        const button =
            event.target.closest(
                ".action-button"
            );

        if (!button) {

            return;

        }

        const orderId =
            button.dataset.orderId;

        window.location.href =
            `/order/${encodeURIComponent(
                orderId
            )}`;

    }
);


// =============================================
// Modal Controls
// =============================================

function openModal() {

    orderModal.classList.remove(
        "hidden"
    );

    prioritySelect.value =
        appSettings.default_priority;

    formMessage.textContent = "";

    formMessage.className =
        "form-message";

}


function closeModal() {

    orderModal.classList.add(
        "hidden"
    );

    createOrderForm.reset();

    shelfDisplay.value =
        "Select an item";

    availableStock.value =
        "0";

    quantityInput.max =
        "";

    formMessage.textContent =
        "";

    formMessage.className =
        "form-message";

}


// =============================================
// Item Selection
// =============================================

itemSelect.addEventListener(
    "change",
    function () {

        const selectedShelfId =
            itemSelect.value;

        const selectedItem =
            inventory.find(
                item =>
                    item.shelfId ===
                    selectedShelfId
            );

        if (!selectedItem) {

            shelfDisplay.value =
                "Select an item";

            availableStock.value =
                "0";

            quantityInput.max =
                "";

            return;

        }

        shelfDisplay.value =
            selectedItem.shelfId;

        availableStock.value =
            selectedItem.stock;

        quantityInput.max =
            selectedItem.stock;

    }
);


// =============================================
// Create Order
// =============================================

createOrderForm.addEventListener(
    "submit",
    async function (event) {

        event.preventDefault();

        const selectedShelfId =
            itemSelect.value;

        const selectedItem =
            inventory.find(
                item =>
                    item.shelfId ===
                    selectedShelfId
            );

        const quantity =
            Number(
                quantityInput.value
            );

        if (!selectedItem) {

            formMessage.textContent =
                "Please select an inventory item.";

            formMessage.className =
                "form-message error";

            return;

        }

        if (
            quantity < 1 ||
            quantity >
            Number(selectedItem.stock)
        ) {

            formMessage.textContent =
                `Quantity must be between 1 and ${selectedItem.stock}.`;

            formMessage.className =
                "form-message error";

            return;

        }

        // An empty robot value means "Auto": the fleet gives
        // the order to the nearest free robot.

        try {

            formMessage.textContent =
                "Creating order...";

            formMessage.className =
                "form-message";

            const response =
                await fetch(
                    "/api/orders",
                    {
                        method: "POST",

                        headers: {
                            "Content-Type":
                                "application/json"
                        },

                        body: JSON.stringify({

                            item:
                                selectedItem.item,

                            shelf_id:
                                selectedItem.shelfId,

                            quantity:
                                quantity,

                            robot:
                                robotSelect.value,

                            priority:
                                prioritySelect.value

                        })
                    }
                );

            const data =
                await response.json();

            if (
                !response.ok ||
                !data.success
            ) {

                throw new Error(
                    data.message ||
                    "Unable to create order."
                );

            }

            await loadOrders();

            closeModal();

        } catch (error) {

            console.error(
                "Error creating order:",
                error
            );

            formMessage.textContent =
                error.message;

            formMessage.className =
                "form-message error";

        }

    }
);


// =============================================
// Search Orders
// =============================================

// Delivered = the robot placed it at packing (or it was completed).
// These are hidden unless "Show delivered" is ticked; they stay in
// the database for Analytics, Reports and order history.
const DONE_STATUSES = ["Packing", "Completed", "Cancelled"];

function isDelivered(order) {
    return order.status === "Packing" || order.status === "Completed";
}

function filterAndDisplayOrders(
    searchValue
) {

    const showDone =
        showDeliveredBox?.checked;

    const filteredOrders =
        orders.filter(order => {

            if (!showDone && DONE_STATUSES.includes(order.status)) {
                return false;
            }

            const searchableText = `

                ${order.orderId}
                ${order.item}
                ${order.shelfId}
                ${order.robot}
                ${order.priority}
                ${order.status}

            `.toLowerCase();

            return searchableText.includes(
                searchValue
            );

        });

    displayOrders(
        filteredOrders
    );

}


showDeliveredBox?.addEventListener(
    "change",
    () => filterAndDisplayOrders(
        searchBox.value.trim().toLowerCase()
    )
);

searchBox.addEventListener(
    "input",
    function () {

        const searchValue =
            searchBox.value
                .trim()
                .toLowerCase();

        filterAndDisplayOrders(
            searchValue
        );

    }
);


// =============================================
// Button Events
// =============================================

createOrderButton.addEventListener(
    "click",
    openModal
);


closeModalButton.addEventListener(
    "click",
    closeModal
);


cancelOrderButton.addEventListener(
    "click",
    closeModal
);


orderModal.addEventListener(
    "click",
    function (event) {

        if (
            event.target ===
            orderModal
        ) {

            closeModal();

        }

    }
);


document.addEventListener(
    "keydown",
    function (event) {

        if (
            event.key === "Escape" &&
            !orderModal.classList.contains(
                "hidden"
            )
        ) {

            closeModal();

        }

    }
);


// =============================================
// Initialize Page
// =============================================

populateItemOptions();

loadOrders();


// Fill the robot list from Settings

loadSettings().then(settings => {

    appSettings = settings;

    robotSelect.innerHTML =
        '<option value="">Auto – nearest free robot</option>';

    settings.robots.forEach(robot => {

        const option =
            document.createElement("option");

        option.value = robot;
        option.textContent = robot;

        robotSelect.appendChild(option);

    });

});

window.addEventListener(
    "focus",
    refreshOrders
);


// =============================================
// Random Orders (demo and fleet testing)
// =============================================
// Creates orders from random in-stock shelves, so the robot fleet
// and the genetic algorithm can be tried with a realistic mix.

const randomCountSelect =
    document.getElementById("random-count");

const randomOrdersButton =
    document.getElementById("random-orders-btn");

function pickPriority() {
    // Roughly how priorities mix in a real order stream
    const r = Math.random();
    if (r < 0.08) return "Urgent";
    if (r < 0.30) return "High";
    if (r < 0.75) return "Medium";
    return "Low";
}

async function createRandomOrders(count) {

    const inStock =
        inventory.filter(item => Number(item.stock) > 0);

    // Different shelves, in random order
    const shelves = [...inStock];
    for (let i = shelves.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shelves[i], shelves[j]] = [shelves[j], shelves[i]];
    }

    const chosen = shelves.slice(0, Math.min(count, shelves.length));
    let created = 0;

    for (const item of chosen) {

        const quantity =
            1 + Math.floor(Math.random() * Math.min(3, Number(item.stock)));

        const response = await fetch("/api/orders", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                item: item.item,
                shelf_id: item.shelfId,
                quantity: quantity,
                robot: "",                 // Auto: the fleet decides
                priority: pickPriority()
            })
        });

        if (response.ok) created++;

        randomOrdersButton.textContent =
            `Creating ${created} / ${chosen.length}…`;
    }

    return created;
}

randomOrdersButton?.addEventListener("click", async () => {

    const count = Number(randomCountSelect.value);
    const label = randomOrdersButton.innerHTML;

    randomOrdersButton.disabled = true;

    try {
        const created = await createRandomOrders(count);
        randomOrdersButton.textContent = `✓ ${created} orders created`;
        refreshOrders();
    } catch (error) {
        console.error("Random orders failed:", error);
        randomOrdersButton.textContent = "Could not create orders";
    }

    setTimeout(() => {
        randomOrdersButton.innerHTML = label;
        randomOrdersButton.disabled = false;
    }, 2500);

});
