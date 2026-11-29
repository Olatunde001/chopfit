import { useState } from 'react';

type Theme = 'system' | 'light' | 'dark';

export function Appearance() {
  const [theme, setTheme] = useState<Theme>(() => {
    const current = document.documentElement.dataset.theme;
    return current === 'light' || current === 'dark' ? current : 'system';
  });
  const [storageError, setStorageError] = useState(false);

  function changeTheme(next: Theme) {
    const root = document.documentElement;
    if (next === 'system') delete root.dataset.theme;
    else root.dataset.theme = next;
    setTheme(next);
    try {
      localStorage.setItem('chopfit.theme', next);
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

  return (
    <section className="card">
      <h2>Appearance</h2>
      <label htmlFor="appearance-theme">Theme</label>
      <select id="appearance-theme" value={theme} onChange={(event) => changeTheme(event.target.value as Theme)}>
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
      <p className="hint">System follows your device’s light or dark setting.</p>
      {storageError && <p role="status" className="hint">This browser couldn’t save your choice for next time.</p>}
    </section>
  );
}
