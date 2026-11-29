import { useState } from 'react';
import { localDate } from './mealCheckIns.ts';

import { currentDeviceData } from './deviceData.ts';

export function GuestData({ signedIn = false }: { signedIn?: boolean }) {
  const [status, setStatus] = useState('');

  function download() {
    try {
      const data = currentDeviceData();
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
      <p className="hint">{signedIn ? 'Download a copy of your account data.' : 'Guest mode saves your plan and activity in this browser. Download a copy to keep separately.'}</p>
      <button className="secondary" type="button" onClick={download}>Download my data</button>
      {status && <p className="hint" role="status">{status}</p>}
    </section>
  );
}
