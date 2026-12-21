USE warehousex;

ALTER TABLE orders
ADD COLUMN completed_at DATETIME NULL;

DESCRIBE orders;

USE warehousex;

SET GLOBAL event_scheduler = ON;

SHOW VARIABLES LIKE 'event_scheduler';

CREATE EVENT IF NOT EXISTS delete_completed_orders_after_7_days
ON SCHEDULE EVERY 1 DAY
STARTS CURRENT_TIMESTAMP
DO
    DELETE FROM orders
    WHERE status = 'Completed'
      AND completed_at IS NOT NULL
      AND completed_at <= NOW() - INTERVAL 7 DAY;
      
SHOW EVENTS FROM warehousex;

SELECT order_id, status, completed_at
FROM orders;