/**
 * One post, in a large window over the calendar. Ported from Mike's PostEditor:
 * the post itself on the left (topic, captions, hashtags, link, media, notes),
 * when / where / format on the right. Save and Delete stay pinned at the bottom.
 */
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Loader2, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Chips, Field, Select } from '@/components/forms/Fields';
import MediaSection from './MediaSection';
import WriteWithAi from './WriteWithAi';
import DesignSection from './DesignSection';
import CaptionTabs from './CaptionTabs';
import ReviewSection from './ReviewSection';
import PostingSection from './PostingSection';
import { FORMATS, FORMAT_LABEL, PLATFORM_LABEL, timezoneLabel } from '@/lib/constants';
import { fromZonedInput, toZonedInput } from '@/lib/calendar';
import { deleteMedia } from '@/lib/media';
import { formatForMedia, parseHashtags, postWarnings } from '@/lib/post';
import { platformsFor } from '@/lib/rules';

/** Same values, ignoring key order and empty-vs-missing text. */
const norm = (v) => (v == null ? '' : Array.isArray(v) ? v.map(norm) : typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, norm(v[k])])) : v);
const sameForm = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));

const FIELDS = ['post_type', 'format', 'platforms', 'topic', 'headline', 'caption', 'caption_overrides', 'same_caption',
  'link_url', 'visual_notes', 'notes', 'is_placeholder', 'media'];

