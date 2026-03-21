import express from 'express';
import pg from 'pg';

const { Pool } = pg;
const app  = express();
const port = process.env.PORT || 3000;

// ── Database ──────────────────────────────────────────────────
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set!');
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Make sure the votes table exists
async function ensureTables() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS votes (
        user_id   TEXT    PRIMARY KEY,
        last_vote BIGINT  NOT NULL,
        processed BOOLEAN NOT NULL DEFAULT false
      );
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS vote_settings (
        user_id           TEXT    PRIMARY KEY,
        reminders_enabled BOOLEAN NOT NULL DEFAULT true
      );
    `);
    console.log('[DB] Vote tables ready');
  } catch (err) {
    console.error('[DB] Failed to create tables:', err.message);
  } finally {
    client.release();
  }
}

// ── Middleware ────────────────────────────────────────────────
app.use(express.json());

// ── Routes ────────────────────────────────────────────────────

// UptimeRobot keep-alive ping
app.get('/', (_req, res) => res.send('Nasiib webhook server is running!'));

// Top.gg vote webhook
app.post('/api/topgg', async (req, res) => {
  // Check authorization header
  const secret   = process.env.TOPGG_WEBHOOK_SECRET;
  const incoming = req.headers['authorization'];

  if (secret && secret.trim().length > 0 && incoming !== secret) {
    console.warn('[Webhook] Unauthorized request — wrong auth header');
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const body = req.body;
  const type = body.type;

  // Top.gg sends a test ping when you save the webhook URL — just acknowledge it
  if (type === 'test') {
    console.log('[Webhook] Test ping from Top.gg — OK');
    return res.status(200).json({ ok: true });
  }

  // Support both payload formats:
  // Old format: { user: "discordId", type: "upvote" }
  // New format: { type: "vote.create", data: { user: { platform_id: "discordId" } } }
  let userId;
  if (body.data?.user?.platform_id) {
    userId = String(body.data.user.platform_id);
  } else if (body.user) {
    userId = String(body.user);
  } else {
    console.warn('[Webhook] Missing user in payload:', body);
    return res.status(400).json({ error: 'Missing user' });
  }
  const lastVote = Date.now();

  try {
    await pool.query(
      `INSERT INTO votes (user_id, last_vote, processed)
       VALUES ($1, $2, false)
       ON CONFLICT (user_id)
       DO UPDATE SET last_vote = EXCLUDED.last_vote, processed = false`,
      [userId, lastVote],
    );
    console.log(`[Webhook] Vote recorded for user ${userId}`);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[Webhook] DB error:', err.message);
    return res.status(500).json({ error: 'Database error' });
  }
});

// ── Start ─────────────────────────────────────────────────────
await ensureTables();
app.listen(port, () => console.log(`Webhook server running on port ${port}`));
