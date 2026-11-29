import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

test('guest can log a meal and workout and review both after reload', async () => {
  const assets = new Map([
    ['/', ['index.html', 'text/html']],
    ['/app.js', ['app.js', 'text/javascript']],
    ['/styles.css', ['styles.css', 'text/css']],
  ]);
  const server = createServer(async (request, response) => {
    const asset = assets.get(request.url);
    if (!asset) {
      response.writeHead(404).end();
      return;
    }
    const [file, contentType] = asset;
    response.writeHead(200, { 'Content-Type': contentType });
    response.end(await readFile(new URL(`../dist/${file}`, import.meta.url)));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
      args: ['--no-sandbox'],
    });
    const page = await browser.newPage({ timezoneId: 'UTC', viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.clock.setFixedTime(new Date('2026-11-29T12:00:00Z'));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    for (const [field, value] of Object.entries({ age: '30', height: '170', weight: '75', target: '70' })) {
      await page.locator(`#${field}`).fill(value);
    }
    await page.getByRole('button', { name: 'Analyse my weight' }).click();
    const openTab = (name) => page.getByRole('tab', { name }).click();
    await openTab('Meals');
    await page.getByRole('heading', { name: 'Your meal plan' }).waitFor();
    await page.getByRole('button', { name: 'Log planned breakfast' }).click();
    await page.getByRole('button', { name: 'Edit logged breakfast' }).click();
    await page.getByLabel('Portion of planned meal').selectOption('0.5');
    await page.getByRole('button', { name: 'Save breakfast' }).click();
    await page.getByText(/Logged: .*0.5 × planned portion/).waitFor();
    await page.getByRole('button', { name: 'Log a different lunch' }).click();
    await page.getByLabel('What did you eat?').selectOption('other');
    await page.getByLabel('Dish name').fill('Beans and dodo');
    await page.getByLabel('Portion (optional)').fill('one bowl');
    await page.getByRole('button', { name: 'Save lunch' }).click();
    await page.getByRole('button', { name: 'Log a different dinner' }).click();
    const recent = page.getByLabel('Log a recent meal again');
    await recent.selectOption({ label: 'Beans and dodo · one bowl' });
    await openTab('Workouts');
    const workout = await page.locator('#panel-workouts .meal-name').first().evaluate((node) => node.firstChild.textContent.trim());
    await page.getByRole('checkbox', { name: "Mark Monday's session as done" }).check();
    await page.locator('#w-setting').selectOption('gym');
    await page.reload();
    await openTab('Progress');
    await page.getByText('Meals logged this week', { exact: true }).click();
    assert.equal(await page.getByText(/Beans and dodo · one bowl/).count(), 2);
    await page.getByText('Completed workouts this week', { exact: true }).click();
    assert.ok((await page.locator('#panel-progress details').last().innerText()).includes(workout));
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
