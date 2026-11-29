/**
 * Site settings, read at runtime from `window.CHOPFIT_CONFIG` (set in index.html, so they can be
 * edited without rebuilding the app).
 *   feedbackWhatsapp: digits only with country code, e.g. 2348012345678. Empty = copy feedback instead.
 *   supabaseUrl / supabaseAnonKey: from Supabase (Project Settings > API). The anon key is meant to be
 *   public; data is protected by the row-level security rules in supabase/setup.sql. Empty = no accounts.
 */
export interface ChopfitConfig {
  feedbackWhatsapp?: string;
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
    feedbackWhatsapp: (c.feedbackWhatsapp ?? '').replace(/\D/g, ''),
    supabaseUrl: (c.supabaseUrl ?? '').trim().replace(/\/+$/, ''),
    supabaseAnonKey: (c.supabaseAnonKey ?? '').trim(),
  };
}

export const cloudConfigured = (): boolean => {
  const c = getConfig();
  return c.supabaseUrl.startsWith('https://') || c.supabaseUrl.startsWith('http://') ? c.supabaseAnonKey !== '' : false;
};
