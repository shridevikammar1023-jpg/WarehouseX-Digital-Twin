from flask import Flask, render_template, request, jsonify
from flask_mysqldb import MySQL
import MySQLdb
import os

from config import Config


# =====================================================
# Create Flask Application
# =====================================================

app = Flask(
    __name__,
    template_folder="frontend/templates",
    static_folder="frontend/static"
)


# =====================================================
# MySQL Configuration
# =====================================================

# Settings are read from environment variables (see config.py / .env.example)
app.config.from_object(Config)


# Create MySQL connection manager
mysql = MySQL(app)


# =====================================================
# Create Tables On Startup (safe to run repeatedly)
# =====================================================

def init_db():
    """
    Create the orders table if it does not exist yet, so a fresh
    hosted database works without running SQL by hand.
    """
    try:
        connection = MySQLdb.connect(
            host=app.config["MYSQL_HOST"],
            port=app.config["MYSQL_PORT"],
            user=app.config["MYSQL_USER"],
            passwd=app.config["MYSQL_PASSWORD"],
            db=app.config["MYSQL_DB"],
        )
    except MySQLdb.Error as error:
        print(f"[init_db] Could not connect to MySQL: {error}")
        return

    try:
        cursor = connection.cursor()
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS orders (
                id INT AUTO_INCREMENT PRIMARY KEY,
                order_id VARCHAR(20) UNIQUE NULL,
                item VARCHAR(100) NOT NULL,
                shelf_id VARCHAR(20) NOT NULL,
                quantity INT NOT NULL,
                robot VARCHAR(50),
                priority VARCHAR(20) NOT NULL,
                status VARCHAR(30) NOT NULL DEFAULT 'Pending',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                completed_at DATETIME NULL
            )
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS settings (
                setting_key VARCHAR(50) PRIMARY KEY,
                setting_value VARCHAR(255) NOT NULL
            )
            """
        )
        connection.commit()
        cursor.close()
    finally:
        connection.close()


init_db()


def safe_rollback():
    """
    Roll back the current transaction, but never crash if the
    database connection itself is the thing that failed.
    """
    try:
        mysql.connection.rollback()
    except Exception:
        pass


# =====================================================
# Main Warehouse Dashboard
# =====================================================

@app.route("/")
def home():
    """
    Load the main Warehouse Digital Twin page.
    """
    return render_template("index.html")


# =====================================================
# Inventory Dashboard
# =====================================================

@app.route("/inventory")
def inventory():
    """
    Load the shelf-wise Inventory Dashboard.
    """
    return render_template("inventory.html")


# =====================================================
# Shelf Details Page
# =====================================================

@app.route("/shelf/<shelf_id>")
def shelf_details(shelf_id):
    """
    Load the details page for the selected warehouse shelf.

    Examples:
    /shelf/A1
    /shelf/B5
    /shelf/D3
    """

    return render_template(
        "shelf_details.html",
        shelf_id=shelf_id
    )


# =====================================================
# Orders Dashboard
# =====================================================

@app.route("/orders")
def orders():
    """
    Load the Warehouse Orders Dashboard.
    """
    return render_template("orders.html")


# =====================================================
# Order Details Page
# =====================================================

@app.route("/order/<order_id>")
def order_details(order_id):
    """
    Load details for the selected warehouse order.

    Example:
    /order/ORD000001
    """

    return render_template(
        "order_details.html",
        order_id=order_id
    )


# =====================================================
# MySQL Connection Test
# =====================================================

@app.route("/test-db")
def test_db():
    """
    Test whether Flask can connect to the WarehouseX
    MySQL database.
    """

    cursor = None

    try:
        cursor = mysql.connection.cursor()

        cursor.execute(
            """
            SELECT
                DATABASE() AS database_name,
                VERSION() AS mysql_version
            """
        )

        result = cursor.fetchone()

        return (
            "<h2>MySQL connection successful</h2>"
            f"<p>Database: {result['database_name']}</p>"
            f"<p>MySQL version: {result['mysql_version']}</p>"
        )

    except MySQLdb.Error as error:
        return (
            "<h2>MySQL connection failed</h2>"
            f"<p>{str(error)}</p>"
        ), 500

    finally:
        if cursor is not None:
            cursor.close()


# =====================================================
# Order API Routes
# =====================================================

# -----------------------------------------------------
# Get All Orders
# -----------------------------------------------------

@app.route("/api/orders", methods=["GET"])
def get_orders():
    """
    Return all orders stored in the MySQL database.
    """

    cursor = None

    try:
        cursor = mysql.connection.cursor()

        # Remove old completed orders (period set on the Settings page)
        cleanup_completed_orders(cursor)

        cursor.execute(
            """
            SELECT
                id,
                order_id,
                item,
                shelf_id,
                quantity,
                robot,
                priority,
                status,
                created_at
            FROM orders
            ORDER BY created_at DESC, id DESC
            """
        )

        order_rows = cursor.fetchall()

        for order in order_rows:
            if order["created_at"]:
                order["created_at"] = order["created_at"].strftime(
                    "%Y-%m-%d %H:%M:%S"
                )

        return jsonify({
            "success": True,
            "orders": order_rows
        }), 200

    except MySQLdb.Error as error:
        return jsonify({
            "success": False,
            "message": f"Unable to load orders: {str(error)}"
        }), 500

    finally:
        if cursor is not None:
            cursor.close()


# -----------------------------------------------------
# Get One Order
# -----------------------------------------------------

@app.route("/api/orders/<order_id>", methods=["GET"])
def get_order(order_id):
    """
    Return one order using its order ID.
    """

    cursor = None

    try:
        cleaned_order_id = order_id.strip().upper()

        cursor = mysql.connection.cursor()

        cursor.execute(
            """
            SELECT
                id,
                order_id,
                item,
                shelf_id,
                quantity,
                robot,
                priority,
                status,
                created_at
            FROM orders
            WHERE order_id = %s
            """,
            (cleaned_order_id,)
        )

        order = cursor.fetchone()

        if order is None:
            return jsonify({
                "success": False,
                "message": "Order not found."
            }), 404

        if order["created_at"]:
            order["created_at"] = order["created_at"].strftime(
                "%Y-%m-%d %H:%M:%S"
            )

        return jsonify({
            "success": True,
            "order": order
        }), 200

    except MySQLdb.Error as error:
        return jsonify({
            "success": False,
            "message": f"Unable to load the order: {str(error)}"
        }), 500

    finally:
        if cursor is not None:
            cursor.close()


# -----------------------------------------------------
# Create Order
# -----------------------------------------------------

@app.route("/api/orders", methods=["POST"])
def create_order():
    """
    Create a new order and permanently store it in MySQL.
    """

    cursor = None

    try:
        data = request.get_json(silent=True)

        if not data:
            return jsonify({
                "success": False,
                "message": "No order data was received."
            }), 400

        item = str(data.get("item", "")).strip()
        shelf_id = str(data.get("shelf_id", "")).strip().upper()
        robot = str(data.get("robot", "")).strip()
        priority = str(data.get("priority", "")).strip().title()

        try:
            quantity = int(data.get("quantity", 0))
        except (TypeError, ValueError):
            quantity = 0

        if not item:
            return jsonify({
                "success": False,
                "message": "Item is required."
            }), 400

        if not shelf_id:
            return jsonify({
                "success": False,
                "message": "Shelf ID is required."
            }), 400

        if quantity <= 0:
            return jsonify({
                "success": False,
                "message": "Quantity must be greater than zero."
            }), 400

        valid_priorities = [
            "Low",
            "Medium",
            "High",
            "Urgent"
        ]

        if priority not in valid_priorities:
            return jsonify({
                "success": False,
                "message": "Priority must be Low, Medium, High or Urgent."
            }), 400

        cursor = mysql.connection.cursor()

        cursor.execute(
            """
            INSERT INTO orders (
                order_id,
                item,
                shelf_id,
                quantity,
                robot,
                priority,
                status
            )
            VALUES (
                %s,
                %s,
                %s,
                %s,
                %s,
                %s,
                %s
            )
            """,
            (
                None,
                item,
                shelf_id,
                quantity,
                robot if robot else None,
                priority,
                "Pending"
            )
        )

        database_id = cursor.lastrowid
        generated_order_id = f"ORD{database_id:06d}"

        cursor.execute(
            """
            UPDATE orders
            SET order_id = %s
            WHERE id = %s
            """,
            (
                generated_order_id,
                database_id
            )
        )

        mysql.connection.commit()

        cursor.execute(
            """
            SELECT
                id,
                order_id,
                item,
                shelf_id,
                quantity,
                robot,
                priority,
                status,
                created_at
            FROM orders
            WHERE id = %s
            """,
            (database_id,)
        )

        created_order = cursor.fetchone()

        if created_order["created_at"]:
            created_order["created_at"] = created_order[
                "created_at"
            ].strftime("%Y-%m-%d %H:%M:%S")

        return jsonify({
            "success": True,
            "message": "Order created successfully.",
            "order": created_order
        }), 201

    except MySQLdb.IntegrityError as error:
        safe_rollback()

        return jsonify({
            "success": False,
            "message": f"Database integrity error: {str(error)}"
        }), 409

    except MySQLdb.Error as error:
        safe_rollback()

        return jsonify({
            "success": False,
            "message": f"Unable to create the order: {str(error)}"
        }), 500

    finally:
        if cursor is not None:
            cursor.close()


# -----------------------------------------------------
# Update Order Status
# -----------------------------------------------------

@app.route("/api/orders/<order_id>/status", methods=["PUT"])
def update_order_status(order_id):
    """
    Update the status of an existing order.
    """

    cursor = None

    try:

        data = request.get_json(silent=True)

        if not data:
            return jsonify({
                "success": False,
                "message": "No status data was received."
            }), 400

        cleaned_order_id = order_id.strip().upper()

        status = str(
            data.get("status", "")
        ).strip().title()

        valid_statuses = [
            "Pending",
            "In Progress",
            "Packing",
            "Completed",
            "Cancelled"
        ]

        if status not in valid_statuses:

            return jsonify({
                "success": False,
                "message":
                "Status must be Pending, In Progress, Packing, Completed or Cancelled."
            }), 400

        cursor = mysql.connection.cursor()

        cursor.execute(
            """
            SELECT id
            FROM orders
            WHERE order_id=%s
            """,
            (cleaned_order_id,)
        )

        existing_order = cursor.fetchone()

        if existing_order is None:

            return jsonify({
                "success": False,
                "message": "Order not found."
            }), 404


        # -----------------------------------------
        # Completed
        # Save completion time
        # -----------------------------------------

        if status == "Completed":

            cursor.execute(
                """
                UPDATE orders
                SET
                    status=%s,
                    completed_at=NOW()
                WHERE order_id=%s
                """,
                (
                    status,
                    cleaned_order_id
                )
            )

        # -----------------------------------------
        # Any other status
        # Remove completion time
        # -----------------------------------------

        else:

            cursor.execute(
                """
                UPDATE orders
                SET
                    status=%s,
                    completed_at=NULL
                WHERE order_id=%s
                """,
                (
                    status,
                    cleaned_order_id
                )
            )

        # Optional: record which robot is handling the order
        # (the fleet sets this when it picks an unassigned order,
        # and clears it again if the order goes back to the queue)
        if "robot" in data:

            robot_value = str(data.get("robot") or "").strip().upper()

            if len(robot_value) > 50:
                safe_rollback()
                return jsonify({
                    "success": False,
                    "message": "Robot name is too long."
                }), 400

            cursor.execute(
                "UPDATE orders SET robot=%s WHERE order_id=%s",
                (robot_value or None, cleaned_order_id)
            )

        mysql.connection.commit()

        return jsonify({

            "success": True,

            "message":
            "Order status updated successfully.",

            "order_id":
            cleaned_order_id,

            "status":
            status

        }), 200

    except MySQLdb.Error as error:

        safe_rollback()

        return jsonify({

            "success": False,

            "message":
            f"Unable to update the order: {str(error)}"

        }), 500

    finally:

        if cursor is not None:
            cursor.close()


# -----------------------------------------------------
# Delete Order
# -----------------------------------------------------

@app.route("/api/orders/<order_id>", methods=["DELETE"])
def delete_order(order_id):
    """
    Permanently delete an order from MySQL.
    """

    cursor = None

    try:
        cleaned_order_id = order_id.strip().upper()

        cursor = mysql.connection.cursor()

        cursor.execute(
            """
            DELETE FROM orders
            WHERE order_id = %s
            """,
            (cleaned_order_id,)
        )

        if cursor.rowcount == 0:
            safe_rollback()

            return jsonify({
                "success": False,
                "message": "Order not found."
            }), 404

        mysql.connection.commit()

        return jsonify({
            "success": True,
            "message": "Order deleted successfully.",
            "order_id": cleaned_order_id
        }), 200

    except MySQLdb.Error as error:
        safe_rollback()

        return jsonify({
            "success": False,
            "message": f"Unable to delete the order: {str(error)}"
        }), 500

    finally:
        if cursor is not None:
            cursor.close()


# =====================================================
# Future Application Pages
# =====================================================

# =====================================================
# Robot Control Dashboard
# =====================================================

@app.route("/robot-control")
def robot_control():
    return render_template("robot_control.html")


# =====================================================
# Warehouse Map, Analytics, Reports and Settings Pages
# =====================================================

@app.route("/warehouse-map")
def warehouse_map():
    return render_template("warehouse_map.html")


@app.route("/analytics")
def analytics():
    return render_template("analytics.html")


@app.route("/reports")
def reports():
    return render_template("reports.html")


@app.route("/settings")
def settings():
    return render_template("settings.html")


# -----------------------------------------------------
# Route Optimization (live data from the dashboard tab
# that drives the robots)
# -----------------------------------------------------

@app.route("/route-optimization")
def route_optimization():
    return render_template("route_optimization.html")


# =====================================================
# Settings API
# =====================================================

VALID_PRIORITIES = ["Low", "Medium", "High", "Urgent"]

VALID_STATUSES = [
    "Pending",
    "In Progress",
    "Packing",
    "Completed",
    "Cancelled"
]

DEFAULT_SETTINGS = {
    "low_stock_threshold": "10",
    "completed_retention_days": "7",
    "default_priority": "Medium",
    "robots": "AMR-01,AMR-02,AMR-03,AMR-04,AMR-05,AMR-06,AMR-07,AMR-08",
    "refresh_seconds": "30",
    "trip_capacity": "8",
}


def _int_in_range(value, low, high, label):
    try:
        number = int(str(value).strip())
    except (TypeError, ValueError):
        raise ValueError(f"{label} must be a whole number.")
    if number < low or number > high:
        raise ValueError(f"{label} must be between {low} and {high}.")
    return str(number)


def _clean_robots(value):
    names = []
    for name in str(value).split(","):
        name = name.strip().upper()
        if not name:
            continue
        if len(name) > 50:
            raise ValueError("Robot names must be 50 characters or fewer.")
        if name not in names:
            names.append(name)
    if not names:
        raise ValueError("Add at least one robot.")
    return ",".join(names)


def _clean_priority(value):
    priority = str(value).strip().title()
    if priority not in VALID_PRIORITIES:
        raise ValueError("Default priority must be Low, Medium, High or Urgent.")
    return priority


SETTING_VALIDATORS = {
    "low_stock_threshold":
        lambda v: _int_in_range(v, 0, 1000, "Low stock threshold"),
    "completed_retention_days":
        lambda v: _int_in_range(v, 0, 365, "Keep completed orders"),
    "default_priority": _clean_priority,
    "robots": _clean_robots,
    "refresh_seconds":
        lambda v: _int_in_range(v, 5, 3600, "Refresh interval"),
    "trip_capacity":
        lambda v: _int_in_range(v, 1, 10, "Orders per robot trip"),
}


def load_settings(cursor):
    """
    Return every setting, falling back to the defaults for any
    setting that has not been saved yet.
    """
    settings_values = dict(DEFAULT_SETTINGS)
    cursor.execute("SELECT setting_key, setting_value FROM settings")
    for row in cursor.fetchall():
        if row["setting_key"] in settings_values:
            settings_values[row["setting_key"]] = row["setting_value"]
    return settings_values


def settings_for_client(settings_values):
    return {
        "low_stock_threshold": int(settings_values["low_stock_threshold"]),
        "completed_retention_days":
            int(settings_values["completed_retention_days"]),
        "default_priority": settings_values["default_priority"],
        "robots": settings_values["robots"].split(","),
        "refresh_seconds": int(settings_values["refresh_seconds"]),
        "trip_capacity": int(settings_values["trip_capacity"]),
    }


def cleanup_completed_orders(cursor):
    """
    Delete completed orders older than the retention period
    from Settings. 0 days means keep them forever.
    """
    days = int(load_settings(cursor)["completed_retention_days"])
    if days <= 0:
        return
    cursor.execute(
        """
        DELETE FROM orders
        WHERE status = 'Completed'
          AND completed_at IS NOT NULL
          AND completed_at <= NOW() - INTERVAL %s DAY
        """,
        (days,)
    )
    mysql.connection.commit()


@app.route("/api/settings", methods=["GET"])
def get_settings():
    cursor = None
    try:
        cursor = mysql.connection.cursor()
        return jsonify({
            "success": True,
            "settings": settings_for_client(load_settings(cursor)),
            "defaults": settings_for_client(DEFAULT_SETTINGS),
        }), 200
    except MySQLdb.Error as error:
        return jsonify({
            "success": False,
            "message": f"Unable to load settings: {error}"
        }), 500
    finally:
        if cursor is not None:
            cursor.close()


@app.route("/api/settings", methods=["PUT"])
def update_settings():
    cursor = None
    data = request.get_json(silent=True)

    if not isinstance(data, dict) or not data:
        return jsonify({
            "success": False,
            "message": "No settings were received."
        }), 400

    cleaned = {}
    try:
        for key, value in data.items():
            if key not in SETTING_VALIDATORS:
                continue
            if isinstance(value, list):
                value = ",".join(str(v) for v in value)
            cleaned[key] = SETTING_VALIDATORS[key](value)
    except ValueError as error:
        return jsonify({"success": False, "message": str(error)}), 400

    if not cleaned:
        return jsonify({
            "success": False,
            "message": "No known settings were received."
        }), 400

    try:
        cursor = mysql.connection.cursor()
        for key, value in cleaned.items():
            cursor.execute(
                """
                INSERT INTO settings (setting_key, setting_value)
                VALUES (%s, %s)
                ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)
                """,
                (key, value)
            )
        mysql.connection.commit()
        return jsonify({
            "success": True,
            "message": "Settings saved.",
            "settings": settings_for_client(load_settings(cursor)),
        }), 200
    except MySQLdb.Error as error:
        safe_rollback()
        return jsonify({
            "success": False,
            "message": f"Unable to save settings: {error}"
        }), 500
    finally:
        if cursor is not None:
            cursor.close()


# =====================================================
# Analytics API
# =====================================================

@app.route("/api/analytics", methods=["GET"])
def get_analytics():
    """
    Order statistics for the Analytics dashboard.
    Inventory statistics are calculated in the browser from
    the inventory data the other pages already use.
    """
    cursor = None
    try:
        days = int(request.args.get("days", 14))
    except ValueError:
        days = 14
    days = max(1, min(days, 90))

    try:
        cursor = mysql.connection.cursor()
        cleanup_completed_orders(cursor)

        cursor.execute(
            """
            SELECT
                COUNT(*) AS total,
                SUM(status = 'Completed') AS completed,
                SUM(status = 'Cancelled') AS cancelled,
                SUM(status IN ('Pending', 'In Progress', 'Packing')) AS active,
                AVG(
                    CASE WHEN status = 'Completed' AND completed_at IS NOT NULL
                    THEN TIMESTAMPDIFF(MINUTE, created_at, completed_at)
                    END
                ) AS avg_completion_minutes,
                COALESCE(SUM(quantity), 0) AS units
            FROM orders
            """
        )
        totals = cursor.fetchone()

        def grouped(sql):
            cursor.execute(sql)
            return [
                {"label": row["label"], "value": int(row["value"])}
                for row in cursor.fetchall()
            ]

        by_status = grouped(
            "SELECT status AS label, COUNT(*) AS value "
            "FROM orders GROUP BY status"
        )
        by_priority = grouped(
            "SELECT priority AS label, COUNT(*) AS value "
            "FROM orders GROUP BY priority"
        )
        by_robot = grouped(
            "SELECT COALESCE(NULLIF(robot, ''), 'Unassigned') AS label, "
            "COUNT(*) AS value FROM orders GROUP BY label ORDER BY value DESC"
        )
        top_items = grouped(
            "SELECT item AS label, SUM(quantity) AS value FROM orders "
            "GROUP BY item ORDER BY value DESC, item LIMIT 8"
        )

        # Keep a fixed order for status and priority bars
        def ordered(rows, order):
            lookup = {row["label"]: row["value"] for row in rows}
            result = [{"label": name, "value": lookup.pop(name, 0)}
                      for name in order]
            result += [{"label": k, "value": v} for k, v in lookup.items()]
            return result

        cursor.execute(
            """
            SELECT DATE(created_at) AS day, COUNT(*) AS value
            FROM orders
            WHERE created_at >= CURDATE() - INTERVAL %s DAY
            GROUP BY DATE(created_at)
            """,
            (days - 1,)
        )
        counts_by_day = {row["day"]: int(row["value"])
                         for row in cursor.fetchall()}

        cursor.execute("SELECT CURDATE() AS today")
        today = cursor.fetchone()["today"]

        from datetime import timedelta
        per_day = []
        for offset in range(days - 1, -1, -1):
            day = today - timedelta(days=offset)
            per_day.append({
                "label": day.strftime("%Y-%m-%d"),
                "value": counts_by_day.get(day, 0)
            })

        total = int(totals["total"] or 0)
        completed = int(totals["completed"] or 0)
        avg_minutes = totals["avg_completion_minutes"]

        return jsonify({
            "success": True,
            "totals": {
                "total": total,
                "completed": completed,
                "cancelled": int(totals["cancelled"] or 0),
                "active": int(totals["active"] or 0),
                "units": int(totals["units"] or 0),
                "completion_rate":
                    round(completed * 100 / total, 1) if total else 0,
                "avg_completion_minutes":
                    round(float(avg_minutes), 1)
                    if avg_minutes is not None else None,
            },
            "by_status": ordered(by_status, VALID_STATUSES),
            "by_priority": ordered(by_priority, VALID_PRIORITIES),
            "by_robot": by_robot,
            "top_items": top_items,
            "per_day": per_day,
        }), 200

    except MySQLdb.Error as error:
        return jsonify({
            "success": False,
            "message": f"Unable to load analytics: {error}"
        }), 500
    finally:
        if cursor is not None:
            cursor.close()


# =====================================================
# Reports API
# =====================================================

@app.route("/api/reports/orders", methods=["GET"])
def orders_report():
    """
    Filtered order report.
    Query parameters: start, end (YYYY-MM-DD), status, priority,
    format=csv for a download.
    """
    from datetime import datetime
    import csv
    import io

    cursor = None
    conditions = []
    params = []

    try:
        start = request.args.get("start", "").strip()
        end = request.args.get("end", "").strip()
        if start:
            datetime.strptime(start, "%Y-%m-%d")
            conditions.append("created_at >= %s")
            params.append(start + " 00:00:00")
        if end:
            datetime.strptime(end, "%Y-%m-%d")
            conditions.append("created_at <= %s")
            params.append(end + " 23:59:59")
    except ValueError:
        return jsonify({
            "success": False,
            "message": "Dates must look like YYYY-MM-DD."
        }), 400

    status = request.args.get("status", "").strip().title()
    if status:
        if status not in VALID_STATUSES:
            return jsonify({"success": False,
                            "message": "Unknown status."}), 400
        conditions.append("status = %s")
        params.append(status)

    priority = request.args.get("priority", "").strip().title()
    if priority:
        if priority not in VALID_PRIORITIES:
            return jsonify({"success": False,
                            "message": "Unknown priority."}), 400
        conditions.append("priority = %s")
        params.append(priority)

    where = ("WHERE " + " AND ".join(conditions)) if conditions else ""

    try:
        cursor = mysql.connection.cursor()
        cursor.execute(
            f"""
            SELECT order_id, item, shelf_id, quantity, robot,
                   priority, status, created_at, completed_at
            FROM orders
            {where}
            ORDER BY created_at DESC, id DESC
            """,
            tuple(params)
        )
        rows = cursor.fetchall()

        for row in rows:
            for field in ("created_at", "completed_at"):
                if row[field]:
                    row[field] = row[field].strftime("%Y-%m-%d %H:%M:%S")

        if request.args.get("format") == "csv":
            buffer = io.StringIO()
            columns = ["order_id", "item", "shelf_id", "quantity", "robot",
                       "priority", "status", "created_at", "completed_at"]
            writer = csv.DictWriter(buffer, fieldnames=columns)
            writer.writeheader()
            for row in rows:
                writer.writerow({k: ("" if row[k] is None else row[k])
                                 for k in columns})
            filename = "warehousex_orders_{}.csv".format(
                datetime.now().strftime("%Y%m%d_%H%M")
            )
            return app.response_class(
                buffer.getvalue(),
                mimetype="text/csv",
                headers={"Content-Disposition":
                         f"attachment; filename={filename}"}
            )

        return jsonify({"success": True, "orders": rows}), 200

    except MySQLdb.Error as error:
        return jsonify({
            "success": False,
            "message": f"Unable to build the report: {error}"
        }), 500
    finally:
        if cursor is not None:
            cursor.close()


# =====================================================
# Future Robot API Routes
# =====================================================

# -----------------------------------------------------
# Start Robot
# -----------------------------------------------------

# @app.route("/api/robot/start", methods=["POST"])
# def start_robot():
#     pass


# -----------------------------------------------------
# Pause Robot
# -----------------------------------------------------

# @app.route("/api/robot/pause", methods=["POST"])
# def pause_robot():
#     pass


# -----------------------------------------------------
# Reset Robot
# -----------------------------------------------------

# @app.route("/api/robot/reset", methods=["POST"])
# def reset_robot():
#     pass


# -----------------------------------------------------
# Robot Status
# -----------------------------------------------------

# @app.route("/api/robot/status")
# def robot_status():
#     pass


# -----------------------------------------------------
# Inventory Data
# -----------------------------------------------------

# @app.route("/api/inventory")
# def inventory_data():
#     pass


# =====================================================
# Run Flask Server
# =====================================================

if __name__ == "__main__":

    # Local development server.
    # In production the app is served by gunicorn (see Dockerfile).
    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", 5000)),
        debug=app.config["DEBUG"]
    )