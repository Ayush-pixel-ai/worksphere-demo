require("dotenv").config({ path: require("path").resolve(__dirname, "../../.env") });
const pool   = require("./pool");
const bcrypt = require("bcryptjs");
 
const ADMIN_EMAIL    = process.env.ADMIN_EMAIL    || "vaishayusho5o3o5@gmail.com";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "120705";
const ADMIN_NAME     = process.env.ADMIN_NAME     || "Vaishnav";
 
async function init() {
  const client = await pool.connect();
  try {
    console.log("🔧 Initialising WorkSphere database...");
 
    // ── Create ENUM types ───────────────────────────────────────────────────
    await client.query(`
      DO $$ BEGIN
        CREATE TYPE user_role   AS ENUM ('admin', 'client', 'freelancer');
        CREATE TYPE job_status  AS ENUM ('open', 'in_progress', 'completed');
        CREATE TYPE app_status  AS ENUM ('pending', 'accepted', 'rejected');
        CREATE TYPE notif_type  AS ENUM ('info', 'success', 'warning', 'error');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
 
    // ── USERS table ─────────────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name          VARCHAR(100)  NOT NULL,
        email         VARCHAR(255)  NOT NULL UNIQUE,
        password_hash VARCHAR(255)  NOT NULL,
        role          user_role     NOT NULL DEFAULT 'freelancer',
        avatar_url    TEXT,
        created_at    TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
        updated_at    TIMESTAMPTZ   NOT NULL DEFAULT NOW()
      );
    `);
 
    // ── FREELANCER_PROFILES table ────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS freelancer_profiles (
        user_id     UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        bio         TEXT,
        skills      TEXT,          -- comma-separated: "React, Node.js, Figma"
        experience  VARCHAR(50),   -- "3–5 years"
        rate        VARCHAR(50),   -- "$40/hr"
        portfolio   TEXT,
        location    VARCHAR(100),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
 
    // ── CLIENT_PROFILES table ────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS client_profiles (
        user_id     UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        company     VARCHAR(150),
        industry    VARCHAR(100),
        company_size VARCHAR(50),
        location    VARCHAR(100),
        website     TEXT,
        about       TEXT,
        hiring_for  TEXT,
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
 
    // ── JOBS table ───────────────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS jobs (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        title       VARCHAR(200) NOT NULL,
        description TEXT         NOT NULL,
        category    VARCHAR(100) NOT NULL DEFAULT 'Other',
        status      job_status   NOT NULL DEFAULT 'open',
        client_id   UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        company     VARCHAR(150),
        created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
        updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_jobs_client   ON jobs(client_id);
      CREATE INDEX IF NOT EXISTS idx_jobs_status   ON jobs(status);
      CREATE INDEX IF NOT EXISTS idx_jobs_category ON jobs(category);
    `);
 
    // ── APPLICATIONS table ───────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS applications (
        id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        job_id        UUID       NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        freelancer_id UUID       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status        app_status NOT NULL DEFAULT 'pending',
        cover_note    TEXT,
        applied_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(job_id, freelancer_id)
      );
      CREATE INDEX IF NOT EXISTS idx_apps_job        ON applications(job_id);
      CREATE INDEX IF NOT EXISTS idx_apps_freelancer ON applications(freelancer_id);
    `);
 
    // ── NOTIFICATIONS table ──────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        message    TEXT        NOT NULL,
        type       notif_type  NOT NULL DEFAULT 'info',
        is_read    BOOLEAN     NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id);
    `);
 
    // ── Seed ADMIN user ──────────────────────────────────────────────────────
    const existing = await client.query(
      "SELECT id FROM users WHERE email = $1", [ADMIN_EMAIL]
    );
    if (existing.rows.length === 0) {
      const hash = await bcrypt.hash(ADMIN_PASSWORD, 12);
      await client.query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, 'admin')`,
        [ADMIN_NAME, ADMIN_EMAIL, hash]
      );
      console.log(`✅ Admin user seeded: ${ADMIN_EMAIL}`);
    } else {
      console.log(`ℹ️  Admin user already exists.`);
    }
 
    console.log("✅ All tables created successfully.");
    console.log("✅ Database ready!");
  } catch (err) {
    console.error("❌ DB init error:", err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}
 
init();