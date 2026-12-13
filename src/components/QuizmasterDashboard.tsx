'use client';

import React, { useState, useEffect } from 'react';
import { HintTier, QMContribution, QMQuestion, QMUser, Submission } from '@/types';
import { apiFetch } from '@/lib/api';
import { 
  ShieldCheck, 
  PlusCircle, 
  UploadCloud, 
  Trash2, 
  X,
  History,
  Layers,
  Users as UsersIcon,
  Search,
  Check,
  Lightbulb,
  CalendarDays,
  Pencil,
  Image as ImageIcon,
  Inbox
} from 'lucide-react';
import { MediaField, toMedia, type MediaValue } from './MediaField';
import { MediaPlayer } from './MediaPlayer';
import { uploadQuestionImage } from '@/lib/clientImage';

/** Today's date in IST as YYYY-MM-DD. */
function todayIST() {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

function fmtDate(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
}

const DEFAULT_LABELS = ['X', 'Y', 'Z', 'W', 'V'];

interface PartForm {
  label: string;
  answer: string;
  /** one alternative answer per line */
  alternatives: string;
}

const emptyParts = (): PartForm[] => Array.from({ length: 5 }, () => ({ label: '', answer: '', alternatives: '' }));

const HINT_CHIP: Record<HintTier, { label: string; cls: string }> = {
  difficult: { label: 'Hint 1', cls: 'bg-[var(--coral)]' },
  medium: { label: 'Hint 2', cls: 'bg-[var(--yellow)]' },
  easy: { label: 'Hint 3', cls: 'bg-[var(--teal)]' },
};

interface QuizmasterDashboardProps {
  isOpen: boolean;
  onClose: () => void;
  onQuestionActivated: () => void;
}

export function QuizmasterDashboard({
  isOpen,
  onClose,
  onQuestionActivated,
}: QuizmasterDashboardProps) {
  const [questions, setQuestions] = useState<QMQuestion[]>([]);
  const [users, setUsers] = useState<QMUser[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(false);
  const [pageError, setPageError] = useState('');
  const [activeTab, setActiveTab] = useState<'manage' | 'new' | 'users' | 'submissions' | 'review'>('manage');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [scheduledDate, setScheduledDate] = useState('');

  // Form State
  const [title, setTitle] = useState('');
  const [questionText, setQuestionText] = useState('');
  const [hintOn, setHintOn] = useState<Record<HintTier, boolean>>({ difficult: true, medium: true, easy: true });
  const [hintDifficult, setHintDifficult] = useState('');
  const [hintMedium, setHintMedium] = useState('');
  const [hintEasy, setHintEasy] = useState('');
  const [partCount, setPartCount] = useState(1);
  const [parts, setParts] = useState<PartForm[]>(emptyParts);
  const [explanation, setExplanation] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [hasImage, setHasImage] = useState(false);
  const [imagePath, setImagePath] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [hasAnswerImage, setHasAnswerImage] = useState(false);
  const [answerImagePath, setAnswerImagePath] = useState('');
  const [answerImageUrl, setAnswerImageUrl] = useState('');
  const [uploadingAnswerImage, setUploadingAnswerImage] = useState(false);
  const [media, setMedia] = useState<MediaValue>(null);
  const [answerMedia, setAnswerMedia] = useState<MediaValue>(null);
  const [fromContributionId, setFromContributionId] = useState<string | null>(null);
  const [contribs, setContribs] = useState<QMContribution[]>([]);
  const [formMsg, setFormMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const activeQId = questions.find(q => q.status === 'active')?.id ?? null;

  const loadAll = async () => {
    setLoading(true);
    setPageError('');
    const [q, u, s, c] = await Promise.all([
      apiFetch<{ questions?: QMQuestion[] }>('/api/qm/questions'),
      apiFetch<{ users?: QMUser[] }>('/api/qm/users'),
      apiFetch<{ submissions?: Submission[] }>('/api/qm/submissions'),
      apiFetch<{ contributions?: QMContribution[] }>('/api/qm/contributions'),
    ]);
    if (q.ok) setQuestions(q.data.questions ?? []);
    if (u.ok) setUsers(u.data.users ?? []);
    if (s.ok) setSubmissions(s.data.submissions ?? []);
    if (c.ok) setContribs(c.data.contributions ?? []);
    const firstErr = [q, u, s, c].find(r => !r.ok);
    if (firstErr) setPageError(firstErr.data.error ?? 'Could not load data.');
    setLoading(false);
  };

  useEffect(() => {
    if (isOpen) {
      setSearch('');
      loadAll();
    }
  }, [isOpen]);

  const switchTab = (t: 'manage' | 'new' | 'users' | 'submissions' | 'review') => {
    setSearch('');
    setActiveTab(t);
  };

  if (!isOpen) return null;

  const updatePart = (i: number, patch: Partial<PartForm>) =>
    setParts((prev) => prev.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));

  const resetForm = () => {
    setTitle('');
    setQuestionText('');
    setHintOn({ difficult: true, medium: true, easy: true });
    setHintDifficult('');
    setHintMedium('');
    setHintEasy('');
    setPartCount(1);
    setParts(emptyParts());
    setExplanation('');
    setScheduledDate('');
    setEditingId(null);
    setHasImage(false);
    setImagePath('');
    setImageUrl('');
    setHasAnswerImage(false);
    setAnswerImagePath('');
    setAnswerImageUrl('');
    setMedia(null);
    setAnswerMedia(null);
    setFromContributionId(null);
    setFormMsg('');
  };

  const startEdit = (q: QMQuestion) => {
    const next = emptyParts();
    q.parts.slice(0, 5).forEach((p, i) => {
      next[i] = { label: p.label, answer: p.answer, alternatives: p.alternatives.join('\n') };
    });
    setEditingId(q.id);
    setTitle(q.title);
    setQuestionText(q.questionText);
    setHintOn({ difficult: Boolean(q.hints.difficult), medium: Boolean(q.hints.medium), easy: Boolean(q.hints.easy) });
    setFromContributionId(null);
    setHintDifficult(q.hints.difficult ?? '');
    setHintMedium(q.hints.medium ?? '');
    setHintEasy(q.hints.easy ?? '');
    setParts(next);
    setPartCount(Math.max(1, Math.min(5, q.parts.length)));
    setExplanation(q.explanation ?? '');
    setScheduledDate(q.scheduledDate ?? '');
    setHasImage(Boolean(q.imagePath));
    setImagePath(q.imagePath ?? '');
    setImageUrl(q.imageUrl ?? '');
    setHasAnswerImage(Boolean(q.answerImagePath));
    setAnswerImagePath(q.answerImagePath ?? '');
    setAnswerImageUrl(q.answerImageUrl ?? '');
    setMedia(toMedia(q.mediaPath, q.mediaUrl));
    setAnswerMedia(toMedia(q.answerMediaPath, q.answerMediaUrl));
    setFormMsg('');
    setActiveTab('new');
  };

  // Load a member's contribution into the form so the Quizmaster can change it before approving.
  const startFromContribution = (c: QMContribution) => {
    const next = emptyParts();
    c.parts.slice(0, 5).forEach((p, i) => {
      next[i] = { label: p.label, answer: p.answer, alternatives: p.alternatives.join('\n') };
    });
    setEditingId(null);
    setFromContributionId(c.id);
    setTitle(c.title);
    setQuestionText(c.questionText);
    setHintOn({ difficult: Boolean(c.hints.difficult), medium: Boolean(c.hints.medium), easy: Boolean(c.hints.easy) });
    setHintDifficult(c.hints.difficult ?? '');
    setHintMedium(c.hints.medium ?? '');
    setHintEasy(c.hints.easy ?? '');
    setParts(next);
    setPartCount(Math.max(1, Math.min(5, c.parts.length)));
    setExplanation(c.explanation ?? '');
    setScheduledDate('');
    setHasImage(Boolean(c.imagePath));
    setImagePath(c.imagePath ?? '');
    setImageUrl(c.imageUrl ?? '');
    setHasAnswerImage(Boolean(c.answerImagePath));
    setAnswerImagePath(c.answerImagePath ?? '');
    setAnswerImageUrl(c.answerImageUrl ?? '');
    setMedia(toMedia(c.mediaPath, c.mediaUrl));
    setAnswerMedia(toMedia(c.answerMediaPath, c.answerMediaUrl));
    setFormMsg('');
    setActiveTab('new');
  };

  const handleAnswerImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormMsg('');
    setUploadingAnswerImage(true);
    try {
      const r = await uploadQuestionImage(file);
      setAnswerImagePath(r.path);
      setAnswerImageUrl(r.url);
    } catch (err) {
      setFormMsg(err instanceof Error ? err.message : 'Could not upload the image.');
    }
    setUploadingAnswerImage(false);
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormMsg('');
    setUploadingImage(true);
    try {
      const r = await uploadQuestionImage(file);
      setImagePath(r.path);
      setImageUrl(r.url);
    } catch (err) {
      setFormMsg(err instanceof Error ? err.message : 'Could not upload the image.');
    }
    setUploadingImage(false);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormMsg('');

    if (!title.trim()) return setFormMsg('Question title is empty. Please enter a title.');
    if (!questionText.trim()) return setFormMsg('Question text is empty. Please enter the question prompt.');
    const tierText: Record<HintTier, string> = { difficult: hintDifficult, medium: hintMedium, easy: hintEasy };
    const chosen = (['difficult', 'medium', 'easy'] as const).filter((t) => hintOn[t]);
    if (chosen.length === 0) return setFormMsg('Please choose at least one hint.');
    for (const t of chosen) {
      if (!tierText[t].trim()) {
        return setFormMsg(`The ${t === 'difficult' ? 'toughest' : t === 'medium' ? 'medium' : 'easiest'} hint is empty. Fill it in or untick it.`);
      }
    }

    if (uploadingImage) return setFormMsg('Please wait for the image upload to finish.');
    if (hasImage && !imagePath) return setFormMsg('Please upload the image, or choose "No" for the image question.');
    if (uploadingAnswerImage) return setFormMsg('Please wait for the answer image upload to finish.');
    if (hasAnswerImage && !answerImagePath) return setFormMsg('Please upload the answer image, or choose "No" for the answer image.');

    if (media && !media.path) return setFormMsg('Please upload the question video / audio (or wait for it to finish), or choose "No".');
    if (answerMedia && !answerMedia.path) return setFormMsg('Please upload the answer video / audio (or wait for it to finish), or choose "No".');

    const active = parts.slice(0, partCount);
    for (let i = 0; i < active.length; i++) {
      if (!active[i].answer.trim()) {
        return setFormMsg(partCount === 1 ? 'Canonical answer is empty. Please provide the answer.' : `Answer ${i + 1} is empty. Please give a canonical answer for every part.`);
      }
    }

    setSaving(true);
    const res = await apiFetch(editingId ? `/api/qm/questions/${editingId}` : '/api/qm/questions', {
      method: editingId ? 'PUT' : 'POST',
      body: {
        title,
        questionText,
        hintDifficult: hintOn.difficult ? hintDifficult : '',
        hintMedium: hintOn.medium ? hintMedium : '',
        hintEasy: hintOn.easy ? hintEasy : '',
        parts: active.map((p, i) => ({
          label: partCount > 1 ? p.label.trim() || DEFAULT_LABELS[i] : '',
          answer: p.answer,
          alternatives: p.alternatives.split('\n').map((x) => x.trim()).filter(Boolean),
        })),
        explanation,
        scheduledDate,
        imagePath: hasImage ? imagePath : '',
        answerImagePath: hasAnswerImage ? answerImagePath : '',
        mediaPath: media?.path ?? '',
        answerMediaPath: answerMedia?.path ?? '',
        contributionId: fromContributionId ?? undefined,
      },
    });
    setSaving(false);

    if (!res.ok) return setFormMsg(res.data.error ?? 'Could not save the question.');

    resetForm();
    await loadAll();
    setActiveTab('manage');
  };

  const handleUploadQOTD = async (questionId: string) => {
    const res = await apiFetch(`/api/qm/questions/${questionId}`, { method: 'PATCH' });
    if (!res.ok) return setPageError(res.data.error ?? 'Could not activate the question.');
    await loadAll();
    onQuestionActivated();
  };

  const handleDeleteQuestion = async (id: string) => {
    if (!confirm('Delete this question from repository?')) return;
    const res = await apiFetch(`/api/qm/questions/${id}`, { method: 'DELETE' });
    if (!res.ok) return setPageError(res.data.error ?? 'Could not delete the question.');
    await loadAll();
  };

  const handleResetPassword = async (userId: string, userName: string) => {
    const pw = window.prompt(`Set a temporary password for ${userName} (min 6 characters). Tell them to change it on their profile page.`);
    if (pw === null) return;
    if (pw.length < 6) return setPageError('Password must be at least 6 characters.');
    const res = await apiFetch(`/api/qm/users/${userId}`, { method: 'PATCH', body: { password: pw } });
    if (!res.ok) return setPageError(res.data.error ?? 'Could not reset the password.');
    setPageError('');
    alert(`Password for ${userName} has been reset.`);
  };

  const handleDeleteUserAccount = async (userId: string, userName: string, userUid: string) => {
    if (!confirm(`Permanently delete account for ${userName} (${userUid})?`)) return;
    const res = await apiFetch(`/api/qm/users/${userId}`, { method: 'DELETE' });
    if (!res.ok) return setPageError(res.data.error ?? 'Could not delete the user.');
    await loadAll();
  };

  const handleOverride = async (sub: Submission) => {
    const next = !sub.isCorrect;
    const ok = confirm(
      next
        ? `Mark ${sub.userName}'s answer "${sub.guess}" as CORRECT?\n\nThey will get points based on the hints they used.`
        : `Mark ${sub.userName}'s answer "${sub.guess}" as WRONG?\n\nThe points from this answer will be removed.`
    );
    if (!ok) return;
    setBusyId(sub.id);
    const res = await apiFetch(`/api/qm/submissions/${sub.id}`, { method: 'PATCH', body: { isCorrect: next } });
    setBusyId(null);
    if (!res.ok) return setPageError(res.data.error ?? 'Could not update the submission.');
    setPageError('');
    await loadAll();
  };

  const pendingContribs = contribs.filter((c) => c.status === 'pending');
  const decidedContribs = contribs.filter((c) => c.status !== 'pending').slice(0, 20);

  const handleApproveContribution = async (c: QMContribution) => {
    if (!confirm(`Move "${c.title}" by ${c.contributorName} to the Repository as a waiting question?`)) return;
    setBusyId(c.id);
    const res = await apiFetch(`/api/qm/contributions/${c.id}`, { method: 'PATCH', body: { action: 'approve' } });
    setBusyId(null);
    if (!res.ok) return setPageError(res.data.error ?? 'Could not approve the question.');
    setPageError('');
    await loadAll();
  };

  const handleRejectContribution = async (c: QMContribution) => {
    const note = prompt(`Why are you declining "${c.title}"? ${c.contributorName} will see this note.`, '');
    if (note === null) return;
    setBusyId(c.id);
    const res = await apiFetch(`/api/qm/contributions/${c.id}`, { method: 'PATCH', body: { action: 'reject', note } });
    setBusyId(null);
    if (!res.ok) return setPageError(res.data.error ?? 'Could not decline the question.');
    setPageError('');
    await loadAll();
  };

  const term = search.trim().toLowerCase();
  const has = (...parts: (string | number | null | undefined)[]) =>
    parts.map((p) => String(p ?? '')).join(' ').toLowerCase().includes(term);

  const fq = term
    ? questions.filter((q) => has(q.title, q.questionText, q.answer, q.explanation, q.status, q.edition, `#${q.edition}`, `ed ${q.edition}`))
    : questions;
  const fu = term
    ? users.filter((u) => has(u.name, u.uid, u.branch, u.year, u.designation, `${u.year} year`))
    : users;
  const fs = term
    ? submissions.filter((s) => has(s.userName, s.userUid, s.guess, s.edition, `#${s.edition}`, `ed ${s.edition}`, s.isCorrect ? 'correct' : 'wrong'))
    : submissions;

  const searchBar = (placeholder: string, shown: number, total: number) => (
    <div className="space-y-1.5">
      <div className="relative">
        <Search className="w-4 h-4 text-[var(--ink)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={placeholder}
          aria-label="Search"
          className="w-full pl-10 pr-9 py-2.5 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--bg-secondary)] text-xs font-semibold text-[var(--ink)] shadow-[2px_2px_0_var(--ink)] focus:outline-none placeholder:text-[var(--text-muted)] placeholder:font-normal"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--ink)]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      {term && (
        <div className="text-[11px] font-bold text-[var(--text-secondary)]">
          Showing {shown} of {total}
        </div>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn">
      <div className="card-neo w-full max-w-4xl max-h-[92vh] flex flex-col bg-[var(--bg-secondary)] overflow-hidden">
        {/* Header */}
        <div className="p-5 border-b-[2.5px] border-[var(--ink)] flex items-center justify-between bg-[var(--paper-deep)]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--yellow)] border-[2px] border-[var(--ink)] flex items-center justify-center shadow-[2px_2px_0_var(--ink)]">
              <ShieldCheck className="w-5 h-5 text-[var(--ink)]" />
            </div>
            <div>
              <h3 className="text-xl font-black text-[var(--ink)] flex items-center gap-2">
                <span>Quizmaster Console</span>
              </h3>
              <p className="text-xs text-[var(--text-secondary)] font-medium">
                Manage questions, upload Question of the Day, and manage accounts
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-full border-[1.5px] border-[var(--ink)] hover:bg-[var(--paper)]"
          >
            <X className="w-4 h-4 text-[var(--ink)]" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="p-3 border-b-[2px] border-[var(--ink)] flex items-center gap-2 bg-[var(--paper)] flex-wrap">
          <button
            onClick={() => switchTab('manage')}
            className={`btn-neo !py-1 !px-3 text-xs ${
              activeTab === 'manage' ? 'btn-neo-yellow' : 'btn-neo-secondary'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Repository ({questions.length})</span>
          </button>
          <button
            onClick={() => switchTab('new')}
            className={`btn-neo !py-1 !px-3 text-xs ${
              activeTab === 'new' ? 'btn-neo-yellow' : 'btn-neo-secondary'
            }`}
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Add Question</span>
          </button>
          <button
            onClick={() => switchTab('users')}
            className={`btn-neo !py-1 !px-3 text-xs ${
              activeTab === 'users' ? 'btn-neo-yellow' : 'btn-neo-secondary'
            }`}
          >
            <UsersIcon className="w-3.5 h-3.5" />
            <span>Manage Users ({users.length})</span>
          </button>
          <button
            onClick={() => switchTab('submissions')}
            className={`btn-neo !py-1 !px-3 text-xs ${
              activeTab === 'submissions' ? 'btn-neo-yellow' : 'btn-neo-secondary'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Submissions ({submissions.length})</span>
          </button>
          <button
            onClick={() => switchTab('review')}
            className={`btn-neo !py-1 !px-3 text-xs ${
              activeTab === 'review' ? 'btn-neo-yellow' : 'btn-neo-secondary'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>Review ({pendingContribs.length})</span>
          </button>
        </div>

        {(pageError || loading) && (
          <div className={`mx-5 mt-4 p-3 rounded-xl border-[2px] border-[var(--ink)] text-xs font-bold text-[var(--ink)] ${pageError ? 'bg-[var(--red)]/20' : 'bg-[var(--paper-deep)]'}`}>
            {pageError || 'Loading…'}
          </div>
        )}

        {/* Tab 1: Repository & Upload */}
        {activeTab === 'manage' && (
          <div className="overflow-y-auto p-5 flex-1 space-y-3">
            {questions.length > 0 && searchBar('Search questions by title, text, answer or edition...', fq.length, questions.length)}
            {questions.length === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-[var(--text-muted)]">
                Repository is empty. Add a question using the &quot;Add Question&quot; tab.
              </div>
            ) : fq.length === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-[var(--text-muted)]">
                No questions match &quot;{search}&quot;.
              </div>
            ) : (
              fq.map((q) => {
                const isActive = q.id === activeQId;

                return (
                  <div
                    key={q.id}
                    className={`p-4 rounded-xl border-[2px] border-[var(--ink)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                      isActive ? 'bg-[var(--yellow)]/20 shadow-[4px_4px_0_var(--ink)]' : 'bg-[var(--bg-secondary)] shadow-[2px_2px_0_var(--ink)]'
                    }`}
                  >
                    <div className="space-y-1 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-black px-2 py-0.5 rounded bg-[var(--paper-deep)] border-[1.5px] border-[var(--ink)]">
                          EDITION #{q.edition}
                        </span>
                        {isActive && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[var(--teal)] text-[var(--ink)] border-[1.5px] border-[var(--ink)]">
                            ● ACTIVE QUESTION OF THE DAY
                          </span>
                        )}
                        {q.scheduledDate && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[var(--lilac)] text-[var(--ink)] border-[1.5px] border-[var(--ink)] inline-flex items-center gap-1">
                            <CalendarDays className="w-3 h-3" />
                            {isActive || q.status === 'archived' ? 'Date' : 'Goes live'}: {fmtDate(q.scheduledDate)}
                          </span>
                        )}
                        {q.imageUrl && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[var(--paper-deep)] text-[var(--ink)] border-[1.5px] border-[var(--ink)] inline-flex items-center gap-1">
                            <ImageIcon className="w-3 h-3" />
                            Image
                          </span>
                        )}
                        {q.mediaUrl && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[var(--paper-deep)] text-[var(--ink)] border-[1.5px] border-[var(--ink)]">
                            Video / Audio
                          </span>
                        )}
                        {q.contributorName && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[var(--paper-deep)] text-[var(--ink)] border-[1.5px] border-[var(--ink)]">
                            By {q.contributorName}
                          </span>
                        )}
                      </div>
                      <h4 className="font-extrabold text-base text-[var(--ink)]">
                        {q.title}
                      </h4>
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-1 font-medium">
                        {q.questionText}
                      </p>
                      <div className="text-[11px] font-mono text-[var(--text-muted)] font-semibold">
                        {q.parts.length > 1 ? 'Answers' : 'Answer'}:{' '}
                        <strong>{q.parts.map((p) => `${p.label ? `${p.label}: ` : ''}${p.answer}`).join(' • ')}</strong>
                        {q.parts.some((p) => p.alternatives.length > 0) && (
                          <span> • {q.parts.reduce((n, p) => n + p.alternatives.length, 0)} alt.</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                      {!isActive ? (
                        <button
                          onClick={() => handleUploadQOTD(q.id)}
                          className="btn-neo btn-neo-primary !py-1.5 !px-3 text-xs"
                        >
                          <UploadCloud className="w-3.5 h-3.5" />
                          <span>Upload (Make Active)</span>
                        </button>
                      ) : (
                        <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-[var(--teal)] text-[var(--ink)] border-[1.5px] border-[var(--ink)]">
                          Active Today
                        </span>
                      )}

                      <button
                        onClick={() => startEdit(q)}
                        className="p-1.5 rounded-lg border-[1.5px] border-[var(--ink)] text-[var(--ink)] hover:bg-[var(--paper-deep)]"
                        title="Edit Question"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>

                      <button
                        onClick={() => handleDeleteQuestion(q.id)}
                        className="p-1.5 rounded-lg border-[1.5px] border-[var(--ink)] text-[var(--red)] hover:bg-[var(--paper-deep)]"
                        title="Delete Question"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Tab 2: Add Question Form (NO PLACEHOLDERS) */}
        {activeTab === 'new' && (
          <form onSubmit={handleSaveQuestion} className="overflow-y-auto p-5 flex-1 space-y-4">
            {formMsg && (
              <div className="p-3 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--teal)]/20 text-xs font-bold text-[var(--ink)]">
                {formMsg}
              </div>
            )}

            {editingId && (
              <div className="p-3 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--lilac)]/30 text-xs font-bold text-[var(--ink)]">
                Editing an existing question. Changes apply immediately, including if it is live right now.
              </div>
            )}
            {fromContributionId && (
              <div className="p-3 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--lilac)]/30 text-xs font-bold text-[var(--ink)]">
                Reviewing a question contributed by {contribs.find((c) => c.id === fromContributionId)?.contributorName ?? 'a member'}. Saving adds it to the Repository
                as a waiting question and credits them.
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-black uppercase text-[var(--text-secondary)]">
                  Question Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Ledgers & Lakshmi"
                  className="w-full px-3 py-2 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] text-xs font-bold placeholder:text-[var(--text-muted)] placeholder:font-normal"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-black uppercase text-[var(--text-secondary)]">
                  Which hints will you give? (any mix, at least one)
                </label>
                <div className="flex gap-2">
                  {([
                    { tier: 'difficult', label: 'Toughest', pts: 90 },
                    { tier: 'medium', label: 'Medium', pts: 70 },
                    { tier: 'easy', label: 'Easiest', pts: 50 },
                  ] as const).map((h) => (
                    <button
                      type="button"
                      key={h.tier}
                      onClick={() => setHintOn((prev) => ({ ...prev, [h.tier]: !prev[h.tier] }))}
                      className={`flex-1 py-1.5 rounded-xl border-[2px] border-[var(--ink)] text-xs font-black transition-all ${
                        hintOn[h.tier] ? 'bg-[var(--yellow)] text-[#1b1712] shadow-[2px_2px_0_var(--ink)]' : 'bg-[var(--paper)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {h.label} ({h.pts}★)
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-black uppercase text-[var(--text-secondary)]">
                Question Text (Question on the top)
              </label>
              <textarea
                rows={3}
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                placeholder="Write the full question here…"
                className="w-full px-3 py-2 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] text-xs font-medium placeholder:text-[var(--text-muted)]"
              />
            </div>

            {/* Optional picture */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <label className="text-xs font-black uppercase text-[var(--text-secondary)]">
                  Does this question have an image?
                </label>
                <div className="flex gap-1.5">
                  {[false, true].map((v) => (
                    <button
                      type="button"
                      key={String(v)}
                      onClick={() => setHasImage(v)}
                      className={`px-3.5 py-1.5 rounded-xl border-[2px] border-[var(--ink)] text-xs font-black transition-all ${
                        hasImage === v ? 'bg-[var(--yellow)] text-[#1b1712] shadow-[2px_2px_0_var(--ink)]' : 'bg-[var(--paper)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {v ? 'Yes' : 'No'}
                    </button>
                  ))}
                </div>
              </div>

              {hasImage && (
                <div className="p-3 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--bg-secondary)] space-y-2.5">
                  {imageUrl && (
                    <div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imageUrl}
                        alt="Question picture preview"
                        className="max-h-52 max-w-full object-contain rounded-lg border-[2px] border-[var(--ink)] bg-white"
                      />
                    </div>
                  )}
                  <label className="btn-neo btn-neo-secondary text-xs !py-1.5 !px-3 inline-flex items-center gap-1.5 cursor-pointer">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{uploadingImage ? 'Uploading…' : imageUrl ? 'Replace image' : 'Choose image'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      disabled={uploadingImage}
                      onChange={handleImagePick}
                    />
                  </label>
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">
                    JPG, PNG or WebP. Large pictures are resized automatically. Members see it right under the question text.
                  </p>
                </div>
              )}
            </div>

            <MediaField
              question="Does this question have video or audio?"
              help="Members can play it right under the question."
              value={media}
              onChange={setMedia}
              endpoint="/api/qm/media"
            />

            {/* Hint Tier 1 */}
            {hintOn.difficult && (
            <div className="space-y-1">
              <label className="text-xs font-black uppercase text-[var(--coral)]">
                Toughest hint (caps the score at 90★)
              </label>
              <input
                type="text"
                value={hintDifficult}
                onChange={(e) => setHintDifficult(e.target.value)}
                placeholder="Hardest clue, barely gives it away"
                className="w-full px-3 py-2 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] text-xs font-medium placeholder:text-[var(--text-muted)]"
              />
            </div>
            )}

            {/* Hint Tier 2 */}
            {hintOn.medium && (
              <div className="space-y-1">
                <label className="text-xs font-black uppercase text-[var(--yellow)]">
                  Medium hint (caps the score at 70★)
                </label>
                <input
                  type="text"
                  value={hintMedium}
                  onChange={(e) => setHintMedium(e.target.value)}
                  placeholder="A clearer clue"
                  className="w-full px-3 py-2 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] text-xs font-medium placeholder:text-[var(--text-muted)]"
                />
              </div>
            )}

            {/* Hint Tier 3 */}
            {hintOn.easy && (
              <div className="space-y-1">
                <label className="text-xs font-black uppercase text-[var(--teal)]">
                  Easiest hint (caps the score at 50★)
                </label>
                <input
                  type="text"
                  value={hintEasy}
                  onChange={(e) => setHintEasy(e.target.value)}
                  placeholder="Near-giveaway clue"
                  className="w-full px-3 py-2 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] text-xs font-medium placeholder:text-[var(--text-muted)]"
                />
              </div>
            )}

            {/* Answers: one box per part, each with its own alternatives */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <label className="text-xs font-black uppercase text-[var(--text-secondary)]">
                  Number of answers (1 - 5)
                </label>
                <div className="flex gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      type="button"
                      key={n}
                      onClick={() => setPartCount(n)}
                      className={`w-9 py-1.5 rounded-xl border-[2px] border-[var(--ink)] text-xs font-black transition-all ${
                        partCount === n ? 'bg-[var(--yellow)] text-[#1b1712] shadow-[2px_2px_0_var(--ink)]' : 'bg-[var(--paper)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              {parts.slice(0, partCount).map((p, i) => (
                <div key={i} className="p-3 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--bg-secondary)] space-y-2.5">
                  <div className={partCount > 1 ? 'grid grid-cols-1 md:grid-cols-[110px_1fr] gap-3' : ''}>
                    {partCount > 1 && (
                      <div className="space-y-1">
                        <label className="text-xs font-black uppercase text-[var(--text-secondary)]">Label</label>
                        <input
                          type="text"
                          value={p.label}
                          onChange={(e) => updatePart(i, { label: e.target.value })}
                          placeholder={DEFAULT_LABELS[i]}
                          maxLength={20}
                          className="w-full px-3 py-2 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] text-xs font-black placeholder:text-[var(--text-muted)] placeholder:font-normal"
                        />
                      </div>
                    )}
                    <div className="space-y-1">
                      <label className="text-xs font-black uppercase text-[var(--text-secondary)]">
                        {partCount > 1 ? `Canonical answer for ${p.label.trim() || DEFAULT_LABELS[i]}` : 'Canonical Answer'}
                      </label>
                      <input
                        type="text"
                        value={p.answer}
                        onChange={(e) => updatePart(i, { answer: e.target.value })}
                        placeholder="e.g. Muhurat Trading"
                        className="w-full px-3 py-2 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] text-xs font-bold placeholder:text-[var(--text-muted)] placeholder:font-normal"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-black uppercase text-[var(--text-secondary)]">
                      Alternative answers (optional, one per line)
                    </label>
                    <textarea
                      rows={2}
                      value={p.alternatives}
                      onChange={(e) => updatePart(i, { alternatives: e.target.value })}
                      placeholder={'Other spellings or names that should also be accepted'}
                      className="w-full px-3 py-2 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] text-xs font-medium placeholder:text-[var(--text-muted)]"
                    />
                  </div>
                </div>
              ))}

              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                Each answer is checked only against its own canonical answer and alternatives. Small typos are forgiven only in longer words (6+ letters); short words, numbers and years must match exactly.
                {partCount > 1 && ' Points are split evenly between the answers.'}
              </p>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-black uppercase text-[var(--text-secondary)]">
                Explanation (shown to members after they finish; not used for checking)
              </label>
              <textarea
                rows={3}
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                placeholder="Why this is the answer, the connect, interesting background…"
                className="w-full px-3 py-2 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] text-xs font-medium placeholder:text-[var(--text-muted)]"
              />
            </div>

            {/* Optional picture for the answer (shown after a member finishes) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <label className="text-xs font-black uppercase text-[var(--text-secondary)]">
                  Does the answer have an image?
                </label>
                <div className="flex gap-1.5">
                  {[false, true].map((v) => (
                    <button
                      type="button"
                      key={String(v)}
                      onClick={() => setHasAnswerImage(v)}
                      className={`px-3.5 py-1.5 rounded-xl border-[2px] border-[var(--ink)] text-xs font-black transition-all ${
                        hasAnswerImage === v ? 'bg-[var(--yellow)] text-[#1b1712] shadow-[2px_2px_0_var(--ink)]' : 'bg-[var(--paper)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {v ? 'Yes' : 'No'}
                    </button>
                  ))}
                </div>
              </div>

              {hasAnswerImage && (
                <div className="p-3 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--bg-secondary)] space-y-2.5">
                  {answerImageUrl && (
                    <div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={answerImageUrl}
                        alt="Answer picture preview"
                        className="max-h-52 max-w-full object-contain rounded-lg border-[2px] border-[var(--ink)] bg-white"
                      />
                    </div>
                  )}
                  <label className="btn-neo btn-neo-secondary text-xs !py-1.5 !px-3 inline-flex items-center gap-1.5 cursor-pointer">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{uploadingAnswerImage ? 'Uploading…' : answerImageUrl ? 'Replace image' : 'Choose image'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      disabled={uploadingAnswerImage}
                      onChange={handleAnswerImagePick}
                    />
                  </label>
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">
                    Members only see this after they finish the question, next to the answer and explanation.
                  </p>
                </div>
              )}
            </div>

            <MediaField
              question="Does the answer have video or audio?"
              help="Members only see this after they finish the question."
              value={answerMedia}
              onChange={setAnswerMedia}
              endpoint="/api/qm/media"
            />

            <div className="space-y-1">
              <label className="text-xs font-black uppercase text-[var(--text-secondary)]">
                Goes live on (optional)
              </label>
              <input
                type="date"
                min={editingId ? undefined : todayIST()}
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full md:w-1/2 px-3 py-2 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] text-xs font-bold"
              />
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                Becomes the Question of the Day on this date (IST), when the first visitor loads the site. Leave empty to rotate in edition order or activate manually.
              </p>
            </div>

            <div className="pt-2 flex justify-end gap-2.5">
              {editingId && (
                <button type="button" onClick={resetForm} className="btn-neo btn-neo-secondary text-xs">
                  Cancel Edit
                </button>
              )}
              <button type="submit" disabled={saving} className="btn-neo btn-neo-primary text-xs">
                {saving ? 'Saving…' : editingId ? 'Save Changes' : 'Save to Question Dump'}
              </button>
            </div>
          </form>
        )}

        {/* Tab 5: Review member contributions */}
        {activeTab === 'review' && (
          <div className="overflow-y-auto p-5 flex-1 space-y-4">
            <p className="text-xs font-semibold text-[var(--text-secondary)] leading-relaxed">
              Questions sent in by members. <strong>Approve</strong> adds it to the Repository as a waiting question and credits the member.
              <strong> Edit &amp; approve</strong> opens it in the form so you can change it first. <strong>Decline</strong> sends your note back to the member.
            </p>

            {pendingContribs.length === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-[var(--text-muted)] rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)]">
                Nothing is waiting for review.
              </div>
            ) : (
              pendingContribs.map((c) => (
                <div key={c.id} className="p-4 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] shadow-[2px_2px_0_var(--ink)] space-y-3 text-xs">
                  <div>
                    <div className="font-black text-sm text-[var(--ink)]">{c.title}</div>
                    <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                      by {c.contributorName} ({c.contributorUid}) • {new Date(c.createdAt).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>

                  <p className="whitespace-pre-wrap font-medium text-[var(--ink)]">{c.questionText}</p>

                  {c.imageUrl && (
                    <div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={c.imageUrl} alt="Question picture" className="max-h-48 max-w-full object-contain rounded-lg border-[2px] border-[var(--ink)] bg-white" />
                    </div>
                  )}

                  {c.mediaUrl && <MediaPlayer url={c.mediaUrl} className="!max-h-48" />}

                  <div className="space-y-1 text-[var(--ink)]">
                    {(['difficult', 'medium', 'easy'] as const)
                      .filter((t) => c.hints[t])
                      .map((t) => (
                        <div key={t}>
                          <span className="font-black uppercase text-[10px]">{t === 'difficult' ? 'Toughest' : t === 'medium' ? 'Medium' : 'Easiest'} hint: </span>
                          {c.hints[t]}
                        </div>
                      ))}
                  </div>

                  <div className="space-y-1 text-[var(--ink)]">
                    {c.parts.map((p, i) => (
                      <div key={i}>
                        <span className="font-black">{p.label ? `${p.label}: ` : 'Answer: '}</span>
                        {p.answer}
                        {p.alternatives.length > 0 && <span className="text-[var(--text-secondary)]"> (also: {p.alternatives.join(', ')})</span>}
                      </div>
                    ))}
                  </div>

                  {c.explanation && (
                    <div className="text-[var(--text-secondary)]">
                      <span className="font-black text-[var(--ink)]">Explanation: </span>
                      {c.explanation}
                    </div>
                  )}

                  {c.answerImageUrl && (
                    <div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={c.answerImageUrl} alt="Answer picture" className="max-h-48 max-w-full object-contain rounded-lg border-[2px] border-[var(--ink)] bg-white" />
                    </div>
                  )}

                  {c.answerMediaUrl && <MediaPlayer url={c.answerMediaUrl} className="!max-h-48" />}

                  <div className="flex items-center justify-end gap-2 flex-wrap pt-1">
                    <button onClick={() => handleRejectContribution(c)} disabled={busyId === c.id} className="btn-neo btn-neo-secondary !py-1.5 !px-3 text-xs !text-[var(--red)]">
                      <X className="w-3.5 h-3.5" />
                      <span>Decline</span>
                    </button>
                    <button onClick={() => startFromContribution(c)} disabled={busyId === c.id} className="btn-neo btn-neo-secondary !py-1.5 !px-3 text-xs">
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit &amp; approve</span>
                    </button>
                    <button onClick={() => handleApproveContribution(c)} disabled={busyId === c.id} className="btn-neo btn-neo-primary !py-1.5 !px-3 text-xs">
                      <Check className="w-3.5 h-3.5" />
                      <span>{busyId === c.id ? 'Saving…' : 'Approve → Repository'}</span>
                    </button>
                  </div>
                </div>
              ))
            )}

            {decidedContribs.length > 0 && (
              <div className="pt-4 border-t-[2px] border-[var(--ink)] space-y-2">
                <div className="text-[11px] font-black uppercase tracking-wider text-[var(--text-secondary)]">Recent decisions</div>
                {decidedContribs.map((c) => (
                  <div key={c.id} className="p-3 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] text-xs font-semibold text-[var(--ink)] space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border border-[var(--ink)] ${c.status === 'approved' ? 'bg-[var(--teal)] text-[#1b1712]' : 'bg-[var(--red)] text-white'}`}>
                        {c.status === 'approved' ? 'APPROVED' : 'DECLINED'}
                      </span>
                      <span className="font-extrabold">{c.title}</span>
                      <span className="font-mono text-[11px] text-[var(--text-secondary)]">by {c.contributorName}</span>
                    </div>
                    {c.qmNote && <p className="text-[var(--text-secondary)] leading-relaxed break-words">{c.qmNote}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Manage Users (Admin Delete Feature) */}
        {activeTab === 'users' && (
          <div className="overflow-y-auto p-5 flex-1 space-y-3">
            <div className="text-xs font-bold text-[var(--text-secondary)] pb-2 border-b-[2px] border-[var(--ink)]">
              Registered Student Accounts ({users.length}) — Delete accounts when required.
            </div>

            {users.length > 0 && searchBar('Search members by name, UID, branch, year or designation...', fu.length, users.length)}

            {users.length === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-[var(--text-muted)]">
                No registered student accounts found.
              </div>
            ) : fu.length === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-[var(--text-muted)]">
                No members match &quot;{search}&quot;.
              </div>
            ) : (
              fu.map((u) => {
                const cw = u.wrongCount === 0 ? u.correctCount : (u.correctCount / u.wrongCount).toFixed(2);
                return (
                  <div
                    key={u.id}
                    className="p-3.5 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] flex items-center justify-between gap-3 shadow-[2px_2px_0_var(--ink)]"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg border-[1.5px] border-[var(--ink)] bg-[var(--yellow)] font-black text-sm flex items-center justify-center">
                        {u.name.charAt(0)}
                      </div>
                      <div>
                        <div className="font-extrabold text-sm text-[var(--ink)]">
                          {u.name}
                        </div>
                        <div className="font-mono text-xs text-[var(--red)] font-bold">
                          UID: {u.uid} • {u.points} ★ • {cw} CW ({u.correctCount}C / {u.wrongCount}W)
                        </div>
                        <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                          {u.designation ?? '—'} • {u.branch ?? '—'} • Year {u.year ?? '—'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleResetPassword(u.id, u.name)}
                      className="btn-neo btn-neo-secondary !py-1.5 !px-3 text-xs"
                    >
                      <span>Reset Password</span>
                    </button>
                    <button
                      onClick={() => handleDeleteUserAccount(u.id, u.name, u.uid)}
                      className="btn-neo btn-neo-secondary !py-1.5 !px-3 text-xs text-[var(--red)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete User</span>
                    </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Tab 4: Submissions */}
        {activeTab === 'submissions' && (
          <div className="overflow-y-auto p-5 flex-1 space-y-2">
            {submissions.length > 0 && searchBar('Search submissions by name, UID, answer, edition, correct/wrong...', fs.length, submissions.length)}
            {submissions.length === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-[var(--text-muted)]">
                No submissions recorded yet.
              </div>
            ) : fs.length === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-[var(--text-muted)]">
                No submissions match &quot;{search}&quot;.
              </div>
            ) : (
              fs.map(sub => {
                const busy = busyId === sub.id;
                return (
                  <div
                    key={sub.id}
                    className="p-3 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] text-xs flex items-center justify-between gap-3 shadow-[2px_2px_0_var(--ink)]"
                  >
                    <div className="min-w-0">
                      <div className="font-extrabold text-[var(--ink)] flex items-center gap-2 flex-wrap">
                        <span>{sub.userName}</span>
                        <span className="font-mono text-[10px] text-[var(--red)]">({sub.userUid})</span>
                        {sub.forfeited ? (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[var(--paper-deep)] border border-[var(--ink)]">
                            FORFEIT
                          </span>
                        ) : sub.isCorrect ? (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[var(--teal)] border border-[var(--ink)]">
                            CORRECT (+{sub.pointsAwarded}★)
                          </span>
                        ) : (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[var(--red)] text-white border border-[var(--ink)]">
                            {sub.pointsAwarded > 0 ? `PARTIAL (+${sub.pointsAwarded}★)` : 'WRONG'}
                          </span>
                        )}
                        {sub.catchup && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[var(--paper-deep)] border border-[var(--ink)]">
                            CATCH-UP
                          </span>
                        )}
                        {sub.overridden && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[var(--lilac)] border border-[var(--ink)]">
                            EDITED BY QM
                          </span>
                        )}
                        {sub.pasted && (
                          <span
                            className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[var(--coral)] text-[#1b1712] border border-[var(--ink)]"
                            title={sub.pasteReason ? `Reason given: ${sub.pasteReason}` : 'The member pasted this answer instead of typing it'}
                          >
                            COPY-PASTED{sub.pasteReason ? ` • ${sub.pasteReason}` : ''}
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-[var(--text-secondary)] mt-0.5 break-words">
                        {sub.edition !== null && <span>Ed. #{sub.edition} • </span>}
                        Attempt {sub.attemptNo} • Guess: &quot;{sub.guess}&quot;
                      </div>
                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        <Lightbulb className="w-3.5 h-3.5 text-[var(--ink)]" />
                        <span className="text-[10px] font-black uppercase text-[var(--text-secondary)]">
                          Hints used: {sub.hintsUsed.length}
                        </span>
                        {sub.hintsUsed.map((h) => (
                          <span
                            key={h}
                            className={`text-[10px] font-black px-1.5 py-0.5 rounded border border-[var(--ink)] text-[var(--ink)] ${HINT_CHIP[h].cls}`}
                          >
                            {HINT_CHIP[h].label}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <div className="font-mono text-[10px] text-[var(--text-muted)]">
                        {new Date(sub.timestamp).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </div>
                      {!sub.forfeited && (
                        <button
                          onClick={() => handleOverride(sub)}
                          disabled={busy}
                          className={`btn-neo btn-neo-secondary !py-1 !px-2.5 text-[11px] ${sub.isCorrect ? 'text-[var(--red)]' : ''}`}
                        >
                          {sub.isCorrect ? <X className="w-3 h-3" /> : <Check className="w-3 h-3" />}
                          <span>{busy ? 'Saving…' : sub.isCorrect ? 'Mark wrong' : 'Mark correct'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}