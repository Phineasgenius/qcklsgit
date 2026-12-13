'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { apiFetch } from '@/lib/api';
import { MediaField, type MediaValue } from '@/components/MediaField';
import { uploadQuestionImage } from '@/lib/clientImage';
import { HintTier, MyContribution } from '@/types';
import { ArrowLeft, CheckCircle2, Clock, Image as ImageIcon, Moon, Send, Sun, XCircle } from 'lucide-react';

const inputCls =
  'w-full px-3.5 py-2.5 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] text-[var(--ink)] text-sm shadow-[2px_2px_0_var(--ink)] focus:outline-none placeholder:text-[var(--text-muted)] placeholder:font-normal';
const labelCls = 'text-xs font-extrabold uppercase text-[var(--text-secondary)]';
const DEFAULT_LABELS = ['X', 'Y', 'Z', 'W', 'V'];

interface PartForm {
  label: string;
  answer: string;
  alternatives: string; // one per line
}
const emptyParts = (): PartForm[] => Array.from({ length: 5 }, () => ({ label: '', answer: '', alternatives: '' }));

const TIERS: { tier: HintTier; label: string; pts: number; help: string }[] = [
  { tier: 'difficult', label: 'Toughest', pts: 90, help: 'Barely gives it away' },
  { tier: 'medium', label: 'Medium', pts: 70, help: 'A clearer clue' },
  { tier: 'easy', label: 'Easiest', pts: 50, help: 'Almost a giveaway' },
];

function Notice({ kind, text }: { kind: 'ok' | 'err'; text: string }) {
  return (
    <div className={`p-3 rounded-xl border-[2px] border-[var(--ink)] text-xs font-bold text-[var(--ink)] ${kind === 'ok' ? 'bg-[var(--teal)]/20' : 'bg-[var(--red)]/20'}`}>{text}</div>
  );
}

/** Yes/No switch plus an upload button with preview, for an optional picture. */
function ImageField(props: {
  question: string;
  help: string;
  enabled: boolean;
  onToggle: (v: boolean) => void;
  url: string;
  uploading: boolean;
  onPick: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  const { question, help, enabled, onToggle, url, uploading, onPick } = props;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <label className={labelCls}>{question}</label>
        <div className="flex gap-1.5">
          {[false, true].map((v) => (
            <button
              type="button"
              key={String(v)}
              onClick={() => onToggle(v)}
              className={`px-3.5 py-1.5 rounded-xl border-[2px] border-[var(--ink)] text-xs font-black transition-all ${
                enabled === v ? 'bg-[var(--yellow)] text-[#1b1712] shadow-[2px_2px_0_var(--ink)]' : 'bg-[var(--paper)] text-[var(--text-secondary)]'
              }`}
            >
              {v ? 'Yes' : 'No'}
            </button>
          ))}
        </div>
      </div>
      {enabled && (
        <div className="p-3 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] space-y-2.5">
          {url && (
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="Preview" className="max-h-52 max-w-full object-contain rounded-lg border-[2px] border-[var(--ink)] bg-white" />
            </div>
          )}
          <label className="btn-neo btn-neo-secondary text-xs !py-1.5 !px-3 inline-flex items-center gap-1.5 cursor-pointer">
            <ImageIcon className="w-3.5 h-3.5" />
            <span>{uploading ? 'Uploading…' : url ? 'Replace image' : 'Choose image'}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={uploading} onChange={onPick} />
          </label>
          <p className="text-[11px] font-medium text-[var(--text-muted)]">{help}</p>
        </div>
      )}
    </div>
  );
}

