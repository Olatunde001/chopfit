import { RECIPES, type OilLevel } from './recipes.ts';
import type { DayPlan } from './meals.ts';

export type ShoppingSection =
  | 'Grains, flours & bread'
  | 'Tubers & plantain'
  | 'Beans, seeds & nuts'
  | 'Meat, fish & eggs'
  | 'Vegetables & fruit'
  | 'Oils & fats'
  | 'Sugar, milk & other';

export const SECTION_ORDER: readonly ShoppingSection[] = [
  'Grains, flours & bread',
  'Tubers & plantain',
  'Beans, seeds & nuts',
  'Meat, fish & eggs',
  'Vegetables & fruit',
  'Oils & fats',
  'Sugar, milk & other',
];

export interface ShoppingItem {
  /** Stable id; items from different foods that are the same thing to buy share a key. */
  key: string;
  name: string;
  /** Display text, e.g. "450 g", "3 eggs (≈ 150 g)" or "1.2 L". Always rounded up. */
  quantity: string;
}

export interface ShoppingGroup {
  section: ShoppingSection;
  items: ShoppingItem[];
}

export interface ShoppingList {
  groups: ShoppingGroup[];
  notes: string[];
}

interface CountUnit {
  singular: string;
  plural: string;
  /** Grams of one unit. */
  grams: number;
}

interface ShopDef {
  key: string;
  name: string;
  section: ShoppingSection;
  /** Multiplies the planned grams to get the amount to buy (e.g. cooked rice to uncooked rice). */
  factor?: number;
  /** When set, the quantity is shown in these units, rounded up. */
  count?: CountUnit;
  unit?: 'g' | 'ml';
}

/** Typical density of cooking oil, used to show oil in millilitres. */
const OIL_DENSITY_G_PER_ML = 0.92;
/** Cooked white rice (133 kcal/100 g) to raw rice (346 kcal/100 g), from the FAO table's energy values. */
const COOKED_TO_RAW_RICE = 133 / 346;

const def = (key: string, name: string, section: ShoppingSection, extra: Partial<ShopDef> = {}): ShopDef => ({
  key,
  name,
  section,
  ...extra,
});

const oil = (key: string, name: string): ShopDef =>
  def(key, name, 'Oils & fats', { unit: 'ml', factor: 1 / OIL_DENSITY_G_PER_ML });

const EGG: ShopDef = def('egg', 'Eggs', 'Meat, fish & eggs', { count: { singular: 'egg', plural: 'eggs', grams: 50 } });

/** How each ingredient (from ingredients.ts) is bought. */
const INGREDIENT_SHOP: Record<string, ShopDef> = {
  rice_raw: def('rice', 'Rice (uncooked)', 'Grains, flours & bread'),
  yam_raw: def('yam', 'Yam', 'Tubers & plantain'),
  yam_boiled: def('yam', 'Yam', 'Tubers & plantain'),
  cassava_flour: def('garri', 'Garri', 'Grains, flours & bread'),
  plantain_ripe_raw: def('plantain', 'Plantain (ripe)', 'Tubers & plantain'),
  maize_dry: def('maize', 'Dry maize or ogi (for pap)', 'Grains, flours & bread'),
  wheat_flour: def('wheat_flour', 'Wheat flour', 'Grains, flours & bread'),
  cowpea_dry: def('beans', 'Beans (dried cowpea)', 'Beans, seeds & nuts'),
  melon_seed: def('egusi', 'Egusi (melon seeds)', 'Beans, seeds & nuts'),
  dika_kernel: def('ogbono', 'Ogbono', 'Beans, seeds & nuts'),
  iru: def('iru', 'Iru (locust beans)', 'Beans, seeds & nuts'),
  palm_oil: oil('palm_oil', 'Palm oil'),
  veg_oil: oil('veg_oil', 'Vegetable or groundnut oil'),
  margarine: def('margarine', 'Margarine', 'Oils & fats'),
  beef: def('beef', 'Beef', 'Meat, fish & eggs'),
  chicken: def('chicken', 'Chicken', 'Meat, fish & eggs'),
  mackerel: def('fish', 'Fish (mackerel, tilapia or similar)', 'Meat, fish & eggs'),
  egg: EGG,
  goat: def('goat', 'Goat meat', 'Meat, fish & eggs'),
  dried_fish: def('dried_fish', 'Dried fish', 'Meat, fish & eggs'),
  crayfish: def('crayfish', 'Dried crayfish', 'Meat, fish & eggs'),
  tomato: def('tomato', 'Tomatoes', 'Vegetables & fruit'),
  onion: def('onion', 'Onions', 'Vegetables & fruit'),
  okra: def('okra', 'Okra', 'Vegetables & fruit'),
  pepper: def('pepper', 'Fresh peppers (tatashe/rodo)', 'Vegetables & fruit'),
  tomato_paste: def('tomato_paste', 'Tomato paste', 'Sugar, milk & other'),
  leafy_greens: def('greens', 'Leafy greens (ugu/spinach)', 'Vegetables & fruit'),
  mixed_veg: def('mixed_veg', 'Mixed vegetables (carrot, peas)', 'Vegetables & fruit'),
  sugar: def('sugar', 'Sugar', 'Sugar, milk & other'),
  milk_powder: def('milk_powder', 'Milk powder', 'Sugar, milk & other'),
};

