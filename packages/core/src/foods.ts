export type FoodCategory =
  | 'swallow'
  | 'rice'
  | 'starch'
  | 'soup'
  | 'stew'
  | 'protein'
  | 'legume'
  | 'snack'
  | 'fruit'
  | 'vegetable';

import { RECIPES, recipeKcalPer100g, type OilLevel } from './recipes.ts';

/**
 * - `reference`: matches an entry in the FAO/INFOODS table "Composition of selected foods from West Africa" (2010).
 * - `recipe`: calculated from ingredient values (see ingredients.ts) and assumed amounts per serving; responds to the oil level.
 * - `estimate`: typical value for an item the table does not cover and no recipe is defined.
 */
export type DataConfidence = 'reference' | 'recipe' | 'estimate';

export interface Portion {
  /** Singular household measure, e.g. "medium wrap", "cup", "piece". */
  label: string;
  grams: number;
}

export interface Food {
  id: string;
  name: string;
  category: FoodCategory;
  kcalPer100g: number;
  /** The first portion is the default. */
  portions: readonly Portion[];
  confidence: DataConfidence;
  note?: string;
}

function food(
  id: string,
  name: string,
  category: FoodCategory,
  kcalPer100g: number,
  portions: [string, number][],
  confidence: DataConfidence = 'estimate',
  note?: string,
): Food {
  return {
    id,
    name,
    category,
    kcalPer100g,
    portions: portions.map(([label, grams]) => ({ label, grams })),
    confidence,
    ...(note ? { note } : {}),
  };
}

