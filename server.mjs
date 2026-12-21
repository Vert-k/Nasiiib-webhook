import crypto from 'node:crypto';
import express from 'express';
import pg from 'pg';

const { Pool } = pg;
const app  = express();
const port = process.env.PORT || 3000;

// ── Database ──────────────────────────────────────────────
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set!');
  process.exit(1);
}

if (!process.env.TOPGG_WEBHOOK_SECRET?.trim()) {
  console.error('TOPGG_WEBHOOK_SECRET is not set!');
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// hubi table codayn ah in uu kuu samaysan yahay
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

// ── Middleware ────────────────────────────────────────────
// keep the raw body, Top.gg v1 signs the exact bytes
app.use(express.json({ verify: (req, _res, buf) => { req.rawBody = buf; } }));

// v1: x-topgg-signature. Legacy (v0): authorization header
function isFromTopgg(req) {
  const secret = process.env.TOPGG_WEBHOOK_SECRET.trim();
  const header = req.headers['x-topgg-signature'];
  if (!header) return req.headers['authorization'] === secret;

  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')));
  if (!parts.t || !parts.v1 || !req.rawBody) return false;
  if (!(Math.abs(Date.now() / 1000 - Number(parts.t)) <= 300)) return false;

  const expected = crypto.createHmac('sha256', secret)
    .update(`${parts.t}.`).update(req.rawBody).digest();
  const given = Buffer.from(parts.v1, 'hex');
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

// ── Routes ────────────────────────────────────────────────

// UptimeRobot keep alive ping
app.get('/', (_req, res) => res.send('Nasiib webhook server is running!'));

// Top.gg vote webhook
app.post('/api/topgg', async (req, res) => {
  // Check the request really came from Top.gg
  if (!isFromTopgg(req)) {
    console.warn('[Webhook] Unauthorized request — bad signature or auth header');
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const body = req.body;
  const type = body.type;

  // Top.gg wuxuu kuu soo dirayaa test — aqbal
  if (type === 'test' || type === 'webhook.test') {
    console.log('[Webhook] Test ping from Top.gg — OK');
    return res.status(200).json({ ok: true });
  }

  //payload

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

// ── Start ─────────────────────────────────────────────────
await ensureTables();
app.listen(port, () => console.log(`Webhook server running on port ${port}`));
