import { neon } from '@neondatabase/serverless';
import webpush from 'web-push';

const INTERVALS = [2, 5, 7];
const MESSAGES = {
  2: 'Your ChopFit plan is ready. Even a quick 10-minute workout or one logged meal keeps progress moving.',
  5: 'You are closer than you think. Come back today and keep your streak alive.',
  7: 'Restart small: one meal and one short workout is enough to get back on track.',
};

export default async function handler(req, res) {
  if (process.env.CHOPFIT_ENABLE_LEGACY_REMINDER_CRON !== 'true') return res.status(404).end();
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).end();
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:hello@chopfit.app',
    process.env.VITE_VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
  const sql = neon(process.env.DATABASE_URL);
  const now = new Date();

  for (const days of INTERVALS) {
    const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    const rows = await sql`
      SELECT user_id, endpoint, p256dh, auth
      FROM chopfit.push_subscriptions
      WHERE last_active_at <= ${cutoff.toISOString()}::timestamptz
        AND NOT EXISTS (
          SELECT 1 FROM chopfit.reminder_log
          WHERE user_id = chopfit.push_subscriptions.user_id
            AND sent_at > ${new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()}::timestamptz
        )
    `;
    for (const row of rows) {
      try {
        await webpush.sendNotification(
          { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
          JSON.stringify({ title: 'ChopFit', body: MESSAGES[days] })
        );
        await sql`
          INSERT INTO chopfit.reminder_log (user_id, channel, interval_days)
          VALUES (${row.user_id}, 'push', ${days})
        `;
      } catch (error) {
        console.error('Push send failed', error);
      }
    }
  }

  return res.status(200).json({ ok: true, intervals: INTERVALS });
}