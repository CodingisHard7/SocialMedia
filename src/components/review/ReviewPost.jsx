/**
 * One post on the client's review link, as an app screen: full screen on a phone, a wide panel on a
 * computer. Preview (exactly as each channel will show it, with a chip per channel) and the iMessage
 * style chat, side by side on a computer and as two tabs on a phone. Approve sits at the bottom.
 */
import { useEffect, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCircle2, ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react';
import { review, saveName, savedName, whenLabel } from '@/api/review';
import { mediaUrl } from '@/lib/media';
import { PLATFORM_LABEL } from '@/lib/constants';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import PlatformMock from './PlatformMock';
import ChatThread, { Composer } from './ChatThread';

export function Sheet({ open, onOpenChange, title, children }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-black/50" />
        <DialogPrimitive.Content aria-describedby={undefined} onOpenAutoFocus={(e) => e.preventDefault()}
          className="fixed inset-x-0 bottom-0 z-[60] flex max-h-[90dvh] flex-col rounded-t-2xl bg-background shadow-xl outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[440px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl">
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
        <p className="text-sm text-muted-foreground">You&apos;re approving it exactly as it looks now: the image and the caption for every channel.</p>
        <div className="space-y-1.5">
          <label htmlFor="approve-name" className="text-sm font-medium">Your name</label>
          <Input id="approve-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="First and last name" />
        </div>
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

const toMessages = (list = []) => list.map((m) => ({ ...m, attachments: (m.attachments || []).map((a) => ({ ...a, url: mediaUrl(a.key) })) }));

function Chat({ post, token, business, readOnly, onOpenImage }) {
  const qc = useQueryClient();
  const key = ['review-chat', token, post.id];
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => review.chat(token, post.id), refetchInterval: 5000, refetchIntervalInBackground: false });
  const [name, setName] = useState(savedName());
  const known = name.trim().length >= 2;
  const locked = readOnly || data?.locked;
  const react = useMutation({
    mutationFn: async ({ id, emoji }) => {
      if (!known) throw new Error('Add your name below first, then react.');
      return review.react(token, post.id, { messageId: id, emoji, name: name.trim() });
    },
    onSuccess: (next) => { saveName(name.trim()); qc.setQueryData(key, next); },
  });
  const send = async ({ message, file }) => {
    if (!known) throw new Error('Add your name first.');
    const attachments = file ? [await review.upload(token, post.id, file)] : [];
    const next = await review.message(token, post.id, { name: name.trim(), message, attachments });
    saveName(name.trim());
    qc.setQueryData(key, next);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {isLoading
        ? <div className="flex flex-1 items-center justify-center" role="status"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /><span className="sr-only">Loading messages</span></div>
        : <ChatThread className="min-h-0 flex-1 overflow-y-auto px-3 py-3" messages={toMessages(data?.messages)} me="client" canReact={!readOnly}
            onReact={(id, emoji) => react.mutate({ id, emoji })} onOpenImage={(url) => onOpenImage([url], 0)}
            empty={`Questions or changes? Write them here and ${business || 'the team'} will reply.`} />}
      {react.error && <p className="px-3 text-xs text-destructive" role="alert">{react.error.message}</p>}
      <div className="border-t bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {locked ? (
          <p className="text-center text-sm text-muted-foreground">
            {readOnly ? 'This post has gone out, so its chat is closed.' : `This post is approved, so the chat is closed. To change something, ask ${business || 'your social media manager'} to reopen it.`}
          </p>
        ) : (
          <div className="space-y-2">
            {!savedName() && (
              <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Your name" aria-label="Your name" className="h-11" />
            )}
            <Composer onSend={send} disabled={!known} placeholder={known ? 'Message' : 'Add your name to write'} />
          </div>
        )}
      </div>
    </div>
  );
}