const STATUS = {
  pending: { label: 'Waiting for review', cls: 'bg-[var(--paper-deep)]', icon: <Clock className="w-3.5 h-3.5" /> },
  approved: { label: 'Approved', cls: 'bg-[var(--teal)]', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  rejected: { label: 'Declined', cls: 'bg-[var(--red)] text-white', icon: <XCircle className="w-3.5 h-3.5" /> },
} as const;

export default function ContributePage() {
  const { currentUser, loading: authLoading } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [title, setTitle] = useState('');
  const [questionText, setQuestionText] = useState('');
  const [hintOn, setHintOn] = useState<Record<HintTier, boolean>>({ difficult: true, medium: true, easy: true });
  const [hintText, setHintText] = useState<Record<HintTier, string>>({ difficult: '', medium: '', easy: '' });
  const [partCount, setPartCount] = useState(1);
  const [parts, setParts] = useState<PartForm[]>(emptyParts);
  const [explanation, setExplanation] = useState('');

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

  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [mine, setMine] = useState<MyContribution[]>([]);

  const loadMine = useCallback(async () => {
    const res = await apiFetch<{ contributions?: MyContribution[] }>('/api/contribute');
    if (res.ok) setMine(res.data.contributions ?? []);
  }, []);

  const userId = currentUser?.id;
  useEffect(() => {
    if (userId && currentUser?.role === 'user') loadMine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, loadMine]);

  const updatePart = (i: number, patch: Partial<PartForm>) =>
    setParts((prev) => prev.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));

  const pickImage = (which: 'question' | 'answer') => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMsg(null);
    const setBusy = which === 'question' ? setUploadingImage : setUploadingAnswerImage;
    setBusy(true);
    try {
      const r = await uploadQuestionImage(file, '/api/contribute/images');
      if (which === 'question') {
        setImagePath(r.path);
        setImageUrl(r.url);
      } else {
        setAnswerImagePath(r.path);
        setAnswerImageUrl(r.url);
      }
    } catch (err) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Could not upload the image.' });
    }
    setBusy(false);
  };

  const resetForm = () => {
    setTitle('');
    setQuestionText('');
    setHintOn({ difficult: true, medium: true, easy: true });
    setHintText({ difficult: '', medium: '', easy: '' });
    setPartCount(1);
    setParts(emptyParts());
    setExplanation('');
    setHasImage(false);
    setImagePath('');
    setImageUrl('');
    setHasAnswerImage(false);
    setAnswerImagePath('');
    setAnswerImageUrl('');
    setMedia(null);
    setAnswerMedia(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const err = (text: string) => setMsg({ kind: 'err', text });

    if (!title.trim()) return err('Please give your question a short title.');
    if (!questionText.trim()) return err('Please write the question.');
    const chosen = TIERS.filter((t) => hintOn[t.tier]);
    if (chosen.length === 0) return err('Please give at least one hint.');
    for (const t of chosen) if (!hintText[t.tier].trim()) return err(`The ${t.label.toLowerCase()} hint is empty. Fill it in or untick it.`);
    const active = parts.slice(0, partCount);
    for (let i = 0; i < active.length; i++) {
      if (!active[i].answer.trim()) return err(partCount === 1 ? 'Please write the answer.' : `Answer ${i + 1} is empty.`);
    }
    if (uploadingImage || uploadingAnswerImage) return err('Please wait for the picture upload to finish.');
    if (hasImage && !imagePath) return err('Please upload the question picture, or choose "No".');
    if (hasAnswerImage && !answerImagePath) return err('Please upload the answer picture, or choose "No".');

    if (media && !media.path) return err('Please upload the question video / audio (or wait for it to finish), or choose "No".');
    if (answerMedia && !answerMedia.path) return err('Please upload the answer video / audio (or wait for it to finish), or choose "No".');

    setSaving(true);
    const res = await apiFetch('/api/contribute', {
      method: 'POST',
      body: {
        title,
        questionText,
        hintDifficult: hintOn.difficult ? hintText.difficult : '',
        hintMedium: hintOn.medium ? hintText.medium : '',
        hintEasy: hintOn.easy ? hintText.easy : '',
        parts: active.map((p, i) => ({
          label: partCount > 1 ? p.label.trim() || DEFAULT_LABELS[i] : '',
          answer: p.answer,
          alternatives: p.alternatives.split('\n').map((x) => x.trim()).filter(Boolean),
        })),
        explanation,
        imagePath: hasImage ? imagePath : '',
        answerImagePath: hasAnswerImage ? answerImagePath : '',
        mediaPath: media?.path ?? '',
        answerMediaPath: answerMedia?.path ?? '',
      },
    });
    setSaving(false);

    if (!res.ok) return err(res.data.error ?? 'Could not send your question.');
    resetForm();
    setMsg({ kind: 'ok', text: 'Thank you! Your question was sent to the Quizmaster for review. You can follow its status below.' });
    await loadMine();
  };

  const topBar = (
    <div className="flex items-center justify-between gap-3 pb-5 mb-6 border-b-[2.5px] border-[var(--ink)]">
      <Link href="/" className="btn-neo btn-neo-secondary !py-1.5 !px-3.5 text-xs">
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Quiz</span>
      </Link>
      <h1 className="text-xl sm:text-2xl font-black text-[var(--ink)]">Contribute a Question</h1>
      <button onClick={toggleTheme} className="btn-neo btn-neo-secondary !p-2 rounded-full" title="Toggle Light / Dark mode">
        {theme === 'dark' ? <Sun className="w-4 h-4 text-[var(--yellow)]" /> : <Moon className="w-4 h-4 text-[var(--ink)]" />}
      </button>
    </div>
  );

  if (authLoading) {
    return <div className="w-full max-w-3xl mx-auto px-3 sm:px-6 py-8">{topBar}<div className="text-center text-xs font-bold text-[var(--text-muted)] p-10">Loading…</div></div>;
  }

  if (!currentUser || currentUser.role !== 'user') {
    return (
      <div className="w-full max-w-3xl mx-auto px-3 sm:px-6 py-8">
        {topBar}
        <div className="card-neo p-10 text-center bg-[var(--bg-secondary)] space-y-3">
          <p className="text-sm font-bold text-[var(--ink)]">Please sign in with a member account to contribute a question.</p>
          <Link href="/" className="btn-neo btn-neo-primary text-xs inline-flex">Go to sign in</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-3xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-8">
      {topBar}

      <div className="card-neo p-5 bg-[var(--bg-secondary)] space-y-2">
        <h2 className="text-sm font-black uppercase text-[var(--ink)]">Before you send it</h2>
        <ul className="text-xs font-semibold text-[var(--text-secondary)] leading-relaxed list-disc pl-5 space-y-1">
          <li>The Quizmaster reviews every question first. It may be approved, changed a little, or declined with a note. If it is used, you are credited on it.</li>
          <li>Give your hints at the level you like: only the toughest, only the easiest, or any mix. Each hint a member opens lowers the points they can earn (90, 70 or 50).</li>
          <li>List other accepted spellings, short forms and acronyms as <strong>alternative answers</strong>. Each answer is checked only against the answer and its alternatives.</li>
          <li>If there are several answers (like X and Y), say so clearly in the question. Points are shared equally between them.</li>
          <li>The explanation is shown after a member finishes, and is never used to check answers.</li>
          <li>You can send up to 5 questions a day, with 5 waiting for review at a time.</li>
        </ul>
      </div>

      <form onSubmit={submit} className="card-neo p-5 sm:p-6 bg-[var(--bg-secondary)] space-y-5">
        {msg && <Notice kind={msg.kind} text={msg.text} />}

        <div className="space-y-1">
          <label className={labelCls}>Title (short, no spoilers)</label>
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="e.g. Ledgers & Lakshmi" className={`${inputCls} font-semibold`} />
        </div>

        <div className="space-y-1">
          <label className={labelCls}>Question</label>
          <textarea rows={4} value={questionText} onChange={(e) => setQuestionText(e.target.value)} maxLength={2000} placeholder="Write the full question here…" className={inputCls} />
        </div>

        <ImageField
          question="Does the question have an image?"
          help="JPG, PNG or WebP. Large pictures are resized automatically. It shows right under the question."
          enabled={hasImage}
          onToggle={setHasImage}
          url={imageUrl}
          uploading={uploadingImage}
          onPick={pickImage('question')}
        />

        <MediaField
          question="Does the question have video or audio?"
          help="It shows right under the question."
          value={media}
          onChange={setMedia}
          endpoint="/api/contribute/media"
        />

        <div className="space-y-3">
          <label className={labelCls}>Hints (pick any mix, at least one)</label>
          <div className="flex gap-2 flex-wrap">
            {TIERS.map((t) => (
              <button
                type="button"
                key={t.tier}
                onClick={() => setHintOn((prev) => ({ ...prev, [t.tier]: !prev[t.tier] }))}
                className={`px-3.5 py-1.5 rounded-xl border-[2px] border-[var(--ink)] text-xs font-black transition-all ${
                  hintOn[t.tier] ? 'bg-[var(--yellow)] text-[#1b1712] shadow-[2px_2px_0_var(--ink)]' : 'bg-[var(--paper)] text-[var(--text-secondary)]'
                }`}
              >
                {t.label} ({t.pts}★)
              </button>
            ))}
          </div>
          {TIERS.filter((t) => hintOn[t.tier]).map((t) => (
            <div key={t.tier} className="space-y-1">
              <label className={labelCls}>{t.label} hint</label>
              <input
                type="text"
                value={hintText[t.tier]}
                onChange={(e) => setHintText((prev) => ({ ...prev, [t.tier]: e.target.value }))}
                maxLength={1000}
                placeholder={t.help}
                className={inputCls}
              />
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <label className={labelCls}>Number of answers (1 - 5)</label>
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
            <div key={i} className="p-3 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--paper)] space-y-2.5">
              <div className={partCount > 1 ? 'grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-3' : ''}>
                {partCount > 1 && (
                  <div className="space-y-1">
                    <label className={labelCls}>Label</label>
                    <input type="text" value={p.label} onChange={(e) => updatePart(i, { label: e.target.value })} maxLength={20} placeholder={DEFAULT_LABELS[i]} className={`${inputCls} font-black`} />
                  </div>
                )}
                <div className="space-y-1">
                  <label className={labelCls}>{partCount > 1 ? `Answer for ${p.label.trim() || DEFAULT_LABELS[i]}` : 'Answer'}</label>
                  <input type="text" value={p.answer} onChange={(e) => updatePart(i, { answer: e.target.value })} maxLength={300} placeholder="The main, correct answer" className={`${inputCls} font-semibold`} />
                </div>
              </div>
              <div className="space-y-1">
                <label className={labelCls}>Other accepted answers (optional, one per line)</label>
                <textarea rows={2} value={p.alternatives} onChange={(e) => updatePart(i, { alternatives: e.target.value })} placeholder="Other spellings, short forms, acronyms…" className={inputCls} />
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-1">
          <label className={labelCls}>Explanation (shown after a member finishes)</label>
          <textarea rows={3} value={explanation} onChange={(e) => setExplanation(e.target.value)} maxLength={1500} placeholder="The connect, the story, a source…" className={inputCls} />
        </div>

        <ImageField
          question="Does the answer have an image?"
          help="Members only see this after they finish the question."
          enabled={hasAnswerImage}
          onToggle={setHasAnswerImage}
          url={answerImageUrl}
          uploading={uploadingAnswerImage}
          onPick={pickImage('answer')}
        />

        <MediaField
          question="Does the answer have video or audio?"
          help="Members only see this after they finish the question."
          value={answerMedia}
          onChange={setAnswerMedia}
          endpoint="/api/contribute/media"
        />

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-neo btn-neo-primary text-xs !py-2.5 !px-5">
            <Send className="w-3.5 h-3.5" />
            <span>{saving ? 'Sending…' : 'Send for review'}</span>
          </button>
        </div>
      </form>

      <section className="space-y-3">
        <h2 className="text-lg font-black text-[var(--ink)]">My Contributions</h2>
        <div className="card-neo overflow-hidden bg-[var(--bg-secondary)]">
          {mine.length === 0 ? (
            <div className="p-8 text-center text-xs font-bold text-[var(--text-muted)]">You have not sent any questions yet.</div>
          ) : (
            <div className="divide-y-[2px] divide-[var(--ink)]">
              {mine.map((c) => {
                const st = STATUS[c.status];
                return (
                  <div key={c.id} className="px-4 sm:px-5 py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <span className="font-extrabold text-sm text-[var(--ink)] truncate">{c.title}</span>
                      <span className={`inline-flex items-center gap-1 text-[11px] font-black px-2.5 py-1 rounded-full border-[1.5px] border-[var(--ink)] text-[var(--ink)] ${st.cls}`}>
                        {st.icon}
                        {st.label}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono font-semibold text-[var(--text-secondary)]">
                      Sent {new Date(c.createdAt).toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' })}
                    </div>
                    {c.qmNote && (
                      <div className="text-xs font-medium text-[var(--text-secondary)]">
                        <span className="font-black text-[var(--ink)]">Quizmaster: </span>
                        {c.qmNote}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
