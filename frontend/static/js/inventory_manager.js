// =====================================================
// Warehouse Inventory Data
// =====================================================

const inventoryData = [

    // =================================================
    // Block A – Grocery Items
    // =================================================

    {
        shelfId: "A1",
        block: "A",
        item: "Rice",
        category: "Grocery",
        priority: "Very High",
        stock: 120
    },

    {
        shelfId: "A2",
        block: "A",
        item: "Sugar",
        category: "Grocery",
        priority: "Very High",
        stock: 90
    },

    {
        shelfId: "A3",
        block: "A",
        item: "Wheat Flour",
        category: "Grocery",
        priority: "Very High",
        stock: 105
    },

    {
        shelfId: "A4",
        block: "A",
        item: "Cooking Oil",
        category: "Grocery",
        priority: "High",
        stock: 65
    },

    {
        shelfId: "A5",
        block: "A",
        item: "Tea Powder",
        category: "Grocery",
        priority: "High",
        stock: 8
    },

    {
        shelfId: "A6",
        block: "A",
        item: "Coffee Powder",
        category: "Grocery",
        priority: "High",
        stock: 42
    },

    {
        shelfId: "A7",
        block: "A",
        item: "Salt",
        category: "Grocery",
        priority: "High",
        stock: 78
    },

    {
        shelfId: "A8",
        block: "A",
        item: "Biscuits",
        category: "Grocery",
        priority: "High",
        stock: 95
    },

    {
        shelfId: "A9",
        block: "A",
        item: "Milk Powder",
        category: "Grocery",
        priority: "High",
        stock: 34
    },


    // =================================================
    // Block B – Personal Care, Stationery and Clothing
    // =================================================

    {
        shelfId: "B1",
        block: "B",
        item: "Soap",
        category: "Personal Care",
        priority: "High",
        stock: 82
    },

    {
        shelfId: "B2",
        block: "B",
        item: "Shampoo",
        category: "Personal Care",
        priority: "High",
        stock: 55
    },

    {
        shelfId: "B3",
        block: "B",
        item: "Toothpaste",
        category: "Personal Care",
        priority: "High",
        stock: 64
    },

    {
        shelfId: "B4",
        block: "B",
        item: "Face Wash",
        category: "Personal Care",
        priority: "Medium",
        stock: 28
    },

    {
        shelfId: "B5",
        block: "B",
        item: "Notebook",
        category: "Stationery",
        priority: "Medium",
        stock: 70
    },

    {
        shelfId: "B6",
        block: "B",
        item: "Pens",
        category: "Stationery",
        priority: "Medium",
        stock: 115
    },

    {
        shelfId: "B7",
        block: "B",
        item: "Files",
        category: "Stationery",
        priority: "Medium",
        stock: 39
    },

    {
        shelfId: "B8",
        block: "B",
        item: "T-Shirts",
        category: "Clothing",
        priority: "Medium",
        stock: 46
    },

    {
        shelfId: "B9",
        block: "B",
        item: "Shoes",
        category: "Clothing",
        priority: "Medium",
        stock: 9
    },


    // =================================================
    // Block C – Electronics and Home Appliances
    // =================================================

    {
        shelfId: "C1",
        block: "C",
        item: "Headphones",
        category: "Electronics",
        priority: "Medium",
        stock: 36
    },

    {
        shelfId: "C2",
        block: "C",
        item: "Computer Mouse",
        category: "Electronics",
        priority: "Medium",
        stock: 44
    },

    {
        shelfId: "C3",
        block: "C",
        item: "Keyboard",
        category: "Electronics",
        priority: "Medium",
        stock: 31
    },

    {
        shelfId: "C4",
        block: "C",
        item: "Power Bank",
        category: "Electronics",
        priority: "Medium",
        stock: 24
    },

    {
        shelfId: "C5",
        block: "C",
        item: "LED Bulb",
        category: "Home Appliances",
        priority: "Medium",
        stock: 58
    },

    {
        shelfId: "C6",
        block: "C",
        item: "Electric Kettle",
        category: "Home Appliances",
        priority: "Medium",
        stock: 18
    },

    {
        shelfId: "C7",
        block: "C",
        item: "Extension Board",
        category: "Electronics",
        priority: "Medium",
        stock: 27
    },

    {
        shelfId: "C8",
        block: "C",
        item: "Table Lamp",
        category: "Home Appliances",
        priority: "Low",
        stock: 14
    },

    {
        shelfId: "C9",
        block: "C",
        item: "Bluetooth Speaker",
        category: "Electronics",
        priority: "Medium",
        stock: 7
    },


    // =================================================
    // Block D – Industrial Components
    // =================================================

    {
        shelfId: "D1",
        block: "D",
        item: "PLC Module",
        category: "Industrial Automation",
        priority: "Low",
        stock: 5
    },

    {
        shelfId: "D2",
        block: "D",
        item: "Proximity Sensor",
        category: "Industrial Automation",
        priority: "Low",
        stock: 17
    },

    {
        shelfId: "D3",
        block: "D",
        item: "Servo Motor",
        category: "Industrial Automation",
        priority: "Low",
        stock: 6
    },

    {
        shelfId: "D4",
        block: "D",
        item: "Stepper Motor",
        category: "Industrial Automation",
        priority: "Low",
        stock: 12
    },

    {
        shelfId: "D5",
        block: "D",
        item: "Relay",
        category: "Electrical",
        priority: "Low",
        stock: 38
    },

    {
        shelfId: "D6",
        block: "D",
        item: "Contactor",
        category: "Electrical",
        priority: "Low",
        stock: 21
    },

    {
        shelfId: "D7",
        block: "D",
        item: "Pneumatic Valve",
        category: "Industrial Automation",
        priority: "Low",
        stock: 11
    },

    {
        shelfId: "D8",
        block: "D",
        item: "Industrial Bearing",
        category: "Mechanical",
        priority: "Low",
        stock: 4
    },

    {
        shelfId: "D9",
        block: "D",
        item: "Emergency Stop",
        category: "Safety",
        priority: "Low",
        stock: 16
    }

];


