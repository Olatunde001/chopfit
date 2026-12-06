import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseScanResponse, readScanImage, requestMealScan } from '../meal-scan.mjs';

const item = {
  name: 'Jollof rice', portion_label: '2 cooking spoons', estimated_grams: 160,
  calories: 260.2, protein_g: 5.24, carbs_g: 45.35, fat_g: 7.65, oil_level: 'regular',
};
const meal = {
  meal_name: 'Jollof rice and dodo', confidence: 'medium', oil_assumption: 'mixed',
  hidden_oil_warning: 'Dodo absorbs oil during frying.',
  items: [item, { ...item, name: 'Dodo', calories: 120.4, protein_g: 1.16 }],
};
const output = (value = meal, finishReason = 'STOP') => ({
  candidates: [{ finishReason, content: { parts: [{ thought: true, text: 'ignored' }, { text: JSON.stringify(value) }] } }],
});
const url = (type, bytes) => `data:image/${type};base64,${Buffer.from(bytes, 'hex').toString('base64')}`;

test('validates and totals the item rows independently of the model', () => {
  const parsed = parseScanResponse(output());
  assert.equal(parsed.total_calories, 380);
  assert.deepEqual(parsed.macros, { protein_g: 6.4, carbs_g: 90.8, fat_g: 15.4 });
  assert.equal(parsed.items[0].portion_label, '2 cooking spoons');
  assert.deepEqual(parseScanResponse(output({ ...meal, meal_name: '', confidence: 'low', items: [] })).items, []);
  for (const invalid of [
    { ...meal, total_calories: 1 },
    { ...meal, confidence: 'certain' },
    { ...meal, items: [{ ...item, fat_g: -2 }] },
    { ...meal, items: Array(9).fill(item) },
  ]) assert.throws(() => parseScanResponse(output(invalid)), { code: 'GEMINI_OUTPUT' });
  assert.throws(() => parseScanResponse({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '[' }] } }] }), { code: 'GEMINI_OUTPUT' });
  assert.throws(() => parseScanResponse(output(meal, 'MAX_TOKENS')), { code: 'GEMINI_MAX_TOKENS' });
  assert.throws(() => parseScanResponse({ promptFeedback: { blockReason: 'SAFETY' } }), { code: 'GEMINI_PHOTO_BLOCKED' });
});

test('accepts supported image signatures and rejects mismatched or oversized payloads', () => {
  const images = [
    ['jpeg', 'ffd8ff000000000000000000'],
    ['png', '89504e470d0a1a0a00000000'],
    ['webp', '524946460000000057454250'],
  ];
  for (const [type, bytes] of images) assert.equal(readScanImage(url(type, bytes)).mimeType, `image/${type}`);
  assert.equal(readScanImage(url('png', images[0][1])), null);
  assert.equal(readScanImage(url('gif', images[1][1])), null);
  assert.equal(readScanImage(`data:image/jpeg;base64,${Buffer.alloc(1024 * 1024 + 1).toString('base64')}`), null);
});

test('sends SDK requests in the selected mode and retries only a missing fast model', async (t) => {
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.GEMINI_MEAL_SCAN_FAST_MODEL = 'gemini-3.1-flash-lite';
  process.env.GEMINI_MEAL_SCAN_ACCURATE_MODEL = 'configured-accurate';
  process.env.GEMINI_MEAL_SCAN_FAST_FALLBACK_MODEL = 'configured-fallback';
  const calls = [];
  let nextError;
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    calls.push({ url: String(input), body: JSON.parse(options.body) });
    if (nextError) {
      const status = nextError;
      nextError = undefined;
      return Response.json({ error: { code: status, message: 'mock error' } }, { status });
    }
    return Response.json(output());
  });
  const image = readScanImage(url('jpeg', 'ffd8ff000000000000000000'));
  assert.equal((await requestMealScan(image, 'fast')).mode, 'fast');
  assert.match(calls[0].url, /gemini-3\.1-flash-lite:generateContent/);
  assert.equal(calls[0].body.generationConfig.thinkingConfig.thinkingLevel, 'MINIMAL');
  assert.equal(calls[0].body.generationConfig.maxOutputTokens, 4096);
  assert.equal(calls[0].body.generationConfig.responseMimeType, 'application/json');
  assert.equal(calls[0].body.generationConfig.responseJsonSchema.additionalProperties, false);
  assert.deepEqual(calls[0].body.contents[0].parts[1].inlineData, image);
  await requestMealScan(image, 'accurate');
  assert.match(calls[1].url, /configured-accurate:generateContent/);
  assert.equal(calls[1].body.generationConfig.thinkingConfig, undefined);
  assert.equal(calls[1].body.generationConfig.maxOutputTokens, 8192);
  nextError = 404;
  await requestMealScan(image, 'fast');
  assert.match(calls[3].url, /configured-fallback:generateContent/);
  nextError = 429;
  await assert.rejects(requestMealScan(image, 'fast'), { code: 'GEMINI_QUOTA' });
  process.env.GEMINI_MEAL_SCAN_ACCURATE_MODEL = 'off';
  await assert.rejects(requestMealScan(image, 'accurate'), { code: 'GEMINI_ACCESS' });
  assert.equal(calls.length, 5);
});
