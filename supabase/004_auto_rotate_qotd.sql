-- ==============================================================================
-- QUIZ CLUB KLS GIT - MIGRATION 004
-- Automatic daily rotation of the Question of the Day (lazy, on page load).
-- Run ONCE in Supabase -> SQL Editor, AFTER 003. Safe to re-run.
-- ==============================================================================

begin;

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
  -- One rotation at a time: simultaneous visitors queue here, and the
  -- later ones see the already-rotated question and do nothing.
  perform pg_advisory_xact_lock(hashtext('rotate_qotd'));

  select * into v_active from questions where status = 'active' limit 1;
  if not found or v_active.published_at is null then
    return null;
  end if;

  -- Still today's question (IST calendar day)? Nothing to do.
  if (v_active.published_at at time zone 'Asia/Kolkata')::date >= v_today then
    return null;
  end if;

  -- Next edition = lowest-numbered draft above the current edition.
  select id into v_next
    from questions
   where status = 'draft' and edition > v_active.edition
   order by edition asc
   limit 1;

  -- No next question dumped yet: keep the current one live.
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
