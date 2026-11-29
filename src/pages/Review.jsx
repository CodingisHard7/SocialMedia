/**
 * The client review link (/review/<token>): no login, feels like an app. Three tabs at the bottom:
 *  - Posts: what's coming up, as a list or a calendar. Tap a post to see it exactly as each channel
 *    will show it, approve it, or message about it.
 *  - Past: posts that already went out, to look back on (view only).
 *  - Updates: new posts, replies and changes, with an unread badge.
 * Mobile first: most clients open this from a text or an email on their phone.
 */
import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock, Film, History, LayoutList, Loader2, MessageCircle, RotateCcw, Sparkles } from 'lucide-react';
import { logoSrc, review, whenLabel } from '@/api/review';
import { mediaUrl } from '@/lib/media';
import { PLATFORM_SHORT } from '@/lib/constants';
import { byDay, dayKey, markSeen, monthGrid, seenAt, shiftMonth, splitPosts, startMonth, unreadCount } from '@/lib/reviewApp';
import { cn } from '@/lib/utils';
import ImageViewer from '@/components/calendar/ImageViewer';
import ReviewPost from '@/components/review/ReviewPost';

const monthLabel = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const MODE_KEY = 'mosscal-review-mode';
const readMode = () => { try { return localStorage.getItem(MODE_KEY) === 'calendar' ? 'calendar' : 'list'; } catch { return 'list'; } };
const ago = (iso) => {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

function Thumb({ post, size = 'h-16 w-16' }) {
  const first = post.media?.[0];
  if (!first) return <div className={cn(size, 'shrink-0 rounded-lg bg-muted')} />;
  if (first.type === 'video') return <div className={cn(size, 'flex shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white')}><Film className="h-5 w-5" aria-hidden="true" /></div>;
  return <img src={mediaUrl(first.key)} alt="" loading="lazy" className={cn(size, 'shrink-0 rounded-lg bg-muted object-cover')} />;
}

function StatusPill({ post, past }) {
  if (past) return <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Posted</span>;
  if (post.status === 'approved') return <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700"><CheckCircle2 className="h-3 w-3" aria-hidden="true" />Approved</span>;
  return <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">Needs review</span>;
}

function PostRow({ post, timezone, past, onOpen }) {
  return (
    <button type="button" onClick={() => onOpen(post.id)} className="flex w-full items-center gap-3 rounded-2xl border bg-card p-2.5 text-left shadow-sm active:bg-muted/50">
      <Thumb post={post} />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="truncate text-sm font-semibold">{whenLabel(post.scheduled_for, timezone)}</p>
        <p className="truncate text-xs text-muted-foreground">{post.versions?.[0]?.text?.split('\n')[0] || 'No caption yet'}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusPill post={post} past={past} />
          <span className="text-[11px] text-muted-foreground">{post.platforms.map((p) => PLATFORM_SHORT[p] || p).join(' · ')}</span>
          {post.message_count > 0 && <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground"><MessageCircle className="h-3 w-3" aria-hidden="true" />{post.message_count}</span>}
        </div>
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  );
}

function ListView({ posts, timezone, past, onOpen }) {
  const groups = useMemo(() => {
    const out = [];
    for (const p of posts) {
      const m = dayKey(p.scheduled_for, timezone)?.slice(0, 7) || 'none';
      if (out[out.length - 1]?.month !== m) out.push({ month: m, posts: [] });
      out[out.length - 1].posts.push(p);
    }
    return out;
  }, [posts, timezone]);
  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <section key={g.month} className="space-y-2">
          <h2 className="px-1 text-sm font-semibold text-muted-foreground">{g.month === 'none' ? 'Date to be set' : monthLabel(g.month)}</h2>
          {g.posts.map((p) => <PostRow key={p.id} post={p} timezone={timezone} past={past} onOpen={onOpen} />)}
        </section>
      ))}
    </div>
  );
}

const dot = (p, past) => (past ? 'bg-slate-400' : p.status === 'approved' ? 'bg-emerald-500' : 'bg-amber-500');

