/**
 * Brand fonts: pick Google Fonts or upload the client's own font files, and say which font is for
 * headlines, body text or accents. AI designs and edits use these.
 */
import { useEffect, useMemo, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Check, Loader2, Plus, Search, Type, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormSection } from '@/components/forms/Fields';
import { cleanFamily, FONT_ROLES, fontFromFileName, GOOGLE_FONTS, googleFontCss, MAX_BRAND_FONTS } from '@/lib/fonts';
import { mediaUrl, uploadFont } from '@/lib/media';
import { cn } from '@/lib/utils';

const loaded = new Set();
/** Make a font available on this page for previews. */
function useFontPreview(font, sample) {
  useEffect(() => {
    if (!font?.family) return;
    const id = `${font.source}:${font.family}:${sample ? 'name' : 'full'}`;
    if (loaded.has(id)) return;
    loaded.add(id);
    if (font.source === 'upload') {
      for (const f of font.files || []) {
        const face = new FontFace(font.family, `url(${mediaUrl(f.key)})`, { weight: String(f.weight), style: f.style });
        face.load().then((ff) => document.fonts.add(ff)).catch(() => {});
      }
    } else {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = googleFontCss(font.family, sample);
      document.head.appendChild(link);
    }
  }, [font, sample]);
}

function FontRow({ font, onRole, onRemove }) {
  useFontPreview(font);
  return (
    <li className="rounded-lg border bg-background p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-2xl leading-tight" style={{ fontFamily: `'${font.family}', system-ui` }}>{font.family}</p>
          <p className="mt-0.5 truncate text-sm text-muted-foreground" style={{ fontFamily: `'${font.family}', system-ui` }}>The quick brown fox jumps over the lazy dog</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {font.source === 'upload' ? `Uploaded · ${font.files.length} file${font.files.length === 1 ? '' : 's'} (${[...new Set(font.files.map((f) => f.weight))].sort().join(', ')})` : 'Google Fonts'}
          </p>
        </div>
        <button type="button" onClick={onRemove} aria-label={`Remove ${font.family}`} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label={`What ${font.family} is used for`}>
        {FONT_ROLES.map(([role, label]) => (
          <button key={role} type="button" role="radio" aria-checked={font.role === role} onClick={() => onRole(role)}
            className={cn('min-h-9 rounded-md text-xs font-medium', font.role === role ? 'bg-background shadow-sm' : 'text-muted-foreground')}>{label}</button>
        ))}
      </div>
    </li>
  );
}

function PickerItem({ family, chosen, onPick }) {
  const font = useMemo(() => ({ family, source: 'google' }), [family]);
  useFontPreview(font, family);
  return (
    <li>
      <button type="button" onClick={() => onPick(family)} disabled={chosen}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-lg hover:bg-muted disabled:opacity-50">
        <span style={{ fontFamily: `'${family}', system-ui` }}>{family}</span>
        {chosen && <Check className="h-4 w-4 text-primary" aria-label="Added" />}
      </button>
    </li>
  );
}

