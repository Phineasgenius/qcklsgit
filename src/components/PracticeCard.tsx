'use client';

import React, { useState } from 'react';
import { CheckCircle2, Lock, Send } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { HintTier, QotdState } from '@/types';
import { MediaPlayer } from './MediaPlayer';

const HINT_LABEL: Record<HintTier, string> = { difficult: 'Toughest Hint', medium: 'Medium Hint', easy: 'Easiest Hint' };

/** A question from an earlier week: try it for fun. Nothing is saved. */
export function PracticeCard({ state }: { state: QotdState }) {
  const question = state.question!;
  const [guesses, setGuesses] = useState<string[]>(() => question.parts.map(() => ''));
  const [hints, setHints] = useState<Partial<Record<HintTier, string>>>(state.unlockedHints);
  const [correct, setCorrect] = useState<boolean[] | null>(null);
  const [solution, setSolution] = useState<QotdState['solution']>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const post = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError('');
    const res = await apiFetch<{ hint?: string; correct?: boolean[]; solution?: QotdState['solution'] }>(
      `/api/archive/${question.id}/practice`,
      { method: 'POST', body }
    );
    setBusy(false);
    if (!res.ok) setError(res.data.error ?? 'Something went wrong. Please try again.');
    return res.ok ? res.data : null;
  };

  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guesses.some((g) => g.trim())) return setError('Please enter an answer.');
    const data = await post({ action: 'check', guesses });
    if (!data) return;
    setCorrect(data.correct ?? null);
    if (data.solution) setSolution(data.solution);
  };

  const showHint = async (tier: HintTier) => {
    const data = await post({ action: 'hint', tier });
    if (data?.hint) setHints((prev) => ({ ...prev, [tier]: data.hint }));
  };

  const reveal = async () => {
    const data = await post({ action: 'reveal' });
    if (data?.solution) setSolution(data.solution);
  };

  return (
    <div className="card-neo p-6 md:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b-[2px] border-[var(--ink)]">
        <span className="font-mono text-xs font-black px-3 py-1 rounded-full bg-[var(--yellow)] text-[#1b1712] border-[2px] border-[var(--ink)]">
          EDITION #{question.edition} • {question.date}
        </span>
        <span className="text-xs font-black px-3 py-1 rounded-full bg-[var(--paper-deep)] border-[2px] border-[var(--ink)]">PRACTICE • NO POINTS</span>
      </div>

      <div className="space-y-3">
        <h2 className="text-xl sm:text-2xl font-extrabold leading-snug text-[var(--ink)] whitespace-pre-wrap">{question.questionText}</h2>
        {question.contributedBy && <p className="text-[11px] font-bold text-[var(--text-muted)]">Question contributed by {question.contributedBy}</p>}
        {question.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={question.imageUrl} alt={`Picture for ${question.title}`} className="w-full max-h-[460px] object-contain rounded-xl border-[2px] border-[var(--ink)] bg-white" />
        )}
        {question.mediaUrl && <MediaPlayer url={question.mediaUrl} />}
      </div>

      {question.availableHints.length > 0 && (
        <div className="space-y-2">
          {question.availableHints.map((tier) => (
            <div key={tier} className="p-3 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper-deep)] flex items-center justify-between gap-3 flex-wrap">
              <span className="text-sm font-extrabold text-[var(--ink)]">{HINT_LABEL[tier]}</span>
              {hints[tier] ? (
                <p className="w-full text-sm font-medium text-[var(--ink)]">{hints[tier]}</p>
              ) : (
                <button type="button" onClick={() => showHint(tier)} disabled={busy} className="btn-neo btn-neo-secondary !py-1 !px-3 text-xs">
                  <Lock className="w-3 h-3" />
                  <span>Show</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {!solution && (
        <form onSubmit={check} className="space-y-3 pt-4 border-t-[2px] border-[var(--ink)]">
          {question.parts.map((p, i) => (
            <div key={i} className="space-y-1">
              {(p.label || correct) && (
                <div className="text-[11px] font-black uppercase text-[var(--text-secondary)]">
                  {p.label ? `Answer ${p.label}` : 'Your answer'}
                  {correct && <span className="ml-2">{correct[i] ? '✓ correct' : '✗ not yet'}</span>}
                </div>
              )}
              <input
                type="text"
                value={guesses[i]}
                onChange={(e) => setGuesses((prev) => prev.map((g, idx) => (idx === i ? e.target.value : g)))}
                maxLength={300}
                placeholder="Type your answer..."
                className="w-full px-4 py-3 rounded-xl border-[2.5px] border-[var(--ink)] bg-[var(--bg-secondary)] text-[var(--ink)] text-sm font-semibold"
              />
            </div>
          ))}
          {error && <div className="text-xs font-bold text-[var(--red)]">{error}</div>}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <button type="button" onClick={reveal} disabled={busy} className="btn-neo btn-neo-secondary text-xs">Show Answer</button>
            <button type="submit" disabled={busy} className="btn-neo btn-neo-primary text-xs">
              <Send className="w-4 h-4" />
              <span>{busy ? 'Checking…' : 'Check'}</span>
            </button>
          </div>
        </form>
      )}

      {solution && (
        <div className="p-4 rounded-xl border-[2.5px] border-[var(--ink)] bg-[var(--teal)]/20 space-y-2 text-sm text-[var(--ink)]">
          <div className="flex items-center gap-2 font-black">
            <CheckCircle2 className="w-5 h-5" />
            <span>{correct?.every(Boolean) ? 'Correct!' : 'Answer'}</span>
          </div>
          {solution.answers.map((a, i) => (
            <div key={i} className="font-bold">{a.label ? `${a.label}: ` : ''}{a.answer}</div>
          ))}
          {solution.explanation && <p className="text-xs font-medium text-[var(--text-secondary)]">{solution.explanation}</p>}
          {solution.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={solution.imageUrl} alt="Picture for the answer" className="max-h-72 max-w-full object-contain rounded-lg border-[2px] border-[var(--ink)] bg-white" />
          )}
          {solution.mediaUrl && <MediaPlayer url={solution.mediaUrl} />}
        </div>
      )}
    </div>
  );
}
