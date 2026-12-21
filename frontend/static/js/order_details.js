// =============================================
// Read Order ID From URL
// =============================================

const encodedOrderId =
    window.location.pathname
        .split("/")
        .filter(Boolean)
        .pop();

const orderId =
    decodeURIComponent(encodedOrderId || "")
        .trim()
        .toUpperCase();


// =============================================
// Selected Order
// =============================================

let selectedOrder = null;


// =============================================
// Page Elements
// =============================================

const orderTitle =
    document.getElementById("order-title");

const orderIdElement =
    document.getElementById("order-id");

const itemNameElement =
    document.getElementById("item-name");

const shelfIdElement =
    document.getElementById("shelf-id");

const quantityElement =
    document.getElementById("quantity");

const robotElement =
    document.getElementById("robot");

const priorityElement =
    document.getElementById("priority");

const statusElement =
    document.getElementById("status");

const headerStatusElement =
    document.getElementById("header-status");

const startPickingButton =
    document.getElementById("start-picking-btn");

const startPackingButton =
    document.getElementById("start-packing-btn");

const completePackingButton =
    document.getElementById("complete-packing-btn");

const cancelOrderButton =
    document.getElementById("cancel-order-btn");

const deleteOrderButton =
    document.getElementById("delete-order-btn");


// =============================================
// Status Class
// =============================================

function getStatusClass(status) {

    return String(status || "")
        .trim()
        .toLowerCase()
        .replaceAll(" ", "-");

}


// =============================================
// Update Order Status in MySQL
// =============================================

async function updateOrderStatus(newStatus) {

    const response =
        await fetch(
            `/api/orders/${encodeURIComponent(orderId)}/status`,
            {
                method: "PUT",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    status: newStatus
                })
            }
        );

    const data =
        await response.json();

    if (!response.ok || !data.success) {

        throw new Error(
            data.message ||
            `Unable to change order status to ${newStatus}.`
        );

    }

    return data;
}


// =============================================
// Delete Order From MySQL
// =============================================

async function deleteOrderFromDatabase() {

    const response =
        await fetch(
            `/api/orders/${encodeURIComponent(orderId)}`,
            {
                method: "DELETE"
            }
        );

    const data =
        await response.json();

    if (!response.ok || !data.success) {

        throw new Error(
            data.message ||
            "Unable to delete the order."
        );

    }

    return data;
}


// =============================================
// Update Buttons
// =============================================

function updateButtonStates(status) {

    startPickingButton.disabled =
        status !== "Pending";

    startPackingButton.disabled =
        status !== "In Progress";

    completePackingButton.disabled =
        status !== "Packing";

    cancelOrderButton.disabled =
        status === "Completed" ||
        status === "Cancelled";

    /*
        Delete is available only when
        the order has already been cancelled.
    */

    deleteOrderButton.disabled =
        status !== "Cancelled";

}


// =============================================
// Display Order
// =============================================

function displayOrder(order) {

    orderTitle.textContent =
        `Order ${order.orderId}`;

    orderIdElement.textContent =
        order.orderId;

    itemNameElement.textContent =
        order.item;

    shelfIdElement.textContent =
        order.shelfId;

    quantityElement.textContent =
        order.quantity;

    robotElement.textContent =
        order.robot || "Not Assigned";

    priorityElement.textContent =
        order.priority;

    statusElement.textContent =
        order.status;

    headerStatusElement.textContent =
        order.status;

    headerStatusElement.className =
        `header-status ${getStatusClass(order.status)}`;

    updateButtonStates(
        order.status
    );
}


// =============================================
// Display Order Not Found
// =============================================

function displayOrderNotFound() {

    orderTitle.textContent =
        "Order Not Found";

    orderIdElement.textContent =
        orderId || "-";

    itemNameElement.textContent = "-";

    shelfIdElement.textContent = "-";

    quantityElement.textContent = "-";

    robotElement.textContent = "-";

    priorityElement.textContent = "-";

    statusElement.textContent =
        "Unavailable";

    headerStatusElement.textContent =
        "Not Found";

    headerStatusElement.className =
        "header-status";

    startPickingButton.disabled = true;

    startPackingButton.disabled = true;

    completePackingButton.disabled = true;

    cancelOrderButton.disabled = true;

    deleteOrderButton.disabled = true;
}


// =============================================
// Load Order
// =============================================

async function loadOrder() {

    try {

        const response =
            await fetch(
                `/api/orders/${encodeURIComponent(orderId)}`
            );

        const data =
            await response.json();

        if (!response.ok || !data.success) {

            throw new Error(
                data.message ||
                "Order not found."
            );

        }

        selectedOrder = {

            orderId:
                data.order.order_id,

            item:
                data.order.item,

            shelfId:
                data.order.shelf_id,

            quantity:
                data.order.quantity,

            robot:
                data.order.robot,

            priority:
                data.order.priority,

            status:
                data.order.status

        };

        displayOrder(
            selectedOrder
        );

    } catch (error) {

        console.error(
            "Error loading order:",
            error
        );

        displayOrderNotFound();

    }

}


// =============================================
// Start Picking
// Pending → In Progress
// =============================================

