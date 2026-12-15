-- Runs come from the strava Edge Function, and iPhone Shortcuts can't read workouts, so nothing calls
-- health_runs_sync. Take it off the public API (it was callable by anyone holding a sync key).
-- To bring it back: grant execute on function public.health_runs_sync(text, jsonb) to anon, authenticated;
revoke execute on function public.health_runs_sync(text, jsonb) from public, anon, authenticated;
