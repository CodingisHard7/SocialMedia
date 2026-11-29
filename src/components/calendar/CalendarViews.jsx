import { useMemo } from 'react';
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, ImageOff, Loader2, MessageCircle, Plus, Sparkles } from 'lucide-react';
import { FORMAT_LABEL, PLATFORM_SHORT, VIDEO_FORMATS } from '@/lib/constants';
import { monthWeeks, zonedDate, zonedLongLabel, zonedTimeLabel } from '@/lib/calendar';
import { isVideo, mediaUrl } from '@/lib/media';
import { cn } from '@/lib/utils';
import { reviewState } from '@/lib/reviewStatus';
import { publishState } from '@/lib/posting';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function Thumb({ post, className }) {
  const first = post.media?.[0];
  if (!first) return null;
  return (
    <div className={cn('relative overflow-hidden rounded bg-muted', className)}>
      {isVideo(first)
        ? <video src={`${mediaUrl(first.key)}#t=0.5`} muted playsInline preload="metadata" className="h-full w-full bg-black object-cover" aria-hidden="true" />
        : <img src={mediaUrl(first.key)} alt="" className="h-full w-full object-cover" loading="lazy" />}
      {post.media.length > 1 && <span className="absolute bottom-0.5 right-0.5 rounded bg-black/60 px-1 text-[10px] text-white">{post.media.length}</span>}
    </div>
  );
}

