// =====================================================
// WarehouseX – Fulfillment Centre Layout
// -----------------------------------------------------
// One source of truth for the floor plan, in metres.
// Used by the 3D scene, the path planner, the fleet
// manager, the Warehouse Map page and the reports.
// (No Three.js here, so plain pages can import it.)
//
//   North wall (z = -30): outbound dock doors
//   ─ conveyor ─ 4 pack stations ─ north highway
//   Zones A B C D   (fast movers, closest to packing)
//   ─ cross aisle ─
//   Zones E F G H
//   ─ cross aisle ─
//   Zones I J K L
//   ─ south highway ─ depot · inbound · chargers
//   South wall (z = +30): inbound dock doors
// =====================================================

export const FLOOR = {
    xMin: -40,
    xMax: 40,
    zMin: -30,
    zMax: 30,
    width: 80,
    depth: 60,
    wallHeight: 7
};

// Area robots may drive in (robot centre), 1 m inside the walls
export const DRIVE_BOUNDS = {
    xMin: -39,
    xMax: 39,
    zMin: -29,
    zMax: 29
};


// -----------------------------------------------------
// Storage zones and racks
// -----------------------------------------------------

export const SHELF = {
    width: 1.85,           // along x
    depth: 0.9,            // along z
    height: 2.8,
    columnSpacing: 2.3,    // racks almost touch: aisles are entered from the ends
    rowSpacing: 3.4,       // 2.5 m picking aisle between rows
    accessOffset: 1.7      // robots pick from the aisle on the +z side of a row
};

export const ZONE_ROWS = 3;
export const ZONE_COLUMNS = 6;

const ZONE_X = [-27.6, -9.2, 9.2, 27.6];
const ZONE_Z = [-11, 3, 17];          // middle rack row of each band
const ZONE_NAMES = "ABCDEFGHIJKL";

export const ZONE_CATEGORIES = {
    A: "Grocery",
    B: "Personal Care & Apparel",
    C: "Electronics & Appliances",
    D: "Industrial & Electrical",
    E: "Beverages",
    F: "Home & Kitchen",
    G: "Toys & Games",
    H: "Sports & Fitness",
    I: "Books & Media",
    J: "Health & Pharmacy",
    K: "Pet Supplies",
    L: "Automotive"
};

export const ZONES = ZONE_Z.flatMap((z, band) =>
    ZONE_X.map((x, column) => {
        const name = ZONE_NAMES[band * ZONE_X.length + column];
        return {
            name,
            category: ZONE_CATEGORIES[name],
            x,
            z,
            width: (ZONE_COLUMNS - 1) * SHELF.columnSpacing + SHELF.width + 1.2,
            // floor pad: from just above row 1 to the end of the last picking aisle
            zMin: round(z - SHELF.rowSpacing - SHELF.depth / 2 - 0.4),
            zMax: round(z + SHELF.rowSpacing + SHELF.accessOffset + 0.6)
        };
    })
);

// Every rack bay: id = zone letter + number 1-18 (row by row)
export function shelfSlots() {

    const slots = [];

    ZONES.forEach(zone => {

        let number = 1;

        for (let row = 0; row < ZONE_ROWS; row++) {
            for (let column = 0; column < ZONE_COLUMNS; column++) {

                const x = round(zone.x + (column - (ZONE_COLUMNS - 1) / 2) * SHELF.columnSpacing);
                const z = round(zone.z + (row - (ZONE_ROWS - 1) / 2) * SHELF.rowSpacing);

                slots.push({
                    shelfId: zone.name + number,
                    block: zone.name,
                    row: row + 1,
                    column: column + 1,
                    x,
                    z,
                    stop: { x, z: round(z + SHELF.accessOffset) }
                });

                number++;
            }
        }
    });

    return slots;
}


// -----------------------------------------------------
// Stations
// -----------------------------------------------------

// Pack stations along the north highway; robots drop
// totes at two points in front of each table.
export const PACK_STATIONS = ZONE_X.map((x, i) => ({
    id: `PACK-${i + 1}`,
    x,
    z: -24,
    table: { halfX: 1.4, halfZ: 0.7 },
    drops: [{ x: x - 1.5, z: -21.5 }, { x: x + 1.5, z: -21.5 }]
}));

// Main conveyor behind the pack stations, to the outbound docks
export const CONVEYOR = { xMin: -36, xMax: 36, z: -27.2, halfZ: 0.45 };

// Robot parking bays (one per robot, up to 8)
export const DEPOT = {
    x: -23.5,
    z: 26,
    bays: Array.from({ length: 8 }, (_, i) => ({ x: -34 + i * 3, z: 26 }))
};

// Charging docks against the south wall
export const CHARGERS = [19, 23, 27, 31].map((x, i) => ({
    id: `CHG-${i + 1}`,
    x,
    z: 28.9,                       // charger cabinet
    dock: { x, z: 27.5 }           // where the robot parks to charge
}));

// Inbound receiving: pallets waiting to be put away
export const INBOUND = {
    x: 3,
    z: 27.6,
    pallets: [-5, -2.5, 0, 2.5, 5, 7.5, 10].map(x => ({ x, z: 27.9 }))
};

export const DOCK_DOORS = {
    north: [-33, -24, -15, -6, 6, 15, 24, 33],     // outbound
    south: [-2, 6]                                  // inbound
};


// -----------------------------------------------------
// Obstacles for the planner / manual driving
// { x, z, halfX, halfZ } (not inflated)
// -----------------------------------------------------

export function layoutObstacles() {

    const obstacles = shelfSlots().map(s => ({
        x: s.x, z: s.z, halfX: SHELF.width / 2 + 0.03, halfZ: SHELF.depth / 2 + 0.02
    }));

    PACK_STATIONS.forEach(p => {
        obstacles.push({ x: p.x, z: p.z, halfX: p.table.halfX, halfZ: p.table.halfZ });
        // feeder conveyor from the table to the main conveyor
        obstacles.push({ x: p.x, z: -25.9, halfX: 0.4, halfZ: 0.9 });
    });

    obstacles.push({
        x: (CONVEYOR.xMin + CONVEYOR.xMax) / 2, z: CONVEYOR.z,
        halfX: (CONVEYOR.xMax - CONVEYOR.xMin) / 2, halfZ: CONVEYOR.halfZ
    });

    CHARGERS.forEach(c => obstacles.push({ x: c.x, z: c.z, halfX: 0.45, halfZ: 0.35 }));

    INBOUND.pallets.forEach(p => obstacles.push({ x: p.x, z: p.z, halfX: 0.6, halfZ: 0.6 }));

    return obstacles;
}


function round(value) {
    return Math.round(value * 100) / 100;
}
