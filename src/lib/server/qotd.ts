import { db } from './db';
import { streaksFor } from './board';
import { splitPoints } from '@/lib/points';
import { imageUrl } from './images';
import { mediaUrl } from './media';
import { currentWeekStart, weekStartOf } from './week';
import type { HintTier, QotdState, QotdAttempt } from '@/types';

export interface PartRow {
  label: string;
  answer: string;
  alternatives: string[];
}

export interface QuestionRow {
  id: string;
  edition: number;
  title: string;
  question_text: string;
  hint_difficult: string | null;
  hint_medium: string | null;
  hint_easy: string | null;
  answer: string;
  funda: string | null;
  funda_keywords: string[] | null;
  parts: PartRow[] | null;
  explanation: string | null;
  status: 'draft' | 'active' | 'archived';
  published_at: string | null;
  scheduled_date?: string | null;
  image_path?: string | null;
  answer_image_path?: string | null;
  media_path?: string | null;
  answer_media_path?: string | null;
  contributor_name?: string | null;
  created_at: string;
}

export interface PartResult {
  idx: number;
  label: string;
  guess: string;
  correct: boolean;
  points: number;
}

interface AttemptRow {
  attempt_no: number;
  guess: string;
  is_correct: boolean;
  is_forfeit: boolean;
  points_awarded: number;
  match_feedback: string | null;
  hints_unlocked: HintTier[] | null;
  part_results: PartResult[] | null;
  pasted: boolean | null;
  paste_reason: string | null;
}

export const TIERS: HintTier[] = ['difficult', 'medium', 'easy'];

export function hintText(q: QuestionRow, tier: HintTier): string | null {
  const v = tier === 'difficult' ? q.hint_difficult : tier === 'medium' ? q.hint_medium : q.hint_easy;
  return v && v.trim() ? v : null;
}

/** The answer parts of a question (old single-answer rows count as one part). */
export function partsOf(q: QuestionRow): PartRow[] {
  if (Array.isArray(q.parts) && q.parts.length > 0) {
    return q.parts.map((p) => ({
      label: p.label ?? '',
      answer: p.answer,
      alternatives: Array.isArray(p.alternatives) ? p.alternatives : [],
    }));
  }
  return [{ label: '', answer: q.answer, alternatives: q.funda_keywords ?? [] }];
}

/** One attempt for each clue, plus one. */
export function maxAttemptsFor(q: QuestionRow): number {
  return TIERS.filter((t) => hintText(q, t) !== null).length + 1;
}

/** 100 with no hints; otherwise capped by the easiest clue that was revealed. */
export function pointsFor(tiers: string[]): number {
  if (tiers.includes('easy')) return 50;
  if (tiers.includes('medium')) return 70;
  if (tiers.includes('difficult')) return 90;
  return 100;
}

/** Points each part is worth at the current hint level. */
export function pointsPerPart(tiers: string[], parts: number): number[] {
  return splitPoints(pointsFor(tiers), parts);
}

/** Which parts (0-based) a member has solved so far; everything if they finished the question. */
function solvedIndexes(rows: { is_correct: boolean; part_results: PartResult[] | null }[], n: number): number[] {
  if (rows.some((r) => r.is_correct)) return Array.from({ length: n }, (_, i) => i);
  const set = new Set<number>();
  for (const r of rows) for (const p of r.part_results ?? []) if (p.correct) set.add(p.idx);
  return [...set].filter((i) => i >= 0 && i < n).sort((a, b) => a - b);
}

export async function solvedPartsFor(userId: string, questionId: string, n: number): Promise<number[]> {
  const { data, error } = await db()
    .from('submissions')
    .select('is_correct, part_results')
    .eq('user_id', userId)
    .eq('question_id', questionId);
  if (error) throw error;
  return solvedIndexes((data ?? []) as { is_correct: boolean; part_results: PartResult[] | null }[], n);
}

async function fetchActive(): Promise<QuestionRow | null> {
  const { data } = await db().from('questions').select('*').eq('status', 'active').maybeSingle();
  return (data as QuestionRow | null) ?? null;
}

/**
 * The active question. If it was published on an earlier IST day, the next
 * draft is activated first (the database does this atomically), so the
 * first visitor after midnight IST triggers the switch.
 */
