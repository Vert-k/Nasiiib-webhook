# Top.gg Vote Webhook

wuxuu kuu helayaa codaynta top.gg wuxuuna ku save gareena PostgreSQL. discord botkaaga ayaa aqrisanaya PostgreSQL kadibna bixinaya rewardska.
```
User votes on Top.gg → this server → PostgreSQL → your bot gives the reward
```

The server does **not** give rewards by itself. You add a small piece of code to your bot (step 5). Your bot can be written in any language that can connect to PostgreSQL.

## Maxaa u baahan tahay

- A Discord bot that is listed and approved on [Top.gg](https://top.gg)
- A PostgreSQL database
- A Node.js host that gives you a public HTTPS URL

## 1. Get the code

Fork this repository.

## 2. Create a database

Create a PostgreSQL database and copy its connection URL. The tables are created automatically.

## 3. Deploy the server

Deploy your fork to your host.

- Install command: `npm install`
- Start command: `node server.mjs`

Add these environment variables:

| Name | Value |
| --- | --- |
| `DATABASE_URL` | Your PostgreSQL connection URL |
| `TOPGG_WEBHOOK_SECRET` | The secret from step 4 |

The server will not start without both. Never put them in your code or commit them.

## 4. Connect Top.gg

1. Open your bot's dashboard on Top.gg and go to **Webhooks**.
2. Enter `https://YOUR-SERVER-URL/api/topgg` and save.
3. Copy the secret (starts with `whs_`) into `TOPGG_WEBHOOK_SECRET` and restart the server.
4. Send a test from the dashboard. The server log should show `Test ping from Top.gg — OK`.

A test does not save a vote or give a reward.

## 5. ku dar codeka rewards bixinaya botkaaga

Your bot must use the **same** `DATABASE_URL`. Example for Node.js (`npm install pg`):

```js
import pg from 'pg';

const votesDb = new pg.Pool({ connectionString: process.env.DATABASE_URL });

async function rewardVoters() {
  const { rows } = await votesDb.query(
    'UPDATE votes SET processed = true WHERE processed = false RETURNING user_id'
  );

  for (const { user_id } of rows) {
    try {
      await giveReward(user_id); // write this function: coins, role, etc.
    } catch (err) {
      console.error('Reward failed:', err.message);
      await votesDb.query('UPDATE votes SET processed = false WHERE user_id = $1', [user_id]);
    }
  }
}

setInterval(() => rewardVoters().catch(console.error), 30_000);
```

`user_id` is the voter's Discord ID.

## Good to know

- If your host sleeps when idle, ping `https://YOUR-SERVER-URL/` with UptimeRobot. Top.gg only waits 5 seconds.
- Each user has one row. If your bot is offline while someone votes twice, they get one reward.
- The `vote_settings` table is for vote reminders. The server creates it but does not send reminders.
