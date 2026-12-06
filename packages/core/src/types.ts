export type Sex = 'male' | 'female';

export type ActivityLevel =
  | 'sedentary'
  | 'light'
  | 'moderate'
  | 'active'
  | 'very_active';

export interface Profile {
  sex: Sex;
  ageYears: number;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
}

export type WeightStatus = 'underweight' | 'healthy' | 'overweight' | 'obese';

export type Direction = 'lose' | 'gain' | 'maintain';

export type WarningCode =
  | 'target_below_healthy_range'
  | 'target_above_healthy_range'
  | 'calorie_floor_applied'
  | 'calorie_floor_prevents_progress'
  | 'bmi_limitations'
  | 'consult_professional';

export interface Warning {
  code: WarningCode;
  message: string;
}

export interface HealthyRange {
  minKg: number;
  maxKg: number;
}

export interface Plan {
  direction: Direction;
  /** Weight the plan works towards (may differ from the user's requested target). */
  planTargetKg: number;
  /** Absolute kg between current weight and plan target. */
  kgToChange: number;
  weeklyRateKg: number;
  dailyCalorieAdjustment: number;
  dailyCalorieTarget: number;
  estimatedWeeks: number;
}

export interface IneligibleResult {
  eligible: false;
  reason: 'under_18';
  message: string;
}

export interface EligibleResult {
  eligible: true;
  bmi: number;
  status: WeightStatus;
  healthyRange: HealthyRange;
  /** kg to lose (positive) or gain (negative) to enter the healthy range; 0 if already within it. */
  kgToHealthyRange: number;
  bmrKcal: number;
  activityMultiplier: number;
  maintenanceKcal: number;
  plan: Plan;
  warnings: Warning[];
}

export type AnalysisResult = IneligibleResult | EligibleResult;

export interface AnalyseOptions {
  /** The user's own target weight in kg. Optional; defaults to the nearest healthy-range boundary. */
  targetWeightKg?: number;
  /** Requested loss rate. Omit for the automatic pace. */
  weeklyLossKg?: number;
}

export type MealScanMode = 'fast' | 'accurate';
export type MealScanOilLevel = 'none' | 'light' | 'regular' | 'heavy';

export interface MealMacros {
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface MealScanItem extends MealMacros {
  name: string;
  portion_label: string;
  estimated_grams: number;
  calories: number;
  oil_level: MealScanOilLevel;
}

export interface MealScanResult {
  mode: MealScanMode;
  meal_name: string;
  confidence: 'high' | 'medium' | 'low';
  oil_assumption: 'light' | 'regular' | 'heavy' | 'mixed';
  hidden_oil_warning: string;
  items: MealScanItem[];
  total_calories: number;
  macros: MealMacros;
}