function Preview({ post, client, timezone, onOpenImage }) {
  const versions = post.versions?.length ? post.versions : [{ platform: 'instagram', text: '' }];
  const [platform, setPlatform] = useState(versions[0].platform);
  useEffect(() => { setPlatform(versions[0].platform); }, [post.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = versions.find((v) => v.platform === platform) || versions[0];
  const media = (post.media || []).map((m) => ({ ...m, url: mediaUrl(m.key) }));
  const when = post.scheduled_for ? new Date(post.scheduled_for).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: timezone }) : 'Just now';
  return (
    <div className="space-y-3 p-3 sm:p-4">
      {versions.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]" role="tablist" aria-label="See it on">
          {versions.map((v) => (
            <button key={v.platform} type="button" role="tab" aria-selected={v.platform === shown.platform} onClick={() => setPlatform(v.platform)}
              className={cn('h-10 shrink-0 rounded-full border px-4 text-sm font-medium', v.platform === shown.platform ? 'border-foreground bg-foreground text-background' : 'bg-background')}>
              {PLATFORM_LABEL[v.platform] || v.platform}
            </button>
          ))}
        </div>
      )}
      <div className="mx-auto max-w-[470px]">
        <PlatformMock platform={shown.platform} client={client} text={shown.text} media={media} format={post.format} when={when} onOpen={onOpenImage} />
      </div>
      {post.approved && (
        <p className="mx-auto max-w-[470px] text-center text-xs text-muted-foreground">
          Approved by {post.approved.name}{post.approved.at ? ` on ${new Date(post.approved.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}.
          {post.approved.changed_since && <span className="block font-medium text-amber-700">It has been updated since. Send a message if anything looks off.</span>}
        </p>
      )}
    </div>
  );
}

export default function ReviewPost({ post, list, client, timezone, token, business, accent, readOnly, onClose, onNavigate, onUpdated, onOpenImage }) {
  const [pane, setPane] = useState('preview');
  const [approving, setApproving] = useState(false);
  const at = list.findIndex((p) => p.id === post.id);
  const prev = at > 0 ? list[at - 1] : null;
  const next = at >= 0 && at < list.length - 1 ? list[at + 1] : null;
  const approved = post.status === 'approved';
  const canApprove = !approved && !readOnly;
  const messages = post.message_count || 0;

  const approveBar = canApprove && (
    <div className="border-t bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <Button type="button" className="h-12 w-full text-base" style={accent} onClick={() => setApproving(true)}><Check className="mr-2 h-5 w-5" />Approve</Button>
    </div>
  );

  return (
    <DialogPrimitive.Root open onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 hidden bg-black/50 md:block" />
        <DialogPrimitive.Content aria-describedby={undefined} onOpenAutoFocus={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 flex flex-col bg-background outline-none md:inset-x-6 md:inset-y-6 md:mx-auto md:max-w-5xl md:overflow-hidden md:rounded-2xl md:shadow-2xl">
          <div className="flex items-center gap-1 border-b px-1 pt-[env(safe-area-inset-top)]">
            <DialogPrimitive.Close aria-label="Close" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-muted"><X className="h-5 w-5" /></DialogPrimitive.Close>
            <div className="min-w-0 flex-1 py-2 text-center">
              <DialogPrimitive.Title className="truncate text-sm font-semibold">{whenLabel(post.scheduled_for, timezone)}</DialogPrimitive.Title>
              <p className="text-xs">
                {readOnly ? <span className="text-muted-foreground">Posted</span>
                  : approved ? <span className="inline-flex items-center gap-1 font-medium text-emerald-700"><CheckCircle2 className="h-3 w-3" aria-hidden="true" />Approved</span>
                    : <span className="font-medium text-amber-700">Needs your review</span>}
              </p>
            </div>
            <button type="button" aria-label="Previous post" disabled={!prev} onClick={() => onNavigate(prev.id)} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-muted disabled:opacity-30"><ChevronLeft className="h-5 w-5" /></button>
            <button type="button" aria-label="Next post" disabled={!next} onClick={() => onNavigate(next.id)} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-muted disabled:opacity-30"><ChevronRight className="h-5 w-5" /></button>
          </div>

          <div className="grid grid-cols-2 gap-1 border-b p-1.5 md:hidden" role="tablist" aria-label="Post">
            {[['preview', 'Preview'], ['chat', messages ? `Messages (${messages})` : 'Messages']].map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={pane === id} onClick={() => setPane(id)}
                className={cn('h-10 rounded-lg text-sm font-medium', pane === id ? 'bg-muted text-foreground' : 'text-muted-foreground')}>{label}</button>
            ))}
          </div>

          <div className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[1fr_380px]">
            <div className={cn('min-h-0 flex-1 flex-col md:flex md:border-r', pane === 'preview' ? 'flex' : 'hidden')}>
              <div className="min-h-0 flex-1 overflow-y-auto bg-muted/30"><Preview post={post} client={client} timezone={timezone} onOpenImage={onOpenImage} /></div>
              {approveBar}
            </div>
            <div className={cn('min-h-0 flex-1 flex-col md:flex', pane === 'chat' ? 'flex' : 'hidden')}>
              <p className="hidden border-b px-4 py-3 text-sm font-semibold md:block">Messages</p>
              <Chat key={post.id} post={post} token={token} business={business} readOnly={readOnly} onOpenImage={onOpenImage} />
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
      {approving && <ApproveSheet post={post} open onOpenChange={setApproving} token={token} accent={accent} onDone={onUpdated} />}
    </DialogPrimitive.Root>
  );
}
