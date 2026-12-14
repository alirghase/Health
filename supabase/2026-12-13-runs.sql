-- Runs: one row per run, pulled from Strava's API (supabase/functions/strava), sent by a Shortcut, or typed in on Progress.
-- New tables and functions only: health_days and health_sync are not changed. Safe to run twice.

create table if not exists public.health_runs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  started_at timestamp not null,                         -- local wall-clock time, as Health shows it
  date date generated always as (started_at::date) stored,
  distance_km numeric not null check (distance_km between 0.2 and 100),
  duration_s integer not null check (duration_s between 60 and 36000),
  source text not null default 'manual' check (source in ('strava', 'health', 'manual')),
  strava_id bigint,                                      -- Strava's activity id, for runs from Strava
  name text check (name is null or length(name) <= 120), -- the run's title in Strava
  best_5k_s integer check (best_5k_s is null or best_5k_s between 600 and 7200),   -- Strava's fastest 5 km inside the run
  synced_at timestamptz not null default now(),
  primary key (user_id, started_at),
  -- 2:30 to 20:00 per km: faster is a GPS glitch, slower is a walk logged as a run.
  check (duration_s / distance_km between 150 and 1200)
);

alter table public.health_runs enable row level security;
revoke all on public.health_runs from anon, authenticated;
grant select, insert, delete on public.health_runs to authenticated;
drop policy if exists "read own runs" on public.health_runs;
drop policy if exists "add own runs" on public.health_runs;
drop policy if exists "delete own runs" on public.health_runs;
create policy "read own runs" on public.health_runs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own runs" on public.health_runs
  for insert to authenticated with check ((select auth.uid()) = user_id and source = 'manual');
create policy "delete own runs" on public.health_runs
  for delete to authenticated using ((select auth.uid()) = user_id);

-- A duration as Shortcuts writes it -> seconds. "25:34", "1:02:10", "25 min 34 sec", "1534 s", "25.6 min".
-- A bare number is seconds from 300 up and minutes below (no run is under 5 minutes or over 300 hours).
create or replace function public.health_secs(t text) returns integer
language sql immutable set search_path = '' as $$
  select round(case
    when t ~ '^\s*\d+:\d{1,2}:\d{1,2}' then
      split_part(m, ':', 1)::numeric * 3600 + split_part(m, ':', 2)::numeric * 60 + split_part(m, ':', 3)::numeric
    when t ~ '^\s*\d+:\d{1,2}' then
      split_part(m, ':', 1)::numeric * 60 + split_part(m, ':', 2)::numeric
    when t ~* '[a-z]' then
      coalesce(public.health_num(substring(t from '(?i)([\d.,]+)\s*(h|hr|hrs|hour|hours)\M')), 0) * 3600
      + coalesce(public.health_num(substring(t from '(?i)([\d.,]+)\s*(m|min|mins|minute|minutes)\M')), 0) * 60
      + coalesce(public.health_num(substring(t from '(?i)([\d.,]+)\s*(s|sec|secs|second|seconds)\M')), 0)
    when public.health_num(t) >= 300 then public.health_num(t)
    else public.health_num(t) * 60
  end)::integer
  from (select substring(t from '(\d+:\d{1,2}(?::\d{1,2})?)') as m) s
$$;
revoke all on function public.health_secs(text) from public, anon, authenticated;

-- The Shortcut's runs call, with the same sync key as health_sync. One line per running workout:
--   "2026-12-13T11:40|5.02 km|25:34"      start | distance (km, mi or m) | duration
-- Lines that don't parse, or that fail the pace check, are skipped rather than failing the whole call.
-- Only the last 60 days are taken. A run already stored (same start time) is updated, not doubled.
create or replace function public.health_runs_sync(key text, runs jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid;
  added int := 0;
begin
  select user_id into uid from public.health_sync_keys
    where key_hash = encode(sha256(convert_to(coalesce(btrim(health_runs_sync.key), ''), 'UTF8')), 'hex');
  if uid is null then raise exception 'Unknown sync key. Make a new one in the Lab tab.' using errcode = '28000'; end if;

  insert into public.health_runs as r (user_id, started_at, distance_km, duration_s, source, synced_at)
    select uid, a, round(km, 2), s, 'health', now() from (
      select a, s, case when u ~ '^(mi|mile)' then n * 1.609344 when u = 'm' then n / 1000 else n end km from (
        select replace(substring(l from '^\s*(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2})'), ' ', 'T')::timestamp a,
               public.health_num(split_part(l, '|', 2)) n,
               lower(coalesce(substring(split_part(l, '|', 2) from '[\d.,]+\s*([A-Za-z]+)'), 'km')) u,
               public.health_secs(split_part(l, '|', 3)) s
        from public.health_lines(health_runs_sync.runs) l
        where l ~ '^\s*\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}[^|]*\|[^|]*\d[^|]*\|.*\d'
      ) p
    ) q
    where km between 0.2 and 100 and s between 60 and 36000 and s / km between 150 and 1200
      and a::date between current_date - 60 and current_date + 1
    on conflict (user_id, started_at) do update set
      distance_km = excluded.distance_km, duration_s = excluded.duration_s, source = 'health', synced_at = now();
  get diagnostics added = row_count;

  -- Shown under iPhone Health as part of the last sync (the other calls land within the same few seconds).
  update public.health_sync_keys k set last_sync_at = now(), last_result =
    case when k.last_sync_at > now() - interval '5 minutes' and k.last_result is not null
      then k.last_result || jsonb_build_object('runs', greatest(coalesce((k.last_result ->> 'runs')::int, 0), added)) else jsonb_build_object('runs', added) end
  where user_id = uid;

  return jsonb_build_object('ok', true, 'message', 'Synced ' || added || case when added = 1 then ' run' else ' runs' end);
end $$;
revoke all on function public.health_runs_sync(text, jsonb) from public;
grant execute on function public.health_runs_sync(text, jsonb) to anon, authenticated;

-- Strava ------------------------------------------------------------------------------------------------
-- Your Strava API app (made once at strava.com/settings/api) and your Strava sign-in. Only the strava Edge
-- Function reads these, with the secret key: no grants to anon or authenticated, so the app and the public
-- REST API can never see a token or the client secret.
create table if not exists public.strava_app (
  owner uuid primary key references auth.users (id) on delete cascade,
  client_id text not null check (client_id ~ '^\d{1,12}$'),
  client_secret text not null check (client_secret ~ '^[0-9a-f]{20,80}$'),
  oauth_state text unique,               -- one-time value for the Connect Strava round trip
  oauth_state_at timestamptz,
  set_at timestamptz not null default now()
);
create table if not exists public.strava_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  athlete_id bigint,
  athlete_name text,
  access_token text not null,
  refresh_token text not null,
  expires_at bigint not null,            -- seconds since 1970, as Strava sends it
  scope text,
  connected_at timestamptz not null default now(),
  last_sync_at timestamptz,
  last_result jsonb
);
alter table public.strava_app enable row level security;
alter table public.strava_links enable row level security;
revoke all on public.strava_app from anon, authenticated;
revoke all on public.strava_links from anon, authenticated;
