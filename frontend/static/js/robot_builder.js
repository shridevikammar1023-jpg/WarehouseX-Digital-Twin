import * as THREE from "three";

import {
    stationPositions
} from "./station_builder.js";


// =====================================================
// Create Professional AMR Robot
// =====================================================

export function createRobot(
    scene,
    options = {}
) {

    // Name, body colour and start position (fleet support)
    const robotId =
        options.name || "AMR-01";

    const panelColor =
        options.color ?? 0x1565c0;

    const robotGroup =
        new THREE.Group();


    // -------------------------------------------------
    // Materials
    // -------------------------------------------------

    const darkBodyMaterial =
        new THREE.MeshStandardMaterial({
            color: 0x1f2937,
            metalness: 0.65,
            roughness: 0.28
        });

    const bluePanelMaterial =
        new THREE.MeshStandardMaterial({
            color: panelColor,
            metalness: 0.5,
            roughness: 0.3
        });

    const lightPanelMaterial =
        new THREE.MeshStandardMaterial({
            color: 0xdce6f2,
            metalness: 0.25,
            roughness: 0.35
        });

    const blackMaterial =
        new THREE.MeshStandardMaterial({
            color: 0x090909,
            roughness: 0.75
        });

    const glassMaterial =
        new THREE.MeshStandardMaterial({
            color: 0x1dd3ff,
            emissive: 0x073a45,
            emissiveIntensity: 1.2,
            metalness: 0.15,
            roughness: 0.2
        });

    const warningMaterial =
        new THREE.MeshStandardMaterial({
            color: 0xffb300,
            emissive: 0x7a3f00,
            emissiveIntensity: 1.4
        });


    // -------------------------------------------------
    // Main Chassis
    // -------------------------------------------------

    const chassis =
        new THREE.Mesh(

            new THREE.BoxGeometry(
                1.8,
                0.42,
                1.25
            ),

            darkBodyMaterial
        );

    chassis.position.y =
        0.42;

    chassis.castShadow = true;

    robotGroup.add(
        chassis
    );


    // -------------------------------------------------
    // Front Bumper
    // -------------------------------------------------

    const frontBumper =
        new THREE.Mesh(

            new THREE.BoxGeometry(
                1.9,
                0.2,
                0.18
            ),

            blackMaterial
        );

    frontBumper.position.set(
        0,
        0.28,
        -0.7
    );

    robotGroup.add(
        frontBumper
    );


    // -------------------------------------------------
    // Rear Bumper
    // -------------------------------------------------

    const rearBumper =
        frontBumper.clone();

    rearBumper.position.z =
        0.7;

    robotGroup.add(
        rearBumper
    );


    // -------------------------------------------------
    // Upper Body
    // -------------------------------------------------

    const upperBody =
        new THREE.Mesh(

            new THREE.BoxGeometry(
                1.35,
                0.42,
                0.9
            ),

            bluePanelMaterial
        );

    upperBody.position.y =
        0.83;

    upperBody.castShadow = true;

    robotGroup.add(
        upperBody
    );


    // -------------------------------------------------
    // Side Panels
    // -------------------------------------------------

    const leftPanel =
        new THREE.Mesh(

            new THREE.BoxGeometry(
                0.08,
                0.48,
                0.88
            ),

            lightPanelMaterial
        );

    leftPanel.position.set(
        -0.72,
        0.82,
        0
    );

    robotGroup.add(
        leftPanel
    );

    const rightPanel =
        leftPanel.clone();

    rightPanel.position.x =
        0.72;

    robotGroup.add(
        rightPanel
    );


    // -------------------------------------------------
    // Carrying Platform
    // -------------------------------------------------

    const carryingPlatform =
        new THREE.Mesh(

            new THREE.BoxGeometry(
                1.6,
                0.14,
                1.1
            ),

            lightPanelMaterial
        );

    carryingPlatform.position.y =
        1.12;

    carryingPlatform.castShadow = true;

    robotGroup.add(
        carryingPlatform
    );


    const borderMaterial =
        new THREE.MeshStandardMaterial({
            color: 0x6b7280,
            metalness: 0.5,
            roughness: 0.35
        });

    const frontRail =
        new THREE.Mesh(

            new THREE.BoxGeometry(
                1.6,
                0.12,
                0.08
            ),

            borderMaterial
        );

    frontRail.position.set(
        0,
        1.24,
        -0.52
    );

    robotGroup.add(
        frontRail
    );

    const rearRail =
        frontRail.clone();

    rearRail.position.z =
        0.52;

    robotGroup.add(
        rearRail
    );


    // -------------------------------------------------
    // Wheels
    // -------------------------------------------------

    const wheelGeometry =
        new THREE.CylinderGeometry(
            0.24,
            0.24,
            0.18,
            32
        );

    const wheelPositions = [

        [-0.72, 0.28, -0.45],

        [0.72, 0.28, -0.45],

        [-0.72, 0.28, 0.45],

        [0.72, 0.28, 0.45]

    ];

    wheelPositions.forEach(
        function (position) {

            const wheel =
                new THREE.Mesh(
                    wheelGeometry,
                    blackMaterial
                );

            wheel.rotation.z =
                Math.PI / 2;

            wheel.position.set(
                position[0],
                position[1],
                position[2]
            );

            robotGroup.add(
                wheel
            );

            const hub =
                new THREE.Mesh(

                    new THREE.CylinderGeometry(
                        0.1,
                        0.1,
                        0.2,
                        24
                    ),

                    lightPanelMaterial
                );

            hub.rotation.z =
                Math.PI / 2;

            hub.position.copy(
                wheel.position
            );

            robotGroup.add(
                hub
            );
        }
    );


    // -------------------------------------------------
    // Front Display
    // -------------------------------------------------

    const displayPanel =
        new THREE.Mesh(

            new THREE.BoxGeometry(
                0.7,
                0.28,
                0.06
            ),

            glassMaterial
        );

    displayPanel.position.set(
        0,
        0.78,
        -0.49
    );

    robotGroup.add(
        displayPanel
    );


    // -------------------------------------------------
    // Proximity Sensors
    // -------------------------------------------------

    const sensorGeometry =
        new THREE.SphereGeometry(
            0.07,
            20,
            20
        );

    const leftSensor =
        new THREE.Mesh(
            sensorGeometry,
            glassMaterial
        );

    leftSensor.position.set(
        -0.55,
        0.48,
        -0.65
    );

    robotGroup.add(
        leftSensor
    );

    const rightSensor =
        leftSensor.clone();

    rightSensor.position.x =
        0.55;

    robotGroup.add(
        rightSensor
    );


    // -------------------------------------------------
    // LiDAR
    // -------------------------------------------------

    const lidarBase =
        new THREE.Mesh(

            new THREE.CylinderGeometry(
                0.18,
                0.22,
                0.14,
                32
            ),

            blackMaterial
        );

    lidarBase.position.set(
        0,
        1.3,
        0
    );

    robotGroup.add(
        lidarBase
    );

    const lidarScanner =
        new THREE.Mesh(

            new THREE.CylinderGeometry(
                0.14,
                0.14,
                0.12,
                32
            ),

            glassMaterial
        );

    lidarScanner.position.set(
        0,
        1.42,
        0
    );

    robotGroup.add(
        lidarScanner
    );


    // -------------------------------------------------
    // Warning Lights
    // -------------------------------------------------

    const warningLightGeometry =
        new THREE.SphereGeometry(
            0.065,
            20,
            20
        );

    const leftWarningLight =
        new THREE.Mesh(
            warningLightGeometry,
            warningMaterial
        );

    leftWarningLight.position.set(
        -0.62,
        1.12,
        -0.45
    );

    robotGroup.add(
        leftWarningLight
    );

    const rightWarningLight =
        leftWarningLight.clone();

    rightWarningLight.position.x =
        0.62;

    robotGroup.add(
        rightWarningLight
    );


    // -------------------------------------------------
    // Ventilation Strips
    // -------------------------------------------------

    for (
        let i = 0;
        i < 4;
        i++
    ) {

        const vent =
            new THREE.Mesh(

                new THREE.BoxGeometry(
                    0.05,
                    0.05,
                    0.5
                ),

                blackMaterial
            );

        vent.position.set(
            0.91,
            0.55 + i * 0.1,
            0
        );

        robotGroup.add(
            vent
        );
    }


    // -------------------------------------------------
    // Robot Start Position
    // -------------------------------------------------

    const startPosition =
        options.position ||
        stationPositions.depot;

    robotGroup.position.set(
        startPosition.x,
        0.2,
        startPosition.z
    );

    robotGroup.rotation.y =
        options.rotation ?? Math.PI;

    robotGroup.name =
        robotId.replace("-", "_");

    robotGroup.userData = {

        robotId:
            robotId,

        status:
            "Idle",

        battery:
            100

    };

    scene.add(
        robotGroup
    );

    return robotGroup;
}