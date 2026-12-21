// =====================================================
// WarehouseX Inventory Dashboard
// =====================================================

async function loadInventoryDashboard() {

    const tableBody =
        document.getElementById("inventory-table-body");

    const totalShelves =
        document.getElementById("total-shelves");

    const occupiedShelves =
        document.getElementById("occupied-shelves");

    const totalStock =
        document.getElementById("total-stock");

    const lowStock =
        document.getElementById("low-stock");

    const searchBox =
        document.getElementById("inventory-search");


    try {

        // Load inventory_manager.js
        const inventoryModule =
            await import("./inventory_manager.js");

        const inventory =
            inventoryModule.getInventoryData();

        console.log(
            "Inventory dashboard loaded successfully."
        );

        console.log(
            "Inventory records:",
            inventory
        );


        // =============================================
        // Update Summary Cards
        // =============================================

        totalShelves.textContent =
            inventory.length;

        occupiedShelves.textContent =
            inventory.filter(
                item => Number(item.stock) > 0
            ).length;

        totalStock.textContent =
            inventory.reduce(
                (sum, item) =>
                    sum + Number(item.stock),
                0
            );

        lowStock.textContent =
            inventory.filter(
                item => Number(item.stock) <= 10
            ).length;


        // =============================================
        // Display Inventory Table
        // =============================================

        function displayInventory(items) {

            tableBody.innerHTML = "";

            if (items.length === 0) {

                tableBody.innerHTML = `
                    <tr>
                        <td
                            colspan="7"
                            class="empty-message"
                        >
                            No inventory items found
                        </td>
                    </tr>
                `;

                return;
            }


            items.forEach(item => {

                const row =
                    document.createElement("tr");

                const priorityClass =
                    item.priority
                        .toLowerCase()
                        .replaceAll(" ", "-");

                const isLowStock =
                    Number(item.stock) <= 10;

                const stockStatus =
                    isLowStock
                        ? "Low Stock"
                        : "Available";

                const stockClass =
                    isLowStock
                        ? "low-stock"
                        : "available";


                row.innerHTML = `

                    <td>${item.shelfId}</td>

                    <td>${item.block}</td>

                    <td>${item.item}</td>

                    <td>${item.category}</td>

                    <td>
                        <span
                            class="priority-badge ${priorityClass}"
                        >
                            ${item.priority}
                        </span>
                    </td>

                    <td>${item.stock}</td>

                    <td>
                        <span
                            class="stock-badge ${stockClass}"
                        >
                            ${stockStatus}
                        </span>
                    </td>

                `;

                tableBody.appendChild(row);

            });

        }


        displayInventory(inventory);


        // =============================================
        // Search Inventory
        // =============================================

        searchBox.addEventListener(
            "input",
            function () {

                const searchValue =
                    searchBox.value
                        .trim()
                        .toLowerCase();

                const filteredInventory =
                    inventory.filter(item => {

                        const searchableText = `
                            ${item.shelfId}
                            ${item.block}
                            ${item.item}
                            ${item.category}
                            ${item.priority}
                            ${item.stock}
                        `.toLowerCase();

                        return searchableText.includes(
                            searchValue
                        );

                    });

                displayInventory(
                    filteredInventory
                );

            }
        );

    } catch (error) {

        console.error(
            "Inventory loading error:",
            error
        );

        tableBody.innerHTML = `
            <tr>
                <td
                    colspan="7"
                    style="
                        padding: 25px;
                        text-align: center;
                        color: #ff7777;
                    "
                >
                    Inventory data could not be loaded.
                    Open F12 → Console to see the error.
                </td>
            </tr>
        `;

    }

}


// Run after the HTML page is ready
document.addEventListener(
    "DOMContentLoaded",
    loadInventoryDashboard
);