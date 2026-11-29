import { useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import {
  analyse,
  ValidationError,
  type ActivityLevel,
  type AnalysisResult,
  type Sex,
} from '@mealprep/core';
import { EmptyState, HeroArt } from './art.tsx';
import { BmiScale, EnergyBars, WeightRange } from './diagrams.tsx';
import { Icon, type IconName } from './icons.tsx';
import { Feedback } from './Feedback.tsx';
import { Meals } from './Meals.tsx';
import { Progress } from './Progress.tsx';
import { localDate } from './mealCheckIns.ts';
import { Workouts } from './Workouts.tsx';
import { LocalWeightRepository } from './repository.ts';
import { SyncedWeightRepository } from './sync.ts';
import { Account } from './Account.tsx';

const repo = new SyncedWeightRepository(new LocalWeightRepository());

type Tab = 'plan' | 'meals' | 'workouts' | 'progress';

const TABS: readonly Tab[] = ['plan', 'meals', 'workouts', 'progress'];
const TAB_LABEL: Record<Tab, string> = { plan: 'Plan', meals: 'Meals', workouts: 'Workouts', progress: 'Progress' };
const TAB_ICON: Record<Tab, IconName> = { plan: 'target', meals: 'bowl', workouts: 'dumbbell', progress: 'trend' };

interface FormState {
  sex: Sex;
  age: string;
  heightCm: string;
  weightKg: string;
  activity: ActivityLevel;
  target: string;
  planStartedOn?: string;
}

const STORAGE_KEY = 'fitplan.profile.v1';

const DEFAULTS: FormState = {
  sex: 'female',
  age: '',
  heightCm: '',
  weightKg: '',
  activity: 'light',
  target: '',
};

const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: 'Sedentary (little or no exercise)',
  light: 'Light (1–3 workouts per week)',
  moderate: 'Moderate (3–5 workouts per week)',
  active: 'Active (6–7 workouts per week)',
  very_active: 'Very active (physical job or twice-daily training)',
};

function loadForm(): FormState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

function saveForm(form: FormState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(form));
  } catch {
    /* storage unavailable: the app still works without persistence */
  }
}

function computeAnalysis(form: FormState): AnalysisResult | null {
  if ([form.age, form.heightCm, form.weightKg].some((v) => v.trim() === '')) return null;
  try {
    return analyse(
      {
        sex: form.sex,
        ageYears: Number(form.age),
        heightCm: Number(form.heightCm),
        weightKg: Number(form.weightKg),
        activityLevel: form.activity,
      },
      form.target.trim() === '' ? {} : { targetWeightKg: Number(form.target) },
    );
  } catch {
    return null;
  }
}

const STATUS_LABEL = {
  underweight: 'Underweight',
  healthy: 'Healthy range',
  overweight: 'Overweight',
  obese: 'Obese',
} as const;

