import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FOODS,
  buildShoppingList,
  type ProteinChoice,
  RECIPES,
  TEMPLATES,
  getFood,
  getIngredient,
  planDay,
  planWeek,
  swapMeal,
  recipeKcal,
  recipeKcalPer100g,
} from '../src/index.ts';

test('food database is well formed', () => {
  const ids = new Set<string>();
  for (const f of FOODS) {
    assert.ok(!ids.has(f.id), `duplicate id ${f.id}`);
    ids.add(f.id);
    assert.ok(f.kcalPer100g > 0 && f.kcalPer100g < 900, f.id);
    assert.ok(f.portions.length > 0, f.id);
    assert.ok(f.portions.every((p) => p.grams > 0 && p.label.length > 0), f.id);
  }
});

test('regional-table reference values are recorded', () => {
  assert.equal(getFood('white_rice').kcalPer100g, 133);
  assert.equal(getFood('boiled_yam').kcalPer100g, 101);
  assert.equal(getFood('boiled_plantain').kcalPer100g, 156);
  assert.equal(getFood('white_rice').confidence, 'reference');
  assert.equal(getFood('egusi_soup').confidence, 'recipe');
  assert.equal(getFood('suya').confidence, 'estimate');
});

test('recipe-based foods respond to the oil level, others do not', () => {
  for (const r of RECIPES) {
    const light = recipeKcal(r, 'light');
    const regular = recipeKcal(r, 'regular');
    if (r.oil) assert.ok(regular > light, `${r.foodId} should have more calories with regular oil`);
    else assert.equal(regular, light, r.foodId);
  }
  assert.ok(getFood('jollof_rice', 'light').kcalPer100g < getFood('jollof_rice', 'regular').kcalPer100g);
  assert.equal(getFood('pounded_yam', 'light').kcalPer100g, getFood('pounded_yam', 'regular').kcalPer100g);
});

test('every recipe points to a real food and ingredients, with plausible totals', () => {
  const foodIds = new Set(FOODS.map((f) => f.id));
  for (const r of RECIPES) {
    assert.ok(foodIds.has(r.foodId), `${r.foodId} is not a food`);
    for (const item of r.ingredients) assert.ok(getIngredient(item.ingredientId), item.ingredientId);
    const per100 = recipeKcalPer100g(r, 'regular');
    assert.ok(per100 > 20 && per100 < 600, `${r.foodId}: ${Math.round(per100)} kcal/100 g looks wrong`);
  }
});

test('FAO-sourced ingredient values are recorded as read from the table', () => {
  const expected: Record<string, number> = { melon_seed: 609, dika_kernel: 704, palm_oil: 895, veg_oil: 903, tomato: 21, onion: 32, sugar: 369 };
  for (const [id, kcal] of Object.entries(expected)) {
    assert.equal(getIngredient(id).kcalPer100g, kcal, id);
    assert.equal(getIngredient(id).source, 'fao2010', id);
  }
  assert.equal(getIngredient('crayfish').source, 'estimate');
});

test('daily plans still land on target at both oil levels', () => {
  const light = planDay(2000, { seed: 5, oilLevel: 'light' });
  const regular = planDay(2000, { seed: 5, oilLevel: 'regular' });
  assert.ok(Math.abs(light.deviationKcal) / 2000 <= 0.06);
  assert.ok(Math.abs(regular.deviationKcal) / 2000 <= 0.06);
});

test('every meal template references real foods and valid portions', () => {
  for (const t of TEMPLATES) {
    assert.ok(t.components.length > 0, t.id);
    for (const comp of t.components) {
      const food = getFood(comp.foodId);
      assert.ok(food.portions[comp.portionIndex ?? 0], `${t.id}: bad portion index`);
    }
  }
});

test('daily plans land close to the calorie target across targets and seeds', () => {
  for (const target of [1200, 1500, 1800, 2000, 2500, 3000, 3500]) {
    for (let seed = 1; seed <= 25; seed++) {
      const plan = planDay(target, { seed });
      const pct = Math.abs(plan.deviationKcal) / target;
      assert.ok(pct <= 0.06,`target ${target}, seed ${seed}: off by ${Math.round(pct * 100)}% (${plan.totalKcal} kcal)`);
      assert.deepEqual(plan.meals.map((m) => m.slot), ['breakfast', 'lunch', 'snack', 'dinner']);
      assert.equal(plan.missingSlots.length, 0);
    }
  }
});

test('plan totals add up and the same seed is reproducible', () => {
  const a = planDay(2000, { seed: 7 });
  const b = planDay(2000, { seed: 7 });
  assert.deepEqual(a, b);
  assert.equal(a.totalKcal, a.meals.reduce((s, m) => s + m.kcal, 0));
  for (const meal of a.meals) assert.equal(meal.kcal, meal.items.reduce((s, i) => s + i.kcal, 0));
});

