import { db } from '@/lib/server/db';
import { fail, handle, json, requireUser } from '@/lib/server/helpers';
import { storeImage } from '@/lib/server/images';

export const dynamic = 'force-dynamic';

const MAX_PER_DAY = 12;

/** Members upload the pictures for a question they are contributing. */
export const POST = handle(async (req) => {
  const me = await requireUser();
  if (!me) return fail('Please sign in first.', 401);

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const recent = await db().from('member_uploads').select('id', { count: 'exact', head: true }).eq('user_id', me.id).gte('created_at', since);
  if ((recent.count ?? 0) >= MAX_PER_DAY) return fail('You have uploaded a lot of pictures today. Please try again tomorrow.', 429);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail('Could not read the upload. Please try again.');
  }
  const stored = await storeImage(form.get('file'));
  if ('error' in stored) return fail(stored.error);

  await db().from('member_uploads').insert({ user_id: me.id });
  return json(stored);
});
