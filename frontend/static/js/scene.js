import * as THREE from "three";

import {
    OrbitControls
} from "three/addons/controls/OrbitControls.js";

import {
    createWarehouse,
    warehouseShelves,
    updateShelfLabels
} from "./warehouse_builder.js";

import {
    createStations,
    stationPositions
} from "./station_builder.js";

import {
    assignInventoryToShelves
} from "./inventory_manager.js";

import {
    createFleet
} from "./fleet_manager.js";

import {
    loadSettings
} from "./app_settings.js";


// =====================================================
// Scene Container
// =====================================================

const container =
    document.getElementById(
        "scene-container"
    );


// =====================================================
// Scene
// =====================================================

const scene =
    new THREE.Scene();

scene.background =
    new THREE.Color(
        0xdbe4ef
    );


// =====================================================
// Camera
// =====================================================

const camera =
    new THREE.PerspectiveCamera(
        45,
        container.clientWidth /
            container.clientHeight,
        0.1,
        600
    );

// Overview of the whole fulfillment centre
camera.position.set(
    0,
    56,
    59
);

// Narrow windows: step back so the whole floor fits
camera.position.multiplyScalar(
    Math.max(1, 1.55 / camera.aspect)
);


// =====================================================
// Renderer
// =====================================================

const renderer =
    new THREE.WebGLRenderer({
        antialias: true
    });

renderer.setSize(
    container.clientWidth,
    container.clientHeight
);

renderer.setPixelRatio(
    Math.min(
        window.devicePixelRatio,
        2
    )
);

renderer.shadowMap.enabled =
    true;

renderer.shadowMap.type =
    THREE.PCFSoftShadowMap;

// Shadows are redrawn every few frames instead of every frame
// (racks never move; robots move ~10 cm in that time)
renderer.shadowMap.autoUpdate =
    false;

renderer.shadowMap.needsUpdate =
    true;

container.innerHTML = "";

container.appendChild(
    renderer.domElement
);


// =====================================================
// Controls
// =====================================================

const controls =
    new OrbitControls(
        camera,
        renderer.domElement
    );

controls.enableDamping =
    true;

controls.target.set(
    0,
    0,
    0
);

controls.maxPolarAngle =
    Math.PI / 2.05;

controls.minDistance = 4;
controls.maxDistance = 170;


// =====================================================
// Lighting
// =====================================================

const ambientLight =
    new THREE.AmbientLight(
        0xffffff,
        0.9
    );

scene.add(
    ambientLight
);

// Sky / floor bounce light, like a tall warehouse roof
scene.add(
    new THREE.HemisphereLight(
        0xdfe8ff,
        0x2a3a50,
        1.1
    )
);


const directionalLight =
    new THREE.DirectionalLight(
        0xffffff,
        2
    );

directionalLight.position.set(
    30,
    60,
    35
);

directionalLight.castShadow =
    true;

directionalLight.shadow.mapSize.width =
    2048;

directionalLight.shadow.mapSize.height =
    2048;

// Shadow area covers the whole 80 m × 60 m building
Object.assign(
    directionalLight.shadow.camera,
    { left: -55, right: 55, top: 50, bottom: -50, near: 1, far: 200 }
);

directionalLight.shadow.bias =
    -0.0005;

scene.add(
    directionalLight
);


// =====================================================
// Create Warehouse
// =====================================================

createWarehouse(
    scene
);

assignInventoryToShelves(
    warehouseShelves
);

const stations =
    createStations(
        scene
    );


// =====================================================
// Robot Fleet (robots listed on the Settings page)
// =====================================================

let fleet = null;

loadSettings().then(settings => {

    fleet =
        createFleet({
            scene,
            camera,
            canvas: renderer.domElement,
            warehouseShelves,
            stationPositions,
            robotNames: settings.robots,
            tripCapacity: settings.trip_capacity
        });
});


// =====================================================
// Animation Loop
// =====================================================

const clock =
    new THREE.Clock();

let frame = 0;


function animate() {

    requestAnimationFrame(
        animate
    );


    // Capped so the robot does not jump after the tab was hidden
    const deltaTime =
        Math.min(
            clock.getDelta(),
            0.1
        );


    fleet?.update(
        deltaTime
    );


    controls.update();


    frame++;

    if (frame % 3 === 0) {
        renderer.shadowMap.needsUpdate = true;
    }

    // Rack labels only when the camera is close enough to read them
    if (frame % 10 === 0) {
        updateShelfLabels(camera);
    }


    renderer.render(
        scene,
        camera
    );
}


animate();

// Browsers pause requestAnimationFrame in hidden tabs. A worker timer
// is not paused, so it keeps the robots working while this tab is
// hidden (for example while Route Optimization is open in another tab).
// Nothing is drawn then; the view catches up when the tab is shown.
const ticker = new Worker(URL.createObjectURL(new Blob(
    ["setInterval(() => postMessage(0), 50);"],
    { type: "text/javascript" }
)));

ticker.onmessage = () => {
    if (!document.hidden) return;
    fleet?.update(Math.min(clock.getDelta(), 0.1));
};

// For debugging (draw calls: warehouseScene.renderer.info.render.calls)
window.warehouseScene = { scene, camera, renderer };


// =====================================================
// Resize
// =====================================================

window.addEventListener(
    "resize",
    function () {

        const width =
            container.clientWidth;

        const height =
            container.clientHeight;


        camera.aspect =
            width / height;


        camera.updateProjectionMatrix();


        renderer.setSize(
            width,
            height
        );
    }
);

// The view also changes size without a window resize (full screen,
// page layout), so watch the container itself
new ResizeObserver(() => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    renderer.shadowMap.needsUpdate = true;
}).observe(container);

