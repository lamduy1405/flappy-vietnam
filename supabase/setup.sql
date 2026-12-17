-- Flappy Vietnam: public ranking table.
-- Run this once in Supabase: SQL Editor > New query > paste > Run.

create table if not exists public.players (
  id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 16 and name !~ '[<>]'),
  wallet integer not null default 0 check (wallet >= 0),
  best integer not null default 0 check (best between 0 and 100000),
  total_earned integer not null default 0 check (total_earned >= wallet),
  look jsonb not null default '{}'::jsonb check (jsonb_typeof(look) = 'object' and pg_column_size(look) < 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Two players cannot share a name (Duy and duy count as the same).
create unique index if not exists players_name_unique on public.players (lower(name));

create or replace function public.players_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists players_touch on public.players;
create trigger players_touch before update on public.players
  for each row execute function public.players_touch();

-- Everyone can read the ranking. Each player can only create and change their own row.
alter table public.players enable row level security;

drop policy if exists "Anyone can read the ranking" on public.players;
create policy "Anyone can read the ranking" on public.players
  for select to anon, authenticated using (true);

drop policy if exists "Players add their own row" on public.players;
create policy "Players add their own row" on public.players
  for insert to authenticated with check (id = (select auth.uid()));

drop policy if exists "Players change their own row" on public.players;
create policy "Players change their own row" on public.players
  for update to authenticated using (id = auth.uid()) with check (id = (select auth.uid()));
