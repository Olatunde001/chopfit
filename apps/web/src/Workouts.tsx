import { appStorage } from './deviceData.ts';
import { useMemo, useState } from 'react';
import {
  planWorkoutWeek,
  dayNumber,
  type EligibleResult,
  type PlannedSession,
  type WorkoutLevel,
  type WorkoutSetting,
} from '@mealprep/core';
import { KIND_ICON, WeekBars, type SessionKind, type WeekDay } from './diagrams.tsx';
import { Icon } from './icons.tsx';
import { ExerciseDemo } from './ExerciseDemo.tsx';
import { WorkoutPlayer } from './WorkoutPlayer.tsx';

const SETTINGS_KEY = 'fitplan.workout.settings.v1';
const DONE_KEY = 'fitplan.workout.done.v1';

export interface Settings {
  level: WorkoutLevel;
  setting: WorkoutSetting;
  daysPerWeek: number;
}

const DEFAULT_SETTINGS: Settings = { level: 'beginner', setting: 'home', daysPerWeek: 3 };
function kindOf(session: PlannedSession): SessionKind {
  if (session.sessionId === 'cardio' || session.sessionId === 'intervals') return 'cardio';
  if (session.sessionId === 'core_mobility') return 'mobility';
  return 'strength';
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(appStorage.getItem(SETTINGS_KEY) ?? 'null');
    if (raw && ['beginner', 'intermediate', 'advanced'].includes(raw.level) && ['home', 'gym'].includes(raw.setting)) {
      const d = Number(raw.daysPerWeek);
      return { level: raw.level, setting: raw.setting, daysPerWeek: Number.isInteger(d) && d >= 2 && d <= 6 ? d : 3 };
    }
  } catch {
    /* fall through to defaults */
  }
  return DEFAULT_SETTINGS;
}

type WorkoutLog = { key: string; date: string; sessionId: string; name: string };

export function loadDone(): Map<string, WorkoutLog | null> {
  try {
    const raw: unknown = JSON.parse(appStorage.getItem(DONE_KEY) ?? '[]');
    const entries = new Map<string, WorkoutLog | null>();
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (typeof item === 'string') entries.set(item, null);
        else if (item && typeof item.key === 'string' && typeof item.name === 'string') entries.set(item.key, item);
      }
    }
    return entries;
  } catch {
    return new Map();
  }
}

export function completedThisWeek(done: ReturnType<typeof loadDone>, weekStart: string, todayIndex: number) {
  return WEEKDAYS.slice(0, todayIndex + 1).flatMap((weekday, index) => {
    const key = `${weekStart}:${index}`;
    if (!done.has(key)) return [];
    const date = new Date((dayNumber(weekStart) + index) * 86_400_000).toISOString().slice(0, 10);
    return [done.get(key) ?? { key, date, name: `${weekday} session`, sessionId: '' }];
  });
}

function saveJson(key: string, value: unknown): void {
  try {
    appStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* progress just won't persist */
  }
}

/** Monday of the current week as YYYY-MM-DD, plus today's weekday index (Monday = 0). */
export function currentWeek(): { weekStart: string; todayIndex: number } {
  const now = new Date();
  const todayIndex = (now.getDay() + 6) % 7;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - todayIndex);
  const mm = String(monday.getMonth() + 1).padStart(2, '0');
  const dd = String(monday.getDate()).padStart(2, '0');
  return { weekStart: `${monday.getFullYear()}-${mm}-${dd}`, todayIndex };
}

export function saveWorkoutSettings(settings: Settings) {
  saveJson(SETTINGS_KEY, settings);
}

export function WorkoutSettingsFields({ settings, onChange }: {
  settings: Settings;
  onChange: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
}) {
  return (
        <div className="grid">
          <div>
            <label htmlFor="w-level">Experience</label>
            <select id="w-level" value={settings.level} onChange={(e) => onChange('level', e.target.value as WorkoutLevel)}>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>
          <div>
            <label htmlFor="w-setting">Where you train</label>
            <select id="w-setting" value={settings.setting} onChange={(e) => onChange('setting', e.target.value as WorkoutSetting)}>
              <option value="home">Home / outdoors (no equipment)</option>
              <option value="gym">Gym</option>
            </select>
          </div>
          <div className="full">
            <label htmlFor="w-days">Days per week</label>
            <select id="w-days" value={settings.daysPerWeek} onChange={(e) => onChange('daysPerWeek', Number(e.target.value))}>
              {[2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>{n} days</option>
              ))}
            </select>
          </div>
        </div>
  );
}

