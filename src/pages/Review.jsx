/**
 * The client review link (/review/<token>): no login. The client sees the posts their social media
 * manager sent for review, as they'll be published, and approves each one or chats about it.
 * Mobile first: most clients open this from a text or an email on their phone.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ArrowUp, Check, CheckCircle2, Loader2, MessageCircle, Paperclip, X } from 'lucide-react';
import { distinctVersions, logoSrc, review, saveName, savedName, whenLabel } from '@/api/review';
import { mediaUrl } from '@/lib/media';
import { PLATFORM_LABEL } from '@/lib/constants';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import ImageViewer from '@/components/calendar/ImageViewer';

const monthLabel = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function Media({ media, onOpen }) {
  const [at, setAt] = useState(0);
  if (!media.length) return <div className="flex aspect-[4/5] items-center justify-center bg-muted text-sm text-muted-foreground">Image coming soon</div>;
  if (media[0].type === 'video') return <video src={mediaUrl(media[0].key)} controls playsInline preload="metadata" className="aspect-[4/5] w-full bg-black object-contain" />;
  const images = media.filter((m) => m.type === 'image');
  return (
    <div className="relative">
      <div className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]" aria-label={images.length > 1 ? 'Slides' : undefined}
        onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>
        {images.map((m, i) => (
          <button key={m.key} type="button" className="w-full shrink-0 snap-center" onClick={() => onOpen(images.map((x) => mediaUrl(x.key)), i)}
            aria-label={images.length > 1 ? `Slide ${i + 1} of ${images.length}, view full screen` : 'View full screen'}>
            <img src={mediaUrl(m.key)} alt="" className="aspect-[4/5] w-full bg-muted object-cover" loading={i ? 'lazy' : 'eager'} />
          </button>
        ))}
      </div>
      {images.length > 1 && (
        <>
          <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white">{at + 1}/{images.length}</span>
          <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center gap-1.5">
            {images.map((m, i) => <span key={m.key} className={cn('h-1.5 w-1.5 rounded-full', i === at ? 'bg-white' : 'bg-white/50')} />)}
          </div>
        </>
      )}
    </div>
  );
}

function Caption({ versions }) {
  const list = distinctVersions(versions);
  const [tab, setTab] = useState(list[0]?.platform);
  const shown = list.find((v) => v.platform === tab) || list[0];
  const [open, setOpen] = useState(false);
  const long = (shown?.text || '').length > 220;
  return (
    <div className="space-y-2">
      {list.length > 1 && (
        <div className="flex gap-1 overflow-x-auto [scrollbar-width:none]" role="tablist" aria-label="Caption per platform">
          {list.map((v) => (
            <button key={v.platform} type="button" role="tab" aria-selected={v.platform === shown.platform} onClick={() => setTab(v.platform)}
              className={cn('h-9 shrink-0 rounded-full border px-3 text-sm', v.platform === shown.platform ? 'border-foreground bg-foreground text-background' : 'bg-background')}>
              {PLATFORM_LABEL[v.platform] || v.platform}
            </button>
          ))}
        </div>
      )}
      <p className={cn('whitespace-pre-line break-words text-[15px] leading-relaxed', !open && long && 'line-clamp-5')}>{shown?.text || <span className="text-muted-foreground">No caption yet.</span>}</p>
      {long && <button type="button" className="text-sm font-medium text-muted-foreground" onClick={() => setOpen((o) => !o)}>{open ? 'Show less' : 'Show more'}</button>}
    </div>
  );
}

function NameField({ name, setName, id }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">Your name</label>
      <Input id={id} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="First and last name" />
    </div>
  );
}

function ApproveSheet({ post, open, onOpenChange, onDone, token, accent }) {
  const [name, setName] = useState(savedName());
  const [note, setNote] = useState('');
  const go = useMutation({
    mutationFn: () => review.approve(token, post.id, { name: name.trim(), message: note.trim() }),
    onSuccess: (data) => { saveName(name.trim()); setNote(''); onDone(data); onOpenChange(false); },
  });
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Approve this post">
      <form className="space-y-4 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]" onSubmit={(e) => { e.preventDefault(); go.mutate(); }}>
        <p className="text-sm text-muted-foreground">You&apos;re approving it exactly as it looks now: the image and the caption for every platform.</p>
        <NameField name={name} setName={setName} id="approve-name" />
        <div className="space-y-1.5">
          <label htmlFor="approve-note" className="text-sm font-medium">Note <span className="font-normal text-muted-foreground">(optional)</span></label>
          <Textarea id="approve-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything to add?" />
        </div>
        {go.error && <p className="text-sm text-destructive" role="alert">{go.error.message}</p>}
        <Button type="submit" className="h-12 w-full text-base" style={accent} disabled={name.trim().length < 2 || go.isPending}>
          {go.isPending ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Check className="mr-2 h-5 w-5" />}Approve
        </Button>
      </form>
    </Sheet>
  );
}

function ChatSheet({ post, open, onOpenChange, onDone, token, business, accent, onOpenImage }) {
  const [name, setName] = useState(savedName());
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef(null);
  const end = useRef(null);
  const needName = !savedName();
  const closed = post.status === 'approved';
  useEffect(() => { if (open) setTimeout(() => end.current?.scrollIntoView({ block: 'end' }), 50); }, [open, post.messages.length]);

  const send = async (e) => {
    e.preventDefault();
    if (busy || (!text.trim() && !files.length) || name.trim().length < 2) return;
    setBusy(true); setError('');
    try {
      const attachments = [];
      for (const f of files) attachments.push(await review.upload(token, post.id, f));
      const data = await review.message(token, post.id, { name: name.trim(), message: text.trim(), attachments });
      saveName(name.trim()); setText(''); setFiles([]); onDone(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Comments" tall>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {post.messages.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Questions or changes? Write them here and {business || 'the team'} will reply.</p>}
        {post.messages.map((m) => (m.from === 'system' ? (
          <div key={m.id} className="space-y-1 text-center">
            <p className="text-xs font-medium text-muted-foreground">{m.text}</p>
            {m.note && <p className="mx-auto max-w-[85%] rounded-2xl bg-muted px-3.5 py-2 text-left text-sm">{m.note}</p>}
          </div>
        ) : (
          <div key={m.id} className={cn('flex flex-col', m.from === 'client' ? 'items-end' : 'items-start')}>
            <span className="mb-0.5 px-1 text-[11px] text-muted-foreground">{m.name}</span>
            <div className={cn('max-w-[85%] space-y-2 rounded-2xl px-3.5 py-2.5 text-sm', m.from === 'client' ? 'rounded-br-md bg-foreground text-background' : 'rounded-bl-md bg-muted')}>
              {m.attachments?.map((a) => (a.type === 'video'
                ? <video key={a.key} src={mediaUrl(a.key)} controls playsInline className="max-h-60 w-full rounded-lg bg-black" />
                : <button key={a.key} type="button" onClick={() => onOpenImage([mediaUrl(a.key)], 0)}><img src={mediaUrl(a.key)} alt={a.name || 'Attached photo'} className="max-h-60 rounded-lg" /></button>))}
              {m.text && <p className="whitespace-pre-line break-words">{m.text}</p>}
            </div>
          </div>
        )))}
        <div ref={end} />
      </div>
      {closed ? (
        <p className="border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-center text-sm text-muted-foreground">This post is approved, so comments are closed. To change something, ask {business || 'your social media manager'} to reopen it.</p>
      ) : (
        <form className="space-y-2 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" onSubmit={send}>
          {needName && <NameField name={name} setName={setName} id="chat-name" />}
          {files.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {files.map((f, i) => (
                <span key={`${f.name}-${i}`} className="inline-flex max-w-full items-center gap-1 rounded-full bg-muted py-1 pl-3 pr-1 text-xs">
                  <span className="truncate">{f.name}</span>
                  <button type="button" aria-label={`Remove ${f.name}`} className="inline-flex h-7 w-7 items-center justify-center rounded-full" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></button>
                </span>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2">
            <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm" multiple className="hidden"
              onChange={(e) => { setFiles((x) => [...x, ...Array.from(e.target.files || [])].slice(0, 4)); e.target.value = ''; }} />
            <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0 rounded-full" aria-label="Add a photo or video" disabled={busy || files.length >= 4} onClick={() => fileInput.current?.click()}>
              <Paperclip className="h-5 w-5" />
            </Button>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={4000} aria-label="Write a comment" placeholder="Write a comment…"
              className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border bg-background px-3.5 py-2.5 text-base outline-none focus:ring-2 focus:ring-ring" />
            <Button type="submit" size="icon" className="h-11 w-11 shrink-0 rounded-full" style={accent} aria-label="Send"
              disabled={busy || (!text.trim() && !files.length) || name.trim().length < 2}>
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ArrowUp className="h-5 w-5" />}
            </Button>
          </div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </form>
      )}
    </Sheet>
  );
}

/** A bottom sheet on phones, a centered panel on bigger screens. */
function Sheet({ open, onOpenChange, title, tall = false, children }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <DialogPrimitive.Content aria-describedby={undefined} onOpenAutoFocus={(e) => e.preventDefault()}
          className={cn('fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-2xl bg-background shadow-xl outline-none sm:inset-x-auto sm:left-1/2 sm:top-1/2 sm:bottom-auto sm:w-[440px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl',
            tall ? 'h-[85dvh] sm:h-[70dvh]' : 'max-h-[90dvh]')}>
          <div className="flex items-center justify-between border-b px-4 py-2">
            <DialogPrimitive.Title className="font-semibold">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close aria-label="Close" className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted"><X className="h-5 w-5" /></DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function PostCard({ post, timezone, accent, onApprove, onChat, onOpenImage }) {
  const approved = post.status === 'approved';
  const comments = post.messages.filter((m) => m.from !== 'system').length;
  return (
    <article className="overflow-hidden rounded-2xl border bg-card shadow-sm" aria-label={whenLabel(post.scheduled_for, timezone)}>
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{whenLabel(post.scheduled_for, timezone)}</p>
          <p className="truncate text-xs text-muted-foreground">{post.platforms.map((p) => PLATFORM_LABEL[p] || p).join(' · ') || 'Social'}</p>
        </div>
        {approved
          ? <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />Approved</span>
          : <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">Needs your review</span>}
      </div>
      <Media media={post.media} onOpen={onOpenImage} />
      <div className="space-y-3 p-4">
        <Caption versions={post.versions} />
        {approved && (
          <p className="text-xs text-muted-foreground">
            Approved by {post.approved.name}{post.approved.at ? ` on ${new Date(post.approved.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}.
            {post.approved.changed_since && <span className="block font-medium text-amber-700">It has been updated since. Comment if anything looks off.</span>}
          </p>
        )}
        <div className="flex gap-2">
          {!approved && (
            <Button type="button" className="h-11 flex-1" style={accent} onClick={onApprove}><Check className="mr-1.5 h-4 w-4" />Approve</Button>
          )}
          <Button type="button" variant="outline" className="h-11 flex-1" onClick={onChat}>
            <MessageCircle className="mr-1.5 h-4 w-4" />{comments ? `Comments (${comments})` : approved ? 'Comments' : 'Request changes'}
          </Button>
        </div>
      </div>
    </article>
  );
}

export default function Review() {
  const { token } = useParams();
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(null);
  const [approving, setApproving] = useState(null);
  const [chatting, setChatting] = useState(null);
  const [viewing, setViewing] = useState(null);
  const key = ['review', token, month];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => review.view(token, month || undefined), retry: (n, err) => n < 2 && err?.status !== 404 && err?.status !== 410 });
  const update = (next) => queryClient.setQueryData(['review', token, month], next);
  const byId = useMemo(() => new Map((data?.posts || []).map((p) => [p.id, p])), [data]);
  const posts = data?.posts || [];
  useEffect(() => { document.title = data?.client?.name ? `${data.client.name} · Content review` : 'Content review'; }, [data?.client?.name]);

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
  const toReview = posts.filter((p) => p.status !== 'approved').length;

  return (
    <div className="min-h-[100dvh] bg-muted/30">
      <header className="sticky top-0 z-30 border-b bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur" style={color ? { borderTop: `3px solid ${color}` } : undefined}>
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          {clientLogo ? <img src={clientLogo} alt="" className="h-10 w-10 shrink-0 rounded-lg border bg-white object-contain p-0.5" /> : null}
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-semibold">{data.client.name}</h1>
            <p className="truncate text-xs text-muted-foreground">Content for review{data.business.name ? ` · ${data.business.name}` : ''}</p>
          </div>
          {businessLogo && <img src={businessLogo} alt={data.business.name || ''} className="h-8 max-w-[96px] shrink-0 object-contain" />}
        </div>
        {data.months.length > 1 && (
          <div className="mx-auto flex max-w-xl gap-1.5 overflow-x-auto px-4 pb-2 [scrollbar-width:none]" role="tablist" aria-label="Month">
            {data.months.map((m) => (
              <button key={m} type="button" role="tab" aria-selected={m === data.month} onClick={() => setMonth(m)}
                className={cn('h-9 shrink-0 rounded-full border px-3 text-sm', m === data.month ? 'border-foreground bg-foreground text-background' : 'bg-background')}>{monthLabel(m)}</button>
            ))}
          </div>
        )}
      </header>

      <main className="mx-auto max-w-xl space-y-4 px-3 py-4 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-4">
        {posts.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">Nothing to review right now. {data.business.name || 'Your social media manager'} will send posts here when they&apos;re ready.</p>
        ) : (
          <>
            <p className="px-1 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{data.month ? monthLabel(data.month) : ''}</span> · {toReview ? `${toReview} to review` : 'All approved, thank you!'}{toReview && posts.length - toReview ? ` · ${posts.length - toReview} approved` : ''}
            </p>
            {posts.map((p) => (
              <PostCard key={p.id} post={p} timezone={data.client.timezone} accent={accent}
                onApprove={() => setApproving(p.id)} onChat={() => setChatting(p.id)} onOpenImage={(srcs, start) => setViewing({ srcs, start })} />
            ))}
          </>
        )}
        <p className="pt-4 text-center text-xs text-muted-foreground">Approving a post means it&apos;s good to publish as shown.</p>
      </main>

      {approving && byId.get(approving) && (
        <ApproveSheet post={byId.get(approving)} open onOpenChange={(o) => !o && setApproving(null)} token={token} accent={accent} onDone={update} />
      )}
      {chatting && byId.get(chatting) && (
        <ChatSheet post={byId.get(chatting)} open onOpenChange={(o) => !o && setChatting(null)} token={token} accent={accent}
          business={data.business.name} onDone={update} onOpenImage={(srcs, start) => setViewing({ srcs, start })} />
      )}
      <ImageViewer srcs={viewing?.srcs || []} start={viewing?.start || 0} alt="Post image" open={!!viewing} onOpenChange={(o) => !o && setViewing(null)} />
    </div>
  );
}