function GooglePicker({ open, onOpenChange, existing, onPick }) {
  const [q, setQ] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (open) { setQ(''); setError(''); } }, [open]);
  const term = q.trim().toLowerCase();
  const list = GOOGLE_FONTS.filter((f) => f.toLowerCase().includes(term));
  const typed = cleanFamily(q);
  const exact = GOOGLE_FONTS.some((f) => f.toLowerCase() === typed.toLowerCase());
  const has = (f) => existing.some((e) => e.toLowerCase() === f.toLowerCase());

  const tryTyped = async () => {
    setChecking(true); setError('');
    try {
      const res = await fetch(googleFontCss(typed));
      if (!res.ok) throw new Error();
      onPick(typed);
    } catch { setError(`Couldn't find "${typed}" on Google Fonts. Check the spelling, or upload the font file instead.`); }
    finally { setChecking(false); }
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <DialogPrimitive.Content aria-describedby={undefined} onOpenAutoFocus={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 flex flex-col bg-background outline-none sm:inset-auto sm:left-1/2 sm:top-1/2 sm:h-[70vh] sm:w-[440px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:shadow-xl">
          <div className="flex items-center gap-2 border-b px-2 py-1.5 pt-[max(0.375rem,env(safe-area-inset-top))]">
            <DialogPrimitive.Close aria-label="Close" className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted"><X className="h-5 w-5" /></DialogPrimitive.Close>
            <DialogPrimitive.Title className="font-semibold">Add a Google font</DialogPrimitive.Title>
          </div>
          <div className="border-b p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search or type any Google font" aria-label="Search fonts" className="h-11 pl-9 text-base" />
            </div>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            {typed.length > 1 && !exact && (
              <li className="mb-1">
                <button type="button" onClick={tryTyped} disabled={checking || has(typed)} className="flex min-h-12 w-full items-center gap-2 rounded-lg border border-dashed px-3 text-left text-sm hover:bg-muted">
                  {checking ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
                  Use &ldquo;{typed}&rdquo; from Google Fonts
                </button>
                {error && <p className="px-1 pt-1 text-xs text-destructive" role="alert">{error}</p>}
              </li>
            )}
            {list.map((f) => <PickerItem key={f} family={f} chosen={has(f)} onPick={onPick} />)}
          </ul>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export default function FontsSection({ client, fonts, onChange }) {
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const full = fonts.length >= 6;
  const nextRole = () => (fonts.some((f) => f.role === 'headline') ? (fonts.some((f) => f.role === 'body') ? 'accent' : 'body') : 'headline');

  const addGoogle = (family) => { setPicking(false); onChange([...fonts, { family, source: 'google', role: nextRole() }]); };

  const addFiles = async (files) => {
    if (!files.length) return;
    setBusy(true); setError('');
    try {
      const groups = new Map();
      for (const file of files) {
        const meta = fontFromFileName(file.name);
        if (!meta) throw new Error(`${file.name} isn't a font file (use WOFF2, WOFF, TTF or OTF).`);
        const up = await uploadFont(client.id, file);
        const g = groups.get(meta.family) || [];
        g.push({ key: up.key, weight: meta.weight, style: meta.style, format: meta.format });
        groups.set(meta.family, g);
      }
      let next = [...fonts];
      for (const [family, newFiles] of groups) {
        const i = next.findIndex((f) => f.family.toLowerCase() === family.toLowerCase() && f.source === 'upload');
        if (i >= 0) next[i] = { ...next[i], files: [...next[i].files, ...newFiles].slice(0, 8) };
        else if (next.length < 6) next = [...next, { family, source: 'upload', role: nextRole(), files: newFiles }];
      }
      onChange(next);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  return (
    <FormSection title="Fonts" hint="AI designs use these. Pick which one is for headlines and which for body text.">
      {fonts.length > 0 ? (
        <ul className="space-y-2">
          {fonts.map((f, i) => (
            <FontRow key={`${f.source}:${f.family}`} font={f}
              onRole={(role) => onChange(fonts.map((x, j) => (j === i ? { ...x, role } : x)))}
              onRemove={() => onChange(fonts.filter((_, j) => j !== i))} />
          ))}
        </ul>
      ) : (
        <p className="flex items-center gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground"><Type className="h-4 w-4 shrink-0" aria-hidden="true" />No fonts yet. Designs will use clean defaults.</p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" variant="outline" className="h-11 sm:flex-1" disabled={full} onClick={() => setPicking(true)}>
          <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />Google font
        </Button>
        <label className={cn('inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-4 text-sm font-medium hover:bg-muted sm:flex-1', (busy || full) && 'pointer-events-none opacity-50')}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
          {busy ? 'Uploading…' : 'Upload font files'}
          <input type="file" multiple accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf" className="sr-only" disabled={busy || full}
            onChange={(e) => { const files = [...(e.target.files || [])]; e.target.value = ''; addFiles(files); }} />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">Uploading: add every weight you have (Regular, Bold…); files of the same family are grouped. Up to {MAX_BRAND_FONTS} fonts.</p>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <GooglePicker open={picking} onOpenChange={setPicking} existing={fonts.map((f) => f.family)} onPick={addGoogle} />
    </FormSection>
  );
}
