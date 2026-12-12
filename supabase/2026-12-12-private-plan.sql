-- Keep the weight plan out of the public repo: one jsonb column on your own profile row.
-- protein_profile already has row level security (only you can read or change your row), so nothing else is needed.
alter table public.protein_profile add column if not exists plan jsonb;

-- Then, in the SQL editor, set your own numbers (don't commit them):
-- update public.protein_profile set plan = '{"startKg": 0, "milestoneKg": 0, "finalKg": 0, "floorKg": 0}'::jsonb;
