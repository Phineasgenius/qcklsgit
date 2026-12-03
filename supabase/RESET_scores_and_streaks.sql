-- ==============================================================================
-- QUIZ CLUB KLS GIT - RESET EVERYONE'S SCORES AND STREAKS
-- Run in Supabase -> SQL Editor, AFTER migration 009. NOT part of the normal migrations.
--
-- What it does
--   * sets every member's total points, correct count and wrong count to 0
--   * resets all streaks (streaks are worked out from the answer history, so the history is cleared)
--   * empties this week's leaderboard and the Past Winners list
--   * clears every member's answer attempts and unlocked hints
-- What it keeps
--   * accounts, passwords, profile details, UIDs
--   * all questions (drafts, the live one, archived) and their images
--   * coins and streak freezes (see the OPTIONAL block at the bottom)
--
-- A backup copy of what it removes is saved first (backup_* tables). It cannot be undone
-- from the website, only by copying rows back from those backup tables.
-- ==============================================================================

begin;

-- 1. Backups (created once; running the script again will NOT overwrite the first backup)
create table if not exists public.backup_profiles_before_reset as
  select id, name, uid, points, correct_count, wrong_count, coins, streak_freezes from public.profiles;
create table if not exists public.backup_submissions_before_reset as table public.submissions;
create table if not exists public.backup_hint_unlocks_before_reset as table public.hint_unlocks;
create table if not exists public.backup_weekly_winners_before_reset as table public.weekly_winners;
create table if not exists public.backup_streak_freezes_used_before_reset as table public.streak_freezes_used;

alter table public.backup_profiles_before_reset enable row level security;
alter table public.backup_submissions_before_reset enable row level security;
alter table public.backup_hint_unlocks_before_reset enable row level security;
alter table public.backup_weekly_winners_before_reset enable row level security;
alter table public.backup_streak_freezes_used_before_reset enable row level security;

-- 2. Reset
delete from public.hint_unlocks;
delete from public.submissions;
delete from public.streak_freezes_used;
delete from public.weekly_winners;
delete from public.weekly_snapshots;

update public.profiles
   set points = 0, correct_count = 0, wrong_count = 0
 where role = 'user';

commit;

-- 3. Quick check: all three numbers should be 0
select count(*) as members,
       coalesce(sum(points), 0) as total_points,
       (select count(*) from public.submissions) as submissions_left
  from public.profiles where role = 'user';

-- ------------------------------------------------------------------------------
-- OPTIONAL: also reset coins and streak freezes (a completely fresh start).
-- Remove the /* and */ lines to run it.
-- ------------------------------------------------------------------------------
/*
begin;
delete from public.coin_ledger;
update public.profiles set coins = 0, streak_freezes = 0 where role = 'user';
commit;
*/
