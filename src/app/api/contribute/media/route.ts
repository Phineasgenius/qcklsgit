import { db } from '@/lib/server/db';
import { fail, handle, json, readBody, requireUser } from '@/lib/server/helpers';
import { createMediaUpload } from '@/lib/server/media';

export const dynamic = 'force-dynamic';

const MAX_PER_DAY = 12; // shared with pictures

/** Members upload the video / audio for a question they are contributing. */
export const POST = handle(async (req) => {
  const me = await requireUser();
  if (!me) return fail('Please sign in first.', 401);

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const recent = await db().from('member_uploads').select('id', { count: 'exact', head: true }).eq('user_id', me.id).gte('created_at', since);
  if ((recent.count ?? 0) >= MAX_PER_DAY) return fail('You have uploaded a lot of files today. Please try again tomorrow.', 429);

  const b = await readBody(req);
  const made = await createMediaUpload(b.type, b.size);
  if ('error' in made) return fail(made.error);

  await db().from('member_uploads').insert({ user_id: me.id });
  return json(made);
});
