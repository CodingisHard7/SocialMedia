/**
 * The post's client review, in the post editor: where it stands (not sent, with the client,
 * approved), sending it or taking it off the link, reopening an approved post, and the chat with
 * the client about this post.
 */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, CheckCircle2, Clock, Loader2, MessageCircle, RotateCcw, Send } from 'lucide-react';
import { backend } from '@/api/backend';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { mediaUrl } from '@/lib/media';
import { Link } from 'react-router-dom';
import { notifyState, reviewerEmails, reviewState } from '@/lib/reviewStatus';
import ChatThread, { Composer } from '@/components/review/ChatThread';

const notifiedLabel = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const shortDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '');

/** The stored messages, in the shape the shared iMessage thread draws ("team" is me). */
const threadOf = (messages) => messages.map((m) => {
  if (m.kind === 'approve') return { id: m.id, at: m.created_at, from: 'system', text: `${m.name} approved this post`, note: m.message || '' };
  if (m.kind === 'reopen') return { id: m.id, at: m.created_at, from: 'system', text: `${m.name} reopened it for changes`, note: '' };
  return {
    id: m.id, at: m.created_at, from: m.author === 'team' ? 'team' : 'client', name: m.name, text: m.message || '', reactions: m.reactions || [],
    attachments: (m.attachments || []).map((a) => ({ url: mediaUrl(a.key), type: String(a.mime).startsWith('video/') ? 'video' : 'image', name: a.name })),
  };
});

