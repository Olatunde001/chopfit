-- ChopFit: run once in Supabase (SQL Editor > New query > paste > Run).

create table if not exists public.weights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  weight_kg numeric(6, 2) not null check (weight_kg between 30 and 400),
  created_at timestamptz not null default now(),
  unique (user_id, date)
);

create table if not exists public.user_data (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Row-level security: each signed-in person can only see and change their own rows.
alter table public.weights enable row level security;
alter table public.user_data enable row level security;

drop policy if exists "own weights" on public.weights;
create policy "own weights" on public.weights
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "own data" on public.user_data;
create policy "own data" on public.user_data
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
