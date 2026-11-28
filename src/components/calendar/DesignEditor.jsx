/**
 * Full-screen design editor. Chat: ask for a change in plain words ("make the logo smaller");
 * each change becomes a new version, nothing is overwritten. Edit (direct changes) comes next.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, Check, Loader2, MessageSquare, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { backend } from '@/api/backend';
import { useEntitlement } from '@/hooks/useEntitlement';
import { Button } from '@/components/ui/button';
import { designInUse, designVersions, EDIT_CREDITS, editThread, slidesOf, withDesign } from '@/lib/design';
import { mediaUrl } from '@/lib/media';
import { cn } from '@/lib/utils';
import ImageViewer from './ImageViewer';
import { EditPanel, EditPreview, useHandEdit } from './DesignEditTab';

const SUGGESTIONS = ['Make the logo smaller', 'Shorten the headline', 'Move the text to the top', 'Use the brand accent color for the button', 'Make the photo brighter'];

function Bubble({ mine, children }) {
  return (
    <div className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
      <div className={cn('max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm', mine ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md bg-muted')}>{children}</div>
    </div>
  );
}

export default function DesignEditor({ open, onOpenChange, clientId, post, form, startId, onUse }) {
  const queryClient = useQueryClient();
  const { data: entitlement } = useEntitlement();
  const { data: runs = [] } = useQuery({
    queryKey: ['design-runs', post.id],
    queryFn: () => backend.design.runs(post.id),
    refetchInterval: (q) => ((q.state.data || []).some((r) => r.status === 'running') ? 3000 : false),
    enabled: open,
  });
  const [currentId, setCurrentId] = useState(startId);
  const [tab, setTab] = useState('chat');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [waitingFor, setWaitingFor] = useState(null);
  const [viewing, setViewing] = useState(false);
  const [slide, setSlide] = useState(0);
  const endRef = useRef(null);
  useEffect(() => { if (open) { setCurrentId(startId); setError(''); } }, [open, startId]);

  const { list, number } = useMemo(() => designVersions(runs), [runs]);
  const current = list.find((r) => r.id === currentId) || list[list.length - 1];
  // A carousel is changed one slide at a time; everything below works on the selected slide.
  const slides = slidesOf(current);
  const isCarousel = Array.isArray(current?.slides) && slides.length > 1;
  const at = Math.min(slide, Math.max(0, slides.length - 1));
  const view = useMemo(() => (current && isCarousel
    ? { ...current, id: `${current.id}:${at}`, png_key: slides[at].png_key, photo_key: slides[at].photo_key, loadHtml: () => backend.design.slideHtml(current.id, at) }
    : current), [current, isCarousel, at]); // eslint-disable-line react-hooks/exhaustive-deps
  const slideName = isCarousel ? `slide ${at + 1} of version ${number.get(current.id)}` : `version ${current ? number.get(current.id) : ''}`;
  const thread = useMemo(() => editThread(runs, current?.id), [runs, current?.id]);
  const running = runs.find((r) => r.status === 'running');
  const { data: client } = useQuery({ queryKey: ['client', clientId], queryFn: () => backend.clients.get(clientId), enabled: open });
  const edit = useHandEdit({ version: view, client, post, versions: list });

  // When my edit finishes with a new version, show it.
  useEffect(() => {
    const done = waitingFor && runs.find((r) => r.id === waitingFor && r.status !== 'running');
    if (done) { if (done.png_key) { setCurrentId(done.id); if (done.slide_index != null) setSlide(done.slide_index); } setWaitingFor(null); }
  }, [runs, waitingFor]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [thread.length, running?.step, tab]);

  const send = useMutation({
    mutationFn: (instruction) => backend.design.start({ kind: 'edit', clientId, postId: post.id, parentId: current.id, instruction, slide: isCarousel ? at : undefined }),
    onMutate: () => setError(''),
    onSuccess: (run) => {
      setText(''); setWaitingFor(run.id);
      queryClient.invalidateQueries({ queryKey: ['design-runs', post.id] });
      queryClient.invalidateQueries({ queryKey: ['design-runs-client', clientId] });
      queryClient.invalidateQueries({ queryKey: ['entitlement'] });
    },
    onError: (err) => setError(err.message),
  });
  const saveManual = useMutation({
    mutationFn: ({ html, photoKey }) => backend.design.start({ kind: 'manual', clientId, postId: post.id, parentId: current.id, html, photoKey, slide: isCarousel ? at : undefined }),
    onMutate: () => setError(''),
    onSuccess: (run) => {
      setWaitingFor(run.id);
      queryClient.invalidateQueries({ queryKey: ['design-runs', post.id] });
      queryClient.invalidateQueries({ queryKey: ['design-runs-client', clientId] });
    },
    onError: (err) => setError(err.message),
  });
  const submit = (value = text) => { const v = value.trim(); if (v && current && !running && !send.isPending) send.mutate(v); };

  const inUse = current && designInUse(form.media, current);
  const cost = entitlement?.admin_unlimited ? '' : `${EDIT_CREDITS} credits per change · `;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[55] bg-black/40" />
        <DialogPrimitive.Content aria-describedby={undefined} onOpenAutoFocus={(e) => e.preventDefault()}
          className="fixed inset-0 z-[55] flex flex-col bg-background outline-none sm:inset-6 sm:mx-auto sm:max-w-3xl sm:rounded-2xl sm:border sm:shadow-xl">
          {/* Header */}
          <div className="flex items-center gap-2 border-b px-2 py-1.5 pt-[max(0.375rem,env(safe-area-inset-top))]">
            <DialogPrimitive.Close aria-label="Close" className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted"><X className="h-5 w-5" /></DialogPrimitive.Close>
            <DialogPrimitive.Title className="min-w-0 flex-1 truncate font-semibold">Edit design{current ? ` · version ${number.get(current.id)}` : ''}</DialogPrimitive.Title>
            {current && (
              <Button type="button" size="sm" className="h-10" disabled={inUse || !!running} onClick={() => { onUse(withDesign(form.media, current), current.id); onOpenChange(false); }}>
                <Check className="mr-1 h-4 w-4" aria-hidden="true" />{inUse ? 'In use' : 'Use this'}
              </Button>
            )}
          </div>

          <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
            {/* The design */}
            <div className="shrink-0 border-b bg-muted/40 p-3 sm:w-[46%] sm:border-b-0 sm:border-r">
              {current && tab === 'edit' && !running ? (
                <div className="mx-auto h-[34dvh] sm:h-auto sm:w-full" style={{ aspectRatio: '4 / 5' }}><EditPreview edit={edit} /></div>
              ) : current && (
                <button type="button" onClick={() => setViewing(true)} aria-label="View full screen" className="relative mx-auto block h-[34dvh] sm:h-auto sm:w-full" style={{ aspectRatio: '4 / 5' }}>
                  <img src={mediaUrl(view.png_key)} alt={`Design ${slideName}`} className="h-full w-full rounded-lg border bg-muted object-contain" />
                  {running && (
                    <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-lg bg-background/75 text-sm font-medium backdrop-blur-[2px]" role="status">
                      <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />{running.step || 'Working'}…
                    </span>
                  )}
                </button>
              )}
              {list.length > 1 && (
                <div className="mt-2 flex justify-center gap-1.5 overflow-x-auto" role="radiogroup" aria-label="Versions">
                  {list.map((r) => (
                    <button key={r.id} type="button" role="radio" aria-checked={r.id === current?.id} onClick={() => setCurrentId(r.id)}
                      className={cn('h-8 min-w-8 shrink-0 rounded-full border px-2 text-xs tabular-nums', r.id === current?.id ? 'border-primary bg-primary text-primary-foreground' : 'bg-background')}>
                      {number.get(r.id)}
                    </button>
                  ))}
                </div>
              )}
              {isCarousel && (
                <div className="mt-2 flex justify-center gap-1.5 overflow-x-auto pb-0.5" role="radiogroup" aria-label="Slides">
                  {slides.map((s, i) => (
                    <button key={s.png_key} type="button" role="radio" aria-checked={i === at} aria-label={`Slide ${i + 1}`} onClick={() => setSlide(i)}
                      className={cn('relative h-12 w-10 shrink-0 overflow-hidden rounded-md border-2', i === at ? 'border-primary' : 'border-transparent opacity-70')}>
                      <img src={mediaUrl(s.png_key)} alt="" className="h-full w-full object-cover" />
                      <span className="absolute bottom-0 right-0 rounded-tl bg-black/60 px-1 text-[9px] text-white">{i + 1}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Tabs */}
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="grid grid-cols-2 border-b" role="tablist">
                {[['chat', 'Chat', MessageSquare], ['edit', 'Edit', SlidersHorizontal]].map(([k, label, Icon]) => (
                  <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                    className={cn('flex h-11 items-center justify-center gap-1.5 border-b-2 text-sm font-medium', tab === k ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground')}>
                    <Icon className="h-4 w-4" aria-hidden="true" />{label}
                  </button>
                ))}
              </div>

              {tab === 'chat' ? (
                <>
                  <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3" aria-live="polite">
                    {thread.length === 0 && (
                      <div className="space-y-3 py-2">
                        <p className="text-sm text-muted-foreground">Tell me what to change on {slideName}. I&apos;ll keep everything else and stay on brand. Every change is saved as a new version.</p>
                        <div className="flex flex-wrap gap-2">
                          {SUGGESTIONS.map((sug) => (
                            <button key={sug} type="button" onClick={() => setText(sug)} className="min-h-9 rounded-full border bg-background px-3 text-sm hover:bg-muted">{sug}</button>
                          ))}
                        </div>
                      </div>
                    )}
                    {thread.map((r) => (r.kind === 'manual' ? (
                      <p key={r.id} className="text-center text-xs text-muted-foreground">
                        {r.status === 'running' ? 'Saving your hand edits…' : <>Edited by hand · <button type="button" className="font-medium text-primary" onClick={() => setCurrentId(r.id)}>version {number.get(r.id)}</button></>}
                      </p>
                    ) : (
                      <div key={r.id} className="space-y-2">
                        <Bubble mine>{r.slide_index != null && <span className="mb-0.5 block text-[11px] opacity-80">Slide {r.slide_index + 1}</span>}{r.instruction}</Bubble>
                        {r.status === 'running' ? (
                          <Bubble><span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{r.step || 'Working'}…</span></Bubble>
                        ) : (
                          <Bubble>
                            <span className="block whitespace-pre-line">{r.reply || r.error || 'Done.'}</span>
                            {r.png_key && (
                              <button type="button" onClick={() => setCurrentId(r.id)} className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-primary">
                                <Sparkles className="h-3 w-3" aria-hidden="true" />{r.id === current?.id ? `Showing version ${number.get(r.id)}` : `See version ${number.get(r.id)}`}
                              </button>
                            )}
                          </Bubble>
                        )}
                      </div>
                    )))}
                    {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
                    <div ref={endRef} />
                  </div>
                  <form className="border-t p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]" onSubmit={(e) => { e.preventDefault(); submit(); }}>
                    <div className="flex items-end gap-2">
                      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={1000} aria-label="Ask for a change"
                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); submit(); } }}
                        placeholder={running ? 'Working on the last change…' : `Change ${slideName}…`}
                        className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border bg-background px-3.5 py-2.5 text-base outline-none focus:ring-2 focus:ring-ring" />
                      <Button type="submit" size="icon" className="h-11 w-11 shrink-0 rounded-full" aria-label="Send" disabled={!text.trim() || !!running || send.isPending || !current}>
                        {send.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : <ArrowUp className="h-5 w-5" />}
                      </Button>
                    </div>
                    <p className="mt-1 px-1 text-[11px] text-muted-foreground">{cost}Changes take about a minute.</p>
                  </form>
                </>
              ) : (
                <>
                  {error && <p className="px-3 pt-2 text-sm text-destructive" role="alert">{error}</p>}
                  {running ? (
                    <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{running.step || 'Working'}… Your new version will show up here.</p>
                  ) : current && <EditPanel edit={edit} saving={saveManual.isPending} onSave={(html, photoKey) => saveManual.mutate({ html, photoKey })} />}
                </>
              )}
            </div>
          </div>
          {current && <ImageViewer srcs={slides.map((s) => mediaUrl(s.png_key))} start={at} alt={`Design version ${number.get(current.id)}`} open={viewing} onOpenChange={setViewing} />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
