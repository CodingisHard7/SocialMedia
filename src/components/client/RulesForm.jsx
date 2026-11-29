import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Loader2, Plus, X } from 'lucide-react';
import { backend } from '@/api/backend';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Chips, Field, FormSection, Rows, Select } from '@/components/forms/Fields';
import { DAYS, DAY_LABEL, FORMATS, FORMAT_LABEL, PLATFORMS, PLATFORM_LABEL, TIMEZONES, timezoneLabel } from '@/lib/constants';
import { normalizeRules, rulesWarnings } from '@/lib/rules';

const DAY_OPTS = DAYS.map((d) => [d, DAY_LABEL[d]]);
const PLATFORM_OPTS = PLATFORMS.map((p) => [p, PLATFORM_LABEL[p]]);
const FORMAT_OPTS = FORMATS.map((f) => [f, FORMAT_LABEL[f]]);
const lines = (v) => (Array.isArray(v) ? v.join('\n') : '');

/** The posting plan the calendar (and, from Phase 2, the AI planner) follows for this client. */
export default function RulesForm({ client }) {
  const queryClient = useQueryClient();
  const [r, setR] = useState(client.rules);
  const [tagText, setTagText] = useState({ always: lines(client.rules.hashtags.always), banned: lines(client.rules.hashtags.banned) });
  useEffect(() => {
    setR(client.rules);
    setTagText({ always: lines(client.rules.hashtags.always), banned: lines(client.rules.hashtags.banned) });
  }, [client.rules]);

  const payload = useMemo(() => normalizeRules({ ...r, hashtags: { ...r.hashtags, always: tagText.always, banned: tagText.banned } }), [r, tagText]);
  const dirty = JSON.stringify(payload) !== JSON.stringify(client.rules);
  const warnings = rulesWarnings(payload);

  const save = useMutation({
    mutationFn: () => backend.clients.updateRules(client.id, payload),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['client', client.id] }); toast({ title: 'Rules saved' }); },
  });

  const up = (patch) => setR((prev) => ({ ...prev, ...patch }));
  const upIn = (key, patch) => setR((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  const mixTotal = r.content_mix.reduce((n, m) => n + (Number(m.percent) || 0), 0);

  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      {warnings.length > 0 && (
        <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
          {warnings.map((w) => <p key={w} className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{w}</p>)}
        </div>
      )}

      <FormSection title="When to post">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Posts per week" htmlFor="ppw">
            <Input id="ppw" type="number" min={0} max={21} value={r.posts_per_week} onChange={(e) => up({ posts_per_week: e.target.value })} />
          </Field>
          <Field label="Default time" htmlFor="time">
            <Input id="time" type="time" value={r.default_time} onChange={(e) => up({ default_time: e.target.value })} />
          </Field>
          <Field label="Client's time zone" htmlFor="tz">
            <Select id="tz" value={r.timezone} onChange={(timezone) => up({ timezone })}>
              {[...new Set([r.timezone, ...TIMEZONES])].map((t) => <option key={t} value={t}>{timezoneLabel(t)}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Posting days"><Chips label="Posting days" options={DAY_OPTS} value={r.days} onChange={(days) => up({ days })} /></Field>
      </FormSection>

      <FormSection title="Where and what" hint="Every post goes to these platforms unless its post type says otherwise.">
        <Field label="Platforms"><Chips label="Platforms" options={PLATFORM_OPTS} value={r.platforms} onChange={(platforms) => up({ platforms })} /></Field>
        <Field label="Platforms by post type" hint="For example, promos go to Facebook only.">
          <div className="space-y-2">
            {r.platform_overrides.map((o, i) => (
              <div key={i} className="flex flex-wrap items-start gap-2">
                <Input className="h-9 w-40" placeholder="Post type" aria-label="Post type" value={o.post_type}
                  onChange={(e) => up({ platform_overrides: r.platform_overrides.map((x, j) => (j === i ? { ...x, post_type: e.target.value } : x)) })} />
                <div className="flex-1"><Chips label="Platforms for this post type" options={PLATFORM_OPTS} value={o.platforms}
                  onChange={(p) => up({ platform_overrides: r.platform_overrides.map((x, j) => (j === i ? { ...x, platforms: p } : x)) })} /></div>
                <Button type="button" size="icon" variant="ghost" className="h-9 w-9" aria-label="Remove"
                  onClick={() => up({ platform_overrides: r.platform_overrides.filter((_, j) => j !== i) })}><X className="h-4 w-4" /></Button>
              </div>
            ))}
            <Button type="button" size="sm" variant="outline" onClick={() => up({ platform_overrides: [...r.platform_overrides, { post_type: '', platforms: [...r.platforms] }] })}>
              <Plus className="mr-1 h-3.5 w-3.5" />Add post type
            </Button>
          </div>
        </Field>
        <Field label="Formats allowed"><Chips label="Formats" options={FORMAT_OPTS} value={r.formats} onChange={(formats) => up({ formats })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Most reels in a month" htmlFor="reels">
            <Input id="reels" type="number" min={0} max={31} value={r.max_reels_per_month} onChange={(e) => up({ max_reels_per_month: e.target.value })} />
          </Field>
          <label className="flex items-center gap-3 pt-6 text-sm">
            <Switch checked={r.feed_balance} onCheckedChange={(v) => up({ feed_balance: v })} />
            Warn when two reels land side by side
          </label>
        </div>
      </FormSection>

      <FormSection title="Content" hint="What the month is made of.">
        <Field label={`Content mix${r.content_mix.length ? ` (${mixTotal}%)` : ''}`}>
          <Rows rows={r.content_mix} onChange={(content_mix) => up({ content_mix })} addLabel="Add category"
            fields={[{ key: 'label', placeholder: 'Category, e.g. Educational' }, { key: 'percent', placeholder: '%', type: 'number', width: 'w-24' }]} />
        </Field>
        <Field label="Recurring dates and campaigns">
          <Rows rows={r.recurring} onChange={(recurring) => up({ recurring })} addLabel="Add date"
            fields={[{ key: 'label', placeholder: 'What, e.g. Monthly special' }, { key: 'when', placeholder: 'When, e.g. 1st Monday', width: 'w-full sm:w-56' }]} />
        </Field>
        <Field label="Topics and claims to avoid" htmlFor="avoid">
          <Textarea id="avoid" rows={3} value={r.avoid} placeholder="Pricing, competitors, medical claims…" onChange={(e) => up({ avoid: e.target.value })} />
        </Field>
      </FormSection>

      <FormSection title="Captions and hashtags">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Caption length" htmlFor="len">
            <Select id="len" value={r.caption.length} onChange={(length) => upIn('caption', { length })}>
              <option value="short">Short</option><option value="medium">Medium</option><option value="long">Long</option>
            </Select>
          </Field>
          <Field label="Most hashtags per post" htmlFor="maxtags">
            <Input id="maxtags" type="number" min={0} max={30} value={r.hashtags.max_per_post} onChange={(e) => upIn('hashtags', { max_per_post: e.target.value })} />
          </Field>
          <label className="flex items-center gap-3 pt-6 text-sm">
            <Switch checked={r.caption.emoji} onCheckedChange={(v) => upIn('caption', { emoji: v })} />Emoji allowed
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tone" htmlFor="tone"><Input id="tone" value={r.caption.tone} placeholder="Friendly, local, expert" onChange={(e) => upIn('caption', { tone: e.target.value })} /></Field>
          <Field label="Call-to-action style" htmlFor="cta"><Input id="cta" value={r.caption.cta_style} placeholder="Order online at the link in bio" onChange={(e) => upIn('caption', { cta_style: e.target.value })} /></Field>
          <Field label="Always-use hashtags" hint="One per line or separated by commas." htmlFor="always">
            <Textarea id="always" rows={3} value={tagText.always} onChange={(e) => setTagText((t) => ({ ...t, always: e.target.value }))} />
          </Field>
          <Field label="Never use" htmlFor="banned">
            <Textarea id="banned" rows={3} value={tagText.banned} onChange={(e) => setTagText((t) => ({ ...t, banned: e.target.value }))} />
          </Field>
        </div>
      </FormSection>

      <FormSection title="Link tracking" hint="Adds UTM tags to post links so the client can see social traffic in their analytics.">
        <label className="flex items-center gap-3 text-sm">
          <Switch checked={r.utm.enabled} onCheckedChange={(v) => upIn('utm', { enabled: v })} />Add UTM tags to links
        </label>
        {r.utm.enabled && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="UTM medium" htmlFor="utmm"><Input id="utmm" value={r.utm.medium} onChange={(e) => upIn('utm', { medium: e.target.value })} /></Field>
            <Field label="UTM campaign" htmlFor="utmc"><Input id="utmc" value={r.utm.campaign} onChange={(e) => upIn('utm', { campaign: e.target.value })} /></Field>
          </div>
        )}
      </FormSection>

      <FormSection title="Reviewers" hint="The people at this client who approve posts. When you press Notify client on a post, each reviewer with an email gets the update. They never need a login.">
        <Rows rows={r.client_contacts} onChange={(client_contacts) => up({ client_contacts })} addLabel="Add reviewer"
          fields={[{ key: 'name', placeholder: 'Name' }, { key: 'email', placeholder: 'Email', type: 'email' }]} />
      </FormSection>

      <FormSection title="Notes">
        <Textarea rows={3} aria-label="Notes" value={r.notes} placeholder="Anything else to keep in mind when planning this client's posts." onChange={(e) => up({ notes: e.target.value })} />
      </FormSection>

      {(dirty || save.isPending || save.error) && <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] -mx-4 flex items-center justify-end gap-3 border-t bg-card px-4 py-3 sm:-mx-6 sm:px-6 md:bottom-0">
        {save.error && <p className="mr-auto text-sm text-destructive" role="alert">{save.error.message}</p>}
        {dirty && <Button type="button" variant="ghost" onClick={() => setR(client.rules)}>Discard</Button>}
        <Button type="submit" disabled={!dirty || save.isPending}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Save rules</Button>
      </div>}
    </form>
  );
}
