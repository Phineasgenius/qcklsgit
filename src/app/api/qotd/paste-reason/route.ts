import { db } from '@/lib/server/db';
import { playableQuestion } from '@/lib/server/play';
import { fail, freshUser, handle, json, readBody, requireUser, str } from '@/lib/server/helpers';
import { buildState } from '@/lib/server/qotd';

export const dynamic = 'force-dynamic';

/** After a pasted answer is submitted, the member says why. Only fills in a reason that is still empty. */
export const POST = handle(async (req) => {
  const me = await requireUser();
  if (!me) return fail('Please sign in.', 401);

  const b = await readBody(req);
  const reason = str(b.reason, 120);
  if (!reason) return fail('Please pick a reason.');

  const found = await playableQuestion(b, me.id);
  if (found instanceof Response) return found;
  const { q } = found;

  const { error } = await db()
    .from('submissions')
    .update({ paste_reason: reason })
    .eq('user_id', me.id)
    .eq('question_id', q.id)
    .eq('pasted', true)
    .is('paste_reason', null);
  if (error) throw error;

  return json({ state: await buildState(me.id, q), user: await freshUser(me.id) });
});