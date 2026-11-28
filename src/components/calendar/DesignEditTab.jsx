/**
 * Edit tab: change a design by hand, free and without AI. Tap text or the logo on the live preview,
 * then change the words, size, color or font, or swap the photo. "Save version" renders it on the
 * server as a new version.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Loader2, MousePointerClick, RotateCcw } from 'lucide-react';
import { backend } from '@/api/backend';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { applyEdits, CANVAS, hasEdits, NUDGE, nudge, originFor, previewHtml, roleName } from '@/lib/designDoc';
import { mediaUrl } from '@/lib/media';
import { cn } from '@/lib/utils';

/** All the state for hand edits on one version. */
export function useHandEdit({ version, client, post, versions }) {
  const { data: html = '', isLoading } = useQuery({ queryKey: ['design-html', version?.id], queryFn: () => (version.loadHtml ? version.loadHtml() : backend.design.html(version.id)), enabled: Boolean(version?.id), staleTime: Infinity });
  const [edits, setEdits] = useState({});
  const [photo, setPhoto] = useState(version?.photo_key || null);
  const [selected, setSelected] = useState(null);
  const [items, setItems] = useState([]);
  const originals = useRef({});
  useEffect(() => { setEdits({}); setPhoto(version?.photo_key || null); setSelected(null); setItems([]); originals.current = {}; }, [version?.id, version?.photo_key]);

  const brand = client?.brand || {};
  const edited = useMemo(() => (html ? applyEdits(html, edits) : ''), [html, edits]);
  const doc = useMemo(() => (edited ? previewHtml(edited, { photo, logo: brand.logo?.key, fonts: brand.fonts || [] }) : ''), [edited, photo, brand.logo?.key, brand.fonts]);
  const photos = useMemo(() => {
    const own = (post.media || []).filter((m) => String(m.mime).startsWith('image/') && !m.design).map((m) => m.key);
    const used = (versions || []).map((v) => v.photo_key).filter(Boolean);
    return [...new Set([version?.photo_key, ...own, ...used].filter(Boolean))].slice(0, 12);
  }, [post.media, versions, version?.photo_key]);

  const update = (i, patch) => setEdits((prev) => ({ ...prev, [i]: { ...(prev[i] || {}), ...patch } }));
  const reset = () => { setEdits({}); setPhoto(version?.photo_key || null); };
  const changed = hasEdits(edits, photo, version?.photo_key);

  /** Called when the preview has loaded: find the parts that can be edited. */
  const measure = useCallback((iframe) => {
    const d = iframe?.contentDocument;
    if (!d) return;
    const read = () => {
      const els = [...d.querySelectorAll('[data-role]')];
      setItems(els.map((el, i) => {
        const r = el.getBoundingClientRect();
        const isText = el.dataset.edit === 'text' || (el.tagName !== 'IMG' && el.dataset.role !== 'logo' && el.textContent.trim().length > 0 && !el.querySelector('[data-role]'));
        if (originals.current[i] === undefined) originals.current[i] = isText ? el.innerText.trim() : null;
        return { i, role: el.dataset.role, isText, rect: { x: r.x, y: r.y, w: r.width, h: r.height } };
      }).filter((it) => it.rect.w > 4 && it.rect.h > 4));
    };
    (d.fonts?.ready || Promise.resolve()).then(read).catch(read);
  }, []);

  return { html, isLoading, edits, update, photo, setPhoto, photos, hasPhoto: html.includes('{{PHOTO}}'), selected, setSelected, items, measure, doc, edited, reset, changed, originals: originals.current, brand };
}

