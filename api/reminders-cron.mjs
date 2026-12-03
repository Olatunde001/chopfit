import { neon } from '@neondatabase/serverless';

const INTERVALS = [2, 5, 7];

const MESSAGES = {
  2: 'Your ChopFit plan is ready. Even a quick 10-minute workout or one logged meal keeps progress moving.',
  5: 'You are closer than you think. Come back today and keep your streak alive.',
  7: 'Restart small: one meal and one short workout is enough to get back on track.',
};

export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const sql = neon(process.env.DATABASE_URL);

  // TODO: authenticate cron caller with a shared secret.
  // TODO: load active push subscriptions and reminder preferences.
  // TODO: send interval-specific messages and write reminder_log rows.

  return res.status(200).json({
    ok: true,
    intervals: INTERVALS,
    messages: MESSAGES,
  });
}
