import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { backend } from '@/api/backend';
import AuthShell from '@/components/auth/AuthShell';
import GoogleButton from '@/components/auth/GoogleButton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { safeNext } from '@/lib/safeNext';
import { SIGNUPS_OPEN } from '@/lib/app';

export default function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true); setError('');
    try {
      await backend.auth.signIn(email, password);
      navigate(safeNext(params.get('next')), { replace: true });
    } catch (err) {
      setError(err.message || 'Could not sign in.');
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Welcome back" description="Sign in to manage your clients' content."
      footer={SIGNUPS_OPEN
        ? <>New here? <Link className="font-medium text-primary underline-offset-4 hover:underline" to="/signup">Start a free trial</Link></>
        : <>New here? <Link className="font-medium text-primary underline-offset-4 hover:underline" to="/#early-access">Request early access</Link></>}>
      <GoogleButton next={safeNext(params.get('next'))} />
      <form onSubmit={submit} className="mt-4 space-y-4" aria-busy={loading}>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link to="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground">Forgot password?</Link>
          </div>
          <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <Button type="submit" className="w-full" disabled={loading}>{loading ? 'Signing in…' : 'Sign in'}</Button>
      </form>
    </AuthShell>
  );
}
