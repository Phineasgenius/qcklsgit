import { db } from '@/lib/server/db';
import { fail, handle, isQM, json, readBody, str } from '@/lib/server/helpers';
import { removeImage } from '@/lib/server/images';
import { removeMedia } from '@/lib/server/media';
import { parseQuestionInput } from '@/lib/server/questionInput';
import { insertDraftQuestion } from '@/lib/server/questions';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/**
 * action "approve": move the contribution to the question dump as a waiting question (credits the member).
 * action "reject":  decline it, with a note the member can read.
 * (To change a contribution first, use "Edit & approve" in the console: it saves through /api/qm/questions.)
 */
export const PATCH = handle<Ctx>(async (req, { params }) => {
  if (!(await isQM())) return fail('Quizmaster access required.', 403);
  const { id } = await params;
  const b = await readBody(req);
  const action = str(b.action, 10);

  const { data: c, error } = await db().from('question_contributions').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!c) return fail('Contribution not found.', 404);
  if (c.status !== 'pending') return fail('This contribution has already been reviewed.', 409);

  if (action === 'reject') {
    const note = str(b.note, 500);
    const { error: upErr } = await db()
      .from('question_contributions')
      .update({ status: 'rejected', qm_note: note || null, reviewed_at: new Date().toISOString() })
      .eq('id', id);
    if (upErr) throw upErr;
    await removeImage(c.image_path);
    await removeImage(c.answer_image_path);
    await removeMedia(c.media_path);
    await removeMedia(c.answer_media_path);
    return json({ ok: true });
  }

  if (action === 'approve') {
    const parsed = parseQuestionInput({
      title: c.title,
      questionText: c.question_text,
      hintDifficult: c.hint_difficult ?? '',
      hintMedium: c.hint_medium ?? '',
      hintEasy: c.hint_easy ?? '',
      parts: c.parts,
      explanation: c.explanation ?? '',
      imagePath: c.image_path ?? '',
      answerImagePath: c.answer_image_path ?? '',
      mediaPath: c.media_path ?? '',
      answerMediaPath: c.answer_media_path ?? '',
      scheduledDate: '',
    });
    if ('error' in parsed) return fail(`This contribution cannot be approved as it is: ${parsed.error} Use "Edit & approve" to fix it.`);

    const made = await insertDraftQuestion(parsed.value, c.contributor_name as string);
    if ('error' in made) return fail(made.error, made.status);

    const note = str(b.note, 500);
    await db()
      .from('question_contributions')
      .update({ status: 'approved', question_id: made.id, qm_note: note || null, reviewed_at: new Date().toISOString() })
      .eq('id', id);
    return json({ ok: true, edition: made.edition });
  }

  return fail('Unknown action.');
});
