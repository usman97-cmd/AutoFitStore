require("dotenv").config();

const express = require("express");
const cors = require("cors");
const path = require("path");
const sql = require("mssql/msnodesqlv8");

const app = express();
const PORT = process.env.PORT || 5000;

const dbServer = process.env.DB_SERVER || "WIN-6TGMQB1FPAQ";
const dbName = process.env.DB_NAME || "AutoFitDB";
const dbDriver = process.env.DB_DRIVER || "ODBC Driver 17 for SQL Server";
const trusted = String(process.env.DB_TRUSTED || "true").toLowerCase() === "true";

const config = {
  connectionString: trusted
    ? `Driver={${dbDriver}};Server=${dbServer};Database=${dbName};Trusted_Connection=yes;TrustServerCertificate=yes;`
    : `Driver={${dbDriver}};Server=${dbServer};Database=${dbName};UID=${process.env.DB_USER};PWD=${process.env.DB_PASSWORD};TrustServerCertificate=yes;`
};

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

let pool;

async function connectDB() {
  try {
    pool = await sql.connect(config);
    console.log("✅ SQL Server Connected Successfully");
    await ensureDefaultMeta();
  } catch (err) {
    console.log("❌ Database Connection Error");
    console.dir(err, { depth: null });
    process.exit(1);
  }
}

async function ensureDefaultMeta() {
  // Add image_url automatically for old databases that were created before picture support.
  await pool.request().query(`
    IF COL_LENGTH('parts', 'image_url') IS NULL
      ALTER TABLE parts ADD image_url NVARCHAR(500) NULL;
  `);

  // The admin form depends on categories and brands.
  // These inserts are safe to run every time because they only add missing rows.
  await pool.request().query(`
    IF NOT EXISTS (SELECT 1 FROM categories WHERE id = 1)
      INSERT INTO categories(id, name, icon) VALUES (1, 'Engine Parts', '⚙️');
    IF NOT EXISTS (SELECT 1 FROM categories WHERE id = 2)
      INSERT INTO categories(id, name, icon) VALUES (2, 'Brake System', '🛑');
    IF NOT EXISTS (SELECT 1 FROM categories WHERE id = 3)
      INSERT INTO categories(id, name, icon) VALUES (3, 'Suspension', '🛞');
    IF NOT EXISTS (SELECT 1 FROM categories WHERE id = 4)
      INSERT INTO categories(id, name, icon) VALUES (4, 'Electrical', '🔌');
    IF NOT EXISTS (SELECT 1 FROM categories WHERE id = 5)
      INSERT INTO categories(id, name, icon) VALUES (5, 'Body Parts', '🚗');

    IF NOT EXISTS (SELECT 1 FROM brands WHERE id = 1)
      INSERT INTO brands(id, name, country) VALUES (1, 'Toyota', 'Japan');
    IF NOT EXISTS (SELECT 1 FROM brands WHERE id = 2)
      INSERT INTO brands(id, name, country) VALUES (2, 'Honda', 'Japan');
    IF NOT EXISTS (SELECT 1 FROM brands WHERE id = 3)
      INSERT INTO brands(id, name, country) VALUES (3, 'Suzuki', 'Japan');
  `);
}

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    database: "SQL Server",
    message: "AutoFit backend is running"
  });
});

