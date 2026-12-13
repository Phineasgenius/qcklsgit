import { fail, handle, json, readBody, requireUser, str } from '@/lib/server/helpers';
import { getPastQuestion, hintText, isOpenForPoints, partsOf, solutionOf, TIERS } from '@/lib/server/qotd';
import { checkPart } from '@/lib/fuzzyMatch';
import type { HintTier } from '@/types';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/** Practice on a question from an earlier week. Nothing is saved: no points, streak or CW change. */
export const POST = handle<Ctx>(async (req, { params }) => {
  const me = await requireUser();
  if (!me) return fail('Please sign in first.', 401);
  const { id } = await params;
  const q = await getPastQuestion(id);
  if (!q) return fail('This question is not in the library.', 404);
  // Important: practice shows answers freely, so it must never work while points are still on offer.
  if (isOpenForPoints(q)) return fail('This question can still earn points, so it cannot be practised yet.', 409);

  const b = await readBody(req);

  if (b.action === 'hint') {
    const tier = str(b.tier, 20) as HintTier;
    const hint = TIERS.includes(tier) ? hintText(q, tier) : null;
    return hint ? json({ hint }) : fail('This clue does not exist for the question.');
  }

  if (b.action === 'reveal') return json({ solution: solutionOf(q) });

  if (b.action === 'check') {
    const parts = partsOf(q);
    const raw: unknown[] = Array.isArray(b.guesses) ? b.guesses : [];
    const correct = parts.map((p, i) => {
      const g = str(raw[i], 300);
      return Boolean(g) && checkPart(g, p.answer, p.alternatives).isMatch;
    });
    return json({ correct, solution: correct.every(Boolean) ? solutionOf(q) : undefined });
  }

  return fail('Unknown action.');
});
