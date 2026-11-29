/**
 * The client review link (public, no login). Every call carries the link's token; the "review"
 * Edge Function checks it. Attachments go through the Worker, which stores them for the client.
 */
const base = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

async function call(action, body) {
  const res = await fetch(`${base}/functions/v1/review/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: res.status });
  return data;
}

export const review = {
  view: (token) => call('view', { token }),
  chat: (token, postId) => call('chat', { token, post_id: postId }),
  react: (token, postId, { messageId, emoji, name }) => call('react', { token, post_id: postId, message_id: messageId, emoji, name }),
  approve: (token, postId, { name, message }) => call('approve', { token, post_id: postId, name, message }),
  message: (token, postId, { name, message, attachments }) => call('message', { token, post_id: postId, name, message, attachments }),
  async upload(token, postId, file) {
    const res = await fetch(`/api/review/upload?token=${encodeURIComponent(token)}&post=${encodeURIComponent(postId)}`, {
      method: 'POST',
      headers: { 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name) },
      body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || (res.status === 404 ? 'Uploads only work on the live site.' : 'Could not upload the file.'));
    return data;
  },
};

/** The reviewer's name, remembered on this device so they type it once. */
const NAME_KEY = 'mosscal-reviewer-name';
export function savedName() { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } }
export function saveName(name) { try { localStorage.setItem(NAME_KEY, name); } catch { /* private mode */ } }

/** A logo from settings: a stored file key or a full URL. */
export function logoSrc(value, mediaUrl) {
  const v = String(value || '');
  if (v.startsWith('u/')) return mediaUrl(v);
  if (/^https:\/\//.test(v)) return v;
  return null;
}

/** "Thu, Dec 4 · 10:00 AM" in the client's time zone. */
export function whenLabel(iso, timeZone) {
  if (!iso) return 'Date to be set';
  try {
    const d = new Date(iso);
    const day = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone });
    const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone });
    return `${day} · ${time}`;
  } catch { return new Date(iso).toLocaleString(); }
}

/** Platforms whose text differs from the first one (tabs only when there's something to compare). */
export function distinctVersions(versions = []) {
  const first = versions[0]?.text;
  return versions.some((v) => v.text !== first) ? versions : versions.slice(0, 1);
}
