/**
 * "Design with my image": pick one of the post's photos, upload one, or bring one in from Google
 * Drive (once an admin has set Drive up). For a carousel, pick up to 6 photos in the order you want
 * them. The designer then crops, zooms and positions them around the text.
 */
import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Upload } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { mediaUrl, uploadMedia } from '@/lib/media';
import { cn } from '@/lib/utils';
import DriveButton from './DriveButton';

export const PHOTO_ACCEPT = 'image/png,image/jpeg,image/webp';
export const MAX_CAROUSEL_PHOTOS = 6;

export default function PhotoPicker({ open, onOpenChange, clientId, photos = [], current, onPick, multiple = false, initial = [] }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [extra, setExtra] = useState([]); // photos uploaded here, shown with the post's photos
  const [picked, setPicked] = useState([]);
  useEffect(() => { if (open) { setPicked(multiple ? initial.slice(0, MAX_CAROUSEL_PHOTOS) : []); setError(''); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = [...new Set([...photos, ...extra, ...picked])];

  const toggle = (key) => {
    if (!multiple) { onPick(key); return; }
    setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : p.length >= MAX_CAROUSEL_PHOTOS ? p : [...p, key]));
  };

  const upload = async (files) => {
    const list = [...files].filter(Boolean);
    if (!list.length) return;
    if (list.some((f) => !PHOTO_ACCEPT.split(',').includes(f.type))) { setError('Use JPG, PNG or WebP photos.'); return; }
    setBusy(true); setError('');
    try {
      const keys = [];
      for (const f of list.slice(0, multiple ? MAX_CAROUSEL_PHOTOS : 1)) keys.push((await uploadMedia(clientId, f)).key);
      if (!multiple) { onPick(keys[0]); return; }
      setExtra((e) => [...e, ...keys]);
      setPicked((p) => [...p, ...keys].slice(0, MAX_CAROUSEL_PHOTOS));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-w-md" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader className="pr-8 text-left">
          <DialogTitle>{multiple ? 'Design with my photos' : 'Design with my image'}</DialogTitle>
          <DialogDescription>
            {multiple
              ? `Pick up to ${MAX_CAROUSEL_PHOTOS} photos in the order you'd like them. The AI plans the slides around them, adds text-only slides where they fit, and crops and positions each photo.`
              : 'The AI crops, zooms and positions your photo to fit the design. It won\'t change the photo itself.'}
          </DialogDescription>
        </DialogHeader>

        {all.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium">{extra.length ? 'Your photos' : 'This post\'s photos'}{multiple && picked.length ? ` · ${picked.length} picked` : ''}</p>
            <div className="grid grid-cols-3 gap-2">
              {all.map((key) => {
                const n = picked.indexOf(key);
                const on = multiple ? n >= 0 : key === current;
                return (
                  <button key={key} type="button" disabled={busy} onClick={() => toggle(key)} aria-pressed={multiple ? on : undefined}
                    aria-label={multiple ? (on ? `Photo ${n + 1}, tap to remove` : 'Add this photo') : 'Use this photo'}
                    className={cn('relative aspect-square overflow-hidden rounded-lg border-2', on ? 'border-primary' : 'border-transparent')}>
                    <img src={mediaUrl(key)} alt="" className="h-full w-full object-cover" />
                    {multiple && on && <span className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{n + 1}</span>}
                    {!multiple && on && <Check className="absolute right-1 top-1 h-5 w-5 rounded-full bg-primary p-0.5 text-primary-foreground" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-2">
          <input ref={input} type="file" accept={PHOTO_ACCEPT} multiple={multiple} className="hidden" onChange={(e) => upload(e.target.files || [])} />
          <Button type="button" variant={all.length ? 'outline' : 'default'} className="h-11 w-full" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="mr-1.5 h-4 w-4" aria-hidden="true" />}
            {busy ? 'Uploading…' : multiple ? 'Upload photos' : 'Upload a photo'}
          </Button>
          <DriveButton multiple={multiple} disabled={busy} onFiles={upload} onError={setError} />
          <p className="text-xs text-muted-foreground">JPG, PNG or WebP, up to 15 MB. Larger photos give a sharper design.</p>
        </div>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        {multiple && (
          <Button type="button" className="h-11 w-full" disabled={busy || !picked.length} onClick={() => onPick(picked)}>
            {picked.length ? `Design with ${picked.length} photo${picked.length === 1 ? '' : 's'}` : 'Pick at least one photo'}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
