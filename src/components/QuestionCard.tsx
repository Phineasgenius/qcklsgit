'use client';

import React, { useEffect, useState } from 'react';
import { HintTier, QotdState } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api';
import { splitPoints } from '@/lib/points';
import { MediaPlayer } from './MediaPlayer';
import confetti from 'canvas-confetti';
import {
  Send,
  Lock,
  Unlock,
  CheckCircle2,
  XCircle,
  Share2,
  ShieldAlert,
  Flame,
  AlertCircle,
  ClipboardPaste,
} from 'lucide-react';

interface QuestionCardProps {
  qotd: QotdState;
  onChange: (state: QotdState) => void;
  onOpenShareModal: (points: number, hints: HintTier[]) => void;
  /** an earlier question of this week, opened from the library */
  archive?: boolean;
}

const HINT_META: Record<HintTier, { label: string; badgeColor: string; maxPts: number }> = {
  difficult: { label: 'Toughest Hint', badgeColor: 'bg-[var(--coral)]', maxPts: 90 },
  medium: { label: 'Medium Hint', badgeColor: 'bg-[var(--yellow)]', maxPts: 70 },
  easy: { label: 'Easiest Hint', badgeColor: 'bg-[var(--teal)]', maxPts: 50 },
};

const PASTE_REASONS = [
  'I wrote it in my notes first',
  'I looked it up',
  'My keyboard or autofill pasted it',
  'Someone told me the answer',
  'Other',
];

