/**
 * "Design with AI" in the post editor: one design per run, "Try another" for a new one,
 * "Use this design" puts it first in the post's images. Runs take a few minutes and keep
 * going if the editor or the app is closed.
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Expand, ImagePlus, Loader2, MessageSquare, RefreshCw, Sparkles } from 'lucide-react';
import { backend } from '@/api/backend';
import { useEntitlement } from '@/hooks/useEntitlement';
import { Button } from '@/components/ui/button';
import { DESIGN_CREDITS, designVersions, unsavedForDesign, withDesign } from '@/lib/design';
import { mediaUrl } from '@/lib/media';
import { cn } from '@/lib/utils';
import ImageViewer from './ImageViewer';
import DesignLoading from './DesignLoading';
import DesignEditor from './DesignEditor';
import PhotoPicker from './PhotoPicker';
import { ago } from '@/lib/admin';

export default function DesignSection({ clientId, post, form, onUse }) {
  const queryClient = useQueryClient();
  const { data: entitlement } = useEntitlement();
  const [picked, setPicked] = useState(null);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState(null);
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const { data: runs = [] } = useQuery({
    queryKey: ['design-runs', post.id],
    queryFn: () => backend.design.runs(post.id),
    refetchInterval: (q) => ((q.state.data || []).some((r) => r.status === 'running') ? 3000 : false),
  });
  const start = useMutation({
    mutationFn: ({ photoMode, photoKey, newPhoto = false }) => backend.design.start({ clientId, postId: post.id, photoMode, photoKey, newPhoto }),
    onMutate: () => setError(''),
    onSuccess: () => { setPicked(null); setPicking(false); queryClient.invalidateQueries({ queryKey: ['design-runs', post.id] }); queryClient.invalidateQueries({ queryKey: ['design-runs-client', clientId] }); queryClient.invalidateQueries({ queryKey: ['entitlement'] }); },
    onError: (err) => { setError(err.message); setPicking(false); },
  });

  if (['reel', 'story', 'video'].includes(form.format)) return null;
  const running = runs.find((r) => r.status === 'running');
  const ready = runs.filter((r) => r.status === 'ready' && r.png_key);
  const latestFailed = runs[0]?.status === 'failed' ? runs[0] : null;
  const newest = ready[0];
  const shown = ready.find((r) => r.id === picked) || newest;
  const { list: history, number: order } = designVersions(runs); // oldest first, new designs and chat edits
  // Show the strip once there's something to compare, or while a new one is on its way.
  const showStrip = running ? history.length > 0 : history.length > 1;
  const inUse = (key) => form.media.some((m) => m.key === key);
  const unsaved = unsavedForDesign(post, form);
  const cost = entitlement?.admin_unlimited ? '' : ` · ${DESIGN_CREDITS} credits`;

  const go = (opts) => {
    if (unsaved) { setError('Save the post first, so the design uses your latest changes.'); setPicking(false); return; }
    start.mutate(opts);
  };
  // The photo the shown design used: the user's own, or an AI photo. "Try another" keeps it.
  const ownShown = shown && !shown.photo_ai && shown.photo_key ? shown.photo_key : null;
  const lastAiPhoto = ready.find((r) => r.photo_ai);
  const keepsAiPhoto = lastAiPhoto && lastAiPhoto.photo_ok !== false;
  const tryAnother = () => (ownShown ? go({ photoMode: 'own', photoKey: ownShown }) : go({ photoMode: 'ai' }));
  const postPhotos = (form.media || []).filter((m) => String(m.mime).startsWith('image/') && !m.design).map((m) => m.key);
  const link = 'font-medium text-primary underline-offset-2 hover:underline disabled:opacity-50';

  return (
    <section className="min-w-0 space-y-3 rounded-xl border bg-gradient-to-br from-accent/40 to-transparent p-3 sm:p-4" aria-label="Design with AI">
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Design with AI</h3>
          <p className="text-xs text-muted-foreground">
            Uses the client&apos;s style guide and logo, with an AI photo or one of yours. Takes 3–6 minutes; you can close this window.
          </p>
        </div>
      </div>

      {/* The stage: a loader while a new design is being made, otherwise the selected design. */}
      {running ? <DesignLoading run={running} /> : shown && (
        <div className="space-y-2">
          <button type="button" onClick={() => setViewing(shown.png_key)} aria-label="View full screen" className="group relative mx-auto block w-full max-w-sm">
            <img src={mediaUrl(shown.png_key)} alt="AI design for this post" className="w-full rounded-lg border bg-muted" style={{ aspectRatio: '4 / 5' }} />
            <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white">
              {shown.id === newest?.id ? 'Newest' : `Version ${order.get(shown.id)} · earlier`}
            </span>
            <span className="absolute bottom-2 right-2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white"><Expand className="h-4 w-4" aria-hidden="true" /></span>
          </button>
          {shown.rationale && <p className="mx-auto max-w-sm text-xs text-muted-foreground">{shown.rationale}</p>}
          {shown.score != null && (
            <details className="mx-auto max-w-sm rounded-lg border bg-background p-2.5 text-xs">
              <summary className="cursor-pointer font-medium">AI review: {shown.score}/10{shown.score < 7 ? ' · needs work' : ''}</summary>
              {shown.issues?.length ? <ul className="mt-2 list-disc space-y-1 pl-4 text-muted-foreground">{shown.issues.slice(0, 6).map((i) => <li key={i}>{i}</li>)}</ul> : <p className="mt-2 text-muted-foreground">No issues found.</p>}
            </details>
          )}
        </div>
      )}
      <ImageViewer src={viewing ? mediaUrl(viewing) : ''} alt="AI design for this post" open={!!viewing} onOpenChange={(o) => !o && setViewing(null)} />

      {/* Every design for this post, oldest first. While a new one is being made, all finished ones live here. */}
      {showStrip && (
        <div className="mx-auto max-w-sm">
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">{running ? 'Your designs so far' : 'All designs'} · tap to {running ? 'view' : 'compare'}</p>
          <div className="flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label="All designs, oldest first">
            {history.map((r) => {
              const selected = !running && r.id === shown?.id;
              return (
                <button key={r.id} type="button" role="radio" aria-checked={selected} aria-label={`Version ${order.get(r.id)}${r.kind === 'edit' || r.kind === 'manual' ? ', edited' : ''}, ${ago(r.created_at)}`}
                  onClick={() => (running ? setViewing(r.png_key) : setPicked(r.id))}
                  className={cn('relative w-[72px] shrink-0 text-left', !selected && 'opacity-75')}>
                  <span className={cn('block h-20 overflow-hidden rounded-md border-2', selected ? 'border-primary' : 'border-transparent')}>
                    <img src={mediaUrl(r.png_key)} alt="" className="h-full w-full object-cover" />
                  </span>
                  {inUse(r.png_key) && <Check className="absolute right-1 top-1 h-4 w-4 rounded-full bg-primary p-0.5 text-primary-foreground" aria-hidden="true" />}
                  <span className="mt-0.5 block whitespace-nowrap text-center text-[10px] leading-tight text-muted-foreground">#{order.get(r.id)}{r.kind === 'edit' || r.kind === 'manual' ? ' ✎' : ''} · {ago(r.created_at)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {latestFailed && !running && (
        <p className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>The last design didn&apos;t finish: {latestFailed.error || 'unknown error'} No credits were used.</span>
        </p>
      )}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}

      <div className="flex flex-col gap-2 sm:flex-row">
        {shown && !running && (
          <div className="flex gap-2 sm:flex-1">
            <Button type="button" className="h-11 flex-1" disabled={inUse(shown.png_key)} onClick={() => onUse(withDesign(form.media, shown))}>
              <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />{inUse(shown.png_key) ? 'In use' : 'Use this design'}
            </Button>
            <Button type="button" variant="outline" className="h-11 flex-1" onClick={() => setEditing(true)}>
              <MessageSquare className="mr-1.5 h-4 w-4" aria-hidden="true" />Edit
            </Button>
          </div>
        )}
        {shown || running ? (
          <Button type="button" variant="outline" className="h-11 sm:flex-1" disabled={!!running || start.isPending} onClick={tryAnother}>
            {start.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" />}
            {running ? 'Designing…' : 'Try another'}{running ? '' : cost}
          </Button>
        ) : (
          <>
            <Button type="button" className="h-11 sm:flex-1" disabled={start.isPending} onClick={() => go({ photoMode: 'ai' })}>
              {start.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="mr-1.5 h-4 w-4" aria-hidden="true" />}
              Design with AI image{cost}
            </Button>
            <Button type="button" variant="outline" className="h-11 sm:flex-1" disabled={start.isPending} onClick={() => setPicking(true)}>
              <ImagePlus className="mr-1.5 h-4 w-4" aria-hidden="true" />Design with my image
            </Button>
          </>
        )}
      </div>
      {shown && !running && (
        <p className="text-center text-xs text-muted-foreground">
          {ownShown ? 'Try another keeps your photo. ' : keepsAiPhoto ? 'Try another keeps the same photo. ' : ''}
          {ownShown
            ? <button type="button" className={link} disabled={start.isPending} onClick={() => setPicking(true)}>Use a different photo</button>
            : keepsAiPhoto && <button type="button" className={link} disabled={start.isPending} onClick={() => go({ photoMode: 'ai', newPhoto: true })}>Use a new AI photo</button>}
          {(ownShown || keepsAiPhoto) && ' · '}
          {ownShown
            ? <button type="button" className={link} disabled={start.isPending} onClick={() => go({ photoMode: 'ai' })}>Use an AI image</button>
            : <button type="button" className={link} disabled={start.isPending} onClick={() => setPicking(true)}>Use my image</button>}
        </p>
      )}
      <PhotoPicker open={picking} onOpenChange={setPicking} clientId={clientId} photos={postPhotos} current={ownShown}
        onPick={(key) => go({ photoMode: 'own', photoKey: key })} />
      {shown && (
        <DesignEditor open={editing} onOpenChange={setEditing} clientId={clientId} post={post} form={form} startId={shown.id}
          onUse={(media, id) => { onUse(media); setPicked(id); }} />
      )}
    </section>
  );
}