// =====================================================
// Fulfillment-centre expansion: zones A–D bays 10–18
// and zones E–L bays 1–18 (compact: "Item:stock")
// =====================================================

const EXPANSION = [

    // zone, first bay, category, pick priority, items
    ["A", 10, "Grocery", "High", [
        "Basmati Rice:84", "Toor Dal:66", "Moong Dal:52", "Chana Dal:47", "Poha:39",
        "Oats:58", "Cornflakes:61", "Pasta:44", "Instant Noodles:132"
    ]],
    ["B", 10, "Personal Care", "Medium", [
        "Hair Oil:48", "Body Lotion:37", "Deodorant:52", "Sunscreen:9", "Hand Wash:73",
        "Shaving Cream:29", "Socks:88", "Jeans:33", "Backpack:21"
    ]],
    ["C", 10, "Electronics", "Medium", [
        "USB-C Cable:142", "Phone Charger:67", "Smart Watch:15", "Webcam:19", "HDMI Cable:76",
        "Wi-Fi Router:12", "Memory Card:94", "Mixer Grinder:11", "Air Fryer:8"
    ]],
    ["D", 10, "Industrial Automation", "Low", [
        "Limit Switch:26", "Push Button:58", "Pilot Lamp:63", "MCB Breaker:34", "Terminal Block:210",
        "Cable Gland:175", "Gear Motor:7", "V-Belt:22", "Safety Gloves:96"
    ]],
    ["E", 1, "Beverages", "High", [
        "Mineral Water:240", "Orange Juice:54", "Mango Drink:61", "Cola Can:150", "Lemon Soda:88",
        "Green Tea:47", "Energy Drink:72", "Cold Coffee:35", "Coconut Water:43",
        "Apple Juice:39", "Iced Tea:56", "Sports Drink:64", "Tonic Water:18", "Almond Milk:27",
        "Soy Milk:22", "Flavoured Milk:69", "Buttermilk:31", "Hot Chocolate Mix:9"
    ]],
    ["F", 1, "Home & Kitchen", "Medium", [
        "Non-stick Pan:23", "Pressure Cooker:16", "Dinner Plates:41", "Glass Tumblers:57", "Steel Bottle:62",
        "Lunch Box:48", "Knife Set:19", "Cutting Board:34", "Storage Jars:52",
        "Bedsheet:27", "Pillow:31", "Towel Set:44", "Curtains:12", "Doormat:38",
        "Wall Clock:15", "Laundry Basket:21", "Dish Rack:17", "Broom:6"
    ]],
    ["G", 1, "Toys & Games", "Medium", [
        "Building Blocks:36", "Puzzle 500pc:29", "Remote Car:14", "Board Game:22", "Plush Bear:45",
        "Doll House:7", "Kite:53", "Yo-Yo:81", "Water Gun:26",
        "Art Kit:33", "Clay Set:47", "Chess Set:19", "Playing Cards:120", "Rubik Cube:58",
        "Toy Train:11", "Kids Scooter:9", "Bubble Maker:42", "Science Kit:16"
    ]],
    ["H", 1, "Sports & Fitness", "Medium", [
        "Yoga Mat:46", "Dumbbells:28", "Skipping Rope:73", "Football:34", "Cricket Bat:18",
        "Tennis Balls:95", "Badminton Racket:31", "Shuttlecocks:110", "Gym Bag:24",
        "Water Bottle:66", "Resistance Band:52", "Cycling Helmet:13", "Running Cap:39", "Knee Support:27",
        "Swimming Goggles:21", "Basketball:15", "Table Tennis Bat:23", "Fitness Tracker:8"
    ]],
    ["I", 1, "Books & Media", "Low", [
        "Novel:58", "Cookbook:24", "Dictionary:17", "Comic Book:66", "Atlas:9",
        "Notebook Pack:83", "Sketchbook:41", "Story Book:52", "Puzzle Book:37",
        "Science Magazine:44", "Exam Guide:29", "Biography:14", "Children Encyclopedia:11", "Travel Guide:16",
        "Colouring Book:73", "Calendar:35", "Diary:48", "Audio CD:6"
    ]],
    ["J", 1, "Health & Pharmacy", "High", [
        "Face Masks:180", "Hand Sanitizer:96", "First Aid Kit:23", "Thermometer:19", "Bandages:140",
        "Vitamin C:62", "Multivitamin:47", "Pain Relief Gel:38", "Cough Syrup:29",
        "Antiseptic Liquid:54", "Cotton Rolls:77", "Glucose Powder:43", "BP Monitor:7", "Pulse Oximeter:11",
        "Hot Water Bag:15", "Eye Drops:36", "ORS Sachets:118", "Protein Powder:21"
    ]],
    ["K", 1, "Pet Supplies", "Medium", [
        "Dog Food:44", "Cat Food:39", "Pet Shampoo:27", "Dog Leash:31", "Cat Litter:23",
        "Chew Toy:58", "Pet Bowl:46", "Bird Seed:34", "Fish Food:52",
        "Pet Bed:12", "Flea Collar:19", "Pet Brush:28", "Dog Treats:71", "Aquarium Filter:8",
        "Cat Scratcher:14", "Pet Carrier:9", "Hamster Wheel:16", "Pet Wipes:63"
    ]],
    ["L", 1, "Automotive", "Low", [
        "Engine Oil:42", "Car Shampoo:37", "Microfibre Cloth:96", "Tyre Inflator:13", "Car Charger:48",
        "Phone Mount:55", "Seat Cover:17", "Wiper Blades:29", "Air Freshener:84",
        "Jump Cables:11", "Coolant:26", "Brake Fluid:18", "Bike Helmet:21", "Bike Lock:33",
        "Tool Kit:14", "Tyre Gauge:24", "Car Polish:31", "Dash Camera:7"
    ]]
];

