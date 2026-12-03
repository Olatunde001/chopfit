import type { Direction } from './types.ts';

// ---- Types -------------------------------------------------------------

export type WorkoutLevel = 'beginner' | 'intermediate' | 'advanced';
export type WorkoutSetting = 'home' | 'gym';
export type ExerciseKind = 'cardio' | 'strength' | 'mobility';

export interface Exercise {
  id: string;
  name: string;
  kind: ExerciseKind;
  /**
   * Approximate metabolic equivalent (MET), based on typical values in the Compendium of Physical Activities.
   * Entered from general knowledge and not re-checked against the Compendium in this project.
   */
  met: number;
  cue?: string;
  description?: string;
}

export type SessionId = 'full_a' | 'full_b' | 'upper' | 'lower' | 'cardio' | 'intervals' | 'core_mobility';

type Block =
  | { exerciseId: string; type: 'timed'; minutes: number }
  | { exerciseId: string; type: 'sets'; sets: number; reps?: number; seconds?: number };

interface SessionDef {
  id: SessionId;
  name: string;
  focus: string;
  home: readonly Block[];
  gym: readonly Block[];
}

export interface PlannedBlock {
  exerciseId: string;
  name: string;
  cue?: string;
  /** Human-readable prescription, e.g. "3 × 12" or "20 min". */
  prescription: string;
  minutes: number;
  kcal: number;
  effort: { type: 'timed'; seconds: number } | { type: 'reps'; sets: number; reps: number } | { type: 'hold'; sets: number; seconds: number };
}

export interface PlannedSession {
  sessionId: SessionId;
  name: string;
  focus: string;
  blocks: PlannedBlock[];
  minutes: number;
  kcal: number;
  /** Minutes of aerobic activity (cardio blocks) in the session. */
  aerobicMinutes: number;
  hasStrength: boolean;
}

export interface WeekSummary {
  sessions: number;
  totalMinutes: number;
  totalKcal: number;
  aerobicMinutes: number;
  strengthDays: number;
  /** WHO adult guideline: 150+ minutes of moderate aerobic activity and 2+ days of muscle strengthening per week. */
  meetsAerobicGuideline: boolean;
  meetsStrengthGuideline: boolean;
}

export interface WorkoutWeek {
  /** Seven entries, Monday (index 0) to Sunday; null is a rest day. */
  days: (PlannedSession | null)[];
  summary: WeekSummary;
  daysPerWeek: number;
  /** Plain-language notes about changes the planner made for safety. */
  adjustments: string[];
}

export interface WorkoutOptions {
  level: WorkoutLevel;
  setting: WorkoutSetting;
  /** Requested training days per week, 2–6. */
  daysPerWeek: number;
  /** Body weight in kg, used for calorie estimates. */
  weightKg: number;
  /** From the weight plan; shifts emphasis slightly. Defaults to 'maintain'. */
  goal?: Direction;
}

// ---- Exercise library --------------------------------------------------

const ex = (id: string, name: string, kind: ExerciseKind, met: number, cue?: string, description?: string): Exercise => ({
  id,
  name,
  kind,
  met,
  ...(cue ? { cue } : {}),
  ...(description ? { description } : {}),
});

