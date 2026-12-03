import { useEffect, useState } from 'react';
import { subscribeToPush } from './pushSubscriptions.ts';

const STORAGE_KEY = 'chopfit.reminders.v1';

interface ReminderPrefs {
  pushEnabled: boolean;
  inactivityEnabled: boolean;
  lastOpened: string;
}

function loadPrefs(): ReminderPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { pushEnabled: false, inactivityEnabled: true, lastOpened: new Date().toISOString() };
    return { pushEnabled: false, inactivityEnabled: true, lastOpened: new Date().toISOString(), ...JSON.parse(raw) };
  } catch {
    return { pushEnabled: false, inactivityEnabled: true, lastOpened: new Date().toISOString() };
  }
}

export function Reminders() {
  const [prefs, setPrefs] = useState<ReminderPrefs>(loadPrefs);

  useEffect(() => {
    const next = { ...prefs, lastOpened: new Date().toISOString() };
    setPrefs(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }, []);

  async function enablePush() {
    if (!('Notification' in window)) return;
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      await subscribeToPush();
    }
    setPrefs((current) => {
      const next = { ...current, pushEnabled: permission === 'granted' };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }

  return (
    <section className="card">
      <h2>Reminders</h2>
      <label>
        <input
          type="checkbox"
          checked={prefs.inactivityEnabled}
          onChange={(event) => {
            const next = { ...prefs, inactivityEnabled: event.target.checked };
            setPrefs(next);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          }}
        />
        Remind me after 2, 5, or 7 days of inactivity
      </label>
      <button type="button" onClick={enablePush}>
        {prefs.pushEnabled ? 'Push enabled' : 'Enable push notifications'}
      </button>
      <p className="muted">
        You can turn reminders off at any time. Closed-app push delivery requires the backend subscription step.
      </p>
    </section>
  );
}
