/** The client review link, on the user's side: link addresses, post states and what to send. */

/** A random, unguessable link address (32 characters, about 192 bits). */
export function newReviewToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const reviewUrl = (token, origin = window.location.origin) => `${origin}/review/${token}`;

/** Where a post stands with the client: shown on calendar cards and in the editor. */
export function reviewState(post) {
  const status = post?.client_status || 'not_shared';
  if (status === 'approved') {
    const edited = post.review_approved_version && post.version > post.review_approved_version;
    return { key: 'approved', label: edited ? 'Approved · edited since' : 'Approved', edited: Boolean(edited) };
  }
  if (status === 'not_shared') return { key: 'not_shared', label: 'Not sent' };
  return { key: 'waiting', label: 'With client' };
}

/** Posts that can go on the review link now: real posts not on it yet. */
export const sendable = (posts = []) => posts.filter((p) => !p.is_placeholder && (p.client_status || 'not_shared') === 'not_shared');

/** Counts for the review panel. */
export function reviewCounts(posts = []) {
  const c = { toSend: 0, waiting: 0, approved: 0, unseen: 0 };
  for (const p of posts) {
    const s = reviewState(p).key;
    if (s === 'approved') c.approved += 1;
    else if (s === 'waiting') c.waiting += 1;
    else if (!p.is_placeholder) c.toSend += 1;
    c.unseen += p.review_unseen || 0;
  }
  return c;
}

/** A ready-to-send message for the client, for email or text. */
export function inviteText({ clientName, url, business }) {
  return `Hi! Your posts for ${clientName} are ready for review. Approve them or leave comments here:\n${url}\n\nThanks!${business ? `\n${business}` : ''}`;
}

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;
/** "a@b.com, c@d.com" → the valid addresses (lower-case, no repeats, at most 5), plus any that look wrong. */
export function parseEmails(text) {
  const parts = String(text || '').split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
  const good = [...new Set(parts.filter((e) => e.length <= 254 && EMAIL_RE.test(e)))];
  return { emails: good.slice(0, 5), invalid: parts.filter((e) => !EMAIL_RE.test(e)), tooMany: good.length > 5 };
}
