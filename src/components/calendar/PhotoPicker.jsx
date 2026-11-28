/**
 * "Design with my image": pick one of the post's photos, upload one, or bring one in from Google
 * Drive (once an admin has set Drive up). The designer then crops, zooms and positions it around the text.
 */
import { useRef, useState } from 'react';
import { Check, Loader2, Upload } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { mediaUrl, uploadMedia } from '@/lib/media';
import { cn } from '@/lib/utils';
import DriveButton from './DriveButton';

export const PHOTO_ACCEPT = 'image/png,image/jpeg,image/webp';

export default function PhotoPicker({ open, onOpenChange, clientId, photos = [], current, onPick }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const upload = async (file) => {
    if (!file) return;
    if (!PHOTO_ACCEPT.split(',').includes(file.type)) { setError('Use a JPG, PNG or WebP photo.'); return; }
    setBusy(true); setError('');
    try {
      const saved = await uploadMedia(clientId, file);
      onPick(saved.key);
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
          <DialogTitle>Design with my image</DialogTitle>
          <DialogDescription>The AI crops, zooms and positions your photo to fit the design. It won&apos;t change the photo itself.</DialogDescription>
        </DialogHeader>

        {photos.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium">This post&apos;s photos</p>
            <div className="grid grid-cols-3 gap-2">
              {photos.map((key) => (
                <button key={key} type="button" disabled={busy} onClick={() => onPick(key)} aria-label={key === current ? 'Use this photo (used in the current design)' : 'Use this photo'}
                  className={cn('relative aspect-square overflow-hidden rounded-lg border-2', key === current ? 'border-primary' : 'border-transparent')}>
                  <img src={mediaUrl(key)} alt="" className="h-full w-full object-cover" />
                  {key === current && <Check className="absolute right-1 top-1 h-5 w-5 rounded-full bg-primary p-0.5 text-primary-foreground" aria-hidden="true" />}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-2">
          <input ref={input} type="file" accept={PHOTO_ACCEPT} className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
          <Button type="button" variant={photos.length ? 'outline' : 'default'} className="h-11 w-full" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="mr-1.5 h-4 w-4" aria-hidden="true" />}
            {busy ? 'Uploading…' : 'Upload a photo'}
          </Button>
          <DriveButton disabled={busy} onFiles={(files) => upload(files[0])} onError={setError} />
          <p className="text-xs text-muted-foreground">JPG, PNG or WebP, up to 15 MB. Larger photos give a sharper design.</p>
        </div>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
