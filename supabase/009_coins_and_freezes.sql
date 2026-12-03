-- ==============================================================================
-- QUIZ CLUB KLS GIT - MIGRATION 009
-- Coins (a wallet that is separate from leaderboard points) and streak freezes.
-- Run ONCE in Supabase -> SQL Editor, AFTER 008. Safe to re-run.
-- ==============================================================================

begin;

-- 1. Wallet ----------------------------------------------------------------------
alter table public.profiles add column if not exists coins integer not null default 0;
alter table public.profiles add column if not exists streak_freezes integer not null default 0;
alter table public.profiles drop constraint if exists profiles_coins_check;
alter table public.profiles add constraint profiles_coins_check check (coins >= 0 and streak_freezes >= 0);

-- Every coin that comes in or goes out (answers, daily visit, streak bonus, shop, QM edits).
create table if not exists public.coin_ledger (
  id bigserial primary key,
  user_id text not null references public.profiles(id) on delete cascade,
  amount integer not null,
  reason text not null,              -- answer | daily | streak | shop | qm_adjust
  ref text,
  created_at timestamptz not null default now()
);
-- The same reward can never be paid twice for the same reference.
create unique index if not exists coin_ledger_once on public.coin_ledger (user_id, reason, ref) where ref is not null;
create index if not exists coin_ledger_user_time on public.coin_ledger (user_id, created_at desc);

-- Days (IST) that a streak freeze covered.
create table if not exists public.streak_freezes_used (
  user_id text not null references public.profiles(id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.coin_ledger enable row level security;
alter table public.streak_freezes_used enable row level security;
revoke all on public.coin_ledger from anon, authenticated;
revoke all on public.streak_freezes_used from anon, authenticated;
revoke all on sequence public.coin_ledger_id_seq from anon, authenticated;

-- 2. Give coins once per reference --------------------------------------------------
create or replace function public.award_coins(p_user_id text, p_amount integer, p_reason text, p_ref text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint;
begin
  if p_amount <= 0 then
    return false;
  end if;
  perform 1 from profiles where id = p_user_id for update;
  if not found then
    return false;
  end if;

  insert into coin_ledger (user_id, amount, reason, ref)
  values (p_user_id, p_amount, p_reason, p_ref)
  on conflict do nothing
  returning id into v_id;

  if v_id is null then
    return false;            -- already paid
  end if;

  update profiles set coins = coins + p_amount where id = p_user_id;
  return true;
end;
$$;

-- 3. Buy streak freezes -------------------------------------------------------------
create or replace function public.buy_streak_freezes(p_user_id text, p_qty integer, p_price integer, p_max integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coins integer;
  v_have integer;
begin
  select coins, streak_freezes into v_coins, v_have from profiles where id = p_user_id for update;
  if not found then
    raise exception 'user_not_found';
  end if;
  if p_qty < 1 or p_price < 0 then
    raise exception 'bad_request';
  end if;
  if v_have + p_qty > p_max then
    raise exception 'freeze_limit';
  end if;
  if v_coins < p_price then
    raise exception 'not_enough_coins';
  end if;

  update profiles set coins = coins - p_price, streak_freezes = streak_freezes + p_qty where id = p_user_id;
  insert into coin_ledger (user_id, amount, reason, ref) values (p_user_id, -p_price, 'shop', null);
end;
$$;

-- 4. Use freezes for missed days ---------------------------------------------------
-- If the member missed one or more FULL days (before today) since their last solved/frozen day and
-- owns enough freezes to cover ALL of them, the freezes are used. Otherwise nothing changes.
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
              from submissions where user_id = p_user_id and is_correct),
           (select max(day) from streak_freezes_used where user_id = p_user_id)
         )
    into v_last;

  if v_last is null then
    return 0;
  end if;

  v_gap := p_today - v_last - 1;      -- whole days missed before today
  if v_gap < 1 or v_have < v_gap then
    return 0;
  end if;

  insert into streak_freezes_used (user_id, day)
  select p_user_id, (v_last + g)::date from generate_series(1, v_gap) as g;

  update profiles set streak_freezes = streak_freezes - v_gap where id = p_user_id;
  return v_gap;
end;
$$;

-- 5. Answer submit: now also pays coins (same amount as the points earned) ---------------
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
  v_sub text;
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
     match_score, match_feedback, attempt_no, is_forfeit, part_results)
  values
    (p_user_id, p_question_id, p_guess, p_hints, v_points, v_complete,
     least(greatest(p_score, 0), 99.99), p_feedback, v_used + 1, p_forfeit, v_parts)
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

-- 6. Quizmaster override: keeps coins in step with points -----------------------------------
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
           coins = greatest(coins + v_new - s.points_awarded, 0),
           correct_count = correct_count + 1,
           wrong_count = greatest(wrong_count - 1, 0)
     where id = s.user_id;

    if v_new <> s.points_awarded then
      insert into coin_ledger (user_id, amount, reason, ref)
      values (s.user_id, v_new - s.points_awarded, 'qm_adjust', s.id || ':' || (extract(epoch from clock_timestamp())::bigint)::text);
    end if;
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
           coins = greatest(coins - s.points_awarded, 0),
           correct_count = greatest(correct_count - 1, 0),
           wrong_count = wrong_count + 1
     where id = s.user_id;

    if s.points_awarded > 0 then
      insert into coin_ledger (user_id, amount, reason, ref)
      values (s.user_id, -s.points_awarded, 'qm_adjust', s.id || ':' || (extract(epoch from clock_timestamp())::bigint)::text);
    end if;
  end if;
end;
$$;

revoke all on function public.award_coins(text, integer, text, text) from public, anon, authenticated;
revoke all on function public.buy_streak_freezes(text, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.apply_freezes(text, date) from public, anon, authenticated;
revoke all on function public.submit_answer(text, text, text, text[], jsonb, integer, numeric, text, boolean, integer) from public, anon, authenticated;
revoke all on function public.qm_set_submission_result(text, boolean, integer) from public, anon, authenticated;
grant execute on function public.award_coins(text, integer, text, text) to service_role;
grant execute on function public.buy_streak_freezes(text, integer, integer, integer) to service_role;
grant execute on function public.apply_freezes(text, date) to service_role;
grant execute on function public.submit_answer(text, text, text, text[], jsonb, integer, numeric, text, boolean, integer) to service_role;
grant execute on function public.qm_set_submission_result(text, boolean, integer) to service_role;

commit;
