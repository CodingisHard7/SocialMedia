import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Archive, Loader2 } from 'lucide-react';
import { backend } from '@/api/backend';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FormSection } from '@/components/forms/Fields';
import { parseEmails } from '@/lib/reviewStatus';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

export default function DetailsForm({ client }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState(client.name);
  const [website, setWebsite] = useState(client.website);
  const savedEmails = (client.review_emails || []).join(', ');
  const [emails, setEmails] = useState(savedEmails);
  const parsed = parseEmails(emails);
  const emailProblem = parsed.invalid.length ? `Check ${parsed.invalid[0]}` : parsed.tooMany ? 'Up to 5 emails.' : '';
  const save = useMutation({
    mutationFn: () => backend.clients.updateDetails(client.id, { name, website, timezone: client.timezone, reviewEmails: parsed.emails }),
    onSuccess: (row) => {
      setEmails((row.review_emails || []).join(', '));
      queryClient.invalidateQueries({ queryKey: ['client', client.id] }); queryClient.invalidateQueries({ queryKey: ['clients'] });
    },
  });
  const archive = useMutation({
    mutationFn: () => backend.clients.archive(client.id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['clients'] }); queryClient.invalidateQueries({ queryKey: ['entitlement'] }); navigate('/'); },
  });

  return (
    <div className="space-y-6">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <FormSection title="Details">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Business name" htmlFor="cname"><Input id="cname" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Website" htmlFor="cweb"><Input id="cweb" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={website} placeholder="joespizza.com" onChange={(e) => setWebsite(e.target.value)} /></Field>
          </div>
          <Field label="Client emails" htmlFor="cemails" hint="Who gets an email when you press Notify client on a post. Up to 5, separated by commas.">
            <Input id="cemails" type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={emails}
              placeholder="owner@joespizza.com" onChange={(e) => setEmails(e.target.value)} aria-invalid={!!emailProblem} />
          </Field>
          {emailProblem && <p className="text-sm text-destructive" role="alert">{emailProblem}</p>}
          {save.error && <p className="text-sm text-destructive" role="alert">{save.error.message}</p>}
          <Button type="submit" disabled={save.isPending || !!emailProblem || (name === client.name && website === client.website && parsed.emails.join(', ') === savedEmails)}>Save details</Button>
        </FormSection>
      </form>
      <FormSection title="Archive client" hint="Hides the client and frees a spot on your plan. Their posts are kept.">
        <AlertDialog>
          <AlertDialogTrigger asChild><Button variant="outline"><Archive className="mr-2 h-4 w-4" aria-hidden="true" />Archive {client.name}</Button></AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Archive {client.name}?</AlertDialogTitle>
              <AlertDialogDescription>They disappear from your clients list and stop counting toward your plan. Their posts and files are kept.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={() => archive.mutate()}>{archive.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Archive</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </FormSection>
    </div>
  );
}
