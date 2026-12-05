import { neon } from '@neondatabase/serverless';
import { pilotReady, runReminderPilot } from '../server/reminder-pilot.mjs';

export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).end();
  if (req.method !== 'GET') return res.status(405).end();
  if (!pilotReady() || !process.env.DATABASE_URL) return res.status(503).json({ error: 'Reminder pilot is unavailable.' });
  try {
    return res.status(200).json(await runReminderPilot(neon(process.env.DATABASE_URL)));
  } catch (error) {
    // A first run can precede the account endpoint's initialization of the ChopFit schema.
    if (error.code === '3F000') return res.status(200).json({ sent: false });
    console.error('Reminder pilot failed:', error.message);
    return res.status(502).json({ error: 'Could not run the reminder pilot.' });
  }
}
