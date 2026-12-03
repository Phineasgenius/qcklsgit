-- ==============================================================================
-- QUIZ CLUB KLS GIT - MIGRATION 005
-- Quizmaster picks the date a question becomes the Question of the Day.
-- Run ONCE in Supabase -> SQL Editor, AFTER 004. Safe to re-run.
-- ==============================================================================

begin;

alter table public.questions add column if not exists scheduled_date date;

-- Only one waiting (draft) question per date.
create unique index if not exists questions_scheduled_date_unique
  on public.questions (scheduled_date)
  where scheduled_date is not null and status = 'draft';

-- Replaces the rotation from 004:
--   1. a draft whose scheduled_date is today (or the latest one already due) goes live;
--   2. otherwise the next UNSCHEDULED draft in edition order goes live;
--   3. otherwise the current question stays.
create or replace function public.rotate_qotd()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_active questions%rowtype;
  v_next text;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  perform pg_advisory_xact_lock(hashtext('rotate_qotd'));

  select * into v_active from questions where status = 'active' limit 1;
  if not found or v_active.published_at is null then
    return null;
  end if;

  -- Already switched today (IST)? Nothing to do.
  if (v_active.published_at at time zone 'Asia/Kolkata')::date >= v_today then
    return null;
  end if;

  select id into v_next
    from questions
   where status = 'draft' and scheduled_date is not null and scheduled_date <= v_today
   order by scheduled_date desc, edition desc
   limit 1;

  if v_next is null then
    select id into v_next
      from questions
     where status = 'draft' and scheduled_date is null and edition > v_active.edition
     order by edition asc
     limit 1;
  end if;

  if v_next is null then
    return null;
  end if;

  update questions set status = 'archived' where id = v_active.id;
  update questions set status = 'active', published_at = now() where id = v_next;
  return v_next;
end;
$$;

revoke all on function public.rotate_qotd() from public, anon, authenticated;
grant execute on function public.rotate_qotd() to service_role;

commit;
