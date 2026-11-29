/**
 * The client's review app: pure rules for its tabs, calendar and unread badge (tested).
 */

/** Upcoming (or no date yet) vs. past: a post is past once its time has gone by. */
export function splitPosts(posts = [], now = Date.now()) {
  const upcoming = []; const past = [];
  for (const p of posts) {
    if (p.scheduled_for && Date.parse(p.scheduled_for) < now) past.push(p); else upcoming.push(p);
  }
  past.sort((a, b) => Date.parse(b.scheduled_for) - Date.parse(a.scheduled_for));
  return { upcoming, past };
}

/** "2026-12-04" for a time, in the client's time zone. */
export function dayKey(iso, timeZone) {
  if (!iso) return null;
  try { return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)); }
  catch { return new Date(iso).toISOString().slice(0, 10); }
}

/** The weeks of a month ("2026-12"), Sunday first; days outside the month are null. */
export function monthGrid(month) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = Array(first.getUTCDay()).fill(null);
  for (let d = 1; d <= days; d += 1) cells.push(`${month}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function shiftMonth(month, by) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

/** The month to open the calendar on: this month if it has posts, else the first month that does. */
export function startMonth(posts = [], timeZone, now = new Date()) {
  const current = (dayKey(now.toISOString(), timeZone) || '').slice(0, 7);
  const months = [...new Set(posts.map((p) => dayKey(p.scheduled_for, timeZone)?.slice(0, 7)).filter(Boolean))].sort();
  if (!months.length || months.includes(current)) return current;
  return months.find((m) => m > current) || months[months.length - 1];
}

/** Posts by day ("2026-12-04" → posts), for the calendar. */
export function byDay(posts = [], timeZone) {
  const map = new Map();
  for (const p of posts) {
    const k = dayKey(p.scheduled_for, timeZone);
    if (!k) continue;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(p);
  }
  return map;
}

/** Updates the client hasn't seen: newer than the last time they opened the Updates tab. */
export const unreadCount = (updates = [], seenAt = 0) => updates.filter((u) => Date.parse(u.at) > seenAt).length;

const seenKey = (token) => `mosscal-review-seen-${String(token).slice(0, 12)}`;
export function seenAt(token) { try { return Number(localStorage.getItem(seenKey(token))) || 0; } catch { return 0; } }
export function markSeen(token, at = Date.now()) { try { localStorage.setItem(seenKey(token), String(at)); } catch { /* private mode */ } }
