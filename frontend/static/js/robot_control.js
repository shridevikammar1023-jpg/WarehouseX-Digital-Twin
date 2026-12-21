// =====================================================
// WarehouseX Robot Control Dashboard
// AMR-01 Control and Monitoring
// =====================================================

document.addEventListener("DOMContentLoaded", () => {

    // =================================================
    // Robot Status Elements
    // =================================================

    const robotStatus = document.getElementById("robot-status");
    const robotSpeed = document.getElementById("robot-speed");
    const robotEmergency = document.getElementById("robot-emergency");

    const currentOrder = document.getElementById("current-order");
    const currentTask = document.getElementById("current-task");
    const currentLocation = document.getElementById("current-location");
    const destination = document.getElementById("destination");

    const batteryValue = document.getElementById("battery-value");
    const batteryLevel = document.getElementById("battery-level");

    const activityLog = document.getElementById("activity-log");


    // =================================================
    // Mode Controls
    // =================================================

    const autoMode = document.getElementById("auto-mode");
    const manualMode = document.getElementById("manual-mode");


    // =================================================
    // Manual Movement Buttons
    // =================================================

    const forwardButton = document.getElementById("forward");
    const backwardButton = document.getElementById("backward");
    const leftButton = document.getElementById("left");
    const rightButton = document.getElementById("right");
    const stopButton = document.getElementById("stop");
    const rotateLeftButton = document.getElementById("rotate-left");
    const rotateRightButton = document.getElementById("rotate-right");

    const movementButtons = [
        forwardButton,
        backwardButton,
        leftButton,
        rightButton,
        stopButton,
        rotateLeftButton,
        rotateRightButton
    ];


    // =================================================
    // Emergency Controls
    // =================================================

    const emergencyStopButton =
        document.getElementById("emergency-stop");

    const resetRobotButton =
        document.getElementById("reset-robot");

    const returnDepotButton =
        document.getElementById("return-depot");


    // =================================================
    // Warehouse Status Elements
    // =================================================

    const depotStatus = document.getElementById("depot-status");
    const shelfStatus = document.getElementById("shelf-status");
    const packingStatus = document.getElementById("packing-status");
    const chargingStatus = document.getElementById("charging-status");


    // =================================================
    // Robot State
    // =================================================

    let robotMode = "Automatic";
    let emergencyActive = false;
    let battery = 100;
    let returnDepotTimer = null;


    // =================================================
    // Activity Log
    // =================================================

    function addActivityLog(message) {

        const logEntry = document.createElement("p");

        const currentTime = new Date().toLocaleTimeString(
            [],
            {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit"
            }
        );

        logEntry.textContent = `${currentTime} ${message}`;

        activityLog.prepend(logEntry);

        // Keep only the latest 20 log messages
        const logEntries = activityLog.querySelectorAll("p");

        if (logEntries.length > 20) {
            logEntries[logEntries.length - 1].remove();
        }
    }


    // =================================================
    // Enable or Disable Manual Controls
    // =================================================

    function updateManualControls() {

        const enableControls =
            robotMode === "Manual" &&
            emergencyActive === false;

        movementButtons.forEach((button) => {

            button.disabled = !enableControls;

        });
    }


    // =================================================
    // Update Warehouse Location Indicators
    // =================================================

    function updateWarehouseStatus(location) {

        depotStatus.textContent = "⚪";
        shelfStatus.textContent = "⚪";
        packingStatus.textContent = "⚪";
        chargingStatus.textContent = "⚪";

        if (location === "Depot") {
            depotStatus.textContent = "✅";
        }

        else if (location === "Shelf") {
            shelfStatus.textContent = "✅";
        }

        else if (location === "Packing Station") {
            packingStatus.textContent = "✅";
        }

        else if (location === "Charging Station") {
            chargingStatus.textContent = "✅";
        }
    }


    // =================================================
    // Battery Update
    // =================================================

    function updateBattery(change) {

        battery += change;

        if (battery > 100) {
            battery = 100;
        }

        if (battery < 0) {
            battery = 0;
        }

        batteryValue.textContent = `${battery}%`;
        batteryLevel.style.width = `${battery}%`;

        if (battery > 50) {

            batteryLevel.style.background =
                "linear-gradient(90deg, #17bd72, #65e495)";

        }

        else if (battery > 20) {

            batteryLevel.style.background =
                "linear-gradient(90deg, #e6a322, #ffd166)";

        }

        else {

            batteryLevel.style.background =
                "linear-gradient(90deg, #d91f35, #ff5b6e)";

        }
    }


    // =================================================
    // Stop Robot Movement
    // =================================================

    function stopRobotMovement(logMessage = true) {

        robotSpeed.textContent = "0.0 m/s";

        if (
            robotMode === "Manual" &&
            emergencyActive === false
        ) {
            robotStatus.textContent = "🟡 Manual Ready";
            currentTask.textContent = "Manual Control";
        }

        if (logMessage) {
            addActivityLog("AMR-01 stopped.");
        }
    }


    // =================================================
    // Manual Movement Function
    // =================================================

    function manualMove(direction, speed, taskName) {

        if (robotMode !== "Manual") {

            addActivityLog(
                "Manual movement blocked. Select Manual Override."
            );

            return;
        }

        if (emergencyActive) {

            addActivityLog(
                "Movement blocked because Emergency Stop is active."
            );

            return;
        }

        robotStatus.textContent = "🟠 Manual Movement";

        robotSpeed.textContent = `${speed} m/s`;

        currentTask.textContent = taskName;

        destination.textContent = direction;

        updateBattery(-1);

        addActivityLog(
            `Manual command: ${taskName}.`
        );
    }


    // =================================================
    // Automatic Mode
    // =================================================

    autoMode.addEventListener("change", () => {

        if (!autoMode.checked) {
            return;
        }

        if (emergencyActive) {

            manualMode.checked = true;
            autoMode.checked = false;

            addActivityLog(
                "Automatic Mode blocked. Reset Emergency Stop first."
            );

            return;
        }

        robotMode = "Automatic";

        stopRobotMovement(false);

        robotStatus.textContent = "🟢 Automatic Mode";
        currentTask.textContent = "Waiting for Order";
        destination.textContent = "None";

        updateManualControls();

        addActivityLog(
            "Automatic Mode enabled. AMR-01 is ready for autonomous tasks."
        );
    });


    // =================================================
    // Manual Override Mode
    // =================================================

    manualMode.addEventListener("change", () => {

        if (!manualMode.checked) {
            return;
        }

        if (emergencyActive) {

            robotMode = "Manual";

            updateManualControls();

            addActivityLog(
                "Manual Override selected, but controls remain locked due to Emergency Stop."
            );

            return;
        }

        robotMode = "Manual";

        robotStatus.textContent = "🟡 Manual Override";
        robotSpeed.textContent = "0.0 m/s";

        currentTask.textContent = "Manual Control";
        destination.textContent = "Operator Command";

        updateManualControls();

        addActivityLog(
            "Manual Override enabled. Automatic operation paused."
        );
    });


    // =================================================
    // Manual Direction Buttons
    // =================================================

    forwardButton.addEventListener("click", () => {

        manualMove(
            "Forward",
            "0.4",
            "Moving Forward"
        );

    });


    backwardButton.addEventListener("click", () => {

        manualMove(
            "Reverse",
            "0.3",
            "Moving Backward"
        );

    });


    leftButton.addEventListener("click", () => {

        manualMove(
            "Left",
            "0.2",
            "Turning Left"
        );

    });


    rightButton.addEventListener("click", () => {

        manualMove(
            "Right",
            "0.2",
            "Turning Right"
        );

    });


    rotateLeftButton.addEventListener("click", () => {

        manualMove(
            "Rotate Left",
            "0.1",
            "Rotating Anticlockwise"
        );

    });


    rotateRightButton.addEventListener("click", () => {

        manualMove(
            "Rotate Right",
            "0.1",
            "Rotating Clockwise"
        );

    });


    stopButton.addEventListener("click", () => {

        if (robotMode !== "Manual" || emergencyActive) {
            return;
        }

        stopRobotMovement();

        destination.textContent = "None";

    });


    // =================================================
    // Emergency Stop
    // =================================================

    emergencyStopButton.addEventListener("click", () => {

        if (emergencyActive) {

            addActivityLog(
                "Emergency Stop is already active."
            );

            return;
        }

        emergencyActive = true;

        if (returnDepotTimer) {
            clearTimeout(returnDepotTimer);
            returnDepotTimer = null;
        }

        robotStatus.textContent = "🔴 EMERGENCY STOP";
        robotEmergency.textContent = "Yes";
        robotSpeed.textContent = "0.0 m/s";

        currentTask.textContent = "Emergency Stopped";
        destination.textContent = "None";

        updateManualControls();

        addActivityLog(
            "EMERGENCY STOP activated. All robot movement stopped."
        );
    });


    // =================================================
    // Reset Robot
    // =================================================

    resetRobotButton.addEventListener("click", () => {

        emergencyActive = false;
        robotMode = "Automatic";

        autoMode.checked = true;
        manualMode.checked = false;

        robotStatus.textContent = "🟢 Automatic Mode";
        robotEmergency.textContent = "No";
        robotSpeed.textContent = "0.0 m/s";

        currentOrder.textContent = "None";
        currentTask.textContent = "Waiting for Order";
        currentLocation.textContent = "Depot";
        destination.textContent = "None";

        updateWarehouseStatus("Depot");
        updateManualControls();

        addActivityLog(
            "AMR-01 reset successfully and returned to Automatic Mode."
        );
    });


    // =================================================
    // Return Robot to Depot
    // =================================================

    returnDepotButton.addEventListener("click", () => {

        if (emergencyActive) {

            addActivityLog(
                "Return to Depot blocked. Reset Emergency Stop first."
            );

            return;
        }

        robotMode = "Automatic";

        autoMode.checked = true;
        manualMode.checked = false;

        updateManualControls();

        robotStatus.textContent = "🔵 Returning to Depot";
        robotSpeed.textContent = "0.5 m/s";

        currentTask.textContent = "Returning to Depot";
        destination.textContent = "Depot";

        addActivityLog(
            "Return to Depot command sent to AMR-01."
        );

        returnDepotTimer = setTimeout(() => {

            currentLocation.textContent = "Depot";
            destination.textContent = "None";

            robotStatus.textContent = "🟢 Automatic Mode";
            robotSpeed.textContent = "0.0 m/s";
            currentTask.textContent = "Waiting for Order";

            updateWarehouseStatus("Depot");

            addActivityLog(
                "AMR-01 reached the Depot."
            );

            returnDepotTimer = null;

        }, 2500);
    });


    // =================================================
    // Initial Dashboard State
    // =================================================

    robotMode = "Automatic";
    emergencyActive = false;

    autoMode.checked = true;
    manualMode.checked = false;

    updateManualControls();
    updateWarehouseStatus("Depot");
    updateBattery(0);

    robotStatus.textContent = "🟢 Automatic Mode";
    currentTask.textContent = "Waiting for Order";

    addActivityLog(
        "AMR-01 monitoring dashboard connected."
    );

});