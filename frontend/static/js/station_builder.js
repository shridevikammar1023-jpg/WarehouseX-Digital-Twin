import * as THREE from "three";

import {
    PACK_STATIONS,
    CONVEYOR,
    DEPOT,
    CHARGERS,
    INBOUND
} from "./warehouse_layout.js";


// =====================================================
// Station Positions (first of each kind; the full lists
// are in warehouse_layout.js)
// =====================================================

export const stationPositions = {
    depot: new THREE.Vector3(DEPOT.x, 0, DEPOT.z),
    charging: new THREE.Vector3(CHARGERS[0].x, 0, CHARGERS[0].z),
    packing: new THREE.Vector3(PACK_STATIONS[0].x, 0, PACK_STATIONS[0].z)
};


// =====================================================
// Helpers
// =====================================================

function createStationLabel(text, backgroundColor, scale = [4, 1]) {

    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;

    const ctx = canvas.getContext("2d");
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 48px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
    label.scale.set(scale[0], scale[1], 1);
    label.renderOrder = 20;
    return label;
}

function box(width, height, depth, color, options = {}) {
    const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(width, height, depth),
        new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.2, ...options })
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
}

function pad(width, depth, color) {
    const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.06, depth),
        new THREE.MeshStandardMaterial({ color, roughness: 0.6, transparent: true, opacity: 0.8 })
    );
    mesh.position.y = 0.03;
    mesh.receiveShadow = true;
    return mesh;
}


// =====================================================
// Pack stations + conveyor to the outbound docks
// =====================================================

function createPackingArea(scene) {

    const beltMaterial = new THREE.MeshStandardMaterial({ color: 0x1d1f24, roughness: 0.9 });
    const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x8c9bb0, metalness: 0.6, roughness: 0.4 });

    // Main conveyor
    const length = CONVEYOR.xMax - CONVEYOR.xMin;
    const conveyor = new THREE.Group();

    const frame = new THREE.Mesh(new THREE.BoxGeometry(length, 0.7, CONVEYOR.halfZ * 2), frameMaterial);
    frame.position.y = 0.4;
    const belt = new THREE.Mesh(new THREE.BoxGeometry(length, 0.05, CONVEYOR.halfZ * 2 - 0.1), beltMaterial);
    belt.position.y = 0.78;
    conveyor.add(frame, belt);

    // Parcels riding on the belt
    for (let x = CONVEYOR.xMin + 2; x < CONVEYOR.xMax; x += 4.5) {
        const parcel = box(0.5, 0.35, 0.45, 0xc98b45);
        parcel.position.set(x - (CONVEYOR.xMin + CONVEYOR.xMax) / 2, 0.98, 0);
        conveyor.add(parcel);
    }

    conveyor.position.set((CONVEYOR.xMin + CONVEYOR.xMax) / 2, 0, CONVEYOR.z);
    scene.add(conveyor);

    return PACK_STATIONS.map(station => {

        const group = new THREE.Group();
        group.name = station.id;
        group.userData = { stationType: "packing", id: station.id };

        const base = pad(6.4, 6, 0xe99a2f);
        base.position.z = 1;
        group.add(base);

        const table = box(station.table.halfX * 2, 0.9, station.table.halfZ * 2, 0x88581f);
        table.position.y = 0.45;
        group.add(table);

        // Packer's screen and a stack of flat cartons
        const screen = box(0.6, 0.4, 0.05, 0x43e6ff, { emissive: 0x0c4654, emissiveIntensity: 1.2 });
        screen.position.set(0, 1.35, -0.55);
        group.add(screen);

        const flats = box(0.8, 0.3, 0.6, 0xb97a3c);
        flats.position.set(-1.05, 1.05, -0.3);
        group.add(flats);

        // Feeder conveyor down to the main belt
        const feeder = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 1.8), frameMaterial);
        feeder.position.set(0, 0.4, -1.9);
        group.add(feeder);

        const label = createStationLabel(station.id.replace("-", " "), "#a96317", [3.4, 0.85]);
        label.position.set(0, 2.6, 0);
        group.add(label);

        group.position.set(station.x, 0, station.z);
        scene.add(group);
        return group;
    });
}


// =====================================================
// Robot depot (parking bays)
// =====================================================

function createDepot(scene) {

    const group = new THREE.Group();
    group.name = "DEPOT_STATION";
    group.userData = { stationType: "depot" };

    const xs = DEPOT.bays.map(b => b.x);
    const width = Math.max(...xs) - Math.min(...xs) + 3;
    const center = (Math.max(...xs) + Math.min(...xs)) / 2;

    const base = pad(width, 3.2, 0x1e73e8);
    base.position.x = center - DEPOT.x;
    group.add(base);

    const label = createStationLabel("ROBOT DEPOT", "#1458a6", [5, 1.25]);
    label.position.set(center - DEPOT.x, 3, 1.3);
    group.add(label);

    group.position.set(DEPOT.x, 0, DEPOT.z);
    scene.add(group);
    return group;
}


// =====================================================
// Charging docks
// =====================================================

function createChargers(scene) {

    const xs = CHARGERS.map(c => c.x);
    const center = (Math.min(...xs) + Math.max(...xs)) / 2;

    const area = pad(Math.max(...xs) - Math.min(...xs) + 3.4, 3.6, 0x2dbd78);
    area.position.set(center, 0.03, 28);
    scene.add(area);

    CHARGERS.forEach(charger => {

        const cabinet = box(0.9, 1.6, 0.7, 0x1d7d50, { metalness: 0.4 });
        cabinet.position.set(charger.x, 0.8, charger.z);
        scene.add(cabinet);

        const screen = box(0.45, 0.3, 0.05, 0x43e6ff, { emissive: 0x0c4654, emissiveIntensity: 1.3 });
        screen.position.set(charger.x, 1.1, charger.z - 0.38);
        scene.add(screen);

        const contact = box(0.5, 0.12, 0.3, 0xf2b705);
        contact.position.set(charger.x, 0.2, charger.z - 0.5);
        scene.add(contact);
    });

    const label = createStationLabel("CHARGING", "#17643f", [4, 1]);
    label.position.set(center, 3, 28);
    scene.add(label);
}


// =====================================================
// Inbound receiving: pallets waiting for put-away
// =====================================================

function createInbound(scene) {

    const palletMaterial = new THREE.MeshStandardMaterial({ color: 0x9c7a4c, roughness: 0.8 });
    const wrapColors = [0xc98b45, 0xa86d32, 0xd59a55];

    INBOUND.pallets.forEach((pallet, i) => {

        const base = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.15, 1.2), palletMaterial);
        base.position.set(pallet.x, 0.08, pallet.z);
        base.receiveShadow = true;
        scene.add(base);

        const height = 0.6 + ((i * 37) % 5) * 0.18;
        const load = box(1.1, height, 1.1, wrapColors[i % wrapColors.length]);
        load.position.set(pallet.x, 0.15 + height / 2, pallet.z);
        scene.add(load);
    });

    const label = createStationLabel("INBOUND", "#3d5470", [3.4, 0.85]);
    label.position.set(INBOUND.x, 2.6, INBOUND.z);
    scene.add(label);
}


// =====================================================
// Add All Stations
// =====================================================

export function createStations(scene) {

    const packing = createPackingArea(scene);
    const depot = createDepot(scene);
    createChargers(scene);
    createInbound(scene);

    return { depot, packing, positions: stationPositions };
}
