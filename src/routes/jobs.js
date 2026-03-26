// src/routes/jobs.js
const express = require("express");
const pool    = require("../db/pool");
const { authenticate, authorize } = require("../middleware/auth");
const { sendNotification } = require("../utils/notifications");
 
const router = express.Router();
 
// ── GET /api/jobs — list all jobs (public) ───────────────────────────────────
router.get("/", async (req, res) => {
  try {
    const { category, status, search, page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
 
    let query = `
      SELECT
        j.id, j.title, j.description, j.category, j.status, j.company,
        j.created_at, j.updated_at,
        u.id   AS client_id,
        u.name AS client_name,
        cp.company AS client_company,
        COUNT(DISTINCT a.id) AS applicant_count
      FROM jobs j
      JOIN users u ON u.id = j.client_id
      LEFT JOIN client_profiles cp ON cp.user_id = j.client_id
      LEFT JOIN applications a ON a.job_id = j.id
      WHERE 1=1
    `;
    const params = [];
    let pi = 1;
 
    if (category) { query += ` AND j.category = $${pi++}`; params.push(category); }
    if (status)   { query += ` AND j.status = $${pi++}`;   params.push(status); }
    if (search)   {
      query += ` AND (j.title ILIKE $${pi} OR j.description ILIKE $${pi} OR j.category ILIKE $${pi} OR COALESCE(cp.company,'') ILIKE $${pi})`;
      params.push(`%${search}%`); pi++;
    }
 
    query += ` GROUP BY j.id, u.id, u.name, cp.company ORDER BY j.created_at DESC LIMIT $${pi++} OFFSET $${pi++}`;
    params.push(parseInt(limit), offset);
 
    const { rows } = await pool.query(query, params);
 
    // Total count for pagination
    let countQ = `SELECT COUNT(DISTINCT j.id) FROM jobs j
                  LEFT JOIN client_profiles cp ON cp.user_id = j.client_id
                  WHERE 1=1`;
    const countParams = [];
    let ci = 1;
    if (category) { countQ += ` AND j.category = $${ci++}`; countParams.push(category); }
    if (status)   { countQ += ` AND j.status = $${ci++}`;   countParams.push(status); }
    if (search)   { countQ += ` AND (j.title ILIKE $${ci} OR j.description ILIKE $${ci})`; countParams.push(`%${search}%`); }
    const { rows: countRows } = await pool.query(countQ, countParams);
 
    res.json({
      jobs: rows,
      total: parseInt(countRows[0].count),
      page: parseInt(page),
      pages: Math.ceil(parseInt(countRows[0].count) / parseInt(limit)),
    });
  } catch (err) {
    console.error("Get jobs error:", err);
    res.status(500).json({ error: "Server error." });
  }
});
 
// ── GET /api/jobs/:id — single job with applicants ───────────────────────────
router.get("/:id", authenticate, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT j.*, u.name AS client_name, cp.company AS client_company
       FROM jobs j
       JOIN users u ON u.id = j.client_id
       LEFT JOIN client_profiles cp ON cp.user_id = j.client_id
       WHERE j.id = $1`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Job not found." });
    const job = rows[0];
 
    // Fetch applicants (only visible to the client who owns the job or admin)
    let applicants = [];
    if (req.user.role === "admin" || req.user.id === job.client_id) {
      const { rows: appRows } = await pool.query(
        `SELECT a.id, a.status, a.cover_note, a.applied_at,
                u.id AS freelancer_id, u.name, u.email, u.avatar_url,
                fp.skills, fp.bio, fp.rate, fp.portfolio, fp.experience, fp.location
         FROM applications a
         JOIN users u ON u.id = a.freelancer_id
         LEFT JOIN freelancer_profiles fp ON fp.user_id = a.freelancer_id
         WHERE a.job_id = $1
         ORDER BY a.applied_at ASC`,
        [job.id]
      );
      applicants = appRows;
    } else if (req.user.role === "freelancer") {
      // Freelancer sees only their own application
      const { rows: myApp } = await pool.query(
        `SELECT a.id, a.status, a.cover_note, a.applied_at
         FROM applications a WHERE a.job_id = $1 AND a.freelancer_id = $2`,
        [job.id, req.user.id]
      );
      applicants = myApp;
    }
 
    res.json({ job: { ...job, applicants } });
  } catch (err) {
    console.error("Get job error:", err);
    res.status(500).json({ error: "Server error." });
  }
});
 
// ── POST /api/jobs — create job (client only) ────────────────────────────────
router.post("/", authenticate, authorize("client"), async (req, res) => {
  const { title, description, category } = req.body;
  if (!title || !description) return res.status(400).json({ error: "Title and description are required." });
 
  try {
    // Get client's company name for display
    const { rows: cp } = await pool.query(
      "SELECT company FROM client_profiles WHERE user_id = $1", [req.user.id]
    );
    const company = cp[0]?.company || req.user.name;
 
    const { rows } = await pool.query(
      `INSERT INTO jobs (title, description, category, client_id, company)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [title.trim(), description.trim(), category || "Other", req.user.id, company]
    );
    const job = rows[0];
 
    // Notify matching freelancers
    const catLow = (category || "").toLowerCase();
    const { rows: freelancers } = await pool.query(
      `SELECT u.id, fp.skills FROM users u
       LEFT JOIN freelancer_profiles fp ON fp.user_id = u.id
       WHERE u.role = 'freelancer'`
    );
 
    for (const fl of freelancers) {
      const skills = (fl.skills || "").toLowerCase();
      const isMatch =
        (catLow.includes("web")       && (skills.includes("react") || skills.includes("node") || skills.includes("html") || skills.includes("javascript") || skills.includes("vue"))) ||
        (catLow.includes("design")    && (skills.includes("figma") || skills.includes("design") || skills.includes("ui") || skills.includes("photoshop"))) ||
        (catLow.includes("writing")   && (skills.includes("writ") || skills.includes("content") || skills.includes("blog") || skills.includes("copy"))) ||
        (catLow.includes("marketing") && (skills.includes("market") || skills.includes("seo") || skills.includes("social"))) ||
        skills.includes(catLow.split(" ")[0]);
 
      if (isMatch) {
        await sendNotification(
          fl.id,
          `🆕 New job matching your skills: "${job.title}" — posted by ${company}`,
          "info"
        );
      }
    }
 
    res.status(201).json({ job });
  } catch (err) {
    console.error("Create job error:", err);
    res.status(500).json({ error: "Server error." });
  }
});
 