/** Foods that are not built from a recipe, so they are bought as themselves. */
const FOOD_SHOP: Record<string, ShopDef> = {
  amala: def('amala', 'Amala (flour or ready-made)', 'Grains, flours & bread', { count: { singular: 'wrap', plural: 'wraps', grams: 300 } }),
  fufu: def('fufu', 'Fufu (flour or ready-made)', 'Grains, flours & bread', { count: { singular: 'wrap', plural: 'wraps', grams: 270 } }),
  semo: def('semo', 'Semo (semovita or ready-made)', 'Grains, flours & bread', { count: { singular: 'wrap', plural: 'wraps', grams: 270 } }),
  spaghetti: def('spaghetti', 'Spaghetti (dry)', 'Grains, flours & bread', { factor: 0.45 }),
  macaroni: def('macaroni', 'Macaroni (dry)', 'Grains, flours & bread', { factor: 0.45 }),
  coleslaw: def('coleslaw', 'Coleslaw (prepared)', 'Vegetables & fruit'),
  vegetable_salad: def('vegetable_salad', 'Mixed salad vegetables', 'Vegetables & fruit'),
  white_rice: def('rice', 'Rice (uncooked)', 'Grains, flours & bread', { factor: COOKED_TO_RAW_RICE }),
  bread: def('bread', 'Bread', 'Grains, flours & bread', { count: { singular: 'slice', plural: 'slices', grams: 30 } }),
  boiled_yam: def('yam', 'Yam', 'Tubers & plantain'),
  boiled_plantain: def('plantain', 'Plantain (ripe)', 'Tubers & plantain'),
  roasted_groundnuts: def('groundnuts', 'Groundnuts', 'Beans, seeds & nuts', { count: { singular: 'handful', plural: 'handfuls', grams: 30 } }),
  grilled_fish: def('fish', 'Fish (mackerel, tilapia or similar)', 'Meat, fish & eggs'),
  lean_beef: def('beef', 'Beef', 'Meat, fish & eggs'),
  roast_turkey: def('turkey', 'Turkey breast', 'Meat, fish & eggs'),
  boiled_snail: def('snail', 'Cleaned snail meat', 'Meat, fish & eggs'),
  grilled_chicken: def('chicken', 'Chicken', 'Meat, fish & eggs'),
  suya: def('suya', 'Suya (ready-made)', 'Meat, fish & eggs', { count: { singular: 'portion', plural: 'portions', grams: 100 } }),
  boiled_egg: EGG,
  pawpaw: def('pawpaw', 'Pawpaw', 'Vegetables & fruit'),
  watermelon: def('watermelon', 'Watermelon', 'Vegetables & fruit'),
  orange: def('orange', 'Oranges', 'Vegetables & fruit', { count: { singular: 'orange', plural: 'oranges', grams: 130 } }),
  banana: def('banana', 'Bananas', 'Vegetables & fruit', { count: { singular: 'banana', plural: 'bananas', grams: 120 } }),
  mango: def('mango', 'Mangoes', 'Vegetables & fruit', { count: { singular: 'mango', plural: 'mangoes', grams: 200 } }),
  pineapple: def('pineapple', 'Pineapple', 'Vegetables & fruit'),
};

