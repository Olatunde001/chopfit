export interface PushSubscription {
  id: string | null;
  token: string | null;
  optedIn: boolean;
  optIn(): Promise<void>;
  optOut(): Promise<void>;
  addEventListener(event: 'change', listener: () => void): void;
  removeEventListener(event: 'change', listener: () => void): void;
}

interface PushClick {
  notification?: { additionalData?: { chopfitDestination?: unknown } };
}

export function needsHomeScreenForPush() {
  const isAppleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return isAppleMobile && !isStandalone;
}

interface OneSignal {
  init(options: {
    appId: string;
    autoResubscribe: boolean;
    notificationClickHandlerMatch: 'origin';
    notificationClickHandlerAction: 'focus';
  }): Promise<void>;
  Notifications: {
    isPushSupported(): boolean;
    addEventListener(event: 'click', listener: (event: PushClick) => void): void;
    removeEventListener(event: 'click', listener: (event: PushClick) => void): void;
  };
  User: { PushSubscription: PushSubscription; onesignalId: string | undefined };
}

declare global {
  interface Window {
    OneSignalDeferred?: Array<(sdk: OneSignal) => void>;
  }
}

let initialization: Promise<OneSignal> | undefined;

export const REMINDER_PREFERENCE_CHANGED = 'chopfit:reminder-preference-changed';

export function publishReminderPreference(enabled: boolean) {
  window.dispatchEvent(new CustomEvent(REMINDER_PREFERENCE_CHANGED, { detail: { enabled } }));
}

export function loadOneSignal() {
  if (!initialization) {
    initialization = fetch('/api/account?pushConfig=1').then(async (response) => {
      if (!response.ok) throw new Error(`Could not load notification settings (HTTP ${response.status}).`);
      const { appId } = await response.json();
      if (!appId) throw new Error('Notifications are still being set up for this address.');
      return initializeSdk(appId);
    }).catch((failure: unknown) => {
      // A failed first load must not permanently poison retries for this page session.
      initialization = undefined;
      throw failure;
    });
  }
  return initialization;
}

function initializeSdk(appId: string) {
  return new Promise<OneSignal>((resolve, reject) => {
    if (!('serviceWorker' in navigator)) {
      reject(new Error('Service workers are unavailable.'));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
    script.async = true;
    const timeout = window.setTimeout(() => reject(new Error('OneSignal setup timed out.')), 10_000);
    script.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error('OneSignal failed to load.'));
    };
    window.OneSignalDeferred ??= [];
    window.OneSignalDeferred.push((sdk) => {
      sdk.init({
        appId,
        autoResubscribe: false,
        notificationClickHandlerMatch: 'origin',
        notificationClickHandlerAction: 'focus',
      })
        .then(() => resolve(sdk), reject).finally(() => window.clearTimeout(timeout));
    });
    document.head.append(script);
  });
}