// ── PUT /api/jobs/:id/status — update job status (client only) ───────────────
router.put("/:id/status", authenticate, authorize("client"), async (req, res) => {
  const { status } = req.body;
  const VALID = ["open", "in_progress", "completed"];
  if (!VALID.includes(status)) return res.status(400).json({ error: "Invalid status." });
 
  try {
    const { rows } = await pool.query("SELECT * FROM jobs WHERE id = $1", [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Job not found." });
    const job = rows[0];
    if (job.client_id !== req.user.id) return res.status(403).json({ error: "Not your job." });
 
    await pool.query(
      "UPDATE jobs SET status = $1, updated_at = NOW() WHERE id = $2",
      [status, job.id]
    );
 
    // Notify all applicants
    const { rows: apps } = await pool.query(
      "SELECT freelancer_id FROM applications WHERE job_id = $1", [job.id]
    );
    const msg =
      status === "in_progress" ? `"${job.title}" is now In Progress!` :
      status === "completed"   ? `"${job.title}" has been marked Completed. 🎉` :
                                 `"${job.title}" status changed to ${status}.`;
    for (const app of apps) {
      await sendNotification(app.freelancer_id, msg, status === "completed" ? "success" : "info");
    }
 
    res.json({ job: { ...job, status } });
  } catch (err) {
    console.error("Status update error:", err);
    res.status(500).json({ error: "Server error." });
  }
});
 
// ── DELETE /api/jobs/:id — delete job (admin only) ───────────────────────────
router.delete("/:id", authenticate, authorize("admin"), async (req, res) => {
  try {
    const { rows } = await pool.query("DELETE FROM jobs WHERE id = $1 RETURNING title", [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Job not found." });
    res.json({ message: `Job "${rows[0].title}" deleted.` });
  } catch (err) {
    console.error("Delete job error:", err);
    res.status(500).json({ error: "Server error." });
  }
});
 
module.exports = router;