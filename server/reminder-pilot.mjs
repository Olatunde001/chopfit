import { sendReminder, verifyPushSubscription, pushConfig, sendingOrigins, legacyPushOrigin } from './push.mjs';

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
  return Boolean(process.env.CRON_SECRET?.trim() && sendingOrigins().length);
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
      IF NOT EXISTS (
        SELECT 1 FROM pg_attribute WHERE attrelid = 'chopfit.reminder_pilot'::regclass AND attname = 'enabled'
      ) THEN
        ALTER TABLE chopfit.reminder_pilot ALTER COLUMN subscription_id DROP NOT NULL;
        ALTER TABLE chopfit.reminder_pilot ADD COLUMN enabled boolean NOT NULL DEFAULT true;
      END IF;
      ALTER TABLE chopfit.reminder_pilot ADD COLUMN IF NOT EXISTS last_attempt_at timestamptz;
      ALTER TABLE chopfit.reminder_pilot ADD COLUMN IF NOT EXISTS push_origin text NOT NULL DEFAULT 'https://chopfit-site.vercel.app';
      CREATE UNIQUE INDEX IF NOT EXISTS reminder_subscription_unique ON chopfit.reminder_pilot (subscription_id);
    END $$`.catch((error) => { schemaReady = undefined; throw error; });
  return schemaReady;
}

export async function reminderPreference(sql, accountId, origin, req, res) {
  const action = req.method === 'GET' ? 'status' : req.body?.action;
  if (!['status', 'attach', 'enable', 'disable', 'activity'].includes(action)) return res.status(400).end();
  const config = pushConfig(origin);
  const ready = pilotReady() && Boolean(config?.key);
  await ensureTable(sql);
  if (action === 'activity') {
    await sql`UPDATE chopfit.reminder_pilot SET last_opened_at = now(), last_sent_day = 0
      WHERE account_id = ${accountId} AND enabled AND last_opened_at < now() - interval '1 minute'`;
    return res.status(204).end();
  }
  if (action === 'disable') {
    await sql`INSERT INTO chopfit.reminder_pilot (account_id, enabled) VALUES (${accountId}, false)
      ON CONFLICT (account_id) DO UPDATE SET enabled = false, subscription_id = NULL`;
    return res.status(200).json({ ready, enabled: false, subscriptionId: null });
  }
  const [current] = await sql`SELECT enabled, subscription_id, push_origin FROM chopfit.reminder_pilot WHERE account_id = ${accountId}`;
  const canAttach = !(origin === legacyPushOrigin && current?.push_origin !== legacyPushOrigin && current?.subscription_id);
  if (action === 'status' || (action === 'attach' && (current?.enabled === false || !canAttach))) {
    return res.status(200).json({
      ready, enabled: current?.enabled ?? true, canAttach,
      subscriptionId: current?.push_origin === origin ? current.subscription_id : null,
    });
  }
  if (!ready) return res.status(503).json({ error: 'The daily reminder job is unavailable.' });
  if (current?.enabled && current.push_origin === origin && current.subscription_id === req.body?.subscriptionId) {
    return res.status(200).json({ ready, enabled: true, subscriptionId: current.subscription_id });
  }
  const verification = await verifyPushSubscription(config, req.body);
  if (!verification.verified) {
    const errors = {
      invalid_ids: 'The browser returned incomplete notification details. Reload ChopFit and try again.',
      user_not_found: 'OneSignal could not find this device in the configured app. Check that the App ID and API key belong to the same OneSignal app.',
      subscription_not_found: 'OneSignal found this device, but not its current push subscription. Turn reminders off and on again, then retry.',
      subscription_disabled: 'OneSignal reports this device subscription as disabled. Check notification permission in your browser or phone settings.',
    };
    return res.status(409).json({ error: errors[verification.reason] ?? 'OneSignal could not verify this device subscription.' });
  }
  try {
    const [saved] = await sql`INSERT INTO chopfit.reminder_pilot (account_id, subscription_id, push_origin)
      VALUES (${accountId}, ${req.body.subscriptionId}, ${origin})
      ON CONFLICT (account_id) DO UPDATE SET enabled = true, subscription_id = EXCLUDED.subscription_id, push_origin = EXCLUDED.push_origin,
        last_opened_at = now(), last_sent_day = 0, last_attempt_at = NULL
      WHERE (${action === 'enable'} OR chopfit.reminder_pilot.enabled)
        AND (${action === 'enable'} OR EXCLUDED.push_origin <> ${legacyPushOrigin}
          OR chopfit.reminder_pilot.push_origin = EXCLUDED.push_origin OR chopfit.reminder_pilot.subscription_id IS NULL)
      RETURNING enabled, subscription_id`;
    return res.status(200).json({ ready, enabled: saved?.enabled ?? false, subscriptionId: saved?.subscription_id ?? null });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'This device subscription is already linked to another account.' });
    throw error;
  }
}

export async function runReminderPilot(sql, now = Date.now()) {
  await ensureTable(sql);
  const rows = await sql`
    SELECT pilot.account_id, pilot.subscription_id, pilot.push_origin, pilot.last_opened_at::text AS last_opened, pilot.last_sent_day
    FROM chopfit.reminder_pilot AS pilot
    JOIN neon_auth."user" AS account ON account.id = pilot.account_id
    WHERE pilot.push_origin = ANY(${sendingOrigins()}::text[]) AND pilot.enabled AND pilot.subscription_id IS NOT NULL AND pilot.last_sent_day < 28
      AND pilot.last_opened_at <= ${new Date(now).toISOString()}::timestamptz -
        make_interval(days => CASE pilot.last_sent_day WHEN 0 THEN 2 WHEN 2 THEN 5 WHEN 5 THEN 7 WHEN 7 THEN 14 ELSE 28 END)
      AND COALESCE(to_jsonb(account)->>'emailVerified', to_jsonb(account)->>'email_verified') = 'true'
    ORDER BY pilot.last_attempt_at NULLS FIRST, pilot.last_opened_at
    LIMIT 50
  `;
  let sent = 0;
  let failed = 0;
  for (let offset = 0; offset < rows.length; offset += 10) {
    await Promise.all(rows.slice(offset, offset + 10).map(async (row) => {
      const day = dueMilestone(row.last_opened, row.last_sent_day, now);
      if (!day) return;
      try {
        const [claimed] = await sql`UPDATE chopfit.reminder_pilot SET last_attempt_at = now()
          WHERE account_id = ${row.account_id} AND enabled AND subscription_id = ${row.subscription_id}
            AND last_opened_at = ${row.last_opened}::timestamptz AND last_sent_day < ${day}
            AND (last_attempt_at IS NULL OR last_attempt_at < now() - interval '5 minutes')
          RETURNING account_id`;
        if (!claimed) return;
        const accepted = await sendReminder(pushConfig(row.push_origin), {
          subscriptionId: row.subscription_id,
          message: messages[day],
          destination: destinations[day],
          key: `chopfit-reminder:${row.subscription_id}:${row.last_opened}:${day}`,
        });
        await sql`UPDATE chopfit.reminder_pilot SET last_sent_day = ${day}
          WHERE account_id = ${row.account_id} AND last_opened_at = ${row.last_opened}::timestamptz
            AND subscription_id = ${row.subscription_id} AND last_sent_day < ${day}`;
        if (accepted) sent += 1;
      } catch {
        failed += 1;
      }
    }));
  }
  return { sent, failed };
}