export default function PostEditor({ clientId, post, rules, open, onClose, onSave, onDelete, saving, deleting, error }) {
  const tz = rules.timezone;
  const [f, setF] = useState(null);
  const uploadedThisSession = useRef(new Set());

  // The form as the saved post would fill it; anything different is an unsaved change.
  const formOf = (p) => ({
    ...Object.fromEntries(FIELDS.map((k) => [k, p[k]])),
    scheduled_for: toZonedInput(p.scheduled_for, tz),
    hashtags: (p.hashtags || []).join(' '),
    caption_overrides: p.caption_overrides || {},
    media: p.media || [],
  });

  useEffect(() => {
    if (!post) return;
    setF(formOf(post));
    uploadedThisSession.current = new Set();
  }, [post?.id, post?.updated_at, open, tz]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!post || !f) return null;
  const up = (patch) => setF((prev) => ({ ...prev, ...patch }));
  const dirty = !!post.id && !sameForm(f, formOf(post));
  const platformOpts = Object.entries(PLATFORM_LABEL);
  const warnings = postWarnings({ ...f, hashtags: parseHashtags(f.hashtags) });

  const close = () => {
    // Files uploaded in this window but never saved are removed so they don't use up storage.
    const kept = new Set((post.media || []).map((m) => m.key));
    for (const key of uploadedThisSession.current) if (!kept.has(key)) deleteMedia(key).catch(() => {});
    onClose();
  };

  // Saving keeps the post open (so you can notify the client right after). Cancel closes it.
  const save = async ({ keepOpen = true } = {}) => {
    // AI designs stay in the design history, so taking one off a post doesn't delete the file.
    const removed = (post.media || []).filter((m) => !m.design && !f.media.some((x) => x.key === m.key));
    const ok = await onSave({ ...f, scheduled_for: fromZonedInput(f.scheduled_for, tz) }, { keepOpen });
    if (ok) {
      for (const m of removed) deleteMedia(m.key).catch(() => {});
      for (const key of uploadedThisSession.current) if (!f.media.some((m) => m.key === key)) deleteMedia(key).catch(() => {});
      uploadedThisSession.current = new Set();
    }
    return ok;
  };
  const submit = (e) => { e.preventDefault(); save(); };

  const setMedia = (media) => up({ media, format: formatForMedia(media, f.format) });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent onOpenAutoFocus={(e) => e.preventDefault()} className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 p-0 sm:h-[92dvh] sm:max-h-[92dvh] sm:w-[96vw] sm:max-w-6xl sm:rounded-lg sm:border">
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader className="border-b px-4 pb-3 pt-[calc(1rem+env(safe-area-inset-top))] text-left sm:px-6 sm:pt-5">
            <DialogTitle className="truncate pr-8">{post.id ? (f.topic || 'Post') : 'New post'}</DialogTitle>
            <DialogDescription>{post.drafted_by_ai && post.version === 1 ? 'Drafted by AI. Review and edit before sharing.' : post.id && post.version > 1 ? `Version ${post.version}` : 'Fill in what you know. You can come back to it.'}</DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_380px]">
              <div className="space-y-5 p-4 sm:p-6 lg:border-r">
                <WriteWithAi clientId={clientId} form={f} onApply={(patch) => up(patch)} />
                <Field label="Topic" htmlFor="topic"><Input id="topic" value={f.topic} maxLength={200} onChange={(e) => up({ topic: e.target.value })} /></Field>
                <Field label="Graphic headline" hint="The short text on the image, if any." htmlFor="headline">
                  <Input id="headline" value={f.headline} maxLength={200} onChange={(e) => up({ headline: e.target.value })} />
                </Field>

                <CaptionTabs form={f} up={up} />

                <div className="grid gap-4 xl:grid-cols-2">
                  <Field label="Hashtags" hint={`Up to ${rules.hashtags.max_per_post} for this client. Separate with spaces.`} htmlFor="tags">
                    <Input id="tags" value={f.hashtags} onChange={(e) => up({ hashtags: e.target.value })} />
                  </Field>
                  <Field label="Link" hint={rules.utm.enabled ? 'Tracking tags are added per platform when posting.' : undefined} htmlFor="link">
                    <Input id="link" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="joespizza.com/menu" value={f.link_url} onChange={(e) => up({ link_url: e.target.value })} />
                  </Field>
                </div>

                {post.id && <DesignSection clientId={clientId} post={post} form={f} onUse={setMedia} onSave={() => save({ keepOpen: true })} saving={saving} />}
                <Field label="Images or video">
                  <MediaSection clientId={clientId} media={f.media} onChange={setMedia} onUploaded={(m) => uploadedThisSession.current.add(m.key)} />
                </Field>

                <Field label="Art direction" hint="Notes for whoever makes the graphic." htmlFor="visual">
                  <Textarea id="visual" rows={2} value={f.visual_notes} onChange={(e) => up({ visual_notes: e.target.value })} />
                </Field>
                <Field label="Internal notes" hint="Never shown to the client." htmlFor="notes">
                  <Textarea id="notes" rows={2} value={f.notes} onChange={(e) => up({ notes: e.target.value })} />
                </Field>
              </div>

              <div className="order-first space-y-5 border-b bg-muted/30 p-4 sm:p-6 lg:order-none lg:border-b-0">
                <Field label="Date and time" hint={`${timezoneLabel(tz)} time`} htmlFor="when">
                  <Input id="when" type="datetime-local" value={f.scheduled_for} onChange={(e) => up({ scheduled_for: e.target.value })} />
                </Field>
                <Field label="Post type" htmlFor="ptype">
                  <Input id="ptype" list="post-types" value={f.post_type} placeholder="e.g. Educational"
                    onChange={(e) => {
                      const post_type = e.target.value;
                      const matches = rules.platform_overrides.some((o) => o.post_type.toLowerCase() === post_type.trim().toLowerCase());
                      up(matches ? { post_type, platforms: platformsFor(post_type, rules) } : { post_type });
                    }} />
                  <datalist id="post-types">{rules.content_mix.map((m) => <option key={m.label} value={m.label} />)}</datalist>
                </Field>
                <Field label="Platforms"><Chips label="Platforms" options={platformOpts} value={f.platforms} onChange={(platforms) => up({ platforms })} /></Field>
                <Field label="Format" htmlFor="format">
                  <Select id="format" value={f.format} onChange={(format) => up({ format })}>
                    {FORMATS.map((k) => <option key={k} value={k}>{FORMAT_LABEL[k]}</option>)}
                  </Select>
                </Field>
                <label className="flex items-start gap-3 text-sm">
                  <Switch checked={f.is_placeholder} onCheckedChange={(v) => up({ is_placeholder: v })} className="mt-0.5" />
                  <span>Placeholder<span className="block text-xs text-muted-foreground">Holds the slot until the content arrives.</span></span>
                </label>
                {warnings.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status">
                    {warnings.map((w) => <p key={w} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{w}</p>)}
                  </div>
                )}
                {post.id && <ReviewSection key={post.id} post={post} clientId={clientId} dirty={dirty} />}
                {post.id && <PostingSection key={`posting-${post.id}`} post={post} clientId={clientId} dirty={dirty} />}
              </div>
            </div>
          </div>

          {error && <p className="border-t bg-destructive/10 px-4 py-2 text-sm text-destructive sm:hidden" role="alert">{error}</p>}
          <div className="flex items-center justify-between gap-2 border-t bg-background px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-3">
            {post.id ? (
              <Button type="button" variant="ghost" className="text-destructive" disabled={deleting}
                onClick={() => { if (window.confirm('Delete this post and its files? This can\'t be undone.')) onDelete(post); }}>
                {deleting ? <Loader2 className="h-4 w-4 animate-spin sm:mr-1.5" aria-hidden="true" /> : <Trash2 className="h-4 w-4 sm:mr-1.5" aria-hidden="true" />}<span className="sr-only sm:not-sr-only">Delete</span>
              </Button>
            ) : <span />}
            <div className="flex items-center gap-2">
              {error && <span className="mr-2 hidden text-sm text-destructive sm:inline" role="alert">{error}</span>}
              <Button type="button" variant="outline" onClick={close}>{post.id && !dirty ? 'Close' : 'Cancel'}</Button>
              <Button type="submit" disabled={saving || (!!post.id && !dirty)}>
                {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : post.id && !dirty ? <Check className="mr-1.5 h-4 w-4" aria-hidden="true" /> : null}
                {post.id && !dirty && !saving ? 'Saved' : 'Save'}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