startPickingButton.addEventListener(
    "click",
    async function () {

        if (!selectedOrder) {
            return;
        }

        if (
            selectedOrder.status !==
            "Pending"
        ) {

            alert(
                "Only pending orders can start picking."
            );

            return;

        }

        const confirmed =
            confirm(
                `Start picking ${selectedOrder.orderId}?`
            );

        if (!confirmed) {
            return;
        }

        try {

            startPickingButton.disabled =
                true;

            startPickingButton.textContent =
                "Starting Picking...";

            await updateOrderStatus(
                "In Progress"
            );

            selectedOrder.status =
                "In Progress";

            displayOrder(
                selectedOrder
            );

            window.location.href =
                `/?order=${encodeURIComponent(
                    selectedOrder.orderId
                )}&shelf=${encodeURIComponent(
                    selectedOrder.shelfId
                )}`;

        } catch (error) {

            console.error(
                "Error starting picking:",
                error
            );

            alert(
                error.message
            );

            displayOrder(
                selectedOrder
            );

        } finally {

            startPickingButton.textContent =
                "▶ Start Picking";

        }

    }
);


// =============================================
// Start Packing
// In Progress → Packing
// =============================================

startPackingButton.addEventListener(
    "click",
    async function () {

        if (!selectedOrder) {
            return;
        }

        if (
            selectedOrder.status !==
            "In Progress"
        ) {

            alert(
                "Picking must be in progress before packing starts."
            );

            return;

        }

        const confirmed =
            confirm(
                `Start packing ${selectedOrder.orderId}?`
            );

        if (!confirmed) {
            return;
        }

        try {

            startPackingButton.disabled =
                true;

            startPackingButton.textContent =
                "Starting Packing...";

            await updateOrderStatus(
                "Packing"
            );

            selectedOrder.status =
                "Packing";

            displayOrder(
                selectedOrder
            );

            alert(
                "Packing started successfully."
            );

        } catch (error) {

            console.error(
                "Error starting packing:",
                error
            );

            alert(
                error.message
            );

            displayOrder(
                selectedOrder
            );

        } finally {

            startPackingButton.textContent =
                "📦 Start Packing";

        }

    }
);


// =============================================
// Complete Packing
// Packing → Completed
// =============================================

completePackingButton.addEventListener(
    "click",
    async function () {

        if (!selectedOrder) {
            return;
        }

        if (
            selectedOrder.status !==
            "Packing"
        ) {

            alert(
                "Packing must be started before completing the order."
            );

            return;

        }

        const confirmed =
            confirm(
                `Complete packing for ${selectedOrder.orderId}?`
            );

        if (!confirmed) {
            return;
        }

        try {

            completePackingButton.disabled =
                true;

            completePackingButton.textContent =
                "Completing...";

            await updateOrderStatus(
                "Completed"
            );

            selectedOrder.status =
                "Completed";

            displayOrder(
                selectedOrder
            );

            alert(
                "Order completed successfully."
            );

        } catch (error) {

            console.error(
                "Error completing order:",
                error
            );

            alert(
                error.message
            );

            displayOrder(
                selectedOrder
            );

        } finally {

            completePackingButton.textContent =
                "✅ Complete Packing";

        }

    }
);


// =============================================
// Cancel Order
// =============================================

cancelOrderButton.addEventListener(
    "click",
    async function () {

        if (!selectedOrder) {
            return;
        }

        if (
            selectedOrder.status ===
            "Completed"
        ) {

            alert(
                "A completed order cannot be cancelled."
            );

            return;

        }

        if (
            selectedOrder.status ===
            "Cancelled"
        ) {

            alert(
                "This order is already cancelled."
            );

            return;

        }

        const confirmed =
            confirm(
                `Cancel ${selectedOrder.orderId}?`
            );

        if (!confirmed) {
            return;
        }

        try {

            cancelOrderButton.disabled =
                true;

            cancelOrderButton.textContent =
                "Cancelling...";

            await updateOrderStatus(
                "Cancelled"
            );

            selectedOrder.status =
                "Cancelled";

            displayOrder(
                selectedOrder
            );

            alert(
                "Order cancelled successfully. You can now delete it."
            );

        } catch (error) {

            console.error(
                "Error cancelling order:",
                error
            );

            alert(
                error.message
            );

            displayOrder(
                selectedOrder
            );

        } finally {

            cancelOrderButton.textContent =
                "Cancel Order";

        }

    }
);


// =============================================
// Delete Cancelled Order
// =============================================

deleteOrderButton.addEventListener(
    "click",
    async function () {

        if (!selectedOrder) {
            return;
        }

        if (
            selectedOrder.status !==
            "Cancelled"
        ) {

            alert(
                "Only cancelled orders can be deleted."
            );

            return;

        }

        const confirmed =
            confirm(
                `Permanently delete ${selectedOrder.orderId}?\n\nThis action cannot be undone.`
            );

        if (!confirmed) {
            return;
        }

        try {

            deleteOrderButton.disabled =
                true;

            deleteOrderButton.textContent =
                "Deleting...";

            await deleteOrderFromDatabase();

            alert(
                "Order deleted successfully."
            );

            window.location.href =
                "/orders";

        } catch (error) {

            console.error(
                "Error deleting order:",
                error
            );

            alert(
                error.message
            );

            deleteOrderButton.disabled =
                false;

            deleteOrderButton.textContent =
                "🗑 Delete Order";

        }

    }
);


// =============================================
// Refresh Page Data
// =============================================

window.addEventListener(
    "focus",
    function () {

        loadOrder();

    }
);


// =============================================
// Initialize
// =============================================

loadOrder();