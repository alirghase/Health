-- Health app: full database setup for a fresh Supabase project.
-- Part 1 rebuilds the Food, Weight and Train tables; part 2 is the Lab tab update.
-- Every table is locked to its owner with row level security.

-- 1) Food, Weight and Train -------------------------------------------------------------------------------
create table public.protein_profile (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  weight_kg numeric,
  height_cm numeric,
  target_kg numeric,
  g_per_kg numeric not null default 1.8,
  waist_target_cm numeric,
  age integer,
  steps_per_day integer,
  kcal_target integer,
  custom_foods jsonb not null default '[]' check (jsonb_typeof(custom_foods) = 'array'),
  saved_at bigint not null
);

create table public.protein_days (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  entries jsonb not null check (jsonb_typeof(entries) = 'array'),
  saved_at bigint not null,
  primary key (user_id, date)
);

create table public.body_measurements (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  measures jsonb not null check (jsonb_typeof(measures) = 'object'),
  saved_at bigint not null,
  primary key (user_id, date)
);

create table public.workouts (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  date date not null,
  session text not null,
  entries jsonb not null,
  saved_at bigint not null,
  primary key (user_id, id)
);
create index workouts_user_date on public.workouts (user_id, date);

do $$
declare t text;
begin
  foreach t in array array['protein_profile', 'protein_days', 'body_measurements', 'workouts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "read own rows" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('create policy "add own rows" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "change own rows" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "delete own rows" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- 2) Lab tab ----------------------------------------------------------------------------------------------
-- Health's Lab tab: iPhone Health data, a supplements tracker and a daily check-in.
-- Everything here is new: no existing table is changed.

-- 1) iPhone Health, synced by an Apple Shortcut ---------------------------------------------------------
-- One row per day. The app only reads (and can delete) these rows; they are written by health_sync below,
-- which the Shortcut calls with the account's sync key.
create table public.health_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  steps integer check (steps is null or steps between 0 and 200000),
  sleep_min integer check (sleep_min is null or sleep_min between 0 and 1440),     -- asleep (core + deep + REM)
  in_bed_min integer check (in_bed_min is null or in_bed_min between 0 and 1440),
  weight_kg numeric check (weight_kg is null or weight_kg between 30 and 300),
  distance_km numeric check (distance_km is null or distance_km between 0 and 200),
  flights integer check (flights is null or flights between 0 and 1000),
  active_kcal integer check (active_kcal is null or active_kcal between 0 and 10000),
  walk_speed_kmh numeric check (walk_speed_kmh is null or walk_speed_kmh between 0.5 and 15),
  resting_hr numeric check (resting_hr is null or resting_hr between 25 and 220),
  body_fat_pct numeric check (body_fat_pct is null or body_fat_pct between 2 and 70),
  synced_at timestamptz not null default now(),
  primary key (user_id, date)
);

-- The sync key: only its SHA-256 is stored, so the key itself is shown once, in the app, and nowhere else.
create table public.health_sync_keys (
  user_id uuid primary key references auth.users (id) on delete cascade,
  key_hash text not null unique,
  created_at timestamptz not null default now(),
  last_sync_at timestamptz,
  last_result jsonb
);

alter table public.health_days enable row level security;
alter table public.health_sync_keys enable row level security;
revoke all on public.health_days from anon, authenticated;
revoke all on public.health_sync_keys from anon, authenticated;
grant select, delete on public.health_days to authenticated;
grant select, delete on public.health_sync_keys to authenticated;

create policy "read own health days" on public.health_days
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "delete own health days" on public.health_days
  for delete to authenticated using ((select auth.uid()) = user_id);
create policy "read own sync key" on public.health_sync_keys
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "delete own sync key" on public.health_sync_keys
  for delete to authenticated using ((select auth.uid()) = user_id);

-- A new sync key for the signed-in account (replaces any old one, which stops working). Returned once.
create function public.health_new_key() returns text
language plpgsql security definer set search_path = '' as $$
declare
  k text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  insert into public.health_sync_keys (user_id, key_hash)
    values (auth.uid(), encode(sha256(convert_to(k, 'UTF8')), 'hex'))
    on conflict (user_id) do update set key_hash = excluded.key_hash, created_at = now(), last_sync_at = null, last_result = null;
  return k;
