import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createAuthClient } from '@neon/neon-js/auth';
import { App } from './App.tsx';
import { HeroArt } from './art.tsx';
import { appStorage, currentDeviceData, readDeviceData, useAccountData } from './deviceData.ts';

type Client = ReturnType<typeof createAuthClient>;
type Session = { session: { token: string }; user: { id: string; email: string; name?: string } };
const GUEST_SESSION_KEY = 'chopfit.guest-session';

function guestSelected(): boolean {
  try {
    return sessionStorage.getItem(GUEST_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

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
  const [verificationEmail, setVerificationEmail] = useState('');
  const [code, setCode] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [screen, setScreen] = useState<'welcome' | 'auth' | 'guest'>(() => guestSelected() ? 'guest' : 'welcome');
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
    window.scrollTo(0, 0);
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
        setClient(() => auth);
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
      if (result.error) throw result.error;
      setPassword('');
      const { data } = await client.getSession();
      if (data?.session && data.user) await loadAccount(client, data);
      else if (signup) {
        setVerificationEmail(email.trim());
      } else {
        setNote('Could not start your session. Please try signing in again.');
      }
    } catch (error) {
      const authError = error as { code?: string; message?: string } | null;
      if (authError?.code === 'EMAIL_NOT_VERIFIED' || /email (?:not verified|verification required)/i.test(authError?.message ?? '')) {
        setVerificationEmail(email.trim());
      } else {
        setNote(authError?.message || 'Could not sign in.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function verifyEmail(event: FormEvent) {
    event.preventDefault();
    if (!client || busy || !verificationEmail) return;
    setBusy(true);
    setNote('');
    try {
      const result = await client.emailOtp.verifyEmail({ email: verificationEmail, otp: code.trim() });
      if (result.error) throw new Error(result.error.message ?? 'Could not verify the code.');
      setVerificationEmail('');
      setCode('');
      setSignup(false);
      const { data } = await client.getSession();
      if (data?.session && data.user) await loadAccount(client, data);
      else setNote('Email verified. Sign in to continue.');
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not verify the code.');
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    if (!client || busy || !verificationEmail) return;
    if (Date.now() < resendAt) {
      setNote('Wait a minute before requesting another code.');
      return;
    }
    setBusy(true);
    setNote('');
    try {
      const result = await client.emailOtp.sendVerificationOtp({ email: verificationEmail, type: 'email-verification' });
      if (result.error) throw new Error(result.error.message ?? 'Could not request a new code.');
      setResendAt(Date.now() + 60_000);
      setNote('New code requested. Check your inbox and spam folder.');
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not request a new code.');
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
      setScreen('welcome');
      try {
        sessionStorage.removeItem(GUEST_SESSION_KEY);
      } catch {
        // The welcome screen still works when browser storage is unavailable.
      }
      setOfferImport(false);
      setNote('');
      window.scrollTo(0, 0);
    } catch {
      setNote('Could not sign out. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="app" role="status">Loading ChopFit…</div>;

  function enterGuest() {
    try {
      sessionStorage.setItem(GUEST_SESSION_KEY, '1');
    } catch {
      // Keep the selection for this visit when browser storage is unavailable.
    }
    setScreen('guest');
    window.scrollTo(0, 0);
  }

  function openAuth(createAccount = false) {
    setSignup(createAccount);
    setVerificationEmail('');
    setCode('');
    setResendAt(0);
    setPassword('');
    setNote('');
    setScreen('auth');
    window.scrollTo(0, 0);
  }

  const account = client && (
    <section className="card" id="account">
      <h2>{user ? 'Your account' : verificationEmail ? 'Verify your email' : signup ? 'Create an account' : 'Sign in to ChopFit'}</h2>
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
      ) : verificationEmail ? (
        <form onSubmit={verifyEmail}>
          <p>Enter the verification code for <strong>{verificationEmail}</strong>. If you received a verification link, use the link and then sign in.</p>
          <label>Verification code<input value={code} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]+" required onChange={(event) => setCode(event.target.value)} /></label>
          <button className="primary" disabled={busy}>Verify email</button>
          <button className="secondary" type="button" disabled={busy} onClick={() => void resendCode()}>Resend code</button>
          <button className="secondary" type="button" disabled={busy} onClick={() => openAuth()}>Back to sign in</button>
        </form>
      ) : (
        <form onSubmit={authenticate}>
          {signup && <label>First name<input value={name} autoComplete="given-name" required maxLength={80} onChange={(event) => setName(event.target.value)} /></label>}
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

  if (!user && screen !== 'guest') {
    return (
      <main className="app welcome">
        <header className="hero">
          <HeroArt />
          <h1>ChopFit</h1>
          <p>Nigerian meals and workouts, built around your goal.</p>
        </header>
        {screen === 'auth' && client ? (
          <>
            {account}
            <button type="button" className="secondary" onClick={() => setScreen('welcome')}>Back to welcome</button>
          </>
        ) : (
          <section className="card welcome-options">
            <h2>Welcome to ChopFit</h2>
            {client ? (
              <>
                <p>Sign in to save your plan and activity across devices.</p>
                <button type="button" className="primary" onClick={() => openAuth()}>Sign in</button>
                <button type="button" className="secondary" onClick={() => openAuth(true)}>Create an account</button>
              </>
            ) : <p>Account sign-in is unavailable right now.</p>}
            <button type="button" className="secondary" onClick={enterGuest}>Continue as guest</button>
            <p className="hint">Guest data stays in this browser.</p>
            {note && <p role="status">{note}</p>}
          </section>
        )}
      </main>
    );
  }

  const firstName = user?.name?.trim().split(/\s+/)[0];
  return (
    <App
      key={`${user?.id ?? 'guest'}:${importVersion}`}
      account={user ? account : undefined}
      signedIn={Boolean(user)}
      firstName={firstName}
      onSignIn={!user && client ? () => openAuth() : undefined}
    />
  );
}
