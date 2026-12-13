import { fail } from './helpers';
import { buildState, getActiveQuestion, getPastQuestion, isOpenForPoints, type QuestionRow } from './qotd';

/**
 * The question a member's action applies to: today's question, or (with "archive")
 * an earlier question of this week that can still earn points. Returns an error response otherwise.
 */
export async function playableQuestion(
  body: Record<string, unknown>,
  userId: string
): Promise<{ q: QuestionRow; catchup: boolean } | Response> {
  const id = typeof body.questionId === 'string' ? body.questionId : '';

  if (body.archive === true) {
    const q = await getPastQuestion(id);
    if (!q) return fail('This question is not in the library.', 404);
    if (!isOpenForPoints(q)) return fail('This question is from an earlier week now, so it no longer earns points. Reload to practise it.', 409);
    return { q, catchup: true };
  }

  const q = await getActiveQuestion();
  if (!q) return fail('There is no active question right now.', 404);
  // The page may have been open since before midnight: never grade an answer against a different question.
  if (id && id !== q.id) {
    return fail('A new question has just gone live. The earlier one is now in the Library.', 409, { state: await buildState(userId) });
  }
  return { q, catchup: false };
}
