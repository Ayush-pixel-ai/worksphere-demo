// src/db/pool.js
// PostgreSQL connection pool (AWS RDS)

const { Pool } = require("pg");
require("dotenv").config({ path: require("path").resolve(__dirname, "../../.env") });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // AWS RDS often requires SSL connections
  ssl: { rejectUnauthorized: false },
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

// Log connection errors but don't crash
pool.on("error", (err) => {
  console.error("❌ Unexpected Database pool error:", err.message);
});

// Test the connection on startup
pool.connect((err, client, release) => {
  if (err) {
    console.error("❌ Failed to connect to Database:", err.message);
    console.error("   Check your DATABASE_URL in .env");
  } else {
    console.log("✅ Database (PostgreSQL) connected successfully.");
    release();
  }
});

module.exports = pool;