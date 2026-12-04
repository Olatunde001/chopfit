import { useEffect, useState } from 'react';
import { loadOneSignal, type PushSubscription } from './pushSubscriptions.ts';

export function Reminders() {
  const [subscription, setSubscription] = useState<PushSubscription>();
  const [subscriptionId, setSubscriptionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    loadOneSignal().then((sdk) => {
      if (!active) return;
      if (!sdk.Notifications.isPushSupported()) {
        setError('Push is unavailable here. On iPhone, open ChopFit from its Home Screen icon.');
        return;
      }
      const push = sdk.User.PushSubscription;
      const update = () => setSubscriptionId(push.optedIn ? push.id : null);
      push.addEventListener('change', update);
      unsubscribe = () => push.removeEventListener('change', update);
      setSubscription(push);
      update();
    }).catch(() => {
      if (active) setError('Could not load push notifications. Refresh ChopFit to try again.');
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  async function togglePush() {
    if (!subscription || busy) return;
    setBusy(true);
    setError('');
    try {
      if (subscription.optedIn) {
        await subscription.optOut();
      } else {
        await subscription.optIn();
        if (window.Notification?.permission === 'denied') {
          setError('Notifications are blocked. Allow them in your browser settings and try again.');
        }
      }
      setSubscriptionId(subscription.optedIn ? subscription.id : null);
    } catch {
      setError('Could not change push notifications. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>Push reminder test</h2>
      <p className="hint">Enable notifications on this device to receive a test reminder. The inactivity schedule is paused.</p>
      <button className="secondary" type="button" onClick={togglePush} disabled={!subscription || busy}>
        {busy ? 'Updating notifications…' : subscriptionId ? 'Disable test notifications' : 'Enable test notifications'}
      </button>
      {subscriptionId && <p role="status">Test subscription ID <code>{subscriptionId}</code></p>}
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );
}
