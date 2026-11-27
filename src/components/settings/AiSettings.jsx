import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, KeyRound, Loader2, Sparkles } from 'lucide-react';
import { backend } from '@/api/backend';
import { useEntitlement } from '@/hooks/useEntitlement';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import { Field, Select } from '@/components/forms/Fields';
import { PROVIDER_LABEL } from '@/lib/ai';
import { cn } from '@/lib/utils';

function Choice({ selected, onSelect, icon: Icon, title, children }) {
  return (
    <button type="button" role="radio" aria-checked={selected} onClick={onSelect}
      className={cn('flex w-full items-start gap-3 rounded-xl border p-4 text-left transition', selected ? 'border-primary bg-accent/50 ring-1 ring-primary' : 'hover:bg-muted/50')}>
      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
      <span className="flex-1">
        <span className="block font-medium">{title}</span>
        <span className="block text-sm text-muted-foreground">{children}</span>
      </span>
      {selected && <Check className="h-5 w-5 text-primary" aria-hidden="true" />}
    </button>
  );
}

/** Which AI powers the account: Mosscal AI (credits) or the user's own key (no credits). */
export default function AiSettings() {
  const queryClient = useQueryClient();
  const { data: entitlement } = useEntitlement();
  const { data, isLoading, error } = useQuery({ queryKey: ['ai-settings'], queryFn: backend.ai.settings });
  const [mode, setMode] = useState('managed');
  const [provider, setProvider] = useState('openai');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  useEffect(() => {
    if (!data) return;
    setMode(data.provider === 'managed' ? 'managed' : 'own');
    if (data.provider !== 'managed') { setProvider(data.provider); setModel(data.model || ''); }
  }, [data]);

  const save = useMutation({
    mutationFn: () => backend.ai.saveSettings(mode === 'managed' ? { provider: 'managed' } : { provider, model, api_key: apiKey }),
    onSuccess: () => { setApiKey(''); queryClient.invalidateQueries({ queryKey: ['ai-settings'] }); toast({ title: 'AI settings saved' }); },
  });

  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Loading" />;
  if (error) return <p className="text-sm text-destructive" role="alert">{error.message}</p>;
  const keySaved = data.provider === provider && data.has_key;

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="space-y-2" role="radiogroup" aria-label="AI provider">
        <Choice selected={mode === 'managed'} onSelect={() => setMode('managed')} icon={Sparkles} title="Mosscal AI">
          Uses AI credits from your plan.{entitlement ? ` You have ${entitlement.admin_unlimited ? 'unlimited' : entitlement.ai_credit_balance.toLocaleString()} left.` : ''}
          {!data.managed_available && ' (Not switched on yet.)'}
        </Choice>
        <Choice selected={mode === 'own'} onSelect={() => setMode('own')} icon={KeyRound} title="Use my own AI key">
          No credits used; your provider bills you directly.
        </Choice>
      </div>

      {mode === 'own' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Provider" htmlFor="provider">
            <Select id="provider" value={provider} onChange={(v) => { setProvider(v); setModel(''); }}>
              {['openai', 'anthropic', 'google'].map((p) => <option key={p} value={p}>{PROVIDER_LABEL[p]}</option>)}
            </Select>
          </Field>
          <Field label="Model (optional)" hint={`Leave empty for ${data.default_models?.[provider]}.`} htmlFor="model">
            <Input id="model" value={model} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder={data.default_models?.[provider]} onChange={(e) => setModel(e.target.value)} />
          </Field>
          <Field className="sm:col-span-2" label="API key" htmlFor="apikey" hint={keySaved ? 'A key is saved. Paste a new one only to replace it.' : 'Stored encrypted. It is never shown again.'}>
            <Input id="apikey" type="password" autoComplete="off" value={apiKey} placeholder={keySaved ? '•••••••• saved' : 'Paste your key'} onChange={(e) => setApiKey(e.target.value)} />
          </Field>
        </div>
      )}
      {save.error && <p className="text-sm text-destructive" role="alert">{save.error.message}</p>}
      <Button type="submit" disabled={save.isPending || (mode === 'own' && !apiKey && !keySaved)}>
        {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Save AI settings
      </Button>
    </form>
  );
}
