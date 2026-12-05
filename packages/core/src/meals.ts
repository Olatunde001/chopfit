import { getFood, kcalForGrams } from './foods.ts';
import type { OilLevel } from './recipes.ts';

export type MealSlot = 'breakfast' | 'lunch' | 'snack' | 'dinner';

export interface Component {
  foodId: string;
  /** Number of portions at scale 1. */
  count: number;
  /** Index into the food's portions; defaults to 0. */
  portionIndex?: number;
  /** Scalable components grow or shrink together so the meal can hit its calorie target. */
  scalable?: boolean;
}

export interface MealTemplate {
  id: string;
  name: string;
  slots: readonly MealSlot[];
  components: readonly Component[];
}

const c = (foodId: string, count: number, scalable = false, portionIndex = 0): Component => ({
  foodId,
  count,
  scalable,
  portionIndex,
});

const MAIN: MealSlot[] = ['lunch', 'dinner'];

export const TEMPLATES: readonly MealTemplate[] = [
  // Breakfast
  { id: 'pap_moimoi', name: 'Pap with moi moi', slots: ['breakfast'], components: [c('pap_ogi', 1, true), c('moi_moi', 1, true)] },
  { id: 'akara_pap', name: 'Akara with pap', slots: ['breakfast'], components: [c('akara', 4, true), c('pap_ogi', 1, true)] },
  { id: 'yam_eggs', name: 'Boiled yam with eggs', slots: ['breakfast'], components: [c('boiled_yam', 1, true), c('boiled_egg', 2)] },
  { id: 'bread_eggs_fruit', name: 'Bread, eggs and pawpaw', slots: ['breakfast'], components: [c('bread', 4, true), c('boiled_egg', 2), c('pawpaw', 1)] },
  { id: 'plantain_eggs', name: 'Boiled plantain with eggs', slots: ['breakfast'], components: [c('boiled_plantain', 1, true), c('boiled_egg', 2)] },

  // Lunch and dinner: swallows
  { id: 'eba_egusi', name: 'Eba with egusi soup', slots: MAIN, components: [c('eba', 1, true), c('egusi_soup', 1, true)] },
  { id: 'pounded_efo', name: 'Pounded yam with efo riro', slots: MAIN, components: [c('pounded_yam', 1, true), c('efo_riro', 1, true)] },
  { id: 'amala_okra', name: 'Amala with okra soup', slots: MAIN, components: [c('amala', 1, true), c('okra_soup', 1, true)] },
  { id: 'fufu_ogbono', name: 'Fufu with ogbono soup', slots: MAIN, components: [c('fufu', 1, true), c('ogbono_soup', 1, true)] },
  { id: 'eba_okra', name: 'Eba with okra soup', slots: MAIN, components: [c('eba', 1, true), c('okra_soup', 1, true)] },
  { id: 'pounded_egusi', name: 'Pounded yam with egusi soup', slots: MAIN, components: [c('pounded_yam', 1, true), c('egusi_soup', 1, true)] },

  // Lunch and dinner: rice
  { id: 'jollof_chicken', name: 'Jollof rice with grilled chicken and dodo', slots: MAIN, components: [c('jollof_rice', 1, true), c('grilled_chicken', 1), c('fried_plantain', 0.5)] },
  { id: 'fried_rice_fish', name: 'Fried rice with grilled fish', slots: MAIN, components: [c('fried_rice', 1, true), c('grilled_fish', 1)] },
  { id: 'ofada_rice', name: 'White rice with ofada stew and fish', slots: MAIN, components: [c('white_rice', 1, true, 1), c('ofada_stew', 1), c('grilled_fish', 1)] },
  { id: 'jollof_fish_plantain', name: 'Jollof rice with fried fish and boiled plantain', slots: MAIN, components: [c('jollof_rice', 1, true), c('fried_fish', 1), c('boiled_plantain', 0.5)] },

  // Lunch and dinner: other
  { id: 'beans_dodo', name: 'Stewed beans with fried plantain', slots: MAIN, components: [c('stewed_beans', 1, true), c('fried_plantain', 1, true)] },
  { id: 'yam_pepper_soup', name: 'Boiled yam with pepper soup', slots: MAIN, components: [c('boiled_yam', 1.5, true), c('pepper_soup', 1)] },
  { id: 'suya_plantain', name: 'Suya with boiled plantain', slots: MAIN, components: [c('suya', 1), c('boiled_plantain', 1, true)] },

  // Snacks
  { id: 'snack_pawpaw', name: 'Pawpaw', slots: ['snack'], components: [c('pawpaw', 1, true)] },
  { id: 'snack_orange_nuts', name: 'Orange and groundnuts', slots: ['snack'], components: [c('orange', 1), c('roasted_groundnuts', 1, true)] },
  { id: 'snack_banana', name: 'Banana', slots: ['snack'], components: [c('banana', 1, true)] },
  { id: 'snack_watermelon', name: 'Watermelon', slots: ['snack'], components: [c('watermelon', 1, true)] },
  { id: 'snack_mango', name: 'Mango', slots: ['snack'], components: [c('mango', 1, true)] },
  { id: 'snack_akara', name: 'Akara', slots: ['snack'], components: [c('akara', 3, true)] },
  { id: 'snack_chin_chin', name: 'Chin chin', slots: ['snack'], components: [c('chin_chin', 1, true)] },
];

