import React from 'react';
import { isAudio } from '@/lib/media';

export function MediaPlayer({ url, className = '' }: { url: string; className?: string }) {
  if (isAudio(url)) return <audio controls preload="metadata" src={url} className={`w-full ${className}`} />;
  return (
    <video
      controls
      playsInline
      preload="metadata"
      src={url}
      className={`w-full max-h-[460px] rounded-xl border-[2px] border-[var(--ink)] bg-black ${className}`}
    />
  );
}
