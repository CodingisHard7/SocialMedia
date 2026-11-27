import { NavLink, useNavigate } from 'react-router-dom';
import { CalendarDays, CreditCard, LogOut, Settings as SettingsIcon, Users } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useEntitlement } from '@/hooks/useEntitlement';
import { trialDaysLeft } from '@/lib/plans';
import { cn } from '@/lib/utils';

const nav = [
  { to: '/', label: 'Clients', icon: Users, end: true },
  { to: '/plans', label: 'Plan & billing', icon: CreditCard },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
];

function PlanBadge() {
  const { data } = useEntitlement();
  if (!data) return null;
  const days = data.plan_id === 'trial' ? trialDaysLeft(data.trial_ends_at) : null;
  return (
    <NavLink to="/plans" className="block rounded-lg border bg-muted/50 px-3 py-2 text-xs hover:bg-muted">
      <span className="font-medium text-foreground">{data.plan_name}</span>
      <span className="block text-muted-foreground">
        {days !== null ? (days > 0 ? `${days} day${days === 1 ? '' : 's'} left` : 'Trial ended') : `${data.active_clients} of ${data.max_clients} clients`}
      </span>
    </NavLink>
  );
}

export default function AppLayout({ children }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const handleSignOut = async () => { await signOut(); navigate('/login', { replace: true }); };

  return (
    <div className="min-h-[100dvh] md:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-card focus:px-3 focus:py-2">Skip to content</a>
      <aside className="border-b bg-sidebar md:sticky md:top-0 md:flex md:h-[100dvh] md:w-60 md:flex-col md:border-b-0 md:border-r">
        <div className="flex items-center gap-2 px-5 py-4">
          <CalendarDays className="h-5 w-5 text-primary" aria-hidden="true" />
          <span className="font-semibold">SocialMedia</span>
        </div>
        <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-0">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => cn('flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm',
                isActive ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
              <Icon className="h-4 w-4" aria-hidden="true" />{label}
            </NavLink>
          ))}
        </nav>
        <div className="hidden space-y-3 px-3 pb-4 md:mt-auto md:block">
          <PlanBadge />
          <div className="px-1 text-xs text-muted-foreground">
            <p className="truncate" title={user?.email}>{user?.email}</p>
            <button type="button" onClick={handleSignOut} className="mt-2 inline-flex items-center gap-1 hover:text-foreground">
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />Sign out
            </button>
          </div>
        </div>
      </aside>
      <main id="main" className="flex-1 px-4 py-6 md:px-10 md:py-10">
        {children}
        <button type="button" onClick={handleSignOut} className="mt-10 inline-flex items-center gap-1 text-sm text-muted-foreground md:hidden">
          <LogOut className="h-4 w-4" aria-hidden="true" />Sign out
        </button>
      </main>
    </div>
  );
}
