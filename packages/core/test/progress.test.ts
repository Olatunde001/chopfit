import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dayNumber,
  expectedWeightKg,
  summariseProgress,
  validateEntry,
  ValidationError,
  type ProgressInput,
  type WeightEntry,
} from '../src/index.ts';

const lose: ProgressInput = { direction: 'lose', planTargetKg: 80, plannedWeeklyRateKg: 0.6 };

function entries(start: string, weights: number[], stepDays = 7): WeightEntry[] {
  const startDay = dayNumber(start);
  return weights.map((kg, i) => {
    const d = new Date((startDay + i * stepDays) * 86_400_000);
    return { id: String(i), date: d.toISOString().slice(0, 10), weightKg: kg };
  });
}

test('dayNumber rejects malformed and impossible dates', () => {
  assert.throws(() => dayNumber('2026-13-01'), ValidationError);
  assert.throws(() => dayNumber('2026-02-30'), ValidationError);
  assert.throws(() => dayNumber('28/11/2026'), ValidationError);
  assert.equal(dayNumber('2026-11-29') - dayNumber('2026-11-28'), 1);
});

test('validateEntry checks weight range', () => {
  assert.throws(() => validateEntry({ date: '2026-11-28', weightKg: 5 }), ValidationError);
  assert.doesNotThrow(() => validateEntry({ date: '2026-11-28', weightKg: 80 }));
});

test('no entries gives an insufficient-data summary', () => {
  const s = summariseProgress([], lose);
  assert.equal(s.status, 'insufficient_data');
  assert.equal(s.entryCount, 0);
  assert.equal(s.latestKg, null);
});

test('a single entry cannot produce a weekly rate', () => {
  const s = summariseProgress(entries('2026-11-01', [90]), lose);
  assert.equal(s.status, 'insufficient_data');
  assert.equal(s.recentWeeklyRateKg, null);
});

test('steady loss at the planned rate is on track', () => {
  const s = summariseProgress(entries('2026-11-01', [90, 89.4, 88.8, 88.2]), lose);
  assert.equal(s.status, 'on_track');
  assert.equal(s.recentWeeklyRateKg, -0.6);
  assert.equal(s.changeKg, -1.8);
  assert.equal(s.fractionComplete, 0.18);
});

test('loss above the safe limit is flagged as too fast', () => {
  const s = summariseProgress(entries('2026-11-01', [90, 88.5, 87, 85.5]), lose);
  assert.equal(s.status, 'too_fast');
});

test('slow loss is reported as slower than plan', () => {
  const s = summariseProgress(entries('2026-11-01', [90, 89.8, 89.6, 89.4]), lose);
  assert.equal(s.status, 'slower_than_plan');
});

test('flat weight is a stall and rising weight is the wrong direction', () => {
  assert.equal(summariseProgress(entries('2026-11-01', [90, 90, 90]), lose).status, 'stalled');
  assert.equal(summariseProgress(entries('2026-11-01', [90, 90.6, 91.2]), lose).status, 'wrong_direction');
});

test('fraction complete is clamped to 0–1', () => {
  const s = summariseProgress(entries('2026-11-01', [90, 95]), lose);
  assert.equal(s.fractionComplete, 0);
  const done = summariseProgress(entries('2026-11-01', [90, 75]), lose);
  assert.equal(done.fractionComplete, 1);
});

test('only the last 28 days feed the weekly rate', () => {
  // Old fast drop, then a stable recent month.
  const old = entries('2026-08-01', [100, 95]);
  const recent = entries('2026-10-01', [90, 90, 90, 90, 90]);
  const s = summariseProgress([...old, ...recent], lose);
  assert.equal(s.status, 'stalled');
});

test('maintain plan flags drifting weight', () => {
  const maintain: ProgressInput = { direction: 'maintain', planTargetKg: 70, plannedWeeklyRateKg: 0 };
  assert.equal(summariseProgress(entries('2026-11-01', [70, 70.1, 70]), maintain).status, 'on_track');
  assert.equal(summariseProgress(entries('2026-11-01', [70, 71, 72]), maintain).status, 'drifting');
});

test('expectedWeightKg follows the planned rate and stops at the target', () => {
  const plan: ProgressInput = { direction: 'lose', planTargetKg: 80, plannedWeeklyRateKg: 0.5 };
  assert.equal(expectedWeightKg('2026-01-01', 90, '2026-01-01', plan), 90);
  assert.equal(expectedWeightKg('2026-01-01', 90, '2026-01-15', plan), 89);
  assert.equal(expectedWeightKg('2026-01-01', 90, '2027-01-01', plan), 80);
  assert.equal(expectedWeightKg('2026-01-10', 90, '2026-01-01', plan), null);
  const gain: ProgressInput = { direction: 'gain', planTargetKg: 60, plannedWeeklyRateKg: 0.25 };
  assert.equal(expectedWeightKg('2026-01-01', 55, '2026-01-29', gain), 56);
  assert.equal(expectedWeightKg('2026-01-01', 70, '2026-02-01', { ...plan, direction: 'maintain' }), null);
});
