-- ==============================================================================
-- QUIZ CLUB KLS GIT - MIGRATION 007
-- Canonical + alternative answers, explanation, multi-part questions (1-5 answers)
-- with points split between the parts. Funda is no longer used for checking.
-- Run ONCE in Supabase -> SQL Editor, AFTER 006. Safe to re-run.
-- Old columns (answer, funda, funda_keywords, is_funda) are kept, not dropped.
-- ==============================================================================

begin;

-- 1. questions ------------------------------------------------------------------
alter table public.questions add column if not exists parts jsonb;
alter table public.questions add column if not exists explanation text;

-- Every existing question becomes a 1-part question:
-- canonical answer stays, funda keywords become alternatives, funda text becomes the explanation.
update public.questions
   set parts = jsonb_build_array(
         jsonb_build_object(
           'label', '',
           'answer', answer,
           'alternatives', to_jsonb(coalesce(funda_keywords, array[]::text[]))
         )
       )
 where parts is null;

update public.questions set explanation = funda where explanation is null and funda is not null;

alter table public.questions alter column parts set not null;
alter table public.questions drop constraint if exists questions_parts_check;
alter table public.questions add constraint questions_parts_check
  check (jsonb_typeof(parts) = 'array' and jsonb_array_length(parts) between 1 and 5);

-- 2. submissions: what happened to each part in this attempt --------------------
alter table public.submissions add column if not exists part_results jsonb;

update public.submissions
   set part_results = jsonb_build_array(
         jsonb_build_object('idx', 0, 'label', '', 'guess', guess, 'correct', true, 'points', points_awarded)
       )
 where is_correct and part_results is null;

-- 3. New atomic submit function --------------------------------------------------
drop function if exists public.submit_answer(text, text, text, text[], integer, boolean, numeric, text, boolean, integer);
drop function if exists public.submit_answer(text, text, text, text[], integer, boolean, numeric, text);

create or replace function public.submit_answer(
  p_user_id text,
  p_question_id text,
  p_guess text,
  p_hints text[],
  p_parts jsonb,          -- [{idx,label,guess,correct,points}] for the parts answered in this attempt
  p_total_parts integer,
  p_score numeric,
  p_feedback text,
  p_forfeit boolean,
  p_max_attempts integer
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used integer;
  v_done boolean;
  v_prev integer[];
  v_solved integer[];
  v_elem jsonb;
  v_parts jsonb := '[]'::jsonb;
  v_points integer := 0;
  v_complete boolean;
begin
  -- Lock the user's row so two simultaneous submissions are processed one at a time.
  perform 1 from profiles where id = p_user_id for update;
  if not found then
    raise exception 'user_not_found';
  end if;

  select count(*), coalesce(bool_or(is_correct or is_forfeit), false)
    into v_used, v_done
    from submissions
   where user_id = p_user_id and question_id = p_question_id;

  if v_done then
    raise exception 'already_finished';
  end if;
  if v_used >= p_max_attempts then
    raise exception 'no_attempts_left';
  end if;

  -- Parts this member already solved in earlier attempts (never paid twice).
  select coalesce(array_agg(distinct (e->>'idx')::integer), array[]::integer[])
    into v_prev
    from submissions s, jsonb_array_elements(coalesce(s.part_results, '[]'::jsonb)) as e
   where s.user_id = p_user_id and s.question_id = p_question_id
     and coalesce((e->>'correct')::boolean, false);

  v_solved := v_prev;

  if not p_forfeit then
    for v_elem in select e from jsonb_array_elements(coalesce(p_parts, '[]'::jsonb)) as e loop
      if coalesce((v_elem->>'correct')::boolean, false)
         and not ((v_elem->>'idx')::integer = any(v_prev)) then
        v_points := v_points + coalesce((v_elem->>'points')::integer, 0);
        v_solved := array_append(v_solved, (v_elem->>'idx')::integer);
        v_parts := v_parts || jsonb_build_array(v_elem);
      else
        v_parts := v_parts || jsonb_build_array(jsonb_set(v_elem, '{points}', '0'::jsonb));
      end if;
    end loop;
  end if;

  v_complete := (not p_forfeit)
    and cardinality(array(select distinct x from unnest(v_solved) as x)) >= p_total_parts;

  insert into submissions
    (user_id, question_id, guess, hints_unlocked, points_awarded, is_correct,
     match_score, match_feedback, attempt_no, is_forfeit, part_results)
  values
    (p_user_id, p_question_id, p_guess, p_hints, v_points, v_complete,
     least(greatest(p_score, 0), 99.99), p_feedback, v_used + 1, p_forfeit, v_parts);

  update profiles
     set points = points + v_points,
         correct_count = correct_count + case when v_complete then 1 else 0 end,
         wrong_count = wrong_count + case when v_complete then 0 else 1 end
   where id = p_user_id;

  return v_used + 1;
end;
$$;

revoke all on function public.submit_answer(text, text, text, text[], jsonb, integer, numeric, text, boolean, integer) from public, anon, authenticated;
grant execute on function public.submit_answer(text, text, text, text[], jsonb, integer, numeric, text, boolean, integer) to service_role;

-- 4. Quizmaster override, aware of partial credit ---------------------------------
create or replace function public.qm_set_submission_result(
  p_submission_id text,
  p_correct boolean,
  p_points integer          -- full value for the hints used (100/90/70/50)
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user text;
  v_other integer;
  v_new integer;
  s submissions%rowtype;
begin
  select user_id into v_user from submissions where id = p_submission_id;
  if v_user is null then
    raise exception 'submission_not_found';
  end if;

  perform 1 from profiles where id = v_user for update;
  select * into s from submissions where id = p_submission_id for update;

  if s.is_forfeit then
    raise exception 'is_forfeit';
  end if;
  if s.is_correct = p_correct then
    return;
  end if;

  if p_correct then
    if exists (
      select 1 from submissions
       where user_id = s.user_id and question_id = s.question_id
         and is_correct and id <> s.id
    ) then
      raise exception 'already_has_correct';
    end if;

    -- Full value minus what the member already earned from partial credit elsewhere.
    select coalesce(sum(points_awarded), 0) into v_other
      from submissions
     where user_id = s.user_id and question_id = s.question_id and id <> s.id;
    v_new := greatest(p_points - v_other, 0);

    update submissions
       set is_correct = true,
           points_awarded = v_new,
           match_feedback = 'Marked correct by the Quizmaster.',
           is_overridden = true,
           overridden_at = now(),
           part_results = case when part_results is null then null else (
             select coalesce(jsonb_agg(jsonb_set(t.e, '{correct}', 'true'::jsonb) order by t.ord), '[]'::jsonb)
               from jsonb_array_elements(part_results) with ordinality as t(e, ord)
           ) end
     where id = s.id;

    update profiles
       set points = greatest(points + v_new - s.points_awarded, 0),
           correct_count = correct_count + 1,
           wrong_count = greatest(wrong_count - 1, 0)
     where id = s.user_id;
  else
    update submissions
       set is_correct = false,
           points_awarded = 0,
           match_feedback = 'Marked wrong by the Quizmaster.',
           is_overridden = true,
           overridden_at = now(),
           part_results = case when part_results is null then null else (
             select coalesce(jsonb_agg(jsonb_set(jsonb_set(t.e, '{correct}', 'false'::jsonb), '{points}', '0'::jsonb) order by t.ord), '[]'::jsonb)
               from jsonb_array_elements(part_results) with ordinality as t(e, ord)
           ) end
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
