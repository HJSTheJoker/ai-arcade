create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Guest',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_display_name_length check (char_length(display_name) between 2 and 30)
);

create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null default 'Untitled Game',
  metadata jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.scores (
  id bigserial primary key,
  game_id uuid not null references public.games (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  score integer not null,
  seed integer,
  duration_ms integer,
  created_at timestamptz not null default now(),
  constraint scores_score_bounds check (score >= 0 and score <= 10000000),
  constraint scores_duration_bounds check (duration_ms is null or (duration_ms >= 0 and duration_ms <= 86400000))
);

create index if not exists scores_game_created_idx on public.scores (game_id, created_at desc);
create index if not exists scores_game_score_idx on public.scores (game_id, score desc);
create index if not exists scores_user_game_score_idx on public.scores (user_id, game_id, score desc);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
before update on public.profiles
for each row
execute function public.touch_updated_at();

alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.scores enable row level security;

-- Read access for leaderboard display.
create policy "profiles_select_all"
on public.profiles
for select
using (true);

create policy "games_select_all"
on public.games
for select
using (true);

create policy "scores_select_all"
on public.scores
for select
using (true);

-- Users can create/update only their own profile.
create policy "profiles_insert_own"
on public.profiles
for insert
to authenticated
with check (auth.uid() = id);

create policy "profiles_update_own"
on public.profiles
for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

-- Users can insert only their own scores.
create policy "scores_insert_own"
on public.scores
for insert
to authenticated
with check (auth.uid() = user_id);
