import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createAuthClient } from '@neon/neon-js/auth';
import { App } from './App.tsx';
import { appStorage, currentDeviceData, readDeviceData, useAccountData } from './deviceData.ts';

type Client = ReturnType<typeof createAuthClient>;
type Session = { session: { token: string }; user: { id: string; email: string } };
type Snapshot = { revision: number; data: Record<string, string> };

async function accountRequest(token: string, snapshot?: Snapshot) {
  const response = await fetch('/api/account', {
    method: snapshot ? 'PUT' : 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(snapshot ? { 'Content-Type': 'application/json' } : {}) },
    body: snapshot ? JSON.stringify(snapshot) : undefined,
  });
  if (!response.ok) {
    throw new Error(response.status === 409
      ? 'Another device changed your account. Download a copy of your unsaved changes, then reload to use the saved account data.'
      : 'Could not access account data. Please try again.');
  }
  return response.json();
}

export function AccountApp() {
  const [client, setClient] = useState<Client>();
  const [user, setUser] = useState<Session['user']>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signup, setSignup] = useState(false);
  const [offerImport, setOfferImport] = useState(false);
  const [importVersion, setImportVersion] = useState(0);
  const sync = useRef({ revision: 0, dirty: false, pending: null as Promise<boolean> | null, timer: undefined as number | undefined });

  function save(auth: Client, expectedId: string): Promise<boolean> {
    const state = sync.current;
    if (state.pending) return state.pending;
    if (!state.dirty) return Promise.resolve(true);
    state.dirty = false;
    const data = currentDeviceData();
    state.pending = (async () => {
      setNote('Saving account data…');
      try {
        const { data: session } = await auth.getSession();
        if (!session || session.user.id !== expectedId) throw new Error('Your session expired. Download a copy of any unsaved changes, then sign in again.');
        const result = await accountRequest(session.session.token, { revision: state.revision, data });
        state.revision = result.revision;
        setNote('Saved to your account.');
        return true;
      } catch (error) {
        state.dirty = true;
        setNote(error instanceof Error ? error.message : 'Could not save account data.');
        return false;
      } finally {
        state.pending = null;
      }
    })();
    return state.pending;
  }

  async function loadAccount(auth: Client, session: Session) {
    const snapshot: Snapshot = await accountRequest(session.session.token);
    const state = sync.current;
    state.revision = snapshot.revision;
    state.dirty = false;
    useAccountData(snapshot.data, () => {
      state.dirty = true;
      setOfferImport(false);
      window.clearTimeout(state.timer);
      state.timer = window.setTimeout(async () => {
        if (await save(auth, session.user.id) && state.dirty) await save(auth, session.user.id);
      }, 600);
    });
    setUser(session.user);
    setOfferImport(snapshot.revision === 0 && Object.keys(readDeviceData(localStorage)).length > 0);
  }

  useEffect(() => {
    async function start() {
      try {
        const response = await fetch('/api/account?config=1');
        if (!response.ok) return;
        const config = await response.json();
        if (!config.authUrl) return;
        const auth = createAuthClient(config.authUrl);
        setClient(auth);
        const { data } = await auth.getSession();
        if (data?.session && data.user) await loadAccount(auth, data);
      } catch {
        setNote('Could not load your account. Guest mode is available.');
      } finally {
        setLoading(false);
      }
    }
    void start();
  }, []);

  useEffect(() => {
    if (!user) return;
    function warnIfUnsaved(event: BeforeUnloadEvent) {
      if (sync.current.dirty || sync.current.pending) event.preventDefault();
    }
    window.addEventListener('beforeunload', warnIfUnsaved);
    return () => window.removeEventListener('beforeunload', warnIfUnsaved);
  }, [user]);

  async function authenticate(event: FormEvent) {
    event.preventDefault();
    if (!client) return;
    setBusy(true);
    setNote('');
    try {
      const result = signup
        ? await client.signUp.email({ name: name.trim(), email: email.trim(), password, callbackURL: window.location.origin })
        : await client.signIn.email({ email: email.trim(), password });
      if (result.error) throw new Error(result.error.message ?? 'Sign-in failed.');
      setPassword('');
      const { data } = await client.getSession();
      if (data?.session && data.user) await loadAccount(client, data);
      else setNote('Check your email for verification instructions, then sign in.');
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!client || !user) return;
    setBusy(true);
    try {
      if (!await save(client, user.id) || (sync.current.dirty && !await save(client, user.id))) return;
      const result = await client.signOut();
      if (result.error) throw new Error('Could not sign out. Please try again.');
      useAccountData(null);
      setUser(undefined);
      setOfferImport(false);
      setNote('');
    } catch {
      setNote('Could not sign out. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="app" role="status">Loading ChopFit…</div>;

  const account = client && (
    <section className="card" id="account">
      <h2>{user ? 'Your account' : signup ? 'Create an account' : 'Sign in to ChopFit'}</h2>
      {user ? (
        <>
          <p>Signed in as {user.email}</p>
          {offerImport && (
            <div>
              <p>Copy the plan and activity saved in this browser to your new account?</p>
              <button type="button" className="secondary" onClick={() => {
                for (const [key, value] of Object.entries(readDeviceData(localStorage))) {
                  // Copy only after the user chooses to import.
                  appStorage.setItem(key, value);
                }
                setOfferImport(false);
                setImportVersion((value) => value + 1);
              }}>Import guest data</button>
              <button type="button" className="secondary" onClick={() => setOfferImport(false)}>Skip import</button>
            </div>
          )}
          <button type="button" className="secondary" disabled={busy} onClick={() => void save(client, user.id)}>Sync now</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => void signOut()}>Sign out</button>
        </>
      ) : (
        <form onSubmit={authenticate}>
          {signup && <label>Name<input value={name} autoComplete="name" required onChange={(event) => setName(event.target.value)} /></label>}
          <label>Email<input type="email" value={email} autoComplete="email" required onChange={(event) => setEmail(event.target.value)} /></label>
          <label>Password<input type="password" value={password} minLength={8} autoComplete={signup ? 'new-password' : 'current-password'} required onChange={(event) => setPassword(event.target.value)} /></label>
          <button className="primary" disabled={busy}>{signup ? 'Create account' : 'Sign in'}</button>
          <button className="secondary" type="button" disabled={busy} onClick={() => { setSignup(!signup); setNote(''); }}>
            {signup ? 'I already have an account' : 'Create an account'}
          </button>
        </form>
      )}
      {note && <p role="status">{note}</p>}
    </section>
  );

  return <App key={`${user?.id ?? 'guest'}:${importVersion}`} account={account} signedIn={Boolean(user)} />;
}
