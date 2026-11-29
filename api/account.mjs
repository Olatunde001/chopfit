import { neon } from '@neondatabase/serverless';
import { createRemoteJWKSet, jwtVerify } from 'jose';

import { authUrl, neonCookies, providerHeaders, requestOrigin } from '../server/neon-auth.mjs';
const databaseUrl = process.env.DATABASE_URL;
const keys = authUrl && createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL || `${authUrl}/.well-known/jwks.json`));
const fields = /^(?:fitplan\.(?:profile|weights|meal\.checkins|workout\.settings|workout\.done|oil|shopping\.ticked)\.v1|fitplan\.(?:menu\.v1|shopping\.ticked\.v1:fitplan\.menu\.v1):\d{4}-\d{2}-\d{2}:\d+:(?:light|regular))$/;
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
  if (req.method === 'GET' && req.query?.config === '1') return res.status(200).json({ authUrl: '/api/auth' });
  if (req.method !== 'GET' && req.method !== 'PUT') return res.status(405).end();

  if (req.method === 'PUT' && req.headers.origin !== requestOrigin(req)) return res.status(403).end();
  let accountId;
  try {
    let bearer = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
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
    const [user] = await sql`SELECT id FROM neon_auth."user" WHERE id = ${accountId}`;
    if (!user) return res.status(401).end();
    await database();
    if (req.method === 'GET') {
      const [record] = await sql`SELECT data, revision FROM chopfit.account_data WHERE account_id = ${accountId}`;
      return res.status(200).json(record ?? { data: {}, revision: 0 });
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
    return res.status(503).json({ error: 'Account storage is unavailable.' });
  }
}
