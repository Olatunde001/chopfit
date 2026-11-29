import { useMemo, useState } from 'react';
import {
  buildShoppingList,
  getFood,
  planWeek,
  type DayPlan,
  type EligibleResult,
  type MealSlot,
  type OilLevel,
} from '@mealprep/core';
import { loadMealCheckIns, localDate, saveMealCheckIn } from './mealCheckIns.ts';
import { CalorieRing } from './diagrams.tsx';
import { Icon, type IconName } from './icons.tsx';

const OIL_KEY = 'fitplan.oil.v1';

function loadOil(): OilLevel {
  try {
    return localStorage.getItem(OIL_KEY) === 'light' ? 'light' : 'regular';
  } catch {
    return 'regular';
  }
}

const SLOT_LABEL: Record<MealSlot, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  snack: 'Snack',
  dinner: 'Dinner',
};

const SLOT_ICON: Record<MealSlot, IconName> = { breakfast: 'sunrise', lunch: 'plate', snack: 'fruit', dinner: 'moon' };
const SLOT_COLOR: Record<MealSlot, string> = {
  breakfast: 'var(--sun)',
  lunch: 'var(--jollof)',
  snack: 'var(--leaf)',
  dinner: 'var(--indigo)',
};

function dayLabel(offset: number): string {
  if (offset === 0) return 'Today';
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString('en', { weekday: 'short' });
}

const TICK_KEY = 'fitplan.shopping.ticked.v1';

/** Ticks are tied to a signature of the list, so they reset whenever the week's meals or oil level change. */
function loadTicks(signature: string): Set<string> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(TICK_KEY) ?? 'null');
    if (raw && typeof raw === 'object' && (raw as { sig?: unknown }).sig === signature) {
      const keys = (raw as { keys?: unknown }).keys;
      if (Array.isArray(keys)) return new Set(keys.filter((k): k is string => typeof k === 'string'));
    }
  } catch {
    /* ignore and start with nothing ticked */
  }
  return new Set();
}

