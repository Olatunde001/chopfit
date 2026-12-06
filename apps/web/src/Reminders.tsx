import { useEffect, useState } from 'react';
import { loadOneSignal, needsHomeScreenForPush } from './pushSubscriptions.ts';

type Schedule = { ready: boolean; enabled: boolean; canAttach?: boolean; subscriptionId: string | null };
type PushSdk = Awaited<ReturnType<typeof loadOneSignal>>;

async function reminderRequest(body?: object, signal?: AbortSignal): Promise<Schedule> {
  const response = await fetch('/api/account?reminderPilot=1', {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error ?? 'Could not update reminders. Try again.');
  return result;
}

export function Reminders() {
  const needsHomeScreen = needsHomeScreenForPush();
  const [sdk, setSdk] = useState<PushSdk>();
  const [subscriptionId, setSubscriptionId] = useState<string | null>(null);
  const [schedule, setSchedule] = useState<Schedule>();
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    reminderRequest(undefined, controller.signal).then(setSchedule).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (needsHomeScreen) return;
    let active = true;
    let cleanup: (() => void) | undefined;
    loadOneSignal().then((client) => {
      if (!active) return;
      if (!client.Notifications.isPushSupported()) {
        setError('Push notifications are unavailable in this browser.');
        return;
      }
      const push = client.User.PushSubscription;
      const update = () => setSubscriptionId(push.optedIn && push.token ? push.id : null);
      push.addEventListener('change', update);
      cleanup = () => push.removeEventListener('change', update);
      // OneSignal exposes a class. Store it without letting React call it as a state updater.
      setSdk(() => client);
      update();
    }).catch(() => {
      if (active) setError('Notifications could not start on this address.');
    });
    return () => {
      active = false;
      cleanup?.();
    };
  }, [needsHomeScreen]);

  useEffect(() => {
    if (!schedule?.ready || !schedule.enabled || schedule.canAttach === false || !sdk || !subscriptionId || schedule.subscriptionId === subscriptionId || busy) return;
    const controller = new AbortController();
    reminderRequest({
      action: 'attach',
      subscriptionId,
      token: sdk.User.PushSubscription.token,
      onesignalId: sdk.User.onesignalId,
    }, controller.signal).then(setSchedule).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [schedule, sdk, subscriptionId, busy]);

  async function changeReminders() {
    if (!schedule || busy) return;
    setBusy(true);
    setError('');
    try {
      if (schedule.enabled && schedule.subscriptionId) {
        setSchedule(await reminderRequest({ action: 'disable' }));
      } else if (sdk) {
        const push = sdk.User.PushSubscription;
        if (!push.optedIn) await push.optIn();
        if (window.Notification?.permission === 'denied') {
          throw new Error('Allow ChopFit notifications in your device settings, then try again.');
        }
        if (!push.optedIn || !push.id || !push.token || !sdk.User.onesignalId) {
          throw new Error('Allow notifications when prompted. If you already allowed them, try again in a moment.');
        }
        setSchedule(await reminderRequest({
          action: 'enable', subscriptionId: push.id, token: push.token, onesignalId: sdk.User.onesignalId,
        }));
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not update reminders.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>Inactivity reminders</h2>
      <p className="hint">Get a reminder after 2, 5, 7, 14, and 28 days away. Opening ChopFit resets the schedule.</p>
      {needsHomeScreen && <p>On iPhone and iPad, use Safari’s <strong>Add to Home Screen</strong>, then open ChopFit from its icon to allow notifications.</p>}
      {!schedule && !error && <p role="status">Loading reminders…</p>}
      {!schedule && error && <button className="secondary" type="button" onClick={() => {
        setError('');
        setAttempt((value) => value + 1);
      }}>Retry loading reminders</button>}
      {schedule && !schedule.ready && <p className="hint">Inactivity reminders are temporarily unavailable.</p>}
      {schedule?.ready && schedule.canAttach === false && <p className="hint">Manage reminders on www.chopfit.com.ng.</p>}
      {schedule?.ready && schedule.canAttach !== false && (
        <button className="secondary" type="button" onClick={changeReminders}
          disabled={busy || (!schedule.subscriptionId && !sdk)}>
          {busy ? 'Updating reminders…' : schedule.enabled && schedule.subscriptionId
            ? 'Pause inactivity reminders' : schedule.enabled ? 'Allow notifications' : 'Resume inactivity reminders'}
        </button>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
