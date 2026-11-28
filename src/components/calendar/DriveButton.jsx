/**
 * "From Google Drive": pick files in the Google Picker, then hand them over as ordinary Files
 * (the caller uploads them). Hidden until an admin sets Drive up.
 */
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { backend } from '@/api/backend';
import { Button } from '@/components/ui/button';
import { downloadFromDrive, pickFromDrive, preloadDrive, sortPicked } from '@/lib/drive';
import { cn } from '@/lib/utils';

export function DriveIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn('h-4 w-4', className)}>
      <path fill="#0F9D58" d="M8.2 4h7.6l6.2 10.7-3.8 6.6L12 10.7z" opacity=".9" />
      <path fill="#4285F4" d="M2 14.7 5.8 21.3h12.4l-3.8-6.6z" />
      <path fill="#F4B400" d="M8.2 4 2 14.7l3.8 6.6L12 10.7z" />
    </svg>
  );
}

/** Phones and tablets: Google's in-page picker works poorly there, but their own file picker lists Google Drive. */
export const isTouchDevice = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

export function useDrive() {
  return useQuery({ queryKey: ['drive-config'], queryFn: backend.drive.config, staleTime: 10 * 60_000 }).data;
}

export default function DriveButton({ multiple = false, videos = false, disabled = false, onFiles, onError, className, label = 'From Google Drive' }) {
  const config = useDrive();
  const [busy, setBusy] = useState('');
  const touch = isTouchDevice();
  useEffect(() => { if (!touch) preloadDrive(config); }, [config, touch]);
  if (touch) {
    return (
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <DriveIcon className="mt-px h-3.5 w-3.5 shrink-0" />
        <span>Photos in Google Drive? Tap Upload, then choose Google Drive in your phone&apos;s file picker (on iPhone: Choose File → Browse → Drive).</span>
      </p>
    );
  }
  if (!config?.ready) return null;

  const go = async () => {
    // Start Drive first, in the same tap: phones block the Google sign-in popup after any delay.
    const picking = pickFromDrive(config, { multiple, videos });
    onError?.('');
    try {
      setBusy('Opening Google Drive…');
      const { token, docs } = await picking;
      if (!docs.length) return;
      const { ok, skipped } = sortPicked(multiple ? docs : docs.slice(0, 1), { videos });
      if (skipped.length) onError?.(`Skipped ${skipped.join('; ')}.`);
      if (!ok.length) return;
      setBusy(ok.length > 1 ? `Getting ${ok.length} files…` : 'Getting the file…');
      const files = [];
      for (const f of ok) files.push(await downloadFromDrive(token, f));
      await onFiles(files);
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy('');
    }
  };

  return (
    <Button type="button" variant="outline" className={cn('h-11 w-full', className)} disabled={disabled || !!busy} onClick={go}>
      {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : <DriveIcon className="mr-1.5" />}
      {busy || label}
    </Button>
  );
}
