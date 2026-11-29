const DATA_KEYS = new Set([
  'fitplan.profile.v1',
  'fitplan.weights.v1',
  'fitplan.meal.checkins.v1',
  'fitplan.workout.settings.v1',
  'fitplan.workout.done.v1',
  'fitplan.oil.v1',
  'fitplan.shopping.ticked.v1',
]);

export function readDeviceData(storage: Storage): Record<string, string> {
  const data: Record<string, string> = {};
  for (const key of Object.keys(storage)) {
    if (DATA_KEYS.has(key) || key.startsWith('fitplan.menu.v1:') || key.startsWith('fitplan.shopping.ticked.v1:')) {
      const value = storage.getItem(key);
      if (value !== null) data[key] = value;
    }
  }
  return data;
}

let accountData: Record<string, string> | null = null;
let onAccountChange: (() => void) | undefined;

export function useAccountData(data: Record<string, string> | null, onChange?: () => void) {
  accountData = data;
  onAccountChange = onChange;
}

export function currentDeviceData(): Record<string, string> {
  return accountData ? { ...accountData } : readDeviceData(localStorage);
}

export const appStorage = {
  getItem(key: string) {
    return accountData ? accountData[key] ?? null : localStorage.getItem(key);
  },
  setItem(key: string, value: string) {
    if (!accountData) {
      localStorage.setItem(key, value);
      return;
    }
    if (accountData[key] !== value) {
      accountData[key] = value;
      onAccountChange?.();
    }
  },
};
