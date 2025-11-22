const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const csv = require("csv-parser");
const router = express.Router();
const db = require("../db");

// Configure multer for file uploads
const upload = multer({ dest: "uploads/" });

// Import products from CSV
router.post("/import", upload.single("csvFile"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded" });
  }

  const filePath = req.file.path;
  const results = [];
  let addedCount = 0;
  let skippedCount = 0;
  const duplicates = [];

  fs.createReadStream(filePath)
    .pipe(csv())
    .on("data", (data) => {
      results.push(data);
    })
    .on("end", () => {
      // Process each product from CSV
      const processNextProduct = (index) => {
        if (index >= results.length) {
          // Clean up the uploaded file
          fs.unlink(filePath, (err) => {
            if (err) console.error("Error deleting file:", err);
          });

          return res.json({
            message: "Import completed",
            added: addedCount,
            skipped: skippedCount,
            duplicates: duplicates,
          });
        }

        const product = results[index];
        const { name, unit, category, brand, stock = 0, image } = product;

        // Validate required fields
        if (!name) {
          skippedCount++;
          return processNextProduct(index + 1);
        }

        // Check for duplicate name
        db.get(
          "SELECT id FROM products WHERE name = ?",
          [name],
          (err, existingProduct) => {
            if (err) {
              skippedCount++;
              return processNextProduct(index + 1);
            }

            if (existingProduct) {
              skippedCount++;
              duplicates.push({
                name: name,
                reason: "Product with this name already exists",
              });
              return processNextProduct(index + 1);
            }

            // Insert new product
            const status = parseInt(stock) === 0 ? "Out of Stock" : "In Stock";
            const insertQuery = `INSERT INTO products (name, unit, category, brand, stock, image, status)
                               VALUES (?, ?, ?, ?, ?, ?, ?)`;

            db.run(
              insertQuery,
              [name, unit, category, brand, parseInt(stock), image, status],
              function (err) {
                if (err) {
                  skippedCount++;
                  return processNextProduct(index + 1);
                }
                addedCount++;
                processNextProduct(index + 1);
              }
            );
          }
        );
      };

      processNextProduct(0);
    })
    .on("error", (err) => {
      // Clean up the uploaded file
      fs.unlink(filePath, (err) => {
        if (err) console.error("Error deleting file:", err);
      });
      res
        .status(500)
        .json({ error: "Error processing CSV file", details: err.message });
    });
});

// Export products to CSV
router.get("/export", (req, res) => {
  const query = "SELECT * FROM products";

  db.all(query, (err, products) => {
    if (err) {
      return res
        .status(500)
        .json({ error: "Database error", details: err.message });
    }

    // Convert products to CSV format
    let csv =
      "id,name,unit,category,brand,stock,status,image,created_at,updated_at\n";

    products.forEach((product) => {
      const row = [
        product.id,
        `"${(product.name || "").replace(/"/g, '""')}"`,
        `"${(product.unit || "").replace(/"/g, '""')}"`,
        `"${(product.category || "").replace(/"/g, '""')}"`,
        `"${(product.brand || "").replace(/"/g, '""')}"`,
        product.stock,
        `"${(product.status || "").replace(/"/g, '""')}"`,
        `"${(product.image || "").replace(/"/g, '""')}"`,
        product.created_at,
        product.updated_at,
      ].join(",");
      csv += row + "\n";
    });

    // Set response headers
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", 'attachment; filename="products.csv"');
    res.status(200).send(csv);
  });
});

module.exports = router;