export const EXERCISES: readonly Exercise[] = [
  // Cardio
  ex('walk_easy', 'Easy walk (warm-up)', 'cardio', 2.8, 'Walk at an easy pace to warm up. Keep your shoulders relaxed and breathe steadily.'),
  ex('brisk_walk', 'Brisk walk', 'cardio', 4.3, 'Fast enough that you can talk but not sing.', 'Walk quickly enough that you can talk but not sing. Land softly and swing your arms.'),
  ex('jog', 'Jog', 'cardio', 7.0, 'Keep a pace where you can still speak in short sentences.', 'Jog at a comfortable pace where you can still speak in short sentences.'),
  ex('walk_jog_intervals', 'Walk/jog intervals', 'cardio', 5.5, '1 minute jog, 2 minutes brisk walk, repeat.', 'Alternate one minute of jogging with two minutes of brisk walking, then repeat.'),
  ex('skipping', 'Skipping rope', 'cardio', 8.8, 'Short bursts are fine; rest when you need to.', 'Skip with light hops, keeping your elbows close to your sides. Rest whenever you need to.'),
  ex('treadmill_incline', 'Treadmill incline walk', 'cardio', 5.3, 'Walk on a treadmill with a slight incline at a steady, sustainable pace.'),
  ex('stationary_bike', 'Stationary bike', 'cardio', 6.8, 'Pedal smoothly at a moderate resistance and keep your upper body relaxed.'),
  ex('elliptical', 'Elliptical trainer', 'cardio', 5.0, 'Glide on the pedals while moving opposite arm and leg. Stay tall and controlled.'),
  ex('hiit_bodyweight', 'Bodyweight intervals', 'cardio', 8.0, '40 seconds work, 20 seconds rest: high knees, squat jumps, mountain climbers.', 'Perform 40 seconds of work and 20 seconds of rest through high knees, squat jumps, and mountain climbers.'),

  // Strength: bodyweight
  ex('squat', 'Bodyweight squat', 'strength', 3.8, 'Chest up, knees track over toes.', 'Stand with feet under your shoulders, then sit your hips down and back. Keep your chest up.'),
  ex('pushup', 'Push-up (knees down if needed)', 'strength', 3.8, 'Body in one line from head to knees or heels.', 'Keep your body in one line and lower your chest with control. Use your knees if needed.'),
  ex('lunge', 'Reverse lunge', 'strength', 3.8, 'Step back, lower under control, alternate legs.', 'Step back and lower both knees under control, then return. Alternate legs.'),
  ex('glute_bridge', 'Glute bridge', 'strength', 3.5, 'Lie on your back with knees bent, then lift your hips without arching your lower back.'),
  ex('plank', 'Plank', 'strength', 3.5, 'Hold a straight line; stop if your lower back sags.', 'Hold a straight line from head to heels or knees. Stop if your lower back sags.'),
  ex('step_up', 'Step-up (sturdy step)', 'strength', 4.0, 'Plant one foot on a sturdy step and drive through it to stand. Alternate legs.'),
  ex('superman', 'Back extension (superman)', 'strength', 3.5, 'Lie face down and lift your arms and legs slightly while keeping your neck neutral.'),
  ex('dead_bug', 'Dead bug', 'strength', 3.5, 'Lie on your back and extend opposite arm and leg while keeping your core braced.'),
  ex('tricep_dip', 'Chair/bench triceps dip', 'strength', 3.8, 'Place your hands on a stable bench edge, then bend your elbows to lower and lift your hips.'),

  // Strength: gym
  ex('goblet_squat', 'Goblet squat (dumbbell)', 'strength', 5.0, 'Hold one dumbbell at your chest and squat with an upright torso.'),
  ex('db_bench_press', 'Dumbbell bench press', 'strength', 5.0, 'Lower dumbbells beside your chest, then press them up over your chest.'),
  ex('db_row', 'One-arm dumbbell row', 'strength', 5.0, 'Brace on a bench and pull the dumbbell toward your hip with control.'),
  ex('db_shoulder_press', 'Dumbbell shoulder press', 'strength', 5.0, 'Press dumbbells overhead from shoulder height without leaning back.'),
  ex('romanian_deadlift', 'Romanian deadlift (dumbbells)', 'strength', 5.0, 'Hinge at the hips with dumbbells close to your legs, then stand tall.'),
  ex('lat_pulldown', 'Lat pulldown', 'strength', 5.0, 'Pull the bar down by drawing your elbows toward your sides.'),
  ex('leg_press', 'Leg press', 'strength', 5.0, 'Push through your feet to extend your legs, without locking your knees.'),
  ex('cable_row', 'Seated cable row', 'strength', 5.0, 'Sit tall, reach forward, then pull the handle toward your ribs.'),

  // Mobility
  ex('stretch', 'Stretching (cool-down)', 'mobility', 2.3, 'Hold each stretch for 20–30 seconds; never bounce.', 'Hold each stretch gently for 20 to 30 seconds. Never bounce.'),
  ex('yoga_flow', 'Gentle mobility flow', 'mobility', 2.5, 'Move slowly through gentle mobility poses while breathing steadily.'),
];

const EX_BY_ID: ReadonlyMap<string, Exercise> = new Map(EXERCISES.map((e) => [e.id, e]));

export function getExercise(id: string): Exercise {
  const found = EX_BY_ID.get(id);
  if (!found) throw new Error(`Unknown exercise id: ${id}`);
  return found;
}

// ---- Session templates -------------------------------------------------

const t = (exerciseId: string, minutes: number): Block => ({ exerciseId, type: 'timed', minutes });
const s = (exerciseId: string, sets: number, reps?: number, seconds?: number): Block => ({
  exerciseId,
  type: 'sets',
  sets,
  ...(reps !== undefined ? { reps } : {}),
  ...(seconds !== undefined ? { seconds } : {}),
});

