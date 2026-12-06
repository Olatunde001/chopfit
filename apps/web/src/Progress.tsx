import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  expectedWeightKg,
  planWorkoutWeek,
  summariseProgress,
  ValidationError,
  type EligibleResult,
  type WeightEntry,
} from '@mealprep/core';
import { EmptyState } from './art.tsx';
import { ProgressRing } from './diagrams.tsx';
import type { WeightRepository } from './repository.ts';
import { WeightChart } from './WeightChart.tsx';
import { completedThisWeek, loadDone, loadSettings } from './Workouts.tsx';

import { formatMealPortion, loadMealCheckIns } from './mealCheckIns.ts';
import { currentWeek, formatDate } from './dates.ts';
import { formatCalories } from './calories.ts';

const STATUS_BADGE: Record<string, string> = {
  on_track: 'On track',
  slower_than_plan: 'Slower than plan',
  stalled: 'Stalled',
  wrong_direction: 'Off course',
  too_fast: 'Too fast',
  drifting: 'Drifting',
  insufficient_data: 'Building data',
};

interface Props {
  analysis: EligibleResult;
  today: string;
  currentWeightKg: number;
  planStartedOn?: string;
  repo: WeightRepository;
}

function PlanCheck({ analysis, entries, currentWeightKg, planStartedOn, today }: Omit<Props, 'repo'> & { entries: WeightEntry[] }) {
  const { plan } = analysis;
  const last = entries[entries.length - 1];
  const expected = last && planStartedOn && last.date > planStartedOn ? expectedWeightKg(
    planStartedOn, currentWeightKg, last.date, {
      direction: plan.direction,
      planTargetKg: plan.planTargetKg,
      plannedWeeklyRateKg: plan.weeklyRateKg,
    },
  ) : null;

  const { weekStart, todayIndex } = currentWeek(today);
  const meals = Object.entries(loadMealCheckIns()).filter(([key]) => {
    const date = key.slice(0, 10);
    return date >= weekStart && date <= today;
  }).sort(([a], [b]) => b.slice(0, 10).localeCompare(a.slice(0, 10)));
  const workouts = completedThisWeek(loadDone(), weekStart, todayIndex);
  const week = planWorkoutWeek({ ...loadSettings(), weightKg: currentWeightKg, goal: plan.direction });
  const weighIns = entries.filter((entry) => entry.date >= weekStart && entry.date <= today);
  const firstWeight = weighIns[0];
  const recentWeight = weighIns[weighIns.length - 1];
  const weightChange = firstWeight && recentWeight && firstWeight.date !== recentWeight.date
    ? Math.round((recentWeight.weightKg - firstWeight.weightKg) * 10) / 10 : null;


  return (
    <section className="card feature">
      <h2>This week</h2>
      <div className="stats">
        <div className="stat">
          <div className="value">{formatCalories(plan.dailyCalorieTarget)} kcal</div>
          <p className="label">Daily eating target</p>
        </div>
        <div className="stat">
          <div className="value">{workouts.length}</div>
          <p className="label">Workouts completed · {week.summary.sessions} planned</p>
        </div>
        <div className="stat">
          <div className="value">{meals.length}</div>
          <p className="label">Meals logged</p>
        </div>
        <div className="stat">
          <div className="value">{weightChange === null ? '—' : `${weightChange > 0 ? '+' : ''}${weightChange} kg`}</div>
          <p className="label">{weightChange === null ? 'Log two weigh-ins this week to see a change' : 'Change between this week’s first and latest weigh-ins'}</p>
        </div>
        {last && expected !== null && (
          <div className="stat">
            <div className="value">{expected} kg</div>
            <p className="label">Plan expects by {formatDate(last.date)}</p>
          </div>
        )}
      </div>
      {meals.length > 0 && (
        <details>
          <summary>Meals logged this week</summary>
          <ul>{meals.map(([key, meal]) => <li key={key}>{formatDate(key.slice(0, 10))} · {meal.name}{meal.portion ? ` · ${formatMealPortion(meal.portion)}` : ''}</li>)}</ul>
        </details>
      )}
      {workouts.length > 0 && (
        <details>
          <summary>Completed workouts this week</summary>
          <ul>{workouts.map((workout) => <li key={workout.key}>{formatDate(workout.date)} · {workout.name}</li>)}</ul>
        </details>
      )}
      {expected !== null && (
        <p className="gap-note">Estimated plan weight by {last && formatDate(last.date)} is {expected} kg. Use your trend to put individual weigh-ins in context.</p>
      )}
      {plan.direction === 'maintain' && (
        <p className="gap-note">For maintenance, look at how your weight trends around your goal over time.</p>
      )}
    </section>
  );
}

