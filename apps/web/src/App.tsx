import { appStorage } from './deviceData.ts';
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import {
  analyse,
  PROTEIN_OPTIONS,
  type ProteinChoice,
  ValidationError,
  type ActivityLevel,
  type AnalysisResult,
  type EligibleResult,
  type Sex,
} from '@mealprep/core';
import { BrandMark, EmptyState, TabIllustration } from './art.tsx';
import { BmiScale, EnergyBars, WeightRange } from './diagrams.tsx';
import { Icon, type IconName } from './icons.tsx';
import { Feedback } from './Feedback.tsx';
import { Meals, ProteinPreference } from './Meals.tsx';
import { Appearance } from './Appearance.tsx';
import { GuestData } from './GuestData.tsx';
import { Progress } from './Progress.tsx';
import { loadMealCheckIns } from './mealCheckIns.ts';
import { currentWeek, formatDate, useLocalToday } from './dates.ts';
import { formatCalories, WORKOUT_CALORIE_NOTE } from './calories.ts';
import { completedThisWeek, loadDone, loadSettings, saveWorkoutSettings, WorkoutSettingsFields, Workouts, type Settings } from './Workouts.tsx';
import { LocalWeightRepository } from './repository.ts';
import { Reminders } from './Reminders.tsx';
import { loadOneSignal, needsHomeScreenForPush, REMINDER_PREFERENCE_CHANGED } from './pushSubscriptions.ts';

type Tab = 'plan' | 'meals' | 'workouts' | 'progress' | 'profile';

const TABS: readonly Tab[] = ['plan', 'meals', 'workouts', 'progress', 'profile'];
const TAB_LABEL: Record<Tab, string> = { plan: 'Plan', meals: 'Meals', workouts: 'Workouts', progress: 'Progress', profile: 'Profile' };
const TAB_ICON: Record<Tab, IconName> = { plan: 'target', meals: 'bowl', workouts: 'dumbbell', progress: 'trend', profile: 'user' };

interface FormState {
  sex: Sex;
  age: string;
  heightCm: string;
  weightKg: string;
  activity: ActivityLevel;
  target: string;
  weeklyLoss: string;
  mainMealProtein: ProteinChoice;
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
  weeklyLoss: '',
  mainMealProtein: 'rotate',
};

const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: 'Sedentary (little or no exercise)',
  light: 'Light (1–3 workouts per week)',
  moderate: 'Moderate (4–5 workouts per week)',
  active: 'Active (6–7 workouts per week)',
  very_active: 'Very active (physical job or twice-daily training)',
};

function loadForm(): FormState {
  try {
    const raw = appStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const stored = JSON.parse(raw);
    const protein = stored?.mainMealProtein;
    return {
      ...DEFAULTS, ...stored,
      mainMealProtein: typeof protein === 'string' && Object.hasOwn(PROTEIN_OPTIONS, protein) ? protein : 'as_listed',
    };
  } catch {
    return DEFAULTS;
  }
}

function saveForm(form: FormState): void {
  try {
    appStorage.setItem(STORAGE_KEY, JSON.stringify(form));
  } catch {
    /* storage unavailable: the app still works without persistence */
  }
}

function analyseForm(form: FormState, initialStep = false) {
  return analyse({
    sex: form.sex,
    ageYears: Number(form.age),
    heightCm: Number(form.heightCm),
    weightKg: Number(form.weightKg),
    activityLevel: form.activity,
  }, initialStep ? {} : {
    targetWeightKg: form.target.trim() ? Number(form.target) : undefined,
    weeklyLossKg: form.weeklyLoss ? Number(form.weeklyLoss) : undefined,
  });
}

