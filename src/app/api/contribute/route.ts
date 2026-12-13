import { db } from '@/lib/server/db';
import { fail, handle, json, readBody, requireUser } from '@/lib/server/helpers';
import { parseQuestionInput } from '@/lib/server/questionInput';

export const dynamic = 'force-dynamic';

const MAX_PENDING = 5;
const MAX_PER_DAY = 5;

interface Row {
  id: string;
  title: string;
  status: 'pending' | 'approved' | 'rejected';
  qm_note: string | null;
  created_at: string;
  reviewed_at: string | null;
}

/** The signed-in member's own contributions and the Quizmaster's decisions. */
export const GET = handle(async () => {
  const me = await requireUser();
  if (!me) return fail('Please sign in first.', 401);
  const { data, error } = await db()
    .from('question_contributions')
    .select('id, title, status, qm_note, created_at, reviewed_at')
    .eq('user_id', me.id)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return json({
    contributions: ((data ?? []) as Row[]).map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      qmNote: r.qm_note ?? undefined,
      createdAt: r.created_at,
      reviewedAt: r.reviewed_at ?? undefined,
    })),
  });
});

/** A member sends in a question. It waits for the Quizmaster to review it. */
export const POST = handle(async (req) => {
  const me = await requireUser();
  if (!me) return fail('Please sign in to contribute a question.', 401);

  const b = await readBody(req);
  const parsed = parseQuestionInput({ ...b, scheduledDate: '' });
  if ('error' in parsed) return fail(parsed.error);
  const v = parsed.value;

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [pending, recent] = await Promise.all([
    db().from('question_contributions').select('id', { count: 'exact', head: true }).eq('user_id', me.id).eq('status', 'pending'),
    db().from('question_contributions').select('id', { count: 'exact', head: true }).eq('user_id', me.id).gte('created_at', since),
  ]);
  if ((pending.count ?? 0) >= MAX_PENDING) {
    return fail(`You already have ${MAX_PENDING} questions waiting for review. Please wait for the Quizmaster to look at them first.`, 429);
  }
  if ((recent.count ?? 0) >= MAX_PER_DAY) return fail(`You can send up to ${MAX_PER_DAY} questions a day. Please try again tomorrow.`, 429);

  const { error } = await db().from('question_contributions').insert({
    user_id: me.id,
    contributor_name: me.name,
    title: v.title,
    question_text: v.questionText,
    hint_difficult: v.hintDifficult || null,
    hint_medium: v.hintMedium || null,
    hint_easy: v.hintEasy || null,
    parts: v.parts,
    explanation: v.explanation || null,
    image_path: v.imagePath || null,
    answer_image_path: v.answerImagePath || null,
    media_path: v.mediaPath || null,
    answer_media_path: v.answerMediaPath || null,
  });
  if (error) throw error;
  return json({ ok: true });
});
