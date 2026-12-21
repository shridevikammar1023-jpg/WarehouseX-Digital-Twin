import * as THREE from "three";

import {
    FLOOR,
    SHELF,
    ZONES,
    PACK_STATIONS,
    DEPOT,
    DOCK_DOORS,
    shelfSlots
} from "./warehouse_layout.js";


// =====================================================
// WarehouseX – Fulfillment Centre Builder
// -----------------------------------------------------
// 12 storage zones × 18 rack bays = 216 bays. Racks are
// drawn with instanced meshes (one draw call per part
// type) so the big building stays smooth.
// =====================================================

export const warehouseShelves = [];

const LEVELS = [0.3, 1.1, 1.9, 2.7];     // deck heights


// =====================================================
// Labels
// =====================================================

function makeLabelSprite(text, { width, height, font, border, background, scale, depthTest = true }) {

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = border;
    ctx.lineWidth = Math.max(4, height / 16);
    ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, width - ctx.lineWidth, height - ctx.lineWidth);
    ctx.fillStyle = "#ffffff";
    ctx.font = font;

    // Shrink long text so it always fits inside the border
    let size = parseInt(font.match(/(\d+)px/)[1], 10);
    while (size > 12 && ctx.measureText(text).width > width - 32) {
        size -= 2;
        ctx.font = font.replace(/\d+px/, `${size}px`);
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, width / 2, height / 2 + 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest
    }));

    sprite.scale.set(scale[0], scale[1], 1);
    return sprite;
}


// =====================================================
// Shelf highlight (used while a robot picks)
// =====================================================

export function setShelfHighlight(shelfObject, on) {

    if (!shelfObject) return;

    let glow = shelfObject.userData.highlightMesh;

    if (!glow && on) {

        glow = new THREE.Group();

        const box = new THREE.Mesh(
            new THREE.BoxGeometry(SHELF.width + 0.2, SHELF.height + 0.3, SHELF.depth + 0.2),
            new THREE.MeshBasicMaterial({ color: 0x00ff66, transparent: true, opacity: 0.22, depthWrite: false })
        );

        const edges = new THREE.LineSegments(
            new THREE.EdgesGeometry(box.geometry),
            new THREE.LineBasicMaterial({ color: 0x00ff66 })
        );

        glow.add(box, edges);
        glow.position.y = (SHELF.height + 0.3) / 2;
        shelfObject.add(glow);
        shelfObject.userData.highlightMesh = glow;
    }

    if (glow) glow.visible = on;
}


// =====================================================
// Rack labels: shown only near the camera (unreadable and
// cluttered from far away)
// =====================================================

const LABEL_DISTANCE = 32;
const labelPosition = new THREE.Vector3();

export function updateShelfLabels(camera) {
    for (const shelf of warehouseShelves) {
        const label = shelf.object3D.userData.label;
        label.getWorldPosition(labelPosition);
        label.visible = labelPosition.distanceTo(camera.position) < LABEL_DISTANCE;
    }
}


// =====================================================
// Building: floor, yard, walls, dock doors, trucks
// =====================================================