export function Progress({ analysis, currentWeightKg, planStartedOn, repo, today }: Props) {
  const [entries, setEntries] = useState<WeightEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [date, setDate] = useState('');
  const [weight, setWeight] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    repo.list().then((list) => {
      if (!cancelled) {
        setEntries(list);
        setLoaded(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [repo]);

  const summary = useMemo(
    () =>
      summariseProgress(planStartedOn ? entries.filter((entry) => entry.date >= planStartedOn) : entries, {
        direction: analysis.plan.direction,
        planTargetKg: analysis.plan.planTargetKg,
        plannedWeeklyRateKg: analysis.plan.weeklyRateKg,
      }),
    [entries, analysis, planStartedOn],
  );

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (weight.trim() === '') {
      setError('Please enter your weight.');
      return;
    }
    try {
      await repo.upsert({ date: date || today, weightKg: Number(weight) });
      setEntries(await repo.list());
      setWeight('');
    } catch (err) {
      setError(err instanceof ValidationError ? err.message : 'Could not save this entry.');
    }
  }

  async function onDelete(id: string) {
    await repo.remove(id);
    setEntries(await repo.list());
  }

  const rate = summary.recentWeeklyRateKg;
  const change = summary.changeKg;
  const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

  return (
    <>
      <form className="card" onSubmit={onSubmit} noValidate>
        <h2>Log your weight</h2>
        <div className="grid">
          <div>
            <label htmlFor="log-date">Date</label>
            <input id="log-date" type="date" value={date || today} max={today} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label htmlFor="log-weight">Weight (kg)</label>
            <input
              id="log-weight"
              inputMode="decimal"
              placeholder={entries.length === 0 ? String(currentWeightKg) : String(entries[entries.length - 1]?.weightKg ?? '')}
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
            />
          </div>
        </div>
        <p className="hint">Logging a date that already has an entry replaces it.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" type="submit">Save entry</button>
      </form>

      {loaded && entries.length === 0 && (
        <EmptyState kind="progress" title="No weigh-ins yet">
          Save your first weight above. Your chart and weekly trend appear here.
        </EmptyState>
      )}

      {loaded && entries.length > 0 && (
        <section className="card" aria-live="polite">
          <h2>
            Your progress{' '}
            <span className={`badge status-${summary.status}`}>{STATUS_BADGE[summary.status]}</span>
          </h2>
          <p>{summary.message}</p>
          {summary.fractionComplete !== null && (
            <div className="ring-card">
              <ProgressRing fraction={summary.fractionComplete} caption={`of the way to ${analysis.plan.planTargetKg} kg`} />
              <p className="ring-caption">
                <strong>{Math.round(summary.fractionComplete * 100)}% of the way</strong>
                <span>to your {analysis.plan.planTargetKg} kg target</span>
              </p>
            </div>
          )}
          <div className="stats">
            <div className="stat">
              <div className="value">{entries[entries.length - 1]?.weightKg} kg</div>
              <p className="label">Latest</p>
            </div>
            <div className="stat">
              <div className="value">{change === null ? '—' : `${signed(change)} kg`}</div>
              <p className="label">{planStartedOn ? 'Since first weigh-in on this plan' : 'Since first entry'}</p>
            </div>
            <div className="stat">
              <div className="value">{rate === null ? '—' : `${signed(rate)} kg`}</div>
              <p className="label">Per week (last 4 weeks)</p>
            </div>
          </div>
          <WeightChart
            entries={entries}
            targetKg={analysis.plan.planTargetKg}
            healthyMinKg={analysis.healthyRange.minKg}
            healthyMaxKg={analysis.healthyRange.maxKg}
          />
        </section>
      )}

      <PlanCheck today={today} analysis={analysis} entries={entries} currentWeightKg={currentWeightKg} planStartedOn={planStartedOn} />

      {loaded && entries.length > 0 && (
        <section className="card">
          <h2>History</h2>
          <table className="history">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Weight</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {[...entries].reverse().map((e) => (
                <tr key={e.id}>
                  <td>{formatDate(e.date, { year: 'numeric' })}</td>
                  <td>{e.weightKg} kg</td>
                  <td>
                    <button className="link" type="button" onClick={() => onDelete(e.id)} aria-label={`Delete entry for ${formatDate(e.date)}`}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
