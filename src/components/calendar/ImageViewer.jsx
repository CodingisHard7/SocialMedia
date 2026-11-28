/**
 * Full-screen image viewer. Tap the image to switch between "fit the screen" and full size
 * (scroll around at full size). Works the same on phone and desktop.
 */
import { useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Download, X, ZoomIn, ZoomOut } from 'lucide-react';

export default function ImageViewer({ src, alt, open, onOpenChange }) {
  const [full, setFull] = useState(false);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => { setFull(false); onOpenChange(o); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-black" />
        <DialogPrimitive.Content aria-describedby={undefined} className="fixed inset-0 z-[60] flex flex-col bg-black outline-none" onOpenAutoFocus={(e) => e.preventDefault()}>
          <DialogPrimitive.Title className="sr-only">{alt}</DialogPrimitive.Title>
          <div className="flex items-center justify-end gap-1 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
            <button type="button" onClick={() => setFull((f) => !f)} aria-label={full ? 'Fit to screen' : 'Full size'}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-white/90 hover:bg-white/10">
              {full ? <ZoomOut className="h-5 w-5" /> : <ZoomIn className="h-5 w-5" />}
            </button>
            <a href={src} download target="_blank" rel="noreferrer" aria-label="Download"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-white/90 hover:bg-white/10">
              <Download className="h-5 w-5" />
            </a>
            <DialogPrimitive.Close aria-label="Close" className="inline-flex h-11 w-11 items-center justify-center rounded-full text-white/90 hover:bg-white/10">
              <X className="h-6 w-6" />
            </DialogPrimitive.Close>
          </div>
          <div className={full ? 'flex-1 overflow-auto' : 'flex flex-1 items-center justify-center overflow-hidden p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]'}>
            <img src={src} alt={alt} onClick={() => setFull((f) => !f)}
              className={full ? 'max-w-none cursor-zoom-out' : 'max-h-full max-w-full cursor-zoom-in rounded-md object-contain'} />
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