function createBuilding(scene) {

    // Yard outside the building
    const yard = new THREE.Mesh(
        new THREE.PlaneGeometry(FLOOR.width + 60, FLOOR.depth + 60),
        new THREE.MeshStandardMaterial({ color: 0xc3cdd9, roughness: 1 })
    );
    yard.rotation.x = -Math.PI / 2;
    yard.position.y = -0.02;
    yard.receiveShadow = true;
    scene.add(yard);

    // Polished concrete floor
    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(FLOOR.width, FLOOR.depth),
        new THREE.MeshStandardMaterial({ color: 0xcfd6df, roughness: 0.85 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // 1 m grid
    const grid = new THREE.GridHelper(FLOOR.width, FLOOR.width, 0x8d99a8, 0xa9b4c2);
    grid.scale.z = FLOOR.depth / FLOOR.width;
    grid.position.y = 0.01;
    grid.material.transparent = true;
    grid.material.opacity = 0.45;
    scene.add(grid);

    // Walls (low enough to look over)
    const wallMaterial = new THREE.MeshStandardMaterial({
        color: 0x8592a3, roughness: 0.8, transparent: true, opacity: 0.92
    });
    const h = FLOOR.wallHeight * 0.55;
    const t = 0.4;

    const walls = [
        [0, FLOOR.zMin - t / 2, FLOOR.width + t * 2, t],
        [0, FLOOR.zMax + t / 2, FLOOR.width + t * 2, t],
        [FLOOR.xMin - t / 2, 0, t, FLOOR.depth],
        [FLOOR.xMax + t / 2, 0, t, FLOOR.depth]
    ];

    walls.forEach(([x, z, w, d]) => {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMaterial);
        wall.position.set(x, h / 2, z);
        wall.receiveShadow = true;
        scene.add(wall);
    });

    // Dock doors with status lights and yellow bumpers
    const doorMaterial = new THREE.MeshStandardMaterial({ color: 0x5b6d86, metalness: 0.4, roughness: 0.5 });
    const bumperMaterial = new THREE.MeshStandardMaterial({ color: 0xf2b705 });
    const green = new THREE.MeshBasicMaterial({ color: 0x2ee66b });
    const red = new THREE.MeshBasicMaterial({ color: 0xff4d4d });

    const addDoor = (x, wallZ, inward, lightOn) => {
        const door = new THREE.Mesh(new THREE.BoxGeometry(3, 2.9, 0.12), doorMaterial);
        door.position.set(x, 1.45, wallZ + inward * 0.27);
        scene.add(door);

        const bumper = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, 0.25), bumperMaterial);
        bumper.position.set(x, 0.12, wallZ + inward * 0.35);
        scene.add(bumper);

        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), lightOn ? green : red);
        lamp.position.set(x + 1.8, 2.6, wallZ + inward * 0.3);
        scene.add(lamp);
    };

    // Trucks at some outbound doors
    const trailerMaterial = new THREE.MeshStandardMaterial({ color: 0xdfe5ee, roughness: 0.6 });
    const cabMaterial = new THREE.MeshStandardMaterial({ color: 0x2f6db5, metalness: 0.3, roughness: 0.5 });
    const wheelMaterial = new THREE.MeshStandardMaterial({ color: 0x111111 });
    const trucksAt = new Set([-24, -6, 15, 33]);

    DOCK_DOORS.north.forEach(x => {

        const docked = trucksAt.has(x);
        addDoor(x, FLOOR.zMin, 1, docked);

        if (!docked) return;

        const truck = new THREE.Group();

        const trailer = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.4, 12), trailerMaterial);
        trailer.position.set(0, 2.2, -6.3);
        trailer.castShadow = true;

        const cab = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.8, 2.6), cabMaterial);
        cab.position.set(0, 1.9, -14);
        cab.castShadow = true;

        truck.add(trailer, cab);

        [-3, -9, -13.5].forEach(z => [-1.1, 1.1].forEach(dx => {
            const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.4, 16), wheelMaterial);
            wheel.rotation.z = Math.PI / 2;
            wheel.position.set(dx, 0.5, z);
            truck.add(wheel);
        }));

        truck.position.set(x, 0, FLOOR.zMin - 0.5);
        scene.add(truck);
    });

    DOCK_DOORS.south.forEach(x => addDoor(x, FLOOR.zMax, -1, true));

    // Dock area signs
    const outbound = makeLabelSprite("OUTBOUND DOCKS", {
        width: 512, height: 96, font: "bold 52px Arial",
        border: "#e2b33c", background: "rgba(10,20,35,0.92)", scale: [7, 1.3]
    });
    outbound.position.set(0, h + 1.2, FLOOR.zMin);
    scene.add(outbound);

    const inbound = makeLabelSprite("INBOUND RECEIVING", {
        width: 512, height: 96, font: "bold 48px Arial",
        border: "#8fa6c2", background: "rgba(10,20,35,0.92)", scale: [7, 1.3]
    });
    inbound.position.set(2, h + 1.2, FLOOR.zMax);
    scene.add(inbound);
}


// =====================================================
// Floor markings: zone pads, highways, dashed lanes
// =====================================================

