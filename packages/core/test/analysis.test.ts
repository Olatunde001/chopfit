import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyse,
  calculateBmi,
  calculateBmr,
  calculateMaintenanceKcal,
  healthyWeightRange,
  ValidationError,
  type EligibleResult,
  type Profile,
} from '../src/index.ts';

const base: Profile = {
  sex: 'male',
  ageYears: 35,
  heightCm: 178,
  weightKg: 90,
  activityLevel: 'moderate',
};

function eligible(profile: Profile, target?: number): EligibleResult {
  const r = analyse(profile, target === undefined ? {} : { targetWeightKg: target });
  assert.equal(r.eligible, true);
  return r as EligibleResult;
}

test('BMI and healthy range are calculated correctly', () => {
  assert.equal(calculateBmi(90, 178), 28.4);
  assert.deepEqual(healthyWeightRange(178), { minKg: 58.7, maxKg: 78.8 });
});

test('users under 18 get no weight plan', () => {
  const r = analyse({ ...base, ageYears: 16 });
  assert.equal(r.eligible, false);
});

test('overweight user: lose to the top of the healthy range', () => {
  const r = eligible(base);
  assert.equal(r.status, 'overweight');
  assert.equal(r.kgToHealthyRange, 11.2);
  assert.equal(r.plan.direction, 'lose');
  assert.equal(r.plan.planTargetKg, 78.8);
  assert.ok(r.plan.weeklyRateKg >= 0.25 && r.plan.weeklyRateKg <= 1);
  assert.ok(r.plan.dailyCalorieAdjustment < 0);
  assert.ok(r.plan.dailyCalorieTarget >= 1500);
  assert.equal(r.plan.estimatedWeeks, Math.ceil(11.2 / r.plan.weeklyRateKg));
});

test('user target below the healthy range is clamped with a warning', () => {
  const r = eligible(base, 50);
  assert.equal(r.plan.planTargetKg, 58.7);
  const codes = r.warnings.map((w) => w.code);
  assert.ok(codes.includes('target_below_healthy_range'));
  assert.ok(codes.includes('consult_professional'));
});

test('target inside the healthy range is respected', () => {
  const r = eligible(base, 75);
  assert.equal(r.plan.planTargetKg, 75);
  assert.equal(r.plan.kgToChange, 15);
});

test('underweight user is guided to gain, not lose', () => {
  const r = eligible({ ...base, weightKg: 52 });
  assert.equal(r.status, 'underweight');
  assert.equal(r.plan.direction, 'gain');
  assert.ok(r.plan.dailyCalorieAdjustment > 0);
  assert.ok(r.kgToHealthyRange < 0);
});

test('user already in the healthy range maintains by default', () => {
  const r = eligible({ ...base, weightKg: 70 });
  assert.equal(r.status, 'healthy');
  assert.equal(r.plan.direction, 'maintain');
  assert.equal(r.plan.dailyCalorieTarget, r.maintenanceKcal);
});

test('calorie floor slows progress rather than going below it', () => {
  const r = eligible(
    { sex: 'female', ageYears: 30, heightCm: 160, weightKg: 85, activityLevel: 'sedentary' },
  );
  assert.equal(r.plan.dailyCalorieTarget, 1200);
  assert.ok(r.warnings.some((w) => w.code === 'calorie_floor_applied'));
  assert.ok(r.plan.weeklyRateKg < 0.6375);
});

test('no deficit is set when maintenance is already at or below the floor', () => {
  const r = eligible(
    { sex: 'female', ageYears: 70, heightCm: 150, weightKg: 52, activityLevel: 'sedentary' },
    45,
  );
  assert.equal(r.plan.weeklyRateKg, 0);
  assert.equal(r.plan.dailyCalorieAdjustment, 1200 - r.maintenanceKcal);
  assert.equal(r.plan.estimatedWeeks, 0);
  assert.ok(r.warnings.some((w) => w.code === 'calorie_floor_prevents_progress'));
});

test('Mifflin-St Jeor and the activity multiplier produce the displayed energy values', () => {
  assert.equal(calculateBmr(base), 1843);
  assert.equal(calculateBmr({ ...base, sex: 'female' }), 1677);
  const result = eligible(base);
  assert.equal(result.activityMultiplier, 1.55);
  assert.equal(result.maintenanceKcal, Math.round(result.bmrKcal * result.activityMultiplier));
  assert.equal(calculateMaintenanceKcal(base), result.maintenanceKcal);
});

test('requested loss, applied deficit and estimated weeks use the same conversion', () => {
  for (const [weeklyLossKg, deficit] of [[0.5, 550], [1, 1100]]) {
    const result = analyse(base, { targetWeightKg: 75, weeklyLossKg });
    assert.equal(result.eligible, true);
    if (!result.eligible) continue;
    assert.equal(result.plan.dailyCalorieAdjustment, -deficit);
    assert.equal(result.plan.dailyCalorieTarget, result.maintenanceKcal - deficit);
    assert.equal(result.plan.weeklyRateKg, weeklyLossKg);
    assert.equal(result.plan.estimatedWeeks, Math.ceil(15 / weeklyLossKg));
  }
});

test('an applied floor keeps the post-limit pace and time aligned', () => {
  const result = analyse({ ...base, weightKg: 80, activityLevel: 'sedentary' }, { targetWeightKg: 70, weeklyLossKg: 1 });
  assert.equal(result.eligible, true);
  if (!result.eligible) return;
  const deficit = result.maintenanceKcal - 1500;
  assert.equal(result.plan.dailyCalorieTarget, 1500);
  assert.equal(result.plan.weeklyRateKg, deficit / 1100);
  assert.equal(result.plan.estimatedWeeks, Math.ceil(10 / result.plan.weeklyRateKg));
});

test('invalid inputs throw ValidationError', () => {
  assert.throws(() => analyse({ ...base, heightCm: 20 }), ValidationError);
  assert.throws(() => analyse({ ...base, weightKg: Number.NaN }), ValidationError);
  assert.throws(() => analyse(base, { targetWeightKg: 5 }), ValidationError);
  assert.throws(() => analyse(base, { weeklyLossKg: 2 }), ValidationError);
});
