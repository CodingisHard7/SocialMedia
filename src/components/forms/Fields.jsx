import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export function Field({ label, hint, htmlFor, children, className }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && <label htmlFor={htmlFor} className="block text-sm font-medium">{label}</label>}
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function FormSection({ title, hint, children }) {
  return (
    <section className="space-y-4 border-t pt-6 first:border-t-0 first:pt-0">
      <div>
        <h3 className="font-semibold">{title}</h3>
        {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** Toggle chips for picking several options. options = [[value, label], ...] */
export function Chips({ options, value, onChange, label }) {
  const toggle = (k) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map(([k, text]) => (
        <button key={k} type="button" aria-pressed={value.includes(k)} onClick={() => toggle(k)}
          className={cn('min-h-[40px] rounded-md border px-3 text-sm transition-colors md:min-h-8',
            value.includes(k) ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted')}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** An editable list of rows, each with a few inputs. */
export function Rows({ rows, onChange, fields, addLabel }) {
  const set = (i, k, v) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          {fields.map((f) => (
            <Input key={f.key} type={f.type || 'text'} placeholder={f.placeholder} aria-label={f.placeholder} value={r[f.key] ?? ''}
              onChange={(e) => set(i, f.key, e.target.value)} className={cn('h-9 min-w-0', f.width || 'flex-1')} />
          ))}
          <Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label="Remove" onClick={() => onChange(rows.filter((_, j) => j !== i))}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" onClick={() => onChange([...rows, Object.fromEntries(fields.map((f) => [f.key, '']))])}>
        <Plus className="mr-1 h-3.5 w-3.5" />{addLabel}
      </Button>
    </div>
  );
}

export function Select({ id, value, onChange, children, className }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)}
      className={cn('h-9 w-full rounded-md border border-input bg-background px-2 text-sm', className)}>
      {children}
    </select>
  );
}
