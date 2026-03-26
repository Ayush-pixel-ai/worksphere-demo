// src/routes/profile.js
const express = require("express");
const pool    = require("../db/pool");
const { authenticate } = require("../middleware/auth");
 
const router = express.Router();
 
// ── GET /api/profile — get my profile ───────────────────────────────────────
router.get("/", authenticate, async (req, res) => {
  try {
    const { id, role } = req.user;
    let profile = {};
    if (role === "freelancer") {
      const { rows } = await pool.query(
        "SELECT * FROM freelancer_profiles WHERE user_id = $1", [id]
      );
      profile = rows[0] || {};
    } else if (role === "client") {
      const { rows } = await pool.query(
        "SELECT * FROM client_profiles WHERE user_id = $1", [id]
      );
      profile = rows[0] || {};
    }
    res.json({ user: { ...req.user, profile } });
  } catch (err) {
    console.error("Get profile error:", err);
    res.status(500).json({ error: "Server error." });
  }
});
 
// ── PUT /api/profile — update my profile ────────────────────────────────────
router.put("/", authenticate, async (req, res) => {
  const { role, id } = req.user;
  try {
    if (role === "freelancer") {
      const { bio, skills, experience, rate, portfolio, location } = req.body;
      await pool.query(
        `INSERT INTO freelancer_profiles (user_id, bio, skills, experience, rate, portfolio, location, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           bio=$2, skills=$3, experience=$4, rate=$5, portfolio=$6, location=$7, updated_at=NOW()`,
        [id, bio, skills, experience, rate, portfolio, location]
      );
      const { rows } = await pool.query(
        "SELECT * FROM freelancer_profiles WHERE user_id = $1", [id]
      );
      return res.json({ profile: rows[0] });
    }
 
    if (role === "client") {
      const { company, industry, company_size, location, website, about, hiring_for } = req.body;
      await pool.query(
        `INSERT INTO client_profiles (user_id, company, industry, company_size, location, website, about, hiring_for, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           company=$2, industry=$3, company_size=$4, location=$5, website=$6, about=$7, hiring_for=$8, updated_at=NOW()`,
        [id, company, industry, company_size, location, website, about, hiring_for]
      );
      const { rows } = await pool.query(
        "SELECT * FROM client_profiles WHERE user_id = $1", [id]
      );
      return res.json({ profile: rows[0] });
    }
 
    // Admin has no editable profile
    res.json({ profile: {} });
  } catch (err) {
    console.error("Update profile error:", err);
    res.status(500).json({ error: "Server error." });
  }
});
 
// ── GET /api/profile/:userId — view any user's public profile ────────────────
router.get("/:userId", authenticate, async (req, res) => {
  try {
    const { rows: userRows } = await pool.query(
      "SELECT id, name, email, role, avatar_url FROM users WHERE id = $1",
      [req.params.userId]
    );
    if (!userRows.length) return res.status(404).json({ error: "User not found." });
    const user = userRows[0];
 
    let profile = {};
    if (user.role === "freelancer") {
      const { rows } = await pool.query(
        "SELECT * FROM freelancer_profiles WHERE user_id = $1", [user.id]
      );
      profile = rows[0] || {};
    } else if (user.role === "client") {
      const { rows } = await pool.query(
        "SELECT * FROM client_profiles WHERE user_id = $1", [user.id]
      );
      profile = rows[0] || {};
    }
    res.json({ user: { ...user, profile } });
  } catch (err) {
    res.status(500).json({ error: "Server error." });
  }
});
 
module.exports = router;