/**
 * Client review link: pure rules (tested). What the public page may see is decided here, field by
 * field: the post's content as it will be published. No topic, notes, art direction or anything else
 * internal: the page is open to anyone holding the link.
 */
// deno-lint-ignore-file no-explicit-any

export const SHARED_STATUSES = ['awaiting_review', 'changes_requested', 'resent', 'approved'];
export const IMAGE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
export const VIDEO_TYPES: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
export const MAX_CHAT_IMAGE = 15 * 1048576;
export const MAX_CHAT_VIDEO = 100 * 1048576;
export const REACTIONS = ['❤️', '👍', '👎', '😂', '‼️', '❓'];

/** Is this post on the client's page? Sent for review, and not a placeholder. */
export const isVisible = (post: any) => SHARED_STATUSES.includes(post?.client_status) && !post?.is_placeholder;

/** The caption, hashtags and link exactly as a platform will publish them. */
export function publishedText(post: any, platform: string) {
  const own = !post.same_caption && String(post.caption_overrides?.[platform] || '').trim();
  const caption = own || post.caption || '';
  const tags = (post.hashtags || []).join(' ');
  return [caption.trim(), post.link_url && platform !== 'instagram' ? post.link_url : '', tags].filter(Boolean).join('\n\n');
}

/** A chat message as the client sees it. Team names carry the business name. */
export function messageView(m: any, business: string) {
  if (m.kind === 'approve') return { id: m.id, at: m.created_at, from: 'system', text: `${m.name} approved this post`, note: m.message || '' };
  if (m.kind === 'reopen') return { id: m.id, at: m.created_at, from: 'system', text: `${m.name} reopened this post for changes`, note: '' };
  return {
    id: m.id, at: m.created_at, from: m.author === 'team' ? 'team' : 'client',
    name: m.author === 'team' && business ? `${m.name || 'Team'} · ${business}` : m.name,
    text: m.message || '',
    reactions: (m.reactions || []).map((r: any) => ({ emoji: r.emoji, by: r.by, name: r.name })),
    attachments: (m.attachments || []).map((a: any) => ({ key: a.key, type: String(a.mime || '').startsWith('video/') ? 'video' : 'image', name: a.name || '' })),
  };
}

/** The post as the client sees it (its chat is loaded separately, when the post is opened). */
export function clientView(post: any, stats: { count?: number; last?: string | null } = {}) {
  const media = (post.media || []).filter((m: any) => m?.key);
  const approvedOld = post.client_status === 'approved' && post.review_approved_version && post.version > post.review_approved_version;
  return {
    id: post.id,
    scheduled_for: post.scheduled_for,
    format: post.format,
    platforms: post.platforms || [],
    versions: (post.platforms?.length ? post.platforms : ['instagram']).map((p: string) => ({ platform: p, text: publishedText(post, p) })),
    media: media.map((m: any) => ({ key: m.key, type: String(m.mime || '').startsWith('video/') ? 'video' : 'image' })),
    status: post.client_status === 'approved' ? 'approved' : 'awaiting_review',
    approved: post.client_status === 'approved'
      ? { name: post.review_approved_name, at: post.review_approved_at, changed_since: Boolean(approvedOld) }
      : null,
    message_count: stats.count || 0,
    last_message_at: stats.last || null,
  };
}

/** One reaction per person: the same emoji again removes it, another replaces it. */
export function toggleReaction(list: any[] = [], r: { emoji: string; by: string; name: string }) {
  if (!REACTIONS.includes(r.emoji)) throw new Error('Unknown reaction');
  const same = (x: any) => x.by === r.by && String(x.name).toLowerCase() === String(r.name).toLowerCase();
  const mine = list.find(same);
  const rest = list.filter((x) => !same(x));
  return mine?.emoji === r.emoji ? rest : [...rest, { emoji: r.emoji, by: r.by, name: r.name }];
}

