export interface PushSubscription {
  id: string | null;
  optedIn: boolean;
  optIn(): Promise<void>;
  optOut(): Promise<void>;
  addEventListener(event: 'change', listener: () => void): void;
  removeEventListener(event: 'change', listener: () => void): void;
}

interface OneSignal {
  init(options: {
    appId: string;
    autoResubscribe: boolean;
    notificationClickHandlerMatch: 'origin';
    notificationClickHandlerAction: 'navigate';
  }): Promise<void>;
  Notifications: { isPushSupported(): boolean };
  User: { PushSubscription: PushSubscription };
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
        notificationClickHandlerAction: 'navigate',
      })
        .then(() => resolve(sdk), reject).finally(() => window.clearTimeout(timeout));
    });
    document.head.append(script);
  });
  return initialization;
}