function createFloorMarkings(scene) {

    const padMaterial = new THREE.MeshStandardMaterial({
        color: 0x9fb0c6, transparent: true, opacity: 0.35
    });

    ZONES.forEach(zone => {

        const depth = zone.zMax - zone.zMin;
        const pad = new THREE.Mesh(new THREE.BoxGeometry(zone.width, 0.04, depth), padMaterial);
        pad.position.set(zone.x, 0.02, (zone.zMin + zone.zMax) / 2);
        pad.receiveShadow = true;
        scene.add(pad);

        const label = makeLabelSprite(`ZONE ${zone.name} · ${zone.category}`, {
            width: 768, height: 128, font: "bold 52px Arial",
            border: "#2563eb", background: "rgba(15,37,71,0.92)", scale: [8.4, 1.4]
        });
        label.position.set(zone.x, 5.2, zone.z);
        scene.add(label);
    });

    // Highways between the zone bands and along the stations
    const bands = [-18.5, -3.3, 10.7, 23.5];        // z of the east-west highways
    const lanes = [-37, -18.4, 0, 18.4, 37];        // x of the north-south aisles

    const laneMaterial = new THREE.MeshStandardMaterial({
        color: 0x3b82f6, transparent: true, opacity: 0.18
    });

    bands.forEach(z => {
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR.width - 2, 3), laneMaterial);
        strip.rotation.x = -Math.PI / 2;
        strip.position.set(0, 0.015, z);
        scene.add(strip);
        dashedLine(scene, FLOOR.xMin + 1, z - 1.5, FLOOR.xMax - 1, z - 1.5);
        dashedLine(scene, FLOOR.xMin + 1, z + 1.5, FLOOR.xMax - 1, z + 1.5);
    });

    lanes.forEach(x => {
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(3, FLOOR.depth - 6), laneMaterial);
        strip.rotation.x = -Math.PI / 2;
        strip.position.set(x, 0.016, 0);
        scene.add(strip);
    });

    // Pack-station drop points
    const dropMaterial = new THREE.MeshBasicMaterial({ color: 0xe2b33c, transparent: true, opacity: 0.75 });

    PACK_STATIONS.forEach(station => station.drops.forEach(drop => {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.9, 32), dropMaterial);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(drop.x, 0.03, drop.z);
        scene.add(ring);
    }));

    // Depot bay outlines
    const bayMaterial = new THREE.LineBasicMaterial({ color: 0x8fb8ff });

    DEPOT.bays.forEach(bay => {
        const outline = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.PlaneGeometry(2.4, 2.6)),
            bayMaterial
        );
        outline.rotation.x = -Math.PI / 2;
        outline.position.set(bay.x, 0.23, bay.z);
        scene.add(outline);
    });
}

function dashedLine(scene, x1, z1, x2, z2) {

    const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(x1, 0.03, z1),
            new THREE.Vector3(x2, 0.03, z2)
        ]),
        new THREE.LineDashedMaterial({ color: 0xffb300, dashSize: 0.6, gapSize: 0.4 })
    );

    line.computeLineDistances();
    scene.add(line);
}


// =====================================================
// Racks (instanced)
// =====================================================

