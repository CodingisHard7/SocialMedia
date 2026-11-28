/** Stands in for the design while a new one is being made: a 4:5 card with a live step and timer. */
import { useEffect, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';

const STEPS = ['Getting the images ready', 'Planning the photo', 'Making the photo', 'Designing the layout', 'Reviewing the design', 'Improving the design', 'Reviewing the changes', 'Saving'];

function elapsed(from, now) {
  const s = Math.max(0, Math.round((now - Date.parse(from)) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export default function DesignLoading({ run, carousel = false }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const step = run.step && run.step !== 'Starting' ? run.step : 'Starting';
  const at = Math.max(0, STEPS.indexOf(step));
  return (
    <div className="relative mx-auto flex w-full max-w-sm flex-col items-center justify-center gap-4 overflow-hidden rounded-lg border bg-muted p-6 text-center"
      style={{ aspectRatio: '4 / 5' }} role="status" aria-live="polite">
      <div className="pointer-events-none absolute inset-0 animate-pulse bg-gradient-to-br from-primary/15 via-transparent to-accent/40" aria-hidden="true" />
      <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-background shadow-sm">
        <Loader2 className="absolute h-16 w-16 animate-spin text-primary/30" strokeWidth={1.2} aria-hidden="true" />
        <Sparkles className="h-7 w-7 animate-pulse text-primary" aria-hidden="true" />
      </div>
      <div className="relative">
        <p className="text-base font-semibold">{run.kind === 'edit' ? 'Making your change' : run.kind === 'manual' ? 'Saving your changes' : 'Creating a new design'}</p>
        <p className="mt-1 text-sm text-muted-foreground">{step}…</p>
      </div>
      {run.kind === 'design' && <div className="relative flex gap-1" aria-hidden="true">
        {STEPS.map((s, i) => <span key={s} className={`h-1.5 w-5 rounded-full ${i <= at ? 'bg-primary' : 'bg-primary/15'}`} />)}
      </div>}
      <p className="relative text-xs tabular-nums text-muted-foreground">{elapsed(run.created_at, now)} · usually {run.kind === 'edit' ? 'about a minute' : run.kind === 'manual' ? 'a few seconds' : carousel ? '5–10 minutes' : '3–6 minutes'}</p>
      <p className="relative text-xs text-muted-foreground">You can keep editing or close this window.</p>
    </div>
  );
}
