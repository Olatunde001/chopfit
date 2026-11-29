/**
 * Site settings, read at runtime from `window.CHOPFIT_CONFIG` (set in index.html, so they can be
 * edited without rebuilding the app).
 *   feedbackEmail: public email address for tester feedback. Empty = copy feedback instead.
 *   supabaseUrl / supabaseAnonKey: from Supabase (Project Settings > API). The anon key is meant to be
 *   public; data is protected by the row-level security rules in supabase/setup.sql. Empty = no accounts.
 */
export interface ChopfitConfig {
  feedbackEmail?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

declare global {
  interface Window {
    CHOPFIT_CONFIG?: ChopfitConfig;
  }
}

export const APP_VERSION = '0.3-beta';

export function getConfig(): Required<ChopfitConfig> {
  const c = (typeof window !== 'undefined' && window.CHOPFIT_CONFIG) || {};
  return {
    feedbackEmail: (c.feedbackEmail ?? '').trim(),
    supabaseUrl: (c.supabaseUrl ?? '').trim().replace(/\/+$/, ''),
    supabaseAnonKey: (c.supabaseAnonKey ?? '').trim(),
  };
}

export const cloudConfigured = (): boolean => {
  const c = getConfig();
  return c.supabaseUrl.startsWith('https://') || c.supabaseUrl.startsWith('http://') ? c.supabaseAnonKey !== '' : false;
};
