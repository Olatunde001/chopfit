import { cloudConfigured, getConfig } from './config.ts';

// A small Supabase client (auth + REST) written against the public HTTP API, so the app needs no extra packages.

export interface Session {
  accessToken: string;
  refreshToken: string;
  /** Unix seconds. */
  expiresAt: number;
  userId: string;
  email: string;
}

const SESSION_KEY = 'fitplan.session.v1';
export const SYNC_USER_KEY = 'fitplan.sync.user.v1';

type Listener = () => void;
const listeners = new Set<Listener>();
let current: Session | null = readStored();

function readStored(): Session | null {
  try {
    const raw = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null');
    if (raw && typeof raw.accessToken === 'string' && typeof raw.refreshToken === 'string' && typeof raw.userId === 'string') {
      return raw as Session;
    }
  } catch {
    /* no stored session */
  }
  return null;
}

function setSession(s: Session | null): void {
  current = s;
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* the session then lasts until the tab closes */
  }
  listeners.forEach((l) => l());
}

export const subscribe = (l: Listener) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const getSession = (): Session | null => current;

export class CloudError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function friendly(status: number, body: unknown): string {
  const b = (body ?? {}) as Record<string, unknown>;
  const raw = String(b.error_description ?? b.msg ?? b.message ?? b.error ?? '');
  const lower = raw.toLowerCase();
  if (lower.includes('invalid login')) return 'That email and password do not match.';
  if (lower.includes('already registered') || lower.includes('already been registered')) return 'This email already has an account. Sign in instead.';
  if (lower.includes('password') && lower.includes('characters')) return 'Use a password with at least 6 characters.';
  if (lower.includes('email not confirmed')) return 'Confirm your email first: open the link we sent you, then sign in.';
  if (lower.includes('rate limit') || status === 429) return 'Too many attempts. Wait a minute and try again.';
  if (lower.includes('valid email') || lower.includes('invalid email')) return 'Enter a valid email address.';
  return raw || 'Something went wrong. Check your connection and try again.';
}

async function call(path: string, init: RequestInit & { token?: string | null } = {}): Promise<unknown> {
  const cfg = getConfig();
  const headers: Record<string, string> = {
    apikey: cfg.supabaseAnonKey,
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  headers.Authorization = `Bearer ${init.token ?? cfg.supabaseAnonKey}`;
  let res: Response;
  try {
    res = await fetch(`${cfg.supabaseUrl}${path}`, { ...init, headers });
  } catch {
    throw new CloudError('Could not reach the server. Check your connection.', 0);
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) throw new CloudError(friendly(res.status, body), res.status);
  return body;
}

function toSession(body: unknown): Session | null {
  const b = body as { access_token?: string; refresh_token?: string; expires_at?: number; expires_in?: number; user?: { id?: string; email?: string } } | null;
  if (!b?.access_token || !b.refresh_token || !b.user?.id) return null;
  const expiresAt = b.expires_at ?? Math.floor(Date.now() / 1000) + (b.expires_in ?? 3600);
  return { accessToken: b.access_token, refreshToken: b.refresh_token, expiresAt, userId: b.user.id, email: b.user.email ?? '' };
}

export type SignUpResult = 'signed_in' | 'confirm_email';

export async function signUp(email: string, password: string): Promise<SignUpResult> {
  const body = await call('/auth/v1/signup', { method: 'POST', body: JSON.stringify({ email, password }) });
  const s = toSession(body);
  if (s) {
    setSession(s);
    return 'signed_in';
  }
  return 'confirm_email';
}

export async function signIn(email: string, password: string): Promise<void> {
  const body = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }) });
  const s = toSession(body);
  if (!s) throw new CloudError('Sign-in failed. Try again.', 0);
  setSession(s);
}

export async function signOut(): Promise<void> {
  const s = current;
  setSession(null);
  if (s && cloudConfigured()) {
    try {
      await call('/auth/v1/logout', { method: 'POST', token: s.accessToken });
    } catch {
      /* the local session is already gone */
    }
  }
}

let refreshing: Promise<Session | null> | null = null;

async function freshSession(): Promise<Session | null> {
  const s = current;
  if (!s) return null;
  if (s.expiresAt - 60 > Math.floor(Date.now() / 1000)) return s;
  refreshing ??= (async () => {
    try {
      const body = await call('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        body: JSON.stringify({ refresh_token: s.refreshToken }),
      });
      const next = toSession(body);
      if (next) setSession(next);
      return next;
    } catch (err) {
      // A rejected refresh token means the session is over; a network error should not sign the user out.
      if (err instanceof CloudError && (err.status === 400 || err.status === 401)) setSession(null);
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Authenticated REST call to PostgREST. Throws CloudError; returns parsed JSON (or null). */
export async function rest(path: string, init: RequestInit = {}): Promise<unknown> {
  const s = await freshSession();
  if (!s) throw new CloudError('Please sign in again.', 401);
  return call(`/rest/v1/${path}`, { ...init, token: s.accessToken });
}
