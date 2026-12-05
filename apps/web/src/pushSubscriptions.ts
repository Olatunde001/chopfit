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

export function loadOneSignal() {
  initialization ??= new Promise<OneSignal>((resolve, reject) => {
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
        appId: 'cbd56383-ebf1-4245-8bfa-e8e62bb47321',
        autoResubscribe: false,
        notificationClickHandlerMatch: 'origin',
        notificationClickHandlerAction: 'focus',
      })
        .then(() => resolve(sdk), reject).finally(() => window.clearTimeout(timeout));
    });
    document.head.append(script);
  });
  return initialization;
}
