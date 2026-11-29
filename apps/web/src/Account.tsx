import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { cloudConfigured } from './config.ts';
import { CloudError, getSession, signIn, signOut, signUp, subscribe } from './cloud.ts';
import { Icon } from './icons.tsx';
import { pushPrefs, syncOnStart } from './sync.ts';

type Mode = 'signin' | 'signup';

export function Account({ onSynced }: { onSynced: (reload: boolean) => void }) {
  const session = useSyncExternalStore(subscribe, getSession);
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const userId = session?.userId ?? null;

  // Sync when a session starts (including a saved session at page load), then keep settings backed up.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    syncOnStart().then((outcome) => {
      if (cancelled) return;
      if (outcome === 'offline') setInfo('Could not reach the server. Your data is safe on this device and will sync later.');
      onSynced(outcome === 'loaded_from_cloud');
    });
    const timer = window.setInterval(() => void pushPrefs().catch(() => {}), 20000);
    const onHide = () => {
      if (document.visibilityState === 'hidden') void pushPrefs().catch(() => {});
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  if (!cloudConfigured()) return null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!email.includes('@') || password.length < 6) {
      setError(password.length < 6 ? 'Use a password with at least 6 characters.' : 'Enter a valid email address.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signup') {
        const result = await signUp(email.trim(), password);
        if (result === 'confirm_email') {
          setInfo('Account created. Open the confirmation link we emailed you, then come back and sign in.');
          setMode('signin');
        }
      } else {
        await signIn(email.trim(), password);
      }
      setPassword('');
    } catch (err) {
      setError(err instanceof CloudError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (session) {
    return (
      <section className="card account">
        <h2>
          <Icon name="user" size={20} /> Your account
        </h2>
        <p>Signed in as <strong>{session.email}</strong>. Your weight log and settings are backed up and follow you to other devices.</p>
        {info && <p className="hint" role="status">{info}</p>}
        <button className="secondary" type="button" onClick={() => void signOut()}>
          Sign out
        </button>
      </section>
    );
  }

  return (
    <section className="card account">
      <h2>
        <Icon name="user" size={20} /> {mode === 'signin' ? 'Sign in to back up your data' : 'Create your account'}
      </h2>
      <p className="hint acct-intro">Without an account, your data stays only on this phone. With one, you can use ChopFit on other devices and keep your log if you change phones.</p>
      <form onSubmit={onSubmit} noValidate>
        <label htmlFor="acct-email">Email</label>
        <input id="acct-email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="acct-pass" className="fb-label">Password</label>
        <input
          id="acct-pass"
          type="password"
          autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p className="error" role="alert">{error}</p>}
        {info && <p className="hint" role="status">{info}</p>}
        <button className="primary" type="submit" disabled={busy}>
          {busy ? 'Please wait' : mode === 'signin' ? 'Sign in' : 'Create account'}
        </button>
      </form>
      <button className="link-plain" type="button" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(null); setInfo(null); }}>
        {mode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in'}
      </button>
    </section>
  );
}
