import { formatCalories } from './calories.ts';
import { appStorage } from './deviceData.ts';
import type { MealMacros, MealSlot } from '@mealprep/core';

const STORAGE_KEY = 'fitplan.meal.checkins.v1';

export interface MealCheckIn {
  name: string;
  portion?: string;
  kcal?: number;
  /** Reviewed whole-meal macros, when available for every item. */
  macros?: MealMacros;
  suggestion?: { templateId: string; multiplier: string };
  libraryPortion?: { foodId: string; grams: number };
}

export function formatMealPortion(portion: string): string {
  return portion.replace(/(Photo estimate: )(\d+)–(\d+) kcal$/, (_, prefix: string, low: string, high: string) =>
    `${prefix}${formatCalories(Number(low))}–${formatCalories(Number(high))} kcal`);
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