function CalendarView({ posts, timezone, past, onOpen }) {
  const [month, setMonth] = useState(() => startMonth(posts, timezone));
  const [day, setDay] = useState(null);
  const days = useMemo(() => byDay(posts, timezone), [posts, timezone]);
  const today = dayKey(new Date().toISOString(), timezone);
  const picked = day ? days.get(day) || [] : [];
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <button type="button" aria-label="Previous month" onClick={() => { setMonth(shiftMonth(month, -1)); setDay(null); }} className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted"><ChevronLeft className="h-5 w-5" /></button>
        <h2 className="font-semibold">{monthLabel(month)}</h2>
        <button type="button" aria-label="Next month" onClick={() => { setMonth(shiftMonth(month, 1)); setDay(null); }} className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted"><ChevronRight className="h-5 w-5" /></button>
      </div>
      <div className="overflow-hidden rounded-2xl border bg-card">
        <div className="grid grid-cols-7 border-b text-center text-[11px] font-medium text-muted-foreground">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <div key={i} className="py-1.5">{d}</div>)}
        </div>
        {monthGrid(month).map((week, w) => (
          <div key={w} className="grid grid-cols-7 border-b last:border-b-0">
            {week.map((d, i) => {
              if (!d) return <div key={i} className="min-h-12 border-r bg-muted/30 last:border-r-0 md:min-h-24" />;
              const list = days.get(d) || [];
              return (
                <div key={d} role="button" tabIndex={0} aria-label={`${d}, ${list.length} post${list.length === 1 ? '' : 's'}`} aria-pressed={day === d}
                  onClick={() => setDay(d)} onKeyDown={(e) => { if (e.key === 'Enter') setDay(d); }}
                  className={cn('min-h-12 cursor-pointer border-r p-1 last:border-r-0 md:min-h-24', day === d && 'bg-primary/10')}>
                  <span className={cn('inline-flex h-6 w-6 items-center justify-center rounded-full text-xs', d === today && 'bg-foreground font-semibold text-background')}>{Number(d.slice(8))}</span>
                  <div className="mt-0.5 flex flex-wrap justify-center gap-0.5 md:hidden">
                    {list.slice(0, 3).map((p) => <span key={p.id} className={cn('h-1.5 w-1.5 rounded-full', dot(p, past))} />)}
                  </div>
                  <div className="hidden space-y-1 md:block">
                    {list.slice(0, 3).map((p) => (
                      <button key={p.id} type="button" onClick={(e) => { e.stopPropagation(); onOpen(p.id); }}
                        className="flex w-full items-center gap-1 rounded-md border bg-background p-0.5 text-left text-[11px] hover:bg-muted">
                        <Thumb post={p} size="h-6 w-6" />
                        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dot(p, past))} />
                        <span className="truncate">{new Date(p.scheduled_for).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: timezone })}</span>
                      </button>
                    ))}
                    {list.length > 3 && <span className="block text-center text-[10px] text-muted-foreground">+{list.length - 3} more</span>}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {day && (
        <div className="space-y-2">
          <h3 className="px-1 text-sm font-semibold text-muted-foreground">{new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })}</h3>
          {picked.length ? picked.map((p) => <PostRow key={p.id} post={p} timezone={timezone} past={past} onOpen={onOpen} />)
            : <p className="px-1 text-sm text-muted-foreground">Nothing on this day.</p>}
        </div>
      )}
    </div>
  );
}

function PostsTab({ posts, timezone, past, mode, setMode, onOpen, empty }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1" role="tablist" aria-label="View">
        {[['list', 'List', LayoutList], ['calendar', 'Calendar', CalendarDays]].map(([id, label, Icon]) => (
          <button key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => setMode(id)}
            className={cn('flex h-10 items-center justify-center gap-1.5 rounded-lg text-sm font-medium', mode === id ? 'bg-background shadow-sm' : 'text-muted-foreground')}>
            <Icon className="h-4 w-4" aria-hidden="true" />{label}
          </button>
        ))}
      </div>
      {!posts.length ? <p className="py-12 text-center text-sm text-muted-foreground">{empty}</p>
        : mode === 'calendar' ? <CalendarView posts={posts} timezone={timezone} past={past} onOpen={onOpen} />
          : <ListView posts={posts} timezone={timezone} past={past} onOpen={onOpen} />}
    </div>
  );
}

const UPDATE_ICON = { new_post: Sparkles, reply: MessageCircle, reopen: RotateCcw, updated: Clock };

