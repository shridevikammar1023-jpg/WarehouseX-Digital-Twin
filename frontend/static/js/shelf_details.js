import {
    getInventoryData
} from "./inventory_manager.js";


// =============================================
// Read Selected Shelf ID From URL
// =============================================

const encodedShelfId =
    window.location.pathname
        .split("/")
        .filter(Boolean)
        .pop();

const shelfId =
    decodeURIComponent(encodedShelfId || "")
        .trim()
        .toUpperCase();


// =============================================
// Load Inventory Data
// =============================================

const inventory =
    getInventoryData();

const selectedShelf =
    inventory.find(item =>
        String(item.shelfId)
            .trim()
            .toUpperCase() === shelfId
    );


// =============================================
// Get HTML Elements
// =============================================

const shelfTitle =
    document.getElementById("shelf-title");

const shelfIdElement =
    document.getElementById("shelf-id");

const blockElement =
    document.getElementById("block");

const itemNameElement =
    document.getElementById("item-name");

const categoryElement =
    document.getElementById("category");

const priorityElement =
    document.getElementById("priority");

const stockElement =
    document.getElementById("stock");

const statusElement =
    document.getElementById("status");

const positionElement =
    document.getElementById("position");

const headerStatusElement =
    document.getElementById("header-status");

const locateButton =
    document.getElementById("locate-btn");


// =============================================
// Helper: Display Position
// =============================================

function getPositionText(shelf) {

    if (
        shelf.position &&
        typeof shelf.position === "object"
    ) {

        const x =
            shelf.position.x ?? "-";

        const y =
            shelf.position.y ?? "-";

        const z =
            shelf.position.z ?? "-";

        return `X: ${x}, Y: ${y}, Z: ${z}`;

    }

    if (
        shelf.row !== undefined &&
        shelf.column !== undefined
    ) {

        return `Row ${shelf.row}, Column ${shelf.column}`;

    }

    return "Warehouse shelf location";
}


// =============================================
// Helper: Update Status
// =============================================

function updateStatus(stock) {

    statusElement.classList.remove(
        "status-available",
        "status-low-stock",
        "status-out-of-stock"
    );

    headerStatusElement.classList.remove(
        "available",
        "low-stock",
        "out-of-stock",
        "not-found"
    );


    if (stock === 0) {

        statusElement.textContent =
            "Out of Stock";

        statusElement.classList.add(
            "status-out-of-stock"
        );

        headerStatusElement.textContent =
            "Out of Stock";

        headerStatusElement.classList.add(
            "out-of-stock"
        );

        return;

    }


    if (stock <= 10) {

        statusElement.textContent =
            "Low Stock";

        statusElement.classList.add(
            "status-low-stock"
        );

        headerStatusElement.textContent =
            "Low Stock";

        headerStatusElement.classList.add(
            "low-stock"
        );

        return;

    }


    statusElement.textContent =
        "Available";

    statusElement.classList.add(
        "status-available"
    );

    headerStatusElement.textContent =
        "Available";

    headerStatusElement.classList.add(
        "available"
    );

}


// =============================================
// Display Selected Shelf Data
// =============================================

if (selectedShelf) {

    const stock =
        Number(selectedShelf.stock) || 0;


    shelfTitle.textContent =
        `Shelf ${selectedShelf.shelfId}`;

    shelfIdElement.textContent =
        selectedShelf.shelfId;

    blockElement.textContent =
        selectedShelf.block || "-";

    itemNameElement.textContent =
        selectedShelf.item || "No item assigned";

    categoryElement.textContent =
        selectedShelf.category || "-";

    priorityElement.textContent =
        selectedShelf.priority || "-";

    stockElement.textContent =
        stock;

    positionElement.textContent =
        getPositionText(selectedShelf);


    updateStatus(stock);


    locateButton.disabled = false;


    // =========================================
    // Locate Shelf in 3D Warehouse
    // =========================================

    locateButton.addEventListener(
        "click",
        function () {

            const selectedShelfId =
                encodeURIComponent(
                    selectedShelf.shelfId
                );

            window.location.href =
                `/?highlight=${selectedShelfId}`;

        }
    );

} else {

    shelfTitle.textContent =
        "Shelf Not Found";

    shelfIdElement.textContent =
        shelfId || "-";

    blockElement.textContent =
        "-";

    itemNameElement.textContent =
        "No inventory record available";

    categoryElement.textContent =
        "-";

    priorityElement.textContent =
        "-";

    stockElement.textContent =
        "-";

    positionElement.textContent =
        "-";

    statusElement.textContent =
        "Unavailable";

    statusElement.classList.add(
        "status-out-of-stock"
    );

    headerStatusElement.textContent =
        "Not Found";

    headerStatusElement.classList.add(
        "not-found"
    );

    locateButton.disabled = true;

}