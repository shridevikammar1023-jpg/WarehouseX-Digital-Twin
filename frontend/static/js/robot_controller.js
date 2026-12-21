import * as THREE from "three";


// =====================================================
// Robot Route and Manual Controller
// =====================================================

export function createRobotController(robot) {

    let routePoints = [];

    let currentPointIndex = 0;

    let isMoving = false;

    let movementStatus = "Idle";

    let onRouteCompleted = null;

    let manualCommand = null;


    const robotSpeed = 2.5;

    const manualSpeed = 2.5;

    const rotationSpeed = 1.8;

    const turnSpeed = 5;

    const arrivalDistance = 0.08;


    // -------------------------------------------------
    // Set New Automatic Route
    // -------------------------------------------------

    function setRoute(points, completedCallback = null) {

        if (!Array.isArray(points)) {

            console.error(
                "Robot route must be an array."
            );

            return;
        }

        if (points.length < 2) {

            console.error(
                "Robot route must contain at least two points."
            );

            return;
        }


        manualCommand = null;

        isMoving = false;


        routePoints =
            points.map(
                point => point.clone()
            );


        currentPointIndex = 0;

        onRouteCompleted =
            completedCallback;


        robot.position.copy(
            routePoints[0]
        );


        movementStatus =
            "Route Ready";


        console.log(
            "Robot route created:",
            routePoints
        );
    }


    // -------------------------------------------------
    // Start Automatic Robot Movement
    // -------------------------------------------------

    function startRobot() {

        if (routePoints.length < 2) {

            console.warn(
                "Robot cannot start because no route is available."
            );

            return;
        }


        manualCommand = null;

        isMoving = true;

        movementStatus =
            "Automatic Movement";


        console.log(
            "AMR automatic movement started"
        );
    }


    // -------------------------------------------------
    // Stop Robot
    // -------------------------------------------------

    function stopRobot() {

        isMoving = false;

        manualCommand = null;

        movementStatus =
            "Stopped";


        console.log(
            "AMR stopped"
        );
    }


    // Alias used by the manual-control listener
    function stop() {

        stopRobot();
    }


    // -------------------------------------------------
    // Reset Robot
    // -------------------------------------------------

    function resetRobot() {

        isMoving = false;

        manualCommand = null;

        currentPointIndex = 0;

        movementStatus =
            "Idle";


        if (routePoints.length > 0) {

            robot.position.copy(
                routePoints[0]
            );
        }


        console.log(
            "AMR reset to starting position"
        );
    }


    // -------------------------------------------------
    // Manual Movement Commands
    // -------------------------------------------------

    function startManualCommand(command, status) {

        isMoving = false;

        manualCommand = command;

        movementStatus = status;


        console.log(
            `Manual command: ${status}`
        );
    }


    function moveForward() {

        startManualCommand(
            "forward",
            "Manual Forward"
        );
    }


    function moveBackward() {

        startManualCommand(
            "backward",
            "Manual Backward"
        );
    }


    function moveLeft() {

        startManualCommand(
            "left",
            "Manual Left"
        );
    }


    function moveRight() {

        startManualCommand(
            "right",
            "Manual Right"
        );
    }


    function rotateLeft() {

        startManualCommand(
            "rotateLeft",
            "Rotating Left"
        );
    }


    function rotateRight() {

        startManualCommand(
            "rotateRight",
            "Rotating Right"
        );
    }


    // -------------------------------------------------
    // Get Robot State
    // -------------------------------------------------

    function getState() {

        return {

            isMoving:
                isMoving,

            manualCommand:
                manualCommand,

            status:
                movementStatus,

            currentPoint:
                currentPointIndex,

            totalPoints:
                routePoints.length,

            position: {

                x:
                    robot.position.x,

                y:
                    robot.position.y,

                z:
                    robot.position.z
            }

        };
    }


    // -------------------------------------------------
    // Finish Automatic Route
    // -------------------------------------------------

    function completeRoute() {

        isMoving = false;

        movementStatus =
            "Route Completed";


        console.log(
            "AMR reached route destination"
        );


        const completedCallback =
            onRouteCompleted;


        onRouteCompleted = null;


        if (
            typeof completedCallback ===
            "function"
        ) {

            completedCallback();
        }
    }


    // -------------------------------------------------
    // Update Manual Movement
    // -------------------------------------------------

    function updateManualMovement(deltaTime) {

        if (!manualCommand) {
            return;
        }


        const movementDistance =
            manualSpeed * deltaTime;


        const rotationDistance =
            rotationSpeed * deltaTime;


        /*
            The robot's local forward direction.

            Three.js uses the negative Z direction
            as the standard forward direction.
        */

        const forwardDirection =
            new THREE.Vector3(
                0,
                0,
                -1
            );


        forwardDirection.applyQuaternion(
            robot.quaternion
        );


        forwardDirection.y = 0;

        forwardDirection.normalize();


        const rightDirection =
            new THREE.Vector3(
                1,
                0,
                0
            );


        rightDirection.applyQuaternion(
            robot.quaternion
        );


        rightDirection.y = 0;

        rightDirection.normalize();


        switch (manualCommand) {

            case "forward":

                robot.position.addScaledVector(
                    forwardDirection,
                    movementDistance
                );

                break;


            case "backward":

                robot.position.addScaledVector(
                    forwardDirection,
                    -movementDistance
                );

                break;


            case "left":

                robot.position.addScaledVector(
                    rightDirection,
                    -movementDistance
                );

                break;


            case "right":

                robot.position.addScaledVector(
                    rightDirection,
                    movementDistance
                );

                break;


            case "rotateLeft":

                robot.rotation.y +=
                    rotationDistance;

                break;


            case "rotateRight":

                robot.rotation.y -=
                    rotationDistance;

                break;


            default:

                manualCommand = null;

                movementStatus =
                    "Stopped";
        }
    }


    // -------------------------------------------------
    // Update Automatic Route Movement
    // -------------------------------------------------

    function updateAutomaticMovement(
        deltaTime
    ) {

        if (!isMoving) {
            return;
        }


        if (routePoints.length < 2) {

            stopRobot();

            return;
        }


        if (
            currentPointIndex >=
            routePoints.length - 1
        ) {

            completeRoute();

            return;
        }


        const currentTarget =
            routePoints[
                currentPointIndex + 1
            ];


        const direction =
            new THREE.Vector3()
                .subVectors(
                    currentTarget,
                    robot.position
                );


        const distanceToTarget =
            direction.length();


        // Robot reached waypoint
        if (
            distanceToTarget <=
            arrivalDistance
        ) {

            robot.position.copy(
                currentTarget
            );


            currentPointIndex++;


            if (
                currentPointIndex >=
                routePoints.length - 1
            ) {

                completeRoute();
            }


            return;
        }


        direction.normalize();


        // Rotate robot toward movement direction.
        // The robot's front (bumper, display) is its local -Z side.
        const targetRotation =
            Math.atan2(
                -direction.x,
                -direction.z
            );

        let turn =
            targetRotation - robot.rotation.y;

        // Shortest way round
        turn = Math.atan2(
            Math.sin(turn),
            Math.cos(turn)
        );

        const maxTurn =
            turnSpeed * deltaTime;

        robot.rotation.y +=
            Math.max(
                -maxTurn,
                Math.min(maxTurn, turn)
            );

        // Turn on the spot before driving off at a corner
        if (Math.abs(turn) > 0.5) {
            return;
        }


        // Prevent robot from moving beyond target
        const movementDistance =
            Math.min(
                robotSpeed * deltaTime,
                distanceToTarget
            );


        robot.position.addScaledVector(
            direction,
            movementDistance
        );
    }


    // -------------------------------------------------
    // Main Update
    // -------------------------------------------------

    function update(deltaTime) {

        if (manualCommand) {

            updateManualMovement(
                deltaTime
            );

            return;
        }


        updateAutomaticMovement(
            deltaTime
        );
    }


    // -------------------------------------------------
    // Public Controller Functions
    // -------------------------------------------------

    return {

        setRoute,

        startRobot,

        stopRobot,

        stop,

        resetRobot,

        moveForward,

        moveBackward,

        moveLeft,

        moveRight,

        rotateLeft,

        rotateRight,

        update,

        getState

    };
}