/** Ids the shopping list knows how to buy; exported so tests can check nothing is missing. */
export const SHOPPABLE_INGREDIENT_IDS: readonly string[] = Object.keys(INGREDIENT_SHOP);
export const SHOPPABLE_FOOD_IDS: readonly string[] = Object.keys(FOOD_SHOP);

const RECIPE_BY_FOOD = new Map(RECIPES.map((r) => [r.foodId, r]));

// ---- Formatting --------------------------------------------------------

/** Round up to the next 5 so the list never under-buys; tolerant of floating-point noise. */
const ceil5 = (n: number): number => Math.max(5, Math.ceil(n / 5 - 1e-9) * 5);

function formatMass(grams: number): string {
  const g = ceil5(grams);
  return g >= 1000 ? `${+(g / 1000).toFixed(2)} kg` : `${g} g`;
}

function formatVolume(ml: number): string {
  const v = ceil5(ml);
  return v >= 1000 ? `${+(v / 1000).toFixed(2)} L` : `${v} ml`;
}

function formatQuantity(d: ShopDef, amount: number): string {
  if (d.count) {
    const n = Math.max(1, Math.ceil(amount / d.count.grams - 1e-9));
    return `${n} ${n === 1 ? d.count.singular : d.count.plural} (≈ ${formatMass(n * d.count.grams)})`;
  }
  return d.unit === 'ml' ? formatVolume(amount) : formatMass(amount);
}

// ---- Building ----------------------------------------------------------

/**
 * Turns planned days into one shopping list. Recipe dishes are broken down into their ingredients;
 * other foods are listed as themselves. Items that are the same thing to buy are merged.
 */
export function buildShoppingList(days: readonly DayPlan[], oilLevel: OilLevel = 'regular'): ShoppingList {
  const totals = new Map<string, { def: ShopDef; amount: number }>();

  const add = (d: ShopDef, grams: number) => {
    if (grams <= 0) return;
    const amount = grams * (d.factor ?? 1);
    const existing = totals.get(d.key);
    if (existing) existing.amount += amount;
    else totals.set(d.key, { def: d, amount });
  };

  for (const day of days) {
    for (const meal of day.meals) {
      for (const item of meal.items) {
        const recipe = RECIPE_BY_FOOD.get(item.foodId);
        if (recipe) {
          const fraction = item.grams / recipe.servingGrams;
          for (const ri of recipe.ingredients) {
            const d = INGREDIENT_SHOP[ri.ingredientId];
            if (!d) throw new Error(`No shopping entry for ingredient: ${ri.ingredientId}`);
            add(d, ri.grams * fraction);
          }
          if (recipe.oil) {
            const d = INGREDIENT_SHOP[recipe.oil.ingredientId];
            if (!d) throw new Error(`No shopping entry for ingredient: ${recipe.oil.ingredientId}`);
            add(d, recipe.oil[oilLevel] * fraction);
          }
        } else {
          const d = FOOD_SHOP[item.foodId];
          if (!d) throw new Error(`No shopping entry for food: ${item.foodId}`);
          add(d, item.grams);
        }
      }
    }
  }

  const groups: ShoppingGroup[] = SECTION_ORDER.map((section) => ({
    section,
    items: [...totals.values()]
      .filter((t) => t.def.section === section)
      .sort((a, b) => a.def.name.localeCompare(b.def.name))
      .map((t) => ({ key: t.def.key, name: t.def.name, quantity: formatQuantity(t.def, t.amount) })),
  })).filter((g) => g.items.length > 0);

  return {
    groups,
    notes: [
      'Quantities are rounded up. Buy a little extra for peelings, bones and trimming.',
      'Cooked rice is converted to uncooked rice. Amounts for other cooked foods are as served.',
      'Swallow flours (amala, fufu) are shown as wraps; check the pack for how many wraps it makes.',
    ],
  };
}
