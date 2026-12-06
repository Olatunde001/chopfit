import type {
  ActivityLevel,
  AnalyseOptions,
  AnalysisResult,
  Direction,
  HealthyRange,
  Plan,
  Profile,
  Warning,
  WeightStatus,
} from './types.ts';

// ---- Constants ---------------------------------------------------------

const HEALTHY_BMI_MIN = 18.5;
const HEALTHY_BMI_MAX = 24.9;

/** Approximate energy content of 1 kg of body weight change. */
const KCAL_PER_KG = 7700;
const DAILY_KCAL_PER_WEEKLY_KG = KCAL_PER_KG / 7;

/** Minimum daily intake the app will ever recommend without professional supervision. */
const CALORIE_FLOOR = { male: 1500, female: 1200 } as const;

const ACTIVITY_MULTIPLIER: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

const MAX_LOSS_KG_PER_WEEK = 1;
const MIN_LOSS_KG_PER_WEEK = 0.25;
const GAIN_KG_PER_WEEK = 0.25;

// ---- Helpers -----------------------------------------------------------

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

function assertRange(name: string, value: number, min: number, max: number): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new ValidationError(`${name} must be a number between ${min} and ${max}.`);
  }
}

function validate(profile: Profile): void {
  assertRange('Age', profile.ageYears, 0, 120);
  assertRange('Height (cm)', profile.heightCm, 100, 250);
  assertRange('Weight (kg)', profile.weightKg, 30, 400);
  if (!Object.hasOwn(ACTIVITY_MULTIPLIER, profile.activityLevel)) throw new ValidationError('Choose an activity level.');
  if (profile.sex !== 'male' && profile.sex !== 'female') throw new ValidationError('Choose a sex for the calorie calculation.');
}

// ---- Core calculations -------------------------------------------------

export function calculateBmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return round1(weightKg / (m * m));
}

export function classifyBmi(bmi: number): WeightStatus {
  if (bmi < HEALTHY_BMI_MIN) return 'underweight';
  if (bmi <= HEALTHY_BMI_MAX) return 'healthy';
  if (bmi < 30) return 'overweight';
  return 'obese';
}

export function healthyWeightRange(heightCm: number): HealthyRange {
  const m2 = (heightCm / 100) ** 2;
  return {
    // Round the lower bound up and the upper bound down so the range never overstates what is healthy.
    minKg: Math.ceil(HEALTHY_BMI_MIN * m2 * 10) / 10,
    maxKg: Math.floor(HEALTHY_BMI_MAX * m2 * 10) / 10,
  };
}

/** Mifflin-St Jeor basal metabolic rate (kcal/day). */
export function calculateBmr(p: Pick<Profile, 'sex' | 'weightKg' | 'heightCm' | 'ageYears'>): number {
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.ageYears;
  return Math.round(base + (p.sex === 'male' ? 5 : -161));
}

export function calculateMaintenanceKcal(profile: Profile): number {
  return Math.round(calculateBmr(profile) * ACTIVITY_MULTIPLIER[profile.activityLevel]);
}

// ---- Analysis ----------------------------------------------------------

