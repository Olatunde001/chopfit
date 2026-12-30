/**
 * Site settings, read at runtime from `window.CHOPFIT_CONFIG` (set in index.html, so they can be
 * edited without rebuilding the app).
 *   feedbackEmail: public email address for tester feedback. Empty = copy feedback instead.
 */
export interface ChopfitConfig {
  feedbackEmail?: string;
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
  };
}