// Set and rep counts here are for an intermediate lifter; the planner rescales them by level.
export const SESSIONS: readonly SessionDef[] = [
  {
    id: 'full_a',
    name: 'Full body A',
    focus: 'Legs, chest and core',
    home: [s('squat', 3, 12), s('pushup', 3, 10), s('glute_bridge', 3, 12), s('plank', 3, undefined, 30)],
    gym: [s('goblet_squat', 3, 10), s('db_bench_press', 3, 10), s('cable_row', 3, 10), s('plank', 3, undefined, 30)],
  },
  {
    id: 'full_b',
    name: 'Full body B',
    focus: 'Hips, back and shoulders',
    home: [s('lunge', 3, 10), s('tricep_dip', 3, 10), s('superman', 3, 12), s('dead_bug', 3, 10)],
    gym: [s('romanian_deadlift', 3, 10), s('db_shoulder_press', 3, 10), s('lat_pulldown', 3, 10), s('dead_bug', 3, 10)],
  },
  {
    id: 'upper',
    name: 'Upper body',
    focus: 'Chest, back, shoulders and arms',
    home: [s('pushup', 4, 10), s('tricep_dip', 3, 10), s('superman', 3, 12), s('plank', 3, undefined, 30)],
    gym: [s('db_bench_press', 4, 10), s('lat_pulldown', 3, 10), s('db_shoulder_press', 3, 10), s('db_row', 3, 10)],
  },
  {
    id: 'lower',
    name: 'Lower body',
    focus: 'Legs and glutes',
    home: [s('squat', 4, 12), s('lunge', 3, 10), s('step_up', 3, 10), s('glute_bridge', 3, 15)],
    gym: [s('leg_press', 4, 12), s('romanian_deadlift', 3, 10), s('goblet_squat', 3, 10), s('glute_bridge', 3, 15)],
  },
  {
    id: 'cardio',
    name: 'Steady cardio',
    focus: 'Heart and endurance',
    home: [t('brisk_walk', 30)],
    gym: [t('treadmill_incline', 15), t('stationary_bike', 15)],
  },
  {
    id: 'intervals',
    name: 'Interval cardio',
    focus: 'Fitness and calorie burn',
    home: [t('walk_jog_intervals', 20), t('skipping', 5)],
    gym: [t('stationary_bike', 12), t('elliptical', 8)],
  },
  {
    id: 'core_mobility',
    name: 'Core and mobility',
    focus: 'Core strength, flexibility and recovery',
    home: [s('plank', 3, undefined, 30), s('dead_bug', 3, 10), s('superman', 3, 12), t('yoga_flow', 12)],
    gym: [s('plank', 3, undefined, 30), s('dead_bug', 3, 10), t('yoga_flow', 12)],
  },
];

const SESSION_BY_ID: ReadonlyMap<SessionId, SessionDef> = new Map(SESSIONS.map((x) => [x.id, x]));

/** Which sessions run, in order, for each number of training days. */
const PATTERNS: Record<number, readonly SessionId[]> = {
  2: ['full_a', 'cardio'],
  3: ['full_a', 'cardio', 'full_b'],
  4: ['upper', 'cardio', 'lower', 'intervals'],
  5: ['upper', 'cardio', 'lower', 'intervals', 'full_a'],
  6: ['upper', 'lower', 'cardio', 'full_a', 'intervals', 'core_mobility'],
};

/** Weekday positions (Monday = 0) used for each number of training days, leaving rest days spread out. */
const DAY_POSITIONS: Record<number, readonly number[]> = {
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 5],
  5: [0, 1, 3, 4, 5],
  6: [0, 1, 2, 4, 5, 6],
};

// ---- Planning ----------------------------------------------------------

const WARMUP_MINUTES = 5;
const COOLDOWN_MINUTES = 5;
const MIN_SETS_TIME = 2; // minutes per set including rest
const MAX_BEGINNER_DAYS = 4;

const LEVEL_CARDIO_FACTOR: Record<WorkoutLevel, number> = { beginner: 0.75, intermediate: 1, advanced: 1.25 };
const LEVEL_SETS: Record<WorkoutLevel, number> = { beginner: 2, intermediate: 3, advanced: 4 };

const roundTo5 = (n: number): number => Math.max(10, Math.round(n / 5) * 5);

function burn(met: number, weightKg: number, minutes: number): number {
  return Math.round((met * weightKg * minutes) / 60);
}

