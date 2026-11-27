import { useState } from 'react';
import { Link } from 'react-router-dom';
import { backend } from '@/api/backend';
import AuthShell from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true); setError('');
    try { await backend.auth.sendPasswordReset(email); setSent(true); }
    catch (err) { setError(err.message || 'Could not send the reset email.'); }
    finally { setLoading(false); }
  };

  return (
    <AuthShell title="Reset your password"
      description={sent ? `If an account exists for ${email}, a reset link is on its way.` : 'We will email you a link to set a new password.'}
      footer={<Link className="text-primary hover:underline" to="/login">Back to sign in</Link>}>
      {!sent && (
        <form onSubmit={submit} className="space-y-4" aria-busy={loading}>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Button type="submit" className="w-full" disabled={loading}>{loading ? 'Sending…' : 'Send reset link'}</Button>
        </form>
      )}
    </AuthShell>
  );
}
