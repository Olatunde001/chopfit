import { getIngredient } from './ingredients.ts';

/** How much cooking oil goes into a dish. 'regular' reflects typical home and restaurant cooking in Nigeria. */
export type OilLevel = 'light' | 'regular';

export interface RecipeIngredient {
  ingredientId: string;
  /** Grams (raw, as bought) per serving. */
  grams: number;
}

export interface Recipe {
  /** The food this recipe produces. */
  foodId: string;
  /** Cooked weight of one serving, in grams. */
  servingGrams: number;
  ingredients: readonly RecipeIngredient[];
  /** Cooking oil per serving in grams, at each level. For fried foods this is the oil absorbed. */
  oil?: { ingredientId: 'palm_oil' | 'veg_oil'; light: number; regular: number };
  note?: string;
}

const r = (
  foodId: string,
  servingGrams: number,
  ingredients: [string, number][],
  oil?: ['palm_oil' | 'veg_oil', number, number],
  note?: string,
): Recipe => ({
  foodId,
  servingGrams,
  ingredients: ingredients.map(([ingredientId, grams]) => ({ ingredientId, grams })),
  ...(oil ? { oil: { ingredientId: oil[0], light: oil[1], regular: oil[2] } } : {}),
  ...(note ? { note } : {}),
});

// Ingredient amounts are typical assumptions for one serving; ingredient energy values come from ingredients.ts.
export const RECIPES: readonly Recipe[] = [
  // Swallows
  r('eba', 270, [['cassava_flour', 120]], undefined, 'Made from garri; calculated with cassava flour as a stand-in.'),
  r('pounded_yam', 270, [['yam_boiled', 270]], undefined, 'Boiled yam, pounded. Instant "poundo" flour is denser, around 130 kcal/100 g.'),

  // Soups and stews
  r('egusi_soup', 300, [['melon_seed', 35], ['tomato', 40], ['pepper', 10], ['onion', 15], ['leafy_greens', 50], ['beef', 40], ['dried_fish', 10], ['crayfish', 5]], ['palm_oil', 10, 25]),
  r('efo_riro', 250, [['leafy_greens', 120], ['tomato', 40], ['pepper', 15], ['onion', 20], ['beef', 35], ['dried_fish', 10], ['crayfish', 5], ['iru', 5]], ['palm_oil', 8, 20]),
  r('okra_soup', 300, [['okra', 100], ['leafy_greens', 30], ['pepper', 10], ['onion', 15], ['beef', 40], ['dried_fish', 10], ['crayfish', 5], ['iru', 5]], ['palm_oil', 5, 15]),
  r('ogbono_soup', 300, [['dika_kernel', 35], ['leafy_greens', 50], ['pepper', 10], ['onion', 15], ['beef', 40], ['dried_fish', 10], ['crayfish', 5]], ['palm_oil', 10, 25]),
  r('pepper_soup', 350, [['goat', 150], ['onion', 10], ['pepper', 10]]),
  r('ofada_stew', 200, [['tomato', 60], ['pepper', 40], ['onion', 30], ['beef', 40], ['dried_fish', 10], ['iru', 5]], ['palm_oil', 12, 30]),

  // Rice
  r('jollof_rice', 350, [['rice_raw', 90], ['tomato', 60], ['tomato_paste', 15], ['pepper', 30], ['onion', 30]], ['veg_oil', 12, 22]),
  r('fried_rice', 350, [['rice_raw', 90], ['mixed_veg', 40], ['chicken', 30]], ['veg_oil', 12, 22]),

  // Beans and bean dishes
  r('stewed_beans', 200, [['cowpea_dry', 65], ['tomato', 20], ['pepper', 10], ['onion', 15], ['crayfish', 3]], ['palm_oil', 8, 18]),
  r('moi_moi', 150, [['cowpea_dry', 45], ['pepper', 10], ['onion', 10]], ['veg_oil', 4, 10]),
  r('akara', 100, [['cowpea_dry', 40], ['onion', 5], ['pepper', 3]], ['veg_oil', 10, 15], 'Oil is the amount absorbed during deep frying.'),

  // Fried and baked
  r('fried_plantain', 100, [['plantain_ripe_raw', 90]], ['veg_oil', 8, 12], 'Oil is the amount absorbed during frying.'),
  r('fried_yam', 150, [['yam_raw', 180]], ['veg_oil', 12, 18], 'Oil is the amount absorbed during frying.'),
  r('fried_fish', 120, [['mackerel', 140]], ['veg_oil', 8, 14], 'Oil is the amount absorbed during frying.'),
  r('puff_puff', 100, [['wheat_flour', 60], ['sugar', 8]], ['veg_oil', 10, 14], 'Oil is the amount absorbed during deep frying.'),
  r('chin_chin', 100, [['wheat_flour', 80], ['sugar', 12], ['margarine', 8], ['egg', 10], ['milk_powder', 5]], ['veg_oil', 8, 12], 'Oil is the amount absorbed during deep frying.'),
  r('meat_pie', 110, [['wheat_flour', 40], ['margarine', 18], ['beef', 25], ['yam_boiled', 20], ['onion', 5]]),

  // Drinks and porridges
  r('pap_ogi', 240, [['maize_dry', 25]], undefined, 'Plain. Milk and sugar add roughly 100 kcal.'),
];

export function recipeKcal(recipe: Recipe, level: OilLevel): number {
  let total = 0;
  for (const item of recipe.ingredients) {
    total += (getIngredient(item.ingredientId).kcalPer100g * item.grams) / 100;
  }
  if (recipe.oil) {
    total += (getIngredient(recipe.oil.ingredientId).kcalPer100g * recipe.oil[level]) / 100;
  }
  return total;
}

export function recipeKcalPer100g(recipe: Recipe, level: OilLevel): number {
  return (recipeKcal(recipe, level) / recipe.servingGrams) * 100;
}
