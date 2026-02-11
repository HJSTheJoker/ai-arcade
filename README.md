# ai-arcade

A miniclip-style web platform for AI-generated HTML games, optimized for mobile and desktop.

## What Is Included
- Next.js App Router shell (home, game detail, play route)
- First shipped game: `doodle-jump` under `public/games/doodle-jump/`
- Guest-first identity with optional magic-link sign-in (Supabase Auth)
- Profile display name support
- Leaderboards with periods:
  - daily
  - weekly
  - monthly
  - yearly
  - all-time
  - personal best
- Supabase SQL schema + RLS policies
- Vercel region configuration (London first, EU fallback)
- Helper script for future game onboarding

## Project Structure
- `app/` Next.js routes and API handlers
- `components/` reusable UI and client logic
- `content/games/*.json` game manifests
- `public/games/<slug>/` static game bundles
- `supabase/migrations/` SQL schema and policies
- `scripts/add-game.mjs` helper for onboarding new games

## Local Development
1. Install dependencies:
```bash
npm install
```
2. Create local env file:
```bash
cp .env.example .env.local
```
3. Start development server:
```bash
npm run dev
```
4. Open `http://localhost:3000`.

If Supabase env vars are missing, the app still runs in local guest mode (no cloud score sync).

## Supabase Setup (London First, EU Fallback)
1. Login CLI:
```bash
supabase login
```
2. Create project in **London** if available; otherwise choose nearest EU region.
3. Run migrations in your project:
- `supabase/migrations/202602110001_arcade_schema.sql`
- `supabase/migrations/202602110002_guest_identity.sql`
4. In Supabase Dashboard:
- Keep magic-link email auth enabled
- Anonymous sign-in is recommended, but not required for leaderboard sync in this repo
5. Copy project values into `.env.local`:
```bash
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
```

## Vercel Deployment (London First, EU Fallback)
`vercel.json` already sets function regions to:
- `lhr1` (London)

Note: on Vercel Hobby, multi-region serverless is restricted. This project is configured to London-only (`lhr1`) for compatibility. If you upgrade to Pro/Enterprise, you can reintroduce EU fallback regions.

Deploy steps:
1. Create/link project in Vercel.
2. Add the same Supabase env vars in Vercel Project Settings.
3. Deploy:
```bash
vercel --prod
```

Current production alias (as of 2026-02-11):
- `https://ai-arcade-gilt.vercel.app`

## GitHub Bootstrap
This folder is designed to be a standalone repository named `ai-arcade`.

Recommended first commands:
```bash
git init
git add -A
git commit -m "feat(platform): bootstrap ai-arcade with doodle-jump"
gh repo create ai-arcade --public --source=. --remote=origin --push
```

If your `gh` token is missing `workflow` scope, pushing changes that include `.github/workflows/*` will fail. In that case:
1. add the scope by re-authing `gh`
2. then add workflow files back and push

## Add A New Game
Use the helper script:
```bash
npm run game:add -- --slug neon-runner --title "Neon Runner"
```

Then replace `public/games/neon-runner/index.html` with your actual game bundle and update `content/games/neon-runner.json` metadata.

## Game-to-Host Event Contract
Games should post messages to the parent window:
- `arcade:ready` `{ slug, version }`
- `arcade:score` `{ slug, score, seed?, timestamp? }`
- `arcade:gameover` `{ slug, finalScore, runId?, seed?, timestamp? }`

The host listens for these events on `/play/<slug>` and submits scores through `/api/scores`.

## Verification Commands
```bash
npm run lint
npm run typecheck
npm run build
```

## Region Policy Notes
- Vercel functions are configured as London-first.
- Supabase should be created in London when available.
- If London is unavailable for any service, pick the nearest EU region and document it in deployment notes.

## Guest Mode Behavior
- If Supabase env vars are missing, the app runs in local guest-only mode (no cloud score sync).
- If Supabase is configured but anonymous auth is disabled, the app still syncs guest scores via a generated guest UUID (`x-guest-id`) through server API routes.
- Signed-in users (magic link) still use bearer-token auth automatically.
