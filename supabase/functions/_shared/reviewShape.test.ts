const assertEquals = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };
const assert = (v: unknown) => { if (!v) throw new Error('assertion failed'); };
const assertThrows = (fn: () => unknown) => { try { fn(); } catch { return; } throw new Error('expected an error'); };
import { alertEmail, checkAttachment, cleanApproval, cleanMessage, clientView, isVisible, pickMonth, publishedText } from './reviewShape.ts';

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
  const v = JSON.stringify(clientView(post));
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
