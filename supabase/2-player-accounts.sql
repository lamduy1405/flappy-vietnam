-- Flappy Vietnam, step 2: player accounts with a password.
-- Already applied to the live project. Kept as a record, and to rebuild the
-- database from scratch: run setup.sql first, then this file.

-- Players become accounts (name + password) that any browser can log in to.
alter table public.players drop constraint if exists players_id_fkey;
alter table public.players alter column id set default gen_random_uuid();
alter table public.players add column if not exists owned jsonb not null default '[]'::jsonb;
alter table public.players drop constraint if exists players_owned_check;
alter table public.players add constraint players_owned_check check (jsonb_typeof(owned) = 'array' and jsonb_array_length(owned) <= 40);

-- Password hashes live apart from the public ranking and are never readable by players.
create table if not exists public.player_secrets (
  player_id uuid primary key references public.players (id) on delete cascade,
  pass_hash text not null
);
alter table public.player_secrets enable row level security;
revoke all on public.player_secrets from anon, authenticated;

-- Which browser login is currently signed in to which player.
create table if not exists public.player_logins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists player_logins_player on public.player_logins (player_id);
alter table public.player_logins enable row level security;
revoke all on public.player_logins from anon;
drop policy if exists "See own login" on public.player_logins;
create policy "See own login" on public.player_logins for select to authenticated using (user_id = (select auth.uid()));

-- Keep existing players signed in on the browser they already use.
insert into public.player_logins (user_id, player_id)
select p.id, p.id from public.players p join auth.users u on u.id = p.id
on conflict (user_id) do nothing;

-- Players change data only through the functions below.
drop policy if exists "Players add their own row" on public.players;
drop policy if exists "Players change their own row" on public.players;

create or replace function public.player_view(p_id uuid)
returns table (id uuid, name text, wallet integer, best integer, total_earned integer, owned jsonb, look jsonb, has_password boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.wallet, p.best, p.total_earned, p.owned, p.look,
         exists (select 1 from public.player_secrets s where s.player_id = p.id)
  from public.players p where p.id = p_id;
$$;
revoke all on function public.player_view(uuid) from public, anon, authenticated;

create or replace function public.my_player()
returns table (id uuid, name text, wallet integer, best integer, total_earned integer, owned jsonb, look jsonb, has_password boolean)
language sql stable security definer set search_path = '' as $$
  select v.* from public.player_logins l, public.player_view(l.player_id) v
  where l.user_id = (select auth.uid());
$$;

create or replace function public.register_player(p_name text, p_password text, p_wallet integer, p_best integer, p_total integer, p_owned jsonb, p_look jsonb)
returns table (id uuid, name text, wallet integer, best integer, total_earned integer, owned jsonb, look jsonb, has_password boolean)
language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if char_length(coalesce(p_password, '')) not between 6 and 72 then raise exception 'password must be 6 to 72 characters' using errcode = '22023'; end if;
  insert into public.players (name, wallet, best, total_earned, owned, look)
  values (trim(p_name), greatest(p_wallet, 0), greatest(p_best, 0), greatest(p_total, p_wallet, 0), coalesce(p_owned, '[]'::jsonb), coalesce(p_look, '{}'::jsonb))
  returning players.id into new_id;
  insert into public.player_secrets (player_id, pass_hash) values (new_id, extensions.crypt(p_password, extensions.gen_salt('bf', 10)));
  insert into public.player_logins (user_id, player_id) values ((select auth.uid()), new_id)
  on conflict (user_id) do update set player_id = excluded.player_id, created_at = now();
  return query select * from public.player_view(new_id);
end $$;

create or replace function public.login_player(p_name text, p_password text)
returns table (id uuid, name text, wallet integer, best integer, total_earned integer, owned jsonb, look jsonb, has_password boolean)
language plpgsql security definer set search_path = '' as $$
declare found_id uuid; stored text;
begin
  if (select auth.uid()) is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select p.id, s.pass_hash into found_id, stored
  from public.players p left join public.player_secrets s on s.player_id = p.id
  where lower(p.name) = lower(trim(p_name));
  if found_id is null or stored is null or stored <> extensions.crypt(coalesce(p_password, ''), stored) then
    perform pg_sleep(0.5);
    raise exception 'wrong name or password' using errcode = '28P01';
  end if;
  insert into public.player_logins (user_id, player_id) values ((select auth.uid()), found_id)
  on conflict (user_id) do update set player_id = excluded.player_id, created_at = now();
  return query select * from public.player_view(found_id);
end $$;

create or replace function public.set_player_password(p_password text)
returns void language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  select l.player_id into pid from public.player_logins l where l.user_id = (select auth.uid());
  if pid is null then raise exception 'not logged in' using errcode = '28000'; end if;
  if char_length(coalesce(p_password, '')) not between 6 and 72 then raise exception 'password must be 6 to 72 characters' using errcode = '22023'; end if;
  insert into public.player_secrets (player_id, pass_hash) values (pid, extensions.crypt(p_password, extensions.gen_salt('bf', 10)))
  on conflict (player_id) do update set pass_hash = excluded.pass_hash;
end $$;

create or replace function public.save_progress(p_wallet integer, p_best integer, p_total integer, p_owned jsonb, p_look jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  select l.player_id into pid from public.player_logins l where l.user_id = (select auth.uid());
  if pid is null then raise exception 'not logged in' using errcode = '28000'; end if;
  -- Best score and lifetime points never go down, even if an older device saves late.
  update public.players p set
    wallet = greatest(p_wallet, 0),
    best = greatest(p.best, p_best),
    total_earned = greatest(p.total_earned, p_total, p_wallet),
    owned = coalesce(p_owned, p.owned),
    look = coalesce(p_look, p.look)
  where p.id = pid;
end $$;

create or replace function public.logout_player()
returns void language sql security definer set search_path = '' as $$
  delete from public.player_logins where user_id = (select auth.uid());
$$;

revoke all on function public.my_player(), public.register_player(text, text, integer, integer, integer, jsonb, jsonb),
  public.login_player(text, text), public.set_player_password(text),
  public.save_progress(integer, integer, integer, jsonb, jsonb), public.logout_player() from public, anon;
grant execute on function public.my_player(), public.register_player(text, text, integer, integer, integer, jsonb, jsonb),
  public.login_player(text, text), public.set_player_password(text),
  public.save_progress(integer, integer, integer, jsonb, jsonb), public.logout_player() to authenticated;
