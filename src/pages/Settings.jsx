import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { ImageIcon, Loader2, LogOut, Upload } from 'lucide-react';
import { backend } from '@/api/backend';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/components/ui/use-toast';
import AiSettings from '@/components/settings/AiSettings';
import PlanBilling from '@/pages/Plans';
import { Switch } from '@/components/ui/switch';
import { mediaUrl, uploadAccountImage } from '@/lib/media';
import { shrinkImage } from '@/lib/design';
import { logoSrc } from '@/api/review';

function Section({ id, title, description, children }) {
  return (
    <section id={id} className="scroll-mt-20 rounded-xl border bg-card p-4 sm:p-6">
      <h2 className="font-semibold">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function ProfileForm({ user }) {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ['profile', user.id], queryFn: () => backend.profile.get(user.id) });
  const [fullName, setFullName] = useState('');
  useEffect(() => { if (data) setFullName(data.full_name); }, [data]);
  const save = useMutation({
    mutationFn: () => backend.profile.update(user.id, { full_name: fullName }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['profile', user.id] }); toast({ title: 'Profile saved' }); },
    onError: (err) => toast({ title: 'Could not save', description: err.message, variant: 'destructive' }),
  });
  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="space-y-2"><Label htmlFor="full-name">Your name</Label><Input id="full-name" value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="email">Email</Label><Input id="email" value={user.email} disabled /></div>
      <div className="sm:col-span-2"><Button type="submit" disabled={save.isPending}>Save</Button></div>
    </form>
  );
}

/** Your logo, shown on client review pages. */
function LogoField({ value, onChange }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const src = logoSrc(value, mediaUrl);
  const pick = async (file) => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const small = file.size > 2 * 1048576 && file.type !== 'image/png' ? await shrinkImage(file, 800) : file;
      onChange((await uploadAccountImage(small)).key);
    } catch (err) { setError(err.message); } finally { setBusy(false); if (input.current) input.current.value = ''; }
  };
  return (
    <div className="space-y-2 sm:col-span-2">
      <Label>Logo</Label>
      <div className="flex items-center gap-3">
        <div className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-white">
          {src ? <img src={src} alt="Your logo" className="max-h-full max-w-full object-contain p-1" /> : <ImageIcon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />}
        </div>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Upload className="mr-1.5 h-4 w-4" />}{src ? 'Replace' : 'Upload logo'}
          </Button>
          {src && <Button type="button" variant="ghost" className="h-11" onClick={() => onChange('')}>Remove</Button>}
        </div>
      </div>
      <p className={error ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>{error || 'PNG with a transparent background looks best. Remember to save.'}</p>
    </div>
  );
}

function BrandingForm({ user }) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['account-settings', user.id], queryFn: () => backend.accountSettings.get(user.id) });
  const [form, setForm] = useState(null);
  useEffect(() => { if (data) setForm(data); }, [data]);
  const save = useMutation({
    mutationFn: () => backend.accountSettings.update(user.id, form),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['account-settings', user.id] }); toast({ title: 'Branding saved' }); },
    onError: (err) => toast({ title: 'Could not save', description: err.message, variant: 'destructive' }),
  });
  if (isLoading || !form) return <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Loading" />;
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const colorValid = form.brand_color === '' || /^#[0-9A-Fa-f]{6}$/.test(form.brand_color);

  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (colorValid) save.mutate(); }}>
      <div className="space-y-2"><Label htmlFor="business-name">Business name</Label><Input id="business-name" value={form.business_name} onChange={set('business_name')} placeholder="Sarah Social Co." /></div>
      <div className="space-y-2"><Label htmlFor="reply-to">Reply-to email</Label><Input id="reply-to" type="email" value={form.reply_to_email} onChange={set('reply_to_email')} placeholder="hello@sarahsocial.com" /></div>
      <div className="space-y-2">
        <Label htmlFor="brand-color">Brand colour</Label>
        <div className="flex gap-2">
          <input type="color" aria-label="Pick brand colour" className="h-10 w-12 cursor-pointer rounded border bg-transparent" value={colorValid && form.brand_color ? form.brand_color : '#1B7069'} onChange={set('brand_color')} />
          <Input id="brand-color" value={form.brand_color} onChange={set('brand_color')} placeholder="#1B7069" aria-invalid={!colorValid} aria-describedby="color-hint" />
        </div>
        <p id="color-hint" className={colorValid ? 'text-xs text-muted-foreground' : 'text-xs text-destructive'}>{colorValid ? 'Shown on your client review page.' : 'Use a hex colour like #1B7069.'}</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="timezone">Time zone</Label>
        <Input id="timezone" value={form.timezone} onChange={set('timezone')} placeholder="America/New_York" />
      </div>
      <LogoField value={form.logo_url} onChange={(logo_url) => setForm((f) => ({ ...f, logo_url }))} />
      <label className="flex items-start gap-3 text-sm sm:col-span-2">
        <Switch checked={form.notify_email !== false} onCheckedChange={(v) => setForm((f) => ({ ...f, notify_email: v }))} className="mt-0.5" />
        <span>Email me when a client approves or comments<span className="block text-xs text-muted-foreground">Sent to {user.email}.</span></span>
      </label>
      <div className="sm:col-span-2"><Button type="submit" disabled={save.isPending || !colorValid}>Save branding</Button></div>
    </form>
  );
}

function PasswordForm() {
  const [password, setPassword] = useState('');
  const save = useMutation({
    mutationFn: () => backend.auth.updatePassword(password),
    onSuccess: () => { setPassword(''); toast({ title: 'Password updated' }); },
    onError: (err) => toast({ title: 'Could not update password', description: err.message, variant: 'destructive' }),
  });
  return (
    <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="flex-1 space-y-2"><Label htmlFor="new-password">New password</Label><Input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
      <Button type="submit" variant="outline" disabled={save.isPending}>Update password</Button>
    </form>
  );
}

export default function Settings() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { hash } = useLocation();
  // /settings#plan (and the old /plans page) jumps to Plan & billing.
  useEffect(() => { if (hash) setTimeout(() => document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' }), 100); }, [hash]);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Your account, your plan and the branding your clients see.</p>
      </header>
      <Section title="Profile"><ProfileForm user={user} /></Section>
      <Section id="plan" title="Plan & billing"><PlanBilling /></Section>
      <Section title="Your branding" description="Shown to your clients on their review link."><BrandingForm user={user} /></Section>
      <Section title="AI" description="Plans months and writes captions for your clients."><AiSettings /></Section>
      <Section title="Password"><PasswordForm /></Section>
      <Section title="Sign out" description={`Signed in as ${user.email}.`}>
        <Button variant="outline" onClick={async () => { await signOut(); navigate('/login', { replace: true }); }}>
          <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />Sign out
        </Button>
      </Section>
    </div>
  );
}
