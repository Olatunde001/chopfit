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
Import the repository in Vercel and deploy with the defaults; no environment variables are needed.
