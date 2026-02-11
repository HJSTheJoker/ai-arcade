Original prompt: Build and launch a miniclip-style platform repo (`ai-arcade`) with one game live now and a framework for future AI-generated HTML games, using Vercel + Supabase (London-first, EU fallback).

## Completed
- Converted project into a future-ready platform structure around the existing Doodle Jump game.
- Moved game assets into `public/games/doodle-jump/`.
- Added Next.js app routes: home, game details, and player page.
- Added guest-first profile flow with optional magic link UI.
- Added API routes for profile, score submission, and leaderboard queries.
- Added Supabase schema migration with RLS and indexes.
- Added Vercel function region config (London-first + EU fallback list).
- Added helper script for future game onboarding (`npm run game:add`).
- Added CI workflow (`lint`, `typecheck`, `build`).
- Created new standalone git repository and pushed to GitHub: `https://github.com/HJSTheJoker/ai-arcade`.
- Linked and deployed to Vercel production with London runtime region (`lhr1`).
- Live production alias: `https://ai-arcade-gilt.vercel.app`.
- Logged into Supabase CLI and linked project `amnpzxusyjwkelwcwxdx` (West EU London).
- Applied DB migrations to remote Supabase project.
- Added guest identity fallback so profile + score APIs work even when anonymous auth is disabled.
- Verified guest score submission and leaderboard retrieval against production-like local server.

## Remaining Setup Steps (Account-bound)
- Optional: enable Supabase anonymous auth in dashboard if you want session-based guest auth in addition to UUID guest fallback.
- Optional: update Supabase CLI to latest.
