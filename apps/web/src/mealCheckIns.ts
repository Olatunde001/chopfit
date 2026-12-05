import { appStorage } from './deviceData.ts';
import type { MealSlot } from '@mealprep/core';

const STORAGE_KEY = 'fitplan.meal.checkins.v1';

export function localDate(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export interface MealCheckIn {
  name: string;
  portion?: string;
  kcal?: number;
  suggestion?: { templateId: string; multiplier: string };
  libraryPortion?: { foodId: string; grams: number };
}

export function loadMealCheckIns(): Record<string, MealCheckIn> {
  try {
    const stored = JSON.parse(appStorage.getItem(STORAGE_KEY) ?? '{}') ?? {};
    const entries: Record<string, MealCheckIn> = {};
    for (const [key, value] of Object.entries(stored)) {
      if (typeof value === 'string') entries[key] = { name: value };
      else if (value && typeof value === 'object' && 'name' in value && typeof value.name === 'string') {
        entries[key] = value as MealCheckIn;
      }
    }
    return entries;
  } catch {
    return {};
  }
}

export function saveMealCheckIn(date: string, slot: MealSlot, meal: MealCheckIn | null) {
  const entries = loadMealCheckIns();
  const key = `${date}:${slot}`;
  if (meal === null) delete entries[key];
  else entries[key] = meal;
  appStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  return entries;
}
