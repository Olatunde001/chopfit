import { authUrl, firstPartyCookie, providerHeaders, requestOrigin } from '../server/neon-auth.mjs';

const endpoints = new Map([
  ['get-session', 'GET'],
  ['sign-in/email', 'POST'],
  ['sign-up/email', 'POST'],
  ['sign-out', 'POST'],
  ['email-otp/send-verification-otp', 'POST'],
  ['email-otp/verify-email', 'POST'],
]);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const endpoint = req.query?.endpoint;
  if (!authUrl) return res.status(503).end();
  if (endpoints.get(endpoint) !== req.method) return res.status(404).end();
  if (req.method === 'POST' && req.headers.origin !== requestOrigin(req)) return res.status(403).end();
  const upstream = new URL(`${authUrl}/${endpoint}`);
  const verifier = req.query?.neon_auth_session_verifier;
  if (endpoint === 'get-session' && typeof verifier === 'string') {
    upstream.searchParams.set('neon_auth_session_verifier', verifier);
  }

  try {
    const headers = providerHeaders(req);
    if (req.method === 'POST') headers['Content-Type'] = 'application/json';
    const response = await fetch(upstream, {
      method: req.method,
      headers,
      body: req.method === 'POST' ? JSON.stringify(req.body ?? {}) : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
    });
    const cookies = response.headers.getSetCookie().map(firstPartyCookie).filter(Boolean);
    if (cookies.length) res.setHeader('Set-Cookie', cookies);
    for (const name of ['content-type', 'retry-after', 'x-neon-ret-request-id']) {
      const value = response.headers.get(name);
      if (value) res.setHeader(name, value);
    }
    if (response.status >= 300 && response.status < 400) return res.status(502).json({ message: 'Unexpected authentication redirect.' });
    return res.status(response.status).send(await response.text());
  } catch {
    return res.status(502).json({ message: 'Could not reach sign-in. Please try again.' });
  }
}