EXPANSION.forEach(([block, firstBay, category, priority, items]) => {

    items.forEach((entry, index) => {

        const [item, stock] = entry.split(":");

        inventoryData.push({
            shelfId: block + (firstBay + index),
            block,
            item,
            category,
            priority,
            stock: Number(stock)
        });
    });
});

// Keep the list in shelf order: A1 … A18, B1 … L18
inventoryData.sort((a, b) =>
    a.block.localeCompare(b.block) ||
    Number(a.shelfId.slice(1)) - Number(b.shelfId.slice(1)));


// =====================================================
// Get Complete Inventory Data
// =====================================================
// This function is imported by inventory_dashboard.js.

export function getInventoryData() {

    return inventoryData;

}


// =====================================================
// Find Item by Name
// =====================================================

export function findItemByName(
    warehouseShelves,
    itemName
) {

    return warehouseShelves.find(

        shelf =>

            shelf.item &&

            shelf.item.toLowerCase() ===
            itemName.toLowerCase()

    );

}


// =====================================================
// Find Shelf by Shelf ID
// =====================================================

export function findShelfById(
    warehouseShelves,
    shelfId
) {

    return warehouseShelves.find(

        shelf =>

            shelf.shelfId.toLowerCase() ===
            shelfId.toLowerCase()

    );

}


// =====================================================
// Assign Inventory to the 3D Warehouse Shelves
// =====================================================

export function assignInventoryToShelves(
    warehouseShelves
) {

    inventoryData.forEach(inventoryItem => {

        const shelf = warehouseShelves.find(

            warehouseShelf =>

                warehouseShelf.shelfId ===
                inventoryItem.shelfId

        );


        if (!shelf) {

            console.warn(
                `Shelf ${inventoryItem.shelfId} was not found.`
            );

            return;

        }


        // Update the warehouse shelf database.

        shelf.item = inventoryItem.item;

        shelf.category = inventoryItem.category;

        shelf.priority = inventoryItem.priority;

        shelf.stock = inventoryItem.stock;

        shelf.occupied = inventoryItem.stock > 0;


        // Update the corresponding Three.js shelf object.

        if (shelf.object3D) {

            shelf.object3D.userData.item =
                inventoryItem.item;

            shelf.object3D.userData.category =
                inventoryItem.category;

            shelf.object3D.userData.priority =
                inventoryItem.priority;

            shelf.object3D.userData.stock =
                inventoryItem.stock;

            shelf.object3D.userData.occupied =
                inventoryItem.stock > 0;

        }

    });


    console.log(
        "Inventory assigned to warehouse shelves:",
        warehouseShelves
    );

}