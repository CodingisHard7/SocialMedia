import { requireSupabase } from '@/api/supabaseClient';

export const isVideo = (m) => String(m?.mime || '').startsWith('video/');
export const mediaUrl = (key) => `/media/${key.split('/').map(encodeURIComponent).join('/')}`;
export const ACCEPT = 'image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm';

export async function token() {
  const { data } = await requireSupabase().auth.getSession();
  if (!data.session) throw new Error('Please sign in again.');
  return data.session.access_token;
}

export async function readError(res) {
  const body = await res.json().catch(() => null);
  if (res.status === 404 && !body) return 'Uploads only work on the live site, not in local preview.';
  return body?.error || `Upload failed (${res.status}).`;
}

/** Upload one file for a client. Returns { key, mime, name, size }. */
export async function uploadMedia(clientId, file) {
  const res = await fetch(`/api/media?client=${encodeURIComponent(clientId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name) },
    body: file,
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

/** Upload one of the user's own images (their business logo), not tied to a client. */
export async function uploadAccountImage(file) {
  const res = await fetch('/api/media?scope=account', {
    method: 'POST',
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name) },
    body: file,
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

/** Upload a font file. Browsers often don't know a font's type, so it comes from the extension. */
export async function uploadFont(clientId, file) {
  const ext = String(file.name).split('.').pop().toLowerCase();
  const type = { woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf' }[ext];
  if (!type) throw new Error('Use a WOFF2, WOFF, TTF or OTF font file.');
  const res = await fetch(`/api/media?client=${encodeURIComponent(clientId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': type, 'X-File-Name': encodeURIComponent(file.name) },
    body: file,
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

export async function deleteMedia(key) {
  const res = await fetch(`/api/media?key=${encodeURIComponent(key)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${await token()}` } });
  if (!res.ok) throw new Error(await readError(res));
}
