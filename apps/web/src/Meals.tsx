import { currentWeek, dateAt, formatDate } from './dates.ts';
import { formatCalories } from './calories.ts';
import { MealScan } from './MealScan.tsx';
import { appStorage } from './deviceData.ts';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  buildShoppingList,
  getFood,
  foodsFor,
  kcalForGrams,
  mealSuggestions,
  planWeek,
  PROTEIN_OPTIONS,
  type ProteinChoice,
  swapMeal,
  dayNumber,
  type DayPlan,
  type EligibleResult,
  type MealSlot,
  type PlannedMeal,
  type OilLevel,
} from '@mealprep/core';
import { formatMealPortion, loadMealCheckIns, saveMealCheckIn, type MealCheckIn } from './mealCheckIns.ts';
import { CalorieRing } from './diagrams.tsx';
import { Icon, type IconName } from './icons.tsx';

const OIL_KEY = 'fitplan.oil.v1';
const TICK_KEY = 'fitplan.shopping.ticked.v1';

function loadOil(): OilLevel {
  try {
    return appStorage.getItem(OIL_KEY) === 'light' ? 'light' : 'regular';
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

function loadMenu(key: string): DayPlan[] | null {
  try {
    const menu = JSON.parse(appStorage.getItem(key) ?? 'null');
    return Array.isArray(menu) && menu.length === 7 ? menu : null;
  } catch {
    return null;
  }
}

function loadTicks(storageKey: string): Set<string> {
  try {
    const keys: unknown = JSON.parse(appStorage.getItem(storageKey) ?? 'null');
    if (Array.isArray(keys)) return new Set(keys.filter((key): key is string => typeof key === 'string'));
  } catch {
    /* start with nothing ticked */
  }
  return new Set();
}

function ShoppingList({ week, oil, storageKey }: { week: DayPlan[]; oil: OilLevel; storageKey: string }) {
  const list = useMemo(() => buildShoppingList(week, oil), [week, oil]);
  const [savedTicks, setTicked] = useState(() => loadTicks(storageKey));
  const items = list.groups.flatMap((group) => group.items);
  const ticked = new Set(items.map((item) => `${item.key}=${item.quantity}`).filter((key) => savedTicks.has(key)));
  const total = items.length;

  function persist(next: Set<string>) {
    setTicked(next);
    try {
      appStorage.setItem(storageKey, JSON.stringify([...next]));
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
    <details className="card shopping" id="meal-shopping">
      <summary>
        Shopping list for the week <span className="kcal" aria-live="polite">{ticked.size} / {total} got</span>
      </summary>
      {list.groups.map((group) => (
        <div key={group.section}>
          <h3>{group.section}</h3>
          <ul className="items">
            {group.items.map((item) => {
              const tickKey = `${item.key}=${item.quantity}`;
              const checked = ticked.has(tickKey);
              return (
                <li key={item.key}>
                  <label className="check shop-item">
                    <input type="checkbox" checked={checked} onChange={() => toggle(tickKey)} />
                    <span className={checked ? 'got' : undefined}>{item.name}</span>
                  </label>
                  <span>{item.quantity}</span>
                </li>
              );
            })}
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

export function ProteinPreference({ value, onChange }: { value: ProteinChoice; onChange: (choice: ProteinChoice) => void }) {
  return (
    <label className="protein-preference">
      Protein with lunch and dinner
      <select value={value} onChange={(event) => onChange(event.target.value as ProteinChoice)}>
        {(Object.keys(PROTEIN_OPTIONS) as ProteinChoice[]).map((choice) => (
          <option key={choice} value={choice}>{PROTEIN_OPTIONS[choice]}</option>
        ))}
      </select>
      <span className="hint">This changes the side. Soups and stews may still contain meat or fish.</span>
    </label>
  );
}

export function Meals({ analysis, protein, onProteinChange, onVerifyEmail, today }: {
  today: string;
  analysis: EligibleResult;
  protein: ProteinChoice;
  onProteinChange: (choice: ProteinChoice) => void;
  onVerifyEmail?: () => void;
}) {
  const target = analysis.plan.dailyCalorieTarget;
  const todayNumber = dayNumber(today);
  const { monday } = currentWeek(today);
  const [weekOffset, setWeekOffset] = useState(0);
  const start = monday + 7 * weekOffset;
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const defaultDay = weekOffset === 0 ? todayNumber : start;
  const selectedDay = selectedDate ? dayNumber(selectedDate) : defaultDay;
  const day = (selectedDay >= start && selectedDay < start + 7 ? selectedDay : defaultDay) - start;
  const mealDate = dateAt(start + day);
  const canLog = start + day <= todayNumber;
  const dayPicker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = dayPicker.current;
    const active = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !active) return;
    const bounds = row.getBoundingClientRect();
    const pill = active.getBoundingClientRect();
    if (pill.left < bounds.left || pill.right > bounds.right) {
      row.scrollLeft += pill.left - bounds.left - (bounds.width - pill.width) / 2;
    }
  }, [mealDate]);
  const [menus, setMenus] = useState<Record<string, DayPlan[]>>({});
  const [menuError, setMenuError] = useState(false);
  const [checkIns, setCheckIns] = useState(loadMealCheckIns);
  const [checkInError, setCheckInError] = useState(false);

  function checkIn(date: string, slot: MealSlot, meal: MealCheckIn | null) {
    try {
      setCheckIns(saveMealCheckIn(date, slot, meal));
      setCheckInError(false);
      return true;
    } catch {
      setCheckInError(true);
      return false;
    }
  }

  const [oil, setOil] = useState<OilLevel>(loadOil);
  const [adjustment, setAdjustment] = useState<{ date: string; previousKcal: number; source: string } | null>(null);

  function chooseOil(level: OilLevel) {
    setOil(level);
    try {
      appStorage.setItem(OIL_KEY, level);
    } catch {
      /* preference just won't persist */
    }
  }

  const menuKey = `fitplan.menu.v1:${dateAt(start)}:${target}:${oil}${protein === 'as_listed' ? '' : `:protein-${protein}`}`;
  const week = useMemo(() => {
    try {
      return menus[menuKey] ?? loadMenu(menuKey) ?? planWeek(target, { seed: start, oilLevel: oil, mainMealProtein: protein });
    } catch {
      return null;
    }
  }, [menuKey, menus, start, target, oil, protein]);

  if (!week) {
    return (
      <section className="card">
        <h2>Meal plan unavailable</h2>
        <p>A meal plan could not be created for a daily target of {formatCalories(target)} kcal.</p>
      </section>
    );
  }

  const plan = week[day]!;
  const gap = plan.deviationKcal;
  const calorieDelta = adjustment?.date === mealDate ? plan.totalKcal - adjustment.previousKcal : null;

  function swap(slot: MealSlot) {
    const replacement = swapMeal(plan, slot, oil, protein);
    if (replacement === plan) return;
    const next = week!.map((entry, index) => index === day ? replacement : entry);
    try {
      appStorage.setItem(menuKey, JSON.stringify(next));
      setMenus((previous) => ({ ...previous, [menuKey]: next }));
      setMenuError(false);
    } catch {
      setMenuError(true);
    }
  }

  function openManualLog() {
    setWeekOffset(0);
    setSelectedDate(null);
    setAdjustment(null);
    requestAnimationFrame(() => {
      const log = document.getElementById('manual-meals');
      log?.focus({ preventScroll: true });
      log?.scrollIntoView({ block: 'start' });
    });
  }

  function openShopping() {
    const list = document.getElementById('meal-shopping') as HTMLDetailsElement | null;
    if (list) list.open = true;
    list?.querySelector('summary')?.focus({ preventScroll: true });
    list?.scrollIntoView({ block: 'start' });
  }

  return (
    <>
      <header className="meal-page-heading">
        <h2>Meals</h2>
        <div className="meal-shortcuts">
          <button className="secondary" type="button" onClick={openManualLog}><Icon name="plate" size={17} /> Log a meal manually</button>
          <button className="secondary" type="button" onClick={openShopping}><Icon name="cart" size={17} /> Shopping list</button>
        </div>
      </header>
      {onVerifyEmail && <MealScan
        onVerifyEmail={onVerifyEmail}
        save={(slot, meal) => checkIn(today, slot, meal)}
        hasMeal={(slot) => Boolean(checkIns[`${today}:${slot}`])}
      />}
      <section className="card">
        <h2>Your meal plan</h2>
        <p className="hint">Built around your daily target of {formatCalories(target)} kcal.</p>
        <div className="daypicker" role="group" aria-label="Week">
          {[0, 1].map((offset) => (
            <button
              key={offset}
              className={weekOffset === offset ? 'daybtn active' : 'daybtn'}
              type="button"
              aria-pressed={weekOffset === offset}
              onClick={() => {
                setWeekOffset(offset);
                setSelectedDate(null);
                setAdjustment(null);
              }}
            >
              {offset === 0 ? 'This week' : 'Next week'}
            </button>
          ))}
        </div>
        <div className="daypicker" role="group" aria-label="Day" ref={dayPicker}>
          {week.map((_, i) => (
            <button
              key={i}
              type="button"
              className={i === day ? 'daybtn active' : 'daybtn'}
              aria-pressed={i === day}
              onClick={() => {
                setSelectedDate(start + i === todayNumber ? null : dateAt(start + i));
                setAdjustment(null);
              }}
            >
              {start + i === todayNumber && 'Today · '}
              {formatDate(dateAt(start + i), { weekday: 'short' })}
            </button>
          ))}
        </div>
        <div key={`${menuKey}-${day}`}>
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
            ? `Exactly on your ${formatCalories(plan.targetKcal)} kcal target.`
            : `${formatCalories(Math.abs(gap))} kcal ${gap < 0 ? 'under' : 'over'} your ${formatCalories(plan.targetKcal)} kcal target.`}
        </p>
        <ProteinPreference value={protein} onChange={(choice) => {
          if (choice === protein) return;
          setAdjustment({ date: mealDate, previousKcal: plan.totalKcal, source: 'Protein updated' });
          onProteinChange(choice);
        }} />
        <div className="oilrow" role="group" aria-label="Cooking oil">
          <span id="oil-label">Cooking oil</span>
          {(['light', 'regular'] as const).map((level) => (
            <button
              key={level}
              type="button"
              className={oil === level ? 'daybtn active' : 'daybtn'}
              aria-pressed={oil === level}
              onClick={() => {
                if (level === oil) return;
                setAdjustment({ date: mealDate, previousKcal: plan.totalKcal, source: 'Cooking oil updated' });
                chooseOil(level);
              }}
            >
              {level === 'light' ? 'Light' : 'Regular'}
            </button>
          ))}
        </div>
        <p className="hint" role="status">{adjustment && calorieDelta !== null && (
          <>{adjustment.source}. Planned total is {formatCalories(plan.totalKcal)} kcal.
            {' '}{calorieDelta === 0 ? 'No change in total.' : `${calorieDelta > 0 ? '+' : '−'}${formatCalories(Math.abs(calorieDelta))} kcal from before.`}
          </>
        )}</p>
        <p className="hint">Oil is the biggest source of variation in Nigerian dishes. Choose Light if you cook with less oil.</p>
      </section>

      {menuError && <p className="error" role="alert">Could not save the meal swap on this device.</p>}
      {checkInError && <p className="error" role="alert">Could not save your meal check-in.</p>}
      <div className="meal-list" id="manual-meals" tabIndex={-1} key={`${menuKey}-${day}`}>
      {plan.meals.map((meal) => (
        <section className="card" key={meal.slot}>
          <h2>
            <span className={`chip ${meal.slot}`}><Icon name={SLOT_ICON[meal.slot]} size={18} /></span>
            {SLOT_LABEL[meal.slot]} <span className="kcal">{formatCalories(meal.kcal)} kcal</span>
          </h2>
          <p className="meal-name">{meal.name}</p>
          {canLog && (
            <MealLog
              key={`${mealDate}:${meal.slot}`}
              meal={meal}
              oil={oil}
              entry={checkIns[`${mealDate}:${meal.slot}`]}
              recent={Object.entries(checkIns).filter(([key]) => key !== `${mealDate}:${meal.slot}`)
                .sort(([a], [b]) => b.localeCompare(a)).slice(0, 7).map(([, entry]) => entry)}
              save={(entry) => checkIn(mealDate, meal.slot, entry)}
            />
          )}
          {start + day >= todayNumber && !checkIns[`${mealDate}:${meal.slot}`] && (
            <button type="button" className="secondary" onClick={() => { setAdjustment(null); swap(meal.slot); }}>
              Swap {SLOT_LABEL[meal.slot].toLowerCase()}
            </button>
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
                <span>{formatCalories(item.kcal)} kcal</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      </div>

      <ShoppingList key={menuKey} week={week} oil={oil} storageKey={`${TICK_KEY}:${menuKey}`} />

      <p className="hint">
        Calories are estimates. Most dishes are calculated from ingredient values, many taken from the FAO/INFOODS
        West African food composition table (2010), with typical amounts per serving. Real values vary with the amount
        of oil used and your portion sizes.
      </p>
    </>
  );
}

function MealLog({ meal, entry, recent, save, oil }: {
  meal: PlannedMeal;
  oil: OilLevel;
  entry?: MealCheckIn;
  recent: MealCheckIn[];
  save: (entry: MealCheckIn | null) => boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [mode, setMode] = useState<'portion' | 'other' | 'library' | 'suggestions'>('suggestions');
  const [multiplier, setMultiplier] = useState('1');
  const [name, setName] = useState('');
  const [portion, setPortion] = useState('');
  const foodFieldId = useId();
  const [foodId, setFoodId] = useState('');
  const [suggestionId, setSuggestionId] = useState('');
  const [suggestionMultiplier, setSuggestionMultiplier] = useState('1');
  const suggestions = useMemo(() => mealSuggestions(meal.slot, oil), [meal.slot, oil]);
  const suggestion = suggestions.find((option) => option.templateId === suggestionId);
  const [grams, setGrams] = useState('');
  const foods = useMemo(() => [...foodsFor(oil)].sort((a, b) => a.name.localeCompare(b.name)), [oil]);
  const chosenFood = foods.find((food) => food.id === foodId);
  const chosenPortion = chosenFood?.portions.find((option) => option.grams === Number(grams));
  const estimatedKcal = chosenFood && chosenPortion ? kcalForGrams(chosenFood, chosenPortion.grams) : undefined;
  const label = SLOT_LABEL[meal.slot].toLowerCase();

  return (
    <div>
      {entry ? (
        <p>Logged: {entry.name}{entry.portion ? ` · ${formatMealPortion(entry.portion)}` : ''}{entry.kcal != null ? ` · about ${formatCalories(entry.kcal)} kcal` : ''}</p>
      ) : (
        <button type="button" className="secondary" onClick={() => save({ name: meal.name, portion: 'Planned portion', kcal: meal.kcal })}>
          Log planned {label}
        </button>
      )}
      <button type="button" className="secondary" aria-expanded={editing} onClick={() => {
        if (!editing) {
          const planned = !entry || entry.name === meal.name;
          const ratio = entry?.portion?.match(/^([0-9.]+) × planned portion$/)?.[1];
          const savedFood = foods.find((food) => food.id === entry?.libraryPortion?.foodId);
          const savedSuggestion = suggestions.find((option) => option.templateId === entry?.suggestion?.templateId);
          setMode(savedSuggestion || !entry ? 'suggestions' : savedFood ? 'library' : planned ? 'portion' : 'other');
          setSuggestionId(savedSuggestion?.templateId ?? '');
          setSuggestionMultiplier(entry?.suggestion?.multiplier ?? '1');
          setFoodId(savedFood?.id ?? '');
          setGrams(savedFood && entry?.libraryPortion ? String(entry.libraryPortion.grams) : '');
          setMultiplier(ratio ?? '1');
          setName(entry?.name ?? '');
          setPortion(entry?.portion ?? '');
        }
        setEditing(!editing);
      }}>
        {editing ? 'Close meal editor' : entry ? `Edit logged ${label}` : `Log a different ${label}`}
      </button>
      {editing && (
        <form onSubmit={(event) => {
          event.preventDefault();
          if (mode === 'suggestions') {
            if (suggestion && save({
              name: suggestion.name,
              portion: `${suggestionMultiplier} × suggested serving`,
              kcal: Math.round(suggestion.kcal * Number(suggestionMultiplier)),
              suggestion: { templateId: suggestion.templateId, multiplier: suggestionMultiplier },
            })) setEditing(false);
            return;
          }
          if (mode === 'library') {
            if (chosenFood && chosenPortion && save({
              name: chosenFood.name,
              portion: `${chosenPortion.label} (${chosenPortion.grams} g)`,
              kcal: estimatedKcal,
              libraryPortion: { foodId: chosenFood.id, grams: chosenPortion.grams },
            })) setEditing(false);
            return;
          }
          const logged = mode === 'portion'
            ? { name: meal.name, portion: `${multiplier} × planned portion`, kcal: Math.round(meal.kcal * Number(multiplier)) }
            : { name: name.trim(), portion: portion.trim() || undefined };
          if (logged.name && save(logged)) setEditing(false);
        }}>
          <label>What did you eat?
            <select value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}>
              <option value="suggestions">Suggested {label} ideas</option>
              <option value="portion">Planned meal, different portion</option>
              <option value="library">Choose a food</option>
              <option value="other">Enter a dish manually</option>
            </select>
          </label>
          {mode === 'suggestions' ? (
            <>
              <label htmlFor={`${foodFieldId}-suggestion`}>Suggested {label}</label>
              <select id={`${foodFieldId}-suggestion`} required value={suggestionId} onChange={(event) => {
                setSuggestionId(event.target.value);
                setSuggestionMultiplier('1');
              }}>
                <option value="">Choose a meal</option>
                {suggestions.map((option) => <option key={option.templateId} value={option.templateId}>{option.name}</option>)}
              </select>
              {suggestion && (
                <>
                  <label htmlFor={`${foodFieldId}-serving`}>Suggested serving</label>
                  <select id={`${foodFieldId}-serving`} value={suggestionMultiplier} onChange={(event) => setSuggestionMultiplier(event.target.value)}>
                    {['0.5', '1', '1.5', '2'].map((size) => <option key={size} value={size}>{size} ×</option>)}
                  </select>
                  <p className="hint">About {formatCalories(suggestion.kcal * Number(suggestionMultiplier))} kcal.</p>
                </>
              )}
            </>
          ) : mode === 'portion' ? (
            <label>Portion of planned meal
              <select value={multiplier} onChange={(event) => setMultiplier(event.target.value)}>
                {['0.25', '0.5', '0.75', '1', '1.5', '2'].map((value) => <option key={value} value={value}>{value} ×</option>)}
              </select>
            </label>
          ) : mode === 'library' ? (
            <>
              <label htmlFor={foodFieldId}>Food</label>
              <select id={foodFieldId} required value={foodId} onChange={(event) => {
                const next = foods.find((food) => food.id === event.target.value);
                setFoodId(event.target.value);
                setGrams(next ? String(next.portions[0]?.grams ?? '') : '');
              }}>
                <option value="">Choose a food</option>
                {foods.map((food) => <option key={food.id} value={food.id}>{food.name}</option>)}
              </select>
              {chosenFood && (
                <>
                  <label htmlFor={`${foodFieldId}-portion`}>Portion</label>
                  <select id={`${foodFieldId}-portion`} required value={grams} onChange={(event) => setGrams(event.target.value)}>
                    {chosenFood.portions.map((option) => (
                      <option key={option.label} value={option.grams}>{option.label} ({option.grams} g)</option>
                    ))}
                  </select>
                  <p className="hint">About {estimatedKcal === undefined ? '—' : formatCalories(estimatedKcal)} kcal. {chosenFood.note}</p>
                </>
              )}
            </>
          ) : (
            <>
              <label>Dish name<input value={name} maxLength={100} required onChange={(event) => setName(event.target.value)} /></label>
              <label>Portion (optional)<input value={portion} maxLength={60} onChange={(event) => setPortion(event.target.value)} placeholder="e.g. one bowl" /></label>
            </>
          )}
          <button type="submit" className="secondary">Save {label}</button>
          {entry && <button type="button" className="secondary" onClick={() => { if (save(null)) setEditing(false); }}>Remove meal log</button>}
          {recent.length > 0 && (
            <label>Log a recent meal again
              <select value="" onChange={(event) => {
                if (!event.target.value) return;
                const selected = recent[Number(event.target.value)];
                if (selected && save(selected)) setEditing(false);
              }}>
                <option value="">Choose a recent meal</option>
                {recent.map((item, index) => <option key={index} value={index}>{item.name}{item.portion ? ` · ${formatMealPortion(item.portion)}` : ''}</option>)}
              </select>
            </label>
          )}
        </form>
      )}
    </div>
  );
}
