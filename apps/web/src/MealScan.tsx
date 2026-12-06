import { useEffect, useState, type FormEvent } from 'react';
import {
  FOODS, getFood, kcalForGrams,
  type MealMacros, type MealScanItem, type MealScanMode, type MealScanOilLevel, type MealScanResult, type MealSlot,
} from '@mealprep/core';
import { formatCalories } from './calories.ts';
import type { MealCheckIn } from './mealCheckIns.ts';

const SLOTS: MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner'];
const OIL_LEVELS = ['none', 'light', 'regular', 'heavy'] as const;
const MAX_BASE64_LENGTH = 4 * Math.floor(1024 * 1024 / 3);
type Nutrition = MealMacros & { calories: number };
const roundMacro = (grams: number) => Math.round(grams * 10) / 10;

type DraftItem = {
  id: string;
  name: string;
  portion: string;
  grams: string;
  oil: MealScanOilLevel;
  calories: string;
  libraryId?: string;
  original?: MealScanItem;
};

async function preparePhoto(file: File) {
  if (!file.type.startsWith('image/') || file.size > 20 * 1024 * 1024) {
    throw new Error('Choose a photo smaller than 20 MB.');
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { throw new Error('This photo could not be opened. Try JPEG, PNG or WebP.'); }
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Photo processing is unavailable.');
    for (const edge of [1024, 768]) {
      const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(img, 0, 0, canvas.width, canvas.height);
      const encoded = canvas.toDataURL('image/jpeg', 0.8);
      if (encoded.length <= MAX_BASE64_LENGTH + 'data:image/jpeg;base64,'.length) return encoded;
    }
    throw new Error('This photo is too large after compression. Try cropping to the plate.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function nutritionFor(item: DraftItem): Nutrition | null {
  if (item.libraryId) return {
    calories: kcalForGrams(getFood(item.libraryId, item.oil === 'light' ? 'light' : 'regular'), Number(item.grams)),
    protein_g: 0, carbs_g: 0, fat_g: 0,
  };
  if (!item.original) {
    return item.calories.trim() === '' ? null : { calories: Number(item.calories), protein_g: 0, carbs_g: 0, fat_g: 0 };
  }
  const grams = Number(item.grams);
  const original = item.original;
  const scale = grams / original.estimated_grams;
  // Each oil step changes the estimate by 3 g of oil per 100 g of food.
  const oilSteps = OIL_LEVELS.indexOf(item.oil) - OIL_LEVELS.indexOf(original.oil_level);
  const fatChange = Math.max(-Math.min(original.fat_g, original.calories / 9) * scale, oilSteps * grams * 0.03);
  return {
    calories: Math.round(original.calories * scale + fatChange * 9),
    protein_g: original.protein_g * scale,
    carbs_g: original.carbs_g * scale,
    fat_g: original.fat_g * scale + fatChange,
  };
}

function validItem(item: DraftItem) {
  if (!item.name.trim()) return false;
  const amount = Number(item.original || item.libraryId ? item.grams : item.calories);
  return item.original || item.libraryId
    ? Number.isInteger(amount) && amount >= 1 && amount <= 3000
    : !item.calories.trim() || (Number.isInteger(amount) && amount >= 0 && amount <= 10000);
}

export function MealScan({ save, hasMeal, onVerifyEmail }: {
  save: (slot: MealSlot, meal: MealCheckIn) => boolean;
  hasMeal: (slot: MealSlot) => boolean;
  onVerifyEmail: () => void;
}) {
  const [config, setConfig] = useState<{ enabled: boolean; accurateEnabled?: boolean }>();
  const [file, setFile] = useState<File>();
  const [mode, setMode] = useState<MealScanMode>('fast');
  const [estimate, setEstimate] = useState<MealScanResult>();
  const [items, setItems] = useState<DraftItem[]>();
  const [slot, setSlot] = useState<MealSlot>('lunch');
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/meal-scan', { signal: controller.signal }).then(async (response) => {
      if (response.ok) setConfig(await response.json());
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  if (!config?.enabled) return null;

  function update(id: string, changes: Partial<DraftItem>) {
    setItems((previous) => previous?.map((item) => item.id === id ? { ...item, ...changes } : item));
  }

  function addManual() {
    setItems((previous) => [...(previous ?? []), {
      id: crypto.randomUUID(), name: '', portion: '', grams: '', oil: 'none', calories: '',
    }]);
  }

  async function analyse(event: FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setMessage('');
    setError('');
    setNeedsVerification(false);
    try {
      const image = await preparePhoto(file);
      const response = await fetch('/api/meal-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image, mode }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setNeedsVerification(data?.code === 'EMAIL_VERIFICATION_REQUIRED');
        throw new Error(data?.error || 'Could not scan this photo.');
      }
      if (!Array.isArray(data?.items) || data.items.length > 8 || typeof data.meal_name !== 'string') {
        throw new Error('The scanner returned an unreadable estimate. Try again or enter the meal manually.');
      }
      if (!data.items.length && items?.length) {
        throw new Error('No clear food items were found. Your previous review is still available.');
      }
      const scanned: MealScanResult = data;
      setEstimate(scanned);
      setItems(scanned.items.map((item) => ({
        id: crypto.randomUUID(), name: item.name, portion: item.portion_label, grams: String(item.estimated_grams),
        oil: item.oil_level, calories: '', original: item,
      })));
      setReplace(false);
      if (!scanned.items.length) setMessage('No clear food items were found. You can enter the meal manually below.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not scan this photo.');
    } finally {
      setBusy(false);
    }
  }

  const breakdown = (items ?? []).map((item) => ({ item, nutrition: validItem(item) ? nutritionFor(item) : null }));
  const totals = breakdown.reduce((sum, { nutrition }) => ({
    calories: sum.calories + (nutrition?.calories ?? 0),
    protein_g: sum.protein_g + (nutrition?.protein_g ?? 0),
    carbs_g: sum.carbs_g + (nutrition?.carbs_g ?? 0),
    fat_g: sum.fat_g + (nutrition?.fat_g ?? 0),
  }), { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  const isValid = Boolean(items?.length && items.every(validItem));
  const missingCalories = breakdown.some(({ nutrition }) => nutrition === null);
  const hasScannedItems = breakdown.some(({ item }) => item.original);
  const hasManualItems = breakdown.some(({ item }) => !item.original);
  const existing = hasMeal(slot);
  const canSave = !busy && isValid && (!existing || replace);

  function saveResult(event: FormEvent) {
    event.preventDefault();
    if (!canSave || !items) return;
    setError('');
    const details = items.flatMap((item) => {
      const portion = item.original
        ? Number(item.grams) === item.original.estimated_grams && item.portion.trim()
          ? `${item.portion.trim()} (${item.grams} g)` : `${item.grams} g`
        : item.libraryId ? `${item.grams} g` : item.portion.trim();
      return portion ? [`${item.name.trim()}: ${portion}`] : [];
    });
    if (missingCalories) details.push('Total calories unknown');
    if (!save(slot, {
      name: items.map((item) => item.name.trim()).join(' + '),
      portion: details.join(' · '),
      ...(!missingCalories ? { kcal: totals.calories } : {}),
      ...(!hasManualItems ? { macros: {
        protein_g: roundMacro(totals.protein_g),
        carbs_g: roundMacro(totals.carbs_g),
        fat_g: roundMacro(totals.fat_g),
      } } : {}),
    })) {
      setError('Could not save the meal. Your review is still here.');
      return;
    }
    setItems(undefined);
    setEstimate(undefined);
    setReplace(false);
    setMessage(existing ? `Today’s ${slot} log was replaced.` : 'Meal saved to today’s log.');
  }

  return (
    <details className="card meal-scan">
      <summary>Scan a meal</summary>
      <form onSubmit={analyse}>
        <label>Meal photo<input type="file" accept="image/*" disabled={busy} onChange={(event) => {
          setFile(event.target.files?.[0]);
          setEstimate(undefined);
          setItems(undefined);
          setMessage('');
          setError('');
          setNeedsVerification(false);
          setReplace(false);
          setMode('fast');
        }} /></label>
        <p className="hint">ChopFit sends a compressed photo to Google Gemini when you tap Analyse photo. Review the estimate before saving.</p>
        {config.accurateEnabled && (
          <label>Scan mode
            <select value={mode} disabled={busy} onChange={(event) => setMode(event.target.value as MealScanMode)}>
              <option value="fast">Fast (default)</option>
              <option value="accurate">Accurate (slower, for mixed plates)</option>
            </select>
          </label>
        )}
        <button className="primary" type="submit" disabled={!file || busy}>{busy ? 'Analysing photo…' : 'Analyse photo'}</button>
      </form>
      {items ? (
        <form onSubmit={saveResult}>
          <h3>{estimate?.meal_name || 'Review your meal'}</h3>
          {estimate?.items.length ? (
            <>
              <p className="hint">Confidence: {estimate.confidence}. Oil assumption: {estimate.oil_assumption}.</p>
              {estimate.hidden_oil_warning && <p className="hint">{estimate.hidden_oil_warning}</p>}
              {estimate.confidence === 'low' && config.accurateEnabled && (
                <p className="hint">You can edit the estimate below or select Accurate and analyse the photo again.</p>
              )}
              <p className="hint">Adjust grams and cooking oil to match what you ate. Each oil level changes the estimate by 3 g of oil per 100 g of food.</p>
            </>
          ) : null}
          {breakdown.map(({ item, nutrition }) => (
            <fieldset key={item.id} disabled={busy}>
              <legend>{item.original?.name || 'Manual food'}</legend>
              <label>Food name<input required value={item.name} maxLength={100} onChange={(event) => update(item.id, { name: event.target.value })} /></label>
              {item.original ? (
                <>
                  <p className="hint">Estimated serving: {item.original.portion_label} ({item.original.estimated_grams} g)</p>
                  <label>Portion (g)<input required type="number" min="1" max="3000" step="1" value={item.grams} onChange={(event) => update(item.id, { grams: event.target.value })} /></label>
                  <label>Cooking oil
                    <select value={item.oil} onChange={(event) => update(item.id, { oil: event.target.value as MealScanOilLevel })}>
                      {OIL_LEVELS.map((oil) => <option key={oil} value={oil}>{oil[0].toUpperCase() + oil.slice(1)}</option>)}
                    </select>
                  </label>
                  {nutrition && <p className="hint">About {formatCalories(nutrition.calories)} kcal</p>}
                  <button type="button" className="secondary" onClick={() => update(item.id, {
                    original: undefined, portion: `${item.grams} g`, calories: '',
                  })}>Enter this food manually</button>
                </>
              ) : item.libraryId ? (
                <>
                  <label>Use a household portion
                    <select value="" onChange={(event) => {
                      if (event.target.value) update(item.id, { grams: event.target.value });
                    }}>
                      <option value="">Choose a serving</option>
                      {getFood(item.libraryId).portions.map((portion) => (
                        <option key={portion.label} value={portion.grams}>{portion.label} ({portion.grams} g)</option>
                      ))}
                    </select>
                  </label>
                  <label>Portion (g)<input required type="number" min="1" max="3000" step="1" value={item.grams} onChange={(event) => update(item.id, { grams: event.target.value })} /></label>
                  <label>Cooking oil
                    <select value={item.oil} onChange={(event) => update(item.id, { oil: event.target.value as MealScanOilLevel })}>
                      <option value="light">Light</option>
                      <option value="regular">Regular</option>
                    </select>
                  </label>
                  {nutrition && <p className="hint">About {formatCalories(nutrition.calories)} kcal</p>}
                  <button type="button" className="secondary" onClick={() => update(item.id, {
                    libraryId: undefined, portion: `${item.grams} g`, calories: '',
                  })}>Enter this food manually</button>
                </>
              ) : (
                <>
                  <label>Portion (optional)<input value={item.portion} maxLength={60} placeholder="e.g. one bowl" onChange={(event) => update(item.id, { portion: event.target.value })} /></label>
                  <label>Calories (optional)<input type="number" min="0" max="10000" step="1" value={item.calories} onChange={(event) => update(item.id, { calories: event.target.value })} /></label>
                </>
              )}
              <details>
                <summary>Choose from the food library</summary>
                <label>Library food
                  <select value={item.libraryId ?? ''} onChange={(event) => {
                    if (!event.target.value) return;
                    const food = getFood(event.target.value);
                    update(item.id, { libraryId: food.id, original: undefined, name: food.name,
                      grams: String(food.portions[0]?.grams ?? 100), oil: 'regular', calories: '' });
                  }}>
                    <option value="">Choose a food</option>
                    {FOODS.map((food) => <option key={food.id} value={food.id}>{food.name}</option>)}
                  </select>
                </label>
              </details>
              <button type="button" className="secondary" onClick={() => setItems(items.filter((entry) => entry.id !== item.id))}>Remove {item.name || 'food'}</button>
            </fieldset>
          ))}
          <button type="button" className="secondary" disabled={busy || items.length >= 8} onClick={addManual}>Add food manually</button>
          <div className="scan-estimate" aria-live="polite">
            {isValid && (missingCalories
              ? <p>Total calories unknown.{breakdown.some(({ nutrition }) => nutrition !== null)
                ? ` ${formatCalories(totals.calories)} kcal estimated for foods with a value.` : ''}</p>
              : <p><strong>Estimated total: {formatCalories(totals.calories)} kcal</strong></p>)}
            {isValid && hasScannedItems && (
              <p>{hasManualItems ? 'Scanned foods: ' : ''}Protein {roundMacro(totals.protein_g).toFixed(1)} g · Carbs {roundMacro(totals.carbs_g).toFixed(1)} g · Fat {roundMacro(totals.fat_g).toFixed(1)} g</p>
            )}
          </div>
          <label>Save as
            <select value={slot} onChange={(event) => { setSlot(event.target.value as MealSlot); setReplace(false); }}>
              {SLOTS.map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
            </select>
          </label>
          {existing && (
            <label className="check"><input type="checkbox" checked={replace} onChange={(event) => setReplace(event.target.checked)} /> Replace today’s {slot} log</label>
          )}
          <button className="primary" type="submit" disabled={!canSave}>Save meal log</button>
        </form>
      ) : (
        <button type="button" className="secondary" disabled={busy} onClick={addManual}>Enter meal manually</button>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {needsVerification && <button type="button" className="secondary" onClick={onVerifyEmail}>Verify email in Profile</button>}
      {message && <p role="status">{message}</p>}
    </details>
  );
}
