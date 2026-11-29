import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Toaster } from '@/components/ui/toaster';
import { queryClientInstance } from '@/lib/query-client';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { SIGNUPS_OPEN } from '@/lib/app';
import AppLayout from '@/components/layout/AppLayout';
import Login from '@/pages/Login';
import SignUp from '@/pages/SignUp';
import ForgotPassword from '@/pages/ForgotPassword';
import AuthCallback from '@/pages/AuthCallback';
import Clients from '@/pages/Clients';
import Notifications from '@/pages/Notifications';
import Settings from '@/pages/Settings';
import Admin from '@/pages/Admin';
import NotFound from '@/pages/NotFound';
import ClientCalendar from '@/pages/ClientCalendar';
import ClientSettings from '@/pages/ClientSettings';
import Review from '@/pages/Review';
import Landing from '@/pages/Landing';
import Help from '@/pages/Help';

function FullPageSpinner() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center" role="status">
      <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}

function RequireAuth() {
  const { isAuthenticated, isLoading, isConfigured } = useAuth();
  const location = useLocation();
  if (!isConfigured) return <p className="p-8 text-sm text-destructive">Supabase is not configured. Add the values from .env.example.</p>;
  if (isLoading) return <FullPageSpinner />;
  if (!isAuthenticated) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  return <AppLayout><Outlet /></AppLayout>;
}

/** The home page: the landing page for visitors, the app for anyone signed in. */
function Home() {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <FullPageSpinner />;
  if (isAuthenticated) return <Navigate to="/clients" replace />;
  return <Landing />;
}

function PublicOnly() {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <FullPageSpinner />;
  if (isAuthenticated) return <Navigate to="/clients" replace />;
  return <Outlet />;
}

export default function App() {
  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <BrowserRouter>
          <Routes>
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route path="/review/:token" element={<Review />} />
            <Route path="/" element={<Home />} />
            <Route path="/help" element={<Help />} />
            <Route path="/help/:slug" element={<Help />} />
            <Route element={<PublicOnly />}>
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={SIGNUPS_OPEN ? <SignUp /> : <Navigate to="/#early-access" replace />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
            </Route>
            <Route element={<RequireAuth />}>
              <Route path="/clients" element={<Clients />} />
              <Route path="/clients/:clientId" element={<ClientCalendar />} />
              <Route path="/clients/:clientId/settings" element={<ClientSettings />} />
              <Route path="/plans" element={<Navigate to="/settings#plan" replace />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/admin" element={<Admin />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
        <Toaster />
      </QueryClientProvider>
    </AuthProvider>
  );
}
