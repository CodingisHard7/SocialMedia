import { describe, expect, it } from 'vitest';
import { buildNotifications, groupByClient, notificationHref, unreadSince } from './notifications';

const messages = [
  { id: '1', author: 'client', kind: 'message', name: 'Ana', message: 'Can we use a brighter photo?', client_id: 'c1', post_id: 'p1', created_at: '2026-12-02T10:00:00Z', posts: { topic: 'Holiday hours', media: [{ key: 'u/a.png' }] } },
  { id: '2', author: 'client', kind: 'approve', name: 'Ana', message: '', client_id: 'c1', post_id: 'p2', created_at: '2026-12-03T10:00:00Z', posts: { topic: '' } },
  { id: '3', author: 'team', kind: 'message', name: 'Me', message: 'Sure', client_id: 'c1', post_id: 'p1', created_at: '2026-12-02T11:00:00Z' },
  { id: '4', author: 'client', kind: 'message', name: 'Bo', message: '', attachments: [{ key: 'x' }], client_id: 'c2', post_id: 'p9', created_at: '2026-12-01T10:00:00Z', posts: { headline: 'Sale' } },
];
const runs = [
  { id: 'r1', status: 'ready', client_id: 'c2', post_id: 'p9', updated_at: '2026-12-04T10:00:00Z', png_key: 'u/d.png', posts: { topic: 'Sale' } },
  { id: 'r2', status: 'running', client_id: 'c2', post_id: 'p9', updated_at: '2026-12-05T10:00:00Z' },
];

describe('notifications', () => {
  const list = buildNotifications({ messages, runs });
  it('keeps client activity and finished designs, newest first', () => {
    expect(list.map((n) => n.id)).toEqual(['d:r1', 'm:2', 'm:1', 'm:4']);
    expect(list[1].title).toBe('Ana approved a post');
    expect(list[2].title).toBe('Ana on Holiday hours');
    expect(list[3].text).toBe('Sent a photo');
  });
  it('includes posts that went out or failed', () => {
    const l = buildNotifications({ published: [{ id: 'x', client_id: 'c1', topic: 'Sale', publish_status: 'failed', publish_error: 'facebook: Token expired', updated_at: '2026-12-05T10:00:00Z' }] });
    expect(l[0]).toMatchObject({ kind: 'post_failed', title: "Didn't post: Sale", text: 'facebook: Token expired' });
  });
  it('links straight to the post', () => expect(notificationHref(list[0])).toBe('/clients/c2?post=p9'));
  it('counts unread since last opened', () => {
    expect(unreadSince(list, '2026-12-02T12:00:00Z')).toBe(2);
    expect(unreadSince(list, null)).toBe(4);
  });
  it('groups by client', () => {
    const groups = groupByClient(list, [{ id: 'c1', name: 'Acme' }, { id: 'c2', name: 'Bistro' }]);
    expect(groups.map((g) => [g.name, g.items.length])).toEqual([['Bistro', 2], ['Acme', 2]]);
  });
});
