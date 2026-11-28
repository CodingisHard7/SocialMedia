import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Loader2, Plus, X } from 'lucide-react';
import { backend } from '@/api/backend';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Field, FormSection } from '@/components/forms/Fields';
import { normalizeBrand } from '@/lib/brand';
import { deleteMedia, mediaUrl, uploadMedia } from '@/lib/media';
import FontsSection from './FontsSection';
import { fontsSignature } from '@/lib/fonts';

/** Brand basics: colours, logo, and the words that describe how the client sounds. */
export default function BrandForm({ client }) {
  const queryClient = useQueryClient();
  const [b, setB] = useState(client.brand);
  const [pillarText, setPillarText] = useState(client.brand.pillars.join('\n'));
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoError, setLogoError] = useState('');
  useEffect(() => { setB(client.brand); setPillarText(client.brand.pillars.join('\n')); }, [client.brand]);

  const payload = useMemo(() => normalizeBrand({ ...b, pillars: pillarText }), [b, pillarText]);
  const dirty = JSON.stringify(payload) !== JSON.stringify(client.brand);
  const save = useMutation({
    mutationFn: (next) => backend.clients.updateBrand(client.id, next || payload),
    onSuccess: (_, next) => {
      // Font files that were removed from the brand are deleted from storage.
      const keys = (fonts) => (fonts || []).flatMap((f) => (f.files || []).map((x) => x.key));
      const kept = new Set(keys((next || payload).fonts));
      keys(client.brand.fonts).filter((k) => !kept.has(k)).forEach((k) => deleteMedia(k).catch(() => {}));
      queryClient.invalidateQueries({ queryKey: ['client', client.id] }); toast({ title: 'Brand saved' });
      // New fonts → the style guide's Typography section follows automatically (only if there is a guide).
      if (fontsSignature((next || payload).fonts) !== fontsSignature(client.brand.fonts)) {
        backend.ai.updateStyleFonts(client.id).then((r) => {
          if (r?.updated) { queryClient.invalidateQueries({ queryKey: ['style', client.id] }); toast({ title: 'Style guide updated', description: 'The Typography section now uses the new fonts.' }); }
        }).catch(() => toast({ title: 'Couldn\'t update the style guide fonts', description: 'Edit the Typography section under Design style.', variant: 'destructive' }));
      }
    },
  });
  const up = (patch) => setB((prev) => ({ ...prev, ...patch }));

  const pickLogo = async (file) => {
    if (!file) return;
    setLogoBusy(true); setLogoError('');
    try {
      const uploaded = await uploadMedia(client.id, file);
      const old = b.logo?.key;
      const next = { ...payload, logo: { key: uploaded.key, mime: uploaded.mime, name: uploaded.name } };
      await save.mutateAsync(next);
      setB(next);
      if (old) deleteMedia(old).catch(() => {});
    } catch (err) { setLogoError(err.message); }
    finally { setLogoBusy(false); }
  };

  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <FormSection title="Logo">
        <div className="flex items-center gap-4">
          <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-lg border bg-muted">
            {b.logo ? <img src={mediaUrl(b.logo.key)} alt={`${client.name} logo`} className="h-full w-full object-contain" /> : <ImagePlus className="h-6 w-6 text-muted-foreground" aria-hidden="true" />}
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted">
            {logoBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="h-4 w-4" aria-hidden="true" />}
            {b.logo ? 'Replace logo' : 'Upload logo'}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={logoBusy}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; pickLogo(f); }} />
          </label>
        </div>
        {logoError && <p className="text-sm text-destructive" role="alert">{logoError}</p>}
      </FormSection>

      <FontsSection client={client} fonts={b.fonts || []} onChange={(fonts) => up({ fonts })} />

      <FormSection title="Colours" hint="AI designs use these colours.">
        <div className="space-y-2">
          {b.colors.map((c, i) => (
            <div key={i} className="flex items-center gap-2">
              <input type="color" aria-label={`Colour ${i + 1}`} className="h-9 w-12 cursor-pointer rounded border bg-transparent"
                value={/^#[0-9A-Fa-f]{6}$/.test(c.hex) ? c.hex : '#000000'}
                onChange={(e) => up({ colors: b.colors.map((x, j) => (j === i ? { ...x, hex: e.target.value.toUpperCase() } : x)) })} />
              <Input className="h-9 w-28" aria-label="Hex code" value={c.hex} onChange={(e) => up({ colors: b.colors.map((x, j) => (j === i ? { ...x, hex: e.target.value } : x)) })} />
              <Input className="h-9 flex-1" placeholder="Name, e.g. Primary" aria-label="Colour name" value={c.name} onChange={(e) => up({ colors: b.colors.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
              <Button type="button" size="icon" variant="ghost" aria-label="Remove colour" onClick={() => up({ colors: b.colors.filter((_, j) => j !== i) })}><X className="h-4 w-4" /></Button>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" disabled={b.colors.length >= 12} onClick={() => up({ colors: [...b.colors, { name: '', hex: '#1B7069' }] })}>
            <Plus className="mr-1 h-3.5 w-3.5" />Add colour
          </Button>
        </div>
      </FormSection>

      <FormSection title="Voice and message" hint="How the client sounds. The AI writes in this voice.">
        <Field label="Voice and tone" htmlFor="voice"><Textarea id="voice" rows={3} value={b.voice} placeholder="Warm, family-run, a little playful. Never salesy." onChange={(e) => up({ voice: e.target.value })} /></Field>
        <Field label="What they do and for whom" htmlFor="pos"><Textarea id="pos" rows={3} value={b.positioning} placeholder="Wood-fired pizza for families in Winter Park since 1998." onChange={(e) => up({ positioning: e.target.value })} /></Field>
        <Field label="Content pillars" hint="One per line." htmlFor="pillars"><Textarea id="pillars" rows={3} value={pillarText} placeholder={'Behind the scenes\nSpecials\nCommunity'} onChange={(e) => setPillarText(e.target.value)} /></Field>
        <Field label="Compliance notes" htmlFor="comp"><Textarea id="comp" rows={2} value={b.compliance} placeholder="Anything legal or brand-required, e.g. disclaimers." onChange={(e) => up({ compliance: e.target.value })} /></Field>
      </FormSection>

      {(dirty || save.isPending || save.error) && <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] -mx-4 flex items-center justify-end gap-3 border-t bg-card px-4 py-3 sm:-mx-6 sm:px-6 md:bottom-0">
        {save.error && <p className="mr-auto text-sm text-destructive" role="alert">{save.error.message}</p>}
        <Button type="submit" disabled={!dirty || save.isPending}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Save brand</Button>
      </div>}
    </form>
  );
}
