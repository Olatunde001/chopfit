import { useState } from 'react';
import { localDate } from './mealCheckIns.ts';

const BACKUP_KEYS = new Set([
  'fitplan.profile.v1',
  'fitplan.weights.v1',
  'fitplan.meal.checkins.v1',
  'fitplan.workout.settings.v1',
  'fitplan.workout.done.v1',
  'fitplan.oil.v1',
  'fitplan.shopping.ticked.v1',
]);

export function GuestData() {
  const [status, setStatus] = useState('');

  function download() {
    try {
      const data: Record<string, string> = {};
      for (const key of Object.keys(localStorage)) {
        if (BACKUP_KEYS.has(key) || key.startsWith('fitplan.menu.v1:') || key.startsWith('fitplan.shopping.ticked.v1:')) {
          const value = localStorage.getItem(key);
          if (value !== null) data[key] = value;
        }
      }
      if (Object.keys(data).length === 0) {
        setStatus('Create a plan or log an activity before downloading your data.');
        return;
      }
      const date = localDate();
      const file = new Blob([JSON.stringify({ version: 1, exportedOn: date, data }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = `chopfit-data-${date}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus('Your download is ready. Keep the file private because it may contain weigh-ins and other personal details.');
    } catch {
      setStatus('Could not download your data from this browser.');
    }
  }

  return (
    <section className="card" id="your-data">
      <h2>Your data</h2>
      <p className="hint">Guest mode saves your plan and activity in this browser. Download a copy to keep separately.</p>
      <button className="secondary" type="button" onClick={download}>Download my data</button>
      {status && <p className="hint" role="status">{status}</p>}
    </section>
  );
}