function UpdatesTab({ updates, byId, seenBefore, onOpen }) {
  if (!updates.length) return <p className="py-12 text-center text-sm text-muted-foreground">No updates yet. New posts and replies will show up here.</p>;
  return (
    <ul className="space-y-2">
      {updates.map((u) => {
        const post = byId.get(u.post_id);
        const Icon = UPDATE_ICON[u.kind] || Bell;
        const fresh = Date.parse(u.at) > seenBefore;
        return (
          <li key={u.id}>
            <button type="button" disabled={!post} onClick={() => onOpen(u.post_id)} className={cn('flex w-full items-center gap-3 rounded-2xl border bg-card p-3 text-left shadow-sm active:bg-muted/50', fresh && 'border-primary/40 bg-primary/5')}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted"><Icon className="h-5 w-5" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm">{u.text}</span>
                <span className="text-xs text-muted-foreground">{ago(u.at)}{fresh && <span className="ml-1.5 font-medium text-primary">New</span>}</span>
              </span>
              {post && <Thumb post={post} size="h-12 w-12" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const TABS = [['posts', 'Posts', CalendarDays], ['past', 'Past posts', History], ['updates', 'Updates', Bell]];

export default function Review() {
  const { token } = useParams();
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('posts');
  const [mode, setModeState] = useState(readMode);
  const [viewing, setViewing] = useState(null);
  const [seen, setSeen] = useState(() => seenAt(token));
  const [seenBefore, setSeenBefore] = useState(seen);
  const key = ['review', token];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => review.view(token), refetchInterval: 30000, retry: (n, err) => n < 2 && err?.status !== 404 && err?.status !== 410 });
  const posts = useMemo(() => data?.posts || [], [data]);
  const byId = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  const { upcoming, past } = useMemo(() => splitPosts(posts, data?.now ? Date.parse(data.now) : Date.now()), [posts, data?.now]);
  const openId = params.get('post');
  const open = openId ? byId.get(openId) : null;
  const unread = unreadCount(data?.updates, seen);
  useEffect(() => { document.title = data?.client?.name ? `${data.client.name} · Content review` : 'Content review'; }, [data?.client?.name]);

  const setMode = (m) => { setModeState(m); try { localStorage.setItem(MODE_KEY, m); } catch { /* private mode */ } };
  const goTab = (t) => {
    setTab(t);
    if (t === 'updates') { setSeenBefore(seen); const now = Date.now(); markSeen(token, now); setSeen(now); }
    window.scrollTo({ top: 0 });
  };
  const openPost = (id) => setParams({ post: id });
  const closePost = () => setParams({}, { replace: true });

  if (isLoading) return <div className="flex min-h-[100dvh] items-center justify-center" role="status"><Loader2 className="h-6 w-6 animate-spin text-primary" /><span className="sr-only">Loading…</span></div>;
  if (error) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center p-6 text-center">
        <div className="max-w-sm space-y-2"><h1 className="text-lg font-semibold">This link isn&apos;t available</h1><p className="text-sm text-muted-foreground">{error.message}</p></div>
      </div>
    );
  }

  const color = /^#[0-9a-f]{6}$/i.test(data.business.color || '') ? data.business.color : null;
  const accent = color ? { backgroundColor: color, color: '#fff' } : undefined;
  const businessLogo = logoSrc(data.business.logo, mediaUrl);
  const clientLogo = logoSrc(data.client.logo, mediaUrl);
  const timezone = data.client.timezone;
  const toReview = upcoming.filter((p) => p.status !== 'approved').length;
  const isPast = open ? past.some((p) => p.id === open.id) : false;
  const navList = isPast ? past : upcoming;

  const tabButton = ([id, label, Icon], bottom) => (
    <button key={id} type="button" onClick={() => goTab(id)} aria-current={tab === id ? 'page' : undefined}
      className={cn(bottom ? 'flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium' : 'flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-medium',
        tab === id ? (bottom ? 'text-foreground' : 'bg-foreground text-background') : 'text-muted-foreground')}>
      <span className="relative"><Icon className="h-5 w-5" aria-hidden="true" />
        {id === 'updates' && unread > 0 && <span className="absolute -right-2 -top-1.5 min-w-4 rounded-full bg-red-500 px-1 text-center text-[10px] font-semibold leading-4 text-white">{unread > 9 ? '9+' : unread}</span>}
      </span>
      {label}{id === 'updates' && unread > 0 && <span className="sr-only">, {unread} new</span>}
    </button>
  );

  return (
    <div className="min-h-[100dvh] bg-muted/30">
      <header className="sticky top-0 z-30 border-b bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur" style={color ? { borderTop: `3px solid ${color}` } : undefined}>
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          {clientLogo && <img src={clientLogo} alt="" className="h-10 w-10 shrink-0 rounded-lg border bg-white object-contain p-0.5" />}
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-semibold">{data.client.name}</h1>
            <p className="truncate text-xs text-muted-foreground">{toReview ? `${toReview} to review` : 'All caught up'}{data.business.name ? ` · ${data.business.name}` : ''}</p>
          </div>
          {businessLogo && <img src={businessLogo} alt={data.business.name || ''} className="h-8 max-w-[96px] shrink-0 object-contain" />}
        </div>
        <nav className="mx-auto hidden max-w-3xl gap-1 px-4 pb-2 md:flex" aria-label="Sections">{TABS.map((t) => tabButton(t, false))}</nav>
      </header>

      <main className="mx-auto max-w-3xl px-3 py-4 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-4 md:pb-10">
        {tab === 'posts' && <PostsTab posts={upcoming} timezone={timezone} mode={mode} setMode={setMode} onOpen={openPost}
          empty={`Nothing to review right now. ${data.business.name || 'Your social media manager'} will send posts here when they're ready.`} />}
        {tab === 'past' && <PostsTab posts={past} timezone={timezone} past mode={mode} setMode={setMode} onOpen={openPost} empty="Posts that went out will show up here, to look back on." />}
        {tab === 'updates' && <UpdatesTab updates={data.updates || []} byId={byId} seenBefore={seenBefore} onOpen={openPost} />}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Sections">
        {TABS.map((t) => tabButton(t, true))}
      </nav>

      {open && (
        <ReviewPost post={open} list={navList} client={{ name: data.client.name, logo: clientLogo }} timezone={timezone} token={token}
          business={data.business.name} accent={accent} readOnly={isPast} onClose={closePost} onNavigate={(id) => setParams({ post: id }, { replace: true })}
          onUpdated={(next) => queryClient.setQueryData(key, next)} onOpenImage={(srcs, start) => setViewing({ srcs, start })} />
      )}
      <ImageViewer srcs={viewing?.srcs || []} start={viewing?.start || 0} alt="Post image" open={!!viewing} onOpenChange={(o) => !o && setViewing(null)} />
    </div>
  );
}
