import { db } from './db';
import { questionColumns, type ParsedQuestion } from './questionInput';

/** Adds a question to the dump (status "draft") with the next edition number. */
export async function insertDraftQuestion(
  v: ParsedQuestion,
  contributorName?: string
): Promise<{ id: string; edition: number } | { error: string; status: number }> {
  const last = await db().from('questions').select('edition').order('edition', { ascending: false }).limit(1);
  const nextEdition = ((last.data?.[0]?.edition as number | undefined) ?? 0) + 1;

  const { data, error } = await db()
    .from('questions')
    .insert({
      edition: nextEdition,
      ...questionColumns(v),
      contributor_name: contributorName ?? null,
      status: 'draft',
    })
    .select('id')
    .single();

  if (error) {
    if (/scheduled_date/.test(`${error.message} ${error.details ?? ''}`)) {
      return { error: 'Another waiting question is already scheduled for that date.', status: 409 };
    }
    throw error;
  }
  return { id: data.id as string, edition: nextEdition };
}
