// src/routes/notifications.js
const express = require("express");
const pool    = require("../db/pool");
const { authenticate } = require("../middleware/auth");
 
const router = express.Router();
 
// ── GET /api/notifications — my notifications ────────────────────────────────
router.get("/", authenticate, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, message, type, is_read, created_at
       FROM notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [req.user.id]
    );
    const unreadCount = rows.filter((n) => !n.is_read).length;
    res.json({ notifications: rows, unread_count: unreadCount });
  } catch (err) {
    res.status(500).json({ error: "Server error." });
  }
});
 
// ── PUT /api/notifications/read — mark all as read ───────────────────────────
router.put("/read", authenticate, async (req, res) => {
  try {
    await pool.query(
      "UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE",
      [req.user.id]
    );
    res.json({ message: "All notifications marked as read." });
  } catch (err) {
    res.status(500).json({ error: "Server error." });
  }
});
 
// ── PUT /api/notifications/:id/read — mark single as read ────────────────────
router.put("/:id/read", authenticate, async (req, res) => {
  try {
    await pool.query(
      "UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2",
      [req.params.id, req.user.id]
    );
    res.json({ message: "Marked as read." });
  } catch (err) {
    res.status(500).json({ error: "Server error." });
  }
});
 
module.exports = router;