function planBlock(block: Block, o: WorkoutOptions, goal: Direction): PlannedBlock {
  const exercise = getExercise(block.exerciseId);
  const weightKg = o.weightKg;

  if (block.type === 'timed') {
    const goalFactor = goal === 'lose' ? 1.15 : goal === 'gain' ? 0.8 : 1;
    const isMobility = exercise.kind === 'mobility';
    const minutes = isMobility ? block.minutes : roundTo5(block.minutes * LEVEL_CARDIO_FACTOR[o.level] * goalFactor);
    return {
      exerciseId: exercise.id,
      name: exercise.name,
      ...(exercise.cue ? { cue: exercise.cue } : {}),
      prescription: `${minutes} min`,
      effort: { type: 'timed', seconds: minutes * 60 },
      minutes,
      kcal: burn(exercise.met, weightKg, minutes),
    };
  }

  // Strength block: level sets the volume; a "gain" goal adds a set (capped at 5).
  const sets = Math.min(5, LEVEL_SETS[o.level] + (goal === 'gain' && o.level !== 'beginner' ? 1 : 0));
  const minutes = sets * MIN_SETS_TIME;
  const reps = o.level === 'beginner' ? Math.max(8, (block.reps ?? 10) - 2) : (block.reps ?? 10);
  const seconds = block.seconds === undefined ? undefined
    : o.level === 'beginner' ? Math.max(20, block.seconds - 10) : block.seconds;
  return {
    exerciseId: exercise.id,
    name: exercise.name,
    ...(exercise.cue ? { cue: exercise.cue } : {}),
    prescription: seconds === undefined ? `${sets} × ${reps}` : `${sets} × ${seconds} sec`,
    effort: seconds === undefined ? { type: 'reps', sets, reps } : { type: 'hold', sets, seconds },
    minutes,
    kcal: burn(exercise.met, weightKg, minutes),
  };
}

function planSession(id: SessionId, o: WorkoutOptions, goal: Direction): PlannedSession {
  const def = SESSION_BY_ID.get(id)!;
  const core = (o.setting === 'gym' ? def.gym : def.home).map((b) => planBlock(b, o, goal));

  const bookend = (exerciseId: string, minutes: number): PlannedBlock => {
    const e = getExercise(exerciseId);
    return {
      exerciseId,
      name: e.name,
      ...(e.cue ? { cue: e.cue } : {}),
      prescription: `${minutes} min`,
      effort: { type: 'timed', seconds: minutes * 60 },
      minutes,
      kcal: burn(e.met, o.weightKg, minutes),
    };
  };

  // Mobility-only sessions need no extra warm-up or stretch.
  const needsBookends = id !== 'core_mobility';
  const blocks = needsBookends
    ? [bookend('walk_easy', WARMUP_MINUTES), ...core, bookend('stretch', COOLDOWN_MINUTES)]
    : core;

  const aerobicMinutes = core
    .filter((b) => getExercise(b.exerciseId).kind === 'cardio')
    .reduce((sum, b) => sum + b.minutes, 0);

  return {
    sessionId: id,
    name: def.name,
    focus: def.focus,
    blocks,
    minutes: blocks.reduce((sum, b) => sum + b.minutes, 0),
    kcal: blocks.reduce((sum, b) => sum + b.kcal, 0),
    aerobicMinutes,
    hasStrength: core.some((b) => getExercise(b.exerciseId).kind === 'strength'),
  };
}

export function planWorkoutWeek(options: WorkoutOptions): WorkoutWeek {
  if (!Number.isFinite(options.weightKg) || options.weightKg < 30 || options.weightKg > 400) {
    throw new RangeError('weightKg must be between 30 and 400.');
  }
  if (!Number.isInteger(options.daysPerWeek) || options.daysPerWeek < 2 || options.daysPerWeek > 6) {
    throw new RangeError('daysPerWeek must be a whole number between 2 and 6.');
  }

  const adjustments: string[] = [];
  let days = options.daysPerWeek;
  if (options.level === 'beginner' && days > MAX_BEGINNER_DAYS) {
    days = MAX_BEGINNER_DAYS;
    adjustments.push(`As a beginner your plan starts at ${MAX_BEGINNER_DAYS} training days per week to allow recovery. Increase it as you adapt.`);
  }

  const goal: Direction = options.goal ?? 'maintain';
  let pattern = [...PATTERNS[days]!];
  if (options.level === 'beginner' && pattern.includes('intervals')) {
    pattern = pattern.map((id) => (id === 'intervals' ? 'cardio' : id));
    adjustments.push('Interval sessions are replaced with steady cardio until you have built a base.');
  }

  const positions = DAY_POSITIONS[days]!;
  const week: (PlannedSession | null)[] = Array.from({ length: 7 }, () => null);
  pattern.forEach((id, i) => {
    week[positions[i]!] = planSession(id, options, goal);
  });

  const sessions = week.filter((d): d is PlannedSession => d !== null);
  const aerobicMinutes = sessions.reduce((sum, d) => sum + d.aerobicMinutes, 0);
  const strengthDays = sessions.filter((d) => d.hasStrength).length;

  return {
    days: week,
    daysPerWeek: days,
    adjustments,
    summary: {
      sessions: sessions.length,
      totalMinutes: sessions.reduce((sum, d) => sum + d.minutes, 0),
      totalKcal: sessions.reduce((sum, d) => sum + d.kcal, 0),
      aerobicMinutes,
      strengthDays,
      meetsAerobicGuideline: aerobicMinutes >= 150,
      meetsStrengthGuideline: strengthDays >= 2,
    },
  };
}
