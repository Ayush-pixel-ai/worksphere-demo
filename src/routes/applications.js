// src/routes/applications.js
const express = require("express");
const pool    = require("../db/pool");
const { authenticate, authorize } = require("../middleware/auth");
const { sendNotification } = require("../utils/notifications");
 
const router = express.Router();
 
// ── POST /api/applications — apply to a job (freelancer only) ────────────────
router.post("/", authenticate, authorize("freelancer"), async (req, res) => {
  const { job_id, cover_note } = req.body;
  if (!job_id) return res.status(400).json({ error: "job_id is required." });
 
  try {
    // Check job exists and is open
    const { rows: jobRows } = await pool.query(
      "SELECT * FROM jobs WHERE id = $1", [job_id]
    );
    if (!jobRows.length) return res.status(404).json({ error: "Job not found." });
    const job = jobRows[0];
    if (job.status !== "open") return res.status(400).json({ error: "This job is no longer accepting applications." });
 
    // Check not already applied
    const { rows: existing } = await pool.query(
      "SELECT id FROM applications WHERE job_id = $1 AND freelancer_id = $2",
      [job_id, req.user.id]
    );
    if (existing.length) return res.status(409).json({ error: "You already applied to this job." });
 
    // Create application
    const { rows } = await pool.query(
      `INSERT INTO applications (job_id, freelancer_id, cover_note)
       VALUES ($1, $2, $3) RETURNING *`,
      [job_id, req.user.id, cover_note || ""]
    );
 
    // Notify the client
    await sendNotification(
      job.client_id,
      `📩 ${req.user.name} applied to your job "${job.title}"`,
      "info"
    );
 
    res.status(201).json({ application: rows[0], message: `Applied to "${job.title}" successfully!` });
  } catch (err) {
    console.error("Apply error:", err);
    res.status(500).json({ error: "Server error." });
  }
});
 
// ── GET /api/applications/my — freelancer's own applications ─────────────────
router.get("/my", authenticate, authorize("freelancer"), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT
        a.id, a.status, a.cover_note, a.applied_at,
        j.id AS job_id, j.title, j.description, j.category, j.status AS job_status,
        j.company, j.created_at AS job_posted_at
       FROM applications a
       JOIN jobs j ON j.id = a.job_id
       WHERE a.freelancer_id = $1
       ORDER BY a.applied_at DESC`,
      [req.user.id]
    );
    res.json({ applications: rows });
  } catch (err) {
    res.status(500).json({ error: "Server error." });
  }
});
 
// ── GET /api/applications/job/:jobId — applicants for a job (client/admin) ───
router.get("/job/:jobId", authenticate, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      // Verify ownership for client
      const { rows } = await pool.query(
        "SELECT client_id FROM jobs WHERE id = $1", [req.params.jobId]
      );
      if (!rows.length) return res.status(404).json({ error: "Job not found." });
      if (req.user.role === "client" && rows[0].client_id !== req.user.id)
        return res.status(403).json({ error: "Not your job." });
    }
 
    const { rows } = await pool.query(
      `SELECT
        a.id, a.status, a.cover_note, a.applied_at, a.updated_at,
        u.id AS freelancer_id, u.name, u.email, u.avatar_url,
        fp.skills, fp.bio, fp.rate, fp.portfolio, fp.experience, fp.location
       FROM applications a
       JOIN users u ON u.id = a.freelancer_id
       LEFT JOIN freelancer_profiles fp ON fp.user_id = a.freelancer_id
       WHERE a.job_id = $1
       ORDER BY a.applied_at ASC`,
      [req.params.jobId]
    );
    res.json({ applicants: rows });
  } catch (err) {
    res.status(500).json({ error: "Server error." });
  }
});
 
// ── PUT /api/applications/:id/review — accept or reject (client only) ────────
router.put("/:id/review", authenticate, authorize("client"), async (req, res) => {
  const { decision } = req.body;
  if (!["accepted", "rejected"].includes(decision))
    return res.status(400).json({ error: "Decision must be accepted or rejected." });
 
  try {
    // Get application + job info
    const { rows } = await pool.query(
      `SELECT a.*, j.title AS job_title, j.client_id
       FROM applications a
       JOIN jobs j ON j.id = a.job_id
       WHERE a.id = $1`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Application not found." });
    const app = rows[0];
 
    // Verify ownership
    if (app.client_id !== req.user.id)
      return res.status(403).json({ error: "Not your job." });
 
    // Get client company for notification
    const { rows: cp } = await pool.query(
      "SELECT company FROM client_profiles WHERE user_id = $1", [req.user.id]
    );
    const company = cp[0]?.company || req.user.name;
 
    // Update status
    const { rows: updated } = await pool.query(
      "UPDATE applications SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *",
      [decision, app.id]
    );
 
    // Notify freelancer
    const msg = decision === "accepted"
      ? `🎉 Congratulations! You were ACCEPTED for "${app.job_title}" by ${company}!`
      : `❌ Your application for "${app.job_title}" was not selected this time.`;
    await sendNotification(app.freelancer_id, msg, decision === "accepted" ? "success" : "warning");
 
    res.json({ application: updated[0], message: `Applicant ${decision}.` });
  } catch (err) {
    console.error("Review error:", err);
    res.status(500).json({ error: "Server error." });
  }
});
 
module.exports = router;