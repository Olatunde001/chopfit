import { createHash } from 'node:crypto';

export const pushPilotEmail = 'olatundeaboaba@gmail.com';
const appId = 'cbd56383-ebf1-4245-8bfa-e8e62bb47321';
export const pilotSubscription = 'adca62e4-aed4-4b9f-a762-dc0490268378';

export function pushRequestId(seed) {
  const hash = createHash('md5').update(seed).digest();
  // OneSignal accepts UUID v3 or v4 idempotency keys.
  hash[6] = (hash[6] & 0x0f) | 0x30;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function sendOneSignalPush({ title, message, destination, idempotencyKey }) {
  const response = await fetch('https://api.onesignal.com/notifications', {
    method: 'POST',
    headers: { Authorization: `Key ${process.env.ONESIGNAL_APP_API_KEY.trim()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      app_id: appId,
      target_channel: 'push',
      include_subscription_ids: [pilotSubscription],
      headings: { en: title },
      contents: { en: message },
      data: { chopfitDestination: destination },
      web_url: `https://chopfit-site.vercel.app/?tab=${destination}`,
      idempotency_key: idempotencyKey,
    }),
    signal: AbortSignal.timeout(8000),
  });
  const result = await response.json();
  if (!response.ok || !result.id) throw new Error(`OneSignal rejected the push (${response.status}).`);
}

export async function sendPilotPush(req, res) {
  const key = process.env.ONESIGNAL_APP_API_KEY?.trim();
  if (!key) return res.status(503).json({ error: 'The OneSignal sending key still needs to be configured.' });
  if (req.body?.subscriptionId !== pilotSubscription) {
    return res.status(400).json({ error: 'This OneSignal subscription ID does not match the one approved for the pilot. Contact ChopFit support if you re-enabled notifications or reinstalled the app.' });
  }
  try {
    await sendOneSignalPush({
      title: 'ChopFit test',
      message: 'Your next workout is ready when you are.',
      destination: 'workouts',
      idempotencyKey: pushRequestId(`chopfit-push-test:${pilotSubscription}:${Math.floor(Date.now() / 60_000)}`),
    });
    return res.status(200).json({ accepted: true });
  } catch {
    return res.status(502).json({ error: 'Could not confirm the test with OneSignal. Check your iPhone before retrying.' });
  }
}
