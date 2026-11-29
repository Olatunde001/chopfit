import type { Direction } from './types.ts';
import { ValidationError } from './analysis.ts';

export interface WeightEntry {
  id: string;
  /** Calendar date as YYYY-MM-DD (local to the user). One entry per day. */
  date: string;
  weightKg: number;
}

export type ProgressStatus =
  | 'insufficient_data'
  | 'on_track'
  | 'slower_than_plan'
  | 'stalled'
  | 'wrong_direction'
  | 'too_fast'
  | 'drifting';

export interface ProgressInput {
  direction: Direction;
  planTargetKg: number;
  plannedWeeklyRateKg: number;
}

export interface ProgressSummary {
  entryCount: number;
  startKg: number | null;
  latestKg: number | null;
  /** latest minus start (negative = weight lost). */
  changeKg: number | null;
  /** Fraction (0–1) of the distance from first entry to plan target that has been covered. */
  fractionComplete: number | null;
  /** Signed kg per week over the last 28 days (negative = losing). Null until there is enough data. */
  recentWeeklyRateKg: number | null;
  status: ProgressStatus;
  message: string;
}

const RECENT_WINDOW_DAYS = 28;
const MIN_SPAN_DAYS_FOR_RATE = 7;
const MAX_LOSS_KG_PER_WEEK = 1;
const MAX_GAIN_KG_PER_WEEK = 0.5;
const STALL_THRESHOLD_KG_PER_WEEK = 0.1;

const round1 = (n: number): number => Math.round(n * 10) / 10;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Days since epoch for a YYYY-MM-DD string. Throws ValidationError if the date is not real. */
export function dayNumber(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new ValidationError('Date must be in YYYY-MM-DD format.');
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    throw new ValidationError('That date does not exist.');
  }
  return Math.floor(ms / 86_400_000);
}

export function validateEntry(entry: Pick<WeightEntry, 'date' | 'weightKg'>): void {
  dayNumber(entry.date);
  if (!Number.isFinite(entry.weightKg) || entry.weightKg < 30 || entry.weightKg > 400) {
    throw new ValidationError('Weight (kg) must be a number between 30 and 400.');
  }
}

export function sortEntries(entries: readonly WeightEntry[]): WeightEntry[] {
  return [...entries].sort((a, b) => dayNumber(a.date) - dayNumber(b.date));
}

/** Least-squares slope of weight against day, returned in kg per week. */
function weeklySlope(points: { day: number; kg: number }[]): number | null {
  const n = points.length;
  if (n < 2) return null;
  const meanX = points.reduce((s, p) => s + p.day, 0) / n;
  const meanY = points.reduce((s, p) => s + p.kg, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.day - meanX) * (p.kg - meanY);
    den += (p.day - meanX) ** 2;
  }
  if (den === 0) return null;
  return (num / den) * 7;
}

export function summariseProgress(entries: readonly WeightEntry[], input: ProgressInput): ProgressSummary {
  const sorted = sortEntries(entries);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  if (!first || !last) {
    return {
      entryCount: 0,
      startKg: null,
      latestKg: null,
      changeKg: null,
      fractionComplete: null,
      recentWeeklyRateKg: null,
      status: 'insufficient_data',
      message: 'Log your first weight to start tracking progress.',
    };
  }

  const lastDay = dayNumber(last.date);
  const recent = sorted
    .filter((e) => lastDay - dayNumber(e.date) <= RECENT_WINDOW_DAYS)
    .map((e) => ({ day: dayNumber(e.date), kg: e.weightKg }));
  const spanDays = recent.length > 1 ? (recent[recent.length - 1]?.day ?? 0) - (recent[0]?.day ?? 0) : 0;
  const rate = spanDays >= MIN_SPAN_DAYS_FOR_RATE ? weeklySlope(recent) : null;

  const changeKg = round1(last.weightKg - first.weightKg);

  let fractionComplete: number | null = null;
  const totalDistance = input.planTargetKg - first.weightKg;
  if (input.direction !== 'maintain' && totalDistance !== 0) {
    const covered = (last.weightKg - first.weightKg) / totalDistance;
    fractionComplete = Math.min(1, Math.max(0, round2(covered)));
  }

  const base = {
    entryCount: sorted.length,
    startKg: first.weightKg,
    latestKg: last.weightKg,
    changeKg,
    fractionComplete,
    recentWeeklyRateKg: rate === null ? null : round2(rate),
  };

  if (rate === null) {
    return {
      ...base,
      status: 'insufficient_data',
      message: 'Keep logging. Weekly trends appear once you have entries spanning at least a week.',
    };
  }

  const { status, message } = classify(rate, last.weightKg, input);
  return { ...base, status, message };
}

function classify(
  rate: number,
  latestKg: number,
  input: ProgressInput,
): { status: ProgressStatus; message: string } {
  const abs = Math.abs(rate);

  if (input.direction === 'maintain') {
    return abs <= 0.25
      ? { status: 'on_track', message: 'Your weight is stable, in line with your plan.' }
      : { status: 'drifting', message: 'Your weight is changing while your plan is to maintain. Review your calories and activity.' };
  }

  const wantLoss = input.direction === 'lose';
  const moving = wantLoss ? -rate : rate; // positive = moving in the planned direction

  if (moving < -STALL_THRESHOLD_KG_PER_WEEK) {
    return {
      status: 'wrong_direction',
      message: wantLoss
        ? 'Your weight has been trending up recently. Small fluctuations are normal; review your intake if this continues.'
        : 'Your weight has been trending down recently. Consider increasing your intake.',
    };
  }
  if (moving < STALL_THRESHOLD_KG_PER_WEEK) {
    return { status: 'stalled', message: 'Your weight has been steady recently. Plateaus are common; stay consistent.' };
  }

  const safeLimit = wantLoss
    ? Math.min(MAX_LOSS_KG_PER_WEEK, latestKg * 0.01)
    : MAX_GAIN_KG_PER_WEEK;
  if (moving > safeLimit) {
    return {
      status: 'too_fast',
      message: wantLoss
        ? 'You are losing weight faster than the recommended safe rate. Consider eating a little more, and speak to a healthcare professional if this continues.'
        : 'You are gaining weight faster than planned. Consider a smaller surplus.',
    };
  }
  if (moving < input.plannedWeeklyRateKg * 0.5) {
    return { status: 'slower_than_plan', message: 'Progress is slower than planned, but still in the right direction.' };
  }
  return { status: 'on_track', message: 'You are on track with your plan.' };
}

/**
 * Where the plan expects the user's weight to be on `date`, given the first logged weight.
 * Moves at the planned weekly rate in the plan's direction and stops at the plan target.
 * Returns null for 'maintain' plans or when `date` is before the first entry.
 */
export function expectedWeightKg(
  firstDate: string,
  firstKg: number,
  date: string,
  plan: ProgressInput,
): number | null {
  if (plan.direction === 'maintain') return null;
  const days = dayNumber(date) - dayNumber(firstDate);
  if (days < 0) return null;
  const moved = (plan.plannedWeeklyRateKg * days) / 7;
  const raw = plan.direction === 'lose' ? firstKg - moved : firstKg + moved;
  const bounded = plan.direction === 'lose' ? Math.max(raw, plan.planTargetKg) : Math.min(raw, plan.planTargetKg);
  return Math.round(bounded * 10) / 10;
}