app.get("/api/customers", async (req, res) => {
  try {
    const result = await pool.request().query(`
      SELECT * FROM customers
      ORDER BY id DESC
    `);

    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/customers", async (req, res) => {
  try {
    const { name, phone, email, address } = req.body;

    if (!name || !phone) {
      return res.status(400).json({
        error: "Customer name and phone are required"
      });
    }

    const result = await pool
      .request()
      .input("name", sql.NVarChar(150), name)
      .input("phone", sql.NVarChar(30), phone)
      .input("email", sql.NVarChar(150), email || null)
      .input("address", sql.NVarChar(255), address || null)
      .query(`
        INSERT INTO customers(name, phone, email, address)
        OUTPUT INSERTED.*
        VALUES(@name, @phone, @email, @address)
      `);

    res.status(201).json({
      success: true,
      message: "Customer added successfully",
      customer: result.recordset[0]
    });
  } catch (err) {
    console.error("Insert Customer Error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/meta", async (req, res) => {
  try {
    const [categoriesResult, brandsResult] = await Promise.all([
      pool.request().query(`SELECT id, name, icon FROM categories ORDER BY name`),
      pool.request().query(`SELECT id, name, country FROM brands ORDER BY name`)
    ]);

    res.json({
      categories: categoriesResult.recordset,
      brands: brandsResult.recordset
    });
  } catch (err) {
    console.error("Meta Error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/parts", async (req, res) => {
  try {
    const result = await pool.request().query(`
      SELECT 
        p.id,
        p.name,
        p.part_no,
        p.category_id,
        p.price,
        p.stock,
        p.fit_type,
        p.description,
        p.image_url,
        c.name AS category,
        c.icon,
        ISNULL(brandList.brands, '') AS brands
      FROM parts p
      LEFT JOIN categories c ON p.category_id = c.id
      OUTER APPLY (
        SELECT STUFF((
          SELECT ', ' + b.name
          FROM part_brands pb
          JOIN brands b ON b.id = pb.brand_id
          WHERE pb.part_id = p.id
          ORDER BY b.name
          FOR XML PATH(''), TYPE
        ).value('.', 'NVARCHAR(MAX)'), 1, 2, '') AS brands
      ) brandList
      ORDER BY p.id DESC
    `);

    res.json(result.recordset);
  } catch (err) {
    console.error("Load Parts Error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/parts", async (req, res) => {
  const transaction = new sql.Transaction(pool);

  try {
    const { name, part_no, category_id, price, stock, fit_type, description, image_url, brand_ids } = req.body;

    if (!name || !part_no || !category_id) {
      return res.status(400).json({ error: "Part name, part number and category are required" });
    }

    await transaction.begin();

    let request = new sql.Request(transaction);
    const nextIdResult = await request.query(`SELECT ISNULL(MAX(id), 0) + 1 AS nextId FROM parts`);
    const nextId = nextIdResult.recordset[0].nextId;

    request = new sql.Request(transaction);
    request
      .input("id", sql.Int, nextId)
      .input("name", sql.NVarChar(150), name)
      .input("part_no", sql.NVarChar(80), part_no)
      .input("category_id", sql.Int, Number(category_id))
      .input("price", sql.Int, Number(price || 0))
      .input("stock", sql.Int, Number(stock || 0))
      .input("fit_type", sql.NVarChar(80), fit_type || "Direct Fit")
      .input("description", sql.NVarChar(sql.MAX), description || null)
      .input("image_url", sql.NVarChar(500), image_url || null);

    const result = await request.query(`
      INSERT INTO parts(id, name, part_no, category_id, price, stock, fit_type, description, image_url)
      OUTPUT INSERTED.*
      VALUES(@id, @name, @part_no, @category_id, @price, @stock, @fit_type, @description, @image_url)
    `);

    const cleanBrandIds = Array.isArray(brand_ids) ? brand_ids.map(Number).filter(Boolean) : [];
    for (const brandId of cleanBrandIds) {
      request = new sql.Request(transaction);
      await request
        .input("part_id", sql.Int, nextId)
        .input("brand_id", sql.Int, brandId)
        .query(`
          IF EXISTS (SELECT 1 FROM brands WHERE id=@brand_id)
            INSERT INTO part_brands(part_id, brand_id) VALUES(@part_id, @brand_id)
        `);
    }

    await transaction.commit();

    res.status(201).json({
      success: true,
      message: "Part added successfully",
      part: result.recordset[0]
    });
  } catch (err) {
    try { await transaction.rollback(); } catch (_) {}
    console.error("Insert Part Error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.put("/api/parts/:id", async (req, res) => {
  const transaction = new sql.Transaction(pool);

  try {
    const id = Number(req.params.id);
    const { name, part_no, category_id, price, stock, fit_type, description, image_url, brand_ids } = req.body;

    if (!name || !part_no || !category_id) {
      return res.status(400).json({ error: "Part name, part number and category are required" });
    }

    await transaction.begin();

    let request = new sql.Request(transaction);
    const result = await request
      .input("id", sql.Int, id)
      .input("name", sql.NVarChar(150), name)
      .input("part_no", sql.NVarChar(80), part_no)
      .input("category_id", sql.Int, Number(category_id))
      .input("price", sql.Int, Number(price || 0))
      .input("stock", sql.Int, Number(stock || 0))
      .input("fit_type", sql.NVarChar(80), fit_type || "Direct Fit")
      .input("description", sql.NVarChar(sql.MAX), description || null)
      .input("image_url", sql.NVarChar(500), image_url || null)
      .query(`
        UPDATE parts
        SET name=@name,
            part_no=@part_no,
            category_id=@category_id,
            price=@price,
            stock=@stock,
            fit_type=@fit_type,
            description=@description,
            image_url=@image_url
        OUTPUT INSERTED.*
        WHERE id=@id
      `);

    if (result.recordset.length === 0) {
      await transaction.rollback();
      return res.status(404).json({ error: "Part not found" });
    }

    request = new sql.Request(transaction);
    await request.input("part_id", sql.Int, id).query(`DELETE FROM part_brands WHERE part_id=@part_id`);

    const cleanBrandIds = Array.isArray(brand_ids) ? brand_ids.map(Number).filter(Boolean) : [];
    for (const brandId of cleanBrandIds) {
      request = new sql.Request(transaction);
      await request
        .input("part_id", sql.Int, id)
        .input("brand_id", sql.Int, brandId)
        .query(`
          IF EXISTS (SELECT 1 FROM brands WHERE id=@brand_id)
            INSERT INTO part_brands(part_id, brand_id) VALUES(@part_id, @brand_id)
        `);
    }

    await transaction.commit();

    res.json({ success: true, message: "Part updated successfully", part: result.recordset[0] });
  } catch (err) {
    try { await transaction.rollback(); } catch (_) {}
    console.error("Update Part Error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/parts/:id", async (req, res) => {
  const transaction = new sql.Transaction(pool);

  try {
    const id = Number(req.params.id);
    await transaction.begin();

    let request = new sql.Request(transaction);
    await request.input("part_id", sql.Int, id).query(`DELETE FROM part_brands WHERE part_id=@part_id`);

    request = new sql.Request(transaction);
    const result = await request.input("id", sql.Int, id).query(`DELETE FROM parts WHERE id=@id`);

    await transaction.commit();
    res.json({ success: true, message: "Part deleted successfully", rowsAffected: result.rowsAffected });
  } catch (err) {
    try { await transaction.rollback(); } catch (_) {}
    console.error("Delete Part Error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/checkout", async (req, res) => {
  const transaction = new sql.Transaction(pool);

  try {
    const { customer, items, paymentMethod } = req.body;

    if (!customer?.name || !customer?.phone) {
      return res.status(400).json({
        error: "Customer name and phone are required"
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        error: "Cart is empty"
      });
    }

    await transaction.begin();

    let subtotal = 0;
    const orderItems = [];

    for (const item of items) {
      const request = new sql.Request(transaction);
      request.input("id", sql.Int, Number(item.partId));

      const partResult = await request.query(`
        SELECT * FROM parts WHERE id=@id
      `);

      const part = partResult.recordset[0];

      if (!part) {
        throw new Error("Invalid part selected");
      }

      const qty = Number(item.quantity || 1);

      if (part.stock < qty) {
        throw new Error(`${part.name} stock is only ${part.stock}`);
      }

      const lineTotal = Number(part.price) * qty;
      subtotal += lineTotal;

      orderItems.push({
        part,
        qty,
        lineTotal
      });
    }

    const tax = Math.round(subtotal * 0.05);
    const total = subtotal + tax;
    const receiptNo = `AF-${Date.now()}`;

    let request = new sql.Request(transaction);

    request.input("name", sql.NVarChar(150), customer.name);
    request.input("phone", sql.NVarChar(30), customer.phone);
    request.input("email", sql.NVarChar(150), customer.email || null);
    request.input("address", sql.NVarChar(255), customer.address || null);

    const customerResult = await request.query(`
      INSERT INTO customers(name, phone, email, address)
      OUTPUT INSERTED.id
      VALUES(@name, @phone, @email, @address)
    `);

    const customerId = customerResult.recordset[0].id;

    request = new sql.Request(transaction);

    request.input("receipt_no", sql.NVarChar(80), receiptNo);
    request.input("customer_id", sql.Int, customerId);
    request.input("subtotal", sql.Int, subtotal);
    request.input("tax", sql.Int, tax);
    request.input("total", sql.Int, total);
    request.input("payment_method", sql.NVarChar(50), paymentMethod || "Cash");

    const orderResult = await request.query(`
      INSERT INTO orders(receipt_no, customer_id, subtotal, tax, total, payment_method)
      OUTPUT INSERTED.id
      VALUES(@receipt_no, @customer_id, @subtotal, @tax, @total, @payment_method)
    `);

    const orderId = orderResult.recordset[0].id;

    for (const item of orderItems) {
      request = new sql.Request(transaction);

      request.input("order_id", sql.Int, orderId);
      request.input("part_id", sql.Int, item.part.id);
      request.input("quantity", sql.Int, item.qty);
      request.input("unit_price", sql.Int, item.part.price);
      request.input("line_total", sql.Int, item.lineTotal);

      await request.query(`
        INSERT INTO order_items(order_id, part_id, quantity, unit_price, line_total)
        VALUES(@order_id, @part_id, @quantity, @unit_price, @line_total)
      `);

      request = new sql.Request(transaction);

      request.input("quantity", sql.Int, item.qty);
      request.input("part_id", sql.Int, item.part.id);

      await request.query(`
        UPDATE parts
        SET stock = stock - @quantity
        WHERE id=@part_id
      `);
    }

    await transaction.commit();

    res.status(201).json({
      success: true,
      receipt_no: receiptNo,
      customer_name: customer.name,
      phone: customer.phone,
      payment_method: paymentMethod || "Cash",
      subtotal,
      tax,
      total,
      items: orderItems.map((item) => ({
        id: item.part.id,
        name: item.part.name,
        part_no: item.part.part_no,
        quantity: item.qty,
        unit_price: item.part.price,
        line_total: item.lineTotal
      }))
    });
  } catch (err) {
    try {
      await transaction.rollback();
    } catch (_) {}

    console.error("Checkout Error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/orders", async (req, res) => {
  try {
    const result = await pool.request().query(`
      SELECT 
        o.id,
        o.receipt_no,
        o.subtotal,
        o.tax,
        o.total,
        o.payment_method,
        o.created_at,
        c.name AS customer_name,
        c.phone AS customer_phone
      FROM orders o
      JOIN customers c ON c.id = o.customer_id
      ORDER BY o.id DESC
    `);

    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/orders/:id", async (req, res) => {
  try {
    const orderId = Number(req.params.id);

    const orderResult = await pool
      .request()
      .input("id", sql.Int, orderId)
      .query(`
        SELECT 
          o.*,
          c.name AS customer_name,
          c.phone,
          c.email,
          c.address
        FROM orders o
        JOIN customers c ON c.id = o.customer_id
        WHERE o.id=@id
      `);

    const order = orderResult.recordset[0];

    if (!order) {
      return res.status(404).json({ error: "Order not found" });
    }

    const itemsResult = await pool
      .request()
      .input("id", sql.Int, orderId)
      .query(`
        SELECT 
          oi.*,
          p.name,
          p.part_no
        FROM order_items oi
        JOIN parts p ON p.id = oi.part_id
        WHERE oi.order_id=@id
      `);

    res.json({
      ...order,
      items: itemsResult.recordset
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

connectDB().then(() => {
  app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
  });
});