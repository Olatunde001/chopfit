import { useMemo, useState } from 'react';
import {
  planWorkoutWeek,
  type EligibleResult,
  type PlannedSession,
  type WorkoutLevel,
  type WorkoutSetting,
} from '@mealprep/core';
import { KIND_ICON, WeekBars, type SessionKind, type WeekDay } from './diagrams.tsx';
import { Icon } from './icons.tsx';

const SETTINGS_KEY = 'fitplan.workout.settings.v1';
const DONE_KEY = 'fitplan.workout.done.v1';

interface Settings {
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
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
    if (raw && ['beginner', 'intermediate', 'advanced'].includes(raw.level) && ['home', 'gym'].includes(raw.setting)) {
      const d = Number(raw.daysPerWeek);
      return { level: raw.level, setting: raw.setting, daysPerWeek: Number.isInteger(d) && d >= 2 && d <= 6 ? d : 3 };
    }
  } catch {
    /* fall through to defaults */
  }
  return DEFAULT_SETTINGS;
}

export function loadDone(): Set<string> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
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

export function Workouts({ analysis, weightKg }: { analysis: EligibleResult; weightKg: number }) {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [done, setDone] = useState<Set<string>>(loadDone);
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
    saveJson(SETTINGS_KEY, next);
  }

  function toggle(dayIndex: number) {
    const key = `${weekStart}:${dayIndex}`;
    const next = new Set(done);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setDone(next);
    saveJson(DONE_KEY, [...next]);
  }

  const sessionDays = week.days.map((d, i) => ({ d, i })).filter((x): x is { d: PlannedSession; i: number } => x.d !== null);
  const completed = sessionDays.filter(({ i }) => done.has(`${weekStart}:${i}`)).length;
  const { summary } = week;

  return (
    <>
      <section className="card">
        <h2>Workout settings</h2>
        <div className="grid">
          <div>
            <label htmlFor="w-level">Experience</label>
            <select id="w-level" value={settings.level} onChange={(e) => update('level', e.target.value as WorkoutLevel)}>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>
          <div>
            <label htmlFor="w-setting">Where you train</label>
            <select id="w-setting" value={settings.setting} onChange={(e) => update('setting', e.target.value as WorkoutSetting)}>
              <option value="home">Home / outdoors (no equipment)</option>
              <option value="gym">Gym</option>
            </select>
          </div>
          <div className="full">
            <label htmlFor="w-days">Days per week</label>
            <select id="w-days" value={settings.daysPerWeek} onChange={(e) => update('daysPerWeek', Number(e.target.value))}>
              {[2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>{n} days</option>
              ))}
            </select>
          </div>
        </div>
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

      {week.days.map((session, i) => {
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
                <ul className="items">
                  {session.blocks.map((b, bi) => (
                    <li key={`${b.exerciseId}-${bi}`}>
                      <span>
                        {b.name}
                        {b.cue && <span className="portion">{b.cue}</span>}
                      </span>
                      <span>{b.prescription}</span>
                    </li>
                  ))}
                </ul>
                <label className="check">
                  <input type="checkbox" checked={done.has(key)} onChange={() => toggle(i)} />
                  <span>Mark {WEEKDAYS[i]}'s session as done</span>
                </label>
              </>
            )}
          </section>
        );
      })}

      <p className="hint">
        Calorie burn is an estimate from standard activity values and your body weight. Stop if you feel chest pain,
        dizziness or unusual shortness of breath. If you have a heart, joint or other medical condition, or are pregnant,
        check with a doctor before starting.
      </p>
    </>
  );
}