function ShoppingList({ week, oil }: { week: DayPlan[]; oil: OilLevel }) {
  const list = useMemo(() => buildShoppingList(week, oil), [week, oil]);
  const signature = useMemo(
    () => list.groups.flatMap((g) => g.items.map((i) => `${i.key}=${i.quantity}`)).join('|'),
    [list],
  );
  const [ticked, setTicked] = useState<Set<string>>(() => loadTicks(signature));
  const [tickedFor, setTickedFor] = useState(signature);

  // When the list changes (shuffle, oil level), start fresh instead of carrying over ticks for different amounts.
  if (tickedFor !== signature) {
    setTickedFor(signature);
    setTicked(loadTicks(signature));
  }

  const total = list.groups.reduce((n, g) => n + g.items.length, 0);

  function persist(next: Set<string>) {
    setTicked(next);
    try {
      localStorage.setItem(TICK_KEY, JSON.stringify({ sig: signature, keys: [...next] }));
    } catch {
      /* ticks just won't persist */
    }
  }

  function toggle(key: string) {
    const next = new Set(ticked);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    persist(next);
  }

  return (
    <details className="card shopping">
      <summary>
        Shopping list for the week <span className="kcal" aria-live="polite">{ticked.size} / {total} got</span>
      </summary>
      {list.groups.map((group) => (
        <div key={group.section}>
          <h3>{group.section}</h3>
          <ul className="items">
            {group.items.map((item) => (
              <li key={item.key}>
                <label className="check shop-item">
                  <input type="checkbox" checked={ticked.has(item.key)} onChange={() => toggle(item.key)} />
                  <span className={ticked.has(item.key) ? 'got' : undefined}>{item.name}</span>
                </label>
                <span>{item.quantity}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {ticked.size > 0 && (
        <button className="secondary" type="button" onClick={() => persist(new Set())}>
          Clear ticks
        </button>
      )}
      {list.notes.map((n) => (
        <p className="hint" key={n}>{n}</p>
      ))}
    </details>
  );
}

export function Meals({ analysis }: { analysis: EligibleResult }) {
  const target = analysis.plan.dailyCalorieTarget;
  const [seed, setSeed] = useState(1);
  const [day, setDay] = useState(0);
  const [checkIns, setCheckIns] = useState(loadMealCheckIns);
  const [checkInError, setCheckInError] = useState(false);
  const today = localDate();

  function checkIn(slot: MealSlot, name: string | null) {
    try {
      setCheckIns(saveMealCheckIn(localDate(), slot, name));
      setCheckInError(false);
    } catch {
      setCheckInError(true);
    }
  }

  const [oil, setOil] = useState<OilLevel>(loadOil);

  function chooseOil(level: OilLevel) {
    setOil(level);
    try {
      localStorage.setItem(OIL_KEY, level);
    } catch {
      /* preference just won't persist */
    }
  }

  const week = useMemo(() => {
    try {
      return planWeek(target, { seed, oilLevel: oil });
    } catch {
      return null;
    }
  }, [target, seed, oil]);

  if (!week) {
    return (
      <section className="card">
        <h2>Meal plan unavailable</h2>
        <p>A meal plan could not be created for a daily target of {target} kcal.</p>
      </section>
    );
  }

  const plan = week[day]!;
  const gap = plan.deviationKcal;

  return (
    <>
      <section className="card">
        <h2>Your meal plan</h2>
        <p className="hint">Built around your daily target of {target} kcal.</p>
        <div className="daypicker" role="group" aria-label="Day">
          {week.map((_, i) => (
            <button
              key={i}
              type="button"
              className={i === day ? 'daybtn active' : 'daybtn'}
              aria-pressed={i === day}
              onClick={() => setDay(i)}
            >
              {dayLabel(i)}
            </button>
          ))}
        </div>
        <div key={`${day}-${seed}-${oil}`}>
          <CalorieRing
            total={plan.totalKcal}
            target={plan.targetKcal}
            slices={plan.meals.map((m) => ({
              key: m.slot,
              label: SLOT_LABEL[m.slot],
              kcal: m.kcal,
              color: SLOT_COLOR[m.slot],
              icon: SLOT_ICON[m.slot],
            }))}
          />
        </div>
        <p className="gap-note">
          {gap === 0
            ? `Exactly on your ${plan.targetKcal} kcal target.`
            : `${Math.abs(gap)} kcal ${gap < 0 ? 'under' : 'over'} your ${plan.targetKcal} kcal target.`}
        </p>
        <div className="oilrow" role="group" aria-label="Cooking oil">
          <span id="oil-label">Cooking oil</span>
          {(['light', 'regular'] as const).map((level) => (
            <button
              key={level}
              type="button"
              className={oil === level ? 'daybtn active' : 'daybtn'}
              aria-pressed={oil === level}
              onClick={() => chooseOil(level)}
            >
              {level === 'light' ? 'Light' : 'Regular'}
            </button>
          ))}
        </div>
        <p className="hint">Oil is the biggest source of variation in Nigerian dishes. Choose Light if you cook with less oil.</p>
        <button className="secondary" type="button" onClick={() => setSeed((s) => s + 1)}>
          Shuffle meals
        </button>
      </section>

      {checkInError && <p className="error" role="alert">Could not save your meal check-in.</p>}
      <div className="meal-list" key={`${day}-${seed}-${oil}`}>
      {plan.meals.map((meal) => (
        <section className="card" key={meal.slot}>
          <h2>
            <span className={`chip ${meal.slot}`}><Icon name={SLOT_ICON[meal.slot]} size={18} /></span>
            {SLOT_LABEL[meal.slot]} <span className="kcal">{meal.kcal} kcal</span>
          </h2>
          <p className="meal-name">{meal.name}</p>
          {day === 0 && (
            <label>
              <input
                type="checkbox"
                checked={Boolean(checkIns[`${today}:${meal.slot}`])}
                onChange={(event) => checkIn(meal.slot, event.target.checked ? meal.name : null)}
              />
              {checkIns[`${today}:${meal.slot}`]
                ? ` Logged: ${checkIns[`${today}:${meal.slot}`]}`
                : ` Mark ${SLOT_LABEL[meal.slot].toLowerCase()} as followed`}
            </label>
          )}
          <ul className="items">
            {meal.items.map((item) => (
              <li key={item.foodId}>
                <span>
                  {item.name}
                  {getFood(item.foodId, oil).confidence === 'estimate' && <span className="tag">estimate</span>}
                  <span className="portion">
                    {item.portionCount} × {item.portionLabel} ({item.grams} g)
                  </span>
                </span>
                <span>{item.kcal} kcal</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      </div>

      <ShoppingList week={week} oil={oil} />

      <p className="hint">
        Calories are estimates. Most dishes are calculated from ingredient values, many taken from the FAO/INFOODS
        West African food composition table (2010), with typical amounts per serving. Real values vary with the amount
        of oil used and your portion sizes.
      </p>
    </>
  );
}
