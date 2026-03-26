// src/utils/notifications.js
// Central utility — all notification sends go through here
// Easy to swap with AWS SNS or SES in production
 
const pool = require("../db/pool");
 
async function sendNotification(userId, message, type = "info") {
  try {
    await pool.query(
      `INSERT INTO notifications (user_id, message, type) VALUES ($1, $2, $3)`,
      [userId, message, type]
    );
  } catch (err) {
    // Non-fatal — log but don't crash the request
    console.error("Notification send failed:", err.message);
  }
}
 
module.exports = { sendNotification };