const BASE_FOODS: readonly Food[] = [
  // Swallows
  food('eba', 'Eba (garri)', 'swallow', 150, [['medium wrap', 270], ['small wrap', 180]]),
  food('pounded_yam', 'Pounded yam', 'swallow', 130, [['medium wrap', 270]]),
  food('amala', 'Amala', 'swallow', 115, [['medium wrap', 300]]),
  food('fufu', 'Fufu', 'swallow', 140, [['medium wrap', 270], ['small wrap', 180]]),
  food('semo', 'Semo (semovita)', 'swallow', 125, [['medium wrap', 270], ['small wrap', 180]], 'estimate', 'Prepared weight. The estimate varies with how much water is used.'),

  // Rice
  food('jollof_rice', 'Jollof rice', 'rice', 150, [['plate', 350], ['cup', 160]], 'estimate', 'Varies with oil used.'),
  food('fried_rice', 'Fried rice', 'rice', 160, [['plate', 350]]),
  food('white_rice', 'White rice (boiled)', 'rice', 133, [['cup', 160], ['plate', 300]], 'reference'),

  // Other starches
  food('boiled_yam', 'Boiled yam', 'starch', 101, [['serving', 200]], 'reference'),
  food('fried_yam', 'Fried yam', 'starch', 260, [['serving', 150]]),
  food('boiled_plantain', 'Boiled plantain (ripe)', 'starch', 156, [['serving', 150]], 'reference'),
  food('fried_plantain', 'Fried plantain (dodo)', 'starch', 230, [['serving', 100]]),
  food('pap_ogi', 'Pap (ogi), plain', 'starch', 50, [['cup', 240]], 'estimate', 'Add roughly 100 kcal for milk and sugar.'),
  food('bread', 'Bread', 'starch', 265, [['slice', 30]]),
  food('spaghetti', 'Spaghetti (cooked, plain)', 'starch', 158, [['cup', 140], ['serving', 200]], 'estimate', 'Cooked pasta before adding sauce or oil.'),
  food('macaroni', 'Macaroni (cooked, plain)', 'starch', 158, [['cup', 140], ['serving', 200]], 'estimate', 'Cooked pasta before adding sauce or oil.'),

  // Salads
  food('coleslaw', 'Coleslaw (with dressing)', 'vegetable', 150, [['side serving', 80], ['cup', 150]], 'estimate', 'Assumes a creamy dressing. The amount of mayonnaise changes the estimate.'),
  food('vegetable_salad', 'Vegetable salad (undressed)', 'vegetable', 25, [['cup', 100], ['side serving', 150]], 'estimate', 'Plain mixed vegetables. Dressing and toppings are separate.'),

  // Soups
  food('egusi_soup', 'Egusi soup (with meat/fish)', 'soup', 150, [['serving', 300]], 'estimate', 'High in oil and melon seed.'),
  food('efo_riro', 'Efo riro', 'soup', 110, [['serving', 250]]),
  food('okra_soup', 'Okra soup', 'soup', 70, [['serving', 300]]),
  food('ogbono_soup', 'Ogbono soup', 'soup', 160, [['serving', 300]]),
  food('pepper_soup', 'Pepper soup (fish/goat)', 'soup', 60, [['bowl', 350]]),

  // Stews
  food('ofada_stew', 'Ofada/obe ata stew', 'stew', 150, [['serving', 200]], 'estimate', 'Varies a lot with oil.'),

  // Proteins
  food('grilled_fish', 'Grilled fish', 'protein', 128, [['piece', 150]]),
  food('fried_fish', 'Fried fish', 'protein', 200, [['piece', 120]]),
  food('grilled_chicken', 'Grilled chicken', 'protein', 165, [['portion', 120]]),
  food('lean_beef', 'Lean cooked beef', 'protein', 230, [['portion', 85]], 'estimate', 'Plain lean cooked beef; energy varies by cut and trimming.'),
  food('roast_turkey', 'Roast turkey breast', 'protein', 147, [['portion', 100]], 'estimate', 'USDA FoodData Central 171496 proxy for skinless roasted breast; fried or skin-on turkey differs.'),
  food('boiled_snail', 'Boiled snail', 'protein', 107, [['portion', 85]], 'estimate', 'FAO African land snail raw entry used as a proxy for plain cooked snail. Added oil or sauce is separate.'),
  food('suya', 'Suya (beef)', 'protein', 300, [['portion', 100]]),
  food('boiled_egg', 'Boiled egg', 'protein', 150, [['egg', 50]]),

  // Legumes, snacks
  food('stewed_beans', 'Stewed beans (ewa)', 'legume', 165, [['cup', 200]], 'estimate', 'Plain boiled cowpea is about 137 kcal/100 g; oil adds more.'),
  food('moi_moi', 'Moi moi', 'legume', 140, [['wrap', 150]]),
  food('akara', 'Akara', 'snack', 270, [['piece', 30]]),
  food('puff_puff', 'Puff-puff', 'snack', 330, [['piece', 35]]),
  food('chin_chin', 'Chin chin', 'snack', 450, [['handful', 35]]),
  food('meat_pie', 'Meat pie', 'snack', 330, [['pie', 110]]),
  food('roasted_groundnuts', 'Roasted groundnuts', 'snack', 590, [['handful', 30]]),

  // Fruit
  food('pawpaw', 'Pawpaw (papaya)', 'fruit', 38, [['slice', 200]], 'reference'),
  food('watermelon', 'Watermelon', 'fruit', 30, [['slice', 250]], 'reference'),
  food('orange', 'Orange', 'fruit', 45, [['medium', 130]], 'reference'),
  food('banana', 'Banana', 'fruit', 100, [['medium', 120]], 'reference'),
  food('mango', 'Mango', 'fruit', 62, [['medium', 200]], 'reference'),
  food('pineapple', 'Pineapple', 'fruit', 56, [['serving', 170]], 'reference'),
];

const RECIPE_BY_FOOD = new Map(RECIPES.map((r) => [r.foodId, r]));

function derive(base: Food, level: OilLevel): Food {
  const recipe = RECIPE_BY_FOOD.get(base.id);
  if (!recipe) return base;
  return {
    ...base,
    kcalPer100g: Math.round(recipeKcalPer100g(recipe, level)),
    confidence: 'recipe',
    ...(recipe.note ? { note: recipe.note } : {}),
  };
}

const CATALOGUES: Record<OilLevel, { list: readonly Food[]; byId: ReadonlyMap<string, Food> }> = (() => {
  const make = (level: OilLevel) => {
    const list = BASE_FOODS.map((f) => derive(f, level));
    return { list, byId: new Map(list.map((f) => [f.id, f] as const)) };
  };
  return { light: make('light'), regular: make('regular') };
})();

/** All foods with calories calculated for the given cooking-oil level. */
export function foodsFor(level: OilLevel = 'regular'): readonly Food[] {
  return CATALOGUES[level].list;
}

export const FOODS: readonly Food[] = foodsFor('regular');

export function getFood(id: string, level: OilLevel = 'regular'): Food {
  const found = CATALOGUES[level].byId.get(id);
  if (!found) throw new Error(`Unknown food id: ${id}`);
  return found;
}

export function kcalForGrams(food: Food, grams: number): number {
  return Math.round((food.kcalPer100g * grams) / 100);
}
