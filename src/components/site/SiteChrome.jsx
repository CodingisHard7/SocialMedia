/** Header and footer for the public pages (landing page and help), plus their display font. */
import '@fontsource-variable/bricolage-grotesque/opsz.css';
import { Link } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { APP_NAME } from '@/lib/app';
import { useAuth } from '@/lib/AuthContext';

/** The display face is bundled (no third-party font request); kept as a hook so pages can opt in. */
export function useDisplayFont() {}

const navLink = 'inline-flex h-11 items-center rounded-full px-3.5 text-[15px] font-medium text-[#16302B]/80 hover:bg-[#16302B]/5 hover:text-[#16302B] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#1B7069]/30';

export function Logo() {
  return (
    <Link to="/" className="inline-flex h-11 items-center gap-2 rounded-lg pr-2 text-[#16302B] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#1B7069]/30">
      <CalendarDays className="h-6 w-6 text-[#1B7069]" aria-hidden="true" />
      <span className="font-display text-xl font-bold tracking-[-0.02em]">{APP_NAME}</span>
    </Link>
  );
}

export function SiteHeader() {
  const { isAuthenticated } = useAuth();
  return (
    <header className="sticky top-0 z-30 border-b border-[#16302B]/10 bg-[#F7F7F5]/90 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:px-8">
        <Logo />
        <nav className="ml-auto flex items-center gap-1" aria-label="Site">
          <Link to="/#how-it-works" className={`${navLink} hidden md:inline-flex`}>How it works</Link>
          <Link to="/help" className={navLink}>Help</Link>
          <Link to={isAuthenticated ? '/clients' : '/login'} className="ml-1 inline-flex h-11 items-center rounded-full bg-[#16302B] px-5 text-[15px] font-semibold text-white hover:bg-[#1B7069] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#1B7069]/30">{isAuthenticated ? 'Open app' : 'Log in'}</Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-[#16302B]/10 bg-[#F7F7F5] pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 text-sm text-slate-600 sm:flex-row sm:items-center sm:px-8">
        <Logo />
        <nav className="flex flex-wrap gap-x-5 gap-y-1 sm:ml-auto" aria-label="Footer">
          <Link to="/help" className="inline-flex h-11 items-center hover:text-[#16302B]">Help</Link>
          <Link to="/#early-access" className="inline-flex h-11 items-center hover:text-[#16302B]">Request early access</Link>
          <Link to="/login" className="inline-flex h-11 items-center hover:text-[#16302B]">Log in</Link>
        </nav>
        <p className="sm:ml-6">© {new Date().getFullYear()} {APP_NAME}</p>
      </div>
    </footer>
  );
}
