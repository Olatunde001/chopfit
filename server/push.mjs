import { createHash } from 'node:crypto';

export const legacyPushOrigin = 'https://chopfit-site.vercel.app';
const customPushOrigin = 'https://www.chopfit.com.ng';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function pushConfig(origin) {
  if (origin === legacyPushOrigin) {
    return {
      origin,
      appId: 'cbd56383-ebf1-4245-8bfa-e8e62bb47321',
      key: process.env.ONESIGNAL_APP_API_KEY?.trim(),
    };
  }
  if (origin === customPushOrigin) {
    const appId = process.env.ONESIGNAL_CUSTOM_APP_ID?.trim();
    const key = process.env.ONESIGNAL_CUSTOM_APP_API_KEY?.trim();
    if (appId && uuid.test(appId) && appId !== pushConfig(legacyPushOrigin).appId && key) return { origin, appId, key };
  }
}

export function sendingOrigins() {
  return [legacyPushOrigin, customPushOrigin].filter((origin) => pushConfig(origin)?.key);
}
const provider = 'https://api.onesignal.com';

function headers(config) {
  return { Authorization: `Key ${config.key}`, 'Content-Type': 'application/json' };
}

export async function verifyPushSubscription(config, { subscriptionId, onesignalId, token } = {}) {
  if (![subscriptionId, onesignalId].every((id) => typeof id === 'string' && uuid.test(id))
      || typeof token !== 'string' || !token || token.length > 4096) return false;
  const response = await fetch(`${provider}/apps/${config.appId}/users/by/onesignal_id/${onesignalId}`, {
    headers: headers(config), signal: AbortSignal.timeout(8000),
  });
  if (response.status === 404) return false;
  if (!response.ok) throw new Error('Could not verify the OneSignal subscription.');
  const user = await response.json();
  return user.subscriptions?.some((entry) =>
    entry.id === subscriptionId && entry.token === token && entry.enabled === true) ?? false;
}

function requestId(seed) {
  const hash = createHash('md5').update(seed).digest();
  hash[6] = (hash[6] & 0x0f) | 0x30;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function sendReminder(config, { subscriptionId, message, destination, key }) {
  const response = await fetch(`${provider}/notifications`, {
    method: 'POST',
    headers: headers(config),
    body: JSON.stringify({
      app_id: config.appId,
      target_channel: 'push',
      include_subscription_ids: [subscriptionId],
      headings: { en: 'ChopFit reminder' },
      contents: { en: message },
      data: { chopfitDestination: destination },
      web_url: `${config.origin}/?tab=${destination}`,
      idempotency_key: requestId(key),
    }),
    signal: AbortSignal.timeout(8000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(`OneSignal rejected the push (${response.status}).`);
  return Boolean(result.id);
}
