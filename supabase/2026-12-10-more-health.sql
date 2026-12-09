-- Run once on an existing database: more iPhone Health types (distance, flights, active energy,
-- walking speed, and resting heart rate and body fat if a device writes them).
alter table public.health_days
  add column if not exists distance_km numeric check (distance_km is null or distance_km between 0 and 200),
  add column if not exists flights integer check (flights is null or flights between 0 and 1000),
  add column if not exists active_kcal integer check (active_kcal is null or active_kcal between 0 and 10000),
  add column if not exists walk_speed_kmh numeric check (walk_speed_kmh is null or walk_speed_kmh between 0.5 and 15),
  add column if not exists resting_hr numeric check (resting_hr is null or resting_hr between 25 and 220),
  add column if not exists body_fat_pct numeric check (body_fat_pct is null or body_fat_pct between 2 and 70);
drop function if exists public.health_sync(text, jsonb, jsonb, jsonb);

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