export function QuestionCard({ qotd, onChange, onOpenShareModal, archive = false }: QuestionCardProps) {
  const { refreshUser } = useAuth();
  const question = qotd.question!;
  const { attempts, maxAttempts, result, solution, unlockedHints } = qotd;

  const [guesses, setGuesses] = useState<string[]>(() => question.parts.map(() => ''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmUnlockTier, setConfirmUnlockTier] = useState<HintTier | null>(null);
  const [showForfeitModal, setShowForfeitModal] = useState(false);
  const [pastedFlags, setPastedFlags] = useState<boolean[]>(() => question.parts.map(() => false));
  const [pasteModal, setPasteModal] = useState(false);
  const [pasteReason, setPasteReason] = useState('');

  // Opens the popup whenever a pasted attempt has no reason yet (right after submit, or after a refresh).
  const needsReason = attempts.some((a) => a.pasted && !a.pasteReason);
  useEffect(() => {
    if (needsReason) setPasteModal(true);
  }, [needsReason]);

  const unlockedTiers = Object.keys(unlockedHints) as HintTier[];
  const potentialPoints = unlockedTiers.includes('easy')
    ? 50
    : unlockedTiers.includes('medium')
    ? 70
    : unlockedTiers.includes('difficult')
    ? 90
    : 100;

  // Multi-answer questions: each answer is worth an equal share of the points.
  const solvedSet = new Set(qotd.solvedParts ?? []);
  const multi = question.parts.length > 1;
  const todo = question.parts.map((p, i) => ({ ...p, i })).filter((p) => !solvedSet.has(p.i));
  const shares = splitPoints(potentialPoints, question.parts.length);
  const availablePoints = todo.reduce((sum, p) => sum + shares[p.i], 0);

  const finished = result !== null;
  const attemptsLeft = Math.max(0, maxAttempts - attempts.length);
  const wrongAttempts = attempts.filter((a) => !a.isCorrect && !a.forfeited);
  const lastWrong = wrongAttempts[wrongAttempts.length - 1];

  // Every action goes to the server; the server owns all state (hints, points, attempts).
  const post = async (url: string, body?: unknown): Promise<QotdState | null> => {
    setBusy(true);
    setError('');
    const res = await apiFetch<{ state?: QotdState }>(url, { method: 'POST', body: { ...(body as object), archive } });
    setBusy(false);
    if (res.data.state) onChange(res.data.state);
    if (!res.ok) {
      setError(res.data.error || 'Something went wrong. Please try again.');
      return null;
    }
    return res.data.state ?? null;
  };

  const handleUnlockHint = async (tier: HintTier) => {
    setConfirmUnlockTier(null);
    await post('/api/qotd/hint', { tier, questionId: question.id });
  };

  const markPasted = (idx: number) => setPastedFlags((prev) => prev.map((f, i) => (i === idx ? true : f)));

  const buildAnswers = () => question.parts.map((_, i) => (solvedSet.has(i) ? '' : guesses[i] ?? ''));

  const submitAnswers = async (answers: string[]) => {
    const flags = answers.map((a, i) => Boolean(a.trim()) && pastedFlags[i]);
    const state = await post('/api/qotd/submit', {
      questionId: question.id,
      guesses: answers,
      pasted: flags,
    });
    if (!state) return;
    setGuesses(question.parts.map(() => ''));
    setPastedFlags(question.parts.map(() => false));
    await refreshUser();
    if (state.result?.status === 'solved') {
      try {
        confetti({ particleCount: 90, spread: 80, origin: { y: 0.6 }, colors: ['#ffce4a', '#ff3b2f', '#36c2ad', '#1b1712'] });
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleGuessSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (busy || finished) return;
    const answers = buildAnswers();
    if (!answers.some((a) => a.trim())) {
      setError(multi ? 'Please answer at least one part.' : 'Answer is empty. Please enter your answer.');
      return;
    }
    await submitAnswers(answers);
  };

  const submitPasteReason = async () => {
    if (!pasteReason || busy) return;
    const state = await post('/api/qotd/paste-reason', { questionId: question.id, reason: pasteReason });
    if (state) {
      setPasteModal(false);
      setPasteReason('');
    }
  };

  const handleConfirmForfeit = async () => {
    setShowForfeitModal(false);
    const state = await post('/api/qotd/forfeit', { questionId: question.id });
    if (state) await refreshUser();
  };

  const hints = question.availableHints.map((tier) => ({ tier, ...HINT_META[tier], text: unlockedHints[tier] }));

  const solutionList = solution && (
    <div className="space-y-1">
      {solution.answers.map((a, i) => (
        <div key={i}>
          {a.label && <span className="font-black">{a.label}: </span>}
          {a.answer}
        </div>
      ))}
    </div>
  );

  const explanationBlock = (solution?.explanation || solution?.imageUrl || solution?.mediaUrl) && (
    <div className="mt-2 pt-2 border-t-[1.5px] border-[var(--ink)] text-xs font-medium text-[var(--text-secondary)] leading-relaxed space-y-2">
      {solution?.explanation && (
        <div>
          <span className="font-black text-[var(--ink)]">Explanation: </span>
          {solution.explanation}
        </div>
      )}
      {solution?.imageUrl && (
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={solution.imageUrl}
            alt="Picture for the answer"
            className="max-h-72 max-w-full object-contain rounded-lg border-[2px] border-[var(--ink)] bg-white"
          />
        </div>
      )}
      {solution?.mediaUrl && <MediaPlayer url={solution.mediaUrl} />}
    </div>
  );

  const solutionBox = solution && (
    <div className="p-3 rounded-lg border-[2px] border-[var(--ink)] bg-[var(--bg-secondary)] font-bold text-sm text-[var(--ink)]">
      {solutionList}
      {explanationBlock}
    </div>
  );

  return (
    <div className="card-neo p-6 md:p-8 space-y-7">
      {/* 1. Header & Meta Badges */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b-[2px] border-[var(--ink)]">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-black px-3 py-1 rounded-full bg-[var(--yellow)] text-[#1b1712] border-[2px] border-[var(--ink)] shadow-[2px_2px_0_var(--ink)]">
            EDITION #{question.edition}
          </span>
          <span className="text-xs font-bold text-[var(--text-secondary)] font-mono">{question.date || 'Today'}</span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-[var(--text-secondary)]">{finished ? 'Your Reward:' : 'Available Reward:'}</span>
          <span className="font-mono font-black text-sm px-3 py-0.5 rounded-full bg-[var(--bg-secondary)] border-[2px] border-[var(--ink)] shadow-[2px_2px_0_var(--ink)]">
            {finished ? result!.pointsAwarded : availablePoints} ★
          </span>
        </div>
      </div>

      {/* 2. QUESTION ON THE TOP */}
      <div className="space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-[var(--red)]">
          <Flame className="w-4 h-4 fill-[var(--red)]" />
          <span>{archive ? 'From the Library' : 'Question of the Day'}</span>
        </div>
        <h2 className="text-xl sm:text-2xl md:text-3xl font-extrabold leading-snug tracking-tight text-[var(--ink)]">{question.questionText}</h2>

        {question.contributedBy && (
          <p className="text-[11px] font-bold text-[var(--text-muted)]">Question contributed by {question.contributedBy}</p>
        )}

        {question.imageUrl && (
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={question.imageUrl}
              alt={`Picture for ${question.title}`}
              className="w-full max-h-[460px] object-contain rounded-xl border-[2px] border-[var(--ink)] bg-white shadow-[4px_4px_0_var(--ink)]"
            />
          </div>
        )}
        {question.mediaUrl && <MediaPlayer url={question.mediaUrl} />}
        <p className="text-xs font-semibold text-[var(--text-secondary)]">
          {multi && (
            <>
              This question has <strong>{question.parts.length} answers</strong> ({question.parts.map((p) => p.label).join(', ')}). Each one is worth an equal share of the points.{' '}
            </>
          )}
          You get <strong>{maxAttempts} {maxAttempts === 1 ? 'attempt' : 'attempts'}</strong> ({question.availableHints.length} {question.availableHints.length === 1 ? 'clue' : 'clues'} + 1).
        </p>
      </div>

      {/* 3. CLUE STACK */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between text-xs font-bold">
          <span className="uppercase tracking-wider text-[var(--text-secondary)]">Hints Stack ({hints.length} available)</span>
          <span className="text-[var(--text-muted)] font-mono">Unlocking drops maximum score</span>
        </div>

        {hints.length === 0 ? (
          <div className="p-4 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper-deep)] text-xs font-bold text-[var(--text-muted)]">No hints provided for this question.</div>
        ) : (
          <div className="grid gap-3">
            {hints.map((h) => {
              const isUnlocked = Boolean(h.text);
              return (
                <div
                  key={h.tier}
                  className={`rounded-xl border-[2px] border-[var(--ink)] transition-all ${
                    isUnlocked ? 'bg-[var(--bg-secondary)] shadow-[4px_4px_0_var(--ink)]' : 'bg-[var(--paper-deep)] shadow-[2px_2px_0_var(--ink)]'
                  }`}
                >
                  <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border-[1.5px] border-[var(--ink)] text-[var(--ink)] ${h.badgeColor}`}>
                        {h.tier.toUpperCase()}
                      </span>
                      <span className="font-extrabold text-sm text-[var(--ink)]">{h.label}</span>
                    </div>

                    {isUnlocked ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--ink)] bg-[var(--yellow)] px-2.5 py-1 rounded-full border-[1.5px] border-[var(--ink)]">
                        <Unlock className="w-3.5 h-3.5" />
                        <span>Revealed</span>
                      </span>
                    ) : (
                      <button
                        onClick={() => setConfirmUnlockTier(h.tier)}
                        disabled={finished || busy}
                        className="btn-neo btn-neo-secondary !py-1 !px-3 text-xs disabled:opacity-50"
                      >
                        <Lock className="w-3 h-3 text-[var(--ink)]" />
                        <span>Unlock (Max {h.maxPts}★)</span>
                      </button>
                    )}
                  </div>

                  {isUnlocked && (
                    <div className="px-4 pb-4 pt-1 border-t-[2px] border-[var(--ink)] bg-[var(--bg-secondary)] text-sm font-medium leading-relaxed rounded-b-xl">
                      <p className="text-[var(--ink)]">{h.text}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. ANSWER INPUT & RESULT */}
      <div className="pt-4 border-t-[2.5px] border-[var(--ink)] space-y-4">
        {!finished && (
          <form onSubmit={handleGuessSubmit} className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)]">{multi ? 'Your Answers' : 'Your Answer'}</label>
              <span className="font-mono text-xs font-black px-2.5 py-0.5 rounded-full border-[1.5px] border-[var(--ink)] bg-[var(--paper-deep)] text-[var(--ink)]">
                Attempt {attempts.length + 1} of {maxAttempts} • {attemptsLeft} left
              </span>
            </div>
            {multi && solvedSet.size > 0 && (
              <div className="flex items-center gap-2 flex-wrap">
                {question.parts.map((p, i) =>
                  solvedSet.has(i) ? (
                    <span key={i} className="inline-flex items-center gap-1 text-[11px] font-black px-2.5 py-1 rounded-full border-[1.5px] border-[var(--ink)] bg-[var(--teal)] text-[#1b1712]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {p.label} solved
                    </span>
                  ) : null
                )}
              </div>
            )}

            <div className="space-y-3">
              {todo.map((p) => (
                <div key={p.i} className="space-y-1.5">
                  {multi && (
                    <label className="text-[11px] font-black uppercase tracking-wider text-[var(--text-secondary)]">
                      Answer {p.label}
                      <span className="ml-1.5 font-mono text-[var(--text-muted)]">({shares[p.i]} ★)</span>
                    </label>
                  )}
                  <input
                    type="text"
                    value={guesses[p.i] ?? ''}
                    onChange={(e) => {
                      const v = e.target.value;
                      setGuesses((prev) => prev.map((g, idx) => (idx === p.i ? v : g)));
                      // Clearing the box and typing again counts as typed.
                      if (!v.trim()) setPastedFlags((prev) => prev.map((f, idx) => (idx === p.i ? false : f)));
                      if (error) setError('');
                    }}
                    onPaste={(e) => {
                      if ((e.clipboardData?.getData('text') ?? '').trim().length >= 3) markPasted(p.i);
                    }}
                    onDrop={(e) => {
                      if ((e.dataTransfer?.getData('text') ?? '').trim().length >= 3) markPasted(p.i);
                    }}
                    placeholder={multi ? `Your answer for ${p.label}...` : 'Type your answer...'}
                    maxLength={300}
                    className="w-full px-4 py-3.5 rounded-xl border-[2.5px] border-[var(--ink)] bg-[var(--bg-secondary)] text-[var(--ink)] text-sm font-semibold shadow-[4px_4px_0_var(--ink)] focus:outline-none focus:translate-x-[-1px] focus:translate-y-[-1px] focus:shadow-[6px_6px_0_var(--ink)] transition-all placeholder:text-[var(--text-muted)] placeholder:font-normal"
                  />
                </div>
              ))}
            </div>

            {error && (
              <div className="p-3 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--red)]/20 text-xs font-bold text-[var(--ink)] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-[var(--red)] shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {lastWrong && !error && (
              <div className="p-3.5 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--red)]/15 text-xs font-bold text-[var(--ink)] flex items-center gap-2.5 shadow-[3px_3px_0_var(--ink)] animate-shake">
                <XCircle className="w-5 h-5 text-[var(--red)] shrink-0" />
                <span>
                  {multi ? 'Not there yet.' : <>&quot;{lastWrong.guess}&quot; was not right.</>} {lastWrong.feedback} {attemptsLeft} {attemptsLeft === 1 ? 'attempt' : 'attempts'} left.
                </span>
              </div>
            )}

            {wrongAttempts.length > 0 && (
              <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Tried so far: {wrongAttempts.map((a) => `"${a.guess}"${a.pasted ? ' (pasted)' : ''}`).join(', ')}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 flex-wrap">
              <button type="button" onClick={() => setShowForfeitModal(true)} disabled={busy} className="btn-neo btn-neo-secondary text-xs text-[var(--red)]">
                Reveal Answer (Forfeit)
              </button>
              <button type="submit" disabled={busy} className="btn-neo btn-neo-primary text-xs !py-3 !px-6">
                <Send className="w-4 h-4" />
                <span>{busy ? 'Checking…' : `Submit ${multi ? 'Answers' : 'Answer'} (${availablePoints} ★)`}</span>
              </button>
            </div>
          </form>
        )}

        {finished && error && (
          <div className="p-3 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--red)]/20 text-xs font-bold text-[var(--ink)]">{error}</div>
        )}

        {attempts.some((a) => a.pasted) && (
          <div className="inline-flex items-center gap-1.5 text-[11px] font-black px-2.5 py-1 rounded-full border-[1.5px] border-[var(--ink)] bg-[var(--coral)] text-[#1b1712]">
            <ClipboardPaste className="w-3.5 h-3.5" />
            COPY-PASTED: one of your answers was pasted instead of typed
          </div>
        )}

        {/* Solved */}
        {result?.status === 'solved' && (
          <div className="p-5 rounded-xl border-[2.5px] border-[var(--ink)] bg-[var(--teal)]/20 shadow-[6px_6px_0_var(--ink)] space-y-3 animate-fadeIn">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-7 h-7 text-[var(--teal)] stroke-[2.5] shrink-0" />
                <div>
                  <h4 className="text-xl font-black text-[var(--ink)]">CORRECT! +{result.pointsAwarded} POINTS AWARDED</h4>
                  <p className="text-xs font-semibold text-[var(--text-secondary)] mt-0.5">
                    {result.feedback} Solved on attempt {attempts.length} of {maxAttempts}.
                  </p>
                </div>
              </div>
              <span className="font-mono text-2xl font-black text-[var(--ink)] px-3 py-1 rounded-xl bg-[var(--yellow)] border-[2px] border-[var(--ink)] shadow-[2px_2px_0_var(--ink)]">
                +{result.pointsAwarded}★
              </span>
            </div>
            {solution && (
              <div className="pt-2 border-t-[2px] border-[var(--ink)] text-xs font-bold text-[var(--ink)] space-y-1">
                <div>Correct {solution.answers.length > 1 ? 'answers' : 'answer'}:</div>
                <div className="font-normal text-sm">{solutionList}</div>
                {explanationBlock}
              </div>
            )}
            <div className="flex justify-end pt-1">
              <button onClick={() => onOpenShareModal(result.pointsAwarded, result.hintsUnlocked)} className="btn-neo btn-neo-yellow text-xs">
                <Share2 className="w-3.5 h-3.5" />
                <span>Share Results</span>
              </button>
            </div>
          </div>
        )}

        {/* Out of attempts */}
        {result?.status === 'failed' && (
          <div className="p-5 rounded-xl border-[2.5px] border-[var(--ink)] bg-[var(--red)]/15 shadow-[6px_6px_0_var(--ink)] space-y-2 animate-fadeIn">
            <div className="flex items-center gap-2">
              <XCircle className="w-6 h-6 text-[var(--red)] stroke-[2.5]" />
              <h4 className="text-lg font-black text-[var(--ink)]">Out of attempts ({result.pointsAwarded} Points)</h4>
            </div>
            <p className="text-xs font-medium text-[var(--text-secondary)]">You used all {maxAttempts} attempts. The correct {multi ? 'answers were' : 'answer was'}:</p>
            {solutionBox}
          </div>
        )}

        {/* Forfeited */}
        {result?.status === 'forfeited' && (
          <div className="p-5 rounded-xl border-[2.5px] border-[var(--ink)] bg-[var(--red)]/15 shadow-[6px_6px_0_var(--ink)] space-y-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-6 h-6 text-[var(--red)] stroke-[2.5]" />
              <h4 className="text-lg font-black text-[var(--ink)]">Puzzle Forfeited ({result.pointsAwarded} Points)</h4>
            </div>
            <p className="text-xs font-medium text-[var(--text-secondary)]">The official {multi ? 'answers are' : 'answer is'}:</p>
            {solutionBox}
          </div>
        )}
      </div>

      {/* Confirmation to Unlock Clue */}
      {confirmUnlockTier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn">
          <div className="card-neo w-full max-w-md p-6 bg-[var(--bg-secondary)] space-y-4">
            <div className="flex items-center gap-2 text-[var(--red)]">
              <ShieldAlert className="w-6 h-6 stroke-[2.5]" />
              <h3 className="text-lg font-extrabold text-[var(--ink)]">Unlock Clue Confirmation</h3>
            </div>
            <p className="text-xs sm:text-sm font-medium text-[var(--text-secondary)] leading-relaxed">
              Unlocking this clue caps your potential score to <strong className="text-[var(--ink)] font-black">{HINT_META[confirmUnlockTier].maxPts} ★</strong>. Are you sure you want to reveal it?
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button onClick={() => setConfirmUnlockTier(null)} className="btn-neo btn-neo-secondary text-xs">Keep Thinking</button>
              <button onClick={() => handleUnlockHint(confirmUnlockTier)} className="btn-neo btn-neo-primary text-xs">Yes, Reveal Clue</button>
            </div>
          </div>
        </div>
      )}

      {/* Forfeit Confirmation */}
      {showForfeitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn">
          <div className="card-neo w-full max-w-md p-6 bg-[var(--bg-secondary)] space-y-4">
            <div className="flex items-center gap-2 text-[var(--red)]">
              <ShieldAlert className="w-6 h-6 stroke-[2.5]" />
              <h3 className="text-lg font-extrabold text-[var(--ink)]">Forfeit Puzzle?</h3>
            </div>
            <p className="text-xs sm:text-sm font-medium text-[var(--text-secondary)] leading-relaxed">
              Revealing the solution ends Edition #{question.edition} for you, even if you have attempts left. {solvedSet.size > 0 ? 'You keep the points already earned from the parts you solved.' : 'You will get 0 points.'}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button onClick={() => setShowForfeitModal(false)} className="btn-neo btn-neo-secondary text-xs">Keep Trying</button>
              <button onClick={handleConfirmForfeit} className="btn-neo btn-neo-primary text-xs">Reveal Answer</button>
            </div>
          </div>
        </div>
      )}

      {/* Copy-paste check (opens after the answer is already submitted) */}
      {pasteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn">
          <div role="dialog" aria-modal="true" className="card-neo w-full max-w-md p-6 bg-[var(--bg-secondary)] space-y-4">
            <div className="flex items-center gap-2 text-[var(--red)]">
              <ClipboardPaste className="w-6 h-6 stroke-[2.5]" />
              <h3 className="text-lg font-extrabold text-[var(--ink)]">Why did you copy-paste?</h3>
            </div>
            <p className="text-xs sm:text-sm font-medium text-[var(--text-secondary)] leading-relaxed">
              Your answer has been submitted, but it looked pasted instead of typed. It is marked{' '}
              <strong className="text-[var(--ink)]">COPY-PASTED</strong> and the Quizmaster can see it. Tell us why:
            </p>
            <div className="space-y-2">
              {PASTE_REASONS.map((r) => (
                <label key={r} className="flex items-center gap-2 text-xs font-bold text-[var(--ink)] cursor-pointer">
                  <input type="radio" name="paste-reason" checked={pasteReason === r} onChange={() => setPasteReason(r)} />
                  <span>{r}</span>
                </label>
              ))}
            </div>
            {error && <div className="text-xs font-bold text-[var(--red)]">{error}</div>}
            <div className="flex items-center justify-end pt-2">
              <button onClick={submitPasteReason} disabled={!pasteReason || busy} className="btn-neo btn-neo-primary text-xs disabled:opacity-50">
                {busy ? 'Saving…' : 'Send'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
