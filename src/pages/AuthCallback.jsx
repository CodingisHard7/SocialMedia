import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { safeNext } from '@/lib/safeNext';

// Email confirmation and password-reset links land here. The Supabase client
// exchanges the code in the URL for a session on its own (detectSessionInUrl).
export default function AuthCallback() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { isAuthenticated, isLoading } = useAuth();
  const [timedOut, setTimedOut] = useState(false);
  const providerError = params.get('error_description') || new URLSearchParams(window.location.hash.slice(1)).get('error_description');

  useEffect(() => {
    if (isAuthenticated) navigate(safeNext(params.get('next')), { replace: true });
  }, [isAuthenticated, navigate, params]);

  useEffect(() => {
    const timer = window.setTimeout(() => setTimedOut(true), 10000);
    return () => window.clearTimeout(timer);
  }, []);

  if (providerError || (timedOut && !isLoading && !isAuthenticated)) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center p-4">
        <div className="max-w-sm rounded-xl border bg-card p-6 text-center">
          <h1 className="font-semibold">That link didn&apos;t work</h1>
          <p className="mt-2 text-sm text-muted-foreground" role="alert">{providerError || 'The link may have expired. Try signing in again.'}</p>
          <Link className="mt-4 inline-block text-sm text-primary hover:underline" to="/login">Go to sign in</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-[100dvh] items-center justify-center gap-2" role="status">
      <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
      <span className="text-sm text-muted-foreground">Signing you in…</span>
    </main>
  );
}
