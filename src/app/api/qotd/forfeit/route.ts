import { db } from '@/lib/server/db';
import { playableQuestion } from '@/lib/server/play';
import { fail, freshUser, handle, json, readBody, requireUser } from '@/lib/server/helpers';
import { buildState, maxAttemptsFor, partsOf } from '@/lib/server/qotd';

export const dynamic = 'force-dynamic';

export const POST = handle(async (req) => {
  const me = await requireUser();
  if (!me) return fail('Please sign in first.', 401);

  const b = await readBody(req);
  const found = await playableQuestion(b, me.id);
  if (found instanceof Response) return found;
  const { q, catchup } = found;

  const unlocks = await db().from('hint_unlocks').select('tier').eq('user_id', me.id).eq('question_id', q.id);
  const tiers = ((unlocks.data ?? []) as { tier: string }[]).map((r) => r.tier);

  const { error } = await db().rpc('submit_answer', {
    p_user_id: me.id,
    p_question_id: q.id,
    p_guess: '[Forfeited]',
    p_hints: tiers,
    p_parts: [],
    p_total_parts: partsOf(q).length,
    p_score: 0,
    p_feedback: 'Participant revealed the solution.',
    p_forfeit: true,
    p_max_attempts: maxAttemptsFor(q),
    p_pasted: false,
    p_paste_reason: null,
    p_catchup: catchup,
  });

  if (error) {
    if (/already_finished|no_attempts_left|23505/.test(`${error.message} ${error.code}`)) {
      return fail('You have already finished this question.', 409, { state: await buildState(me.id, q) });
    }
    throw error;
  }

  return json({ state: await buildState(me.id, q), user: await freshUser(me.id) });
});
