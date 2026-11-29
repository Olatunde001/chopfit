/**
 * - `fao2010`: energy value read from the FAO/INFOODS table "Composition of selected foods from West Africa" (2010).
 * - `estimate`: the table has no matching entry; typical value from general food-composition knowledge.
 */
export type IngredientSource = 'fao2010' | 'estimate';

export interface Ingredient {
  id: string;
  name: string;
  /** Energy per 100 g in the state described by the name (raw unless stated). */
  kcalPer100g: number;
  source: IngredientSource;
  note?: string;
}

const ing = (
  id: string,
  name: string,
  kcalPer100g: number,
  source: IngredientSource,
  note?: string,
): Ingredient => ({ id, name, kcalPer100g, source, ...(note ? { note } : {}) });

export const INGREDIENTS: readonly Ingredient[] = [
  // Staples
  ing('rice_raw', 'Rice, white, raw', 346, 'fao2010'),
  ing('yam_raw', 'Yam, raw', 128, 'fao2010'),
  ing('yam_boiled', 'Yam, boiled', 101, 'fao2010'),
  ing('cassava_flour', 'Cassava flour (stand-in for garri)', 344, 'fao2010', 'The table has no garri entry; cassava flour is the closest.'),
  ing('plantain_ripe_raw', 'Plantain, ripe, raw', 149, 'fao2010'),
  ing('maize_dry', 'Maize, white, dried', 363, 'fao2010'),
  ing('wheat_flour', 'Wheat flour, white', 347, 'fao2010'),
  ing('cowpea_dry', 'Cowpea (beans), dried, raw', 335, 'fao2010'),

  // Seeds and oils
  ing('melon_seed', 'Melon seed (egusi), raw', 609, 'fao2010'),
  ing('dika_kernel', 'Dika kernel (ogbono), raw', 704, 'fao2010'),
  ing('iru', 'Fermented locust bean (iru)', 484, 'fao2010'),
  ing('palm_oil', 'Palm oil', 895, 'fao2010'),
  ing('veg_oil', 'Groundnut/vegetable oil', 903, 'fao2010', "Uses the table's groundnut oil value."),
  ing('margarine', 'Margarine', 717, 'estimate'),

  // Animal foods
  ing('beef', 'Beef, about 20% fat, raw', 244, 'fao2010'),
  ing('chicken', 'Chicken, flesh only, raw', 136, 'fao2010'),
  ing('mackerel', 'Mackerel, raw', 133, 'fao2010'),
  ing('egg', 'Egg, raw', 139, 'fao2010'),
  ing('goat', 'Goat meat, raw', 109, 'estimate'),
  ing('dried_fish', 'Dried fish', 290, 'estimate'),
  ing('crayfish', 'Dried crayfish', 300, 'estimate'),

  // Vegetables and flavourings
  ing('tomato', 'Tomato, raw', 21, 'fao2010'),
  ing('onion', 'Onion, raw', 32, 'fao2010'),
  ing('okra', 'Okra, raw', 31, 'fao2010'),
  ing('pepper', 'Fresh peppers (tatashe/rodo)', 40, 'estimate'),
  ing('tomato_paste', 'Tomato paste', 80, 'estimate'),
  ing('leafy_greens', 'Leafy greens (ugu/spinach)', 30, 'estimate'),
  ing('mixed_veg', 'Mixed vegetables (carrot, peas)', 45, 'estimate'),

  // Other
  ing('sugar', 'Sugar, white', 369, 'fao2010'),
  ing('milk_powder', 'Whole milk powder', 492, 'fao2010'),
];

const BY_ID: ReadonlyMap<string, Ingredient> = new Map(INGREDIENTS.map((i) => [i.id, i]));

export function getIngredient(id: string): Ingredient {
  const found = BY_ID.get(id);
  if (!found) throw new Error(`Unknown ingredient id: ${id}`);
  return found;
}
