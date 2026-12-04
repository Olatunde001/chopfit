import { useEffect, useState } from 'react';
import { loadOneSignal, type PushSubscription } from './pushSubscriptions.ts';

export function Reminders() {
  const needsHomeScreen = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const showInstallSteps = needsHomeScreen && !isStandalone;
  const [subscription, setSubscription] = useState<PushSubscription>();
  const [subscriptionId, setSubscriptionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (showInstallSteps) return;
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
  }, [showInstallSteps]);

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
          setError('Notifications are blocked. Allow them in your device or browser settings and try again.');
        } else if (window.Notification?.permission === 'default') {
          setError('Allow notifications when prompted to finish setting up this device.');
        }
      }
      setSubscriptionId(subscription.optedIn ? subscription.id : null);
    } catch {
      setError('Could not change push notifications. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    if (!subscriptionId || sending) return;
    setSending(true);
    setError('');
    setStatus('');
    try {
      const response = await fetch('/api/account?pushTest=1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscriptionId }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.accepted) throw new Error(result?.error ?? 'Could not send the test push.');
      setStatus('OneSignal accepted the test. Put ChopFit in the background and check your iPhone.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not send the test push.');
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card">
      <h2>Push reminder test</h2>
      <p className="hint">Enable notifications on this device to receive a test reminder. The inactivity schedule is paused.</p>
      {showInstallSteps ? (
        <>
          <p>On iPhone and iPad, open ChopFit from your Home Screen to enable push notifications.</p>
          <ol>
            <li>In Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.</li>
            <li>Open the new <strong>ChopFit</strong> icon and sign in.</li>
            <li>Return to <strong>Profile</strong> and tap <strong>Enable test notifications</strong>.</li>
          </ol>
        </>
      ) : <button className="secondary" type="button" onClick={togglePush} disabled={!subscription || busy}>
        {busy ? 'Updating notifications…' : subscriptionId ? 'Disable test notifications'
          : subscription ? 'Enable test notifications' : error ? 'Notifications unavailable' : 'Loading notifications…'}
      </button>}
      {subscriptionId && (
        <>
          <p>Test subscription ID <code>{subscriptionId}</code></p>
          <button className="primary" type="button" onClick={sendTest} disabled={sending || busy}>
            {sending ? 'Sending test…' : 'Send me a test push'}
          </button>
        </>
      )}
      {status && <p role="status">{status}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );
}
