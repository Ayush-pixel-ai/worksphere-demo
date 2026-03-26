// src/server.js — WorkSphere API Entry Point
// AWS-ready: reads all config from .env
// To deploy on EC2: set env vars, run npm start

require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });
const express = require("express");
const cors = require("cors");
const path = require("path");

const authRoutes = require("./routes/auth");
const profileRoutes = require("./routes/profile");
const jobRoutes = require("./routes/jobs");
const applicationRoutes = require("./routes/applications");
const notificationRoutes = require("./routes/notifications");
const adminRoutes = require("./routes/admin");

const app = express();
const PORT = process.env.PORT || 4000;

// ── CORS ─────────────────────────────────────────────────────────────────────
app.use(cors({
  origin: [
    process.env.FRONTEND_URL || "http://localhost:5173",
    "http://localhost:3000",
    // Add your CloudFront domain here when deploying:
    // "https://dXXXXXXXXXX.cloudfront.net",
    // "https://yourdomain.com",
  ],
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));

// ── Body parsing ──────────────────────────────────────────────────────────────
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

// ── Health check (for AWS ALB / EC2 health checks) ───────────────────────────
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString(), env: process.env.NODE_ENV });
});

// ── API Routes ────────────────────────────────────────────────────────────────
app.use("/api/auth", authRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/jobs", jobRoutes);
app.use("/api/applications", applicationRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/admin", adminRoutes);

// ── 404 handler ───────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.path} not found.` });
});

// ── Global error handler ──────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ error: "Internal server error." });
});

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log("════════════════════════════════════════════════");
  console.log(`  WorkSphere API → http://localhost:${PORT}`);
  console.log(`  Environment    → ${process.env.NODE_ENV || "development"}`);
  console.log(`  DB Host        → ${process.env.DATABASE_URL}`);
  console.log("════════════════════════════════════════════════");
  console.log("  Endpoints:");
  console.log("  POST /api/auth/signup");
  console.log("  POST /api/auth/login");
  console.log("  GET  /api/jobs");
  console.log("  POST /api/jobs");
  console.log("  POST /api/applications");
  console.log("  GET  /api/notifications");
  console.log("════════════════════════════════════════════════");
});