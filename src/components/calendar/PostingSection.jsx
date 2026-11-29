/**
 * The post's posting, in the post editor.
 *  - Automatic (client has posting on): Schedule / Unschedule, then each channel's result with a
 *    link to the live post. Rules: saved, approved when the client requires it, a future time, a
 *    connected channel (see lib/posting.js; the server checks again).
 *  - Ready to post (always): the exact text for each channel to copy, the files to download, and
 *    "Mark as posted" with the live link, for posting by hand (TikTok, or clients without posting).
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarClock, Check, CheckCircle2, ChevronDown, Copy, Download, ExternalLink, Film, Loader2, Send, Undo2 } from 'lucide-react';
import { backend } from '@/api/backend';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import { PLATFORM_LABEL } from '@/lib/constants';
import { mediaUrl } from '@/lib/media';
import { postText, publishState, scheduleProblem, targets } from '@/lib/posting';
import { cn } from '@/lib/utils';

const fail = (title) => (err) => toast({ title, description: err.message, variant: 'destructive' });
const whenLabel = (iso, timeZone) => new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone });
const list = (names) => names.map((p) => PLATFORM_LABEL[p] || p).join(', ');

function CopyRow({ platform, text }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { toast({ title: 'Could not copy', description: 'Select the text and copy it instead.', variant: 'destructive' }); }
  };
  return (
    <div className="rounded-lg border bg-background p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{PLATFORM_LABEL[platform] || platform}</span>
        <Button type="button" variant="outline" className="h-10" onClick={copy}>{done ? <Check className="mr-1.5 h-4 w-4" /> : <Copy className="mr-1.5 h-4 w-4" />}{done ? 'Copied' : 'Copy text'}</Button>
      </div>
      <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap break-words text-xs text-muted-foreground">{text || 'No caption yet.'}</p>
    </div>
  );
}

function ReadyToPost({ post, client, onChanged }) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState('');
  const media = (post.media || []).filter((m) => m?.key);
  const auto = post.zernio_post_id && post.publish_status === 'scheduled';
  const mark = useMutation({
    mutationFn: (posted) => backend.posting.markPosted(post.id, posted, link),
    onSuccess: (_, posted) => { setLink(''); onChanged(); toast({ title: posted ? 'Marked as posted' : 'Marked as not posted' }); },
    onError: fail('Could not update'),
  });
  const manualDone = post.publish_status === 'posted' && !post.zernio_post_id;
  return (
    <div className="rounded-lg border">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-11 w-full items-center justify-between px-3 text-left text-sm font-medium">
        Ready to post<ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <div className="space-y-3 border-t p-3">
          <p className="text-xs text-muted-foreground">To post by hand: copy each channel&apos;s text and download the files.</p>
          {(post.platforms || []).map((p) => <CopyRow key={p} platform={p} text={postText(post, p, client?.rules?.utm)} />)}
          {media.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {media.map((m, i) => (
                <a key={m.key} href={mediaUrl(m.key)} download={m.name || `post-${i + 1}`} className="group relative block h-20 w-20 overflow-hidden rounded-lg border bg-muted" aria-label={`Download file ${i + 1}`}>
                  {String(m.mime || '').startsWith('video/')
                    ? <span className="flex h-full w-full items-center justify-center bg-slate-900 text-white"><Film className="h-5 w-5" /></span>
                    : <img src={mediaUrl(m.key)} alt="" className="h-full w-full object-cover" />}
                  <span className="absolute inset-x-0 bottom-0 flex items-center justify-center bg-black/60 py-0.5 text-white"><Download className="h-3.5 w-3.5" aria-hidden="true" /></span>
                </a>
              ))}
            </div>
          )}
          {!auto && (manualDone ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />Posted</span>
              {post.live_url && <a href={post.live_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">View post<ExternalLink className="h-3 w-3" aria-hidden="true" /></a>}
              <Button type="button" variant="ghost" className="ml-auto h-10" disabled={mark.isPending} onClick={() => mark.mutate(false)}><Undo2 className="mr-1.5 h-4 w-4" />Undo</Button>
            </div>
          ) : (
            <div className="space-y-2">
              <Input value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                placeholder="Link to the live post (optional)" aria-label="Link to the live post" className="h-11" />
              <Button type="button" variant="outline" className="h-11 w-full" disabled={mark.isPending} onClick={() => mark.mutate(true)}>
                {mark.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-4 w-4" />}Mark as posted
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function PostingSection({ post: initial, clientId, dirty = false }) {
  const queryClient = useQueryClient();
  const { data: post = initial } = useQuery({ queryKey: ['post', initial.id], queryFn: () => backend.posts.get(initial.id), refetchInterval: 30_000, initialData: initial, initialDataUpdatedAt: 0 });
  const { data: client } = useQuery({ queryKey: ['client', clientId], queryFn: () => backend.clients.get(clientId) });
  const setPost = (next) => {
    queryClient.setQueryData(['post', initial.id], next);
    queryClient.invalidateQueries({ queryKey: ['posts', clientId] });
  };
  const changed = () => { queryClient.invalidateQueries({ queryKey: ['post', initial.id] }); queryClient.invalidateQueries({ queryKey: ['posts', clientId] }); };

  const schedule = useMutation({ mutationFn: () => backend.posting.schedule(post.id), onSuccess: (p) => { setPost(p); toast({ title: 'Scheduled' }); }, onError: fail('Could not schedule') });
  const unschedule = useMutation({ mutationFn: () => backend.posting.unschedule(post.id), onSuccess: (p) => { setPost(p); toast({ title: 'Unscheduled' }); }, onError: fail('Could not unschedule') });

  // After its time, ask Zernio how it went (in case a webhook is late).
  const due = post.publish_status === 'scheduled' && post.zernio_post_id && Date.parse(post.scheduled_for) < Date.now();
  useEffect(() => {
    if (!due) return undefined;
    const check = () => backend.posting.refresh(post.id).then(setPost).catch(() => {});
    check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, [due, post.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!client) return null;
  const state = publishState(post);
  const { auto, manual } = targets(post, client.channels);
  const problem = scheduleProblem({ post, client, dirty });
  const tz = client.timezone;
  const results = post.publish_results || [];
  const icon = { scheduled: <CalendarClock className="h-4 w-4 text-sky-600" />, posted: <CheckCircle2 className="h-4 w-4 text-emerald-600" />, partial: <AlertTriangle className="h-4 w-4 text-amber-600" />, failed: <AlertTriangle className="h-4 w-4 text-destructive" />, draft: <Send className="h-4 w-4 text-muted-foreground" /> }[state.key];

  return (
    <section className="space-y-3 rounded-xl border p-3" aria-label="Posting">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 shrink-0" aria-hidden="true">{icon}</span>
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium">Posting</p>
          <p className="text-muted-foreground">
            {state.key === 'scheduled' && post.zernio_post_id && `Goes out ${whenLabel(post.scheduled_for, tz)} on ${list(results.map((r) => r.platform))}.`}
            {state.key === 'posted' && (post.zernio_post_id ? `Posted on ${list(results.map((r) => r.platform))}.` : 'Posted by hand.')}
            {state.key === 'partial' && 'Posted on some channels. See below.'}
            {state.key === 'failed' && 'It didn\'t go out. See below, fix it and schedule again.'}
            {state.key === 'draft' && (client.posting_enabled ? 'Not scheduled yet.' : 'Post it by hand with Ready to post, or turn on automatic posting for this client.')}
          </p>
        </div>
      </div>

      {results.length > 0 && state.key !== 'scheduled' && (
        <ul className="space-y-1.5 text-sm">
          {results.map((r) => (
            <li key={r.platform} className="flex flex-wrap items-center gap-x-2">
              <span className="font-medium">{PLATFORM_LABEL[r.platform] || r.platform}</span>
              {r.status === 'published'
                ? (r.url ? <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-emerald-700 underline underline-offset-2">View post<ExternalLink className="h-3 w-3" aria-hidden="true" /></a> : <span className="text-emerald-700">Posted</span>)
                : r.status === 'failed' ? <span className="text-destructive">{r.error || 'Didn\'t post'}</span> : <span className="text-muted-foreground">{r.status}</span>}
            </li>
          ))}
        </ul>
      )}

      {client.posting_enabled && (state.key === 'draft' || state.key === 'failed') && (
        <div className="space-y-1.5">
          <Button type="button" className="h-11 w-full" disabled={!!problem || schedule.isPending} onClick={() => schedule.mutate()}>
            {schedule.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CalendarClock className="mr-1.5 h-4 w-4" />}
            {post.scheduled_for ? `Schedule for ${whenLabel(post.scheduled_for, tz)}` : 'Schedule'}
          </Button>
          {problem && (
            <p className="text-xs text-muted-foreground">
              {problem}{problem.includes('client settings') && <> <Link to={`/clients/${clientId}/settings?tab=channels`} className="underline underline-offset-2">Open Channels</Link></>}
            </p>
          )}
          {!problem && auto.length > 0 && <p className="text-xs text-muted-foreground">Goes out on {list(auto.map((a) => a.platform))}.</p>}
        </div>
      )}
      {state.key === 'scheduled' && post.zernio_post_id && (
        <Button type="button" variant="outline" className="h-11 w-full" disabled={unschedule.isPending || due} onClick={() => unschedule.mutate()}>
          {unschedule.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{due ? 'Going out now…' : 'Unschedule'}
        </Button>
      )}
      {state.key === 'scheduled' && dirty && <p className="text-xs text-amber-800">Save to send your changes to the scheduled post.</p>}
      {client.posting_enabled && manual.length > 0 && (
        <p className="text-xs text-muted-foreground">{list(manual)} {manual.length === 1 ? 'isn\'t' : 'aren\'t'} posted automatically. Use Ready to post below.</p>
      )}

      <ReadyToPost post={post} client={client} onChanged={changed} />
    </section>
  );
}