function computeAnalysis(form: FormState): AnalysisResult | null {
  if ([form.age, form.heightCm, form.weightKg].some((value) => !value.trim())) return null;
  try {
    return analyseForm(form);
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

export function App({ account, signedIn = false, firstName, onSignIn, pushReminders = false }: {
  account?: ReactNode;
  signedIn?: boolean;
  firstName?: string;
  onSignIn?: () => void;
  pushReminders?: boolean;
}) {
  const today = useLocalToday();
  const [repo] = useState(() => new LocalWeightRepository());
  const [form, setForm] = useState<FormState>(loadForm);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [remindersEnabled, setRemindersEnabled] = useState<boolean>();
  const [tab, setTab] = useState<Tab>(() => {
    const destination = new URLSearchParams(window.location.search).get('tab');
    return destination === 'workouts' || destination === 'meals' ? destination : 'plan';
  });
  const [step, setStep] = useState(0);
  const [editing, setEditing] = useState(false);
  const [workoutSettings, setWorkoutSettings] = useState(loadSettings);
  const [dir, setDir] = useState<'forward' | 'back'>('forward');

  const goTo = useCallback((next: Tab) => {
    setDir(TABS.indexOf(next) >= TABS.indexOf(tab) ? 'forward' : 'back');
    setTab(next);
    requestAnimationFrame(() => {
      const panel = document.getElementById(`panel-${next}`);
      panel?.focus({ preventScroll: true });
      panel?.scrollIntoView({ block: 'start' });
    });
  }, [tab]);

  useEffect(() => {
    if (!pushReminders) {
      setRemindersEnabled(false);
      return;
    }
    let active = true;
    const syncPreference = () => {
      void fetch('/api/account?reminderPilot=1').then(async (response) => {
        if (!response.ok) throw new Error('Could not load reminder preference.');
        const preference = await response.json();
        if (active) setRemindersEnabled(Boolean(
          preference.ready && preference.enabled && preference.canAttach !== false && preference.subscriptionId,
        ));
      }).catch(() => {
        if (active) setRemindersEnabled(false);
      });
    };
    const onPreferenceChange = (event: Event) => {
      const enabled = (event as CustomEvent<{ enabled?: boolean }>).detail?.enabled;
      if (typeof enabled === 'boolean') setRemindersEnabled(enabled);
    };
    window.addEventListener(REMINDER_PREFERENCE_CHANGED, onPreferenceChange);
    syncPreference();
    return () => {
      active = false;
      window.removeEventListener(REMINDER_PREFERENCE_CHANGED, onPreferenceChange);
    };
  }, [pushReminders]);

  useEffect(() => {
    if (!pushReminders || !remindersEnabled || needsHomeScreenForPush()) return;
    let active = true;
    let cleanup: (() => void) | undefined;
    loadOneSignal().then(({ Notifications }) => {
      if (!active) return;
      const onClick: Parameters<typeof Notifications.addEventListener>[1] = ({ notification }) => {
        const destination = notification?.additionalData?.chopfitDestination;
        if (destination === 'workouts' || destination === 'meals' || destination === 'plan') goTo(destination);
      };
      Notifications.addEventListener('click', onClick);
      cleanup = () => Notifications.removeEventListener('click', onClick);
    }).catch(() => {
      // The reminder card displays setup errors.
    });
    return () => {
      active = false;
      cleanup?.();
    };
  }, [pushReminders, remindersEnabled, goTo]);

  useEffect(() => {
    if (!pushReminders || !remindersEnabled) return;
    const recordActivity = () => {
      if (document.visibilityState !== 'visible') return;
      void fetch('/api/account?reminderPilot=1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'activity' }),
        keepalive: true,
      }).catch(() => {});
    };
    recordActivity();
    document.addEventListener('visibilitychange', recordActivity);
    const heartbeat = window.setInterval(recordActivity, 300_000);
    return () => {
      document.removeEventListener('visibilitychange', recordActivity);
      window.clearInterval(heartbeat);
    };
  }, [pushReminders, remindersEnabled]);

  // The details the current plan was generated from; set on first load if valid, and on each successful submit.
  const [saved, setSaved] = useState<FormState | null>(() => {
    const f = loadForm();
    return computeAnalysis(f) ? f : null;
  });
  const savedAnalysis = useMemo(() => (saved ? computeAnalysis(saved) : null), [saved]);

  const set =<K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const guidedSetup = editing || (signedIn && !savedAnalysis);
  const setupTitles = ['About you', 'Your goal', 'Your training'];
  const training = tab === 'profile' ? loadSettings() : workoutSettings;

  function changeStep(next: number) {
    setError(null);
    setStep(next);
    requestAnimationFrame(() => document.getElementById('setup-heading')?.focus());
  }

  function updateProtein(choice: ProteinChoice) {
    if (!saved) return;
    const next = { ...saved, mainMealProtein: choice };
    saveForm(next);
    setSaved(next);
    set('mainMealProtein', choice);
  }

  function editProfile() {
    setForm(saved ?? loadForm());
    setWorkoutSettings(loadSettings());
    setEditing(true);
    changeStep(0);
    goTo('plan');
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const required = [form.age, form.heightCm, form.weightKg];
    if (required.some((v) => v.trim() === '')) {
      setResult(null);
      setError('Please enter your age, height and weight.');
      return;
    }

    let res: AnalysisResult;
    try {
      res = analyseForm(form, guidedSetup && step === 0);
    } catch (err) {
      setError(err instanceof ValidationError ? err.message : 'Something went wrong. Please check your entries.');
      return;
    }
    if (guidedSetup && step < 2 && res.eligible) {
      changeStep(step + 1);
      return;
    }
    if (guidedSetup && !res.eligible) {
      setError(res.message);
      return;
    }
    try {
      setResult(res);
      const previous = savedAnalysis?.eligible ? savedAnalysis.plan : null;
      const sameGoal = res.eligible && previous
        && res.plan.direction === previous.direction
        && res.plan.planTargetKg === previous.planTargetKg
        && res.plan.weeklyRateKg === previous.weeklyRateKg
        && Number(form.weightKg) === Number(saved?.weightKg);
      const next = { ...form, planStartedOn: (sameGoal && saved?.planStartedOn) || today };
      saveForm(next);
      setSaved(next);
      if (guidedSetup) {
        saveWorkoutSettings(workoutSettings);
        setEditing(false);
        setStep(0);
        goTo('profile');
        return;
      }
      requestAnimationFrame(() => {
        const summary = document.getElementById(res.eligible ? 'today-plan' : 'plan-results');
        summary?.focus({ preventScroll: true });
        summary?.scrollIntoView({ block: 'start' });
      });
    } catch (err) {
      setResult(null);
      setError(err instanceof ValidationError ? err.message : 'Something went wrong. Please check your entries.');
    }
  }

  return (
    <div className="app">
      <header className="app-top">
        <div className="app-top-brand">
          <BrandMark size={40} />
          <h1>ChopFit</h1>
        </div>
        {onSignIn
          ? <button type="button" className="app-top-action" onClick={onSignIn}>Sign in</button>
          : tab !== 'profile' && <button type="button" className="app-top-action" onClick={() => goTo('profile')}><Icon name="user" size={19} /> Profile</button>}
      </header>

      <main className="panels" data-dir={dir}>
      {tab === 'meals' && (
        <div role="tabpanel" tabIndex={-1} id="panel-meals" aria-labelledby="tab-meals">
          {!savedAnalysis ? (
            <EmptyState kind="meals" title="Build your meal plan" action={(
              <button className="primary" type="button" onClick={() => goTo('plan')}>Set up my plan</button>
            )}>
              Get a weekly menu and a shopping list for your goal.
            </EmptyState>
          ) : !savedAnalysis.eligible ? (
            <Results result={savedAnalysis} />
          ) : (
            <Meals today={today} analysis={savedAnalysis} protein={saved?.mainMealProtein ?? 'as_listed'} onProteinChange={updateProtein} onVerifyEmail={signedIn ? () => {
              goTo('profile');
              requestAnimationFrame(() => document.getElementById('account')?.scrollIntoView({ block: 'start' }));
            } : undefined} />
          )}
        </div>
      )}

      {tab === 'workouts' && (
        <div role="tabpanel" tabIndex={-1} id="panel-workouts" aria-labelledby="tab-workouts">
          {!savedAnalysis ? (
            <EmptyState kind="workouts" title="Build your workout plan" action={(
              <button className="primary" type="button" onClick={() => goTo('plan')}>Set up my plan</button>
            )}>
              Get a weekly routine for home or the gym.
            </EmptyState>
          ) : !savedAnalysis.eligible ? (
            <Results result={savedAnalysis} />
          ) : (
            <Workouts today={today} analysis={savedAnalysis} weightKg={Number(saved?.weightKg)} />
          )}
        </div>
      )}

      {tab === 'progress' && (
        <div role="tabpanel" tabIndex={-1} id="panel-progress" aria-labelledby="tab-progress">
          {!savedAnalysis ? (
            <EmptyState kind="progress" title="Start tracking progress" action={(
              <button className="primary" type="button" onClick={() => goTo('plan')}>Set up my plan</button>
            )}>
              Set a goal to track meals, workouts, and weigh-ins.
            </EmptyState>
          ) : !savedAnalysis.eligible ? (
            <Results result={savedAnalysis} />
          ) : (
            <Progress today={today} analysis={savedAnalysis} currentWeightKg={Number(saved?.weightKg)} planStartedOn={saved?.planStartedOn} repo={repo} />
          )}
        </div>
      )}

      <div role="tabpanel" tabIndex={-1} id="panel-plan" aria-labelledby="tab-plan" hidden={tab !== 'plan'}>
      <section className="plan-greeting">
        <h2>{firstName ? `Hi, ${firstName}` : 'Your plan'}</h2>
        {guidedSetup && <p>Set up your plan to get meals and workouts tailored to your goal.</p>}
      </section>
      {!guidedSetup && savedAnalysis?.eligible && (
        <TodayPlan today={today} analysis={savedAnalysis} open={goTo} />
      )}
      {(!signedIn || guidedSetup) && <form className="card setup-card" onSubmit={onSubmit} noValidate>
        {guidedSetup && (
          <div className="setup-progress">
            <span>Step {step + 1} of {setupTitles.length}</span>
            <progress aria-label="Setup progress" value={step + 1} max={setupTitles.length} />
          </div>
        )}
        <h2 id="setup-heading" tabIndex={-1}>{guidedSetup ? setupTitles[step] : 'Your details'}</h2>
        <div className="grid">
          {(!guidedSetup || step === 0) && <>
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
          </>}
          {(!guidedSetup || step === 1) && <>
          <div>
            <label htmlFor="target">Target weight (kg, optional)</label>
            <input id="target" inputMode="decimal" value={form.target} onChange={(e) => set('target', e.target.value)} />
          </div>
          <div>
            <label htmlFor="weekly-loss">Weight-loss pace</label>
            <select id="weekly-loss" value={form.weeklyLoss} onChange={(event) => set('weeklyLoss', event.target.value)}>
              <option value="">Automatic</option>
              <option value="0.25">0.25 kg per week</option>
              <option value="0.5">0.5 kg per week</option>
              <option value="0.75">0.75 kg per week</option>
              <option value="1">1 kg per week</option>
            </select>
          </div>
          <div className="full">
            <label htmlFor="activity">Activity level</label>
            <select id="activity" value={form.activity} onChange={(e) => set('activity', e.target.value as ActivityLevel)}>
              {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((k) => (
                <option key={k} value={k}>{ACTIVITY_LABELS[k]}</option>
              ))}
            </select>
            <p className="hint">Choose your usual activity, including workouts you regularly do.</p>
          </div>
          <div className="full"><ProteinPreference value={form.mainMealProtein} onChange={(choice) => set('mainMealProtein', choice)} /></div>
          </>}
        </div>
        {guidedSetup && step === 2 && (
          <WorkoutSettingsFields settings={workoutSettings} onChange={<K extends keyof Settings>(key: K, value: Settings[K]) =>
            setWorkoutSettings((previous) => ({ ...previous, [key]: value }))} />
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" type="submit">{guidedSetup ? step < 2 ? 'Continue' : editing ? 'Save my profile' : 'Build my plan' : 'Analyse my weight'}</button>
        {guidedSetup && step > 0 && <button className="secondary" type="button" onClick={() => changeStep(step - 1)}>Back</button>}
        {editing && <button className="secondary" type="button" onClick={() => { setEditing(false); setError(null); goTo('profile'); }}>Cancel editing</button>}
      </form>}

      {!guidedSetup && (result || savedAnalysis) && (
        <div id="plan-results" tabIndex={-1}>
          {savedAnalysis?.eligible ? (
            <details className="card plan-details">
              <summary>Goal, BMI and calorie breakdown</summary>
              <Results result={savedAnalysis} weightKg={Number(saved?.weightKg)} />
            </details>
          ) : <Results result={(result || savedAnalysis)!} weightKg={Number(saved?.weightKg)} />}
        </div>
      )}
      </div>
      {tab === 'profile' && (
        <div role="tabpanel" tabIndex={-1} id="panel-profile" aria-labelledby="tab-profile">
          <section className="card profile-heading">
            <div>
              <h2>{firstName ? `${firstName}’s profile` : 'Your profile'}</h2>
              <p>{signedIn ? 'Your plan and settings' : 'Guest profile · saved on this device'}</p>
            </div>
            <button type="button" className="secondary" onClick={editProfile}>{saved ? 'Edit profile' : 'Set up my plan'}</button>
          </section>
          {signedIn && (pushReminders ? <Reminders /> : (
            <section className="card">
              <h2>Inactivity reminders</h2>
              <p className="hint">Verify your email in Your account to manage reminders.</p>
              <button className="secondary" type="button"
                onClick={() => document.getElementById('account')?.scrollIntoView({ block: 'start' })}>
                Go to Your account
              </button>
            </section>
          ))}
          {saved && savedAnalysis?.eligible && (
            <>
              <section className="card profile-target">
                <h2>Daily meal target</h2>
                <p><strong>{formatCalories(savedAnalysis.plan.dailyCalorieTarget)}</strong> kcal / day</p>
                <button type="button" className="secondary" onClick={() => goTo('meals')}>Open meal plan</button>
              </section>
              <section className="card">
                <h2>About you and your goal</h2>
                <dl className="profile-facts">
                  <div><dt>Age</dt><dd>{saved.age} years</dd></div>
                  <div><dt>Height</dt><dd>{saved.heightCm} cm</dd></div>
                  <div><dt>Plan starting weight</dt><dd>{saved.weightKg} kg</dd></div>
                  <div><dt>Goal weight</dt><dd>{savedAnalysis.plan.planTargetKg} kg</dd></div>
                  <div><dt>Activity level</dt><dd>{ACTIVITY_LABELS[saved.activity]}</dd></div>
                  <div><dt>Main-meal protein</dt><dd>{PROTEIN_OPTIONS[saved.mainMealProtein]}</dd></div>
                </dl>
              </section>
              <section className="card">
                <h2>Training preferences</h2>
                <p className="profile-training">
                  {training.setting === 'gym' ? 'Gym' : 'Home or outdoors'} · {training.level} · {training.daysPerWeek} days per week
                </p>
                <button type="button" className="secondary" onClick={() => goTo('workouts')}>Open workouts</button>
              </section>
            </>
          )}
          <Appearance />
          {account}
          <GuestData signedIn={signedIn} />
          <Feedback tab="profile" />
        </div>
      )}
      </main>


      {tab === 'profile' && (
        <p className="disclaimer">
          ChopFit provides general wellness information and is not medical advice. Consult a healthcare professional
          before starting a new diet or exercise programme.
        </p>
      )}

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

function TodayPlan({ today, analysis, open }: { today: string; analysis: EligibleResult; open: (tab: Tab) => void }) {
  const target = analysis.plan.dailyCalorieTarget;
  const floorNotice = analysis.warnings.find((warning) =>
    warning.code === 'calorie_floor_applied' || warning.code === 'calorie_floor_prevents_progress');
  const meals = Object.entries(loadMealCheckIns()).filter(([key]) => key.startsWith(`${today}:`)).map(([, meal]) => meal);
  const withCalories = meals.filter((meal) => typeof meal.kcal === 'number' && Number.isFinite(meal.kcal));
  const kcal = withCalories.reduce((total, meal) => total + meal.kcal!, 0);
  const { weekStart, todayIndex } = currentWeek(today);
  const completeCalories = withCalories.length === meals.length;
  const remaining = target - kcal;
  const completed = completedThisWeek(loadDone(), weekStart, todayIndex).length;

  return (
    <section className="card today-plan" id="today-plan" tabIndex={-1}>
      <div className="today-heading">
        <h2>Today</h2>
        <span>{formatDate(today, { weekday: 'short' })}</span>
      </div>
      <dl className="today-target">
        <dt>Daily calorie target</dt>
        <dd>{formatCalories(target)} <span>kcal</span></dd>
      </dl>
      <dl className="today-metrics">
        <div><dt>Meals logged</dt><dd>{meals.length}</dd></div>
        <div><dt>Workouts this week</dt><dd>{completed}</dd></div>
        <div>
          <dt>{completeCalories || !withCalories.length ? 'Estimated kcal logged' : 'Estimated kcal logged (partial)'}</dt>
          <dd>{!completeCalories && !withCalories.length ? 'Unknown' : formatCalories(kcal)}</dd>
        </div>
        <div>
          <dt>{completeCalories && remaining < 0 ? 'Over target today' : 'Remaining today'}</dt>
          <dd>{completeCalories ? `${formatCalories(Math.abs(remaining))} kcal` : 'Unknown'}</dd>
        </div>
      </dl>
      {!completeCalories && <p className="hint">Some logged meals are missing calorie estimates.</p>}
      {floorNotice && <p className="hint">{floorNotice.message}</p>}
      <p className="hint">{WORKOUT_CALORIE_NOTE}</p>
      <button className="primary" type="button" onClick={() => open('meals')}><Icon name="bowl" size={19} /> See today’s meals</button>
      <div className="today-links">
        <button className="secondary" type="button" onClick={() => open('workouts')}>See my workouts</button>
        <button className="secondary" type="button" onClick={() => open('progress')}>Log my progress</button>
      </div>
    </section>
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

      <section className="card">
        <h2>Your plan</h2>
        {plan.direction !== 'maintain' && (
          <div className="stats">
            <div className="stat">
              <div className="value">{plan.planTargetKg} kg</div>
              <p className="label">Plan target ({plan.kgToChange} kg to {plan.direction})</p>
            </div>
            <div className="stat">
              <div className="value">{plan.weeklyRateKg > 0 && plan.weeklyRateKg < 0.01
                ? '<0.01' : plan.weeklyRateKg.toLocaleString(undefined, { maximumFractionDigits: 2 })} kg</div>
              <p className="label">Estimated {plan.direction === 'lose' ? 'loss' : 'gain'} per week</p>
            </div>
            <div className="stat">
              <div className="value">{plan.estimatedWeeks > 0 ? `~${plan.estimatedWeeks} wks` : '—'}</div>
              <p className="label">Estimated time</p>
            </div>
          </div>
        )}
        <EnergyBars bmr={result.bmrKcal} maintenance={result.maintenanceKcal} target={plan.dailyCalorieTarget} />
        <p className="hint">Maintenance uses resting calories × {result.activityMultiplier} for your usual activity.</p>
        {plan.dailyCalorieAdjustment < 0 && (
          <p className="hint">Daily deficit of {formatCalories(-plan.dailyCalorieAdjustment)} kcal. Pace and time to goal are estimates.</p>
        )}
      </section>

      {result.warnings.some((warning) => !warning.code.startsWith('calorie_floor_')) && (
        <section className="card">
          <h2>Things to know</h2>
          {result.warnings.filter((warning) => !warning.code.startsWith('calorie_floor_')).map((w) => (
            <p className="warning" key={w.code}>{w.message}</p>
          ))}
        </section>
      )}
    </div>
  );
}