/** Order meals appear in a day. Dinner is allocated last so it absorbs rounding error from earlier meals. */
const SLOT_ORDER: readonly MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner'];
const SLOT_SHARE: Record<MealSlot, number> = { breakfast: 0.25, lunch: 0.35, snack: 0.1, dinner: 0.3 };

const DISCRETE_UNITS: ReadonlySet<string> = new Set(['piece', 'egg', 'slice', 'pie', 'medium']);

const SMALL_MEAL_FACTORS = [0.25, 0.375] as const;
const SCALE_FACTORS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

export interface PlannedItem {
  foodId: string;
  name: string;
  portionLabel: string;
  portionCount: number;
  grams: number;
  kcal: number;
}

export interface PlannedMeal {
  slot: MealSlot;
  templateId: string;
  name: string;
  items: PlannedItem[];
  kcal: number;
}

export interface DayPlan {
  targetKcal: number;
  totalKcal: number;
  /** totalKcal minus targetKcal. */
  deviationKcal: number;
  meals: PlannedMeal[];
  /** Slots for which no meal was possible because of exclusions. */
  missingSlots: MealSlot[];
}

export const PROTEIN_OPTIONS = {
  rotate: 'Rotate all options',
  beef: 'Beef',
  chicken: 'Chicken',
  turkey: 'Turkey',
  fish: 'Fish',
  snail: 'Snail',
  as_listed: 'Keep the original recipes',
} as const;

export type ProteinChoice = keyof typeof PROTEIN_OPTIONS;

const PROTEIN_SIDES = {
  beef: 'lean_beef', chicken: 'grilled_chicken', turkey: 'roast_turkey', fish: 'grilled_fish', snail: 'boiled_snail',
} as const;

function withProtein(template: MealTemplate, foodId?: string): MealTemplate {
  if (!foodId) return template;
  const components = template.components.filter((item) => getFood(item.foodId).category !== 'protein');
  return {
    ...template,
    name: [...components.map((item) => getFood(item.foodId).name), getFood(foodId).name].join(' + '),
    components: [...components, c(foodId, 1)],
  };
}

function availableProteins(choice: ProteinChoice | undefined, excluded: ReadonlySet<string>): string[] {
  if (!choice || choice === 'as_listed') return [];
  return (choice === 'rotate' ? Object.values(PROTEIN_SIDES) : [PROTEIN_SIDES[choice]]).filter((id) => !excluded.has(id));
}

export interface PlanOptions {
  /** Changes which meals are picked. The same seed always gives the same plan. */
  seed?: number;
  /** Foods to leave out entirely (allergies, dislikes). */
  excludeFoodIds?: readonly string[];
  /** Template ids to avoid where possible, e.g. yesterday's meals. */
  avoidTemplateIds?: readonly string[];
  /** Cooking-oil level used when calculating dish calories. Defaults to 'regular'. */
  oilLevel?: OilLevel;
  mainMealProtein?: ProteinChoice;
}

// Small deterministic PRNG so plans are reproducible.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildMeal(template: MealTemplate, slot: MealSlot, factor: number, level: OilLevel): PlannedMeal {
  const items: PlannedItem[] = template.components.map((comp) => {
    const food = getFood(comp.foodId, level);
    const portion = food.portions[comp.portionIndex ?? 0] ?? food.portions[0]!;
    const raw = comp.scalable ? comp.count * factor : comp.count;
    // Countable items are whole numbers ("3 pieces", not "2.25 pieces").
    const count = DISCRETE_UNITS.has(portion.label) ? Math.max(1, Math.round(raw)) : Math.round(raw * 100) / 100;
    const grams = Math.round(portion.grams * count);
    return {
      foodId: food.id,
      name: food.name,
      portionLabel: portion.label,
      portionCount: count,
      grams,
      kcal: kcalForGrams(food, grams),
    };
  });
  return {
    slot,
    templateId: template.id,
    name: template.name,
    items,
    kcal: items.reduce((sum, i) => sum + i.kcal, 0),
  };
}

export function mealSuggestions(slot: MealSlot, level: OilLevel): PlannedMeal[] {
  return TEMPLATES.filter((template) => template.slots.includes(slot))
    .map((template) => buildMeal(template, slot, 1, level));
}

function bestScale(template: MealTemplate, slot: MealSlot, targetKcal: number, level: OilLevel, hasProteinSide = false): PlannedMeal {
  const hasScalable = template.components.some((x) => x.scalable);
  const available = hasProteinSide ? [...SMALL_MEAL_FACTORS, ...SCALE_FACTORS] : SCALE_FACTORS;
  const factors = hasScalable ? available : ([1] as const);
  let best: PlannedMeal | null = null;
  let bestFactor = 1;
  for (const factor of factors) {
    const meal = buildMeal(template, slot, factor, level);
    const better =
      best === null ||
      Math.abs(meal.kcal - targetKcal) < Math.abs(best.kcal - targetKcal) ||
      (Math.abs(meal.kcal - targetKcal) === Math.abs(best.kcal - targetKcal) &&
        Math.abs(factor - 1) < Math.abs(bestFactor - 1));
    if (better) {
      best = meal;
      bestFactor = factor;
    }
  }
  return best!;
}

