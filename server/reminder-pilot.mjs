import { pilotSubscription, pushPilotEmail, sendOneSignalPush, pushRequestId } from './push-test.mjs';

const DAY = 86_400_000;
const messages = {
  2: 'Your next workout is ready when you are.',
  5: 'Need a meal idea? See what’s on your plan today.',
  7: 'Ease back in with one short workout.',
  14: 'Has your routine changed? You can adjust your plan anytime.',
  28: 'Ready for a fresh start? Your ChopFit plan is here when you need it.',
};
const destinations = { 2: 'workouts', 5: 'meals', 7: 'workouts', 14: 'plan', 28: 'plan' };

export function dueMilestone(lastOpened, lastSent, now) {
  const daysAway = Math.floor((now - Date.parse(lastOpened)) / DAY);
  return [28, 14, 7, 5, 2].find((day) => day <= daysAway && day > lastSent);
}

export function pilotReady() {
  return Boolean(process.env.CRON_SECRET?.trim() && process.env.ONESIGNAL_APP_API_KEY?.trim());
}

let schemaReady;
function ensureTable(sql) {
  schemaReady ??= sql`DO $$
    DECLARE auth_id_type text;
    BEGIN
      PERFORM pg_advisory_xact_lock(hashtext('chopfit.reminder_pilot.schema'));
      IF to_regclass('chopfit.reminder_pilot') IS NULL THEN
        SELECT format_type(atttypid, atttypmod) INTO STRICT auth_id_type
          FROM pg_attribute
          WHERE attrelid = 'neon_auth."user"'::regclass AND attname = 'id';
        EXECUTE format(
          'CREATE TABLE chopfit.reminder_pilot (
            account_id %s PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
            subscription_id text NOT NULL,
            last_opened_at timestamptz NOT NULL DEFAULT now(),
            last_sent_day integer NOT NULL DEFAULT 0
          )', auth_id_type
        );
      END IF;
    END $$`.catch((error) => { schemaReady = undefined; throw error; });
  return schemaReady;
}

export async function reminderPreference(sql, accountId, req, res) {
  const action = req.method === 'GET' ? 'status' : req.body?.action;
  if (!['status', 'enable', 'disable', 'activity'].includes(action)) return res.status(400).end();
  const ready = pilotReady();
  if (!ready && (action === 'activity' || action === 'status')) return res.status(200).json({ ready, enabled: false });
  if (action === 'enable' && !ready) return res.status(503).json({ error: 'The daily reminder job still needs to be configured.' });
  if (action === 'enable' && req.body?.subscriptionId !== pilotSubscription) {
    return res.status(400).json({ error: 'Enable the schedule from the approved iPhone subscription.' });
  }
  await ensureTable(sql);
  if (action === 'activity') {
    await sql`UPDATE chopfit.reminder_pilot SET last_opened_at = now(), last_sent_day = 0
      WHERE account_id = ${accountId} AND last_opened_at < now() - interval '1 minute'`;
    return res.status(204).end();
  }
  if (action === 'disable') {
    await sql`DELETE FROM chopfit.reminder_pilot WHERE account_id = ${accountId}`;
    return res.status(200).json({ ready, enabled: false });
  }
  if (action === 'enable') {
    await sql`INSERT INTO chopfit.reminder_pilot (account_id, subscription_id)
      VALUES (${accountId}, ${pilotSubscription})
      ON CONFLICT (account_id) DO UPDATE SET subscription_id = EXCLUDED.subscription_id, last_opened_at = now(), last_sent_day = 0`;
    return res.status(200).json({ ready, enabled: true });
  }
  const [row] = await sql`SELECT subscription_id FROM chopfit.reminder_pilot WHERE account_id = ${accountId}`;
  return res.status(200).json({ ready, enabled: row?.subscription_id === pilotSubscription });
}

export async function runReminderPilot(sql, now = Date.now()) {
  await ensureTable(sql);
  const [row] = await sql`
    SELECT pilot.account_id, pilot.last_opened_at::text AS last_opened, pilot.last_sent_day
    FROM chopfit.reminder_pilot AS pilot
    JOIN neon_auth."user" AS account ON account.id = pilot.account_id
    WHERE lower(account.email) = ${pushPilotEmail} AND pilot.subscription_id = ${pilotSubscription}
      AND COALESCE(to_jsonb(account)->>'emailVerified', to_jsonb(account)->>'email_verified') = 'true'
  `;
  if (!row) return { sent: false };
  const day = dueMilestone(row.last_opened, row.last_sent_day, now);
  if (!day) return { sent: false };

  await sendOneSignalPush({
    title: 'ChopFit reminder',
    message: messages[day],
    destination: destinations[day],
    idempotencyKey: pushRequestId(`chopfit-reminder:${pilotSubscription}:${row.last_opened}:${day}`),
  });
  await sql`UPDATE chopfit.reminder_pilot SET last_sent_day = ${day}
    WHERE account_id = ${row.account_id} AND last_opened_at = ${row.last_opened}::timestamptz
      AND last_sent_day < ${day}`;
  return { sent: true, day };
}
