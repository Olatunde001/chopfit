import { neon } from '@neondatabase/serverless';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { userId, subscription } = req.body ?? {};
  if (!userId || !subscription?.endpoint) {
    return res.status(400).json({ error: 'Missing user or subscription' });
  }
  const sql = neon(process.env.DATABASE_URL);
  await sql`
    INSERT INTO chopfit.push_subscriptions (user_id, endpoint, p256dh, auth)
    VALUES (${userId}, ${subscription.endpoint}, ${subscription.keys.p256dh}, ${subscription.keys.auth}, now())
    ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, last_active_at = now()
  `;
  return res.status(200).json({ ok: true });
}