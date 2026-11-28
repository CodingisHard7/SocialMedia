/**
 * Full-screen image viewer. Tap the image to switch between "fit the screen" and full size
 * (scroll around at full size). Several images (a carousel) get arrows, swipe and "2 / 5".
 */
import { useEffect, useRef, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ChevronLeft, ChevronRight, Download, X, ZoomIn, ZoomOut } from 'lucide-react';

export default function ImageViewer({ src, srcs, start = 0, alt, open, onOpenChange }) {
  const list = srcs?.length ? srcs : [src];
  const [full, setFull] = useState(false);
  const [i, setI] = useState(start);
  const touch = useRef(null);
  useEffect(() => { if (open) setI(Math.min(start, list.length - 1)); }, [open, start]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (d) => { setFull(false); setI((x) => Math.min(Math.max(x + d, 0), list.length - 1)); };
  const many = list.length > 1;
  const current = list[Math.min(i, list.length - 1)];
  const nav = 'inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white disabled:opacity-30';

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => { setFull(false); onOpenChange(o); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-black" />
        <DialogPrimitive.Content aria-describedby={undefined} className="fixed inset-0 z-[60] flex flex-col bg-black outline-none" onOpenAutoFocus={(e) => e.preventDefault()}
          onKeyDown={(e) => { if (many && e.key === 'ArrowRight') go(1); if (many && e.key === 'ArrowLeft') go(-1); }}>
          <DialogPrimitive.Title className="sr-only">{alt}</DialogPrimitive.Title>
          <div className="flex items-center justify-end gap-1 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
            {many && <span className="mr-auto pl-3 text-sm tabular-nums text-white/80" aria-live="polite">{i + 1} / {list.length}</span>}
            <button type="button" onClick={() => setFull((f) => !f)} aria-label={full ? 'Fit to screen' : 'Full size'}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-white/90 hover:bg-white/10">
              {full ? <ZoomOut className="h-5 w-5" /> : <ZoomIn className="h-5 w-5" />}
            </button>
            <a href={current} download target="_blank" rel="noreferrer" aria-label="Download"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-white/90 hover:bg-white/10">
              <Download className="h-5 w-5" />
            </a>
            <DialogPrimitive.Close aria-label="Close" className="inline-flex h-11 w-11 items-center justify-center rounded-full text-white/90 hover:bg-white/10">
              <X className="h-6 w-6" />
            </DialogPrimitive.Close>
          </div>
          <div className={full ? 'flex-1 overflow-auto' : 'flex flex-1 items-center justify-center overflow-hidden p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]'}
            onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
            onTouchEnd={(e) => { if (!many || full || touch.current == null) return; const dx = e.changedTouches[0].clientX - touch.current; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); touch.current = null; }}>
            <img src={current} alt={many ? `${alt}, slide ${i + 1} of ${list.length}` : alt} onClick={() => setFull((f) => !f)}
              className={full ? 'max-w-none cursor-zoom-out' : 'max-h-full max-w-full cursor-zoom-in rounded-md object-contain'} />
          </div>
          {many && !full && (
            <div className="flex items-center justify-center gap-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <button type="button" className={nav} aria-label="Previous slide" disabled={i === 0} onClick={() => go(-1)}><ChevronLeft className="h-6 w-6" /></button>
              <button type="button" className={nav} aria-label="Next slide" disabled={i >= list.length - 1} onClick={() => go(1)}><ChevronRight className="h-6 w-6" /></button>
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