export function App() {
  const [form, setForm] = useState<FormState>(loadForm);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('plan');
  const [dir, setDir] = useState<'forward' | 'back'>('forward');
  const [syncVersion, setSyncVersion] = useState(0);

  function goTo(next: Tab) {
    setDir(TABS.indexOf(next) >= TABS.indexOf(tab) ? 'forward' : 'back');
    setTab(next);
  }
  // The details the current plan was generated from; set on first load if valid, and on each successful submit.
  const [saved, setSaved] = useState<FormState | null>(() => {
    const f = loadForm();
    return computeAnalysis(f) ? f : null;
  });
  const savedAnalysis = useMemo(() => (saved ? computeAnalysis(saved) : null), [saved]);

  const set =<K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const required = [form.age, form.heightCm, form.weightKg];
    if (required.some((v) => v.trim() === '')) {
      setResult(null);
      setError('Please enter your age, height and weight.');
      return;
    }

    try {
      const res = analyse(
        {
          sex: form.sex,
          ageYears: Number(form.age),
          heightCm: Number(form.heightCm),
          weightKg: Number(form.weightKg),
          activityLevel: form.activity,
        },
        form.target.trim() === '' ? {} : { targetWeightKg: Number(form.target) },
      );
      setResult(res);
      const previous = savedAnalysis?.eligible ? savedAnalysis.plan : null;
      const sameGoal = res.eligible && previous
        && res.plan.direction === previous.direction
        && res.plan.planTargetKg === previous.planTargetKg
        && res.plan.weeklyRateKg === previous.weeklyRateKg
        && Number(form.weightKg) === Number(saved?.weightKg);
      const next = { ...form, planStartedOn: (sameGoal && saved?.planStartedOn) || localDate() };
      saveForm(next);
      setSaved(next);
    } catch (err) {
      setResult(null);
      setError(err instanceof ValidationError ? err.message : 'Something went wrong. Please check your entries.');
    }
  }

  return (
    <div className="app">
      <header className="hero">
        <HeroArt />
        <span className="beta-pill">Beta</span>
        <h1>ChopFit</h1>
        <p>Nigerian meals and workouts, built around your goal.</p>
      </header>

      <main className="panels" data-dir={dir}>
      {tab === 'meals' && (
        <div role="tabpanel" id="panel-meals" aria-labelledby="tab-meals">
          {!savedAnalysis ? (
            <EmptyState kind="meals" title="Set up your plan first">
              Enter your details on the Plan tab and ChopFit will size every meal to your daily calorie target.
            </EmptyState>
          ) : !savedAnalysis.eligible ? (
            <Results result={savedAnalysis} />
          ) : (
            <Meals analysis={savedAnalysis} />
          )}
        </div>
      )}

      {tab === 'workouts' && (
        <div role="tabpanel" id="panel-workouts" aria-labelledby="tab-workouts">
          {!savedAnalysis ? (
            <EmptyState kind="workouts" title="Set up your plan first">
              Enter your details on the Plan tab and your workouts will match your goal and body weight.
            </EmptyState>
          ) : !savedAnalysis.eligible ? (
            <Results result={savedAnalysis} />
          ) : (
            <Workouts analysis={savedAnalysis} weightKg={Number(saved?.weightKg)} />
          )}
        </div>
      )}

      {tab === 'progress' && (
        <div role="tabpanel" id="panel-progress" aria-labelledby="tab-progress">
          {!savedAnalysis ? (
            <EmptyState kind="progress" title="Set up your plan first">
              Enter your details on the Plan tab so your progress can be measured against a target.
            </EmptyState>
          ) : !savedAnalysis.eligible ? (
            <Results result={savedAnalysis} />
          ) : (
            <Progress key={syncVersion} analysis={savedAnalysis} currentWeightKg={Number(saved?.weightKg)} planStartedOn={saved?.planStartedOn} repo={repo} />
          )}
        </div>
      )}

      <div role="tabpanel" id="panel-plan" aria-labelledby="tab-plan" hidden={tab !== 'plan'}>
      <form className="card" onSubmit={onSubmit} noValidate>
        <h2>Your details</h2>
        <div className="grid">
          <div className="full">
            <label>Sex (used for calorie estimates)</label>
            <div className="segmented" role="radiogroup" aria-label="Sex">
              {(['female', 'male'] as const).map((s) => (
                <label key={s}>
                  <input
                    type="radio"
                    name="sex"
                    value={s}
                    checked={form.sex === s}
                    onChange={() => set('sex', s)}
                  />
                  <span>{s === 'female' ? 'Female' : 'Male'}</span>
                </label>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="age">Age (years)</label>
            <input id="age" inputMode="numeric" value={form.age} onChange={(e) => set('age', e.target.value)} />
          </div>
          <div>
            <label htmlFor="height">Height (cm)</label>
            <input id="height" inputMode="decimal" value={form.heightCm} onChange={(e) => set('heightCm', e.target.value)} />
          </div>
          <div>
            <label htmlFor="weight">Current weight (kg)</label>
            <input id="weight" inputMode="decimal" value={form.weightKg} onChange={(e) => set('weightKg', e.target.value)} />
          </div>
          <div>
            <label htmlFor="target">Target weight (kg, optional)</label>
            <input id="target" inputMode="decimal" value={form.target} onChange={(e) => set('target', e.target.value)} />
          </div>
          <div className="full">
            <label htmlFor="activity">Activity level</label>
            <select id="activity" value={form.activity} onChange={(e) => set('activity', e.target.value as ActivityLevel)}>
              {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((k) => (
                <option key={k} value={k}>{ACTIVITY_LABELS[k]}</option>
              ))}
            </select>
          </div>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" type="submit">Analyse my weight</button>
      </form>

      {result && <Results result={result} weightKg={Number(saved?.weightKg)} />}
      </div>
      </main>

      <Account
        onSynced={(reload) => {
          if (reload) window.location.reload();
          else setSyncVersion((v) => v + 1);
        }}
      />
      <Feedback tab={tab} />

      <p className="disclaimer">
        ChopFit provides general wellness information and is not medical advice. Consult a healthcare professional
        before starting a new diet or exercise programme.
      </p>

      <nav className="nav" aria-label="Sections">
        <div className="nav-inner" role="tablist" style={{ '--i': TABS.indexOf(tab) } as unknown as CSSProperties}>
          <span className="nav-pill" aria-hidden="true" />
          {TABS.map((t) => (
            <button
              key={t}
              role="tab"
              id={`tab-${t}`}
              aria-selected={tab === t}
              aria-controls={`panel-${t}`}
              className={tab === t ? 'tab active' : 'tab'}
              type="button"
              onClick={() => goTo(t)}
            >
              <Icon name={TAB_ICON[t]} />
              <span>{TAB_LABEL[t]}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

function Results({ result, weightKg }: { result: AnalysisResult; weightKg?: number }) {
  if (!result.eligible) {
    return (
      <section className="card" aria-live="polite">
        <h2>Not available</h2>
        <p>{result.message}</p>
      </section>
    );
  }

  const { plan } = result;
  const headline = plan.direction === 'maintain'
    ? `Your goal is to maintain ${plan.planTargetKg} kg`
    : `Your goal is ${plan.planTargetKg} kg`;

  return (
    <div className="results">
      <section className="card feature" aria-live="polite">
        <h2>{headline}</h2>
        <p className="hint">BMI reference range for your height</p>
        <BmiScale bmi={result.bmi} statusLabel={STATUS_LABEL[result.status]} />
        {weightKg !== undefined && Number.isFinite(weightKg) && (
          <WeightRange
            currentKg={weightKg}
            targetKg={plan.planTargetKg}
            minKg={result.healthyRange.minKg}
            maxKg={result.healthyRange.maxKg}
          />
        )}
        <div className="stats">
          <div className="stat">
            <div className="value">{result.bmi}</div>
            <p className="label">BMI</p>
          </div>
          <div className="stat">
            <div className="value">
              <span className={`badge ${result.status === 'healthy' ? 'healthy' : ''}`}>{STATUS_LABEL[result.status]}</span>
            </div>
            <p className="label">Status</p>
          </div>
        </div>
      </section>

      {plan.direction !== 'maintain' && (
        <section className="card">
          <h2>Your plan</h2>
          <div className="stats">
            <div className="stat">
              <div className="value">{plan.planTargetKg} kg</div>
              <p className="label">Plan target ({plan.kgToChange} kg to {plan.direction})</p>
            </div>
            <div className="stat">
              <div className="value">{plan.weeklyRateKg} kg</div>
              <p className="label">Per week</p>
            </div>
            <div className="stat">
              <div className="value">{plan.dailyCalorieTarget} kcal</div>
              <p className="label">Daily calories</p>
            </div>
            <div className="stat">
              <div className="value">{plan.weeklyRateKg > 0 ? `~${plan.estimatedWeeks} wks` : '—'}</div>
              <p className="label">Estimated time</p>
            </div>
          </div>
          <EnergyBars bmr={result.bmrKcal} maintenance={result.maintenanceKcal} target={plan.dailyCalorieTarget} />
        </section>
      )}

      {plan.direction === 'maintain' && (
        <section className="card">
          <h2>Your plan</h2>
          <p>Maintain your weight at about {result.maintenanceKcal} kcal per day.</p>
        </section>
      )}

      {result.warnings.length > 0 && (
        <section className="card">
          <h2>Things to know</h2>
          {result.warnings.map((w) => (
            <p className="warning" key={w.code}>{w.message}</p>
          ))}
        </section>
      )}
    </div>
  );
}