export function analyse(profile: Profile, options: AnalyseOptions = {}): AnalysisResult {
  validate(profile);

  if (profile.ageYears < 18) {
    return {
      eligible: false,
      reason: 'under_18',
      message:
        'Weight targets and calorie plans are only available to users aged 18 and over. ' +
        'Please speak with a doctor or registered dietitian for guidance.',
    };
  }

  if (options.targetWeightKg !== undefined) {
    assertRange('Target weight (kg)', options.targetWeightKg, 30, 400);
  }

  if (options.weeklyLossKg !== undefined) assertRange('Weekly loss (kg)', options.weeklyLossKg, MIN_LOSS_KG_PER_WEEK, MAX_LOSS_KG_PER_WEEK);

  const bmi = calculateBmi(profile.weightKg, profile.heightCm);
  const status = classifyBmi(bmi);
  const healthyRange = healthyWeightRange(profile.heightCm);
  const warnings: Warning[] = [
    {
      code: 'bmi_limitations',
      message:
        'BMI is a general screening measure. It can misjudge very muscular people and varies across ethnic groups.',
    },
  ];

  // kg to lose (+) or gain (-) to reach the healthy range
  let kgToHealthyRange = 0;
  if (profile.weightKg > healthyRange.maxKg) kgToHealthyRange = profile.weightKg - healthyRange.maxKg;
  else if (profile.weightKg < healthyRange.minKg) kgToHealthyRange = profile.weightKg - healthyRange.minKg;

  // Decide the plan target. A user target below the healthy range is never used as-is.
  let planTargetKg: number;
  if (options.targetWeightKg === undefined) {
    planTargetKg = Math.min(Math.max(profile.weightKg, healthyRange.minKg), healthyRange.maxKg);
  } else if (options.targetWeightKg < healthyRange.minKg) {
    planTargetKg = healthyRange.minKg;
    warnings.push({
      code: 'target_below_healthy_range',
      message: `Your target is below the healthy range for your height (${healthyRange.minKg}–${healthyRange.maxKg} kg). The plan works towards ${healthyRange.minKg} kg instead.`,
    });
    warnings.push({
      code: 'consult_professional',
      message: 'If you want to go below this range, please consult a doctor or registered dietitian first.',
    });
  } else {
    planTargetKg = options.targetWeightKg;
    if (planTargetKg > healthyRange.maxKg) {
      warnings.push({
        code: 'target_above_healthy_range',
        message: `Your target is above the healthy range (${healthyRange.minKg}–${healthyRange.maxKg} kg). It can work as a first milestone.`,
      });
    }
  }

  const maintenance = calculateMaintenanceKcal(profile);
  const bmr = calculateBmr(profile);
  const delta = round1(planTargetKg - profile.weightKg);
  const direction: Direction = delta < 0 ? 'lose' : delta > 0 ? 'gain' : 'maintain';

  const plan = buildPlan({ profile, direction, delta, planTargetKg, maintenance, warnings, weeklyLossKg: options.weeklyLossKg });

  return {
    eligible: true,
    bmi,
    status,
    healthyRange,
    kgToHealthyRange: round1(kgToHealthyRange),
    bmrKcal: bmr,
    activityMultiplier: ACTIVITY_MULTIPLIER[profile.activityLevel],
    maintenanceKcal: maintenance,
    plan,
    warnings,
  };
}

function buildPlan(args: {
  profile: Profile;
  direction: Direction;
  delta: number;
  planTargetKg: number;
  maintenance: number;
  warnings: Warning[];
  weeklyLossKg?: number;
}): Plan {
  const { profile, direction, delta, planTargetKg, maintenance, warnings, weeklyLossKg } = args;
  const floor = CALORIE_FLOOR[profile.sex];
  const automaticLoss = Math.min(MAX_LOSS_KG_PER_WEEK, Math.max(MIN_LOSS_KG_PER_WEEK, profile.weightKg * 0.0075));
  const requestedRate = direction === 'lose' ? -(weeklyLossKg ?? automaticLoss) : direction === 'gain' ? GAIN_KG_PER_WEEK : 0;
  const requestedTarget = maintenance + Math.sign(requestedRate) * Math.round(Math.abs(requestedRate) * DAILY_KCAL_PER_WEEKLY_KG);
  const dailyCalorieTarget = Math.max(floor, requestedTarget);
  const dailyCalorieAdjustment = dailyCalorieTarget - maintenance;
  const directionalAdjustment = direction === 'lose' ? -dailyCalorieAdjustment : direction === 'gain' ? dailyCalorieAdjustment : 0;
  const weeklyRateKg = Math.max(0, directionalAdjustment / DAILY_KCAL_PER_WEEKLY_KG);
  const kgToChange = Math.abs(delta);

  if (requestedTarget < floor) {
    const minimum = new Intl.NumberFormat('en-NG').format(floor);
    const noDeficit = direction === 'lose' && weeklyRateKg === 0;
    warnings.push({
      code: noDeficit ? 'calorie_floor_prevents_progress' : 'calorie_floor_applied',
      message: noDeficit
        ? `Estimated maintenance is at or below the ${minimum} kcal minimum. This plan cannot set a calorie deficit.`
        : direction === 'lose'
          ? `The ${minimum} kcal daily minimum reduces your weekly loss pace.`
          : `The daily target is held at the ${minimum} kcal minimum.`,
    });
  }

  return {
    direction,
    planTargetKg,
    kgToChange,
    weeklyRateKg,
    dailyCalorieAdjustment,
    dailyCalorieTarget,
    estimatedWeeks: directionalAdjustment > 0 ? Math.ceil(kgToChange * DAILY_KCAL_PER_WEEKLY_KG / directionalAdjustment) : 0,
  };
}