export function Workouts({ analysis, weightKg }: { analysis: EligibleResult; weightKg: number }) {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [done, setDone] = useState(loadDone);
  const [activeWorkout, setActiveWorkout] = useState<{ dayIndex: number; weekStart: string; session: PlannedSession } | null>(null);
  const { weekStart, todayIndex } = currentWeek();

  const week = useMemo(
    () =>
      planWorkoutWeek({
        ...settings,
        weightKg,
        goal: analysis.plan.direction,
      }),
    [settings, weightKg, analysis.plan.direction],
  );

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    const next = { ...settings, [key]: value };
    setSettings(next);
    saveWorkoutSettings(next);
  }

  function logWorkout(dayIndex: number, session: PlannedSession, startDate: string, completed: boolean) {
    const key = `${startDate}:${dayIndex}`;
    const next = new Map(done);
    if (!completed) next.delete(key);
    else next.set(key, {
      key,
      date: new Date((dayNumber(startDate) + dayIndex) * 86_400_000).toISOString().slice(0, 10),
      sessionId: session.sessionId,
      name: session.name,
    });
    setDone(next);
    saveJson(DONE_KEY, [...next].map(([key, entry]) => entry ?? key));
  }

  const completed = completedThisWeek(done, weekStart, todayIndex).length;
  const { summary } = week;

  return (
    <>
      <section className="card">
        <h2>Workout settings</h2>
        <WorkoutSettingsFields settings={settings} onChange={update} />
        {week.adjustments.map((a) => (
          <p className="warning" key={a}>{a}</p>
        ))}
      </section>

      <section className="card" aria-live="polite">
        <h2>This week</h2>
        <div className="stats">
          <div className="stat">
            <div className="value">{completed} / {summary.sessions}</div>
            <p className="label">Sessions done</p>
          </div>
          <div className="stat">
            <div className="value">{summary.totalMinutes} min</div>
            <p className="label">Planned training</p>
          </div>
          <div className="stat">
            <div className="value">~{summary.totalKcal} kcal</div>
            <p className="label">Estimated burn</p>
          </div>
        </div>
        <WeekBars
          days={week.days.map(
            (d, i): WeekDay => ({
              label: WEEKDAYS[i]!.slice(0, 3),
              minutes: d ? d.minutes : null,
              kind: d ? kindOf(d) : null,
              done: d !== null && done.has(`${weekStart}:${i}`),
              today: i === todayIndex,
            }),
          )}
        />
        <p className="hint">
          Aerobic time: {summary.aerobicMinutes} min (WHO guideline for adults: 150+ min of moderate activity per week).
          Strength days: {summary.strengthDays} (guideline: 2 or more).{' '}
          {summary.meetsAerobicGuideline && summary.meetsStrengthGuideline
            ? 'This plan meets both.'
            : 'This plan is a starting point; build towards the guideline gradually.'}
        </p>
      </section>

      {[todayIndex, ...WEEKDAYS.map((_, i) => i).filter((i) => i !== todayIndex)].map((i) => {
        const session = week.days[i];
        const key = `${weekStart}:${i}`;
        const isToday = i === todayIndex;
        return (
          <section className={isToday ? 'card today' : 'card'} key={WEEKDAYS[i]}>
            <h2>
              {session && (
                <span className={`chip ${kindOf(session)}`}><Icon name={KIND_ICON[kindOf(session)]} size={18} /></span>
              )}
              {WEEKDAYS[i]}
              {isToday && <span className="badge healthy">Today</span>}
              {session && <span className="kcal">{session.minutes} min, about {session.kcal} kcal</span>}
            </h2>
            {!session ? (
              <p className="hint">Rest day. Light walking and good sleep help recovery.</p>
            ) : (
              <>
                <p className="meal-name">{session.name} <span className="portion inline">{session.focus}</span></p>
                {i <= todayIndex && !done.has(key) && (
                  <button type="button" className="primary" onClick={() => setActiveWorkout({ dayIndex: i, weekStart, session })}>
                    Start {WEEKDAYS[i]}'s workout
                  </button>
                )}
                <details className="workout-preview">
                  <summary>Preview {session.blocks.length} exercises</summary>
                  {session.blocks.map((block) => (
                    <details className="exercise-preview" key={block.exerciseId}>
                      <summary>
                        <span>{block.name}</span>
                        <span>{block.effort.type === 'timed' ? block.prescription : `${block.prescription}${block.effort.type === 'reps' ? ' reps' : ''} · ~${block.minutes} min incl. rest`}</span>
                      </summary>
                      <ExerciseDemo exerciseId={block.exerciseId} name={block.name} />
                      {block.cue && <p className="hint">{block.cue}</p>}
                    </details>
                  ))}
                </details>
                <label className="check">
                  <input type="checkbox" disabled={i > todayIndex} checked={done.has(key)} onChange={(event) => logWorkout(i, session, weekStart, event.currentTarget.checked)} />
                  <span>{done.get(key)?.sessionId !== session.sessionId && done.get(key)
                    ? `Logged: ${done.get(key)?.name}`
                    : `Mark ${WEEKDAYS[i]}'s session as done`}</span>
                </label>
              </>
            )}
          </section>
        );
      })}

      {activeWorkout && (
        <WorkoutPlayer
          session={activeWorkout.session}
          onClose={() => setActiveWorkout(null)}
          onComplete={() => logWorkout(activeWorkout.dayIndex, activeWorkout.session, activeWorkout.weekStart, true)}
        />
      )}

      <p className="hint">
        Calorie burn is an estimate from standard activity values and your body weight. Stop if you feel chest pain,
        dizziness or unusual shortness of breath. If you have a heart, joint or other medical condition, or are pregnant,
        check with a doctor before starting.
      </p>
    </>
  );
}
