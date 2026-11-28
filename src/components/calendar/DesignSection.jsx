/**
 * "Design with AI" in the post editor: one design per run, "Try another" for a new one,
 * "Use this design" puts it first in the post's images. Runs take a few minutes and keep
 * going if the editor or the app is closed.
 */
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Expand, ImagePlus, Loader2, MessageSquare, RefreshCw, Sparkles } from 'lucide-react';
import { backend } from '@/api/backend';
import { useEntitlement } from '@/hooks/useEntitlement';
import { Button } from '@/components/ui/button';
import { CAROUSEL_CREDITS, CAROUSEL_MAX_CREDITS, changedSince, DESIGN_CREDITS, designInUse, designVersions, slidesOf, unsavedForDesign, withDesign } from '@/lib/design';
import { mediaUrl } from '@/lib/media';
import { cn } from '@/lib/utils';
import ImageViewer from './ImageViewer';
import DesignLoading from './DesignLoading';
import DesignEditor from './DesignEditor';
import PhotoPicker from './PhotoPicker';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { ago } from '@/lib/admin';

export default function DesignSection({ clientId, post, form, onUse, onSave, saving = false }) {
  const queryClient = useQueryClient();
  const { data: entitlement } = useEntitlement();
  const [picked, setPicked] = useState(null);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState(null);
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [waiting, setWaiting] = useState(null); // a design to start once the post is saved
  const { data: runs = [] } = useQuery({
    queryKey: ['design-runs', post.id],
    queryFn: () => backend.design.runs(post.id),
    refetchInterval: (q) => ((q.state.data || []).some((r) => r.status === 'running') ? 3000 : false),
  });
  const start = useMutation({
    mutationFn: ({ photoMode, photoKey, photoKeys, newPhoto = false }) => backend.design.start({ clientId, postId: post.id, photoMode, photoKey, photoKeys, newPhoto }),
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
  const carousel = form.format === 'carousel';
  const cost = entitlement?.admin_unlimited ? '' : carousel ? ` · ${CAROUSEL_CREDITS}–${CAROUSEL_MAX_CREDITS} credits` : ` · ${DESIGN_CREDITS} credits`;
  const slides = slidesOf(shown);

  // The design reads the saved post, so unsaved changes are saved first (one tap in the popup).
  const go = (opts) => {
    setPicking(false);
    if (unsaved) { setWaiting(opts); return; }
    start.mutate(opts);
  };
  const saveAndGo = async () => {
    const opts = waiting;
    if (!(await onSave?.())) { setError('The post couldn\'t be saved. Check the fields above and try again.'); setWaiting(null); return; }
    setWaiting(null);
    start.mutate(opts);
  };
  // What changed on the post since the shown design was made from it.
  const stale = shown && !running ? changedSince(shown.source, form) : [];
  // The photos the shown design used: the user's own, or AI photos. "Try another" keeps them.
  const ownKeys = shown?.photo_mode === 'own' && shown.photo_keys?.length ? shown.photo_keys
    : shown && !Array.isArray(shown.slides) && !shown.photo_ai && shown.photo_key ? [shown.photo_key] : [];
  const ownShown = ownKeys[0] || null;
  const lastAiPhoto = ready.find((r) => r.photo_ai && !Array.isArray(r.slides));
  const keepsAiPhoto = !carousel && lastAiPhoto && lastAiPhoto.photo_ok !== false;
  const designWithOwn = (keys) => (carousel ? go({ photoMode: 'own', photoKeys: keys }) : go({ photoMode: 'own', photoKey: keys[0] }));
  const tryAnother = () => (ownShown ? designWithOwn(ownKeys) : go({ photoMode: 'ai' }));
  const view = (start = 0) => setViewing({ srcs: slides.map((x) => mediaUrl(x.png_key)), start });
  const postPhotos = (form.media || []).filter((m) => String(m.mime).startsWith('image/') && !m.design).map((m) => m.key);
  const link = 'font-medium text-primary underline-offset-2 hover:underline disabled:opacity-50';

  return (
    <section className="min-w-0 space-y-3 rounded-xl border bg-gradient-to-br from-accent/40 to-transparent p-3 sm:p-4" aria-label="Design with AI">
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Design with AI</h3>
          <p className="text-xs text-muted-foreground">
            {carousel ? 'Plans and designs 3–7 matching slides in the client\'s style, with your photos, AI photos or text-only slides. Takes 5–10 minutes' : 'Uses the client\'s style guide and logo, with an AI photo or one of yours. Takes 3–6 minutes'}; you can close this window.
          </p>
        </div>
      </div>

      {/* The stage: a loader while a new design is being made, otherwise the selected design. */}
      {running ? <DesignLoading run={running} carousel={carousel} /> : shown && (
        <div className="space-y-2">
          {slides.length > 1 ? (
            <CarouselStage slides={slides} label={shown.id === newest?.id ? 'Newest' : `Version ${order.get(shown.id)} · earlier`} onView={view} />
          ) : (
            <button type="button" onClick={() => view(0)} aria-label="View full screen" className="group relative mx-auto block w-full max-w-sm">
              <img src={mediaUrl(shown.png_key)} alt="AI design for this post" className="w-full rounded-lg border bg-muted" style={{ aspectRatio: '4 / 5' }} />
              <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white">
                {shown.id === newest?.id ? 'Newest' : `Version ${order.get(shown.id)} · earlier`}
              </span>
              <span className="absolute bottom-2 right-2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white"><Expand className="h-4 w-4" aria-hidden="true" /></span>
            </button>
          )}
          {shown.rationale && <p className="mx-auto max-w-sm text-xs text-muted-foreground">{shown.rationale}</p>}
          {shown.score != null && (
            <details className="mx-auto max-w-sm rounded-lg border bg-background p-2.5 text-xs">
              <summary className="cursor-pointer font-medium">AI review: {shown.score}/10{shown.score < 7 ? ' · needs work' : ''}</summary>
              {shown.issues?.length ? <ul className="mt-2 list-disc space-y-1 pl-4 text-muted-foreground">{shown.issues.slice(0, 6).map((i) => <li key={i}>{i}</li>)}</ul> : <p className="mt-2 text-muted-foreground">No issues found.</p>}
            </details>
          )}
        </div>
      )}
      {stale.length > 0 && (
        <p className="mx-auto flex max-w-sm gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900" role="status">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span><strong className="font-semibold">{stale.join(', ')} changed</strong> since this design was made, so it may not match the post anymore. Update it with <strong className="font-semibold">Edit</strong>, or tap <strong className="font-semibold">Try another</strong> for a new design.</span>
        </p>
      )}
      <ImageViewer srcs={viewing?.srcs || []} start={viewing?.start || 0} alt="AI design for this post" open={!!viewing} onOpenChange={(o) => !o && setViewing(null)} />

      {/* Every design for this post, oldest first. While a new one is being made, all finished ones live here. */}
      {showStrip && (
        <div className="mx-auto max-w-sm">
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">{running ? 'Your designs so far' : 'All designs'} · tap to {running ? 'view' : 'compare'}</p>
          <div className="flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label="All designs, oldest first">
            {history.map((r) => {
              const selected = !running && r.id === shown?.id;
              return (
                <button key={r.id} type="button" role="radio" aria-checked={selected} aria-label={`Version ${order.get(r.id)}${r.kind === 'edit' || r.kind === 'manual' ? ', edited' : ''}, ${ago(r.created_at)}`}
                  onClick={() => (running ? setViewing({ srcs: slidesOf(r).map((x) => mediaUrl(x.png_key)), start: 0 }) : setPicked(r.id))}
                  className={cn('relative w-[72px] shrink-0 text-left', !selected && 'opacity-75')}>
                  <span className={cn('block h-20 overflow-hidden rounded-md border-2', selected ? 'border-primary' : 'border-transparent')}>
                    <img src={mediaUrl(r.png_key)} alt="" className="h-full w-full object-cover" />
                  </span>
                  {Array.isArray(r.slides) && <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[10px] font-medium text-white">{r.slides.length} slides</span>}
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
            <Button type="button" className="h-11 flex-1" disabled={designInUse(form.media, shown)} onClick={() => onUse(withDesign(form.media, shown))}>
              <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />{designInUse(form.media, shown) ? 'In use' : slides.length > 1 ? 'Use these slides' : 'Use this design'}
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
              {carousel ? 'Design carousel with AI' : 'Design with AI image'}{cost}
            </Button>
            <Button type="button" variant="outline" className="h-11 sm:flex-1" disabled={start.isPending} onClick={() => setPicking(true)}>
              <ImagePlus className="mr-1.5 h-4 w-4" aria-hidden="true" />{carousel ? 'Design with my photos' : 'Design with my image'}
            </Button>
          </>
        )}
      </div>
      {shown && !running && (
        <p className="text-center text-xs text-muted-foreground">
          {ownShown ? `Try another keeps your photo${ownKeys.length > 1 ? 's' : ''}. ` : keepsAiPhoto ? 'Try another keeps the same photo. ' : ''}
          {ownShown
            ? <button type="button" className={link} disabled={start.isPending} onClick={() => setPicking(true)}>{carousel ? 'Use different photos' : 'Use a different photo'}</button>
            : keepsAiPhoto && <button type="button" className={link} disabled={start.isPending} onClick={() => go({ photoMode: 'ai', newPhoto: true })}>Use a new AI photo</button>}
          {(ownShown || keepsAiPhoto) && ' · '}
          {ownShown
            ? <button type="button" className={link} disabled={start.isPending} onClick={() => go({ photoMode: 'ai' })}>{carousel ? 'Let AI pick the photos' : 'Use an AI image'}</button>
            : <button type="button" className={link} disabled={start.isPending} onClick={() => setPicking(true)}>{carousel ? 'Use my photos' : 'Use my image'}</button>}
        </p>
      )}
      <PhotoPicker open={picking} onOpenChange={setPicking} clientId={clientId} photos={postPhotos} current={ownShown}
        multiple={carousel} initial={ownKeys.length ? ownKeys : postPhotos} onPick={(picked) => designWithOwn(Array.isArray(picked) ? picked : [picked])} />
      {shown && (
        <DesignEditor open={editing} onOpenChange={setEditing} clientId={clientId} post={post} form={form} startId={shown.id}
          onUse={(media, id) => { onUse(media); setPicked(id); }} />
      )}
      <AlertDialog open={!!waiting} onOpenChange={(o) => !o && !saving && setWaiting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save your changes first?</AlertDialogTitle>
            <AlertDialogDescription>The design is made from the saved post. Save your changes now and the design starts right after.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11" disabled={saving}>Not now</AlertDialogCancel>
            <AlertDialogAction className="h-11" disabled={saving} onClick={(e) => { e.preventDefault(); saveAndGo(); }}>
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />}Save and design
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/** A carousel design: swipe through the slides; tap one to see it full screen. */
function CarouselStage({ slides, label, onView }) {
  const [at, setAt] = useState(0);
  const strip = useRef(null);
  const onScroll = (e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)));
  const goTo = (i) => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: 'smooth' });
  return (
    <div className="mx-auto w-full max-w-sm">
      <div className="relative">
        <div ref={strip} onScroll={onScroll} className="flex snap-x snap-mandatory overflow-x-auto rounded-lg border bg-muted [scrollbar-width:none]" aria-label="Slides">
          {slides.map((s, i) => (
            <button key={s.png_key} type="button" onClick={() => onView(i)} aria-label={`Slide ${i + 1} of ${slides.length}, view full screen`} className="w-full shrink-0 snap-center">
              <img src={mediaUrl(s.png_key)} alt="" className="w-full" style={{ aspectRatio: '4 / 5' }} loading={i ? 'lazy' : 'eager'} />
            </button>
          ))}
        </div>
        <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white">{label} · {at + 1}/{slides.length}</span>
        <span className="pointer-events-none absolute bottom-2 right-2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white"><Expand className="h-4 w-4" aria-hidden="true" /></span>
      </div>
      <div className="mt-1 flex justify-center" role="tablist" aria-label="Pick a slide">
        {slides.map((s, i) => (
          <button key={s.png_key} type="button" role="tab" aria-selected={i === at} aria-label={`Slide ${i + 1}`} onClick={() => goTo(i)} className="flex h-8 w-6 items-center justify-center">
            <span className={cn('block h-2 w-2 rounded-full', i === at ? 'bg-primary' : 'bg-muted-foreground/30')} />
          </button>
        ))}
      </div>
    </div>
  );
}
