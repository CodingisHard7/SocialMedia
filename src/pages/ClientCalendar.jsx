/**
 * One client, one month. Ported from Mike's Content Calendar page: grid or list view,
 * open slots from the client's posting rules, the month's brief, and the post editor.
 * ?month= keeps the place, so a link opens the same month.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ChevronLeft, ChevronRight, LayoutGrid, List, Loader2, Plus, Settings2 } from 'lucide-react';
import { backend } from '@/api/backend';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import { AgendaView, MonthGrid, PostList } from '@/components/calendar/CalendarViews';
import { useIsMobile } from '@/hooks/use-mobile';
import PostEditor from '@/components/calendar/PostEditor';
import PlanWithAi from '@/components/calendar/PlanWithAi';
import ReviewPanel, { ReviewButton } from '@/components/calendar/ReviewPanel';
import { fromZonedInput, isMonth, monthLabel, monthOf, monthSlots, shiftMonth, thisMonth } from '@/lib/calendar';
import { feedBalanceIssues } from '@/lib/post';
import { designStates } from '@/lib/design';
import { VIDEO_FORMATS } from '@/lib/constants';
import { cn } from '@/lib/utils';

const VIEW_KEY = 'calendar-view';

export default function ClientCalendar() {
  const { clientId } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const month = isMonth(params.get('month')) ? params.get('month') : thisMonth();
  const [view, setView] = useState(() => { try { return localStorage.getItem(VIEW_KEY) || 'grid'; } catch { return 'grid'; } });
  const [editing, setEditing] = useState(null);
  const [brief, setBrief] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const isMobile = useIsMobile();

  const clientQuery = useQuery({ queryKey: ['client', clientId], queryFn: () => backend.clients.get(clientId) });
  const postsKey = ['posts', clientId, month];
  const postsQuery = useQuery({ queryKey: postsKey, queryFn: () => backend.posts.list(clientId, month) });
  const monthQuery = useQuery({ queryKey: ['month', clientId, month], queryFn: () => backend.months.get(clientId, month) });
  useEffect(() => { setBrief(monthQuery.data?.brief || ''); }, [monthQuery.data?.brief, clientId, month]);

  const client = clientQuery.data;
  const rules = client?.rules;
  const tz = rules?.timezone || 'America/New_York';
  const runsQuery = useQuery({
    queryKey: ['design-runs-client', clientId],
    queryFn: () => backend.design.clientRuns(clientId),
    refetchInterval: (q) => ((q.state.data || []).some((r) => r.status === 'running') ? 5000 : false),
  });
  const posts = useMemo(() => {
    const states = designStates(runsQuery.data, postsQuery.data);
    return (postsQuery.data || []).map((p) => (states[p.id] ? { ...p, design_state: states[p.id] } : p));
  }, [postsQuery.data, runsQuery.data]);
  const slots = useMemo(() => (rules ? monthSlots(month, rules) : []), [month, rules]);
  const takenAt = new Set(posts.filter((p) => p.scheduled_for).map((p) => new Date(p.scheduled_for).toISOString()));
  const openSlotList = slots.filter((s) => !takenAt.has(s.at) && Date.parse(s.at) > Date.now());
  const openSlots = openSlotList.length;
  const reels = posts.filter((p) => VIDEO_FORMATS.includes(p.format)).length;
  const flaggedIds = useMemo(() => new Set(rules?.feed_balance ? feedBalanceIssues(posts) : []), [posts, rules?.feed_balance]);

  const setMonth = (m) => setParams({ month: m }, { replace: true });
  const setViewSaved = (v) => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode */ } };
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['posts', clientId] });

  const saveBrief = useMutation({
    mutationFn: () => backend.months.saveBrief(user.id, clientId, month, brief),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['month', clientId, month] }),
  });
  const savePost = useMutation({
    mutationFn: async ({ keepOpen: _keep, ...body }) => { // eslint-disable-line no-unused-vars
      const postMonth = body.scheduled_for ? monthOf(body.scheduled_for, tz) : month;
      return editing?.id
        ? backend.posts.update(editing.id, { ...body, month: postMonth })
        : backend.posts.create(user.id, clientId, postMonth, body);
    },
    // "Save and design" keeps the editor open on the saved post.
    onSuccess: (saved, { keepOpen }) => {
      setEditing(keepOpen && saved ? saved : null); refresh();
      if (saved?.id) queryClient.setQueryData(['post', saved.id], saved);
      // A scheduled post's changes go to Zernio too.
      if (saved?.publish_status === 'scheduled' && saved.zernio_post_id) {
        backend.posting.schedule(saved.id)
          .then((p) => { queryClient.setQueryData(['post', saved.id], p); toast({ title: 'Scheduled post updated' }); })
          .catch((err) => toast({ title: 'Saved, but the scheduled post wasn\'t updated', description: `${err.message} Unschedule it if it shouldn't go out as it was.`, variant: 'destructive' }));
      }
    },
  });
  const removePost = useMutation({
    // A scheduled post is taken off Zernio first, so it can't go out after it's deleted.
    mutationFn: async (p) => {
      if (p.zernio_post_id && p.publish_status === 'scheduled') await backend.posting.unschedule(p.id);
      return backend.posts.remove(p);
    },
    onSuccess: () => { setEditing(null); refresh(); },
  });

  const openPost = (p) => { savePost.reset(); removePost.reset(); setEditing(p); };
  // Links from emails (?post=<id>) open that post, in whichever month it is.
  const linkedPost = params.get('post');
  useEffect(() => {
    if (!linkedPost) return;
    backend.posts.get(linkedPost).then((p) => {
      if (p && p.client_id === clientId) { setParams({ month: p.month }, { replace: true }); openPost(p); }
      else setParams({ month }, { replace: true });
    }).catch(() => {});
  }, [linkedPost]); // eslint-disable-line react-hooks/exhaustive-deps
  const addPost = (date, at) => openPost({
    scheduled_for: at || fromZonedInput(`${date}T${rules.default_time}`, tz),
    post_type: '', format: rules.formats[0] || 'single_image', platforms: rules.platforms,
    topic: '', headline: '', caption: '', caption_overrides: {}, same_caption: true,
    hashtags: rules.hashtags.always, link_url: '', visual_notes: '', notes: '', is_placeholder: false, media: [], version: 1,
  });

  if (clientQuery.isLoading) return <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading" />;
  if (clientQuery.error) return <p className="text-sm text-destructive" role="alert">{clientQuery.error.message}</p>;

  const saveBriefIfChanged = async () => { if (brief !== (monthQuery.data?.brief || '')) await saveBrief.mutateAsync(); };
  const planButton = (props) => <PlanWithAi client={client} month={month} openSlots={openSlotList} posts={posts} beforeRun={saveBriefIfChanged} onNextMonth={month === thisMonth() && slots.length ? () => setMonth(shiftMonth(month, 1)) : undefined} {...props} />;
  const counts = (
    <p className="text-sm text-muted-foreground">
      {posts.length} post{posts.length === 1 ? '' : 's'} · {openSlots} open slot{openSlots === 1 ? '' : 's'}
      {rules.max_reels_per_month > 0 && <> · {reels}/{rules.max_reels_per_month} reels</>}
    </p>
  );
  const briefField = (
    <>
      <Textarea id="brief" rows={isMobile ? 4 : 2} className="mt-1" value={brief}
        placeholder="What's happening this month: promos, events, themes, content the client sent…"
        onChange={(e) => setBrief(e.target.value)}
        onBlur={() => { if (brief !== (monthQuery.data?.brief || '')) saveBrief.mutate(); }} />
      {saveBrief.error && <p className="mt-1 text-sm text-destructive" role="alert">{saveBrief.error.message}</p>}
    </>
  );

  return (
    <div className="mx-auto max-w-7xl space-y-4 md:space-y-5">
      <header className="flex items-center justify-between gap-3 md:items-end">
        <div className="min-w-0">
          <Link to="/clients" className="text-sm text-muted-foreground hover:text-foreground">Clients</Link>
          <h1 className="truncate text-xl font-semibold md:text-2xl">{client.name}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
        <ReviewButton posts={posts} compact={isMobile} onClick={() => setReviewOpen(true)} />
        <Button asChild variant="outline" size={isMobile ? 'icon' : 'default'} className="shrink-0">
          <Link to={`/clients/${client.id}/settings`} aria-label="Client settings">
            <Settings2 className="h-4 w-4 md:mr-2" aria-hidden="true" /><span className="hidden md:inline">Client settings</span>
          </Link>
        </Button>
        </div>
      </header>

      {!client.rules_saved_at && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900" role="status">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">Using the default posting rules (2 posts a week, Mon and Wed).</span>
          <Link className="font-medium underline" to={`/clients/${client.id}/settings`}>Set rules</Link>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 md:gap-3">
        <div className="flex flex-1 items-center justify-between gap-1 md:flex-none">
          <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
          <h2 className="min-w-[10rem] text-center font-medium" aria-live="polite">{monthLabel(month)}</h2>
          <Button variant="outline" size="icon" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
        </div>
        {month !== thisMonth() && <Button variant="ghost" size="sm" onClick={() => setMonth(thisMonth())}>This month</Button>}
        {!isMobile && (
          <div className="ml-auto flex items-center rounded-md border bg-background p-0.5" role="group" aria-label="View">
            {[['grid', LayoutGrid, 'Grid'], ['list', List, 'List']].map(([k, Icon, label]) => (
              <button key={k} type="button" aria-pressed={view === k} onClick={() => setViewSaved(k)}
                className={cn('inline-flex h-8 items-center gap-1.5 rounded px-2.5 text-sm', view === k ? 'bg-muted font-medium' : 'text-muted-foreground')}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />{label}
              </button>
            ))}
          </div>
        )}
      </div>

      {isMobile ? (
        <details className="group rounded-xl border bg-card">
          <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-2 px-4 [&::-webkit-details-marker]:hidden">
            <span className="text-sm font-medium">Month brief{brief ? '' : ' (empty)'}</span>
            <ChevronRight className="h-4 w-4 text-muted-foreground transition group-open:rotate-90" aria-hidden="true" />
          </summary>
          <div className="space-y-2 px-4 pb-4">
            <label htmlFor="brief" className="sr-only">Brief for {monthLabel(month)}</label>
            {briefField}
            {counts}
          </div>
        </details>
      ) : (
        <section className="flex gap-4 rounded-xl border bg-card p-4" aria-label="Month brief">
          <div className="flex-1">
            <label htmlFor="brief" className="text-sm font-medium">Brief for {monthLabel(month)}</label>
            {briefField}
          </div>
          <div className="flex w-60 flex-col justify-end gap-2">
            {counts}
            {reels > rules.max_reels_per_month && <p className="text-xs text-amber-800">More reels than this client's monthly limit.</p>}
            {planButton({})}
            <Button variant="outline" onClick={() => addPost(`${month}-01`)}><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />Add post</Button>
          </div>
        </section>
      )}
      {isMobile && planButton({ className: 'w-full' })}
      {isMobile && reels > rules.max_reels_per_month && <p className="text-sm text-amber-800">More reels than this client's monthly limit.</p>}

      {postsQuery.isLoading
        ? <div className="flex items-center gap-2 py-16 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Loading {monthLabel(month)}…</div>
        : postsQuery.error
          ? <p className="text-sm text-destructive" role="alert">{postsQuery.error.message}</p>
          : isMobile
            ? <AgendaView month={month} posts={posts} slots={slots} tz={tz} onOpen={openPost} onAdd={addPost} flaggedIds={flaggedIds} />
            : view === 'grid'
              ? <MonthGrid month={month} posts={posts} slots={slots} tz={tz} onOpen={openPost} onAdd={addPost} flaggedIds={flaggedIds} />
              : <PostList posts={posts} tz={tz} onOpen={openPost} flaggedIds={flaggedIds} />}

      {isMobile && (
        <Button size="icon" aria-label="Add post" onClick={() => addPost(month === thisMonth() ? new Date().toLocaleDateString('en-CA') : `${month}-01`)}
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-20 h-14 w-14 rounded-full shadow-lg">
          <Plus className="h-6 w-6" />
        </Button>
      )}

      <ReviewPanel open={reviewOpen} onOpenChange={setReviewOpen} client={client} user={user} posts={posts} month={month} tz={tz}
        onOpenPost={(p) => { setReviewOpen(false); openPost(p); }} />
      <PostEditor
        clientId={clientId} post={editing} rules={rules} open={!!editing} onClose={() => setEditing(null)}
        onSave={async (body, { keepOpen = false } = {}) => { try { await savePost.mutateAsync({ ...body, keepOpen }); return true; } catch { return false; } }}
        onDelete={(p) => removePost.mutate(p)}
        saving={savePost.isPending} deleting={removePost.isPending}
        error={savePost.error?.message || removePost.error?.message}
      />
    </div>
  );
}
