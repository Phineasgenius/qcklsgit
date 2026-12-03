import { randomUUID } from 'crypto';
import { db } from './db';

export const IMAGE_BUCKET = 'question-images';
/** Files are named <uuid>.<ext> by the upload route; anything else is rejected. */
export const IMAGE_PATH_RE = /^[a-f0-9-]{36}\.(jpg|png|webp)$/;

export function imageUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  return db().storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Best effort: a leftover file is harmless, so failures are only logged. */
export async function removeImage(path: string | null | undefined): Promise<void> {
  if (!path) return;
  try {
    const { error } = await db().storage.from(IMAGE_BUCKET).remove([path]);
    if (error) console.error('[remove image]', error);
  } catch (err) {
    console.error('[remove image]', err);
  }
}

// ---------------------------------------------------------------------------
// Validate and store an uploaded picture (used by the Quizmaster and member upload routes)
// ---------------------------------------------------------------------------
const MAX_BYTES = 4 * 1024 * 1024;
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** The first bytes of the file must really be the type it claims to be. */
function looksLike(type: string, b: Buffer): boolean {
  if (type === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (type === 'image/png') return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  if (type === 'image/webp') return b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP';
  return false;
}

export async function storeImage(file: unknown): Promise<{ path: string; url: string | undefined } | { error: string }> {
  if (!(file instanceof File)) return { error: 'Please choose an image file.' };
  const ext = EXT[file.type];
  if (!ext) return { error: 'Only JPG, PNG or WebP images are allowed.' };
  if (file.size > MAX_BYTES) return { error: 'The image is too large (4 MB maximum).' };

  const buf = Buffer.from(await file.arrayBuffer());
  if (!looksLike(file.type, buf)) return { error: 'This file is not a valid image.' };

  const path = `${randomUUID()}.${ext}`;
  const { error } = await db().storage.from(IMAGE_BUCKET).upload(path, buf, {
    contentType: file.type,
    cacheControl: '31536000',
  });
  if (error) throw error;
  return { path, url: imageUrl(path) };
}