export default function ReviewSection({ post: initial, clientId, dirty = false }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [chatOpen, setChatOpen] = useState(false);
  const { data: post = initial } = useQuery({ queryKey: ['post', initial.id], queryFn: () => backend.posts.get(initial.id), refetchInterval: 30_000, initialData: initial, initialDataUpdatedAt: 0 });
  const { data: messages = [] } = useQuery({ queryKey: ['review-messages', initial.id], queryFn: () => backend.review.messages(initial.id), refetchInterval: 30_000 });
  const { data: profile } = useQuery({ queryKey: ['profile', user.id], queryFn: () => backend.profile.get(user.id) });
  const { data: client } = useQuery({ queryKey: ['client', clientId], queryFn: () => backend.clients.get(clientId) });
  const clientEmails = reviewerEmails(client?.rules);
  const canNotify = notifyState({ post, messages, emails: clientEmails, dirty });
  const state = reviewState(post);
  const unseen = post.review_unseen || 0;
  const comments = messages.filter((m) => m.kind === 'message' || m.message).length;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['post', initial.id] });
    queryClient.invalidateQueries({ queryKey: ['review-messages', initial.id] });
    queryClient.invalidateQueries({ queryKey: ['posts', clientId] });
  };
  // Opening the chat marks the client's messages as read.
  useEffect(() => {
    if (chatOpen && unseen) backend.review.markSeen(initial.id).then(refresh).catch(() => {});
  }, [chatOpen, unseen, messages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const fail = (title) => (err) => toast({ title, description: err.message, variant: 'destructive' });
  const share = useMutation({
    mutationFn: async (on) => {
      if (on && !(await backend.review.link(clientId))) await backend.review.createLink(user.id, clientId);
      const res = await backend.review.share([initial.id], on);
      if (!on && post.zernio_post_id && post.publish_status === 'scheduled' && client?.require_approval !== false) await backend.posting.unschedule(initial.id);
      return res;
    },
    onSuccess: (_, on) => { refresh(); queryClient.invalidateQueries({ queryKey: ['review-link', clientId] }); toast({ title: on ? 'On the review link. Share the link from Client review.' : 'Taken off the review link' }); },
    onError: fail('Could not change the review link'),
  });
  const reopen = useMutation({
    mutationFn: async () => {
      await backend.review.reopen(initial.id);
      // A reopened post needs approving again, so it comes off the schedule when approval is required.
      if (post.zernio_post_id && post.publish_status === 'scheduled' && client?.require_approval !== false) {
        await backend.posting.unschedule(initial.id);
        return 'unscheduled';
      }
      return '';
    },
    onSuccess: (r) => { refresh(); toast({ title: r ? 'Reopened and unscheduled. Schedule it again once it\'s approved.' : 'Reopened: the client can comment and approve again' }); },
    onError: fail('Could not reopen'),
  });
  const notify = useMutation({
    mutationFn: () => backend.review.notify(initial.id),
    onSuccess: (r) => { refresh(); toast({ title: `Email sent to ${r.sent === 1 ? r.to[0] : `${r.sent} reviewers`}` }); },
    onError: fail('Could not notify the client'),
  });
  const myName = profile?.full_name || user.email.split('@')[0];
  const send = async ({ message }) => { await backend.review.send({ userId: user.id, clientId, postId: initial.id, name: myName, message }); refresh(); };
  const react = useMutation({ mutationFn: ({ id, emoji }) => backend.review.react(id, emoji, myName), onSuccess: refresh, onError: fail('Could not react') });

  const icon = state.key === 'approved' ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : state.key === 'waiting' ? <Clock className="h-4 w-4 text-sky-600" /> : <Send className="h-4 w-4 text-muted-foreground" />;
  return (
    <section className="space-y-3 rounded-xl border p-3" aria-label="Client review">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 shrink-0" aria-hidden="true">{icon}</span>
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium">Client review</p>
          <p className="text-muted-foreground">
            {state.key === 'not_shared' && 'Not on the review link yet.'}
            {state.key === 'waiting' && `With the client${post.review_shared_at ? ` since ${shortDate(post.review_shared_at)}` : ''}.`}
            {state.key === 'approved' && `Approved by ${post.review_approved_name || 'the client'}${post.review_approved_at ? ` on ${shortDate(post.review_approved_at)}` : ''}.`}
          </p>
          {state.edited && <p className="mt-1 text-amber-800">You&apos;ve changed it since. The client sees the new version; reopen it if they should approve again.</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {state.key === 'not_shared' && (
          <Button type="button" className="h-10 flex-1" disabled={share.isPending || post.is_placeholder} onClick={() => share.mutate(true)}>
            {share.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Send for review
          </Button>
        )}
        {state.key === 'approved' && (
          <Button type="button" variant="outline" className="h-10 flex-1" disabled={reopen.isPending} onClick={() => reopen.mutate()}>
            <RotateCcw className="mr-1.5 h-4 w-4" />Reopen for changes
          </Button>
        )}
        {state.key !== 'not_shared' && (
          <Button type="button" variant="outline" className="h-10 flex-1" disabled={notify.isPending || !canNotify.can} onClick={() => notify.mutate()}>
            {notify.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <BellRing className="mr-1.5 h-4 w-4" />}Notify client
          </Button>
        )}
        {(state.key !== 'not_shared' || comments > 0) && (
          <Button type="button" variant="outline" className="relative h-10 flex-1" aria-expanded={chatOpen} onClick={() => setChatOpen((o) => !o)}>
            <MessageCircle className="mr-1.5 h-4 w-4" />{chatOpen ? 'Hide messages' : `Messages${comments ? ` (${comments})` : ''}`}
            {unseen > 0 && !chatOpen && <span className="ml-1.5 rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">{unseen} new</span>}
          </Button>
        )}
      </div>
      {state.key !== 'not_shared' && client && (
        <p className="text-xs text-muted-foreground">
          {canNotify.reason === 'no_email' && <>To use Notify client, add a reviewer with an email in <Link to={`/clients/${clientId}/settings?tab=rules`} className="underline underline-offset-2">Posting rules → Reviewers</Link>.</>}
          {canNotify.reason === 'unsaved' && 'Save your changes to notify the client.'}
          {canNotify.reason === 'up_to_date' && `Client notified ${notifiedLabel(post.review_notified_at)}. Make a change or send a message to notify them again.`}
          {canNotify.can && post.review_notified_at && `Client last notified ${notifiedLabel(post.review_notified_at)}.`}
        </p>
      )}
      {post.is_placeholder && state.key === 'not_shared' && <p className="text-xs text-muted-foreground">Placeholders can&apos;t be sent. Turn off Placeholder first.</p>}
      {chatOpen && (
        <div className="space-y-3 border-t pt-3">
          <ChatThread className="max-h-[60vh] overflow-y-auto" messages={threadOf(messages)} me="team" onReact={(id, emoji) => react.mutate({ id, emoji })}
            empty="No messages yet. The client's messages show up here, and your replies show on their link." />
          {state.key !== 'not_shared' && <Composer onSend={send} allowFiles={false} placeholder="Reply to the client" />}
          {state.key === 'waiting' && (
            <button type="button" className="text-xs text-muted-foreground underline-offset-2 hover:underline" disabled={share.isPending} onClick={() => share.mutate(false)}>Take this post off the review link</button>
          )}
        </div>
      )}
    </section>
  );
}
