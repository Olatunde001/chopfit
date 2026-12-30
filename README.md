# ChopFit

Meal prep and workout app for Nigeria and West Africa. Monorepo:

- `packages/core`: health analysis, meal planner, workouts, shopping list (TypeScript, tested)
- `apps/web`: React web app

## Run locally
    npm install
    npm test
    npm run dev --workspace @mealprep/web

## Deploy (Vercel)
`vercel.json` already sets the install command, build command and output folder (`apps/web/dist`).
Import the repository in Vercel and deploy with the defaults. The guest app needs no environment variables.
Accounts, photo scanning and reminders need server settings: `DATABASE_URL` and the Neon Auth settings for accounts, `GEMINI_API_KEY` for photo scanning, and `CRON_SECRET` plus the OneSignal keys for reminders.

### Meal photo scanning

Set `GEMINI_API_KEY` in the Vercel server environment. Fast scan defaults to
`gemini-3.1-flash-lite` and Accurate scan defaults to `gemini-3.8-flash`.
Model IDs can be overridden with `GEMINI_MEAL_SCAN_FAST_MODEL` and
`GEMINI_MEAL_SCAN_ACCURATE_MODEL`. The previous `GEMINI_MEAL_SCAN_MODEL`
setting is still accepted for Fast when its new override is unset. Set the
Accurate model override to `off` to disable that mode. Optionally
set `GEMINI_MEAL_SCAN_FAST_FALLBACK_MODEL` to another low-cost model for a
model-not-found response. Accurate scans run only when selected by the user.

A verified account can request five scans per UTC day, with a shared limit of
100 requests per UTC day. Both modes use the same quota. The API accepts
JPEG, PNG and WebP data URLs up to 1 MiB decoded. The browser sizes photos down
and sends a JPEG.
