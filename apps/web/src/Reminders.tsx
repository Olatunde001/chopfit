import { useEffect, useState } from 'react';
import { loadOneSignal, needsHomeScreenForPush, publishReminderPreference, type PushSubscription } from './pushSubscriptions.ts';

type Schedule = { ready: boolean; enabled: boolean; canAttach?: boolean; subscriptionId: string | null };
type PushSdk = Awaited<ReturnType<typeof loadOneSignal>>;
type PushDiagnostic = { subscriptionId: string; onesignalId: string };

function startupFailureMessage(failure: unknown): string {
  const name = failure instanceof Error ? failure.name : 'Error';
  const message = failure instanceof Error ? failure.message : 'Unknown OneSignal startup error.';
  const safeMessage = message
    .replace(/\b(token|authorization|api[ _-]?key)\b\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 180);
  return `Notifications could not start (${name}${safeMessage ? `: ${safeMessage}` : ''}).`;
}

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

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function waitForPushSubscription(push: PushSubscription, onesignalId: () => string | undefined) {
  const read = () => {
    const subscriptionId = push.id;
    const token = push.token;
    const userId = onesignalId();
    if (!push.optedIn || !subscriptionId || !token || !uuid.test(subscriptionId) || !userId || !uuid.test(userId)) return;
    return { subscriptionId, token, onesignalId: userId };
  };
  const ready = read();
  if (ready) return ready;

  return new Promise<{ subscriptionId: string; token: string; onesignalId: string }>((resolve, reject) => {
    let timeout: number;
    let poll: number | undefined;
    const finish = () => {
      window.clearTimeout(timeout);
      if (poll !== undefined) window.clearInterval(poll);
      push.removeEventListener('change', check);
    };
    const check = () => {
      const subscription = read();
      if (!subscription) return;
      finish();
      resolve(subscription);
    };
    timeout = window.setTimeout(() => {
      finish();
      reject(new Error('OneSignal has not finished syncing this device. Try notification setup again in a moment.'));
    }, 20_000);
    push.addEventListener('change', check);
    // The OneSignal user ID can arrive after the subscription change event.
    poll = window.setInterval(check, 250);
    check();
  });
}

export function Reminders() {
  const needsHomeScreen = needsHomeScreenForPush();
  const [sdk, setSdk] = useState<PushSdk>();
  const [subscriptionId, setSubscriptionId] = useState<string | null>(null);
  const [schedule, setSchedule] = useState<Schedule>();
  const [attempt, setAttempt] = useState(0);
  const [sdkAttempt, setSdkAttempt] = useState(0);
  const [optOutPending, setOptOutPending] = useState(false);
  const [pushDiagnostic, setPushDiagnostic] = useState<PushDiagnostic>();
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
    if (needsHomeScreen || !schedule?.enabled || !schedule.subscriptionId) return;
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
    }).catch((failure: unknown) => {
      if (active) {
        const message = startupFailureMessage(failure);
        console.error('ChopFit OneSignal initialization failed', message);
        setError(message);
      }
    });
    return () => {
      active = false;
      cleanup?.();
    };
  }, [needsHomeScreen, schedule?.enabled, schedule?.subscriptionId, sdkAttempt]);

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
    if (!schedule?.ready || schedule.canAttach === false || busy) return;
    setBusy(true);
    setError('');
    let serverPaused = false;
    try {
      if (optOutPending || (schedule.enabled && schedule.subscriptionId)) {
        if (!optOutPending) {
          const disabled = await reminderRequest({ action: 'disable' });
          setSchedule(disabled);
          publishReminderPreference(false);
          serverPaused = true;
          setOptOutPending(true);
        }
        const client = sdk ?? await loadOneSignal();
        const push = client.User.PushSubscription;
        if (push.optedIn) await push.optOut();
        setSubscriptionId(null);
        setSdk(undefined);
        setOptOutPending(false);
      } else {
        const client = sdk ?? await loadOneSignal();
        setSdk(() => client);
        if (!client.Notifications.isPushSupported()) {
          throw new Error('Push notifications are unavailable in this browser.');
        }
        const push = client.User.PushSubscription;
        if (window.Notification?.permission === 'denied') {
          throw new Error('Allow ChopFit notifications in your device settings, then try again.');
        }
        if (!push.optedIn) await push.optIn();
        const subscription = await waitForPushSubscription(push, () => client.User.onesignalId);
        setSubscriptionId(subscription.subscriptionId);
        setPushDiagnostic({ subscriptionId: subscription.subscriptionId, onesignalId: subscription.onesignalId });
        const enabled = await reminderRequest({
          action: 'enable', ...subscription,
        });
        setSchedule(enabled);
        setPushDiagnostic(undefined);
        publishReminderPreference(enabled.enabled);
      }
    } catch (failure) {
      setError(serverPaused || optOutPending
        ? 'Inactivity reminders are paused, but this device could not unsubscribe from OneSignal. You will not receive ChopFit inactivity reminders; try again to finish turning notifications off.'
        : failure instanceof Error ? failure.message : 'Could not update reminders.');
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
          disabled={busy}>
          {busy ? (optOutPending || (schedule.enabled && schedule.subscriptionId) ? 'Turning reminders off…' : 'Starting notifications…') : optOutPending
            ? 'Finish turning notifications off' : schedule.enabled && schedule.subscriptionId
            ? 'Pause inactivity reminders' : schedule.enabled ? 'Allow notifications' : 'Resume inactivity reminders'}
        </button>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {error && pushDiagnostic && (
        <details className="hint">
          <summary>OneSignal diagnostic IDs</summary>
          <p>Subscription ID: {pushDiagnostic.subscriptionId}<br />OneSignal ID: {pushDiagnostic.onesignalId}</p>
        </details>
      )}
      {error && schedule?.ready && !sdk && !needsHomeScreen && (
        <button className="secondary" type="button" onClick={() => {
          setError('');
          setSdkAttempt((value) => value + 1);
        }}>Retry notification setup</button>
      )}
    </section>
  );
}