/**
 * The client's "Updates": what happened on their link lately, newest first. New posts to review,
 * replies from the team, posts reopened, and approved posts that changed since.
 */
export function updatesFor(posts: any[], messages: any[], business: string, since = Date.now() - 60 * 86400_000) {
  const byId = new Map(posts.map((p) => [p.id, p]));
  const out: any[] = [];
  for (const p of posts) {
    if (p.review_shared_at && Date.parse(p.review_shared_at) > since) out.push({ id: `new:${p.id}`, at: p.review_shared_at, kind: 'new_post', post_id: p.id, text: 'New post to review' });
    if (p.client_status === 'approved' && p.review_approved_version && p.version > p.review_approved_version && p.updated_at) {
      out.push({ id: `upd:${p.id}:${p.version}`, at: p.updated_at, kind: 'updated', post_id: p.id, text: 'Updated since you approved it' });
    }
  }
  for (const m of messages) {
    if (!byId.has(m.post_id) || Date.parse(m.created_at) <= since) continue;
    if (m.author === 'team') out.push({ id: `msg:${m.id}`, at: m.created_at, kind: 'reply', post_id: m.post_id, text: `${m.name || business || 'Your team'} replied: ${String(m.message || '(a photo)').slice(0, 140)}` });
    if (m.kind === 'reopen') out.push({ id: `msg:${m.id}`, at: m.created_at, kind: 'reopen', post_id: m.post_id, text: 'Reopened for changes' });
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 60);
}

const clean = (v: unknown, max: number) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, max);
const cleanName = (v: unknown) => clean(v, 80).replace(/\s+/g, ' ');

/** Validate an approval. */
export function cleanApproval(input: any = {}) {
  const name = cleanName(input.name);
  if (name.length < 2) throw new Error('Please add your name.');
  return { name, message: clean(input.message, 2000) };
}

/** Validate a chat message: text and/or up to 4 attachments the link uploaded (keys checked by the caller). */
export function cleanMessage(input: any = {}) {
  const name = cleanName(input.name);
  if (name.length < 2) throw new Error('Please add your name.');
  const message = clean(input.message, 4000);
  const attachments = (Array.isArray(input.attachments) ? input.attachments : []).slice(0, 4)
    .map((a: any) => ({ key: String(a?.key || ''), mime: String(a?.mime || ''), name: clean(a?.name, 120) }))
    .filter((a: any) => a.key && (IMAGE_TYPES[a.mime] || VIDEO_TYPES[a.mime]));
  if (!message && !attachments.length) throw new Error('Write a message or add a photo.');
  return { name, message, attachments };
}

/** Check a file the client wants to attach. Returns its extension. */
export function checkAttachment(mime: string, bytes: number) {
  const ext = IMAGE_TYPES[mime] || VIDEO_TYPES[mime];
  if (!ext) throw new Error('You can send photos (JPG, PNG, WebP) or videos (MP4, MOV, WebM).');
  const max = VIDEO_TYPES[mime] ? MAX_CHAT_VIDEO : MAX_CHAT_IMAGE;
  if (!Number.isFinite(bytes) || bytes <= 0) throw new Error('The file is empty.');
  if (bytes > max) throw new Error(VIDEO_TYPES[mime] ? 'Videos can be up to 100 MB.' : 'Photos can be up to 15 MB.');
  return ext;
}

/** The month to open: the one asked for, else the first one from now on, else the latest. */
export function pickMonth(months: string[], wanted: string | undefined, now = new Date()) {
  if (wanted && months.includes(wanted)) return wanted;
  const current = now.toISOString().slice(0, 7);
  return months.find((m) => m >= current) || months[months.length - 1] || null;
}

