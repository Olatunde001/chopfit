import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FOODS,
  INGREDIENTS,
  RECIPES,
  SECTION_ORDER,
  SHOPPABLE_FOOD_IDS,
  SHOPPABLE_INGREDIENT_IDS,
  buildShoppingList,
  planWeek,
  type DayPlan,
  type PlannedItem,
} from '../src/index.ts';

function day(items: { foodId: string; grams: number }[]): DayPlan {
  const planned: PlannedItem[] = items.map((i) => ({
    foodId: i.foodId,
    name: i.foodId,
    portionLabel: 'serving',
    portionCount: 1,
    grams: i.grams,
    kcal: 0,
  }));
  return {
    targetKcal: 2000,
    totalKcal: 0,
    deviationKcal: 0,
    missingSlots: [],
    meals: [{ slot: 'lunch', templateId: 't', name: 't', items: planned, kcal: 0 }],
  };
}

const find = (list: ReturnType<typeof buildShoppingList>, key: string) =>
  list.groups.flatMap((g) => g.items).find((i) => i.key === key);

test('every ingredient and every non-recipe food can be shopped for', () => {
  const ingredientIds = new Set(SHOPPABLE_INGREDIENT_IDS);
  for (const i of INGREDIENTS) assert.ok(ingredientIds.has(i.id), `no shopping entry for ingredient ${i.id}`);

  const recipeFoods = new Set(RECIPES.map((r) => r.foodId));
  const foodIds = new Set(SHOPPABLE_FOOD_IDS);
  for (const f of FOODS) {
    if (!recipeFoods.has(f.id)) assert.ok(foodIds.has(f.id), `no shopping entry for food ${f.id}`);
  }
});

test('a recipe dish is broken into its ingredients, scaled to the portion', () => {
  const full = buildShoppingList([day([{ foodId: 'jollof_rice', grams: 350 }])]);
  assert.equal(find(full, 'rice')?.quantity, '90 g');
  assert.equal(find(full, 'veg_oil')?.quantity, '25 ml'); // 22 g at 0.92 g/ml = 23.9 ml, rounded up to 25

  const half = buildShoppingList([day([{ foodId: 'jollof_rice', grams: 175 }])]);
  assert.equal(find(half, 'rice')?.quantity, '45 g');
});

test('the same item from different foods is merged, with cooked rice converted to uncooked', () => {
  // 160 g cooked rice is about 61.5 g uncooked, plus 90 g from jollof = 151.5 g, rounded up to 155 g.
  const list = buildShoppingList([day([{ foodId: 'white_rice', grams: 160 }, { foodId: 'jollof_rice', grams: 350 }])]);
  assert.equal(find(list, 'rice')?.quantity, '155 g');
  const riceLines = list.groups.flatMap((g) => g.items).filter((i) => i.name.startsWith('Rice'));
  assert.equal(riceLines.length, 1);
});

test('eggs from different sources are counted and rounded up to whole eggs', () => {
  // 2 boiled eggs (100 g) plus 10 g of egg in chin chin = 110 g = 2.2 eggs, so buy 3.
  const list = buildShoppingList([day([{ foodId: 'boiled_egg', grams: 100 }, { foodId: 'chin_chin', grams: 100 }])]);
  assert.equal(find(list, 'egg')?.quantity, '3 eggs (≈ 150 g)');
});

test('amounts add up across days', () => {
  const one = buildShoppingList([day([{ foodId: 'jollof_rice', grams: 350 }])]);
  const three = buildShoppingList([day([{ foodId: 'jollof_rice', grams: 350 }]), day([{ foodId: 'jollof_rice', grams: 350 }]), day([{ foodId: 'jollof_rice', grams: 350 }])]);
  assert.equal(find(one, 'rice')?.quantity, '90 g');
  assert.equal(find(three, 'rice')?.quantity, '270 g');
});

test('large amounts switch to kg and L', () => {
  const many = Array.from({ length: 12 }, () => day([{ foodId: 'jollof_rice', grams: 350 }]));
  const list = buildShoppingList(many);
  assert.equal(find(list, 'rice')?.quantity, '1.08 kg');
  assert.match(find(list, 'veg_oil')?.quantity ?? '', /ml|L/);
});

test('light oil needs less oil than regular oil', () => {
  const days = [day([{ foodId: 'jollof_rice', grams: 350 }, { foodId: 'egusi_soup', grams: 300 }])];
  const ml = (level: 'light' | 'regular', key: string) => Number.parseInt(find(buildShoppingList(days, level), key)?.quantity ?? '0', 10);
  assert.ok(ml('light', 'veg_oil') < ml('regular', 'veg_oil'));
  assert.ok(ml('light', 'palm_oil') < ml('regular', 'palm_oil'));
});

test('a planned week produces a complete, ordered list with no empty groups', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const list = buildShoppingList(planWeek(2000, { seed }));
    assert.ok(list.groups.length >= 4);
    const order = list.groups.map((g) => SECTION_ORDER.indexOf(g.section));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    const keys = new Set<string>();
    for (const g of list.groups) {
      assert.ok(g.items.length > 0);
      for (const item of g.items) {
        assert.ok(!keys.has(item.key), `duplicate key ${item.key}`);
        keys.add(item.key);
        assert.match(item.quantity, /^\d/);
      }
    }
    assert.ok(keys.size >= 15);
  }
});

test('unknown foods fail loudly rather than being dropped', () => {
  assert.throws(() => buildShoppingList([day([{ foodId: 'not_a_food', grams: 100 }])]), /No shopping entry/);
});
