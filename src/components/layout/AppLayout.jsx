/**
 * App shell. Mobile first: a slim top bar and a bottom tab bar on phones;
 * a sidebar from tablet width up. Safe areas keep content clear of the notch and home bar.
 */
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Bell, CalendarDays, CircleHelp, LogOut, Settings as SettingsIcon, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useEntitlement } from '@/hooks/useEntitlement';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { useNotifications } from '@/hooks/useNotifications';
import { trialDaysLeft } from '@/lib/plans';
import { APP_NAME } from '@/lib/app';
import { cn } from '@/lib/utils';

const nav = [
  { to: '/clients', label: 'Clients', icon: Users, end: false, match: (p) => p.startsWith('/clients') },
  { to: '/notifications', label: 'Notifications', icon: Bell, badge: true },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
];
const adminItem = { to: '/admin', label: 'Admin', icon: ShieldCheck };

function planLine(data) {
  if (!data) return '';
  if (data.admin_unlimited) return 'Admin · unlimited';
  if (data.plan_id === 'trial') {
    const days = trialDaysLeft(data.trial_ends_at);
    return days > 0 ? `${days} day${days === 1 ? '' : 's'} left in trial` : 'Trial ended';
  }
  return `${data.active_clients} of ${data.max_clients} clients`;
}

function PlanBadge() {
  const { data } = useEntitlement();
  if (!data) return null;
  return (
    <NavLink to="/settings#plan" className="block rounded-lg border bg-muted/50 px-3 py-2 text-xs hover:bg-muted">
      <span className="font-medium text-foreground">{data.admin_unlimited ? 'Admin' : data.plan_name}</span>
      <span className="block text-muted-foreground">{planLine(data)}</span>
    </NavLink>
  );
}

function Badge({ count, className }) {
  if (!count) return null;
  return <span className={cn('min-w-[18px] rounded-full bg-red-500 px-1 text-center text-[10px] font-semibold leading-[18px] text-white', className)}>{count > 99 ? '99+' : count}<span className="sr-only"> new</span></span>;
}

const isActive = (item, pathname) => (item.match ? item.match(pathname) : pathname.startsWith(item.to));

export default function AppLayout({ children }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isAdmin = useIsAdmin();
  const items = isAdmin ? [...nav, adminItem] : nav;
  const { unread } = useNotifications();
  const handleSignOut = async () => { await signOut(); navigate('/login', { replace: true }); };

  return (
    <div className="min-h-[100dvh] md:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-card focus:px-3 focus:py-2">Skip to content</a>

      {/* Phone: top bar */}
      <header className="sticky top-0 z-30 flex items-center gap-2 border-b bg-background/95 px-4 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] backdrop-blur md:hidden">
        <CalendarDays className="h-5 w-5 text-primary" aria-hidden="true" />
        <span className="font-semibold">{APP_NAME}</span>
        <NavLink to="/help" aria-label="Help" className="-mr-2 ml-auto inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
          <CircleHelp className="h-5 w-5" aria-hidden="true" />
        </NavLink>
      </header>

      {/* Tablet and up: sidebar */}
      <aside className="hidden border-r bg-sidebar md:sticky md:top-0 md:flex md:h-[100dvh] md:w-60 md:flex-col">
        <div className="flex items-center gap-2 px-5 py-4">
          <CalendarDays className="h-5 w-5 text-primary" aria-hidden="true" />
          <span className="font-semibold">{APP_NAME}</span>
        </div>
        <nav aria-label="Main" className="flex flex-col gap-1 px-3">
          {items.map((item) => (
            <NavLink key={item.to} to={item.to}
              className={() => cn('flex items-center gap-2 rounded-lg px-3 py-2 text-sm',
                isActive(item, pathname) ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
              <item.icon className="h-4 w-4" aria-hidden="true" />{item.longLabel || item.label}
              {item.badge && <Badge count={unread} className="ml-auto" />}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-3 px-3 pb-4">
          <PlanBadge />
          <NavLink to="/help" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
            <CircleHelp className="h-4 w-4" aria-hidden="true" />Help
          </NavLink>
          <div className="px-1 text-xs text-muted-foreground">
            <p className="truncate" title={user?.email}>{user?.email}</p>
            <button type="button" onClick={handleSignOut} className="mt-2 inline-flex items-center gap-1 hover:text-foreground">
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />Sign out
            </button>
          </div>
        </div>
      </aside>

      <main id="main" className="min-w-0 flex-1 px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-4 md:px-10 md:pb-10 md:pt-10">
        {children}
      </main>

      {/* Phone: bottom tab bar */}
      <nav aria-label="Main" className={cn('fixed inset-x-0 bottom-0 z-30 grid border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden', items.length === 4 ? 'grid-cols-4' : 'grid-cols-3')}>
        {items.map((item) => {
          const active = isActive(item, pathname);
          return (
            <NavLink key={item.to} to={item.to} aria-current={active ? 'page' : undefined}
              className={cn('flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px]', active ? 'font-medium text-primary' : 'text-muted-foreground')}>
              <span className="relative"><item.icon className="h-5 w-5" aria-hidden="true" />{item.badge && <Badge count={unread} className="absolute -right-3 -top-1.5" />}</span>{item.label}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
