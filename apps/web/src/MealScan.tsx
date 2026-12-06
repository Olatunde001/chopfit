import { formatCalories } from './calories.ts';
import { useEffect, useState, type FormEvent } from 'react';
import { FOODS, getFood, kcalForGrams, type MealSlot } from '@mealprep/core';
import type { MealCheckIn } from './mealCheckIns.ts';

const SLOTS: MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner'];
type Item = { name: string; foodId: string; gramsLow: number; gramsHigh: number; optional?: boolean; manualName?: string; manualPortion?: string; manualKcal?: string };

async function preparePhoto(file: File) {
  if (!file.type.startsWith('image/') || file.size > 20_000_000) throw new Error('Choose a photo smaller than 20 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Photo processing is unavailable.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.78);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function MealScan({ save, hasMeal, onVerifyEmail }: {
  save: (slot: MealSlot, meal: MealCheckIn) => boolean;
  hasMeal: (slot: MealSlot) => boolean;
  onVerifyEmail: () => void;
}) {
  const [enabled, setEnabled] = useState(false);
  const [file, setFile] = useState<File>();
  const [items, setItems] = useState<Item[]>();
  const [slot, setSlot] = useState<MealSlot>('lunch');
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState(false);
  const [excludeUnmatched, setExcludeUnmatched] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/meal-scan', { signal: controller.signal })
      .then(async (response) => {
        if (response.ok) setEnabled((await response.json()).enabled === true);
      }).catch(() => {});
    return () => controller.abort();
  }, []);

  if (!enabled) return null;

  function update(index: number, changes: Partial<Item>) {
    if (changes.foodId !== undefined) setExcludeUnmatched(false);
    setItems((previous) => previous?.map((entry, i) => i === index ? { ...entry, ...changes } : entry));
  }

  async function analyse(event: FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setMessage('');
    setError('');
    setNeedsVerification(false);
    setItems(undefined);
    setReplace(false);
    setExcludeUnmatched(false);
    try {
      const image = await preparePhoto(file);
      const response = await fetch('/api/meal-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image, foods: FOODS.map(({ id, name }) => ({ id, name })) }),
      });
      const data = await response.json();
      if (!response.ok) {
        setNeedsVerification(data.code === 'EMAIL_VERIFICATION_REQUIRED');
        throw new Error(data.error || 'Could not scan this photo.');
      }
      if (!data.items.length) {
        setError('No clear food items were found. You can add the meal manually below.');
      }
      setItems(data.items);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not scan this photo.');
    } finally {
      setBusy(false);
    }
  }

  const matched = items?.filter((item) => item.foodId) ?? [];
  const manual = items?.filter((item) => item.manualName !== undefined) ?? [];
  const unmatched = items?.filter((item) => !item.foodId && item.manualName === undefined && !item.optional) ?? [];
  const invalidManual = manual.some((item) => !item.manualName?.trim() ||
    (item.manualKcal && (!Number.isInteger(Number(item.manualKcal)) || Number(item.manualKcal) < 0 || Number(item.manualKcal) > 10000)));
  const missingCalories = manual.some((item) => !item.manualKcal);
  const itemCount = matched.length + manual.length;
  const invalid = matched.some(({ gramsLow, gramsHigh }) =>
    !Number.isInteger(gramsLow) || !Number.isInteger(gramsHigh) || gramsLow < 1 || gramsHigh < gramsLow || gramsHigh > 3000);
  const estimate = matched.reduce((total, item) => {
    if (invalid) return total;
    const light = getFood(item.foodId, 'light');
    const regular = getFood(item.foodId, 'regular');
    total.low += Math.min(kcalForGrams(light, item.gramsLow), kcalForGrams(regular, item.gramsLow));
    total.high += Math.max(kcalForGrams(light, item.gramsHigh), kcalForGrams(regular, item.gramsHigh));
    return total;
  }, { low: 0, high: 0 });
  const manualCalories = manual.reduce((sum, item) => sum + Number(item.manualKcal || 0), 0);
  estimate.low += manualCalories;
  estimate.high += manualCalories;
  const mid = Math.round((estimate.low + estimate.high) / 2);
  const existing = hasMeal(slot);
  const reviewComplete = itemCount > 0 && !invalid && !invalidManual && (!unmatched.length || excludeUnmatched);
  const canSave = reviewComplete && (!existing || replace);

  function saveResult(event: FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    setError('');
    const savedItems = (items ?? []).filter((item) => item.foodId || item.manualName !== undefined);
    const name = savedItems.map((item) => item.manualName?.trim() ?? getFood(item.foodId).name).join(' + ');
    const manualPortions = manual.flatMap((item) => item.manualPortion?.trim()
      ? [`${item.manualName?.trim()}: ${item.manualPortion.trim()}`] : []);
    const portions = [
      ...manualPortions,
      missingCalories ? 'Total calories unknown' : `Photo estimate: ${formatCalories(estimate.low)}–${formatCalories(estimate.high)} kcal`,
    ];
    if (save(slot, {
      name,
      portion: portions.join(' · '),
      ...(!missingCalories ? { kcal: mid } : {}),
    })) {
      setItems(undefined);
      setReplace(false);
      setMessage(existing ? `Today’s ${slot} log was replaced.` : 'Meal saved to today’s log.');
    } else {
      setError('Could not save the meal. Your estimate is still here. Try saving again.');
    }
  }

  return (
    <details className="card meal-scan">
      <summary>Scan a meal</summary>
      <form onSubmit={analyse}>
        <label>Meal photo<input type="file" accept="image/*" disabled={busy} onChange={(event) => {
          setFile(event.target.files?.[0]);
          setItems(undefined);
          setMessage('');
          setError('');
          setNeedsVerification(false);
        }} /></label>
        <p className="hint">Your photo is sent to Google Gemini when you tap Analyse photo. ChopFit saves the meal estimate only after you review it.</p>
        <button className="primary" type="submit" disabled={!file || busy}>{busy ? 'Analysing photo…' : 'Analyse photo'}</button>
      </form>
      {items && (
        <form noValidate onSubmit={saveResult}>
          <h3>Review the estimate</h3>
          <p className="hint">Check the foods and portion weights. Oil and preparation can change the estimate.</p>
          {items.map((item, index) => (
            <fieldset key={index}>
              <legend>{item.name}</legend>
              <label>Food
                <select value={item.manualName !== undefined ? 'manual' : item.foodId} onChange={(event) => {
                  const value = event.target.value;
                  update(index, value === 'manual'
                    ? { foodId: '', manualName: item.optional ? '' : item.name }
                    : { foodId: value, manualName: undefined, manualPortion: undefined, manualKcal: undefined });
                }}>
                  <option value="">Choose the closest food</option>
                  <option value="manual">Enter this food manually</option>
                  {FOODS.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
              {item.foodId && (
                <label>Use a household portion
                  <select value="" onChange={(event) => {
                    if (!event.target.value) return;
                    const grams = Number(event.target.value);
                    update(index, { gramsLow: grams, gramsHigh: grams });
                  }}>
                    <option value="">Choose a serving</option>
                    {getFood(item.foodId).portions.map((portion) => (
                      <option key={portion.label} value={portion.grams}>{portion.label} ({portion.grams} g)</option>
                    ))}
                  </select>
                </label>
              )}
              {item.manualName !== undefined ? (
                <>
                  <label>Food name<input value={item.manualName} maxLength={100} onChange={(event) => update(index, { manualName: event.target.value })} /></label>
                  <label>Portion (optional)<input value={item.manualPortion ?? ''} maxLength={60} placeholder="e.g. one bowl" onChange={(event) => update(index, { manualPortion: event.target.value })} /></label>
                  <label>Calories for this portion (optional)<input type="number" min="0" max="10000" step="1" value={item.manualKcal ?? ''} onChange={(event) => update(index, { manualKcal: event.target.value })} /></label>
                </>
              ) : <div className="grid">
                <label>Low portion (g)<input type="number" min="1" max="3000" value={item.gramsLow || ''} onChange={(event) => update(index, { gramsLow: Number(event.target.value) })} /></label>
                <label>High portion (g)<input type="number" min="1" max="3000" value={item.gramsHigh || ''} onChange={(event) => update(index, { gramsHigh: Number(event.target.value) })} /></label>
              </div>}
              <button type="button" className="secondary" onClick={() => { setItems(items.filter((_, i) => i !== index)); setExcludeUnmatched(false); }}>Remove {item.name}</button>
            </fieldset>
          ))}
          {items.length === 0 && <p>Add a food or scan a different photo.</p>}
          <button type="button" className="secondary" disabled={items.length >= 8} onClick={() => setItems([...items, { name: 'Additional food', foodId: '', gramsLow: 100, gramsHigh: 100, optional: true }])}>Add food</button>
          {itemCount === 0 && <p className="hint">Choose a food from the library or enter it manually.</p>}
          {invalidManual && <p className="hint">Enter a name for each manual food. If you know its calories, enter a whole number from 0 to 10,000.</p>}
          {invalid && <p className="hint">For each selected food, enter a portion between 1 and 3,000 g with the high amount at least as large as the low amount.</p>}
          {items.some((item) => item.optional && !item.foodId && item.manualName === undefined) && <p className="hint">Blank additional foods are skipped.</p>}
          {unmatched.length > 0 && (
            <label className="check">
              <input type="checkbox" checked={excludeUnmatched} onChange={(event) => setExcludeUnmatched(event.target.checked)} />
              <span>Leave out unmatched foods ({unmatched.map((item) => item.name).join(', ')}). Their calories will be excluded.</span>
            </label>
          )}
          {reviewComplete && missingCalories && <p className="hint">You can save this meal with total calories unknown.</p>}
          {reviewComplete && !missingCalories && (
            <p className="scan-estimate"><strong>About {formatCalories(mid)} kcal</strong><br />Estimated range {formatCalories(estimate.low)}–{formatCalories(estimate.high)} kcal</p>
          )}
          <label>Save as
            <select value={slot} onChange={(event) => { setSlot(event.target.value as MealSlot); setReplace(false); }}>
              {SLOTS.map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
            </select>
          </label>
          {existing && (
            <label className="check"><input type="checkbox" checked={replace} onChange={(event) => setReplace(event.target.checked)} /> Replace today’s {slot} log</label>
          )}
          <button className="primary" type="submit" disabled={!canSave}>{manual.length > 0 ? 'Save meal log' : 'Save meal estimate'}</button>
        </form>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {needsVerification && <button type="button" className="secondary" onClick={onVerifyEmail}>Verify email in Profile</button>}
      {message && <p role="status">{message}</p>}
    </details>
  );
}
