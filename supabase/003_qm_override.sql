-- ==============================================================================
-- QUIZ CLUB KLS GIT - MIGRATION 003
-- Quizmaster can manually mark a submission correct / wrong.
-- Run ONCE in Supabase -> SQL Editor, AFTER 002. Safe to re-run.
-- ==============================================================================

begin;

alter table public.submissions add column if not exists is_overridden boolean not null default false;
alter table public.submissions add column if not exists overridden_at timestamptz;

create or replace function public.qm_set_submission_result(
  p_submission_id text,
  p_correct boolean,
  p_points integer
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user text;
  s submissions%rowtype;
begin
  select user_id into v_user from submissions where id = p_submission_id;
  if v_user is null then
    raise exception 'submission_not_found';
  end if;

  -- Same lock order as submit_answer (profile first) so the two never deadlock.
  perform 1 from profiles where id = v_user for update;
  select * into s from submissions where id = p_submission_id for update;

  if s.is_forfeit then
    raise exception 'is_forfeit';
  end if;
  if s.is_correct = p_correct then
    return; -- nothing to change
  end if;

  if p_correct then
    -- A user may have only one correct attempt per question.
    if exists (
      select 1 from submissions
       where user_id = s.user_id and question_id = s.question_id
         and is_correct and id <> s.id
    ) then
      raise exception 'already_has_correct';
    end if;

    update submissions
       set is_correct = true,
           points_awarded = p_points,
           match_feedback = 'Marked correct by the Quizmaster.',
           is_overridden = true,
           overridden_at = now()
     where id = s.id;

    update profiles
       set points = points + p_points,
           correct_count = correct_count + 1,
           wrong_count = greatest(wrong_count - 1, 0)
     where id = s.user_id;
  else
    update submissions
       set is_correct = false,
           points_awarded = 0,
           match_feedback = 'Marked wrong by the Quizmaster.',
           is_overridden = true,
           overridden_at = now()
     where id = s.id;

    update profiles
       set points = greatest(points - s.points_awarded, 0),
           correct_count = greatest(correct_count - 1, 0),
           wrong_count = wrong_count + 1
     where id = s.user_id;
  end if;
end;
$$;

revoke all on function public.qm_set_submission_result(text, boolean, integer) from public, anon, authenticated;
grant execute on function public.qm_set_submission_result(text, boolean, integer) to service_role;

commit;
