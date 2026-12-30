import { neon } from '@neondatabase/serverless';
import { createRemoteJWKSet, jwtVerify } from 'jose';

import { pushConfig } from '../server/push.mjs';
import { reminderPreference } from '../server/reminder-pilot.mjs';
import { authUrl, firstPartyCookie, neonCookies, providerHeaders, requestOrigin } from '../server/neon-auth.mjs';
const databaseUrl = process.env.DATABASE_URL;
const keys = authUrl && createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL || `${authUrl}/.well-known/jwks.json`));
const fields = /^(?:fitplan\.(?:profile|weights|meal\.checkins|workout\.settings|workout\.done|oil|shopping\.ticked)\.v1|fitplan\.(?:menu\.v1|shopping\.ticked\.v1:fitplan\.menu\.v1):\d{4}-\d{2}-\d{2}:\d+:(?:light|regular)(?::protein-(?:rotate|beef|chicken|turkey|fish|snail))?)$/;
let databaseReady;

async function database() {
  const sql = neon(databaseUrl);
  databaseReady ??= sql.transaction([
    sql`CREATE SCHEMA IF NOT EXISTS chopfit`,
    sql`CREATE TABLE IF NOT EXISTS chopfit.account_data (
      account_id text PRIMARY KEY CHECK (char_length(account_id) BETWEEN 1 AND 255),
      data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object'),
      revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    sql`REVOKE ALL ON SCHEMA chopfit FROM PUBLIC`,
    sql`REVOKE ALL ON TABLE chopfit.account_data FROM PUBLIC`,
  ]).catch((error) => { databaseReady = undefined; throw error; });
  await databaseReady;
  return sql;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!authUrl || !databaseUrl) return res.status(503).json({ error: 'Accounts are unavailable.' });
  if (req.method === 'GET' && req.query?.pushConfig === '1') {
    return res.status(200).json({ appId: pushConfig(requestOrigin(req))?.appId ?? null });
  }
  if (req.method === 'GET' && req.query?.config === '1') return res.status(200).json({ authUrl: '/api/auth' });
  const reminderPilot = ['GET', 'POST'].includes(req.method) && req.query?.reminderPilot === '1';
  if (req.method !== 'GET' && req.method !== 'PUT' && req.method !== 'DELETE' && !reminderPilot) return res.status(405).end();

  if (req.method !== 'GET' && req.headers.origin !== requestOrigin(req)) return res.status(403).end();
  let accountId;
  try {
    let bearer = req.method === 'DELETE' ? undefined : req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    if (!bearer && neonCookies(req.headers.cookie)) {
      const response = await fetch(`${authUrl}/token`, {
        headers: providerHeaders(req),
        redirect: 'manual',
        signal: AbortSignal.timeout(10000),
      });
      if (response.ok) bearer = (await response.json()).token;
    }
    if (!bearer) return res.status(401).end();
    const { payload } = await jwtVerify(bearer, keys, {
      issuer: new URL(authUrl).origin,
      algorithms: ['EdDSA'],
      requiredClaims: ['exp', 'sub'],
    });
    accountId = payload.sub;
    if (!accountId || accountId.length > 255) return res.status(401).end();
  } catch {
    return res.status(401).end();
  }

  try {
    const sql = neon(databaseUrl);
    const [user] = await sql`
      SELECT id, COALESCE(to_jsonb(account)->>'emailVerified', to_jsonb(account)->>'email_verified') AS verified
      FROM neon_auth."user" AS account WHERE id = ${accountId}
    `;
    if (!user) return res.status(401).end();
    if (reminderPilot) {
      if (user.verified !== 'true') return res.status(403).json({ error: 'Verify your email to use inactivity reminders.' });
      await database();
      return await reminderPreference(sql, accountId, requestOrigin(req), req, res);
    }
    await database();
    if (req.method === 'DELETE') {
      const { confirmation, password, expectedAccountId } = req.body ?? {};
      if (expectedAccountId !== accountId) return res.status(409).json({ error: 'Your signed-in account changed. Reload before trying again.' });
      if (confirmation !== 'DELETE' || typeof password !== 'string' || !password || password.length > 1024) {
        return res.status(400).json({ error: 'Enter your password and type DELETE to confirm.' });
      }
      // Install the cascade before asking Neon Auth to delete the user. Both records are then
      // removed in the same database transaction, including writes from other signed-in devices.
      await sql`DO $$
        DECLARE auth_id_type text;
        BEGIN
          PERFORM pg_advisory_xact_lock(hashtext('chopfit.account_data.auth_cascade'));
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'chopfit.account_data'::regclass AND conname = 'account_data_auth_user'
          ) THEN
            SELECT format_type(atttypid, atttypmod) INTO STRICT auth_id_type
              FROM pg_attribute WHERE attrelid = 'neon_auth."user"'::regclass AND attname = 'id';
            IF auth_id_type = 'text' THEN
              ALTER TABLE chopfit.account_data ADD CONSTRAINT account_data_auth_user
                FOREIGN KEY (account_id) REFERENCES neon_auth."user"(id) ON DELETE CASCADE NOT VALID;
            ELSIF auth_id_type = 'uuid' THEN
              ALTER TABLE chopfit.account_data ADD COLUMN auth_user_id uuid
                GENERATED ALWAYS AS (account_id::uuid) STORED;
              ALTER TABLE chopfit.account_data ADD CONSTRAINT account_data_auth_user
                FOREIGN KEY (auth_user_id) REFERENCES neon_auth."user"(id) ON DELETE CASCADE NOT VALID;
            ELSE
              RAISE EXCEPTION 'Unsupported auth ID type';
            END IF;
          END IF;
        END $$`;
      const response = await fetch(`${authUrl}/delete-user`, {
        method: 'POST',
        headers: { ...providerHeaders(req), 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
        redirect: 'manual',
        signal: AbortSignal.timeout(10000),
      });
      const [remainingUser] = await sql`SELECT id, email FROM neon_auth."user" WHERE id = ${accountId}`;
      if (remainingUser) {
        if (response.status === 404) return res.status(503).json({ error: 'Account deletion is unavailable. Your account data is still saved.' });
        if (response.status === 400 || response.status === 401 || response.status === 403) {
          return res.status(400).json({ error: 'We could not confirm deletion. Check your password and try again.' });
        }
        return res.status(503).json({ error: 'Neon did not complete deletion. Your account data is still saved.' });
      }
      const [remainingData] = await sql`SELECT account_id FROM chopfit.account_data WHERE account_id = ${accountId}`;
      if (remainingData) throw new Error('Deleted auth user still has account data');
      const cookies = response.headers.getSetCookie().map(firstPartyCookie).filter(Boolean);
      if (cookies.length) res.setHeader('Set-Cookie', cookies);
      return res.status(204).end();
    }
    if (req.method === 'GET') {
      const [record] = await sql`SELECT data, revision FROM chopfit.account_data WHERE account_id = ${accountId}`;
      return res.status(200).json({
        ...(record ?? { data: {}, revision: 0 }),
        emailVerified: user.verified === 'true',
      });
    }

    const { data, revision } = req.body ?? {};
    if (!Number.isSafeInteger(revision) || revision < 0 || revision >= 2147483647 ||
        !data || Array.isArray(data) || typeof data !== 'object' ||
        Object.entries(data).some(([key, value]) => !fields.test(key) || typeof value !== 'string')) {
      return res.status(400).json({ error: 'Invalid account data.' });
    }
    const json = JSON.stringify(data);
    if (Buffer.byteLength(json) > 1_000_000) return res.status(413).end();
    const rows = revision === 0
      ? await sql`INSERT INTO chopfit.account_data (account_id, data) VALUES (${accountId}, ${json}::jsonb)
          ON CONFLICT (account_id) DO NOTHING RETURNING revision`
      : await sql`UPDATE chopfit.account_data SET data = ${json}::jsonb, revision = revision + 1, updated_at = now()
          WHERE account_id = ${accountId} AND revision = ${revision} RETURNING revision`;
    return rows.length ? res.status(200).json(rows[0]) : res.status(409).json({ error: 'Account data changed on another device.' });
  } catch (error) {
    console.error('ChopFit account operation failed', error?.code ?? error?.name);
    if (reminderPilot && /^OneSignal verification returned HTTP (401|403|404|5\d\d)\.$/.test(error?.message ?? '')) {
      const status = Number(error.message.match(/HTTP (\d+)/)?.[1]);
      const errorMessage = status === 401 || status === 403
        ? 'OneSignal rejected the server credentials. Check that the REST API key belongs to the configured OneSignal app.'
        : status === 404
          ? 'OneSignal could not find this device in the configured app. Check that the App ID and API key belong to the same OneSignal app.'
          : 'OneSignal is temporarily unavailable. Try again in a moment.';
      return res.status(status >= 500 ? 503 : 502).json({ error: errorMessage });
    }
    if (reminderPilot && (error?.name === 'TimeoutError' || error?.name === 'AbortError')) {
      return res.status(503).json({ error: 'OneSignal did not respond in time. Try notification setup again in a moment.' });
    }
    return res.status(503).json({ error: 'Account storage is unavailable.' });
  }
}
