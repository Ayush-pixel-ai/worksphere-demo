// src/routes/auth.js
const express = require("express");
const pool    = require("../db/pool");
const { authenticate } = require("../middleware/auth");
const { CognitoJwtVerifier } = require("aws-jwt-verify");

const router = express.Router();

const verifier = CognitoJwtVerifier.create({
  userPoolId: process.env.COGNITO_USER_POOL_ID || "us-east-1_example",
  tokenUse: "id",
  clientId: process.env.COGNITO_CLIENT_ID || "exampleClientId",
});

// ── GET /api/auth/me — verify token and return fresh user ────────────────────
router.get("/me", authenticate, async (req, res) => {
  try {
    let profile = {};
    if (req.user.role === "freelancer") {
      const p = await pool.query("SELECT * FROM freelancer_profiles WHERE user_id = $1", [req.user.id]);
      profile = p.rows[0] || {};
    } else if (req.user.role === "client") {
      const p = await pool.query("SELECT * FROM client_profiles WHERE user_id = $1", [req.user.id]);
      profile = p.rows[0] || {};
    }
    res.json({ user: { ...req.user, profile } });
  } catch (err) {
    res.status(500).json({ error: "Server error." });
  }
});

// ── POST /api/auth/sync — called by frontend after Cognito signup ────────────
router.post("/sync", async (req, res) => {
  const { name, role } = req.body;
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "No token provided." });
  }
  const token = header.slice(7);
  
  try {
    const payload = await verifier.verify(token);
    const email = payload.email || payload.username;

    // Check if user already exists
    const exists = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
    if (exists.rows.length > 0) {
      return res.status(200).json({ message: "User already synced." });
    }

    const assignedRole = ["client", "freelancer"].includes(role) ? role : "client";

    // Insert user into DB since they're signed up in Cognito
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, role, created_at`,
      [name || email.split("@")[0], email, "managed-by-cognito", assignedRole]
    );
    const user = rows[0];

    // Create empty profile row
    if (assignedRole === "freelancer") {
      await pool.query("INSERT INTO freelancer_profiles (user_id) VALUES ($1) ON CONFLICT DO NOTHING", [user.id]);
    } else {
      await pool.query("INSERT INTO client_profiles (user_id) VALUES ($1) ON CONFLICT DO NOTHING", [user.id]);
    }

    res.status(201).json({ message: "User synced successfully", user });
  } catch (err) {
    console.error("Sync error:", err);
    res.status(500).json({ error: "Server error during sync." });
  }
});

module.exports = router;