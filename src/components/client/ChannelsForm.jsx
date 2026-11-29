/**
 * Client settings → Channels: automatic posting for this client.
 *  - Posting on/off (uses one of the plan's posting slots) and "Require approval before posting".
 *  - Connect Instagram, Facebook and LinkedIn through Zernio. The sign-in opens the channel's own
 *    login, then comes back here (?channel=…), and the list refreshes.
 *  - TikTok: posted by hand from each post's ready-to-post panel, for now.
 */
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Link2, Loader2, Unlink } from 'lucide-react';
import { backend } from '@/api/backend';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/use-toast';
import { FormSection } from '@/components/forms/Fields';
import { PLATFORM_LABEL } from '@/lib/constants';
import { AUTO_PLATFORMS } from '@/lib/posting';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const fail = (title) => (err) => toast({ title, description: err.message, variant: 'destructive' });

function Toggle({ id, title, hint, checked, onChange, disabled }) {
  return (
    <label htmlFor={id} className="flex min-h-11 items-start gap-3">
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} className="mt-0.5" />
      <span className="text-sm"><span className="font-medium">{title}</span><span className="block text-muted-foreground">{hint}</span></span>
    </label>
  );
}

export default function ChannelsForm({ client }) {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [removing, setRemoving] = useState(null);
  const back = params.get('channel');
  const handled = useRef(false);
  const key = ['channels', client.id];
  const { data: channels = client.channels || [], isFetching, error } = useQuery({
    queryKey: key, queryFn: () => backend.posting.channels(client.id), initialData: client.channels || [], initialDataUpdatedAt: 0, retry: false,
  });
  const refreshClient = () => { queryClient.invalidateQueries({ queryKey: ['client', client.id] }); queryClient.invalidateQueries({ queryKey: ['entitlement'] }); };

  // Back from a channel's sign-in: say how it went, then tidy the address.
  useEffect(() => {
    if (!back || handled.current || isFetching) return;
    handled.current = true;
    const ok = channels.some((c) => c.platform === back);
    const err = params.get('error');
    toast(ok && !err ? { title: `${PLATFORM_LABEL[back] || back} connected` } : { title: `${PLATFORM_LABEL[back] || back} didn't connect`, description: err || 'Try again, and make sure you finish every step of the sign-in.', variant: 'destructive' });
    setParams({ tab: 'channels' }, { replace: true });
    refreshClient();
  }, [back, isFetching]); // eslint-disable-line react-hooks/exhaustive-deps

  const setFlag = useMutation({
    mutationFn: (patch) => backend.posting.setClient(client.id, patch),
    onSuccess: refreshClient,
    onError: fail('Could not change that'),
  });
  const connect = useMutation({
    mutationFn: (platform) => backend.posting.connect(client.id, platform),
    onSuccess: (url) => { window.location.assign(url); },
    onError: fail('Could not start the sign-in'),
  });
  const disconnect = useMutation({
    mutationFn: (id) => backend.posting.disconnect(client.id, id),
    onSuccess: (next) => { queryClient.setQueryData(key, next); refreshClient(); toast({ title: 'Channel disconnected' }); },
    onError: fail('Could not disconnect'),
  });

  return (
    <div className="space-y-8">
      <FormSection title="Automatic posting" hint="When it's on, you can schedule a post from the post itself and it goes out on its own at its date and time.">
        <div className="space-y-4">
          <Toggle id="posting-on" title="Post automatically for this client" hint="Uses one posting slot on your plan."
            checked={client.posting_enabled} disabled={setFlag.isPending} onChange={(v) => setFlag.mutate({ posting_enabled: v })} />
          <Toggle id="need-approval" title="Require approval before posting" hint="Only posts the client approved can be scheduled. Turn off for clients who don't review."
            checked={client.require_approval !== false} disabled={setFlag.isPending} onChange={(v) => setFlag.mutate({ require_approval: v })} />
        </div>
      </FormSection>

      <FormSection title="Channels" hint="Sign in to each of the client's channels once. You'll need their login, or to be an admin on their pages.">
        {error && <p className="mb-3 text-sm text-destructive" role="alert">{error.message}</p>}
        <ul className="divide-y rounded-xl border">
          {AUTO_PLATFORMS.map((platform) => {
            const connected = channels.filter((c) => c.platform === platform);
            return (
              <li key={platform} className="flex flex-wrap items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{PLATFORM_LABEL[platform]}</p>
                  {connected.length
                    ? connected.map((c) => (
                      <p key={c.id} className="flex items-center gap-1.5 text-sm text-emerald-700"><CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="truncate">{c.username ? `@${c.username}` : c.name}</span></p>
                    ))
                    : <p className="text-sm text-muted-foreground">Not connected</p>}
                </div>
                {connected.length
                  ? <Button type="button" variant="outline" className="h-11" onClick={() => setRemoving(connected[0])}><Unlink className="mr-1.5 h-4 w-4" />Disconnect</Button>
                  : (
                    <Button type="button" className="h-11" disabled={connect.isPending} onClick={() => connect.mutate(platform)}>
                      {connect.isPending && connect.variables === platform ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Link2 className="mr-1.5 h-4 w-4" />}Connect
                    </Button>
                  )}
              </li>
            );
          })}
          <li className="flex items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium">TikTok</p>
              <p className="text-sm text-muted-foreground">Automatic posting comes later. For now, copy the caption and download the files from the post&apos;s Ready to post panel.</p>
            </div>
          </li>
        </ul>
        {isFetching && <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" />Checking channels…</p>}
      </FormSection>

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {removing && (PLATFORM_LABEL[removing.platform] || removing.platform)}?</AlertDialogTitle>
            <AlertDialogDescription>Scheduled posts for this channel won&apos;t go out there. You can connect it again any time.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { disconnect.mutate(removing.id); setRemoving(null); }}>Disconnect</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
