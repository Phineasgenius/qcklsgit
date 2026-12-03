import { fail, handle, isQM, json } from '@/lib/server/helpers';
import { storeImage } from '@/lib/server/images';

export const dynamic = 'force-dynamic';

export const POST = handle(async (req) => {
  if (!(await isQM())) return fail('Quizmaster access required.', 403);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail('Could not read the upload. Please try again.');
  }
  const stored = await storeImage(form.get('file'));
  if ('error' in stored) return fail(stored.error);
  return json(stored);
});
