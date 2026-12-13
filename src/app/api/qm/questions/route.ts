import { db } from '@/lib/server/db';
import { fail, handle, isQM, json, readBody } from '@/lib/server/helpers';
import { partsOf, type QuestionRow } from '@/lib/server/qotd';
import { parseQuestionInput, todayIST } from '@/lib/server/questionInput';
import { insertDraftQuestion } from '@/lib/server/questions';
import { imageUrl } from '@/lib/server/images';
import { mediaUrl } from '@/lib/server/media';

export const dynamic = 'force-dynamic';

export const GET = handle(async () => {
  if (!(await isQM())) return fail('Quizmaster access required.', 403);
  const { data, error } = await db().from('questions').select('*').order('edition', { ascending: false });
  if (error) throw error;
  const questions = ((data ?? []) as QuestionRow[]).map((q) => ({
    id: q.id,
    edition: q.edition,
    title: q.title,
    questionText: q.question_text,
    hints: {
      difficult: q.hint_difficult ?? undefined,
      medium: q.hint_medium ?? undefined,
      easy: q.hint_easy ?? undefined,
    },
    answer: partsOf(q).map((p) => p.answer).join(' / '),
    parts: partsOf(q),
    explanation: q.explanation ?? undefined,
    status: q.status,
    scheduledDate: q.scheduled_date ?? undefined,
    imagePath: q.image_path ?? undefined,
    imageUrl: imageUrl(q.image_path),
    answerImagePath: q.answer_image_path ?? undefined,
    answerImageUrl: imageUrl(q.answer_image_path),
    mediaPath: q.media_path ?? undefined,
    mediaUrl: mediaUrl(q.media_path),
    answerMediaPath: q.answer_media_path ?? undefined,
    answerMediaUrl: mediaUrl(q.answer_media_path),
    contributorName: q.contributor_name ?? undefined,
    createdAt: q.created_at,
  }));
  return json({ questions });
});

export const POST = handle(async (req) => {
  if (!(await isQM())) return fail('Quizmaster access required.', 403);

  const body = await readBody(req);
  const parsed = parseQuestionInput(body);
  if ('error' in parsed) return fail(parsed.error);
  const v = parsed.value;
  if (v.scheduledDate && v.scheduledDate < todayIST()) return fail('The date cannot be in the past.');

  // Saving from the Review tab ("Edit & approve"): credit the member and close the contribution.
  const contributionId = typeof body.contributionId === 'string' ? body.contributionId : '';
  let contributorName: string | undefined;
  if (contributionId) {
    const c = await db().from('question_contributions').select('status, contributor_name').eq('id', contributionId).maybeSingle();
    if (!c.data || c.data.status !== 'pending') return fail('This contribution has already been reviewed.', 409);
    contributorName = c.data.contributor_name as string;
  }

  const made = await insertDraftQuestion(v, contributorName);
  if ('error' in made) return fail(made.error, made.status);

  if (contributionId) {
    await db()
      .from('question_contributions')
      .update({ status: 'approved', question_id: made.id, reviewed_at: new Date().toISOString() })
      .eq('id', contributionId);
  }
  return json({ ok: true, edition: made.edition });
});
