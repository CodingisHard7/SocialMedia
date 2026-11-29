import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Loader2, Plus, Settings2 } from 'lucide-react';
import { backend } from '@/api/backend';
import { useAuth } from '@/lib/AuthContext';
import { useEntitlement } from '@/hooks/useEntitlement';
import { displayUrl } from '@/lib/url';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/components/ui/use-toast';

function AddClientDialog({ open, onOpenChange }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [website, setWebsite] = useState('');
  const mutation = useMutation({
    mutationFn: () => backend.clients.create(user.id, { name, website }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['entitlement'] });
      toast({ title: 'Client added', description: name });
      setName(''); setWebsite(''); onOpenChange(false);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={(e) => { e.preventDefault(); mutation.mutate(); }}>
          <DialogHeader>
            <DialogTitle>Add a client</DialogTitle>
            <DialogDescription>You can set up their brand, fonts and posting rules afterwards.</DialogDescription>
          </DialogHeader>
          <div className="my-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="client-name">Business name</Label>
              <Input id="client-name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Joe's Pizza" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="client-website">Website (optional)</Label>
              <Input id="client-website" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="joespizza.com" />
            </div>
            {mutation.error && <p className="text-sm text-destructive" role="alert">{mutation.error.message}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Adding…' : 'Add client'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Clients() {
  const [adding, setAdding] = useState(false);
  const { data: entitlement } = useEntitlement();
  const { data: clients, isLoading, error } = useQuery({ queryKey: ['clients'], queryFn: backend.clients.list });
  const atLimit = entitlement && entitlement.active_clients >= entitlement.max_clients;
  const inactive = entitlement && !entitlement.is_active;

  return (
    <div className="mx-auto max-w-5xl">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Clients</h1>
          {entitlement && (
            <p className="mt-1 text-sm text-muted-foreground">
              {entitlement.active_clients} of {entitlement.max_clients} client{entitlement.max_clients === 1 ? '' : 's'} on your {entitlement.plan_name} plan
            </p>
          )}
        </div>
        {atLimit || inactive
          ? <Button asChild variant="outline"><Link to="/settings#plan">{inactive ? 'Choose a plan' : 'Upgrade to add more'}</Link></Button>
          : <Button onClick={() => setAdding(true)}><Plus className="mr-1 h-4 w-4" aria-hidden="true" />Add client</Button>}
      </header>

      {inactive && (
        <div className="mt-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" role="status">
          Your {entitlement.plan_id === 'trial' ? 'free trial has ended' : 'subscription is not active'}. Your clients are safe; choose a plan to keep working.
        </div>
      )}

      <section aria-label="Your clients" className="mt-8">
        {isLoading && <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Loading clients" />}
        {error && <p className="text-sm text-destructive" role="alert">{error.message}</p>}
        {clients?.length === 0 && (
          <div className="rounded-xl border border-dashed bg-card px-6 py-16 text-center">
            <Building2 className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden="true" />
            <h2 className="mt-4 font-medium">No clients yet</h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">Add your first client to start planning their content calendar.</p>
            {!inactive && <Button className="mt-6" onClick={() => setAdding(true)}><Plus className="mr-1 h-4 w-4" aria-hidden="true" />Add your first client</Button>}
          </div>
        )}
        {clients?.length > 0 && (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {clients.map((client) => (
              <li key={client.id} className="relative">
                <Link to={`/clients/${client.id}`} className="flex min-h-[76px] items-center gap-3 rounded-xl border bg-card p-4 pr-16 shadow-sm transition hover:border-primary/50 active:bg-muted">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-accent font-semibold text-accent-foreground" aria-hidden="true">
                    {client.name.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{client.name}</span>
                    {client.website && <span className="block truncate text-xs text-muted-foreground">{displayUrl(client.website)}</span>}
                  </span>
                </Link>
                <Link to={`/clients/${client.id}/settings`} aria-label={`${client.name} settings`}
                  className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
                  <Settings2 className="h-5 w-5" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <AddClientDialog open={adding} onOpenChange={setAdding} />
    </div>
  );
}
