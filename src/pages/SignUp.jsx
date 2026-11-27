import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { backend } from '@/api/backend';
import AuthShell from '@/components/auth/AuthShell';
import GoogleButton from '@/components/auth/GoogleButton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function SignUp() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    if (form.password.length < 8) { setError('Use at least 8 characters for your password.'); return; }
    setLoading(true); setError('');
    try {
      const { session } = await backend.auth.signUp(form);
      if (session) navigate('/', { replace: true });
      else setCheckEmail(true);
    } catch (err) {
      setError(err.message || 'Could not create your account.');
    } finally {
      setLoading(false);
    }
  };

  if (checkEmail) {
    return (
      <AuthShell title="Check your email" description={`We sent a confirmation link to ${form.email}. Open it to finish setting up your account.`}
        footer={<Link className="text-primary hover:underline" to="/login">Back to sign in</Link>}>
        <MailCheck className="mx-auto h-10 w-10 text-primary" aria-hidden="true" />
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Start your free trial" description="14 days, 1 client, no card needed."
      footer={<>Already have an account? <Link className="font-medium text-primary underline-offset-4 hover:underline" to="/login">Sign in</Link></>}>
      <GoogleButton next={'/'} />
      <form onSubmit={submit} className="mt-4 space-y-4" aria-busy={loading}>
        <div className="space-y-2">
          <Label htmlFor="fullName">Your name</Label>
          <Input id="fullName" autoComplete="name" required value={form.fullName} onChange={set('fullName')} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" required value={form.email} onChange={set('email')} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input id="password" type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set('password')} aria-describedby="password-hint" />
          <p id="password-hint" className="text-xs text-muted-foreground">At least 8 characters.</p>
        </div>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <Button type="submit" className="w-full" disabled={loading}>{loading ? 'Creating account…' : 'Create account'}</Button>
      </form>
    </AuthShell>
  );
}
