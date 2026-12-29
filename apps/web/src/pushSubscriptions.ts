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
    const scriptUrl = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
    const existingScript = document.querySelector<HTMLScriptElement>(`script[src="${scriptUrl}"]`);
    const script = existingScript ?? document.createElement('script');
    if (!existingScript) {
      script.src = scriptUrl;
      script.async = true;
    }
    let settled = false;
    const finish = (failure?: unknown, client?: OneSignal) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      if (failure && script.dataset.loaded !== 'true') script.remove();
      if (failure) reject(failure);
      else resolve(client!);
    };
    const timeout = window.setTimeout(() => finish(new Error('OneSignal setup timed out after 30 seconds.')), 30_000);
    script.onload = () => { script.dataset.loaded = 'true'; };
    script.onerror = () => {
      finish(new Error('OneSignal failed to load.'));
    };
    window.OneSignalDeferred ??= [];
    const initialize = (sdk: OneSignal) => {
      if (settled) return;
      sdk.init({
        appId,
        autoResubscribe: false,
        notificationClickHandlerMatch: 'origin',
        notificationClickHandlerAction: 'focus',
      })
        .then(() => finish(undefined, sdk), finish);
    };
    window.OneSignalDeferred.push(initialize);
    if (!existingScript) {
      document.head.append(script);
    }
  });
}
