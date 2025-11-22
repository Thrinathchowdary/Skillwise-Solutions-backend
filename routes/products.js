const express = require("express");
const { body, validationResult, param } = require("express-validator");
const router = express.Router();
const db = require("../db");

// Get all products with optional filtering and pagination
router.get("/", (req, res) => {
  const {
    category,
    page = 1,
    limit = 10,
    sort = "name",
    order = "asc",
  } = req.query;
  let query = "SELECT * FROM products";
  const params = [];

  if (category) {
    query += " WHERE category = ?";
    params.push(category);
  }

  // Add sorting
  const validSortFields = [
    "id",
    "name",
    "stock",
    "category",
    "brand",
    "created_at",
  ];
  const sortField = validSortFields.includes(sort) ? sort : "name";
  const sortOrder = order.toUpperCase() === "DESC" ? "DESC" : "ASC";
  query += ` ORDER BY ${sortField} ${sortOrder}`;

  // Add pagination
  const offset = (page - 1) * limit;
  query += ` LIMIT ? OFFSET ?`;
  params.push(limit, offset);

  db.all(query, params, (err, products) => {
    if (err) {
      return res
        .status(500)
        .json({ error: "Database error", details: err.message });
    }
    res.json(products);
  });
});

// Get unique categories
router.get("/categories", (req, res) => {
  const query =
    "SELECT DISTINCT category FROM products WHERE category IS NOT NULL ORDER BY category ASC";

  db.all(query, (err, rows) => {
    if (err) {
      return res
        .status(500)
        .json({ error: "Database error", details: err.message });
    }
    const categories = rows.map((row) => row.category);
    res.json(categories);
  });
});

// Search products by name
router.get("/search", (req, res) => {
  const { name = "" } = req.query;
  const query = "SELECT * FROM products WHERE name LIKE ? ORDER BY name ASC";
  const searchTerm = `%${name}%`;

  db.all(query, [searchTerm], (err, products) => {
    if (err) {
      return res
        .status(500)
        .json({ error: "Database error", details: err.message });
    }
    res.json(products);
  });
});

// Get single product
router.get("/:id", param("id").isInt(), (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { id } = req.params;
  const query = "SELECT * FROM products WHERE id = ?";

  db.get(query, [id], (err, product) => {
    if (err) {
      return res
        .status(500)
        .json({ error: "Database error", details: err.message });
    }
    if (!product) {
      return res.status(404).json({ error: "Product not found" });
    }
    res.json(product);
  });
});

// Create new product
router.post(
  "/",
  body("name")
    .trim()
    .notEmpty()
    .withMessage("Name is required")
    .isLength({ min: 1 }),
  body("stock")
    .isInt({ min: 0 })
    .withMessage("Stock must be a non-negative integer"),
  body("category").optional().trim(),
  body("brand").optional().trim(),
  body("unit").optional().trim(),
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { name, stock, category, brand, unit, image } = req.body;
    const query = `INSERT INTO products (name, stock, category, brand, unit, image, status)
                   VALUES (?, ?, ?, ?, ?, ?, ?)`;
    const status = stock === 0 ? "Out of Stock" : "In Stock";

    db.run(
      query,
      [name, stock, category, brand, unit, image, status],
      function (err) {
        if (err) {
          if (err.message.includes("UNIQUE constraint failed")) {
            return res
              .status(400)
              .json({ error: "Product name already exists" });
          }
          return res
            .status(500)
            .json({ error: "Database error", details: err.message });
        }
        res
          .status(201)
          .json({
            id: this.lastID,
            name,
            stock,
            category,
            brand,
            unit,
            image,
            status,
          });
      }
    );
  }
);

// Update product
router.put(
  "/:id",
  param("id").isInt(),
  body("name").optional().trim().isLength({ min: 1 }),
  body("stock").optional().isInt({ min: 0 }),
  body("category").optional().trim(),
  body("brand").optional().trim(),
  body("unit").optional().trim(),
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const { name, stock, category, brand, unit, image } = req.body;

    // First, get the current product data
    db.get("SELECT * FROM products WHERE id = ?", [id], (err, product) => {
      if (err) {
        return res
          .status(500)
          .json({ error: "Database error", details: err.message });
      }
      if (!product) {
        return res.status(404).json({ error: "Product not found" });
      }

      // Track history if stock changed
      if (stock !== undefined && product.stock !== stock) {
        const historyQuery = `INSERT INTO inventory_history 
                              (product_id, old_quantity, new_quantity, change_date)
                              VALUES (?, ?, ?, ?)`;
        db.run(historyQuery, [
          id,
          product.stock,
          stock,
          new Date().toISOString(),
        ]);
      }

      // Build dynamic update query
      const updates = [];
      const values = [];
      if (name !== undefined) {
        updates.push("name = ?");
        values.push(name);
      }
      if (stock !== undefined) {
        updates.push("stock = ?");
        values.push(stock);
        updates.push("status = ?");
        values.push(stock === 0 ? "Out of Stock" : "In Stock");
      }
      if (category !== undefined) {
        updates.push("category = ?");
        values.push(category);
      }
      if (brand !== undefined) {
        updates.push("brand = ?");
        values.push(brand);
      }
      if (unit !== undefined) {
        updates.push("unit = ?");
        values.push(unit);
      }
      if (image !== undefined) {
        updates.push("image = ?");
        values.push(image);
      }

      if (updates.length === 0) {
        return res.status(400).json({ error: "No fields to update" });
      }

      updates.push("updated_at = ?");
      values.push(new Date().toISOString());
      values.push(id);

      const updateQuery = `UPDATE products SET ${updates.join(
        ", "
      )} WHERE id = ?`;

      db.run(updateQuery, values, function (err) {
        if (err) {
          if (err.message.includes("UNIQUE constraint failed")) {
            return res
              .status(400)
              .json({ error: "Product name already exists" });
          }
          return res
            .status(500)
            .json({ error: "Database error", details: err.message });
        }
        res.json({ message: "Product updated successfully", id });
      });
    });
  }
);

// Delete product
router.delete("/:id", param("id").isInt(), (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { id } = req.params;
  const query = "DELETE FROM products WHERE id = ?";

  db.run(query, [id], function (err) {
    if (err) {
      return res
        .status(500)
        .json({ error: "Database error", details: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: "Product not found" });
    }
    res.json({ message: "Product deleted successfully" });
  });
});

module.exports = router;
