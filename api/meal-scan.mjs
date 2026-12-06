import { createHash, randomUUID } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { authUrl, neonCookies, providerHeaders, requestOrigin } from '../server/neon-auth.mjs';

import { readScanImage, requestMealScan, scanModels, ScanFailure } from '../server/meal-scan.mjs';

let quotaReady;

async function reserveScan(userId) {
  const sql = neon(process.env.DATABASE_URL);
  quotaReady ??= sql.transaction([
    sql`SELECT pg_advisory_xact_lock(hashtext('chopfit.scan_quota'))`,
    sql`CREATE SCHEMA IF NOT EXISTS chopfit`,
    sql`CREATE TABLE IF NOT EXISTS chopfit.scan_quota (
      scan_day date NOT NULL,
      scope text NOT NULL,
      attempts integer NOT NULL,
      PRIMARY KEY (scan_day, scope)
    )`,
    sql`REVOKE ALL ON TABLE chopfit.scan_quota FROM PUBLIC`,
  ]).catch((error) => { quotaReady = undefined; throw error; });
  await quotaReady;
  const day = new Date().toISOString().slice(0, 10);
  const scope = createHash('sha256').update(`${day}:${userId}`).digest('hex');
  const [, total] = await sql.transaction([
    sql`DELETE FROM chopfit.scan_quota WHERE scan_day < ${day}::date`,
    sql`WITH allowed_user AS (
      INSERT INTO chopfit.scan_quota VALUES (${day}, ${scope}, 1)
      ON CONFLICT (scan_day, scope) DO UPDATE SET attempts = chopfit.scan_quota.attempts + 1
      WHERE chopfit.scan_quota.attempts < 5 RETURNING scan_day
    )
    INSERT INTO chopfit.scan_quota SELECT scan_day, 'total', 1 FROM allowed_user
    ON CONFLICT (scan_day, scope) DO UPDATE SET attempts = chopfit.scan_quota.attempts + 1
    WHERE chopfit.scan_quota.attempts < 100 RETURNING attempts`,
  ]);
  return total.length > 0;
}

export function scanConfigured() {
  return Boolean(authUrl && process.env.DATABASE_URL && process.env.GEMINI_API_KEY);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ enabled: scanConfigured(), accurateEnabled: scanConfigured() && Boolean(scanModels().accurate) });
  if (req.method !== 'POST') return res.status(405).end();
  if (!scanConfigured()) return res.status(503).json({ error: 'Photo scanning is unavailable.' });
  if (req.headers.origin !== requestOrigin(req)) return res.status(403).end();
  if (!neonCookies(req.headers.cookie)) return res.status(401).json({ error: 'Sign in to scan a meal.' });

  const mode = req.body?.mode ?? 'fast';
  if (mode !== 'fast' && mode !== 'accurate') return res.status(400).json({ error: 'Choose Fast or Accurate scan.' });
  if (mode === 'accurate' && !scanModels().accurate) return res.status(503).json({ error: 'Accurate scan is unavailable. Choose Fast scan.' });
  const image = readScanImage(req.body?.image);
  if (!image) return res.status(400).json({ error: 'Choose a valid JPEG, PNG or WebP image up to 1 MiB.' });

  let stage = 'session';
  try {
    const session = await fetch(`${authUrl}/get-session`, {
      headers: providerHeaders(req), redirect: 'manual', signal: AbortSignal.timeout(8000),
    });
    if (!session.ok) return res.status(401).json({ error: 'Sign in again to scan a meal.' });
    const user = (await session.json())?.user;
    if (typeof user?.id !== 'string') return res.status(401).json({ error: 'Your session could not be verified. Refresh ChopFit or sign in again.' });
    stage = 'verification';
    const sql = neon(process.env.DATABASE_URL);
    const [identity] = await sql`
      SELECT COALESCE(to_jsonb(account)->>'emailVerified', to_jsonb(account)->>'email_verified') AS verified
      FROM neon_auth."user" AS account WHERE id = ${user.id}
    `;
    if (!identity) return res.status(401).json({ error: 'Your session could not be verified. Sign in again.' });
    const emailVerified = identity.verified == null ? user.emailVerified === true : identity.verified === 'true';
    if (!emailVerified) return res.status(403).json({
      code: 'EMAIL_VERIFICATION_REQUIRED',
      error: 'Verify your account email before scanning. Your photo was not sent to Gemini.',
    });
    stage = 'quota';
    if (!await reserveScan(user.id)) return res.status(429).json({ error: 'Today’s scan limit has been reached. You can still log meals manually.' });

    stage = 'gemini';
    const estimate = await requestMealScan(image, mode);
    return res.status(200).json(estimate);
  } catch (error) {
    const reference = randomUUID().slice(0, 8);
    const validCode = typeof error?.code === 'string' && /^[A-Z_0-9]{1,40}$/.test(error.code) ? error.code : undefined;
    const timedOut = error?.name === 'TimeoutError';
    console.warn('Meal scan failed', { reference, stage, code: validCode, providerStatus: error?.providerStatus, timedOut });
    const message = error instanceof ScanFailure ? error.message
      : stage === 'gemini' ? (timedOut ? 'Google Gemini took too long to respond. Try a closer photo.' : 'Could not read the Google Gemini estimate. Please retry.')
        : stage === 'session' ? 'Could not check your sign-in. Refresh ChopFit and try again.'
          : stage === 'verification' ? 'Could not check your email verification. Please retry.'
            : 'Could not check your scan allowance. Please try again shortly.';
    return res.status(error?.code === 'GEMINI_QUOTA' ? 429 : 502).json({
      code: validCode,
      error: `${message} Reference: ${reference}`,
    });
  }
}
