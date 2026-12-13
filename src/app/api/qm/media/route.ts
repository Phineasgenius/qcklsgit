import { fail, handle, isQM, json, readBody } from '@/lib/server/helpers';
import { createMediaUpload } from '@/lib/server/media';

export const dynamic = 'force-dynamic';

export const POST = handle(async (req) => {
  if (!(await isQM())) return fail('Quizmaster access required.', 403);
  const b = await readBody(req);
  const made = await createMediaUpload(b.type, b.size);
  if ('error' in made) return fail(made.error);
  return json(made);
});
