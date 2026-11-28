/**
 * Captions in one place: a "Main" tab, then a tab per platform. A platform shows the main caption
 * until it gets its own version. With "Same caption on every platform" on, every tab shows the
 * main caption (read-only) and only Main can be edited.
 */
import { useRef, useState } from 'react';
import { Copy, Undo2 } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { CAPTION_LIMIT, PLATFORM_LABEL } from '@/lib/constants';
import { cn } from '@/lib/utils';

function CharCount({ text, platforms }) {
  const limit = Math.min(...platforms.map((p) => CAPTION_LIMIT[p]).filter(Boolean), 5000);
  const over = text.length > limit;
  return <span className={cn('block text-right text-xs', over ? 'text-destructive' : 'text-muted-foreground')}>{text.length} / {limit}</span>;
}

export default function CaptionTabs({ form: f, up }) {
  const [tab, setTab] = useState('main');
  const box = useRef(null);
  const platforms = f.platforms || [];
  const active = tab !== 'main' && platforms.includes(tab) ? tab : 'main';
  const overrides = f.caption_overrides || {};
  const hasOwn = (p) => !f.same_caption && Object.prototype.hasOwnProperty.call(overrides, p);
  const name = PLATFORM_LABEL[active];

  const writeOwn = () => { up({ caption_overrides: { ...overrides, [active]: f.caption } }); setTimeout(() => box.current?.focus(), 0); };
  const useMain = () => { const next = { ...overrides }; delete next[active]; up({ caption_overrides: next }); };
  const tabClass = (on) => cn('h-11 shrink-0 border-b-2 px-3 text-sm', on ? 'border-primary font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground');
  const link = 'inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-primary';

  return (
    <div className="space-y-2">
      <label className="flex items-center gap-3 text-sm">
        <Switch checked={f.same_caption} onCheckedChange={(v) => up({ same_caption: v })} />Same caption on every platform
      </label>
      <div className="rounded-lg border">
        <div className="flex overflow-x-auto border-b px-1 [scrollbar-width:none]" role="tablist" aria-label="Captions">
          <button type="button" role="tab" aria-selected={active === 'main'} onClick={() => setTab('main')} className={tabClass(active === 'main')}>Main caption</button>
          {platforms.map((p) => (
            <button key={p} type="button" role="tab" aria-selected={active === p} onClick={() => setTab(p)} className={tabClass(active === p)}>
              {PLATFORM_LABEL[p]}{hasOwn(p) && <span className="ml-1 text-primary" aria-label="(own version)">•</span>}
            </button>
          ))}
        </div>
        <div className="space-y-2 p-3">
          {active === 'main' ? (
            <>
              <Textarea id="caption" aria-label="Main caption" rows={8} value={f.caption} onChange={(e) => up({ caption: e.target.value })} />
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs text-muted-foreground">{f.same_caption ? 'Used on every platform.' : 'Used on every platform that doesn\'t have its own version.'}</p>
                <CharCount text={f.caption} platforms={platforms.length ? platforms : ['instagram']} />
              </div>
            </>
          ) : hasOwn(active) ? (
            <>
              <Textarea ref={box} aria-label={`${name} caption`} rows={8} value={overrides[active] || ''}
                onChange={(e) => up({ caption_overrides: { ...overrides, [active]: e.target.value } })} />
              <div className="flex items-start justify-between gap-3">
                <button type="button" className={link} onClick={useMain}><Undo2 className="h-4 w-4" aria-hidden="true" />Use the main caption instead</button>
                <CharCount text={overrides[active] || ''} platforms={[active]} />
              </div>
            </>
          ) : (
            <>
              <Textarea aria-label={`${name} caption (same as the main caption)`} rows={8} value={f.caption} readOnly
                className="cursor-default bg-muted/50 text-muted-foreground focus-visible:ring-0" />
              <div className="flex items-start justify-between gap-3">
                {f.same_caption
                  ? <p className="text-xs text-muted-foreground">Same as the main caption. Turn off &quot;Same caption on every platform&quot; to write one just for {name}.</p>
                  : <button type="button" className={link} onClick={writeOwn}><Copy className="h-4 w-4" aria-hidden="true" />Write a separate caption for {name}</button>}
                <CharCount text={f.caption} platforms={[active]} />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
