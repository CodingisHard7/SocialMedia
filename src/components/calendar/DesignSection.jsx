/**
 * "Design with AI" in the post editor: one design per run, "Try another" for a new one,
 * "Use this design" puts it first in the post's images. Runs take a few minutes and keep
 * going if the editor or the app is closed.
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Expand, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { backend } from '@/api/backend';
import { useEntitlement } from '@/hooks/useEntitlement';
import { Button } from '@/components/ui/button';
import { DESIGN_CREDITS, unsavedForDesign, withDesign } from '@/lib/design';
import { mediaUrl } from '@/lib/media';
import { cn } from '@/lib/utils';
import ImageViewer from './ImageViewer';

export default function DesignSection({ clientId, post, form, onUse }) {
  const queryClient = useQueryClient();
  const { data: entitlement } = useEntitlement();
  const [picked, setPicked] = useState(null);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState(false);
  const { data: runs = [] } = useQuery({
    queryKey: ['design-runs', post.id],
    queryFn: () => backend.design.runs(post.id),
    refetchInterval: (q) => ((q.state.data || []).some((r) => r.status === 'running') ? 3000 : false),
  });
  const start = useMutation({
    mutationFn: (newPhoto = false) => backend.design.start({ clientId, postId: post.id, newPhoto }),
    onMutate: () => setError(''),
    onSuccess: () => { setPicked(null); queryClient.invalidateQueries({ queryKey: ['design-runs', post.id] }); queryClient.invalidateQueries({ queryKey: ['design-runs-client', clientId] }); queryClient.invalidateQueries({ queryKey: ['entitlement'] }); },
    onError: (err) => setError(err.message),
  });

  if (['reel', 'story', 'video'].includes(form.format)) return null;
  const running = runs.find((r) => r.status === 'running');
  const ready = runs.filter((r) => r.status === 'ready' && r.png_key);
  const latestFailed = runs[0]?.status === 'failed' ? runs[0] : null;
  const shown = ready.find((r) => r.id === picked) || ready[0];
  const inUse = (key) => form.media.some((m) => m.key === key);
  const unsaved = unsavedForDesign(post, form);
  const cost = entitlement?.admin_unlimited ? '' : ` · ${DESIGN_CREDITS} credits`;

  const go = (newPhoto = false) => {
    if (unsaved) { setError('Save the post first, so the design uses your latest changes.'); return; }
    start.mutate(newPhoto);
  };
  // "Try another" keeps the last AI photo when the reviewer liked it; offer a fresh one too.
  const lastAiPhoto = ready.find((r) => r.photo_ai);
  const keepsPhoto = lastAiPhoto && lastAiPhoto.photo_ok !== false;

  return (
    <section className="space-y-3 rounded-xl border bg-gradient-to-br from-accent/40 to-transparent p-3 sm:p-4" aria-label="Design with AI">
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Design with AI</h3>
          <p className="text-xs text-muted-foreground">
            Uses the client&apos;s style guide, logo and {post.media?.some((m) => String(m.mime).startsWith('image/') && !m.design) ? 'this post\'s photo' : 'an AI photo'}. Takes 2–5 minutes; you can close this window.
          </p>
        </div>
      </div>

      {running && (
        <div className="flex items-center gap-3 rounded-lg border bg-background p-3 text-sm" role="status">
          <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" aria-hidden="true" />
          <span><span className="font-medium">{running.step || 'Starting'}…</span><span className="block text-xs text-muted-foreground">You can keep editing or close this window.</span></span>
        </div>
      )}

      {shown && (
        <div className="space-y-2">
          <button type="button" onClick={() => setViewing(true)} aria-label="View full screen" className="group relative mx-auto block w-full max-w-sm">
            <img src={mediaUrl(shown.png_key)} alt="AI design for this post" className="w-full rounded-lg border bg-muted" style={{ aspectRatio: '4 / 5' }} />
            <span className="absolute bottom-2 right-2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white"><Expand className="h-4 w-4" aria-hidden="true" /></span>
          </button>
          <ImageViewer src={mediaUrl(shown.png_key)} alt="AI design for this post" open={viewing} onOpenChange={setViewing} />
          {shown.rationale && <p className="mx-auto max-w-sm text-xs text-muted-foreground">{shown.rationale}</p>}
          {shown.score != null && (
            <details className="mx-auto max-w-sm rounded-lg border bg-background p-2.5 text-xs">
              <summary className="cursor-pointer font-medium">AI review: {shown.score}/10{shown.score < 7 ? ' · needs work' : ''}</summary>
              {shown.issues?.length ? <ul className="mt-2 list-disc space-y-1 pl-4 text-muted-foreground">{shown.issues.slice(0, 6).map((i) => <li key={i}>{i}</li>)}</ul> : <p className="mt-2 text-muted-foreground">No issues found.</p>}
            </details>
          )}
          {ready.length > 1 && (
            <div className="mx-auto flex max-w-sm gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label="Earlier designs">
              {ready.map((r, i) => (
                <button key={r.id} type="button" role="radio" aria-checked={r.id === shown.id} aria-label={`Design ${ready.length - i}`} onClick={() => setPicked(r.id)}
                  className={cn('relative h-16 w-[52px] shrink-0 overflow-hidden rounded-md border-2', r.id === shown.id ? 'border-primary' : 'border-transparent opacity-70')}>
                  <img src={mediaUrl(r.png_key)} alt="" className="h-full w-full object-cover" />
                  {inUse(r.png_key) && <Check className="absolute right-0.5 top-0.5 h-3.5 w-3.5 rounded-full bg-primary p-0.5 text-primary-foreground" aria-hidden="true" />}
                </button>
              ))}
            </div>
          )}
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
        {shown && (
          <Button type="button" className="h-11 sm:flex-1" disabled={inUse(shown.png_key)} onClick={() => onUse(withDesign(form.media, shown))}>
            <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />{inUse(shown.png_key) ? 'In use (save to keep)' : 'Use this design'}
          </Button>
        )}
        <Button type="button" variant={shown ? 'outline' : 'default'} className="h-11 sm:flex-1" disabled={!!running || start.isPending} onClick={() => go(false)}>
          {start.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : shown ? <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" /> : <Sparkles className="mr-1.5 h-4 w-4" aria-hidden="true" />}
          {shown ? 'Try another' : 'Design this post'}{cost}
        </Button>
      </div>
      {keepsPhoto && !running && (
        <p className="text-center text-xs text-muted-foreground">
          Try another keeps the same photo.{' '}
          <button type="button" className="font-medium text-primary underline-offset-2 hover:underline disabled:opacity-50" disabled={start.isPending} onClick={() => go(true)}>Use a new photo instead</button>
        </p>
      )}
    </section>
  );
}
