-- WarehouseX database schema.
-- The app also creates this table automatically on startup,
-- so running this file by hand is optional.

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
);

CREATE TABLE IF NOT EXISTS settings (
    setting_key VARCHAR(50) PRIMARY KEY,
    setting_value VARCHAR(255) NOT NULL
);

-- Not needed any more: the app deletes old completed orders itself,
-- using "Keep completed orders for" on the Settings page.
-- If you keep this event, it still deletes after 7 days whatever
-- that setting says (remove it with:
--   DROP EVENT IF EXISTS delete_completed_orders_after_7_days;).
-- Optional: auto-delete completed orders after 7 days.
-- Needs the MySQL event scheduler to be ON (some hosted
-- databases do not allow changing it).
CREATE EVENT IF NOT EXISTS delete_completed_orders_after_7_days
ON SCHEDULE EVERY 1 DAY
STARTS CURRENT_TIMESTAMP
DO
    DELETE FROM orders
    WHERE status = 'Completed'
      AND completed_at IS NOT NULL
      AND completed_at <= NOW() - INTERVAL 7 DAY;
