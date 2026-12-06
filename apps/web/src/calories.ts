const calories = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 0 });

export function formatCalories(kcal: number): string {
  return calories.format(kcal);
}

export const WORKOUT_CALORIE_NOTE =
  'Your calorie target uses your usual activity level. Workout burn is tracked separately and does not add calories to your target.';