/** The live preview, with tap targets over each editable part. */
export function EditPreview({ edit }) {
  const box = useRef(null);
  const frame = useRef(null);
  const [scale, setScale] = useState(0.25);
  // Typing changes the preview: wait for a short pause so it doesn't reload on every key.
  const [shown, setShown] = useState(edit.doc);
  useEffect(() => { const t = setTimeout(() => setShown(edit.doc), shown ? 300 : 0); return () => clearTimeout(t); }, [edit.doc]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!box.current) return undefined;
    const ro = new ResizeObserver(([e]) => setScale(Math.min(e.contentRect.width / CANVAS.W, e.contentRect.height / CANVAS.H)));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  if (edit.isLoading || !shown) return <div className="flex h-full items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading" /></div>;
  // Smaller parts sit on top so they can be tapped inside bigger ones.
  const targets = [...edit.items].sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h);
  return (
    <div ref={box} className="flex h-full w-full items-center justify-center">
      <div className="relative overflow-hidden rounded-lg border bg-muted" style={{ width: CANVAS.W * scale, height: CANVAS.H * scale }}>
        <iframe ref={frame} title="Design preview" srcDoc={shown} sandbox="allow-same-origin" onLoad={() => edit.measure(frame.current)}
          className="pointer-events-none absolute left-0 top-0 origin-top-left border-0" style={{ width: CANVAS.W, height: CANVAS.H, transform: `scale(${scale})` }} />
        {targets.map((it) => (
          <button key={it.i} type="button" aria-label={`Edit ${roleName(it.role)}`} onClick={() => edit.setSelected(it.i)}
            className={cn('absolute rounded-sm outline-none transition', edit.selected === it.i ? 'ring-2 ring-primary ring-offset-1' : 'ring-1 ring-white/0 hover:ring-white/70 focus-visible:ring-primary')}
            style={{ left: it.rect.x * scale - 2, top: it.rect.y * scale - 2, width: it.rect.w * scale + 4, height: it.rect.h * scale + 4 }} />
        ))}
      </div>
    </div>
  );
}

/** Arrow pad: each tap moves the selected part a little; "Bigger steps" moves 5× as far. */
function MovePad({ onMove, big, setBig }) {
  const btn = 'inline-flex h-12 w-12 items-center justify-center rounded-xl border bg-background active:bg-muted';
  return (
    <div className="flex items-center gap-4">
      <div className="grid grid-cols-3 gap-1" role="group" aria-label="Move">
        <span /><button type="button" className={btn} aria-label="Move up" onClick={() => onMove('up')}><ArrowUp className="h-5 w-5" /></button><span />
        <button type="button" className={btn} aria-label="Move left" onClick={() => onMove('left')}><ArrowLeft className="h-5 w-5" /></button>
        <span className="flex items-center justify-center"><span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/40" /></span>
        <button type="button" className={btn} aria-label="Move right" onClick={() => onMove('right')}><ArrowRight className="h-5 w-5" /></button>
        <span /><button type="button" className={btn} aria-label="Move down" onClick={() => onMove('down')}><ArrowDown className="h-5 w-5" /></button><span />
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" className="h-5 w-5 accent-[hsl(var(--primary))]" checked={big} onChange={(ev) => setBig(ev.target.checked)} />
        Bigger steps
      </label>
    </div>
  );
}

const NEUTRALS = [{ name: 'White', hex: '#FFFFFF' }, { name: 'Black', hex: '#111111' }];

