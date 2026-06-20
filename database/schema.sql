IF DB_ID('AutoFitDB') IS NULL
BEGIN
    CREATE DATABASE AutoFitDB;
END
GO

USE AutoFitDB;
GO

IF OBJECT_ID('order_items', 'U') IS NOT NULL DROP TABLE order_items;
IF OBJECT_ID('orders', 'U') IS NOT NULL DROP TABLE orders;
IF OBJECT_ID('customers', 'U') IS NOT NULL DROP TABLE customers;
IF OBJECT_ID('part_brands', 'U') IS NOT NULL DROP TABLE part_brands;
IF OBJECT_ID('parts', 'U') IS NOT NULL DROP TABLE parts;
IF OBJECT_ID('categories', 'U') IS NOT NULL DROP TABLE categories;
IF OBJECT_ID('brands', 'U') IS NOT NULL DROP TABLE brands;
GO

CREATE TABLE brands (
    id INT PRIMARY KEY,
    name NVARCHAR(100) NOT NULL,
    country NVARCHAR(100) NOT NULL
);

CREATE TABLE categories (
    id INT PRIMARY KEY,
    name NVARCHAR(100) NOT NULL,
    icon NVARCHAR(20) NOT NULL
);

CREATE TABLE parts (
    id INT PRIMARY KEY,
    name NVARCHAR(150) NOT NULL,
    part_no NVARCHAR(80) NOT NULL UNIQUE,
    category_id INT NOT NULL,
    price INT NOT NULL,
    stock INT NOT NULL,
    fit_type NVARCHAR(80),
    description NVARCHAR(MAX),
    image_url NVARCHAR(500),
    CONSTRAINT FK_parts_categories FOREIGN KEY (category_id) REFERENCES categories(id)
);

CREATE TABLE part_brands (
    part_id INT NOT NULL,
    brand_id INT NOT NULL,
    PRIMARY KEY(part_id, brand_id),
    CONSTRAINT FK_part_brands_parts FOREIGN KEY (part_id) REFERENCES parts(id),
    CONSTRAINT FK_part_brands_brands FOREIGN KEY (brand_id) REFERENCES brands(id)
);

CREATE TABLE customers (
    id INT PRIMARY KEY IDENTITY(1,1),
    name NVARCHAR(150) NOT NULL,
    phone NVARCHAR(30) NOT NULL,
    email NVARCHAR(150),
    address NVARCHAR(255),
    created_at DATETIME2 DEFAULT SYSDATETIME()
);

CREATE TABLE orders (
    id INT PRIMARY KEY IDENTITY(1,1),
    receipt_no NVARCHAR(80) UNIQUE,
    customer_id INT NOT NULL,
    subtotal INT NOT NULL,
    tax INT NOT NULL,
    total INT NOT NULL,
    payment_method NVARCHAR(50) NOT NULL,
    created_at DATETIME2 DEFAULT SYSDATETIME(),
    CONSTRAINT FK_orders_customers FOREIGN KEY (customer_id) REFERENCES customers(id)
);

CREATE TABLE order_items (
    id INT PRIMARY KEY IDENTITY(1,1),
    order_id INT NOT NULL,
    part_id INT NOT NULL,
    quantity INT NOT NULL,
    unit_price INT NOT NULL,
    line_total INT NOT NULL,
    CONSTRAINT FK_order_items_orders FOREIGN KEY (order_id) REFERENCES orders(id),
    CONSTRAINT FK_order_items_parts FOREIGN KEY (part_id) REFERENCES parts(id)
);
GO


INSERT INTO brands(id, name, country) VALUES
(1, 'Toyota', 'Japan'),
(2, 'Honda', 'Japan'),
(3, 'Suzuki', 'Japan');

INSERT INTO categories(id, name, icon) VALUES
(1, 'Engine Parts', '⚙️'),
(2, 'Brake System', '🛑'),
(3, 'Suspension', '🛞'),
(4, 'Electrical', '🔌'),
(5, 'Body Parts', '🚗');
GO
