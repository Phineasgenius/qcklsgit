// Video / audio rules shared by the browser and the server.

export const MAX_MEDIA_BYTES = 20 * 1024 * 1024;

export const MEDIA_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
};

export const MEDIA_ACCEPT = Object.keys(MEDIA_TYPES).map((e) => `.${e}`).join(',');

export function isAudio(url: string): boolean {
  return /\.(mp3|m4a|wav|ogg)$/i.test(url.split('?')[0]);
}
