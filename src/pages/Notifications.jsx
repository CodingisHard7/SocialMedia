/**
 * Notifications: what happened across all clients. Client messages and approvals on review links,
 * and designs that finished. Grouped by client, with a chip per client to filter. Each one opens
 * the post it's about. Opening the page clears the badge.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Bell, CheckCircle2, ChevronRight, Loader2, MessageCircle, Send, Sparkles } from 'lucide-react';
import { backend } from '@/api/backend';
import { useAuth } from '@/lib/AuthContext';
import { useNotifications } from '@/hooks/useNotifications';
import { groupByClient, notificationHref } from '@/lib/notifications';
import { mediaUrl } from '@/lib/media';
import { cn } from '@/lib/utils';

const ICON = { message: MessageCircle, approve: CheckCircle2, design_ready: Sparkles, design_failed: AlertTriangle, posted: Send, post_failed: AlertTriangle };
const TONE = { message: 'bg-sky-50 text-sky-700', approve: 'bg-emerald-50 text-emerald-700', design_ready: 'bg-primary/10 text-primary', design_failed: 'bg-amber-50 text-amber-700', posted: 'bg-emerald-50 text-emerald-700', post_failed: 'bg-red-50 text-red-700' };
const ago = (iso) => {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

function Item({ n, fresh }) {
  const Icon = ICON[n.kind] || Bell;
  return (
    <li>
      <Link to={notificationHref(n)} className={cn('flex items-center gap-3 rounded-xl border bg-card p-3 hover:bg-muted/50', fresh && 'border-primary/40 bg-primary/5')}>
        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', TONE[n.kind])}><Icon className="h-5 w-5" aria-hidden="true" /></span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm font-medium">{n.title}</span>
          {n.text && <span className="line-clamp-2 text-sm text-muted-foreground">{n.text}</span>}
          <span className="text-xs text-muted-foreground">{ago(n.at)}{fresh && <span className="ml-1.5 font-medium text-primary">New</span>}</span>
        </span>
        {n.media ? <img src={mediaUrl(n.media)} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg bg-muted object-cover" /> : <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
      </Link>
    </li>
  );
}

export default function Notifications() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { items, seenAt, isLoading, error } = useNotifications();
  const { data: clients = [] } = useQuery({ queryKey: ['clients'], queryFn: backend.clients.list });
  const [filter, setFilter] = useState('all');
  const [before, setBefore] = useState(null);
  const marked = useRef(false);
  const settingsLoaded = seenAt !== null;

  // Remember what was new when the page opened, then clear the badge.
  useEffect(() => {
    if (marked.current || !settingsLoaded || isLoading) return;
    marked.current = true;
    setBefore(seenAt ? Date.parse(seenAt) : 0);
    backend.notifications.markSeen(user.id)
      .then((row) => queryClient.setQueryData(['account-settings', user.id], (old) => (old ? { ...old, ...row } : old)))
      .catch(() => {});
  }, [settingsLoaded, isLoading, seenAt, user.id, queryClient]);

  const groups = useMemo(() => groupByClient(items, clients), [items, clients]);
  const shown = filter === 'all' ? groups : groups.filter((g) => g.client_id === filter);
  const isNew = (n) => before !== null && Date.parse(n.at) > before;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">Notifications</h1>
        <p className="mt-1 text-sm text-muted-foreground">Client messages and approvals, finished designs and posts that went out, from the last 30 days.</p>
      </header>

      {groups.length > 1 && (
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0" role="tablist" aria-label="Filter by client">
          {[{ client_id: 'all', name: 'All', items }, ...groups].map((g) => {
            const fresh = g.items.filter(isNew).length;
            return (
              <button key={g.client_id} type="button" role="tab" aria-selected={filter === g.client_id} onClick={() => setFilter(g.client_id)}
                className={cn('inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm', filter === g.client_id ? 'border-foreground bg-foreground text-background' : 'bg-background')}>
                {g.name}
                {fresh > 0 && <span className="rounded-full bg-red-500 px-1.5 text-[11px] font-semibold text-white">{fresh}</span>}
              </button>
            );
          })}
        </div>
      )}

      {isLoading && <div className="flex justify-center py-10" role="status"><Loader2 className="h-6 w-6 animate-spin text-primary" /><span className="sr-only">Loading</span></div>}
      {error && <p className="text-sm text-destructive" role="alert">{error.message}</p>}
      {!isLoading && !items.length && (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <Bell className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <p className="mt-2 text-sm text-muted-foreground">Nothing yet. When a client messages or approves a post, or a design finishes, it shows up here.</p>
        </div>
      )}

      {shown.map((g) => (
        <section key={g.client_id} className="space-y-2" aria-label={g.name}>
          <div className="flex items-center justify-between px-1">
            <h2 className="font-semibold">{g.name}</h2>
            <Link to={`/clients/${g.client_id}`} className="inline-flex h-10 items-center text-sm text-muted-foreground hover:text-foreground">Open calendar<ChevronRight className="h-4 w-4" aria-hidden="true" /></Link>
          </div>
          <ul className="space-y-2">{g.items.map((n) => <Item key={n.id} n={n} fresh={isNew(n)} />)}</ul>
        </section>
      ))}
    </div>
  );
}
