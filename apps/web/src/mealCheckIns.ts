import type { MealSlot } from '@mealprep/core';

const STORAGE_KEY = 'fitplan.meal.checkins.v1';

export function localDate(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function loadMealCheckIns(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

export function saveMealCheckIn(date: string, slot: MealSlot, name: string | null) {
  const entries = loadMealCheckIns();
  const key = `${date}:${slot}`;
  if (name === null) delete entries[key];
  else entries[key] = name;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  return entries;
}
