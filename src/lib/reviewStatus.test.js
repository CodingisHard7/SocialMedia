import { describe, expect, it } from 'vitest';
import { newReviewToken, reviewCounts, reviewState, sendable } from './reviewStatus';

describe('review status', () => {
  it('makes url-safe tokens the database accepts', () => {
    const t = newReviewToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(newReviewToken()).not.toBe(t);
  });
  it('knows where each post stands', () => {
    expect(reviewState({ client_status: 'not_shared' }).key).toBe('not_shared');
    expect(reviewState({ client_status: 'awaiting_review' }).key).toBe('waiting');
    expect(reviewState({ client_status: 'approved', version: 3, review_approved_version: 2 }).edited).toBe(true);
  });
  it('counts and picks posts to send', () => {
    const posts = [{ id: 1, client_status: 'not_shared' }, { id: 2, client_status: 'not_shared', is_placeholder: true },
      { id: 3, client_status: 'awaiting_review', review_unseen: 2 }, { id: 4, client_status: 'approved' }];
    expect(sendable(posts).map((p) => p.id)).toEqual([1]);
    expect(reviewCounts(posts)).toEqual({ toSend: 1, waiting: 1, approved: 1, unseen: 2 });
  });
});

describe('parseEmails', () => {
  it('keeps valid addresses and flags bad ones', async () => {
    const { parseEmails } = await import('./reviewStatus');
    expect(parseEmails('Ana@Joes.com, ana@joes.com; bo@x.co')).toEqual({ emails: ['ana@joes.com', 'bo@x.co'], invalid: [], tooMany: false });
    expect(parseEmails('ana@joes, bo@x.co').invalid).toEqual(['ana@joes']);
    expect(parseEmails('a@b.co c@d.co e@f.co g@h.co i@j.co k@l.co').tooMany).toBe(true);
  });
});

describe('notifyState', () => {
  const post = { version: 4, review_notified_at: '2026-12-01T10:00:00Z', review_notified_version: 4, review_shared_at: '2026-11-30T10:00:00Z' };
  const emails = ['a@b.co'];
  it('needs an email and a saved post', async () => {
    const { notifyState } = await import('./reviewStatus');
    expect(notifyState({ post: { version: 1 } }).reason).toBe('no_email');
    expect(notifyState({ post: { version: 1 }, emails, dirty: true }).reason).toBe('unsaved');
    expect(notifyState({ post: { version: 1 }, emails }).can).toBe(true);
  });
  it('only when something is new since the last email', async () => {
    const { notifyState } = await import('./reviewStatus');
    expect(notifyState({ post, emails }).reason).toBe('up_to_date');
    expect(notifyState({ post: { ...post, version: 5 }, emails }).can).toBe(true);
    expect(notifyState({ post, emails, messages: [{ author: 'client', kind: 'message', created_at: '2026-12-02T00:00:00Z' }] }).can).toBe(false);
    expect(notifyState({ post, emails, messages: [{ author: 'team', kind: 'message', created_at: '2026-12-02T00:00:00Z' }] }).can).toBe(true);
    expect(notifyState({ post, emails, messages: [{ author: 'system', kind: 'reopen', created_at: '2026-12-02T00:00:00Z' }] }).can).toBe(true);
  });
});