export async function getActiveQuestion(): Promise<QuestionRow | null> {
  const q = await fetchActive();
  if (!q || !q.published_at || istDate(q.published_at) >= istDate(null)) return q;

  const { data, error } = await db().rpc('rotate_qotd');
  if (error) {
    // Never break the page because rotation failed; keep serving the current question.
    console.error('[rotate_qotd]', error);
    return q;
  }
  return data ? await fetchActive() : q;
}

export function istDate(iso: string | null): string {
  const base = iso ? new Date(iso).getTime() : Date.now();
  return new Date(base + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

/** A question that has already had its day. */
export async function getPastQuestion(id: string): Promise<QuestionRow | null> {
  await getActiveQuestion(); // switches to today's question first, if that is due
  const { data } = await db().from('questions').select('*').eq('id', id).eq('status', 'archived').not('published_at', 'is', null).maybeSingle();
  return (data as QuestionRow | null) ?? null;
}

/** Past questions of the current Monday-Sunday week (IST) can still earn points. */
export function isOpenForPoints(q: QuestionRow): boolean {
  return Boolean(q.published_at) && weekStartOf(istDate(q.published_at)) === currentWeekStart();
}

export function solutionOf(q: QuestionRow): NonNullable<QotdState['solution']> {
  return {
    answers: partsOf(q).map((p) => ({ label: p.label, answer: p.answer })),
    explanation: (q.explanation ?? q.funda) || undefined,
    imageUrl: imageUrl(q.answer_image_path),
    mediaUrl: mediaUrl(q.answer_media_path),
  };
}

/** A member's state for today's question, or for the past question passed in. */
export async function buildState(userId: string | null, past?: QuestionRow): Promise<QotdState> {
  const q = past ?? (await getActiveQuestion());
  const empty: QotdState = {
    question: null, maxAttempts: 0, attempts: [], unlockedHints: {}, solvedParts: [], result: null, solution: null, streak: null,
  };
  if (!q) return empty;

  const parts = partsOf(q);
  const max = maxAttemptsFor(q);
  const state: QotdState = {
    ...empty,
    question: {
      id: q.id,
      edition: q.edition,
      title: q.title,
      questionText: q.question_text,
      date: istDate(q.published_at),
      availableHints: TIERS.filter((t) => hintText(q, t) !== null),
      parts: parts.map((p) => ({ label: p.label })),
      imageUrl: imageUrl(q.image_path),
      mediaUrl: mediaUrl(q.media_path),
      contributedBy: q.contributor_name ?? undefined,
    },
    maxAttempts: max,
  };

  if (!userId) return state;

  const [unlocks, subs, streaks] = await Promise.all([
    db().from('hint_unlocks').select('tier').eq('user_id', userId).eq('question_id', q.id),
    db().from('submissions').select('*').eq('user_id', userId).eq('question_id', q.id).order('attempt_no', { ascending: true }),
    streaksFor([userId]),
  ]);

  for (const row of (unlocks.data ?? []) as { tier: HintTier }[]) {
    const text = hintText(q, row.tier);
    if (text) state.unlockedHints[row.tier] = text;
  }
  state.streak = streaks.get(userId) ?? { current: 0, best: 0 };

  const rows = (subs.data ?? []) as AttemptRow[];
  state.attempts = rows.map<QotdAttempt>((r) => ({
    guess: r.guess,
    isCorrect: r.is_correct,
    forfeited: r.is_forfeit,
    feedback: r.match_feedback ?? '',
    pasted: Boolean(r.pasted),
    pasteReason: r.paste_reason ?? undefined,
  }));
  state.solvedParts = solvedIndexes(rows, parts.length);

  const solved = rows.find((r) => r.is_correct);
  const forfeit = rows.find((r) => r.is_forfeit);
  const exhausted = rows.length >= max;

  if (solved || forfeit || exhausted) {
    const last = rows[rows.length - 1];
    state.result = {
      status: solved ? 'solved' : forfeit ? 'forfeited' : 'failed',
      // Everything earned across attempts, including partial credit.
      pointsAwarded: rows.reduce((sum, r) => sum + r.points_awarded, 0),
      feedback: last?.match_feedback ?? '',
      hintsUnlocked: (solved?.hints_unlocked ?? (Object.keys(state.unlockedHints) as HintTier[])),
    };
    state.solution = solutionOf(q);
  }

  return state;
}
