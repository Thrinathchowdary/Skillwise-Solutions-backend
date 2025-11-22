require("dotenv").config();
const express = require("express");
const cors = require("cors");
const db = require("./db");

// Import routes
const productsRouter = require("./routes/products");
const importExportRouter = require("./routes/importExport");
const historyRouter = require("./routes/history");

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use("/api/products", productsRouter);
app.use("/api/import-export", importExportRouter);
app.use("/api/history", historyRouter);

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({ status: "OK", message: "Server is running" });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: "Endpoint not found" });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error("Error:", err);
  res
    .status(500)
    .json({ error: "Internal server error", details: err.message });
});

// Start server
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

// Graceful shutdown
process.on("SIGINT", () => {
  db.close((err) => {
    if (err) console.error("Error closing database:", err);
    console.log("Database closed");
    process.exit(0);
  });
});
