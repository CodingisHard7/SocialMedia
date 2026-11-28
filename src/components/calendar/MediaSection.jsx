import { useState } from 'react';
import { ChevronLeft, ChevronRight, Film, Loader2, Upload, X } from 'lucide-react';
import { ACCEPT, isVideo, mediaUrl, uploadMedia } from '@/lib/media';
import DriveButton from './DriveButton';

/**
 * A post's images or video. Files upload straight away; the list is saved with the post.
 * Several images make a carousel (in this order); a video replaces any images.
 */
export default function MediaSection({ clientId, media, onChange, onUploaded }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const hasVideo = media.some(isVideo);

  const upload = async (files) => {
    if (!files.length) return;
    setBusy(true); setError('');
    try {
      const video = files.find((f) => f.type.startsWith('video/'));
      if (video) {
        const item = await uploadMedia(clientId, video);
        onUploaded(item);
        onChange([item]);
      } else {
        const room = 10 - (hasVideo ? 0 : media.length);
        if (files.length > room) throw new Error(`A post can have up to 10 images. You can add ${room} more.`);
        const added = [];
        for (const f of files) { const item = await uploadMedia(clientId, f); onUploaded(item); added.push(item); }
        onChange([...(hasVideo ? [] : media), ...added]);
      }
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const move = (i, d) => {
    const next = [...media]; const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <div className="space-y-3">
      {media.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {media.map((m, i) => (
            <li key={m.key} className="group relative aspect-square overflow-hidden rounded-md border bg-muted">
              {isVideo(m)
                ? <video src={mediaUrl(m.key)} controls playsInline preload="metadata" className="h-full w-full bg-black object-cover" aria-label={m.name} />
                : <img src={mediaUrl(m.key)} alt={m.name} className="h-full w-full object-cover" />}
              {media.length > 1 && <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[10px] text-white">{i + 1}</span>}
              <div className="absolute inset-x-0 bottom-0 flex justify-between bg-gradient-to-t from-black/50 p-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                <div className="flex gap-0.5">
                  {media.length > 1 && <>
                    <button type="button" aria-label="Move earlier" disabled={i === 0} onClick={() => move(i, -1)} className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/90 disabled:opacity-40"><ChevronLeft className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label="Move later" disabled={i === media.length - 1} onClick={() => move(i, 1)} className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/90 disabled:opacity-40"><ChevronRight className="h-3.5 w-3.5" /></button>
                  </>}
                </div>
                <button type="button" aria-label={`Remove ${m.name}`} onClick={() => onChange(media.filter((x) => x.key !== m.key))}
                  className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/90 text-destructive"><X className="h-3.5 w-3.5" /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <label className={`flex min-h-16 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed px-4 py-3 text-center text-sm text-muted-foreground hover:bg-muted/40 ${busy ? 'pointer-events-none opacity-60' : ''}`}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : hasVideo ? <Film className="h-4 w-4" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
        {busy ? 'Uploading…' : hasVideo ? 'Replace the video' : media.length ? 'Add more images (carousel)' : 'Upload images (PNG, JPG, WebP up to 15 MB) or one video (MP4, MOV, WebM up to 100 MB)'}
        <input type="file" accept={ACCEPT} multiple={!hasVideo} className="sr-only" disabled={busy}
          onChange={(e) => { const files = [...(e.target.files || [])]; e.target.value = ''; upload(files); }} />
      </label>
      <DriveButton multiple videos disabled={busy} onFiles={upload} onError={setError} label={media.length && !hasVideo ? 'Add from Google Drive' : 'From Google Drive'} />
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </div>
  );
}
