import { Link } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { APP_NAME } from '@/lib/app';

export default function AuthShell({ title, description, children, footer }) {
  return (
    <main className="flex min-h-[100dvh] items-start justify-center px-4 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-[calc(2.5rem+env(safe-area-inset-top))] sm:items-center">
      <div className="w-full max-w-sm">
        <Link to="/" className="mx-auto mb-6 flex min-h-11 w-fit items-center justify-center gap-2">
          <CalendarDays className="h-6 w-6 text-primary" aria-hidden="true" />
          <span className="text-lg font-semibold">{APP_NAME}</span>
        </Link>
        <section className="rounded-xl border bg-card p-6 shadow-sm">
          <h1 className="text-xl font-semibold">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
          <div className="mt-6">{children}</div>
        </section>
        {footer && <p className="mt-4 text-center text-sm text-muted-foreground">{footer}</p>}
      </div>
    </main>
  );
}
