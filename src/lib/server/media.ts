import { randomUUID } from 'crypto';
import { db } from './db';
import { MAX_MEDIA_BYTES, MEDIA_TYPES } from '@/lib/media';

export const MEDIA_BUCKET = 'question-media';
export const MEDIA_PATH_RE = /^[a-f0-9-]{36}\.(mp4|webm|mp3|m4a|wav|ogg)$/;

export function mediaUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  return db().storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Best effort: a leftover file is harmless, so failures are only logged. */
export async function removeMedia(path: string | null | undefined): Promise<void> {
  if (!path) return;
  try {
    const { error } = await db().storage.from(MEDIA_BUCKET).remove([path]);
    if (error) console.error('[remove media]', error);
  } catch (err) {
    console.error('[remove media]', err);
  }
}

/**
 * A one-time upload link, so the browser can send the file straight to storage
 * (it is too big to pass through our own server). The bucket enforces type and size.
 */
export async function createMediaUpload(
  type: unknown,
  size: unknown
): Promise<{ path: string; uploadUrl: string; url: string } | { error: string }> {
  const ext = Object.keys(MEDIA_TYPES).find((e) => MEDIA_TYPES[e] === type);
  if (!ext) return { error: 'Only MP4 or WebM video, and MP3, M4A, WAV or OGG audio are allowed.' };
  if (typeof size !== 'number' || size <= 0 || size > MAX_MEDIA_BYTES) return { error: 'The file is too large (20 MB maximum).' };

  const path = `${randomUUID()}.${ext}`;
  const { data, error } = await db().storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
  if (error) throw error;
  return { path, uploadUrl: data.signedUrl, url: mediaUrl(path)! };
}
