CREATE DATABASE warehousex;

USE warehousex;

CREATE TABLE orders (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id VARCHAR(20) UNIQUE NOT NULL,
    item VARCHAR(100) NOT NULL,
    shelf_id VARCHAR(20) NOT NULL,
    quantity INT NOT NULL,
    robot VARCHAR(50),
    priority VARCHAR(20) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'Pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

USE warehousex;

ALTER TABLE orders
MODIFY order_id VARCHAR(20) UNIQUE NULL;

DESCRIBE orders;

SHOW CREATE TABLE orders;