/** The controls under the preview. */
export function EditPanel({ edit, saving, onSave }) {
  const [big, setBig] = useState(false);
  const item = edit.items.find((it) => it.i === edit.selected);
  const e = (item && edit.edits[item.i]) || {};
  // On a computer, the arrow keys nudge too (Shift for bigger steps), unless you're typing.
  useEffect(() => {
    if (!item) return undefined;
    const keys = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
    const onKey = (ev) => {
      if (!keys[ev.key] || /^(TEXTAREA|INPUT|SELECT)$/.test(ev.target?.tagName)) return;
      ev.preventDefault();
      edit.update(item.i, nudge(edit.edits[item.i] || {}, keys[ev.key], ev.shiftKey || big ? NUDGE * 5 : NUDGE));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, edit, big]);
  const colors = [...(edit.brand.colors || []), ...NEUTRALS].filter((c, i, a) => a.findIndex((x) => x.hex === c.hex) === i).slice(0, 10);
  const fonts = (edit.brand.fonts || []).map((f) => f.family);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        {!item ? (
          <p className="flex items-center gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
            <MousePointerClick className="h-4 w-4 shrink-0" aria-hidden="true" />Tap any text or the logo on the design to change it. Changes here are free.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">{roleName(item.role)}</p>
              <button type="button" className="min-h-9 text-xs text-muted-foreground hover:text-foreground" onClick={() => edit.setSelected(null)}>Done</button>
            </div>
            {item.isText && (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Words</span>
                <Textarea rows={2} className="text-base" value={e.text ?? edit.originals[item.i] ?? ''} onChange={(ev) => edit.update(item.i, { text: ev.target.value })} />
              </label>
            )}
            <div className="space-y-1">
              <span className="flex justify-between text-xs font-medium text-muted-foreground">
                <span>Position</span>
                {(e.dx || e.dy) ? <button type="button" className="text-xs font-medium text-primary" onClick={() => edit.update(item.i, { dx: 0, dy: 0 })}>Back to start</button> : null}
              </span>
              <MovePad big={big} setBig={setBig} onMove={(dir) => edit.update(item.i, nudge(e, dir, big ? NUDGE * 5 : NUDGE))} />
            </div>
            <label className="block space-y-1">
              <span className="flex justify-between text-xs font-medium text-muted-foreground"><span>Size</span><span className="tabular-nums">{Math.round((e.scale || 1) * 100)}%</span></span>
              <input type="range" min="50" max="200" step="5" value={Math.round((e.scale || 1) * 100)} aria-label="Size"
                onChange={(ev) => edit.update(item.i, { scale: Number(ev.target.value) / 100, origin: originFor(item.rect) })}
                className="h-11 w-full accent-[hsl(var(--primary))]" />
            </label>
            {item.isText && (
              <div className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Color</span>
                <div className="flex flex-wrap gap-2">
                  {colors.map((c) => (
                    <button key={c.hex} type="button" aria-label={c.name || c.hex} aria-pressed={e.color === c.hex} onClick={() => edit.update(item.i, { color: c.hex })}
                      className={cn('h-10 w-10 rounded-full border-2', e.color === c.hex ? 'border-primary' : 'border-border')} style={{ background: c.hex }} />
                  ))}
                </div>
              </div>
            )}
            {item.isText && fonts.length > 0 && (
              <div className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Font</span>
                <div className="flex flex-wrap gap-2">
                  {fonts.map((f) => (
                    <button key={f} type="button" aria-pressed={e.font === f} onClick={() => edit.update(item.i, { font: f })}
                      className={cn('min-h-10 rounded-full border px-3 text-sm', e.font === f ? 'border-primary bg-primary/10' : 'bg-background')} style={{ fontFamily: `'${f}', system-ui` }}>{f}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {edit.hasPhoto && edit.photos.length > 1 && (
          <div className="space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Photo</span>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {edit.photos.map((k) => (
                <button key={k} type="button" aria-label="Use this photo" aria-pressed={edit.photo === k} onClick={() => edit.setPhoto(k)}
                  className={cn('h-16 w-14 shrink-0 overflow-hidden rounded-md border-2', edit.photo === k ? 'border-primary' : 'border-transparent')}>
                  <img src={mediaUrl(k)} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="flex gap-2 border-t p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <Button type="button" variant="outline" className="h-11" disabled={!edit.changed || saving} onClick={edit.reset}><RotateCcw className="mr-1.5 h-4 w-4" aria-hidden="true" />Reset</Button>
        <Button type="button" className="h-11 flex-1" disabled={!edit.changed || saving} onClick={() => onSave(edit.edited, edit.photo)}>
          {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />}Save as new version
        </Button>
      </div>
    </div>
  );
}
