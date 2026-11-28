/** AI post design in the browser: starting runs, and shrinking example posts before upload. */
import { readError, token } from '@/lib/media';

export const DESIGN_CREDITS = 20;
export const STYLE_CREDITS = 5;
export const EDIT_CREDITS = 3;
export const MAX_EXAMPLES = 8;

/** Start a design ({ kind: 'design', clientId, postId }) or style guide ({ kind: 'style', clientId }) run. */
export async function startDesign({ kind = 'design', clientId, postId, newPhoto = false, parentId, instruction, html, photoKey, photoMode }) {
  const res = await fetch('/api/design', {
    method: 'POST',
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, client_id: clientId, post_id: postId, new_photo: newPhoto, parent_id: parentId, instruction, html, photo_key: photoKey, photo_mode: photoMode }),
  });
  if (!res.ok) throw new Error(res.status === 404 ? 'Design only works on the live site, not in local preview.' : await readError(res));
  return (await res.json()).run;
}

/** Fields the design reads from the saved post. If these changed, save before designing. */
export const DESIGN_FIELDS = ['topic', 'headline', 'caption', 'visual_notes', 'post_type'];
export function unsavedForDesign(post, form) {
  const photos = (m) => (m || []).filter((x) => String(x.mime).startsWith('image/') && !x.design).map((x) => x.key).join(',');
  return DESIGN_FIELDS.some((k) => (post[k] || '') !== (form[k] || '')) || photos(post.media) !== photos(form.media);
}

/** Put a design first in the post's images, replacing an earlier design. */
export function withDesign(media, run) {
  const item = { key: run.png_key, mime: 'image/png', name: 'AI design.png', design: true };
  return [item, ...(media || []).filter((m) => !m.design && !String(m.mime).startsWith('video/'))].slice(0, 10);
}

/** An example post resized to 1080px wide JPEG, so uploads are small and the AI sees enough detail. */
export async function shrinkImage(file, maxWidth = 1080) {
  if (typeof createImageBitmap !== 'function') return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
  if (!blob) return file;
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
}

/**
 * What the calendar shows per post: "running" while a design is being made, "ready" when the newest
 * design isn't on the post yet. Runs are newest first.
 */
export function designStates(runs, posts) {
  const latest = new Map();
  for (const r of runs || []) if (r.post_id && !latest.has(r.post_id)) latest.set(r.post_id, r);
  const out = {};
  for (const p of posts || []) {
    const r = latest.get(p.id);
    if (!r) continue;
    if (r.status === 'running') out[p.id] = 'running';
    else if (r.status === 'ready' && r.png_key && !(p.media || []).some((m) => m.key === r.png_key)) out[p.id] = 'ready';
  }
  return out;
}

/** Finished versions of a post's design (new designs and chat edits), oldest first, numbered 1, 2, 3… */
export function designVersions(runs) {
  const list = (runs || []).filter((r) => r.status === 'ready' && r.png_key).slice().sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  return { list, number: new Map(list.map((r, i) => [r.id, i + 1])) };
}

/**
 * The chat for one version: the edits that led to it (following each version back to the design it
 * came from), plus requests on this version that made no new version or are still running.
 * Hand edits along the way show as notes. Oldest first.
 */
export function editThread(runs, versionId) {
  const byId = new Map((runs || []).map((r) => [r.id, r]));
  const chain = [];
  for (let r = byId.get(versionId), n = 0; r && n < 50; r = byId.get(r.parent_id), n += 1) {
    if (r.kind === 'edit' || r.kind === 'manual') chain.push(r);
  }
  const here = (runs || []).filter((r) => r.parent_id === versionId && (r.kind === 'edit' || r.kind === 'manual') && (r.status === 'running' || !r.png_key));
  return [...chain, ...here].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}
