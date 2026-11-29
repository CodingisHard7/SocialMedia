const assertEquals = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };
const assert = (v: unknown) => { if (!v) throw new Error('assertion failed'); };
const assertThrows = (fn: () => unknown) => { try { fn(); } catch { return; } throw new Error('expected an error'); };
import { alertEmail, reviewerEmails, newSinceNotify, clientUpdateEmail, checkAttachment, cleanApproval, cleanMessage, clientView, isVisible, pickMonth, publishedText, toggleReaction, updatesFor } from './reviewShape.ts';

const post = {
  id: 'p1', client_status: 'awaiting_review', is_placeholder: false, platforms: ['instagram', 'linkedin'], caption: 'Main caption',
  same_caption: false, caption_overrides: { linkedin: 'LinkedIn caption' }, hashtags: ['#pizza'], link_url: 'https://joes.com',
  media: [{ key: 'u/a/c/b/1.png', mime: 'image/png' }], topic: 'INTERNAL', notes: 'SECRET', visual_notes: 'ART', version: 3,
};

Deno.test('only shared, real posts are visible', () => {
  assert(isVisible(post));
  assert(!isVisible({ ...post, client_status: 'not_shared' }));
  assert(!isVisible({ ...post, is_placeholder: true }));
});

Deno.test('each platform gets its own published text', () => {
  assertEquals(publishedText(post, 'instagram'), 'Main caption\n\n#pizza');
  assertEquals(publishedText(post, 'linkedin'), 'LinkedIn caption\n\nhttps://joes.com\n\n#pizza');
  assertEquals(publishedText({ ...post, same_caption: true }, 'linkedin'), 'Main caption\n\nhttps://joes.com\n\n#pizza');
});

Deno.test('the client view leaves out internal fields', () => {
  const v = JSON.stringify(clientView(post, { count: 2 }));
  assert(!v.includes('INTERNAL') && !v.includes('SECRET') && !v.includes('ART'));
});

Deno.test('approval after changes is flagged', () => {
  const v = clientView({ ...post, client_status: 'approved', review_approved_version: 2, review_approved_name: 'Ana' });
  assertEquals(v.approved?.changed_since, true);
});

Deno.test('approvals and messages need a name; messages need content', () => {
  assertThrows(() => cleanApproval({ name: ' ' }));
  assertEquals(cleanApproval({ name: '  Ana   Lopez ' }).name, 'Ana Lopez');
  assertThrows(() => cleanMessage({ name: 'Ana', message: ' ' }));
  assertEquals(cleanMessage({ name: 'Ana', attachments: [{ key: 'k', mime: 'image/png' }, { key: 'x', mime: 'text/html' }] }).attachments.length, 1);
});

Deno.test('attachments are checked', () => {
  assertEquals(checkAttachment('image/jpeg', 1000), 'jpg');
  assertThrows(() => checkAttachment('application/pdf', 1000));
  assertThrows(() => checkAttachment('image/png', 20 * 1048576));
});

Deno.test('opens this month or the next one with posts', () => {
  assertEquals(pickMonth(['2026-10', '2026-12'], undefined, new Date('2026-11-28')), '2026-12');
  assertEquals(pickMonth(['2026-10'], undefined, new Date('2026-11-28')), '2026-10');
  assertEquals(pickMonth(['2026-10', '2026-12'], '2026-10'), '2026-10');
});

Deno.test('alert emails escape what the client wrote', () => {
  const e = alertEmail({ clientName: "Joe's", who: 'Ana', kind: 'message', when: 'Dec 4', message: '<b>hi</b>', postTitle: 'Fold it', url: 'https://x' });
  assert(e.html.includes('&lt;b&gt;hi&lt;/b&gt;'));
  assertEquals(e.subject, "Joe's: Ana sent a message about a post (Dec 4)");
});

Deno.test('reactions: one per person, toggling off', () => {
  let r = toggleReaction([], { emoji: '❤️', by: 'client', name: 'Ana' });
  r = toggleReaction(r, { emoji: '👍', by: 'team', name: 'Ilan' });
  assertEquals(r.length, 2);
  r = toggleReaction(r, { emoji: '👍', by: 'client', name: 'ana' });
  assertEquals(r.filter((x: any) => x.by === 'client')[0].emoji, '👍');
  r = toggleReaction(r, { emoji: '👍', by: 'client', name: 'Ana' });
  assertEquals(r.length, 1);
  assertThrows(() => toggleReaction([], { emoji: '💩', by: 'client', name: 'x' }));
});

Deno.test('updates: new posts, replies and changes since approval, newest first', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');
  const posts = [{ id: 'a', review_shared_at: '2026-11-20T10:00:00Z' }, { id: 'b', client_status: 'approved', review_approved_version: 2, version: 3, updated_at: '2026-11-27T10:00:00Z' }];
  const msgs = [{ id: 'm', post_id: 'a', author: 'team', name: 'Ilan', message: 'Updated!', created_at: '2026-11-25T10:00:00Z' }, { id: 'c', post_id: 'a', author: 'client', message: 'hi', created_at: '2026-11-26T10:00:00Z' }];
  const u = updatesFor(posts, msgs, 'Biz', now - 30 * 86400_000);
  assertEquals(u.map((x: any) => x.kind), ['updated', 'reply', 'new_post']);
});

Deno.test('reviewers with an email get the update', () => {
  const rules = { client_contacts: [{ name: 'Ana Ruiz', email: 'Ana@Joes.com' }, { name: 'Bo', email: '' }, { name: 'Cy', email: 'bad' }, { name: 'Dup', email: 'ana@joes.com' }, { name: 'Di', email: 'di@x.co' }] };
  assertEquals(reviewerEmails(rules), [{ name: 'Ana Ruiz', email: 'ana@joes.com' }, { name: 'Di', email: 'di@x.co' }]);
  assertEquals(reviewerEmails(null), []);
});

Deno.test('notify email says who published and links the post', () => {
  const m = clientUpdateEmail({ business: 'Sarah Social Co.', clientName: "Joe's Pizza", when: 'Dec 4', url: 'https://x/review/t?post=p1' });
  assertEquals(m.subject, 'Sarah Social Co. published an update');
  assert(m.html.includes('href="https://x/review/t?post=p1"'));
  assert(m.html.includes('Joe&#39;s Pizza') || m.html.includes("Joe's Pizza"));
  assertEquals(clientUpdateEmail({ business: '', clientName: 'A', when: '', url: 'u' }).subject, 'Your social media team published an update');
  assert(clientUpdateEmail({ business: 'B', clientName: 'A', when: '', url: 'u', name: 'Ana Ruiz' }).text.startsWith('Hi Ana,'));
});

Deno.test('notify only when something is new', () => {
  const p = { version: 4, review_notified_at: '2026-12-01T10:00:00Z', review_notified_version: 4, review_shared_at: '2026-11-30T10:00:00Z' };
  assert(newSinceNotify({ version: 4 }));
  assert(!newSinceNotify(p));
  assert(!newSinceNotify(p, [{ created_at: '2026-12-01T09:00:00Z' }]));
  assert(newSinceNotify(p, [{ created_at: '2026-12-01T11:00:00Z' }]));
  assert(newSinceNotify({ ...p, version: 5 }));
  assert(newSinceNotify({ ...p, review_shared_at: '2026-12-02T10:00:00Z' }));
});
