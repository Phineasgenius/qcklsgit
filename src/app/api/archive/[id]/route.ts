import { fail, handle, json, requireUser } from '@/lib/server/helpers';
import { buildState, getPastQuestion, isOpenForPoints } from '@/lib/server/qotd';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle<Ctx>(async (_req, { params }) => {
  const me = await requireUser();
  if (!me) return fail('Please sign in to open the library.', 401);
  const { id } = await params;
  const q = await getPastQuestion(id);
  if (!q) return fail('This question is not in the library.', 404);
  return json({ state: await buildState(me.id, q), open: isOpenForPoints(q) });
});
