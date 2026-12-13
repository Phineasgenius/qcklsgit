import { db } from '@/lib/server/db';
import { fail, handle, isQM, json } from '@/lib/server/helpers';
import { imageUrl } from '@/lib/server/images';
import { mediaUrl } from '@/lib/server/media';
import type { PartRow } from '@/lib/server/qotd';

export const dynamic = 'force-dynamic';

interface Row {
  id: string;
  contributor_name: string;
  title: string;
  question_text: string;
  hint_difficult: string | null;
  hint_medium: string | null;
  hint_easy: string | null;
  parts: PartRow[];
  explanation: string | null;
  image_path: string | null;
  answer_image_path: string | null;
  media_path: string | null;
  answer_media_path: string | null;
  status: 'pending' | 'approved' | 'rejected';
  qm_note: string | null;
  created_at: string;
  reviewed_at: string | null;
  profiles: { uid: string } | { uid: string }[] | null;
}

export const GET = handle(async () => {
  if (!(await isQM())) return fail('Quizmaster access required.', 403);
  const { data, error } = await db()
    .from('question_contributions')
    .select('*, profiles(uid)')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw error;

  const contributions = ((data ?? []) as unknown as Row[]).map((r) => {
    const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
    return {
      id: r.id,
      contributorName: r.contributor_name,
      contributorUid: p?.uid ?? '-',
      title: r.title,
      questionText: r.question_text,
      hints: {
        difficult: r.hint_difficult ?? undefined,
        medium: r.hint_medium ?? undefined,
        easy: r.hint_easy ?? undefined,
      },
      parts: r.parts,
      explanation: r.explanation ?? undefined,
      imagePath: r.image_path ?? undefined,
      imageUrl: imageUrl(r.image_path),
      answerImagePath: r.answer_image_path ?? undefined,
      answerImageUrl: imageUrl(r.answer_image_path),
      mediaPath: r.media_path ?? undefined,
      mediaUrl: mediaUrl(r.media_path),
      answerMediaPath: r.answer_media_path ?? undefined,
      answerMediaUrl: mediaUrl(r.answer_media_path),
      status: r.status,
      qmNote: r.qm_note ?? undefined,
      createdAt: r.created_at,
      reviewedAt: r.reviewed_at ?? undefined,
    };
  });
  return json({ contributions });
});