/** Where the post stands with the client, and any comments not read yet. */
function ReviewFlag({ post }) {
  const r = reviewState(post);
  const unseen = post.review_unseen || 0;
  return (
    <>
      {r.key === 'waiting' && <span className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-1.5 py-px text-[10px] font-medium text-sky-800"><Clock className="h-2.5 w-2.5" aria-hidden="true" />With client</span>}
      {r.key === 'approved' && <span className={cn('inline-flex items-center gap-0.5 rounded px-1.5 py-px text-[10px] font-medium', r.edited ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800')}><CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />{r.label}</span>}
      {unseen > 0 && <span className="inline-flex items-center gap-0.5 rounded bg-primary px-1.5 py-px text-[10px] font-medium text-primary-foreground"><MessageCircle className="h-2.5 w-2.5" aria-hidden="true" />{unseen} new</span>}
    </>
  );
}

function PublishFlag({ post }) {
  const p = publishState(post);
  if (p.key === 'draft') return null;
  const tone = { scheduled: 'bg-sky-100 text-sky-900', posted: 'bg-emerald-600 text-white', partial: 'bg-amber-100 text-amber-900', failed: 'bg-red-100 text-red-800' }[p.key];
  const Icon = { scheduled: CalendarClock, posted: CheckCircle2, partial: AlertTriangle, failed: AlertTriangle }[p.key];
  return <span className={cn('inline-flex items-center gap-0.5 rounded px-1.5 py-px text-[10px] font-medium', tone)}><Icon className="h-2.5 w-2.5" aria-hidden="true" />{p.label}</span>;
}

function Flags({ post, flagged }) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      {post.post_type && <span className="text-[10px] text-muted-foreground">{post.post_type}</span>}
      <ReviewFlag post={post} />
      <PublishFlag post={post} />
      {post.design_state === 'running' && <span className="inline-flex items-center gap-0.5 rounded bg-primary/10 px-1.5 py-px text-[10px] font-medium text-primary"><Loader2 className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />Designing…</span>}
      {post.design_state === 'ready' && <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-px text-[10px] font-medium text-emerald-800"><Sparkles className="h-2.5 w-2.5" aria-hidden="true" />Design ready</span>}
      {post.drafted_by_ai && post.version === 1 && <span className="inline-flex items-center gap-0.5 rounded bg-accent px-1.5 py-px text-[10px] text-accent-foreground"><Sparkles className="h-2.5 w-2.5" aria-hidden="true" />AI draft</span>}
      {VIDEO_FORMATS.includes(post.format) && <span className="rounded bg-violet-50 px-1.5 py-px text-[10px] text-violet-700">{FORMAT_LABEL[post.format]}</span>}
      {!post.media?.length && !post.is_placeholder && <span className="inline-flex items-center gap-0.5 rounded bg-muted px-1.5 py-px text-[10px] text-muted-foreground"><ImageOff className="h-2.5 w-2.5" aria-hidden="true" />No media</span>}
      {flagged && <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-px text-[10px] text-amber-800" title="Two reels in a row"><AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />Back-to-back reels</span>}
    </div>
  );
}

function PostCard({ post, tz, onOpen, flagged }) {
  return (
    <button type="button" onClick={() => onOpen(post)}
      className={cn('w-full rounded-md border bg-card px-2 py-1.5 text-left transition hover:border-primary/60 hover:shadow-sm', post.is_placeholder && 'border-dashed opacity-75')}>
      <Thumb post={post} className="mb-1 aspect-[4/3] w-full" />
      <div className="flex items-center justify-between gap-1 text-[10px] text-muted-foreground">
        <span>{post.scheduled_for ? zonedTimeLabel(post.scheduled_for, tz) : 'No time'}</span>
        <span className="font-medium">{post.platforms.map((p) => PLATFORM_SHORT[p]).join(' · ')}</span>
      </div>
      <div className="mt-0.5 line-clamp-2 text-xs font-medium leading-snug">
        {post.is_placeholder ? (post.topic || 'Placeholder') : (post.topic || post.headline || 'Untitled')}
      </div>
      <Flags post={post} flagged={flagged} />
    </button>
  );
}

export function MonthGrid({ month, posts, slots, tz, onOpen, onAdd, flaggedIds }) {
  const weeks = useMemo(() => monthWeeks(month), [month]);
  const byDate = useMemo(() => {
    const m = new Map();
    for (const p of posts) {
      if (!p.scheduled_for) continue;
      const d = zonedDate(p.scheduled_for, tz);
      m.set(d, [...(m.get(d) || []), p]);
    }
    return m;
  }, [posts, tz]);
  const openByDate = useMemo(() => {
    const taken = new Set(posts.filter((p) => p.scheduled_for).map((p) => new Date(p.scheduled_for).toISOString()));
    const m = new Map();
    for (const s of slots) if (!taken.has(s.at)) m.set(s.date, [...(m.get(s.date) || []), s]);
    return m;
  }, [slots, posts]);
  const today = new Date().toLocaleDateString('en-CA');

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[760px] overflow-hidden rounded-lg border bg-card">
        <div className="grid grid-cols-7 border-b bg-muted/40">
          {WEEKDAYS.map((d) => <div key={d} className="px-2 py-1.5 text-xs font-medium text-muted-foreground">{d}</div>)}
        </div>
        {weeks.map((week) => (
          <div key={week[0].date} className="grid grid-cols-7 border-b last:border-b-0">
            {week.map((cell) => {
              const dayPosts = byDate.get(cell.date) || [];
              const open = cell.inMonth ? (openByDate.get(cell.date) || []) : [];
              return (
                <div key={cell.date} className={cn('group min-h-[112px] space-y-1 border-r p-1.5 last:border-r-0', !cell.inMonth && 'bg-muted/30')}>
                  <div className="flex items-center justify-between">
                    <span className={cn('text-xs', cell.date === today ? 'inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground' : cell.inMonth ? '' : 'text-muted-foreground/60')}>{cell.day}</span>
                    {cell.inMonth && (
                      <button type="button" aria-label={`Add a post on ${cell.date}`} onClick={() => onAdd(cell.date)}
                        className="text-muted-foreground opacity-0 transition hover:text-foreground focus:opacity-100 group-hover:opacity-100">
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {dayPosts.map((p) => <PostCard key={p.id} post={p} tz={tz} onOpen={onOpen} flagged={flaggedIds.has(p.id)} />)}
                  {open.map((s) => (
                    <button key={s.at} type="button" onClick={() => onAdd(cell.date, s.at)}
                      className="w-full rounded-md border border-dashed px-2 py-1.5 text-left text-[10px] text-muted-foreground hover:border-foreground/40 hover:text-foreground">
                      Open slot · {zonedTimeLabel(s.at, tz)}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

export function PostList({ posts, tz, onOpen, flaggedIds }) {
  if (!posts.length) return <p className="py-10 text-center text-sm text-muted-foreground">No posts this month yet.</p>;
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-muted/40 text-xs text-muted-foreground">
          <tr>
            {['Date', 'Media', 'Platforms', 'Type', 'Topic and caption', 'Hashtags'].map((h) => <th key={h} scope="col" className="px-3 py-2 text-left font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {posts.map((p) => (
            <tr key={p.id} className="cursor-pointer border-t align-top hover:bg-muted/30" onClick={() => onOpen(p)}>
              <td className="whitespace-nowrap px-3 py-2 text-xs">
                <button type="button" className="text-left hover:underline" onClick={(e) => { e.stopPropagation(); onOpen(p); }}>
                  {p.scheduled_for ? zonedLongLabel(p.scheduled_for, tz) : 'No date'}
                </button>
              </td>
              <td className="px-3 py-2"><Thumb post={p} className="h-12 w-12" /></td>
              <td className="whitespace-nowrap px-3 py-2 text-xs">{p.platforms.map((x) => PLATFORM_SHORT[x]).join(' · ')}</td>
              <td className="whitespace-nowrap px-3 py-2 text-xs">{p.post_type}<div className="text-muted-foreground">{FORMAT_LABEL[p.format]}</div></td>
              <td className="max-w-md px-3 py-2">
                <div className="text-xs font-medium">{p.is_placeholder ? `Placeholder${p.topic ? `: ${p.topic}` : ''}` : p.topic}</div>
                <div className="line-clamp-2 text-xs text-muted-foreground">{p.caption}</div>
                <Flags post={p} flagged={flaggedIds.has(p.id)} />
              </td>
              <td className="max-w-[12rem] px-3 py-2 text-[11px] text-muted-foreground">{(p.hashtags || []).join(' ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Phone view: the month as a list of days, each with its posts and open slots.
 * Big tap targets; day headers stick under the top bar while scrolling.
 */
export function AgendaView({ month, posts, slots, tz, onOpen, onAdd, flaggedIds }) {
  const days = useMemo(() => {
    const map = new Map();
    const add = (date) => { if (!map.has(date)) map.set(date, { posts: [], slots: [] }); return map.get(date); };
    for (const p of posts) if (p.scheduled_for) add(zonedDate(p.scheduled_for, tz)).posts.push(p);
    const taken = new Set(posts.filter((p) => p.scheduled_for).map((p) => new Date(p.scheduled_for).toISOString()));
    for (const s of slots) if (!taken.has(s.at)) add(s.date).slots.push(s);
    return [...map.entries()].filter(([d]) => d.startsWith(month)).sort(([a], [b]) => a.localeCompare(b));
  }, [month, posts, slots, tz]);
  const undated = posts.filter((p) => !p.scheduled_for);
  const today = new Date().toLocaleDateString('en-CA');

  if (!days.length && !undated.length) {
    return <p className="rounded-xl border border-dashed bg-card px-6 py-12 text-center text-sm text-muted-foreground">No posts or open slots this month. Tap + to add a post.</p>;
  }

  const dayLabel = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });

  return (
    <div className="space-y-4 pb-20 md:pb-0">
      {days.map(([date, { posts: dayPosts, slots: daySlots }]) => (
        <section key={date} aria-labelledby={`day-${date}`}>
          <h3 id={`day-${date}`} className="sticky top-[calc(2.75rem+env(safe-area-inset-top))] z-10 -mx-4 bg-background/95 px-4 py-1.5 text-sm font-semibold backdrop-blur md:top-0">
            {dayLabel(date)}{date === today && <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-medium text-primary-foreground">Today</span>}
          </h3>
          <ul className="mt-1 space-y-2">
            {dayPosts.map((p) => (
              <li key={p.id}><AgendaPost post={p} tz={tz} onOpen={onOpen} flagged={flaggedIds.has(p.id)} /></li>
            ))}
            {daySlots.map((s) => (
              <li key={s.at}>
                <button type="button" onClick={() => onAdd(date, s.at)}
                  className="flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-dashed px-4 text-left text-sm text-muted-foreground active:bg-muted">
                  <Plus className="h-4 w-4" aria-hidden="true" />Open slot · {zonedTimeLabel(s.at, tz)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {undated.length > 0 && (
        <section aria-labelledby="day-undated">
          <h3 id="day-undated" className="py-1.5 text-sm font-semibold">No date yet</h3>
          <ul className="mt-1 space-y-2">{undated.map((p) => <li key={p.id}><AgendaPost post={p} tz={tz} onOpen={onOpen} flagged={false} /></li>)}</ul>
        </section>
      )}
    </div>
  );
}

function AgendaPost({ post, tz, onOpen, flagged }) {
  return (
    <button type="button" onClick={() => onOpen(post)}
      className={cn('flex w-full items-start gap-3 rounded-xl border bg-card p-3 text-left shadow-sm active:bg-muted', post.is_placeholder && 'border-dashed')}>
      {post.media?.length
        ? <Thumb post={post} className="h-16 w-16 shrink-0" />
        : <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded bg-muted"><ImageOff className="h-5 w-5 text-muted-foreground" aria-hidden="true" /></span>}
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{post.scheduled_for ? zonedTimeLabel(post.scheduled_for, tz) : 'No time'}</span>
          <span className="font-medium">{post.platforms.map((p) => PLATFORM_SHORT[p]).join(' · ')}</span>
        </span>
        <span className="mt-0.5 line-clamp-2 block font-medium leading-snug">
          {post.is_placeholder ? (post.topic || 'Placeholder') : (post.topic || post.headline || 'Untitled')}
        </span>
        <Flags post={post} flagged={flagged} />
      </span>
    </button>
  );
}
