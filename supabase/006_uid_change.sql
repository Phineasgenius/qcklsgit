-- ==============================================================================
-- QUIZ CLUB KLS GIT - MIGRATION 006
-- Members may change their college UID once per year.
-- Run ONCE in Supabase -> SQL Editor, AFTER 005. Safe to re-run.
-- ==============================================================================

begin;

alter table public.profiles add column if not exists uid_changed_at timestamptz;

-- Case-insensitive uniqueness, so "GIT24CS100-T" and "git24cs100-t" are the same UID.
-- Skipped (with a notice) if old data already contains such clashes.
do $$
begin
  create unique index if not exists profiles_uid_lower_unique on public.profiles (lower(uid));
exception when others then
  raise notice 'Skipped case-insensitive UID index: %', sqlerrm;
end $$;

commit;
