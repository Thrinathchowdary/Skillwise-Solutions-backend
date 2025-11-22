const express = require("express");
const { param, validationResult } = require("express-validator");
const router = express.Router();
const db = require("../db");

// Get inventory history for a product
router.get("/:productId/history", param("productId").isInt(), (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { productId } = req.params;
  const query = `SELECT * FROM inventory_history 
                   WHERE product_id = ? 
                   ORDER BY change_date DESC`;

  db.all(query, [productId], (err, history) => {
    if (err) {
      return res
        .status(500)
        .json({ error: "Database error", details: err.message });
    }
    res.json(history);
  });
});

module.exports = router;
