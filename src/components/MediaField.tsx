'use client';

import React, { useState } from 'react';
import { Film } from 'lucide-react';
import { uploadQuestionMedia } from '@/lib/clientMedia';
import { MEDIA_ACCEPT } from '@/lib/media';
import { MediaPlayer } from './MediaPlayer';

/** null = "No". An empty path = "Yes", but nothing has been uploaded yet. */
export type MediaValue = { path: string; url: string } | null;

export function toMedia(path?: string, url?: string): MediaValue {
  return path ? { path, url: url ?? '' } : null;
}

export function MediaField({
  question,
  help,
  value,
  onChange,
  endpoint,
}: {
  question: string;
  help: string;
  value: MediaValue;
  onChange: (v: MediaValue) => void;
  endpoint: string;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const before = value;
    setError('');
    setUploading(true);
    onChange({ path: '', url: '' }); // nothing can be saved while the new file is on its way
    try {
      onChange(await uploadQuestionMedia(file, endpoint));
    } catch (err) {
      onChange(before);
      setError(err instanceof Error ? err.message : 'Could not upload the file.');
    }
    setUploading(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <label className="text-xs font-black uppercase text-[var(--text-secondary)]">{question}</label>
        <div className="flex gap-1.5">
          {[false, true].map((v) => (
            <button
              type="button"
              key={String(v)}
              disabled={uploading}
              onClick={() => onChange(v ? value ?? { path: '', url: '' } : null)}
              className={`px-3.5 py-1.5 rounded-xl border-[2px] border-[var(--ink)] text-xs font-black transition-all ${
                Boolean(value) === v ? 'bg-[var(--yellow)] text-[#1b1712] shadow-[2px_2px_0_var(--ink)]' : 'bg-[var(--paper)] text-[var(--text-secondary)]'
              }`}
            >
              {v ? 'Yes' : 'No'}
            </button>
          ))}
        </div>
      </div>
      {value && (
        <div className="p-3 rounded-xl border-[2px] border-[var(--ink)] bg-[var(--bg-secondary)] space-y-2.5">
          {value.url && <MediaPlayer url={value.url} className="!max-h-52" />}
          <label className="btn-neo btn-neo-secondary text-xs !py-1.5 !px-3 inline-flex items-center gap-1.5 cursor-pointer">
            <Film className="w-3.5 h-3.5" />
            <span>{uploading ? 'Uploading…' : value.url ? 'Replace file' : 'Choose video / audio'}</span>
            <input type="file" accept={MEDIA_ACCEPT} className="hidden" disabled={uploading} onChange={pick} />
          </label>
          {error && <p className="text-[11px] font-bold text-[var(--red)]">{error}</p>}
          <p className="text-[11px] font-medium text-[var(--text-muted)]">MP4, WebM, MP3, M4A, WAV or OGG, up to 20 MB. {help}</p>
        </div>
      )}
    </div>
  );
}
