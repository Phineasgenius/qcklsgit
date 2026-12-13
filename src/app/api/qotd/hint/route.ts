import { db } from '@/lib/server/db';
import { playableQuestion } from '@/lib/server/play';
import { fail, handle, json, readBody, requireUser, str } from '@/lib/server/helpers';
import { buildState, hintText, TIERS } from '@/lib/server/qotd';
import type { HintTier } from '@/types';

export const dynamic = 'force-dynamic';

export const POST = handle(async (req) => {
  const me = await requireUser();
  if (!me) return fail('Please sign in to unlock clues.', 401);

  const b = await readBody(req);
  const tier = str(b.tier, 20) as HintTier;
  if (!TIERS.includes(tier)) return fail('Unknown clue.');

  const found = await playableQuestion(b, me.id);
  if (found instanceof Response) return found;
  const { q } = found;
  if (!hintText(q, tier)) return fail('This clue does not exist for the question.');

  const current = await buildState(me.id, q);
  if (current.result) return fail('You have already finished this question.', 409, { state: current });

  const { error } = await db()
    .from('hint_unlocks')
    .upsert({ user_id: me.id, question_id: q.id, tier }, { onConflict: 'user_id,question_id,tier', ignoreDuplicates: true });
  if (error) throw error;

  return json({ state: await buildState(me.id, q) });
});
