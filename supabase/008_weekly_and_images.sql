-- ==============================================================================
-- QUIZ CLUB KLS GIT - MIGRATION 008
-- (a) Weekly leaderboard (Mon-Sun, IST) + saved weekly winners
-- (b) Optional image for a question (stored in Supabase Storage)
-- Run ONCE in Supabase -> SQL Editor, AFTER 007. Safe to re-run.
-- ==============================================================================

begin;

-- ------------------------------------------------------------------------------
-- (a) Weekly leaderboard
-- ------------------------------------------------------------------------------
create table if not exists public.weekly_snapshots (
  week_start date primary key,           -- the Monday (IST) of a finished week
  created_at timestamptz not null default now()
);

create table if not exists public.weekly_winners (
  week_start date not null,
  rank integer not null check (rank between 1 and 3),
  user_id text references public.profiles(id) on delete set null,   -- kept as history if the account is deleted
  name text not null,
  uid text not null,
  points integer not null,
  correct_count integer not null,
  wrong_count integer not null,
  primary key (week_start, rank)
);

alter table public.weekly_snapshots enable row level security;
alter table public.weekly_winners enable row level security;
revoke all on public.weekly_snapshots from anon, authenticated;
revoke all on public.weekly_winners from anon, authenticated;

-- Ranking for any time window: points, then correct/wrong ratio, then more correct, then earlier sign-up.
create or replace function public.weekly_board(p_start timestamptz, p_end timestamptz)
returns table (
  rank_no bigint,
  user_id text,
  user_name text,
  user_uid text,
  points bigint,
  correct_count bigint,
  wrong_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with agg as (
    select p.id as uid_id,
           p.name as nm,
           p.uid as ud,
           p.created_at as joined,
           coalesce(sum(s.points_awarded), 0)::bigint as pts,
           (count(*) filter (where s.is_correct))::bigint as cc,
           (count(*) filter (where not s.is_correct))::bigint as wc
      from submissions s
      join profiles p on p.id = s.user_id
     where s.created_at >= p_start and s.created_at < p_end and p.role = 'user'
     group by p.id, p.name, p.uid, p.created_at
  )
  select (row_number() over (
            order by pts desc,
                     (case when wc = 0 then cc::numeric else cc::numeric / wc end) desc,
                     cc desc,
                     joined asc
          ))::bigint as rank_no,
         uid_id, nm, ud, pts, cc, wc
    from agg
   order by rank_no;
$$;

-- Saves the top 3 of every finished week that has not been saved yet (also back-fills old weeks).
create or replace function public.snapshot_finished_weeks()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_first timestamptz;
  v_cur date;
  v_last date;
  v_start timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('snapshot_finished_weeks'));

  select min(created_at) into v_first from submissions;
  if v_first is null then
    return;
  end if;

  v_last := date_trunc('week', now() at time zone 'Asia/Kolkata')::date - 7;   -- last finished Monday
  v_cur  := date_trunc('week', v_first at time zone 'Asia/Kolkata')::date;

  while v_cur <= v_last loop
    if not exists (select 1 from weekly_snapshots where week_start = v_cur) then
      v_start := v_cur::timestamp at time zone 'Asia/Kolkata';

      insert into weekly_winners (week_start, rank, user_id, name, uid, points, correct_count, wrong_count)
      select v_cur, b.rank_no::integer, b.user_id, b.user_name, b.user_uid,
             b.points::integer, b.correct_count::integer, b.wrong_count::integer
        from weekly_board(v_start, v_start + interval '7 days') b
       where b.rank_no <= 3 and b.points > 0;

      insert into weekly_snapshots (week_start) values (v_cur);
    end if;
    v_cur := v_cur + 7;
  end loop;
end;
$$;

revoke all on function public.weekly_board(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.snapshot_finished_weeks() from public, anon, authenticated;
grant execute on function public.weekly_board(timestamptz, timestamptz) to service_role;
grant execute on function public.snapshot_finished_weeks() to service_role;

-- ------------------------------------------------------------------------------
-- (b) Question images
-- ------------------------------------------------------------------------------
alter table public.questions add column if not exists image_path text;

-- Public bucket (images are shown to members); only the server can write to it.
-- If this block prints a notice, create the bucket by hand instead:
-- Supabase -> Storage -> New bucket -> name "question-images" -> Public bucket ON.
do $$
begin
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('question-images', 'question-images', true, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update
    set public = true,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;
exception when others then
  raise notice 'Could not create the storage bucket automatically (%). Create a PUBLIC bucket named question-images in the Supabase dashboard.', sqlerrm;
end $$;

commit;