const escapeHtml = (t: string) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The email the user gets when a client approves or writes. */
export function alertEmail(o: { clientName: string; who: string; kind: 'approve' | 'message'; when: string; message: string; postTitle: string; url: string }) {
  const verb = o.kind === 'approve' ? 'approved' : 'sent a message about';
  const subject = `${o.clientName}: ${o.who} ${verb} a post${o.when ? ` (${o.when})` : ''}`;
  const quote = o.message ? `<blockquote style="margin:16px 0;padding:8px 14px;border-left:3px solid #1B7069;color:#333">${escapeHtml(o.message).replace(/\n/g, '<br>')}</blockquote>` : '';
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#1d2433;max-width:520px">
<p><strong>${escapeHtml(o.who)}</strong> ${verb} <strong>${escapeHtml(o.postTitle)}</strong>${o.when ? ` for ${escapeHtml(o.when)}` : ''} on ${escapeHtml(o.clientName)}'s review link.</p>
${quote}
<p><a href="${escapeHtml(o.url)}" style="display:inline-block;background:#1B7069;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px">Open the calendar</a></p>
<p style="color:#888;font-size:12px">You can turn these emails off in Settings.</p></div>`;
  const text = `${o.who} ${verb} ${o.postTitle}${o.when ? ` for ${o.when}` : ''} on ${o.clientName}'s review link.${o.message ? `\n\n"${o.message}"` : ''}\n\nOpen the calendar: ${o.url}`;
  return { subject, html, text };
}

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;
/** The client's reviewers (Posting rules → Reviewers) who have a valid email: one per address, at most 10. */
export function reviewerEmails(rules: any): { name: string; email: string }[] {
  const seen = new Set<string>();
  const out: { name: string; email: string }[] = [];
  for (const c of Array.isArray(rules?.client_contacts) ? rules.client_contacts : []) {
    const email = String(c?.email || '').trim().toLowerCase();
    if (email.length > 254 || !EMAIL_RE.test(email) || seen.has(email)) continue;
    seen.add(email);
    out.push({ name: String(c?.name || '').trim().slice(0, 80), email });
  }
  return out.slice(0, 10);
}

/** The email a client gets when the user presses "Notify client" on a post. */
export function clientUpdateEmail(o: { business: string; clientName: string; when: string; url: string; color?: string | null; name?: string }) {
  const who = o.business || 'Your social media team';
  const color = /^#[0-9a-f]{6}$/i.test(o.color || '') ? o.color : '#1B7069';
  const subject = `${who} published an update`;
  const about = `a post${o.when ? ` for ${o.when}` : ''} on ${o.clientName}'s content calendar`;
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#1d2433;max-width:520px">
<p style="font-size:18px;font-weight:600;margin:0 0 8px">${escapeHtml(who)} published an update</p>
${o.name ? `<p style="margin:0 0 8px">Hi ${escapeHtml(o.name.split(' ')[0])},</p>` : ''}
<p style="margin:0 0 20px">There's an update on ${escapeHtml(about)}. Take a look, and approve it or send a message.</p>
<p><a href="${escapeHtml(o.url)}" style="display:inline-block;background:${color};color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Open the post</a></p>
<p style="color:#888;font-size:12px">Sent by ${escapeHtml(who)} through Mosscal.</p></div>`;
  const text = `${o.name ? `Hi ${o.name.split(' ')[0]},\n\n` : ''}${who} published an update on ${about}.\n\nOpen the post: ${o.url}`;
  return { subject, html, text };
}

/**
 * Is there anything new to tell the client since the last "Notify client" email? A saved change
 * (the post's version went up), a message from the user, or the post was (re)sent for review.
 * The first email is always allowed.
 */
export function newSinceNotify(post: any, teamMessages: { created_at: string }[] = []) {
  if (!post.review_notified_at) return true;
  const at = Date.parse(post.review_notified_at);
  if (post.review_notified_version == null || post.version > post.review_notified_version) return true;
  if (post.review_shared_at && Date.parse(post.review_shared_at) > at) return true;
  return teamMessages.some((m) => Date.parse(m.created_at) > at);
}
