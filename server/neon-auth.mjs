export const authUrl = process.env.NEON_AUTH_BASE_URL?.replace(/\/+$/, '');

export function requestOrigin(req) {
  return `https://${req.headers.host}`;
}

export function neonCookies(header = '') {
  return header.split(';').map((cookie) => cookie.trim()).filter((cookie) =>
    /^__Secure-neon-auth\.[\w.-]+=/.test(cookie)).join('; ');
}

export function providerHeaders(req) {
  return {
    Accept: 'application/json',
    Origin: requestOrigin(req),
    Cookie: neonCookies(req.headers.cookie),
    'X-Neon-Auth-Middleware': 'true',
  };
}

export function firstPartyCookie(cookie) {
  const [value, ...attributes] = cookie.split(';');
  if (!/^__Secure-neon-auth\.[\w.-]+=/.test(value)) return null;
  return [value, ...attributes.filter((part) => !/^\s*(?:Domain|Path|SameSite|Partitioned|Secure|HttpOnly)(?:=|\s*$)/i.test(part)),
    ' Path=/', ' Secure', ' HttpOnly', ' SameSite=Lax'].join(';');
}
