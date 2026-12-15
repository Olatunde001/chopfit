import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

test('welcome supports personalized sign-in and the guest meal and workout flows', async () => {
  const assets = new Map([
    ['/', ['index.html', 'text/html']],
    ['/app.js', ['app.js', 'text/javascript']],
    ['/styles.css', ['styles.css', 'text/css']],
  ]);
  const server = createServer(async (request, response) => {
    const asset = assets.get(new URL(request.url, 'http://localhost').pathname);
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
    const accountPage = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
    const origin = `http://127.0.0.1:${server.address().port}`;
    await accountPage.context().grantPermissions(['notifications'], { origin });
    accountPage.setDefaultTimeout(5000);
    let signedIn = false;
    let verified = false;
    let resendRequests = 0;
    const session = {
      session: { token: 'test-session', expiresAt: '2099-01-01T00:00:00.000Z' },
      user: { id: 'test-user', email: 'ada@example.test', name: 'Ada Okafor' },
    };
    let finishStartup;
    const boot = new Promise((resolve) => { finishStartup = resolve; });
    await accountPage.route('**/api/account?config=1', async (route) => {
      await boot;
      return route.fulfill({ json: { authUrl: '/mock-auth' } });
    });
    await accountPage.route('**/mock-auth/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/sign-in/email')) {
        if (!verified) return route.fulfill({ status: 403, json: { code: 'EMAIL_NOT_VERIFIED', message: 'Email not verified' } });
        signedIn = true;
      }
      if (path.endsWith('/email-otp/send-verification-otp')) {
        resendRequests += 1;
        assert.equal(route.request().postDataJSON().type, 'email-verification');
        return route.fulfill({ json: { success: true } });
      }
      if (path.endsWith('/email-otp/verify-email')) {
        assert.equal(route.request().postDataJSON().otp, '123456');
        verified = true;
        signedIn = true;
        if (resendRequests > 1) scanVerified = true;
      }
      if (path.endsWith('/sign-out')) signedIn = false;
      return route.fulfill({ json: signedIn ? session : null });
    });
    let snapshot = { revision: 0, data: {} };
    let deletionRequests = 0;
    await accountPage.route('**/api/account', (route) => {
      if (route.request().method() === 'DELETE') {
        deletionRequests += 1;
        assert.deepEqual(route.request().postDataJSON(), { confirmation: 'DELETE', password: 'test-password', expectedAccountId: 'test-user' });
        signedIn = false;
        snapshot = { revision: 0, data: {} };
        return route.fulfill({ status: 204 });
      }
      if (route.request().method() === 'PUT') {
        const next = route.request().postDataJSON();
        assert.equal(next.revision, snapshot.revision);
        snapshot = { revision: snapshot.revision + 1, data: next.data };
        return route.fulfill({ json: { revision: snapshot.revision } });
      }
      return route.fulfill({ json: snapshot });
    });
    let reminderState = { ready: true, enabled: true, subscriptionId: null };
    await accountPage.route('**/api/account?reminderPilot=1', (route) => {
      if (route.request().method() === 'POST') {
        const payload = route.request().postDataJSON();
        if (payload.action === 'activity') return route.fulfill({ status: 204 });
        if (payload.action === 'enable') {
          assert.equal(payload.subscriptionId, 'test-subscription');
          assert.equal(payload.token, 'test-token');
          assert.equal(payload.onesignalId, 'test-user');
          reminderState = { ...reminderState, enabled: true, subscriptionId: payload.subscriptionId };
        }
        if (payload.action === 'disable') reminderState = { ...reminderState, enabled: false, subscriptionId: null };
      }
      return route.fulfill({ json: reminderState });
    });
    await accountPage.route('**/api/account?pushConfig=1', (route) => route.fulfill({
      json: { appId: 'cbd56383-ebf1-4245-8bfa-e8e62bb47321' },
    }));
    await accountPage.route('https://cdn.onesignal.com/**', (route) => route.fulfill({
      contentType: 'text/javascript',
      body: `
        const push = {
          id: 'test-subscription',
          token: 'test-token',
          optedIn: false,
          async optIn() { this.optedIn = true; },
          async optOut() { this.optedIn = false; },
          addEventListener() {},
          removeEventListener() {},
        };
        class MockOneSignal {
          static async init(options) {
            if (options.appId !== 'cbd56383-ebf1-4245-8bfa-e8e62bb47321') throw Error('Unexpected App ID');
            if (options.notificationClickHandlerMatch !== 'origin' || options.notificationClickHandlerAction !== 'focus') {
              throw Error('Notification taps must focus the existing app window');
            }
          }
          static Notifications = {
            isPushSupported: () => true,
            addEventListener(event, listener) {
              if (event === 'click') window.mockPushClick = listener;
            },
            removeEventListener(event, listener) {
              if (event === 'click' && window.mockPushClick === listener) delete window.mockPushClick;
            },
          };
          static User = { PushSubscription: push, onesignalId: 'test-user' };
        }
        for (const init of window.OneSignalDeferred) init(MockOneSignal);
      `,
    }));
    let scanRequests = 0;
    const scanModes = [];
    let scanVerified = false;
    await accountPage.route('**/api/meal-scan', (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { enabled: true, accurateEnabled: true } });
      scanRequests += 1;
      if (!scanVerified) return route.fulfill({ status: 403, json: {
        code: 'EMAIL_VERIFICATION_REQUIRED', error: 'Verify your account email before scanning.',
      } });
      const payload = route.request().postDataJSON();
      assert.match(payload.image, /^data:image\/jpeg;base64,\/9j\//);
      scanModes.push(payload.mode);
      return route.fulfill({ json: {
        meal_name: 'Jollof rice and tea', confidence: 'low', oil_assumption: 'regular',
        hidden_oil_warning: 'The rice may contain cooking oil.',
        items: [
          { name: 'Jollof rice', portion_label: '2 cooking spoons', estimated_grams: 160,
            calories: 250, protein_g: 5, carbs_g: 42, fat_g: 7, oil_level: 'regular' },
          { name: 'Tea with milk', portion_label: '1 mug', estimated_grams: 120,
            calories: 60, protein_g: 2, carbs_g: 6, fat_g: 3, oil_level: 'none' },
        ],
        total_calories: 310, macros: { protein_g: 7, carbs_g: 48, fat_g: 10 },
      } });
    });
    await accountPage.goto(origin);
    await accountPage.getByRole('status').filter({ hasText: 'Getting things ready…' }).waitFor();
    assert.equal(await accountPage.locator('.startup-lid').evaluate((lid) => getComputedStyle(lid).animationName), 'startup-lid');
    const dumbbell = accountPage.locator('.startup-dumbbell');
    assert.equal(await dumbbell.evaluate((shape) => getComputedStyle(shape).animationName), 'tab-lift');
    await accountPage.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await dumbbell.evaluate((shape) => getComputedStyle(shape).animationName), 'none');
    await accountPage.emulateMedia({ reducedMotion: 'no-preference' });
    finishStartup();
    await accountPage.locator('.startup').waitFor({ state: 'hidden' });
    await accountPage.getByRole('button', { name: 'Sign in', exact: true }).click();
    await accountPage.getByRole('textbox', { name: 'Email' }).fill('ada@example.test');
    await accountPage.getByLabel('Password').fill('test-password');
    await accountPage.getByRole('button', { name: 'Sign in', exact: true }).click();
    await accountPage.getByRole('heading', { name: 'Verify your email' }).waitFor();
    await accountPage.getByRole('button', { name: 'Resend code' }).click();
    await accountPage.getByText('New code requested.', { exact: false }).waitFor();
    assert.equal(resendRequests, 1);
    await accountPage.getByLabel('Verification code').fill('123456');
    await accountPage.getByRole('button', { name: 'Verify email' }).click();
    await accountPage.getByRole('heading', { name: 'Hi, Ada' }).waitFor();
    await accountPage.getByRole('heading', { name: 'About you' }).waitFor();
    await accountPage.getByRole('button', { name: 'Continue' }).click();
    await accountPage.getByText('Please enter your age, height and weight.').waitFor();
    for (const [field, value] of Object.entries({ age: '35', height: '170', weight: '78' })) {
      await accountPage.locator(`#${field}`).fill(value);
    }
    await accountPage.getByRole('button', { name: 'Continue' }).click();
    await accountPage.locator('#target').fill('72');
    await accountPage.getByLabel(/Protein with lunch and dinner/).selectOption('turkey');
    await accountPage.getByRole('button', { name: 'Continue' }).click();
    await accountPage.getByLabel('Where you train').selectOption('gym');
    await accountPage.getByLabel('Days per week').selectOption('4');
    await accountPage.getByRole('button', { name: 'Build my plan' }).click();
    await accountPage.getByRole('heading', { name: 'Ada’s profile' }).waitFor();
    await accountPage.getByText('Gym · beginner · 4 days per week').waitFor();
    await accountPage.getByText('Saved to your account.').waitFor();
    assert.equal(JSON.parse(snapshot.data['fitplan.profile.v1']).target, '72');
    assert.equal(JSON.parse(snapshot.data['fitplan.profile.v1']).mainMealProtein, 'turkey');
    await accountPage.reload();
    const todayPlan = accountPage.locator('#today-plan');
    await todayPlan.getByRole('heading', { name: 'Today' }).waitFor();
    assert.equal(await accountPage.locator('.app-top').count(), 1);
    assert.equal(await todayPlan.getByRole('button', { name: 'See today’s meals' }).evaluate((button) => getComputedStyle(button).backgroundColor), 'rgb(249, 202, 104)');
    await accountPage.getByText('Goal, BMI and calorie breakdown', { exact: true }).click();
    await accountPage.getByRole('heading', { name: 'Your goal is 72 kg' }).waitFor();
    await accountPage.getByRole('tab', { name: 'Meals' }).click();
    const scanner = accountPage.locator('.meal-scan');
    assert.equal(await accountPage.getByLabel(/Protein with lunch and dinner/).inputValue(), 'turkey');
    assert.equal(await accountPage.locator('.meal-name').filter({ hasText: 'Roast turkey breast' }).count(), 2);
    await accountPage.getByRole('button', { name: 'Shopping list', exact: true }).click();
    await accountPage.locator('#meal-shopping').getByText('Turkey breast', { exact: true }).waitFor();
    const png = await accountPage.evaluate(() => document.createElement('canvas').toDataURL('image/png').split(',')[1]);
    await scanner.getByText('Scan a meal', { exact: true }).click();
    await scanner.getByLabel('Meal photo').setInputFiles({ name: 'meal.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    assert.equal(scanRequests, 0);
    await scanner.getByRole('button', { name: 'Analyse photo' }).click();
    await accountPage.clock.setFixedTime(new Date(Date.now() + 61_000));
    await scanner.getByRole('button', { name: 'Verify email in Profile' }).click();
    await accountPage.getByRole('button', { name: 'Verify my email' }).click();
    await accountPage.getByRole('button', { name: 'Resend code' }).click();
    await accountPage.getByText('New code requested.', { exact: false }).waitFor();
    await accountPage.getByLabel('Verification code').fill('123456');
    await accountPage.getByRole('button', { name: 'Verify email', exact: true }).click();
    await accountPage.getByRole('status').filter({ hasText: 'Email verified. You can now scan a meal.' }).waitFor();
    await accountPage.getByRole('button', { name: 'Allow notifications' }).click();
    await accountPage.getByRole('button', { name: 'Pause inactivity reminders' }).click();
    await accountPage.getByRole('button', { name: 'Resume inactivity reminders' }).waitFor();
    await accountPage.evaluate(() => window.mockPushClick({ notification: { additionalData: { chopfitDestination: 'workouts' } } }));
    await accountPage.locator('#tab-workouts[aria-selected="true"]').waitFor();
    await accountPage.getByRole('tab', { name: 'Profile' }).click();
    await accountPage.getByRole('button', { name: 'Resume inactivity reminders' }).waitFor();
    assert.equal(reminderState.enabled, false);
    assert.equal(await accountPage.getByRole('button', { name: 'Send me a test push' }).count(), 0);
    await accountPage.evaluate(() => {
      Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (iPhone)' });
    });
    await accountPage.getByRole('tab', { name: 'Meals' }).click();
    await accountPage.getByRole('tab', { name: 'Profile' }).click();
    await accountPage.getByText('Add to Home Screen', { exact: true }).waitFor();
    assert.equal(await accountPage.getByRole('button', { name: 'Allow notifications' }).count(), 0);
    await accountPage.evaluate(() => { delete navigator.userAgent; });
    await accountPage.getByRole('tab', { name: 'Meals' }).click();
    await scanner.getByText('Scan a meal', { exact: true }).click();
    await scanner.getByLabel('Meal photo').setInputFiles({ name: 'meal.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await scanner.getByRole('button', { name: 'Analyse photo' }).click();
    await accountPage.getByRole('button', { name: 'Log planned breakfast' }).click();
    await scanner.getByLabel('Save as').selectOption('breakfast');
    await scanner.getByText('The rice may contain cooking oil.').waitFor();
    await scanner.getByText('Estimated total: 310 kcal').waitFor();
    await scanner.getByRole('checkbox', { name: 'Replace today’s breakfast log' }).check();
    const syncedNutrition = accountPage.waitForResponse((response) => {
      const request = response.request();
      if (new URL(response.url()).pathname !== '/api/account' || request.method() !== 'PUT') return false;
      const logged = JSON.parse(request.postDataJSON().data['fitplan.meal.checkins.v1'] ?? '{}');
      return Object.values(logged).some((meal) => meal.kcal === 310 && meal.macros);
    });
    await scanner.getByRole('button', { name: 'Save meal log' }).click();
    await syncedNutrition;
    const completeLog = Object.values(JSON.parse(snapshot.data['fitplan.meal.checkins.v1']))[0];
    assert.deepEqual(completeLog.macros, { protein_g: 7, carbs_g: 48, fat_g: 10 });

    await scanner.getByRole('combobox', { name: /^Scan mode/ }).selectOption('accurate');
    await scanner.getByRole('button', { name: 'Analyse photo' }).click();
    await scanner.getByRole('checkbox', { name: 'Replace today’s breakfast log' }).check();
    const rice = scanner.getByRole('group', { name: 'Jollof rice' });
    await rice.getByLabel('Portion (g)').fill('320');
    await rice.getByRole('combobox', { name: /^Cooking oil/ }).selectOption('heavy');
    await scanner.getByText('Estimated total: 646 kcal').waitFor();
    const unmatchedFood = scanner.getByRole('group', { name: 'Tea with milk' });
    await unmatchedFood.getByRole('button', { name: 'Enter this food manually' }).click();
    const customFood = scanner.getByRole('group', { name: 'Manual food' });
    await customFood.getByLabel('Food name').fill('Spiced tea with milk');
    await customFood.getByRole('textbox', { name: 'Portion (optional)', exact: true }).fill('one mug');
    await scanner.getByText(/Total calories unknown.*586 kcal/).waitFor();
    const syncedManualLog = accountPage.waitForResponse((response) => {
      const request = response.request();
      if (new URL(response.url()).pathname !== '/api/account' || request.method() !== 'PUT') return false;
      return request.postDataJSON().data['fitplan.meal.checkins.v1']?.includes('Spiced tea with milk');
    });
    await scanner.getByRole('button', { name: 'Save meal log' }).click();
    await scanner.getByText('Today’s breakfast log was replaced.').waitFor();
    await syncedManualLog;
    await accountPage.getByRole('tab', { name: 'Profile' }).click();
    await accountPage.getByText('Saved to your account.', { exact: true }).waitFor();
    assert.equal(scanRequests, 3);
    assert.deepEqual(scanModes, ['fast', 'accurate']);
    const savedMeals = JSON.parse(snapshot.data['fitplan.meal.checkins.v1']);
    assert.equal(Object.keys(savedMeals).length, 1);
    assert.match(Object.keys(savedMeals)[0], /:breakfast$/);
    assert.match(Object.values(savedMeals)[0].name, /jollof rice/i);
    assert.match(Object.values(savedMeals)[0].name, /Spiced tea with milk/);
    assert.match(Object.values(savedMeals)[0].portion, /one mug.*Total calories unknown/);
    assert.equal(Object.values(savedMeals)[0].kcal, undefined);
    assert.equal(Object.values(savedMeals)[0].macros, undefined);

    await accountPage.getByRole('button', { name: 'Delete account and data' }).click();
    await accountPage.getByRole('heading', { name: 'Permanently delete your account?' }).waitFor();
    assert.equal(await accountPage.getByRole('button', { name: 'Permanently delete account', exact: true }).isDisabled(), true);
    await accountPage.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal(deletionRequests, 0);
    await accountPage.getByRole('button', { name: 'Delete account and data' }).click();
    await accountPage.getByLabel('Current password').fill('test-password');
    await accountPage.getByLabel('Type DELETE to confirm').fill('DELETE');
    await accountPage.getByRole('button', { name: 'Permanently delete account', exact: true }).click();
    await accountPage.getByRole('heading', { name: 'Welcome to ChopFit' }).waitFor();
    await accountPage.getByText('Your account and saved account data were deleted.', { exact: true }).waitFor();
    assert.equal(deletionRequests, 1);
    assert.deepEqual(snapshot.data, {});
    await accountPage.close();

    const page = await browser.newPage({ timezoneId: 'Africa/Lagos', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.clock.install({ time: new Date('2026-11-29T12:00:00Z') });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.getByRole('heading', { name: 'Welcome to ChopFit' }).waitFor();
    await page.getByRole('button', { name: 'Continue as guest' }).click();
    await page.goto(`${origin}/?tab=workouts`);
    await page.getByRole('heading', { name: 'Build your workout plan' }).waitFor();
    assert.equal(await page.getByRole('tab', { name: 'Workouts' }).getAttribute('aria-selected'), 'true');
    const openTab = (name) => page.getByRole('tab', { name }).click();
    const feedback = page.getByRole('button', { name: 'Send feedback' });
    assert.equal(await feedback.count(), 0);
    for (const tab of ['Meals', 'Workouts', 'Progress']) {
      await openTab(tab);
      assert.equal(await feedback.count(), 0);
      await page.getByRole('button', { name: 'Set up my plan' }).click();
      assert.equal(await page.getByRole('tab', { name: 'Plan' }).getAttribute('aria-selected'), 'true');
    }
    for (const [field, value] of Object.entries({ age: '30', height: '170', weight: '75', target: '70' })) {
      await page.locator(`#${field}`).fill(value);
    }
    await page.getByLabel('Weight-loss pace').selectOption('0.5');
    await page.getByRole('button', { name: 'Analyse my weight' }).click();
    const todayOverview = page.locator('#today-plan');
    await todayOverview.getByText('Sun, Nov 29', { exact: true }).waitFor();
    await todayOverview.getByText('Remaining today', { exact: true }).waitFor();
    assert.equal(await todayOverview.getByText('1,515 kcal', { exact: true }).count(), 2);
    await page.getByText('Goal, BMI and calorie breakdown', { exact: true }).click();
    await page.getByText('Resting (BMR)', { exact: false }).waitFor();
    await page.getByText('Maintenance (TDEE)', { exact: false }).waitFor();
    await page.getByText(/Daily deficit of 550 kcal/).waitFor();
    await page.getByRole('button', { name: 'See today’s meals' }).click();
    await page.getByRole('heading', { name: 'Your meal plan' }).waitFor();
    const dayPills = page.getByRole('group', { name: 'Day', exact: true });
    assert.equal(await dayPills.getByRole('button', { pressed: true }).innerText(), 'Today · Sun, Nov 29');
    await page.getByRole('group', { name: 'Cooking oil' }).getByRole('button', { name: 'Light' }).click();
    await page.getByRole('status').filter({ hasText: /Cooking oil updated.*Planned total is/ }).waitFor();
    await page.getByRole('tabpanel', { name: 'Meals' }).getByLabel(/Protein with lunch and dinner/).selectOption('turkey');
    await page.getByRole('status').filter({ hasText: /Protein updated.*Planned total is/ }).waitFor();
    await page.getByRole('button', { name: 'Next week' }).click();
    assert.equal(await dayPills.getByRole('button', { pressed: true }).innerText(), 'Mon, Nov 30');
    await page.getByRole('button', { name: 'This week' }).click();
    assert.equal(await dayPills.getByRole('button', { pressed: true }).innerText(), 'Today · Sun, Nov 29');
    await page.getByRole('button', { name: 'Shopping list', exact: true }).click();
    assert.equal(await page.locator('#meal-shopping').evaluate((list) => list.open), true);
    await page.getByRole('button', { name: 'Log a meal manually' }).click();
    await page.waitForFunction(() => document.activeElement?.id === 'manual-meals');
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
    await page.getByRole('button', { name: 'Log a different snack' }).click();
    await page.getByLabel('Suggested snack', { exact: true }).selectOption('snack_banana');
    await page.getByRole('button', { name: 'Save snack' }).click();
    await page.getByText(/Logged: Banana.*suggested serving/).waitFor();
    await page.getByRole('button', { name: 'Edit logged snack' }).click();
    assert.equal(await page.getByLabel('Suggested snack', { exact: true }).inputValue(), 'snack_banana');
    await page.getByLabel('What did you eat?').selectOption('library');
    const foodPicker = page.getByLabel('Food', { exact: true });
    await foodPicker.waitFor();
    const options = await foodPicker.locator('option').evaluateAll((nodes) => nodes.map((node) => node.value));
    for (const food of ['coleslaw', 'vegetable_salad', 'spaghetti', 'macaroni', 'fufu', 'semo']) {
      assert.ok(options.includes(food));
    }
    await foodPicker.selectOption('semo');
    await page.getByLabel('Portion', { exact: true }).selectOption('180');
    await page.getByRole('button', { name: 'Save snack' }).click();
    await page.getByText(/Logged: Semo.*small wrap.*225 kcal/).waitFor();
    await page.getByRole('button', { name: 'Edit logged snack' }).click();
    assert.equal(await foodPicker.inputValue(), 'semo');
    assert.equal(await page.getByLabel('Portion', { exact: true }).inputValue(), '180');
    await page.getByRole('button', { name: 'Close meal editor' }).click();
    await openTab('Workouts');
    await page.getByRole('button', { name: "Start Friday's workout" }).click();
    const lungePlayer = page.getByRole('dialog');
    await lungePlayer.getByRole('button', { name: 'Next exercise' }).click();
    await lungePlayer.getByRole('heading', { name: 'Reverse lunge' }).waitFor();
    const lungeGuide = lungePlayer.locator('.exercise-demo');
    assert.equal(await lungeGuide.getByText(/bend both knees under control/).count(), 1);
    assert.equal(await lungeGuide.getByText(/alternate legs/i).count(), 1);
    await page.keyboard.press('Escape');
    await lungePlayer.getByRole('button', { name: 'End workout', exact: true }).click();
    const monday = page.locator('#panel-workouts section').filter({ has: page.getByRole('heading', { name: /^Monday/ }) });
    const workout = await monday.locator('.meal-name').evaluate((node) => node.firstChild.textContent.trim());
    await monday.getByText(/^Preview .* exercises$/).click();
    await monday.getByText('Bodyweight squat', { exact: true }).click();
    await monday.getByRole('img', { name: /^Bodyweight squat:/ }).waitFor();
    const squatTip = /^(Tip: )?Chest up, knees track over toes\.$/;
    assert.equal(await monday.getByText(squatTip).count(), 1);

    await page.evaluate(() => {
      window.timerSpeech = [];
      window.speechSynthesis.speak = (utterance) => window.timerSpeech.push(utterance.text);
    });
    const startWorkout = monday.getByRole('button', { name: "Start Monday's workout" });
    await startWorkout.click();
    const player = page.getByRole('dialog');
    const timer = player.getByRole('timer', { name: 'Time remaining' });
    assert.equal(await timer.innerText(), '5:00');
    await player.getByRole('button', { name: 'Start timer' }).click();
    await page.clock.fastForward(10_000);
    await player.getByRole('button', { name: 'Pause timer' }).click();
    assert.match(await timer.innerText(), /^4:[45]\d$/);
    await player.getByRole('button', { name: 'Resume timer' }).click();
    const secondsAfterResume = await timer.innerText().then((value) => {
      const [minutes, seconds] = value.split(':').map(Number);
      return minutes * 60 + seconds;
    });
    await page.clock.fastForward((secondsAfterResume - 10) * 1000);
    assert.equal(await timer.innerText(), '0:10');
    for (let second = 9; second >= 0; second -= 1) await page.clock.fastForward(1000);
    assert.deepEqual(await page.evaluate(() => window.timerSpeech), [
      'Timer started.', 'Timer resumed.', '10', '9', '8', '7', '6', '5', '4', '3', '2', '1', 'Time is up.',
    ]);
    await player.getByText('Time is up.', { exact: true }).waitFor();

    await player.getByRole('button', { name: 'Next exercise' }).click();
    await player.getByRole('heading', { name: 'Bodyweight squat' }).waitFor();
    assert.equal(await player.getByText(squatTip).count(), 1);
    await player.getByRole('button', { name: 'Finish set' }).click();
    await player.getByRole('heading', { name: 'Rest between sets' }).waitFor();
    assert.equal(await timer.innerText(), '1:00');
    await player.getByRole('button', { name: 'Start timer' }).click();
    assert.equal(await page.evaluate(() => window.timerSpeech.at(-1)), 'Rest starts now.');
    await player.getByRole('button', { name: 'Pause timer' }).click();
    await page.clock.fastForward(60_000);
    assert.equal(await page.evaluate(() => window.timerSpeech.at(-1)), 'Rest starts now.');
    await page.keyboard.press('Escape');
    await player.getByRole('heading', { name: 'End this workout?' }).waitFor();
    await player.getByRole('button', { name: 'Keep going' }).click();
    await player.getByRole('button', { name: 'Next set' }).click();
    await player.getByText('Set 2 of 2', { exact: true }).waitFor();
    for (let exercise = 0; exercise < 3; exercise += 1) {
      await player.getByRole('button', { name: 'Next exercise' }).click();
      await player.getByRole('button', { name: 'Finish set' }).click();
      await player.getByRole('button', { name: 'Next set' }).click();
    }
    await player.getByRole('button', { name: 'Next exercise' }).click();
    await player.getByRole('button', { name: 'Finish workout' }).click();
    await player.getByRole('button', { name: 'Save workout' }).click();
    await player.waitFor({ state: 'hidden' });
    assert.equal(await monday.getByRole('checkbox').isChecked(), true);
    const lastDay = page.locator('#panel-workouts > section').last();
    await lastDay.getByRole('heading', { name: /^Monday/ }).waitFor();
    await monday.getByRole('checkbox').uncheck();
    await lastDay.getByRole('heading', { name: /^Saturday/ }).waitFor();
    await monday.getByRole('checkbox').check();
    await lastDay.getByRole('heading', { name: /^Monday/ }).waitFor();
    await page.locator('#w-setting').selectOption('gym');
    await page.reload();
    await openTab('Progress');
    await page.getByText('Meals logged this week', { exact: true }).click();
    assert.equal(await page.getByText(/Beans and dodo · one bowl/).count(), 2);
    await page.getByText('Completed workouts this week', { exact: true }).click();
    assert.ok((await page.locator('#panel-progress details').last().innerText()).includes(workout));
    const profileShortcut = page.getByRole('button', { name: 'Profile', exact: true });
    await profileShortcut.click();
    assert.equal(await page.getByRole('tab', { name: 'Profile' }).getAttribute('aria-selected'), 'true');
    assert.equal(await profileShortcut.count(), 0);
    await openTab('Progress');
    assert.equal(await profileShortcut.count(), 1);
    await openTab('Profile');
    assert.equal(await feedback.count(), 1);
    const theme = page.getByLabel('Theme', { exact: true });
    const readScheme = () => page.locator('html').evaluate((node) => getComputedStyle(node).colorScheme);
    assert.equal(await theme.inputValue(), 'system');
    await page.emulateMedia({ colorScheme: 'dark' });
    assert.equal(await readScheme(), 'dark');
    await theme.selectOption('light');
    assert.equal(await readScheme(), 'light');
    await theme.selectOption('dark');
    await page.emulateMedia({ colorScheme: 'light' });
    assert.equal(await readScheme(), 'dark');
    await page.reload();
    await openTab('Profile');
    assert.equal(await theme.inputValue(), 'dark');
    assert.equal(await readScheme(), 'dark');
    await theme.selectOption('system');
    assert.equal(await readScheme(), 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    assert.equal(await readScheme(), 'dark');
    const pendingDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download my data' }).click();
    const download = await pendingDownload;
    const backup = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.match(backup.data['fitplan.meal.checkins.v1'], /Beans and dodo/);
    assert.ok(backup.data['fitplan.workout.done.v1']);
    assert.ok(backup.data['fitplan.profile.v1']);
    assert.equal(backup.data['fitplan.session.v1'], undefined);
    await openTab('Plan');
    await todayOverview.getByText('Remaining today', { exact: true }).waitFor();
    assert.equal(await todayOverview.getByText('Unknown', { exact: true }).count(), 1);
    assert.match(await todayOverview.locator('.today-target').innerText(), /1,515/);
    await openTab('Meals');
    // Monday starts at 23:00 UTC in Lagos.
    await page.clock.setSystemTime(new Date('2026-11-29T23:01:00Z'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await dayPills.getByRole('button', { name: 'Today · Mon, Nov 30', pressed: true }).waitFor();
    await openTab('Progress');
    assert.equal(await page.locator('#log-date').inputValue(), '2026-11-30');
    assert.equal(await page.locator('#log-date').getAttribute('max'), '2026-11-30');
    await openTab('Plan');
    await todayOverview.getByText('Mon, Nov 30', { exact: true }).waitFor();
    assert.deepEqual(errors, []);

    const stalledPage = await browser.newPage();
    await stalledPage.clock.install();
    let releaseSession;
    const heldSession = new Promise((resolve) => { releaseSession = resolve; });
    await stalledPage.route('**/api/account?config=1', (route) => route.fulfill({ json: { authUrl: '/mock-auth' } }));
    await stalledPage.route('**/mock-auth/**', async (route) => {
      await heldSession;
      return route.fulfill({ json: { session: null, user: null } });
    });
    await stalledPage.goto(origin);
    await stalledPage.getByText('Getting things ready…').waitFor();
    await stalledPage.clock.fastForward(10_100);
    await stalledPage.getByText(/Connecting to your account took too long/).waitFor();
    await stalledPage.getByRole('button', { name: 'Continue as guest' }).click();
    await stalledPage.getByRole('tab', { name: 'Plan' }).waitFor();
    releaseSession();
    await stalledPage.close();

    const failedBundlePage = await browser.newPage();
    await failedBundlePage.clock.install();
    await failedBundlePage.route('**/app.js?*', (route) => route.abort());
    await failedBundlePage.goto(origin);
    await failedBundlePage.clock.fastForward(15_100);
    await failedBundlePage.getByRole('button', { name: 'Reload ChopFit' }).waitFor();
    await failedBundlePage.close();
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
