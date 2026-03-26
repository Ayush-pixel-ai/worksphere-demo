// src/routes/admin.js
const express = require("express");
const pool    = require("../db/pool");
const { authenticate, authorize } = require("../middleware/auth");
 
const router = express.Router();
 
// All routes require admin role
router.use(authenticate, authorize("admin"));
 
// ── GET /api/admin/users — all users ─────────────────────────────────────────
router.get("/users", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.created_at,
              cp.company, fp.skills
       FROM users u
       LEFT JOIN client_profiles cp ON cp.user_id = u.id
       LEFT JOIN freelancer_profiles fp ON fp.user_id = u.id
       ORDER BY u.created_at DESC`
    );
    res.json({ users: rows });
  } catch (err) {
    res.status(500).json({ error: "Server error." });
  }
});
 
// ── GET /api/admin/stats — platform stats ────────────────────────────────────
router.get("/stats", async (req, res) => {
  try {
    const [jobs, users, apps] = await Promise.all([
      pool.query("SELECT COUNT(*) FROM jobs"),
      pool.query("SELECT role, COUNT(*) FROM users GROUP BY role"),
      pool.query("SELECT COUNT(*) FROM applications"),
    ]);
 
    const roleMap = {};
    users.rows.forEach((r) => { roleMap[r.role] = parseInt(r.count); });
 
    res.json({
      total_jobs:         parseInt(jobs.rows[0].count),
      total_applications: parseInt(apps.rows[0].count),
      total_clients:      roleMap.client     || 0,
      total_freelancers:  roleMap.freelancer || 0,
      total_admins:       roleMap.admin      || 0,
    });
  } catch (err) {
    res.status(500).json({ error: "Server error." });
  }
});
 
// ── DELETE /api/admin/users/:id — remove a user ──────────────────────────────
router.delete("/users/:id", async (req, res) => {
  try {
    // Can't delete yourself
    if (req.params.id === req.user.id)
      return res.status(400).json({ error: "Cannot delete your own account." });
    const { rows } = await pool.query(
      "DELETE FROM users WHERE id = $1 RETURNING name, email", [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "User not found." });
    res.json({ message: `User ${rows[0].name} deleted.` });
  } catch (err) {
    res.status(500).json({ error: "Server error." });
  }
});
 
module.exports = router;