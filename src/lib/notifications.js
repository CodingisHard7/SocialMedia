/**
 * The user's Notifications page: what clients did on their review links (messages, approvals)
 * and designs that finished or failed. Pure rules (tested).
 */
const short = (t, n = 140) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

export function postTitle(post) {
  if (!post) return 'a post';
  return short(post.topic || post.headline, 60) || 'a post';
}

/** messages: review_messages rows by clients (with `posts` joined); runs: finished design runs. */
export function buildNotifications({ messages = [], runs = [], published = [] } = {}) {
  const out = [];
  for (const m of messages) {
    if (m.author !== 'client' || !m.post_id) continue;
    const title = postTitle(m.posts);
    const approve = m.kind === 'approve';
    out.push({
      id: `m:${m.id}`, at: m.created_at, kind: approve ? 'approve' : 'message', client_id: m.client_id, post_id: m.post_id,
      title: approve ? `${m.name} approved ${title}` : `${m.name} on ${title}`,
      text: approve ? short(m.message) : short(m.message) || (m.attachments?.length ? 'Sent a photo' : ''),
      media: m.posts?.media?.[0]?.key || null,
    });
  }
  for (const r of runs) {
    if (!r.post_id || !['ready', 'failed'].includes(r.status)) continue;
    const title = postTitle(r.posts);
    out.push({
      id: `d:${r.id}`, at: r.updated_at, kind: r.status === 'ready' ? 'design_ready' : 'design_failed', client_id: r.client_id, post_id: r.post_id,
      title: r.status === 'ready' ? `Design ready: ${title}` : `Design didn't finish: ${title}`,
      text: r.status === 'failed' ? short(r.error) : '',
      media: r.status === 'ready' ? r.png_key || null : null,
    });
  }
  for (const p of published) {
    const title = postTitle(p);
    const ok = p.publish_status === 'posted';
    out.push({
      id: `p:${p.id}:${p.publish_status}`, at: ok ? p.published_at || p.updated_at : p.updated_at, kind: ok ? 'posted' : 'post_failed', client_id: p.client_id, post_id: p.id,
      title: ok ? `Posted: ${title}` : p.publish_status === 'partial' ? `Partly posted: ${title}` : `Didn't post: ${title}`,
      text: ok ? '' : short(p.publish_error),
      media: p.media?.[0]?.key || null,
    });
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export const notificationHref = (n) => `/clients/${n.client_id}?post=${n.post_id}`;

export const unreadSince = (list, seenAt) => {
  const t = seenAt ? Date.parse(seenAt) : 0;
  return list.filter((n) => Date.parse(n.at) > t).length;
};

/** Grouped by client, the client with the newest notification first. */
export function groupByClient(list, clients = []) {
  const names = new Map(clients.map((c) => [c.id, c.name]));
  const groups = new Map();
  for (const n of list) {
    if (!groups.has(n.client_id)) groups.set(n.client_id, { client_id: n.client_id, name: names.get(n.client_id) || 'Client', items: [] });
    groups.get(n.client_id).items.push(n);
  }
  return [...groups.values()];
}
