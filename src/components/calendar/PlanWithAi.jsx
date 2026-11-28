import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { backend } from '@/api/backend';
import { useEntitlement } from '@/hooks/useEntitlement';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import { CREDITS_PER_PLANNED_POST, isUntouchedDraft } from '@/lib/ai';
import { monthLabel, shiftMonth } from '@/lib/calendar';

/**
 * "Plan with AI": drafts every open slot of the month from the client's rules, brand,
 * website and the month's brief. Shows what it will do and what it costs before running.
 */
export default function PlanWithAi({ client, month, openSlots, posts, beforeRun, onNextMonth, variant = 'default', className }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [replace, setReplace] = useState(false);
  const { data: entitlement } = useEntitlement();
  const { data: ai } = useQuery({ queryKey: ['ai-settings'], queryFn: backend.ai.settings, staleTime: 60_000 });
  const drafts = posts.filter(isUntouchedDraft);
  const count = openSlots.length + (replace ? drafts.length : 0);
  const usesCredits = !ai || ai.provider === 'managed';
  const cost = usesCredits && !entitlement?.admin_unlimited ? count * CREDITS_PER_PLANNED_POST : 0;
  const short = usesCredits && entitlement && !entitlement.admin_unlimited && entitlement.ai_credit_balance < cost;

  const run = useMutation({
    mutationFn: async () => {
      await beforeRun?.();
      const replacedSlots = replace ? drafts.filter((p) => p.scheduled_for).map((p) => p.scheduled_for) : [];
      return backend.ai.planMonth({ clientId: client.id, month, slots: [...openSlots.map((s) => s.at), ...replacedSlots], replaceDrafts: replace });
    },
    onSuccess: (out) => {
      queryClient.invalidateQueries({ queryKey: ['posts', client.id] });
      queryClient.invalidateQueries({ queryKey: ['entitlement'] });
      toast({ title: out.message, description: out.read_website === false ? `Tip: add ${client.name}'s website so the AI knows them better.` : undefined });
      setOpen(false); setReplace(false);
    },
  });

  // Nothing left to plan (e.g. the month's posting days have passed): point to next month instead of vanishing.
  if (!openSlots.length && !drafts.length) {
    if (!onNextMonth) return null;
    return (
      <div className={className}>
        <p className="mb-1.5 text-center text-xs text-muted-foreground">No open slots left this month</p>
        <Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal" onClick={onNextMonth}>
          <Sparkles className="mr-1.5 h-4 w-4 shrink-0" aria-hidden="true" />Plan {monthLabel(shiftMonth(month, 1))}<ChevronRight className="ml-1 h-4 w-4 shrink-0" aria-hidden="true" />
        </Button>
      </div>
    );
  }

  return (
    <>
      <Button type="button" variant={variant} className={className} onClick={() => { run.reset(); setOpen(true); }}>
        <Sparkles className="mr-1.5 h-4 w-4" aria-hidden="true" />
        {openSlots.length ? `Plan ${openSlots.length} open slot${openSlots.length === 1 ? '' : 's'} with AI` : 'Re-plan AI drafts'}
      </Button>
      <Dialog open={open} onOpenChange={(o) => !run.isPending && setOpen(o)}>
        <DialogContent onOpenAutoFocus={(e) => e.preventDefault()}>
          <DialogHeader className="text-left">
            <DialogTitle>Plan {monthLabel(month)} with AI</DialogTitle>
            <DialogDescription>
              Drafts {count} post{count === 1 ? '' : 's'} for {client.name} from their posting rules, brand, website and this month's brief. You can edit every post afterwards.
            </DialogDescription>
          </DialogHeader>
          {drafts.length > 0 && (
            <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
              <input type="checkbox" className="mt-1 h-4 w-4" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
              <span><RefreshCw className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />Also rewrite {drafts.length} AI draft{drafts.length === 1 ? '' : 's'} nobody has edited yet</span>
            </label>
          )}
          <p className="rounded-lg bg-muted px-3 py-2 text-sm">
            {usesCredits
              ? entitlement?.admin_unlimited ? 'Free for your admin account.' : `Uses ${cost} AI credits. You have ${entitlement?.ai_credit_balance ?? '…'}.`
              : 'Uses your own AI key, so no credits.'}
          </p>
          {short && <p className="text-sm text-destructive" role="alert">Not enough credits for this many posts.</p>}
          {run.error && <p className="text-sm text-destructive" role="alert">{run.error.message}</p>}
          {run.isPending && <p className="text-sm text-muted-foreground" role="status">Writing the month. This takes about 30 to 60 seconds…</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={run.isPending} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="button" disabled={run.isPending || short || !count} onClick={() => run.mutate()}>
              {run.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="mr-2 h-4 w-4" aria-hidden="true" />}
              {run.isPending ? 'Planning…' : 'Plan posts'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
