/**
 * "Client review" on a client's calendar: the client's no-login link (copy, share, turn off) and
 * sending this month's posts to it. The chat on each post lives in the post editor.
 */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, ExternalLink, Link2, Loader2, Mail, MessageSquareShare, RefreshCw, Send, Share2 } from 'lucide-react';
import { backend } from '@/api/backend';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from '@/components/ui/use-toast';
import { monthLabel, zonedLongLabel } from '@/lib/calendar';
import { inviteText, reviewCounts, reviewUrl, sendable } from '@/lib/reviewStatus';

export function useReviewLink(clientId) {
  return useQuery({ queryKey: ['review-link', clientId], queryFn: () => backend.review.link(clientId) });
}

export function ReviewButton({ posts, onClick, compact }) {
  const c = reviewCounts(posts);
  return (
    <Button variant="outline" size={compact ? 'icon' : 'default'} className="relative shrink-0" onClick={onClick} aria-label={compact ? `Client review${c.unseen ? `, ${c.unseen} new comments` : ''}` : undefined}>
      <MessageSquareShare className="h-4 w-4 md:mr-2" aria-hidden="true" /><span className="hidden md:inline">Client review</span>
      {c.unseen > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground">{c.unseen}</span>}
    </Button>
  );
}

export default function ReviewPanel({ open, onOpenChange, client, user, posts, month, tz, onOpenPost }) {
  const queryClient = useQueryClient();
  const { data: link, isLoading } = useReviewLink(client.id);
  const { data: account } = useQuery({ queryKey: ['account-settings', user.id], queryFn: () => backend.accountSettings.get(user.id), enabled: open });
  const toSend = useMemo(() => sendable(posts), [posts]);
  const [picked, setPicked] = useState(new Set());
  const [confirmNew, setConfirmNew] = useState(false);
  useEffect(() => { if (open) setPicked(new Set(toSend.map((p) => p.id))); }, [open, toSend]);
  const counts = reviewCounts(posts);
  const url = link ? reviewUrl(link.token) : '';
  const refreshLink = (next) => queryClient.setQueryData(['review-link', client.id], next);
  const fail = (title) => (err) => toast({ title, description: err.message, variant: 'destructive' });

  const create = useMutation({ mutationFn: () => backend.review.createLink(user.id, client.id), onSuccess: refreshLink, onError: fail('Could not make the link') });
  const enable = useMutation({ mutationFn: (on) => backend.review.setEnabled(client.id, on), onSuccess: refreshLink, onError: fail('Could not change the link') });
  const renew = useMutation({ mutationFn: () => backend.review.newLink(client.id), onSuccess: (next) => { refreshLink(next); setConfirmNew(false); toast({ title: 'New link ready. The old one no longer works.' }); }, onError: fail('Could not make a new link') });
  const send = useMutation({
    mutationFn: async () => {
      if (!link) await backend.review.createLink(user.id, client.id).then(refreshLink);
      return backend.review.share([...picked], true);
    },
    onSuccess: (n) => { queryClient.invalidateQueries({ queryKey: ['posts', client.id] }); toast({ title: n === 1 ? '1 post is on the review link' : `${n} posts are on the review link` }); },
    onError: fail('Could not send the posts'),
  });

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast({ title: 'Link copied' }); } catch { window.prompt('Copy the link:', url); }
  };
  const message = inviteText({ clientName: client.name, url, business: account?.business_name });
  const share = async () => {
    try { await navigator.share({ title: `${client.name}: posts to review`, text: message }); } catch { /* closed */ }
  };
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto p-0 pb-[env(safe-area-inset-bottom)] sm:max-w-md" onOpenAutoFocus={(e) => e.preventDefault()}>
        <SheetHeader className="border-b p-4 pr-12 pt-[max(1rem,env(safe-area-inset-top))] text-left">
          <SheetTitle>Client review</SheetTitle>
          <SheetDescription>{client.name} approves posts or comments on them from one link. No login needed.</SheetDescription>
        </SheetHeader>

        <section className="space-y-3 border-b p-4" aria-label="Review link">
          {isLoading ? <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Loading" /> : !link ? (
            <Button className="h-11 w-full" onClick={() => create.mutate()} disabled={create.isPending}>
              {create.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Link2 className="mr-2 h-4 w-4" />}Make the review link
            </Button>
          ) : (
            <>
              <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-2 pl-3">
                <span className={link.enabled ? 'min-w-0 flex-1 truncate text-sm' : 'min-w-0 flex-1 truncate text-sm text-muted-foreground line-through'}>{url}</span>
                <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label="Open the link" asChild>
                  <a href={url} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /></a>
                </Button>
              </div>
              {link.enabled ? (
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" className="h-11" onClick={copy}><Copy className="mr-1.5 h-4 w-4" />Copy link</Button>
                  {canShare
                    ? <Button className="h-11" onClick={share}><Share2 className="mr-1.5 h-4 w-4" />Share</Button>
                    : <Button className="h-11" asChild><a href={`mailto:?subject=${encodeURIComponent(`${client.name}: posts to review`)}&body=${encodeURIComponent(message)}`}><Mail className="mr-1.5 h-4 w-4" />Email it</a></Button>}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">The link is off: {client.name} can&apos;t open it.</p>
              )}
            </>
          )}
        </section>

        <section className="space-y-3 p-4" aria-label="Send posts">
          <div>
            <h3 className="font-medium">{monthLabel(month)}</h3>
            <p className="text-sm text-muted-foreground">{counts.waiting} with client · {counts.approved} approved{counts.unseen ? ` · ${counts.unseen} new comment${counts.unseen === 1 ? '' : 's'}` : ''}</p>
          </div>
          {posts.filter((p) => p.review_unseen).length > 0 && (
            <ul className="space-y-1">
              {posts.filter((p) => p.review_unseen).map((p) => (
                <li key={p.id}>
                  <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg bg-primary/5 px-3 text-left text-sm" onClick={() => onOpenPost(p)}>
                    <span className="min-w-0 truncate">{p.topic || p.headline || 'Untitled'}</span>
                    <span className="shrink-0 rounded-full bg-primary px-2 text-xs font-medium text-primary-foreground">{p.review_unseen} new</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {toSend.length ? (
            <>
              <p className="text-sm font-medium">Not sent yet</p>
              <ul className="divide-y rounded-lg border">
                {toSend.map((p) => (
                  <li key={p.id}>
                    <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2">
                      <Checkbox checked={picked.has(p.id)} onCheckedChange={() => toggle(p.id)} aria-label={`Send ${p.topic || 'this post'}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{p.topic || p.headline || 'Untitled'}</span>
                        <span className="block text-xs text-muted-foreground">{p.scheduled_for ? zonedLongLabel(p.scheduled_for, tz) : 'No date'}{p.media?.length ? '' : ' · no image yet'}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <Button className="h-11 w-full" disabled={!picked.size || send.isPending || (link && !link.enabled)} onClick={() => send.mutate()}>
                {send.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                Send {picked.size} post{picked.size === 1 ? '' : 's'} for review
              </Button>
              <p className="text-xs text-muted-foreground">Sent posts show up on the link right away. You can keep editing them; the client always sees the latest version.</p>
            </>
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Check className="h-4 w-4" aria-hidden="true" />Every post this month is on the link.</p>
          )}
        </section>

        {link && (
          <section className="mt-auto space-y-2 border-t p-4" aria-label="Link settings">
            {link.enabled
              ? <Button variant="ghost" className="h-11 w-full justify-start text-muted-foreground" onClick={() => enable.mutate(false)} disabled={enable.isPending}>Turn the link off</Button>
              : <Button variant="outline" className="h-11 w-full" onClick={() => enable.mutate(true)} disabled={enable.isPending}>Turn the link back on</Button>}
            <Button variant="ghost" className="h-11 w-full justify-start text-muted-foreground" onClick={() => setConfirmNew(true)}><RefreshCw className="mr-2 h-4 w-4" />Make a new link</Button>
          </section>
        )}

        <AlertDialog open={confirmNew} onOpenChange={setConfirmNew}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Make a new link?</AlertDialogTitle>
              <AlertDialogDescription>The current link stops working right away. Posts, approvals and comments stay. Send {client.name} the new link.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="h-11">Keep the current link</AlertDialogCancel>
              <AlertDialogAction className="h-11" onClick={(e) => { e.preventDefault(); renew.mutate(); }} disabled={renew.isPending}>Make a new link</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}
