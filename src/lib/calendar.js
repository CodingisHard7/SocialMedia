/**
 * Calendar date helpers (pure, tested). Ported from Mike's calendarUtils.js and planShape.js.
 * Months are "YYYY-MM". Times are stored as UTC instants and shown in the client's time zone.
 */
import { DAYS } from './constants';

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
export const isMonth = (m) => MONTH_RE.test(String(m || ''));

export const thisMonth = (now = new Date()) => now.toLocaleDateString('en-CA').slice(0, 7);
export function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
export function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function parts(date, timeZone) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date).reduce((o, p) => { o[p.type] = p.value; return o; }, {});
}
function offsetMinutes(date, timeZone) {
  const p = parts(date, timeZone);
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - date.getTime()) / 60000);
}
/** A wall-clock time in a zone → the real instant (handles daylight saving). */
export function zonedTime(y, m, d, hh, mm, timeZone) {
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  const first = new Date(guess.getTime() - offsetMinutes(guess, timeZone) * 60000);
  return new Date(guess.getTime() - offsetMinutes(first, timeZone) * 60000);
}

/** YYYY-MM-DD of an instant, in the zone. */
export function zonedDate(iso, timeZone) {
  const p = parts(new Date(iso), timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}
export const zonedTimeLabel = (iso, timeZone) => new Date(iso).toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: '2-digit' });
export const zonedLongLabel = (iso, timeZone) => new Date(iso).toLocaleString('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Instant → <input type="datetime-local"> value in the zone. */
export function toZonedInput(iso, timeZone) {
  if (!iso) return '';
  const p = parts(new Date(iso), timeZone);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
/** <input type="datetime-local"> value in the zone → ISO instant. */
export function fromZonedInput(value, timeZone) {
  if (!value) return null;
  const [d, t] = value.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [hh, mm] = (t || '00:00').split(':').map(Number);
  return zonedTime(y, m, day, hh, mm, timeZone).toISOString();
}

/** Weeks (Mon–Sun) covering the month: [[{date, day, inMonth}, ...7], ...]. */
export function monthWeeks(month) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const last = new Date(Date.UTC(y, m, 0));
  const start = new Date(first.getTime() - ((first.getUTCDay() + 6) % 7) * 86400000);
  const end = new Date(last.getTime() + ((7 - last.getUTCDay()) % 7) * 86400000);
  const weeks = [];
  for (let d = start; d <= end; d = new Date(d.getTime() + 86400000)) {
    if (!weeks.length || weeks[weeks.length - 1].length === 7) weeks.push([]);
    const iso = d.toISOString().slice(0, 10);
    weeks[weeks.length - 1].push({ date: iso, day: d.getUTCDate(), inMonth: iso.slice(0, 7) === month });
  }
  return weeks;
}

/**
 * Posting slots for a month from the rules. Each Mon–Sun week gets posts_per_week posts
 * on the chosen days, in day order; extra posts go on the same days 3 hours later.
 * Weeks cut by the month's start or end keep only the days inside the month.
 */
export function monthSlots(month, rules) {
  const [, y, mm] = String(month).match(MONTH_RE) || [];
  if (!y) throw new Error('Month must be YYYY-MM');
  const year = Number(y); const mon = Number(mm);
  const days = (rules.days || []).filter((d) => DAYS.includes(d));
  const perWeek = Math.max(0, Number(rules.posts_per_week) || 0);
  if (!days.length || !perWeek) return [];
  const [hh, mi] = String(rules.default_time || '10:00').split(':').map(Number);
  const tz = rules.timezone || 'America/New_York';
  const daysInMonth = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const dayKey = (d) => DAYS[(new Date(Date.UTC(year, mon - 1, d)).getUTCDay() + 6) % 7];
  const order = [];
  for (let i = 0; i < perWeek; i++) order.push({ day: days[i % days.length], round: Math.floor(i / days.length) });
  const out = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const key = dayKey(d);
    for (const o of order.filter((x) => x.day === key)) {
      const at = zonedTime(year, mon, d, hh + o.round * 3, mi, tz);
      out.push({ date: `${y}-${mm}-${String(d).padStart(2, '0')}`, day: key, at: at.toISOString() });
    }
  }
  return out;
}

/** The month (YYYY-MM) an instant falls in, in the zone. */
export const monthOf = (iso, timeZone) => zonedDate(iso, timeZone).slice(0, 7);
