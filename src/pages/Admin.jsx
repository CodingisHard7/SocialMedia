/**
 * Admin page (admins only): Mosscal AI key + model + prices, every user's usage,
 * credits and test access, and what each AI feature costs per credit.
 * Every action is checked again in the database (require_admin).
 */
import { useEffect, useMemo, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ChevronRight, KeyRound, Loader2, Search } from 'lucide-react';
import { backend } from '@/api/backend';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/use-toast';
import { Field, Select } from '@/components/forms/Fields';
import { PROVIDER_LABEL } from '@/lib/ai';
import { accessLabel, ago, compact, DEFAULT_PRICES, DESIGN_DEFAULTS, FEATURE_LABEL, money, totals } from '@/lib/admin';

const TABS = [['ai', 'AI setup'], ['users', 'Users'], ['usage', 'Usage'], ['requests', 'Requests']];
const PERIODS = [[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '12 months']];
const fail = (title) => (err) => toast({ title, description: err.message, variant: 'destructive' });

function Card({ title, description, children }) {
  return (
    <section className="rounded-xl border bg-card p-4 sm:p-6">
      {title && <h2 className="font-semibold">{title}</h2>}
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      <div className={title ? 'mt-5' : ''}>{children}</div>
    </section>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function AiSetup() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-ai-config'], queryFn: backend.admin.aiConfig });
  const [form, setForm] = useState({ provider: 'openai', model: '', inputPrice: '', outputPrice: '', apiKey: '' });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  useEffect(() => {
    if (data) setForm({ provider: data.provider, model: data.model || '', inputPrice: String(data.input_price_per_mtok ?? ''), outputPrice: String(data.output_price_per_mtok ?? ''), apiKey: '' });
  }, [data]);

  const save = useMutation({
    mutationFn: () => backend.admin.saveAiConfig(form),
    onSuccess: (next) => { queryClient.setQueryData(['admin-ai-config'], next); queryClient.invalidateQueries({ queryKey: ['ai-settings'] }); toast({ title: 'Mosscal AI saved' }); },
    onError: fail('Could not save'),
  });
  const test = useMutation({
    mutationFn: backend.admin.testAi,
    onSuccess: (r) => toast({ title: 'Mosscal AI works', description: `${PROVIDER_LABEL[r.provider] || r.provider} · ${r.model} answered in ${(r.ms / 1000).toFixed(1)}s.` }),
    onError: fail('Test failed'),
  });

  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Loading" />;
  if (error) return <p className="text-sm text-destructive" role="alert">{error.message}</p>;
  const keySaved = Boolean(data.has_key?.[form.provider]);
  const defaults = DEFAULT_PRICES[form.provider];
  const changeProvider = (provider) => {
    const d = DEFAULT_PRICES[provider];
    set({ provider, model: data.provider === provider ? data.model || '' : '', inputPrice: String(data.provider === provider ? data.input_price_per_mtok : d.input), outputPrice: String(data.provider === provider ? data.output_price_per_mtok : d.output), apiKey: '' });
  };

  return (
    <div className="space-y-4">
      <Card title="Mosscal AI" description="The AI everyone on Mosscal AI uses (paid with credits). Users with their own key are not affected.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <Field label="Provider" htmlFor="ai-provider">
            <Select id="ai-provider" value={form.provider} onChange={changeProvider} className="h-11 text-base">
              {Object.keys(DEFAULT_PRICES).map((p) => <option key={p} value={p}>{PROVIDER_LABEL[p] || p}</option>)}
            </Select>
          </Field>
          <Field label="API key" htmlFor="ai-key" hint={keySaved ? 'A key is saved. Paste a new one only to replace it.' : 'Stored encrypted in Supabase Vault. It is never shown again.'}>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input id="ai-key" type="password" autoComplete="off" value={form.apiKey} onChange={(e) => set({ apiKey: e.target.value })}
                placeholder={keySaved ? '•••••••• saved' : 'Paste key'} className="h-11 pl-9 text-base" />
            </div>
          </Field>
          <Field label="Model" htmlFor="ai-model" hint={`Leave empty for the default (${defaults.model}).`}>
            <Input id="ai-model" value={form.model} onChange={(e) => set({ model: e.target.value })} placeholder={defaults.model} className="h-11 text-base" autoCapitalize="off" autoCorrect="off" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Input $ / 1M tokens" htmlFor="ai-in">
              <Input id="ai-in" inputMode="decimal" value={form.inputPrice} onChange={(e) => set({ inputPrice: e.target.value })} className="h-11 text-base" />
            </Field>
            <Field label="Output $ / 1M tokens" htmlFor="ai-out">
              <Input id="ai-out" inputMode="decimal" value={form.outputPrice} onChange={(e) => set({ outputPrice: e.target.value })} className="h-11 text-base" />
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">Prices are only used to estimate cost on this page. Check your provider&apos;s pricing page for the model you pick.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" className="h-11" disabled={save.isPending}>{save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Save</Button>
            <Button type="button" variant="outline" className="h-11" disabled={test.isPending || !data.has_key?.[data.provider]} onClick={() => test.mutate()}>
              {test.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}Test Mosscal AI
            </Button>
          </div>
          {data.updated_at && <p className="text-xs text-muted-foreground">Last changed {ago(data.updated_at)}.</p>}
        </form>
      </Card>
      <DesignSetup data={data} />
      <DriveSetup />
      <EmailSetup />
      <PostingSetup />
    </div>
  );
}

function DesignSetup({ data }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({});
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  useEffect(() => {
    setForm({ designModel: data.design_model || '', designInput: String(data.design_input_price_per_mtok ?? ''), designOutput: String(data.design_output_price_per_mtok ?? ''),
      imageModel: data.image_model || '', imagePrice: String(data.image_price_each ?? '') });
  }, [data]);
  const save = useMutation({
    mutationFn: () => backend.admin.saveDesignConfig(form),
    onSuccess: (next) => { queryClient.setQueryData(['admin-ai-config'], next); toast({ title: 'Design AI saved' }); },
    onError: fail('Could not save'),
  });
  const d = DESIGN_DEFAULTS[data.provider] || DESIGN_DEFAULTS.openai;
  const imageNote = data.has_key?.openai ? 'Photos use your OpenAI key.' : data.has_key?.google ? 'Photos use your Google key.' : 'Add an OpenAI or Google key above to allow AI photos.';
  return (
    <Card title="Design AI" description="Designs need a stronger model that can see images. Each design is several calls, so it costs more than writing a caption.">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Design model" htmlFor="d-model" hint={`Leave empty for the default (${d.model}).`}>
          <Input id="d-model" value={form.designModel || ''} onChange={(e) => set({ designModel: e.target.value })} placeholder={d.model} className="h-11 text-base" autoCapitalize="off" autoCorrect="off" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Input $ / 1M tokens" htmlFor="d-in"><Input id="d-in" inputMode="decimal" value={form.designInput || ''} onChange={(e) => set({ designInput: e.target.value })} className="h-11 text-base" /></Field>
          <Field label="Output $ / 1M tokens" htmlFor="d-out"><Input id="d-out" inputMode="decimal" value={form.designOutput || ''} onChange={(e) => set({ designOutput: e.target.value })} className="h-11 text-base" /></Field>
        </div>
        <Field label="Photo model" htmlFor="i-model" hint={`${imageNote} Leave empty for the default${d.image ? ` (${d.image})` : ''}.`}>
          <Input id="i-model" value={form.imageModel || ''} onChange={(e) => set({ imageModel: e.target.value })} placeholder={d.image || 'gpt-image-2'} className="h-11 text-base" autoCapitalize="off" autoCorrect="off" />
        </Field>
        <Field label="$ per AI photo" htmlFor="i-price"><Input id="i-price" inputMode="decimal" value={form.imagePrice || ''} onChange={(e) => set({ imagePrice: e.target.value })} className="h-11 text-base" /></Field>
        <Button type="submit" className="h-11 w-full sm:w-auto" disabled={save.isPending}>{save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Save design AI</Button>
      </form>
    </Card>
  );
}

/**
 * A key or ID field like the AI key: empty, showing "saved" when one is stored. Leaving it empty
 * keeps the saved value; pasting a new one replaces it.
 */
function KeyField({ id, label, value, onChange, saved, hint, placeholder = 'Paste key' }) {
  return (
    <Field label={label} htmlFor={id} hint={saved ? 'Saved. Paste a new one only to replace it.' : hint}>
      <div className="relative">
        <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input id={id} type="password" autoComplete="off" value={value} onChange={onChange}
          placeholder={saved ? '•••••••• saved' : placeholder} className="h-11 pl-9 text-base" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
      </div>
    </Field>
  );
}

function EmailSetup() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ['email-config'], queryFn: backend.admin.emailConfig });
  const [form, setForm] = useState({ accountId: '', mailFrom: '', token: '' });
  useEffect(() => { if (data) setForm({ accountId: '', mailFrom: data.mail_from || '', token: '' }); }, [data]);
  const save = useMutation({
    mutationFn: () => backend.admin.saveEmailConfig(form),
    onSuccess: (next) => { queryClient.setQueryData(['email-config'], next); setForm((f) => ({ ...f, token: '', accountId: '' })); toast({ title: next?.ready ? 'Email alerts are on' : 'Email settings saved' }); },
    onError: fail('Could not save'),
  });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const plain = { className: 'h-11 text-base', autoCapitalize: 'off', autoCorrect: 'off', spellCheck: false };
  return (
    <Card title="Email" description={data?.ready ? 'On: users get an email when a client approves or comments on their review link.' : 'Off until all three are filled in. Emails are sent with Cloudflare Email Service.'}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <KeyField id="e-account" label="Cloudflare account ID" value={form.accountId} onChange={set('accountId')} saved={Boolean(data?.account_id)}
          hint="On your domain's Overview page in Cloudflare, under API on the right." placeholder="Paste the account ID" />
        <KeyField id="e-token" label="Email sending API token" value={form.token} onChange={set('token')} saved={Boolean(data?.has_token)}
          hint="My Profile → API Tokens → Create Token, with email sending permission. Stored encrypted; never shown again." placeholder="Paste the token" />
        <Field label="Send from" htmlFor="e-from" hint="An address on a domain you set up in Cloudflare Email Service.">
          <Input id="e-from" type="email" value={form.mailFrom} onChange={set('mailFrom')} placeholder="notifications@ilanborowski.com" {...plain} />
        </Field>
        <Button type="submit" className="h-11 w-full sm:w-auto" disabled={save.isPending}>{save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Save email settings</Button>
      </form>
    </Card>
  );
}

const REQUEST_STATUS = { new: 'New', invited: 'Invited', declined: 'Declined' };

/** Early access requests from the landing page. Invite people from Supabase (Authentication → Users → Invite). */
function AccessRequests() {
  const queryClient = useQueryClient();
  const { data = [], isLoading } = useQuery({ queryKey: ['access-requests'], queryFn: backend.admin.accessRequests });
  const set = useMutation({
    mutationFn: ({ id, status }) => backend.admin.setAccessRequest(id, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['access-requests'] }),
    onError: fail('Could not update'),
  });
  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Loading" />;
  return (
    <Card title="Early access requests" description="From the landing page. To let someone in, invite their email in Supabase (Authentication → Users → Invite user), then mark them Invited here.">
      {!data.length && <p className="text-sm text-muted-foreground">No requests yet.</p>}
      <ul className="divide-y">
        {data.map((r) => (
          <li key={r.id} className="space-y-1 py-3 text-sm">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium">{r.name}</span>
              <a href={`mailto:${r.email}`} className="text-primary underline-offset-2 hover:underline">{r.email}</a>
              <span className="text-xs text-muted-foreground">{ago(r.created_at)}</span>
            </div>
            {(r.business || r.clients) && <p className="text-muted-foreground">{[r.business, r.clients && `${r.clients} clients`].filter(Boolean).join(', ')}</p>}
            {r.message && <p className="whitespace-pre-wrap">{r.message}</p>}
            <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label={`Status for ${r.name}`}>
              {Object.entries(REQUEST_STATUS).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={r.status === k} disabled={set.isPending} onClick={() => set.mutate({ id: r.id, status: k })}
                  className={`h-9 rounded-full border px-3 text-xs ${r.status === k ? 'border-foreground bg-foreground text-background' : 'bg-background'}`}>{label}</button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function PostingSetup() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ['posting-config'], queryFn: backend.admin.postingConfig });
  const [key, setKey] = useState('');
  const save = useMutation({
    mutationFn: async () => {
      if (key.trim()) await backend.admin.savePostingConfig(key.trim()); else await backend.admin.savePostingConfig(null);
      await backend.admin.setupPostingWebhook();
      return backend.admin.postingConfig();
    },
    onSuccess: (next) => { queryClient.setQueryData(['posting-config'], next); setKey(''); toast({ title: next?.ready ? 'Posting is on' : 'Zernio key saved' }); },
    onError: (err) => { queryClient.invalidateQueries({ queryKey: ['posting-config'] }); fail('Could not finish posting setup')(err); },
  });
  return (
    <Card title="Posting (Zernio)" description={data?.ready
      ? 'On: users can connect their clients\' Instagram, Facebook and LinkedIn and schedule approved posts.'
      : data?.has_key ? 'Key saved, but the webhook isn\'t connected yet. Press Save to try again.' : 'Off until a Zernio API key is saved. Zernio posts to the channels and reports back when posts go live.'}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <KeyField id="z-key" label="Zernio API key" value={key} onChange={(e) => setKey(e.target.value)} saved={Boolean(data?.has_key)}
          hint="In Zernio: Settings → API Keys → Create. Stored encrypted; never shown again." placeholder="Paste the API key" />
        <Button type="submit" className="h-11 w-full sm:w-auto" disabled={save.isPending || (!key.trim() && !data?.has_key)}>
          {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}{data?.has_key && !key.trim() ? 'Reconnect webhook' : 'Save posting settings'}
        </Button>
      </form>
    </Card>
  );
}

function DriveSetup() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ['drive-config'], queryFn: backend.drive.config });
  const [form, setForm] = useState({ clientId: '', apiKey: '', appId: '' });
  useEffect(() => { if (data) setForm({ clientId: '', apiKey: '', appId: data.app_id || '' }); }, [data]);
  const save = useMutation({
    mutationFn: () => backend.admin.saveDriveConfig(form),
    onSuccess: (next) => { queryClient.setQueryData(['drive-config'], next); setForm((f) => ({ ...f, clientId: '', apiKey: '' })); toast({ title: next?.ready ? 'Google Drive is on' : 'Google Drive saved' }); },
    onError: fail('Could not save'),
  });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  return (
    <Card title="Google Drive" description={data?.ready ? 'On: users can bring photos and videos in from their Google Drive.' : 'Off until all three are filled in. Users then get a "From Google Drive" button wherever they add photos.'}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <KeyField id="g-client" label="OAuth client ID" value={form.clientId} onChange={set('clientId')} saved={Boolean(data?.client_id)}
          hint="Google Cloud → APIs & Services → Credentials → your Web client." placeholder="1234…apps.googleusercontent.com" />
        <KeyField id="g-key" label="API key" value={form.apiKey} onChange={set('apiKey')} saved={Boolean(data?.api_key)}
          hint="Credentials → Create credentials → API key, limited to the Google Picker API." placeholder="AIza…" />
        <Field label="Project number" htmlFor="g-app" hint="Google Cloud → the project's Dashboard (numbers only).">
          <Input id="g-app" value={form.appId} onChange={set('appId')} placeholder="123456789012" className="h-11 text-base" inputMode="numeric" autoComplete="off" />
        </Field>
        <Button type="submit" className="h-11 w-full sm:w-auto" disabled={save.isPending}>{save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Save Google Drive</Button>
      </form>
    </Card>
  );
}

function UserSheet({ user, onClose, days }) {
  const queryClient = useQueryClient();
  const { user: me } = useAuth();
  const [amount, setAmount] = useState('100');
  const refresh = () => { queryClient.invalidateQueries({ queryKey: ['admin-users'] }); queryClient.invalidateQueries({ queryKey: ['entitlement'] }); };
  const credits = useMutation({
    mutationFn: (n) => backend.admin.adjustCredits(user.user_id, n, n > 0 ? 'Added by admin' : 'Removed by admin'),
    onSuccess: (balance) => { refresh(); toast({ title: `Balance is now ${balance.toLocaleString()} credits` }); },
    onError: fail('Could not change credits'),
  });
  const access = useMutation({
    mutationFn: ({ unlimited, extend }) => backend.admin.setAccess(user.user_id, unlimited, extend || 0),
    onSuccess: () => { refresh(); toast({ title: 'Access updated' }); },
    onError: fail('Could not change access'),
  });
  if (!user) return null;
  const n = Math.max(0, Math.round(Number(amount) || 0));
  const isMe = user.user_id === me?.id;
  const rows = [
    ['Access', accessLabel(user)],
    ['Credits left', user.admin_unlimited ? 'Unlimited' : (user.ai_credit_balance ?? 0).toLocaleString()],
    ['Clients', user.clients], ['Posts', user.posts],
    ['AI calls', `${user.ai_calls}${user.failed_calls ? ` (${user.failed_calls} failed)` : ''}`],
    ['Tokens in / out', `${compact(user.input_tokens)} / ${compact(user.output_tokens)}`],
    ['Credits used', user.credits_used], ['Est. AI cost', money(user.managed_cost_usd)],
    ['AI', user.own_key ? 'Own key' : 'Mosscal AI'], ['Last AI use', ago(user.last_ai_at)],
    ['Joined', new Date(user.created_at).toLocaleDateString()],
    ...(user.plan_id === 'trial' && user.trial_ends_at ? [['Trial ends', new Date(user.trial_ends_at).toLocaleDateString()]] : []),
  ];
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto rounded-t-2xl pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:mx-auto sm:max-w-lg" onOpenAutoFocus={(e) => e.preventDefault()}>
        <SheetHeader className="pr-10 text-left">
          <SheetTitle className="truncate">{user.full_name || user.email}</SheetTitle>
          <SheetDescription className="truncate">{user.email}</SheetDescription>
        </SheetHeader>
        <p className="mt-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Last {days} days</p>
        <dl className="mt-2 divide-y rounded-xl border text-sm">
          {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 px-3 py-2.5"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium tabular-nums">{v}</dd></div>)}
        </dl>

        <h3 className="mt-6 font-semibold">Credits</h3>
        <div className="mt-2 flex gap-2">
          <Input aria-label="Number of credits" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} className="h-11 w-28 text-base" />
          <Button className="h-11 flex-1" disabled={!n || credits.isPending} onClick={() => credits.mutate(n)}>Add</Button>
          <Button variant="outline" className="h-11 flex-1" disabled={!n || credits.isPending} onClick={() => credits.mutate(-n)}>Remove</Button>
        </div>

        <h3 className="mt-6 font-semibold">Test access</h3>
        <p className="mt-1 text-sm text-muted-foreground">Unlimited skips plan limits and credits. Use it for test users until billing is live.</p>
        <div className="mt-3 flex flex-col gap-2">
          {isMe ? <p className="text-sm text-muted-foreground">This is you. Your admin access can&apos;t be removed here.</p> : (
            <Button variant={user.admin_unlimited ? 'outline' : 'default'} className="h-11" disabled={access.isPending}
              onClick={() => access.mutate({ unlimited: !user.admin_unlimited })}>
              {user.admin_unlimited ? 'Turn off unlimited' : 'Give unlimited access'}
            </Button>
          )}
          {user.plan_id === 'trial' && (
            <Button variant="outline" className="h-11" disabled={access.isPending} onClick={() => access.mutate({ unlimited: user.admin_unlimited, extend: 14 })}>Extend trial by 14 days</Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Users({ days }) {
  const { data = [], isLoading, error } = useQuery({ queryKey: ['admin-users', days], queryFn: () => backend.admin.users(days) });
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? data.filter((u) => `${u.email} ${u.full_name}`.toLowerCase().includes(t)) : data;
  }, [data, q]);
  const sum = totals(data);
  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Loading" />;
  if (error) return <p className="text-sm text-destructive" role="alert">{error.message}</p>;
  const open = data.find((u) => u.user_id === openId);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Users" value={sum.users} />
        <Stat label="AI calls" value={compact(sum.calls)} />
        <Stat label="Credits used" value={compact(sum.credits)} />
        <Stat label="Est. AI cost" value={money(sum.cost)} />
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input type="search" aria-label="Search users" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} className="h-11 pl-9 text-base" />
      </div>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {list.map((u) => (
          <li key={u.user_id}>
            <button type="button" onClick={() => setOpenId(u.user_id)} className="flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{u.full_name || u.email}</span>
                <span className="block truncate text-xs text-muted-foreground">{accessLabel(u)} · {u.clients} client{u.clients === 1 ? '' : 's'} · {u.own_key ? 'own key' : `${u.admin_unlimited ? '∞' : (u.ai_credit_balance ?? 0).toLocaleString()} credits`}</span>
              </span>
              <span className="text-right text-xs tabular-nums">
                <span className="block font-medium">{money(u.managed_cost_usd)}</span>
                <span className="block text-muted-foreground">{u.ai_calls} calls</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </li>
        ))}
        {!list.length && <li className="px-4 py-6 text-center text-sm text-muted-foreground">No users match.</li>}
      </ul>
      {open && <UserSheet user={open} days={days} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function Usage({ days }) {
  const { data = [], isLoading, error } = useQuery({ queryKey: ['admin-usage', days], queryFn: () => backend.admin.usageByFeature(days) });
  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Loading" />;
  if (error) return <p className="text-sm text-destructive" role="alert">{error.message}</p>;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">What each AI feature costs. &ldquo;Cost per credit&rdquo; is what one credit costs Mosscal on average; use it to price credit packs.</p>
      {!data.length && <Card><p className="text-center text-sm text-muted-foreground">No AI use in this period yet.</p></Card>}
      {data.map((f) => (
        <Card key={f.feature}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-semibold">{FEATURE_LABEL[f.feature] || f.feature}</h2>
            <span className="text-sm font-medium tabular-nums">{money(f.managed_cost_usd)}</span>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <div><dt className="text-xs text-muted-foreground">Calls</dt><dd className="tabular-nums">{f.calls}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Credits used</dt><dd className="tabular-nums">{f.credits_used}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Tokens in / out</dt><dd className="tabular-nums">{compact(f.input_tokens)} / {compact(f.output_tokens)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Cost per credit</dt><dd className="tabular-nums">{f.cost_per_credit_usd == null ? '—' : money(f.cost_per_credit_usd)}</dd></div>
          </dl>
        </Card>
      ))}
    </div>
  );
}

export default function Admin() {
  const { data: checked, isLoading } = useQuery({ queryKey: ['is-admin'], queryFn: backend.admin.isAdmin, staleTime: 5 * 60_000 });
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'ai';
  const [days, setDays] = useState(30);
  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Loading" />;
  if (!checked) return <Navigate to="/clients" replace />;
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold">Admin</h1>
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })} className="mt-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <TabsList className="grid w-full grid-cols-4 sm:w-auto">{TABS.map(([k, l]) => <TabsTrigger key={k} value={k} className="min-h-[40px]">{l}</TabsTrigger>)}</TabsList>
          {tab !== 'ai' && (
            <Select id="admin-period" value={String(days)} onChange={(v) => setDays(Number(v))} className="h-11 text-base sm:w-40">
              {PERIODS.map(([d, l]) => <option key={d} value={d}>Last {l}</option>)}
            </Select>
          )}
        </div>
        <div className="mt-4">
          <TabsContent value="ai" className="mt-0"><AiSetup /></TabsContent>
          <TabsContent value="users" className="mt-0"><Users days={days} /></TabsContent>
          <TabsContent value="usage" className="mt-0"><Usage days={days} /></TabsContent>
          <TabsContent value="requests" className="mt-0"><AccessRequests /></TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
