import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EXERCISES,
  SESSIONS,
  getExercise,
  planWorkoutWeek,
  type WorkoutLevel,
  type WorkoutOptions,
  type WorkoutSetting,
} from '../src/index.ts';

const base: WorkoutOptions = { level: 'intermediate', setting: 'home', daysPerWeek: 4, weightKg: 80 };
const trainingDays = (w: ReturnType<typeof planWorkoutWeek>) => w.days.filter((d) => d !== null);

test('exercise library is well formed and every session references real exercises', () => {
  const ids = new Set<string>();
  for (const e of EXERCISES) {
    assert.ok(!ids.has(e.id), `duplicate ${e.id}`);
    ids.add(e.id);
    assert.ok(e.met >= 1.5 && e.met <= 12, `${e.id} MET looks wrong`);
  }
  for (const s of SESSIONS) {
    for (const block of [...s.home, ...s.gym]) assert.ok(ids.has(block.exerciseId), `${s.id}: ${block.exerciseId}`);
  }
});

test('calorie estimate follows MET x weight x hours', () => {
  const week = planWorkoutWeek({ ...base, daysPerWeek: 2 });
  const cardio = week.days.find((d) => d?.sessionId === 'cardio')!;
  const walk = cardio.blocks.find((b) => b.exerciseId === 'brisk_walk')!;
  assert.equal(walk.minutes, 30);
  assert.equal(walk.kcal, Math.round((getExercise('brisk_walk').met * 80 * 30) / 60));
  assert.equal(cardio.kcal, cardio.blocks.reduce((s, b) => s + b.kcal, 0));
  assert.equal(cardio.minutes, cardio.blocks.reduce((s, b) => s + b.minutes, 0));
});

test('heavier people burn proportionally more for the same plan', () => {
  const light = planWorkoutWeek({ ...base, weightKg: 60 }).summary.totalKcal;
  const heavy = planWorkoutWeek({ ...base, weightKg: 120 }).summary.totalKcal;
  assert.ok(heavy > light * 1.8 && heavy < light * 2.2);
});

test('number of training days matches the request and rest days exist', () => {
  for (const days of [2, 3, 4]) {
    for (const level of ['beginner', 'intermediate', 'advanced'] as WorkoutLevel[]) {
      const w = planWorkoutWeek({ ...base, level, daysPerWeek: days });
      assert.equal(trainingDays(w).length, days);
      assert.equal(w.days.length, 7);
      assert.ok(w.days.some((d) => d === null), 'at least one rest day');
    }
  }
  for (const days of [5, 6]) {
    const w = planWorkoutWeek({ ...base, level: 'advanced', daysPerWeek: days });
    assert.equal(trainingDays(w).length, days);
    assert.ok(w.days.filter((d) => d === null).length >= 1);
  }
});

test('beginners are capped at four days with an explanation', () => {
  const w = planWorkoutWeek({ ...base, level: 'beginner', daysPerWeek: 6 });
  assert.equal(w.daysPerWeek, 4);
  assert.equal(trainingDays(w).length, 4);
  assert.ok(w.adjustments.some((a) => a.includes('4 training days')));
});

test('beginners never get interval or jogging work', () => {
  for (const setting of ['home', 'gym'] as WorkoutSetting[]) {
    const w = planWorkoutWeek({ ...base, level: 'beginner', setting, daysPerWeek: 6 });
    for (const d of trainingDays(w)) {
      assert.notEqual(d!.sessionId, 'intervals');
      for (const b of d!.blocks) assert.ok(!['jog', 'skipping', 'walk_jog_intervals', 'hiit_bodyweight'].includes(b.exerciseId), b.exerciseId);
    }
  }
});

test('level scales strength volume', () => {
  const sets = (level: WorkoutLevel) => {
    const w = planWorkoutWeek({ ...base, level, daysPerWeek: 3 });
    const a = w.days.find((d) => d?.sessionId === 'full_a')!;
    return a.blocks.find((b) => b.exerciseId === 'squat')!.prescription;
  };
  assert.equal(sets('beginner'), '2 × 10');
  assert.equal(sets('intermediate'), '3 × 12');
  assert.equal(sets('advanced'), '4 × 12');
});

test('goal shifts emphasis: losing adds cardio time, gaining adds strength volume', () => {
  const cardioMinutes = (goal: 'lose' | 'gain' | 'maintain') =>
    planWorkoutWeek({ ...base, daysPerWeek: 3, goal }).summary.aerobicMinutes;
  assert.ok(cardioMinutes('lose') > cardioMinutes('maintain'));
  assert.ok(cardioMinutes('gain') < cardioMinutes('maintain'));

  const squatSets = (goal: 'gain' | 'maintain') => {
    const w = planWorkoutWeek({ ...base, daysPerWeek: 3, goal });
    return w.days.find((d) => d?.sessionId === 'full_a')!.blocks.find((b) => b.exerciseId === 'squat')!.prescription;
  };
  assert.equal(squatSets('maintain'), '3 × 12');
  assert.equal(squatSets('gain'), '4 × 12');
});

test('gym and home settings use different exercises', () => {
  const home = planWorkoutWeek({ ...base, setting: 'home', daysPerWeek: 3 });
  const gym = planWorkoutWeek({ ...base, setting: 'gym', daysPerWeek: 3 });
  const ids = (w: typeof home) => new Set(trainingDays(w).flatMap((d) => d!.blocks.map((b) => b.exerciseId)));
  assert.ok(ids(home).has('squat') && !ids(home).has('goblet_squat'));
  assert.ok(ids(gym).has('goblet_squat') && !ids(gym).has('squat'));
});

test('every session has a warm-up and cool-down except the mobility session', () => {
  const w = planWorkoutWeek({ ...base, level: 'advanced', daysPerWeek: 6 });
  for (const d of trainingDays(w)) {
    if (d!.sessionId === 'core_mobility') continue;
    assert.equal(d!.blocks[0]!.exerciseId, 'walk_easy');
    assert.equal(d!.blocks[d!.blocks.length - 1]!.exerciseId, 'stretch');
  }
});

test('guideline flags reflect the plan honestly', () => {
  const light = planWorkoutWeek({ ...base, level: 'beginner', daysPerWeek: 2 });
  assert.equal(light.summary.meetsAerobicGuideline, false);
  assert.equal(light.summary.meetsStrengthGuideline, false);

  const full = planWorkoutWeek({ ...base, level: 'advanced', daysPerWeek: 5, goal: 'lose' });
  assert.equal(full.summary.meetsStrengthGuideline, true);
  assert.equal(full.summary.aerobicMinutes, full.days.reduce((s, d) => s + (d?.aerobicMinutes ?? 0), 0));
});

test('invalid inputs are rejected', () => {
  assert.throws(() => planWorkoutWeek({ ...base, daysPerWeek: 1 }), RangeError);
  assert.throws(() => planWorkoutWeek({ ...base, daysPerWeek: 7 }), RangeError);
  assert.throws(() => planWorkoutWeek({ ...base, daysPerWeek: 3.5 }), RangeError);
  assert.throws(() => planWorkoutWeek({ ...base, weightKg: 10 }), RangeError);
  assert.throws(() => planWorkoutWeek({ ...base, weightKg: Number.NaN }), RangeError);
});
