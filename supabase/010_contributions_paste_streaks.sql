-- ==============================================================================
-- QUIZ CLUB KLS GIT - MIGRATION 010
--   * optional picture for the ANSWER of a question
--   * member-contributed questions (review queue for the Quizmaster)
--   * copy-paste flag on submissions
--   * streaks now count every attempt (not only correct answers)
-- Run ONCE in Supabase -> SQL Editor, AFTER 009. Safe to re-run.
-- ==============================================================================

begin;

-- 1. questions -------------------------------------------------------------------
alter table public.questions add column if not exists answer_image_path text;
alter table public.questions add column if not exists contributor_name text;

-- 2. submissions: copy-paste flag --------------------------------------------------
alter table public.submissions add column if not exists pasted boolean not null default false;
alter table public.submissions add column if not exists paste_reason text;

-- 3. Member-contributed questions ---------------------------------------------------
create table if not exists public.question_contributions (
  id text primary key default gen_random_uuid()::text,
  user_id text references public.profiles(id) on delete set null,
  contributor_name text not null,
  title text not null,
  question_text text not null,
  hint_difficult text,
  hint_medium text,
  hint_easy text,
  parts jsonb not null,
  explanation text,
  image_path text,
  answer_image_path text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  qm_note text,
  question_id text references public.questions(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  constraint contributions_parts_check check (jsonb_typeof(parts) = 'array' and jsonb_array_length(parts) between 1 and 5)
);
create index if not exists question_contributions_status on public.question_contributions (status, created_at desc);
create index if not exists question_contributions_user on public.question_contributions (user_id, created_at desc);

-- Counts picture uploads by members (limits abuse).
create table if not exists public.member_uploads (
  id bigserial primary key,
  user_id text not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists member_uploads_user_time on public.member_uploads (user_id, created_at desc);

alter table public.question_contributions enable row level security;
alter table public.member_uploads enable row level security;
revoke all on public.question_contributions from anon, authenticated;
revoke all on public.member_uploads from anon, authenticated;
revoke all on sequence public.member_uploads_id_seq from anon, authenticated;

-- 4. Streak freezes look at ATTEMPTS now (any real attempt, not a forfeit) ----------------
create or replace function public.apply_freezes(p_user_id text, p_today date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_last date;
  v_gap integer;
  v_have integer;
begin
  select streak_freezes into v_have from profiles where id = p_user_id for update;
  if not found then
    return 0;
  end if;

  select greatest(
           (select max((created_at at time zone 'Asia/Kolkata')::date)
              from submissions where user_id = p_user_id and not is_forfeit),
           (select max(day) from streak_freezes_used where user_id = p_user_id)
         )
    into v_last;

  if v_last is null then
    return 0;
  end if;

  v_gap := p_today - v_last - 1;
  if v_gap < 1 or v_have < v_gap then
    return 0;
  end if;

  insert into streak_freezes_used (user_id, day)
  select p_user_id, (v_last + g)::date from generate_series(1, v_gap) as g;

  update profiles set streak_freezes = streak_freezes - v_gap where id = p_user_id;
  return v_gap;
end;
$$;

-- 5. Submit function: stores the copy-paste flag and the reason the member gave ----------------
drop function if exists public.submit_answer(text, text, text, text[], jsonb, integer, numeric, text, boolean, integer);

create or replace function public.submit_answer(
  p_user_id text,
  p_question_id text,
  p_guess text,
  p_hints text[],
  p_parts jsonb,
  p_total_parts integer,
  p_score numeric,
  p_feedback text,
  p_forfeit boolean,
  p_max_attempts integer,
  p_pasted boolean default false,
  p_paste_reason text default null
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
  v_sub text;
  v_pasted boolean := coalesce(p_pasted, false) and not p_forfeit;
begin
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
     match_score, match_feedback, attempt_no, is_forfeit, part_results, pasted, paste_reason)
  values
    (p_user_id, p_question_id, p_guess, p_hints, v_points, v_complete,
     least(greatest(p_score, 0), 99.99), p_feedback, v_used + 1, p_forfeit, v_parts,
     v_pasted, case when v_pasted then left(nullif(trim(p_paste_reason), ''), 120) else null end)
  returning id into v_sub;

  update profiles
     set points = points + v_points,
         coins = coins + v_points,
         correct_count = correct_count + case when v_complete then 1 else 0 end,
         wrong_count = wrong_count + case when v_complete then 0 else 1 end
   where id = p_user_id;

  if v_points > 0 then
    insert into coin_ledger (user_id, amount, reason, ref) values (p_user_id, v_points, 'answer', v_sub);
  end if;

  return v_used + 1;
end;
$$;

revoke all on function public.apply_freezes(text, date) from public, anon, authenticated;
revoke all on function public.submit_answer(text, text, text, text[], jsonb, integer, numeric, text, boolean, integer, boolean, text) from public, anon, authenticated;
grant execute on function public.apply_freezes(text, date) to service_role;
grant execute on function public.submit_answer(text, text, text, text[], jsonb, integer, numeric, text, boolean, integer, boolean, text) to service_role;

commit;