end $$;
revoke all on function public.health_new_key() from public, anon;
grant execute on function public.health_new_key() to authenticated;

-- Lines the Shortcut sends: a JSON list of text, or one text with a line per item.
create function public.health_lines(v jsonb) returns setof text
language sql immutable set search_path = '' as $$
  select t from (
    select jsonb_array_elements_text(v) as t where jsonb_typeof(v) = 'array'
    union all
    select regexp_split_to_table(v #>> '{}', E'[\\r\\n]+') where jsonb_typeof(v) = 'string'
  ) s where btrim(t) <> '' limit 3000
$$;
revoke all on function public.health_lines(jsonb) from public, anon, authenticated;

-- "1.234,5" / "1,234.5" / "8432" / "90,4" -> a number. Thousands separators go, a lone comma is a decimal point.
create function public.health_num(t text) returns numeric
language sql immutable set search_path = '' as $$
  select case
    when n is null then null
    when n ~ '^\d{1,3}(,\d{3})+(\.\d+)?$' then replace(n, ',', '')::numeric
    when n ~ '^\d{1,3}(\.\d{3})+(,\d+)?$' then replace(replace(n, '.', ''), ',', '.')::numeric
    when n ~ '^\d+,\d+$' then replace(n, ',', '.')::numeric
    when n ~ '^\d+(\.\d+)?$' then n::numeric
  end
  from (select substring(t from '(\d[\d.,]*\d|\d)') as n) s
$$;
revoke all on function public.health_num(text) from public, anon, authenticated;

-- "2026-12-07=3.4 km" lines -> (date, number, unit in lower case). Used for every Health type that has a unit.
create or replace function public.health_pairs(v jsonb) returns table (d date, n numeric, u text)
language sql immutable set search_path = '' as $$
  select substring(l from '^\s*(\d{4}-\d{2}-\d{2})')::date,
         public.health_num(substring(l from '=(.*)$')),
         lower(coalesce(substring(l from '=\s*[\d.,]+\s*([A-Za-z/%]+(?:/[A-Za-z]+)?)'), ''))
  from public.health_lines(v) l where l ~ '^\s*\d{4}-\d{2}-\d{2}\s*='
$$;
revoke all on function public.health_pairs(jsonb) from public, anon, authenticated;

-- The Shortcut's call. Lines, oldest first:
--   steps, flights:          "2026-12-07=8432"            (grouped by day)
--   distance, energy:        "2026-12-07=6.1 km"          (grouped by day; mi, m, kJ are converted)
--   weight, fat, speed, rhr: "2026-12-07=90.4 kg"         (each sample; averaged per day; st, lb, mph converted)
--   sleep:                   "2026-12-06T23:10|2026-12-07T06:40|Core"   (each sample; a night is the date you wake up)
-- Day totals keep the higher of the stored and new figure, so a part day at the edge of the window
-- never overwrites a full one. Averages are replaced day by day.
-- Without a watch, Health usually has no 'asleep' samples, only 'In Bed' from the iPhone's Sleep schedule;
-- both are kept and the app shows asleep when there is one, otherwise in bed.
create function public.health_sync(
  key text, steps jsonb default null, sleep jsonb default null, weight jsonb default null,
  distance jsonb default null, flights jsonb default null, energy jsonb default null,
  speed jsonb default null, rhr jsonb default null, fat jsonb default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid;
  touched int := 0;
  res jsonb;
begin
  select user_id into uid from public.health_sync_keys
    where key_hash = encode(sha256(convert_to(coalesce(btrim(health_sync.key), ''), 'UTF8')), 'hex');
  if uid is null then raise exception 'Unknown sync key. Make a new one in the Lab tab.' using errcode = '28000'; end if;

  create temp table if not exists _h (date date primary key, steps int, sleep_min int, in_bed_min int, weight_kg numeric,
    distance_km numeric, flights int, active_kcal int, walk_speed_kmh numeric, resting_hr numeric, body_fat_pct numeric) on commit drop;
  truncate _h;

  -- Day totals
  insert into _h (date, steps)
    select d, round(max(n)) from public.health_pairs(health_sync.steps) where n between 0 and 200000 group by d
    on conflict (date) do update set steps = excluded.steps;
  insert into _h (date, flights)
    select d, round(max(n)) from public.health_pairs(health_sync.flights) where n between 0 and 1000 group by d
    on conflict (date) do update set flights = excluded.flights;
  insert into _h (date, distance_km)
    select d, round(max(km), 2) from (
      select d, case when u ~ '^(mi|mile)' then n * 1.609344 when u = 'm' then n / 1000 else n end km
      from public.health_pairs(health_sync.distance)) s where km between 0 and 200 group by d
    on conflict (date) do update set distance_km = excluded.distance_km;
  insert into _h (date, active_kcal)
    select d, round(max(k)) from (
      select d, case when u ~ '^kj' then n / 4.184 else n end k
      from public.health_pairs(health_sync.energy)) s where k between 0 and 10000 group by d
    on conflict (date) do update set active_kcal = excluded.active_kcal;

  -- Averages of each day's samples
  insert into _h (date, weight_kg)
    select d, round(avg(kg), 2) from (
      select d, case when u ~ '^(lb|pound)' then n * 0.45359237 when u ~ '^(st|stone)' then n * 6.35029318 else n end kg
      from public.health_pairs(health_sync.weight)) s where kg between 30 and 300 group by d
    on conflict (date) do update set weight_kg = excluded.weight_kg;
  insert into _h (date, walk_speed_kmh)
    select d, round(avg(k), 2) from (
      select d, case when u ~ '^(mph|mi)' then n * 1.609344 when u = 'm/s' then n * 3.6 else n end k
      from public.health_pairs(health_sync.speed)) s where k between 0.5 and 15 group by d
    on conflict (date) do update set walk_speed_kmh = excluded.walk_speed_kmh;
  insert into _h (date, resting_hr)
    select d, round(avg(n), 1) from public.health_pairs(health_sync.rhr) where n between 25 and 220 group by d
    on conflict (date) do update set resting_hr = excluded.resting_hr;
  insert into _h (date, body_fat_pct)
    select d, round(avg(p), 1) from (
      select d, case when n < 1 then n * 100 else n end p from public.health_pairs(health_sync.fat)) s
    where p between 2 and 70 group by d
    on conflict (date) do update set body_fat_pct = excluded.body_fat_pct;

  -- Sleep: overlapping samples (phone and watch) are merged before adding up. A sample belongs to the night
  -- of the date six hours after it starts, so anything from 6 pm counts towards the next morning.
  insert into _h (date, sleep_min, in_bed_min)
    with seg as (
      select (a + interval '6 hours')::date d, tsrange(a, b) r, kind from (
        select substring(l from '^\s*(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2})')::timestamp a,
               substring(l from '\|\s*(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2})')::timestamp b,
               case when l ~* 'in ?bed' then 'bed' when l ~* '(core|deep|rem|asleep|light)' then 'asleep' end kind
        from public.health_lines(health_sync.sleep) l
        where l ~ '^\s*\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}[^|]*\|\s*\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}'
      ) x where kind is not null and b > a and b - a < interval '16 hours'
    ), merged as (
      select d, kind, unnest(range_agg(r)) r from seg group by d, kind
    ), mins as (
      select d, kind, round(sum(extract(epoch from upper(r) - lower(r))) / 60) m from merged group by d, kind
    )
    select d, max(m) filter (where kind = 'asleep'), max(m) filter (where kind = 'bed') from mins group by d
    on conflict (date) do update set sleep_min = excluded.sleep_min, in_bed_min = excluded.in_bed_min;

  -- Only the last 60 days are taken, so a mistyped date can't scatter rows across years.
  delete from _h where date > current_date + 1 or date < current_date - 60;

  insert into public.health_days as h (user_id, date, steps, sleep_min, in_bed_min, weight_kg,
      distance_km, flights, active_kcal, walk_speed_kmh, resting_hr, body_fat_pct, synced_at)
    select uid, date, steps, sleep_min, in_bed_min, weight_kg,
      distance_km, flights, active_kcal, walk_speed_kmh, resting_hr, body_fat_pct, now() from _h
    on conflict (user_id, date) do update set
      steps = greatest(h.steps, excluded.steps),
      sleep_min = greatest(h.sleep_min, excluded.sleep_min),
      in_bed_min = greatest(h.in_bed_min, excluded.in_bed_min),
      distance_km = greatest(h.distance_km, excluded.distance_km),
      flights = greatest(h.flights, excluded.flights),
      active_kcal = greatest(h.active_kcal, excluded.active_kcal),
      weight_kg = coalesce(excluded.weight_kg, h.weight_kg),
      walk_speed_kmh = coalesce(excluded.walk_speed_kmh, h.walk_speed_kmh),
      resting_hr = coalesce(excluded.resting_hr, h.resting_hr),
      body_fat_pct = coalesce(excluded.body_fat_pct, h.body_fat_pct),
      synced_at = now();
  get diagnostics touched = row_count;

  -- The Shortcut sends in two parts a few seconds apart, so a sync within 5 minutes adds to the last result.
  res := jsonb_strip_nulls(jsonb_build_object(
    'steps', nullif((select count(*) from _h where steps is not null), 0),
    'sleep', nullif((select count(*) from _h where sleep_min is not null or in_bed_min is not null), 0),
    'weight', nullif((select count(*) from _h where weight_kg is not null), 0),
    'distance', nullif((select count(*) from _h where distance_km is not null), 0),
    'flights', nullif((select count(*) from _h where flights is not null), 0),
    'energy', nullif((select count(*) from _h where active_kcal is not null), 0),
    'speed', nullif((select count(*) from _h where walk_speed_kmh is not null), 0),
    'rhr', nullif((select count(*) from _h where resting_hr is not null), 0),
    'fat', nullif((select count(*) from _h where body_fat_pct is not null), 0)));
  update public.health_sync_keys k set last_sync_at = now(), last_result =
    case when k.last_sync_at > now() - interval '5 minutes' and k.last_result is not null
      then k.last_result || res || jsonb_build_object('days', greatest(coalesce((k.last_result ->> 'days')::int, 0), touched))
      else res || jsonb_build_object('days', touched) end
  where user_id = uid;

  return jsonb_build_object('ok', true, 'message', 'Synced ' || touched || case when touched = 1 then ' day' else ' days' end || ' from Apple Health');
end $$;
revoke all on function public.health_sync(text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) from public;
grant execute on function public.health_sync(text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) to anon, authenticated;

-- 2) Supplements and the daily check-in ----------------------------------------------------------------
-- Lab settings: one row per account. supplements: [{ id, name, when: "morning" | "day" | "night" }].
create table public.lab_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  supplements jsonb not null default '[]' check (jsonb_typeof(supplements) = 'array' and pg_column_size(supplements) < 8000),
  saved_at bigint not null
);

-- One row per day: { supps: { id: "HH:MM" }, check: { energy, hunger, mood, sore: 1-5 }, water: glasses }.
create table public.lab_days (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 4000),
  saved_at bigint not null,
  primary key (user_id, date)
);

alter table public.lab_settings enable row level security;
alter table public.lab_days enable row level security;
revoke all on public.lab_settings from anon;
revoke all on public.lab_days from anon;
grant select, insert, update, delete on public.lab_settings to authenticated;
grant select, insert, update, delete on public.lab_days to authenticated;

create policy "read own lab settings" on public.lab_settings for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own lab settings" on public.lab_settings for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "change own lab settings" on public.lab_settings for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own lab settings" on public.lab_settings for delete to authenticated using ((select auth.uid()) = user_id);

create policy "read own lab days" on public.lab_days for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own lab days" on public.lab_days for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "change own lab days" on public.lab_days for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own lab days" on public.lab_days for delete to authenticated using ((select auth.uid()) = user_id);
