'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Moon, Sun } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { apiFetch } from '@/lib/api';
import { QuestionCard } from '@/components/QuestionCard';
import { PracticeCard } from '@/components/PracticeCard';
import { ShareModal } from '@/components/ShareModal';
import type { HintTier, LibraryItem, QotdState } from '@/types';

const STATUS: Record<LibraryItem['status'], { label: string; cls: string }> = {
  new: { label: 'Not tried', cls: 'bg-[var(--paper-deep)]' },
  in_progress: { label: 'In progress', cls: 'bg-[var(--yellow)] !text-[#1b1712]' },
  solved: { label: 'Solved', cls: 'bg-[var(--teal)] !text-[#1b1712]' },
  failed: { label: 'Not solved', cls: 'bg-[var(--red)] !text-white' },
  forfeited: { label: 'Answer revealed', cls: 'bg-[var(--paper-deep)]' },
};

export default function LibraryPage() {
  const { currentUser, loading: authLoading } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [selected, setSelected] = useState<{ state: QotdState; open: boolean } | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [share, setShare] = useState<{ points: number; hints: HintTier[] } | null>(null);

  const isMember = currentUser?.role === 'user';

  const loadList = useCallback(async () => {
    const res = await apiFetch<{ items?: LibraryItem[] }>('/api/archive');
    if (res.ok) setItems(res.data.items ?? []);
    else setError(res.data.error ?? 'Could not load the library.');
  }, []);

  useEffect(() => {
    if (isMember) loadList();
  }, [isMember, currentUser?.id, loadList]);

  const openQuestion = async (id: string) => {
    setError('');
    const res = await apiFetch<{ state?: QotdState; open?: boolean }>(`/api/archive/${id}`);
    if (!res.ok || !res.data.state?.question) return setError(res.data.error ?? 'Could not open the question.');
    setSelected({ state: res.data.state, open: Boolean(res.data.open) });
    window.scrollTo(0, 0);
  };

  const back = () => {
    setSelected(null);
    setError('');
    loadList();
  };

  const term = search.trim().toLowerCase();
  const shown = (items ?? []).filter((q) => !term || `${q.title} #${q.edition} ${q.date}`.toLowerCase().includes(term));

  const section = (title: string, note: string, list: LibraryItem[]) => (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-black text-[var(--ink)]">{title}</h2>
        <p className="text-xs font-semibold text-[var(--text-secondary)]">{note}</p>
      </div>
      {list.length === 0 ? (
        <div className="card-neo p-6 text-center text-xs font-bold text-[var(--text-muted)]">Nothing here yet.</div>
      ) : (
        list.map((q) => (
          <button
            key={q.id}
            onClick={() => openQuestion(q.id)}
            className="w-full text-left p-4 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--bg-secondary)] shadow-[3px_3px_0_var(--ink)] hover:bg-[var(--paper-deep)] flex items-center justify-between gap-3 flex-wrap"
          >
            <span className="min-w-0">
              <span className="block font-mono text-[11px] font-bold text-[var(--text-secondary)]">EDITION #{q.edition} • {q.date}</span>
              <span className="block font-extrabold text-sm text-[var(--ink)]">{q.title}</span>
            </span>
            <span className={`text-[10px] font-black px-2.5 py-1 rounded-full border-[1.5px] border-[var(--ink)] text-[var(--ink)] ${STATUS[q.status].cls}`}>
              {STATUS[q.status].label}
              {q.points > 0 ? ` • +${q.points}★` : ''}
            </span>
          </button>
        ))
      )}
    </section>
  );

  return (
    <div className="w-full max-w-3xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex items-center justify-between gap-3 pb-5 border-b-[2.5px] border-[var(--ink)]">
        {selected ? (
          <button onClick={back} className="btn-neo btn-neo-secondary !py-1.5 !px-3.5 text-xs">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Library</span>
          </button>
        ) : (
          <Link href="/" className="btn-neo btn-neo-secondary !py-1.5 !px-3.5 text-xs">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Quiz</span>
          </Link>
        )}
        <h1 className="text-xl sm:text-2xl font-black text-[var(--ink)]">Question Library</h1>
        <button onClick={toggleTheme} className="btn-neo btn-neo-secondary !p-2 rounded-full" title="Toggle Light / Dark mode">
          {theme === 'dark' ? <Sun className="w-4 h-4 text-[var(--yellow)]" /> : <Moon className="w-4 h-4 text-[var(--ink)]" />}
        </button>
      </div>

      {error && <div className="p-3 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--red)]/20 text-xs font-bold">{error}</div>}

      {authLoading ? (
        <div className="p-10 text-center text-xs font-bold text-[var(--text-muted)]">Loading…</div>
      ) : !isMember ? (
        <div className="card-neo p-10 text-center space-y-3">
          <p className="text-sm font-bold">Please sign in with a member account to open the library.</p>
          <Link href="/" className="btn-neo btn-neo-primary text-xs inline-flex">Go to sign in</Link>
        </div>
      ) : selected ? (
        selected.open || selected.state.result ? (
          <QuestionCard
            key={selected.state.question!.id}
            archive
            qotd={selected.state}
            onChange={(state) => setSelected({ state, open: selected.open })}
            onOpenShareModal={(points, hints) => setShare({ points, hints })}
          />
        ) : (
          <PracticeCard key={selected.state.question!.id} state={selected.state} />
        )
      ) : items === null ? (
        !error && <div className="p-10 text-center text-xs font-bold text-[var(--text-muted)]">Loading…</div>
      ) : (
        <>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, edition or date..."
            aria-label="Search the library"
            className="w-full px-4 py-2.5 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--bg-secondary)] text-xs font-semibold"
          />
          {section('This week', 'Missed one? Answer it before Sunday midnight (IST) and the points still count.', shown.filter((q) => q.open))}
          {section('Earlier weeks', 'For practice: no points. Results of questions you played stay visible.', shown.filter((q) => !q.open))}
        </>
      )}

      {selected?.state.question && share && (
        <ShareModal isOpen onClose={() => setShare(null)} question={selected.state.question} pointsAwarded={share.points} hintsUsed={share.hints} />
      )}
    </div>
  );
}