test('different seeds give different plans', () => {
  const names = new Set<string>();
  for (let seed = 1; seed <= 20; seed++) names.add(planDay(2000, { seed }).meals.map((m) => m.templateId).join('|'));
  assert.ok(names.size >= 10);
});

test('lunch and dinner differ within a day', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const plan = planDay(2000, { seed });
    const lunch = plan.meals.find((m) => m.slot === 'lunch')!;
    const dinner = plan.meals.find((m) => m.slot === 'dinner')!;
    assert.notEqual(lunch.templateId, dinner.templateId);
  }
});

test('excluded foods never appear', () => {
  const excludeFoodIds = ['roasted_groundnuts', 'egusi_soup', 'boiled_egg'];
  for (let seed = 1; seed <= 40; seed++) {
    const plan = planDay(2200, { seed, excludeFoodIds });
    for (const meal of plan.meals) {
      for (const item of meal.items) assert.ok(!excludeFoodIds.includes(item.foodId), item.foodId);
    }
  }
});

test('a slot with no possible meal is reported rather than invented', () => {
  const snackFoods = ['pawpaw', 'orange', 'banana', 'watermelon', 'mango', 'akara', 'chin_chin'];
  const plan = planDay(2000, { seed: 3, excludeFoodIds: snackFoods });
  assert.deepEqual(plan.missingSlots, ['snack']);
  assert.equal(plan.meals.length, 3);
});

test('a week does not repeat a main meal on consecutive days where alternatives exist', () => {
  const week = planWeek(2000, { seed: 4 });
  assert.equal(week.length, 7);
  for (let i = 1; i < week.length; i++) {
    const prev = new Set(week[i - 1]!.meals.map((m) => m.templateId));
    const today = week[i]!.meals.filter((m) => m.slot === 'lunch' || m.slot === 'dinner').map((m) => m.templateId);
    assert.ok(today.every((id) => !prev.has(id)), `day ${i + 1} repeats a main meal`);
  }
});

test('out-of-range targets are rejected', () => {
  assert.throws(() => planDay(300), RangeError);
  assert.throws(() => planDay(Number.NaN), RangeError);
});

test('swapping a meal keeps the other meals and updates the daily totals', () => {
  for (const oil of ['regular', 'light'] as const) {
    const [day] = planWeek(1900, { seed: 20785, oilLevel: oil });
    const breakfast = day.meals.find((meal) => meal.slot === 'breakfast');
    const next = swapMeal(day, 'breakfast', oil);

    assert.notEqual(next.meals.find((meal) => meal.slot === 'breakfast')?.templateId, breakfast?.templateId);
    assert.deepEqual(next.meals.filter((meal) => meal.slot !== 'breakfast'), day.meals.filter((meal) => meal.slot !== 'breakfast'));
    assert.equal(next.totalKcal, next.meals.reduce((sum, meal) => sum + meal.kcal, 0));
    assert.equal(next.deviationKcal, next.totalKcal - next.targetKcal);
  }
});

test('selected lunch and dinner proteins are portioned, shoppable and retained when swapping', () => {
  const sides = {
    beef: 'lean_beef', chicken: 'grilled_chicken', turkey: 'roast_turkey', fish: 'grilled_fish', snail: 'boiled_snail',
  } satisfies Partial<Record<ProteinChoice, string>>;
  for (const [choice, foodId] of Object.entries(sides)) {
    const week = planWeek(1900, { seed: 20785, mainMealProtein: choice as ProteinChoice });
    for (const day of week) {
      const mains = day.meals.filter(({ slot }) => slot === 'lunch' || slot === 'dinner');
      assert.equal(mains.length, 2);
      for (const meal of mains) {
        const proteins = meal.items.filter((item) => getFood(item.foodId).category === 'protein');
        assert.deepEqual(proteins.map((item) => item.foodId), [foodId]);
        assert.ok(proteins[0].grams > 0 && proteins[0].kcal > 0);
        assert.equal(meal.kcal, meal.items.reduce((sum, item) => sum + item.kcal, 0));
      }
      assert.equal(day.totalKcal, day.meals.reduce((sum, meal) => sum + meal.kcal, 0));
      const swapped = swapMeal(day, 'lunch', 'regular', choice as ProteinChoice);
      assert.ok(swapped.meals.find((meal) => meal.slot === 'lunch')?.items.some((item) => item.foodId === foodId));
    }
    assert.ok(buildShoppingList(week, 'regular').groups.some((group) => group.section === 'Meat, fish & eggs'));
  }
  const rotated = planWeek(1900, { seed: 20785, mainMealProtein: 'rotate' });
  const seen = new Set(rotated.flatMap((day) => day.meals.filter(({ slot }) => slot === 'lunch' || slot === 'dinner')
    .flatMap((meal) => meal.items.filter((item) => getFood(item.foodId).category === 'protein').map((item) => item.foodId))));
  assert.deepEqual(seen, new Set(Object.values(sides)));
});