// Small deterministic random generator so the boxes look
// the same on every load
function seeded(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function createRacks(scene, slots) {

    const n = slots.length;

    const uprights = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.1, SHELF.height + 0.1, 0.1),
        new THREE.MeshStandardMaterial({ color: 0x2f6db5, metalness: 0.5, roughness: 0.4 }),
        n * 4
    );

    const decks = new THREE.InstancedMesh(
        new THREE.BoxGeometry(SHELF.width, 0.05, SHELF.depth),
        new THREE.MeshStandardMaterial({ color: 0x8c9bb0, metalness: 0.6, roughness: 0.45 }),
        n * LEVELS.length
    );

    const beams = new THREE.InstancedMesh(
        new THREE.BoxGeometry(SHELF.width, 0.12, 0.07),
        new THREE.MeshStandardMaterial({ color: 0xe58a2b, metalness: 0.4, roughness: 0.45 }),
        n * LEVELS.length * 2
    );

    const maxBoxes = n * (LEVELS.length - 1) * 3;

    const boxes = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 }),
        maxBoxes
    );

    [uprights, decks, beams, boxes].forEach(mesh => {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
    });

    const cardboard = [0xc98b45, 0xa86d32, 0xb97a3c, 0xd59a55].map(c => new THREE.Color(c));
    const toteColors = [0xf2c14e, 0x3a7bd5, 0x3fa66b].map(c => new THREE.Color(c));

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();

    let u = 0, d = 0, b = 0, box = 0;
    const hx = SHELF.width / 2 - 0.05;
    const hz = SHELF.depth / 2 - 0.05;

    slots.forEach((slot, index) => {

        for (const [dx, dz] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) {
            uprights.setMatrixAt(u++, m.compose(p.set(slot.x + dx, (SHELF.height + 0.1) / 2, slot.z + dz), q, one));
        }

        LEVELS.forEach(level => {
            decks.setMatrixAt(d++, m.compose(p.set(slot.x, level, slot.z), q, one));
            beams.setMatrixAt(b++, m.compose(p.set(slot.x, level, slot.z - hz - 0.02), q, one));
            beams.setMatrixAt(b++, m.compose(p.set(slot.x, level, slot.z + hz + 0.02), q, one));
        });

        // Goods: cartons and totes on the lower three decks
        const random = seeded(index * 7919 + 17);

        for (let level = 0; level < LEVELS.length - 1; level++) {

            const count = 2 + Math.floor(random() * 2);
            const slotWidth = (SHELF.width - 0.15) / count;

            for (let k = 0; k < count; k++) {

                if (random() < 0.12) continue;              // an empty spot here and there

                const tote = random() < 0.25;
                const width = slotWidth * (0.72 + random() * 0.2);
                const height = tote ? 0.38 : 0.35 + random() * 0.3;
                const depth = SHELF.depth * (0.68 + random() * 0.2);

                p.set(
                    slot.x - SHELF.width / 2 + 0.08 + slotWidth * (k + 0.5),
                    LEVELS[level] + 0.025 + height / 2,
                    slot.z
                );
                s.set(width, height, depth);
                boxes.setMatrixAt(box, m.compose(p, q, s));
                boxes.setColorAt(box, tote
                    ? toteColors[Math.floor(random() * toteColors.length)]
                    : cardboard[Math.floor(random() * cardboard.length)]);
                box++;
            }
        }
    });

    boxes.count = box;
    boxes.instanceMatrix.needsUpdate = true;
    if (boxes.instanceColor) boxes.instanceColor.needsUpdate = true;

    scene.add(uprights, decks, beams, boxes);
}


// =====================================================
// Shelf records (one Group per bay for data, label and
// highlight; the visible rack parts are instanced)
// =====================================================

function createShelfRecords(scene, slots) {

    slots.forEach(slot => {

        const group = new THREE.Group();
        group.name = slot.shelfId;
        group.position.set(slot.x, 0, slot.z);

        group.userData = {
            shelfId: slot.shelfId,
            type: "warehouse-shelf",
            block: slot.block,
            row: slot.row,
            column: slot.column,
            occupied: false,
            item: null,
            priority: null,
            position: { x: slot.x, y: 0, z: slot.z }
        };

        const label = makeLabelSprite(slot.shelfId, {
            width: 128, height: 64, font: "bold 40px Arial",
            border: "#49a6ff", background: "rgba(8,15,28,0.95)", scale: [0.95, 0.48]
        });
        label.position.set(0, SHELF.height + 0.45, 0);
        group.add(label);
        group.userData.label = label;

        scene.add(group);

        warehouseShelves.push({
            shelfId: slot.shelfId,
            block: slot.block,
            row: slot.row,
            column: slot.column,
            position: { x: slot.x, y: 0, z: slot.z },
            stop: slot.stop,
            occupied: false,
            item: null,
            priority: null,
            object3D: group
        });
    });
}


// =====================================================
// Create Complete Warehouse
// =====================================================

export function createWarehouse(scene) {

    warehouseShelves.length = 0;

    const slots = shelfSlots();

    createBuilding(scene);
    createFloorMarkings(scene);
    createRacks(scene, slots);
    createShelfRecords(scene, slots);

    console.log("Fulfillment centre:", ZONES.length, "zones,", warehouseShelves.length, "rack bays");

    return warehouseShelves;
}
