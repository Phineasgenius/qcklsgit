import { db } from '@/lib/server/db';
import { fail, handle, json, requireUser } from '@/lib/server/helpers';
import { getActiveQuestion, isOpenForPoints, istDate, maxAttemptsFor, type QuestionRow } from '@/lib/server/qotd';
import type { LibraryItem } from '@/types';

export const dynamic = 'force-dynamic';

interface Sub {
  question_id: string;
  is_correct: boolean;
  is_forfeit: boolean;
  points_awarded: number;
}

/** Every question that has already had its day, newest first, with this member's progress (no answers). */
export const GET = handle(async () => {
  const me = await requireUser();
  if (!me) return fail('Please sign in to open the library.', 401);
  await getActiveQuestion(); // switches to today's question first, if that is due

  const [qs, subs] = await Promise.all([
    db().from('questions').select('*').eq('status', 'archived').not('published_at', 'is', null).order('published_at', { ascending: false }),
    db().from('submissions').select('question_id, is_correct, is_forfeit, points_awarded').eq('user_id', me.id),
  ]);
  if (qs.error) throw qs.error;
  if (subs.error) throw subs.error;

  const mine = new Map<string, Sub[]>();
  for (const s of (subs.data ?? []) as Sub[]) mine.set(s.question_id, [...(mine.get(s.question_id) ?? []), s]);

  const items = ((qs.data ?? []) as QuestionRow[]).map<LibraryItem>((q) => {
    const rows = mine.get(q.id) ?? [];
    const status = rows.some((r) => r.is_correct)
      ? 'solved'
      : rows.some((r) => r.is_forfeit)
      ? 'forfeited'
      : rows.length === 0
      ? 'new'
      : rows.length >= maxAttemptsFor(q)
      ? 'failed'
      : 'in_progress';
    return {
      id: q.id,
      edition: q.edition,
      title: q.title,
      date: istDate(q.published_at),
      open: isOpenForPoints(q),
      status,
      points: rows.reduce((sum, r) => sum + r.points_awarded, 0),
    };
  });

  return json({ items });
});
