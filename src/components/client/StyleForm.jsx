/**
 * Client settings → Style: what AI designs should look like.
 * Example posts and/or the client's website → an AI-written style guide the user can edit,
 * plus the switch for AI photos.
 */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Globe, ImagePlus, Loader2, Sparkles, X } from 'lucide-react';
import { backend } from '@/api/backend';
import { useAuth } from '@/lib/AuthContext';
import { useEntitlement } from '@/hooks/useEntitlement';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import { FormSection } from '@/components/forms/Fields';
import { MAX_EXAMPLES, STYLE_CREDITS, shrinkImage } from '@/lib/design';
import { deleteMedia, mediaUrl, uploadMedia } from '@/lib/media';
import { displayUrl } from '@/lib/url';

export default function StyleForm({ client }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: entitlement } = useEntitlement();
  const styleQuery = useQuery({ queryKey: ['style', client.id], queryFn: () => backend.styles.get(client.id) });
  const style = styleQuery.data;
  const building = style?.status === 'building';
  const runQuery = useQuery({
    queryKey: ['style-run', client.id],
    queryFn: () => backend.design.latestStyleRun(client.id),
    refetchInterval: building ? 3000 : false,
  });
  const run = runQuery.data;
  const [guide, setGuide] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setGuide(style?.guide || ''); }, [style?.guide]);
  // When the run finishes, reload the guide.
  useEffect(() => {
    if (building && run && run.status !== 'running') queryClient.invalidateQueries({ queryKey: ['style', client.id] });
  }, [building, run, client.id, queryClient]);

  const refresh = () => { queryClient.invalidateQueries({ queryKey: ['style', client.id] }); queryClient.invalidateQueries({ queryKey: ['style-run', client.id] }); };
  const save = useMutation({
    mutationFn: (patch) => backend.styles.save(user.id, client.id, patch),
    onSuccess: (row) => queryClient.setQueryData(['style', client.id], row),
  });
  const build = useMutation({
    mutationFn: () => backend.design.start({ kind: 'style', clientId: client.id }),
    onMutate: () => setError(''),
    onSuccess: () => { refresh(); queryClient.invalidateQueries({ queryKey: ['entitlement'] }); },
    onError: (err) => setError(err.message),
  });

  const examples = style?.reference_keys || [];
  const addExamples = async (files) => {
    if (!files.length) return;
    setBusy(true); setError('');
    try {
      const room = MAX_EXAMPLES - examples.length;
      if (files.length > room) throw new Error(`You can add ${room} more example${room === 1 ? '' : 's'} (up to ${MAX_EXAMPLES}).`);
      const keys = [];
      for (const f of files) keys.push((await uploadMedia(client.id, await shrinkImage(f))).key);
      await save.mutateAsync({ reference_keys: [...examples, ...keys] });
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const removeExample = async (key) => {
    await save.mutateAsync({ reference_keys: examples.filter((k) => k !== key) });
    deleteMedia(key).catch(() => {});
  };

  if (styleQuery.isLoading) return <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Loading" />;
  const canBuild = examples.length > 0 || client.website;
  const failed = style?.status === 'failed';

  return (
    <div className="space-y-6">
      <FormSection title="Example posts" hint={`Screenshots of ${client.name}'s best recent posts (up to ${MAX_EXAMPLES}). The AI copies their look.`}>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {examples.map((key) => (
            <li key={key} className="relative aspect-[4/5] overflow-hidden rounded-lg border bg-muted">
              <img src={mediaUrl(key)} alt="Example post" className="h-full w-full object-cover" />
              <button type="button" aria-label="Remove example" onClick={() => removeExample(key)}
                className="absolute right-1 top-1 inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-destructive shadow">
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
          {examples.length < MAX_EXAMPLES && (
            <li>
              <label className={`flex aspect-[4/5] cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-center text-xs text-muted-foreground hover:bg-muted/40 ${busy ? 'pointer-events-none opacity-60' : ''}`}>
                {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <ImagePlus className="h-5 w-5" aria-hidden="true" />}
                {busy ? 'Uploading…' : 'Add'}
                <input type="file" accept="image/png,image/jpeg,image/webp" multiple className="sr-only" disabled={busy}
                  onChange={(e) => { const files = [...(e.target.files || [])]; e.target.value = ''; addExamples(files); }} />
              </label>
            </li>
          )}
        </ul>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Globe className="h-3.5 w-3.5" aria-hidden="true" />
          {client.website ? <>The AI also looks at {displayUrl(client.website)}.</> : 'Add the client\'s website under Details so the AI can look at it too.'}
        </p>
      </FormSection>

      <FormSection title="Style guide" hint="What every AI design follows. Build it from the examples and website, then edit anything.">
        {building ? (
          <div className="flex items-center gap-3 rounded-lg border bg-background p-3 text-sm" role="status">
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" aria-hidden="true" />
            <span><span className="font-medium">{run?.step || 'Starting'}…</span><span className="block text-xs text-muted-foreground">About a minute. You can leave this page.</span></span>
          </div>
        ) : (
          <Button type="button" variant={style?.guide ? 'outline' : 'default'} className="h-11 w-full sm:w-auto" disabled={!canBuild || build.isPending} onClick={() => build.mutate()}>
            {build.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="mr-1.5 h-4 w-4" aria-hidden="true" />}
            {style?.guide ? 'Rebuild style guide' : 'Build style guide'}{entitlement?.admin_unlimited ? '' : ` · ${STYLE_CREDITS} credits`}
          </Button>
        )}
        {!canBuild && <p className="text-xs text-muted-foreground">Add example posts or a website first.</p>}
        {failed && !building && (
          <p className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{style.error || 'The style guide could not be built.'} No credits were used.
          </p>
        )}
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <Textarea aria-label="Style guide" rows={14} value={guide} disabled={building} onChange={(e) => setGuide(e.target.value)}
          placeholder="No style guide yet. Build one above, or write how this client's posts should look: layouts, fonts, colors, photos, logo, call to action, do's and don'ts."
          className="font-mono text-sm" />
        {guide !== (style?.guide || '') && (
          <div className="flex gap-2">
            <Button type="button" className="h-11" disabled={save.isPending} onClick={() => save.mutate({ guide }, { onSuccess: () => toast({ title: 'Style guide saved' }) })}>Save guide</Button>
            <Button type="button" variant="ghost" className="h-11" onClick={() => setGuide(style?.guide || '')}>Undo</Button>
          </div>
        )}
      </FormSection>

      <FormSection title="Photos">
        <label className="flex items-start gap-3 text-sm">
          <Switch checked={style?.ai_photos !== false} onCheckedChange={(v) => save.mutate({ ai_photos: v })} className="mt-0.5" />
          <span>AI photos<span className="block text-xs text-muted-foreground">When a post has no photo, the AI makes one (never with text or logos). Turn off for clients who only allow their own photos.</span></span>
        </label>
      </FormSection>
    </div>
  );
}