export function planDay(targetKcal: number, options: PlanOptions = {}): DayPlan {
  if (!Number.isFinite(targetKcal) || targetKcal < 800 || targetKcal > 6000) {
    throw new RangeError('targetKcal must be between 800 and 6000.');
  }
  const level: OilLevel = options.oilLevel ?? 'regular';
  const rand = mulberry32(options.seed ?? 1);
  const excluded = new Set(options.excludeFoodIds ?? []);
  const avoid = new Set(options.avoidTemplateIds ?? []);
  const proteins = availableProteins(options.mainMealProtein, excluded);

  const used = new Set<string>();
  const meals: PlannedMeal[] = [];
  const missingSlots: MealSlot[] = [];

  let remainingKcal = targetKcal;
  let remainingShare = 1;

  for (const slot of SLOT_ORDER) {
    const share = SLOT_SHARE[slot];
    const slotTarget = (remainingKcal * share) / remainingShare;
    remainingShare -= share;

    const main = MAIN.includes(slot);
    const proteinIndex = ((options.seed ?? 1) + (slot === 'dinner' ? 1 : 0)) >>> 0;
    const foodId = main && proteins.length > 0 ? proteins[proteinIndex % proteins.length] : undefined;
    const forSlot = TEMPLATES.filter((t) => t.slots.includes(slot))
      .map((template) => withProtein(template, foodId))
      .filter((template) => !template.components.some((comp) => excluded.has(comp.foodId)));
    const fresh = forSlot.filter((t) => !used.has(t.id));
    const preferred = fresh.filter((t) => !avoid.has(t.id));
    const pool = preferred.length > 0 ? preferred : fresh.length > 0 ? fresh : forSlot;

    if (pool.length === 0) {
      missingSlots.push(slot);
      continue;
    }

    // Scale every candidate to the slot target, then pick at random among those that fit well.
    const candidates = pool.map((t) => bestScale(t, slot, slotTarget, level, Boolean(foodId)));
    const tolerance = Math.max(40, slotTarget * 0.07);
    const fitting = candidates.filter((m) => Math.abs(m.kcal - slotTarget) <= tolerance);
    const closest = candidates.reduce((a, b) => (Math.abs(b.kcal - slotTarget) < Math.abs(a.kcal - slotTarget) ? b : a));
    const choices = fitting.length > 0 ? fitting : [closest];
    const meal = choices[Math.floor(rand() * choices.length)]!;
    used.add(meal.templateId);
    meals.push(meal);
    remainingKcal -= meal.kcal;
  }

  const totalKcal = meals.reduce((sum, m) => sum + m.kcal, 0);
  const ordered = [...meals].sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
  return {
    targetKcal: Math.round(targetKcal),
    totalKcal,
    deviationKcal: totalKcal - Math.round(targetKcal),
    meals: ordered,
    missingSlots,
  };
}

/** Seven consecutive days; a day avoids repeating the previous day's meals where possible. */
export function planWeek(targetKcal: number, options: PlanOptions = {}): DayPlan[] {
  const baseSeed = options.seed ?? 1;
  const days: DayPlan[] = [];
  let previous: string[] = [];
  for (let day = 0; day < 7; day++) {
    const plan = planDay(targetKcal, {
      ...options,
      seed: baseSeed * 1000 + day * 7919,
      avoidTemplateIds: [...(options.avoidTemplateIds ?? []), ...previous],
    });
    previous = plan.meals.map((m) => m.templateId);
    days.push(plan);
  }
  return days;
}

/** Replace only the chosen slot, keeping its current energy estimate as the sizing target. */
export function swapMeal(plan: DayPlan, slot: MealSlot, oil: OilLevel, protein?: ProteinChoice): DayPlan {
  const current = plan.meals.find((meal) => meal.slot === slot);
  if (!current) return plan;
  const used = new Set(plan.meals.map((meal) => meal.templateId));
  const side = MAIN.includes(slot) && protein && protein !== 'as_listed'
    ? current.items.find((item) => Object.values(PROTEIN_SIDES).some((id) => id === item.foodId))?.foodId
    : undefined;
  const candidates = TEMPLATES.filter((template) => template.slots.includes(slot) && !used.has(template.id))
    .map((template) => bestScale(withProtein(template, side), slot, current.kcal, oil, Boolean(side)))
    .sort((a, b) => Math.abs(a.kcal - current.kcal) - Math.abs(b.kcal - current.kcal));
  const replacement = candidates[0];
  if (!replacement) return plan;
  const totalKcal = plan.totalKcal - current.kcal + replacement.kcal;
  return {
    ...plan,
    meals: plan.meals.map((meal) => meal.slot === slot ? replacement : meal),
    totalKcal,
    deviationKcal: totalKcal - plan.targetKcal,
  };
}
