// Browser-side upload for video / audio: ask our server for a one-time link, then send the file to storage.
import { apiFetch } from './api';
import { MAX_MEDIA_BYTES, MEDIA_TYPES } from './media';

export async function uploadQuestionMedia(file: File, endpoint: string): Promise<{ path: string; url: string }> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const type = MEDIA_TYPES[ext];
  if (!type) throw new Error('Please choose an MP4 or WebM video, or an MP3, M4A, WAV or OGG audio file.');
  if (file.size > MAX_MEDIA_BYTES) throw new Error('The file is too large (20 MB maximum). Trim or compress it first.');

  const res = await apiFetch<{ path?: string; uploadUrl?: string; url?: string }>(endpoint, {
    method: 'POST',
    body: { type, size: file.size },
  });
  const { path, uploadUrl, url, error } = res.data;
  if (!res.ok || !path || !uploadUrl || !url) throw new Error(error ?? 'Could not start the upload.');

  const fd = new FormData();
  fd.append('cacheControl', '31536000');
  fd.append('', new File([file], path, { type }));
  const put = await fetch(uploadUrl, { method: 'PUT', body: fd }).catch(() => null);
  if (!put?.ok) throw new Error('Could not upload the file. Please try again.');
  return { path, url };
}
