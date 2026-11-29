/**
 * The chat on a post, iMessage style. Shared by the client's review link and the user's post editor;
 * `me` decides which side is "mine" (right, blue).
 *  - Tap a bubble to react (one reaction per person; the same one again removes it).
 *  - One photo or video per message, with the + button.
 *  - Enter sends on a computer; on a phone the send button does.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Film, Loader2, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const REACTIONS = ['❤️', '👍', '👎', '😂', '‼️', '❓'];
const GAP_MS = 30 * 60 * 1000;
export const CHAT_ACCEPT = 'image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm';

export function stamp(iso) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (new Date().toDateString() === d.toDateString()) return `Today ${time}`;
  return `${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} ${time}`;
}

function Reactions({ list, mine }) {
  if (!list?.length) return null;
  const emojis = [...new Set(list.map((r) => r.emoji))];
  return (
    <span title={list.map((r) => `${r.name} ${r.emoji}`).join('\n')} aria-label={list.map((r) => `${r.name} reacted ${r.emoji}`).join(', ')}
      className={cn('absolute -top-3 z-10 flex items-center gap-0.5 rounded-full border bg-background px-1 py-0.5 text-[13px] leading-none shadow-sm', mine ? '-left-3' : '-right-3')}>
      {emojis.map((e) => <span key={e}>{e}</span>)}
      {list.length > emojis.length && <span className="ml-0.5 text-[10px] text-muted-foreground">{list.length}</span>}
    </span>
  );
}

function Bubble({ m, mine, canReact, picking, onPick, onReact, onOpenImage }) {
  return (
    <div className={cn('relative flex max-w-[80%] flex-col gap-1', mine ? 'items-end' : 'items-start')}>
      {picking && (
        <div role="menu" aria-label="React" className={cn('absolute bottom-full z-20 mb-1 flex gap-0.5 rounded-full border bg-background px-1.5 py-1 shadow-lg', mine ? 'right-0' : 'left-0')}>
          {REACTIONS.map((e) => (
            <button key={e} type="button" role="menuitem" aria-label={`React ${e}`} onClick={(ev) => { ev.stopPropagation(); onReact(e); }}
              className="flex h-10 w-10 items-center justify-center rounded-full text-xl leading-none hover:bg-muted">{e}</button>
          ))}
        </div>
      )}
      <div className="relative" onClick={canReact ? onPick : undefined} onKeyDown={canReact ? (e) => { if (e.key === 'Enter') onPick(e); } : undefined}
        role={canReact ? 'button' : undefined} tabIndex={canReact ? 0 : undefined} aria-label={canReact ? 'Add a reaction' : undefined}>
        <Reactions list={m.reactions} mine={mine} />
        {(m.attachments || []).map((a) => (
          <div key={a.url} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
            {a.type === 'video'
              ? <video src={a.url} controls playsInline preload="metadata" className="max-h-80 max-w-[260px] rounded-2xl bg-black" onClick={(e) => e.stopPropagation()} />
              : <button type="button" onClick={(e) => { e.stopPropagation(); onOpenImage?.(a.url); }}><img src={a.url} alt={a.name || 'Photo'} className="max-h-72 max-w-[240px] rounded-2xl border object-cover" /></button>}
          </div>
        ))}
        {m.text && (
          <div className={cn('mt-1 whitespace-pre-wrap break-words rounded-[18px] px-3.5 py-2 text-[15px] leading-snug', canReact && 'cursor-pointer',
            mine ? 'rounded-br-md bg-[#0a84ff] text-white' : 'rounded-bl-md bg-[#e9e9eb] text-slate-900')}>
            {m.text}
          </div>
        )}
      </div>
    </div>
  );
}

export function Composer({ onSend, disabled = false, placeholder = 'Message', allowFiles = true }) {
  const [text, setText] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  const box = useRef(null);
  const preview = useMemo(() => (file && file.type.startsWith('image/') ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useLayoutEffect(() => { const t = box.current; if (t) { t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 140)}px`; } }, [text]);

  const send = async () => {
    if (busy || disabled || (!text.trim() && !file)) return;
    setBusy(true); setError('');
    try { await onSend({ message: text.trim(), file }); setText(''); setFile(null); } catch (err) { setError(err.message || 'Could not send'); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-1.5">
      {file && (
        <div className="flex w-fit max-w-full items-center gap-2 rounded-lg bg-muted px-2 py-1.5 text-xs">
          {file.type.startsWith('video/') ? <Film className="h-4 w-4 shrink-0" aria-hidden="true" /> : <img src={preview} alt="" className="h-8 w-8 rounded object-cover" />}
          <span className="truncate">{file.name}</span>
          <button type="button" aria-label="Remove file" className="inline-flex h-8 w-8 items-center justify-center" onClick={() => setFile(null)}><X className="h-4 w-4" /></button>
        </div>
      )}
      <div className="flex items-end gap-2">
        {allowFiles && (
          <>
            <button type="button" aria-label="Add a photo or video" disabled={disabled || busy} onClick={() => fileRef.current?.click()}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-muted hover:bg-muted/80 disabled:opacity-40"><Plus className="h-5 w-5" /></button>
            <input ref={fileRef} type="file" className="hidden" accept={CHAT_ACCEPT} onChange={(e) => { setFile(e.target.files?.[0] || null); e.target.value = ''; }} />
          </>
        )}
        <div className="flex min-h-11 flex-1 items-end rounded-[22px] border bg-background py-1 pl-3.5 pr-1">
          <textarea ref={box} rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} disabled={disabled} maxLength={4000} aria-label={placeholder}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); } }}
            className="max-h-[140px] flex-1 resize-none bg-transparent py-1.5 text-base outline-none" />
          <button type="button" aria-label="Send" onClick={send} disabled={busy || disabled || (!text.trim() && !file)}
            className="mb-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0a84ff] text-white disabled:opacity-30">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
          </button>
        </div>
      </div>
      {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
    </div>
  );
}

export default function ChatThread({ messages = [], me, canReact = true, onReact, onOpenImage, empty = 'No messages yet.', className = '' }) {
  const [picking, setPicking] = useState(null);
  const box = useRef(null);
  const count = messages.length;
  useEffect(() => { const b = box.current; if (b) b.scrollTop = b.scrollHeight; }, [count]);
  useEffect(() => {
    if (!picking) return undefined;
    const close = () => setPicking(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [picking]);

  return (
    <div ref={box} className={cn('space-y-1', className)} aria-live="polite">
      {!count && <p className="py-8 text-center text-sm text-muted-foreground">{empty}</p>}
      {messages.map((m, i) => {
        const prev = messages[i - 1];
        const showTime = !prev || new Date(m.at) - new Date(prev.at) > GAP_MS;
        if (m.from === 'system') {
          return (
            <div key={m.id}>
              {showTime && <div className="pt-3 text-center text-[11px] text-muted-foreground">{stamp(m.at)}</div>}
              <div className="py-1.5 text-center text-[12px] font-medium text-muted-foreground">{m.text}</div>
              {m.note && <div className="flex justify-start"><div className="max-w-[80%] rounded-[18px] rounded-bl-md bg-[#e9e9eb] px-3.5 py-2 text-[15px] text-slate-900">{m.note}</div></div>}
            </div>
          );
        }
        const mine = m.from === me;
        const sameAsPrev = prev && prev.from === m.from && prev.name === m.name && !showTime;
        return (
          <div key={m.id} className={sameAsPrev ? '' : 'pt-2'}>
            {showTime && <div className="pb-2 text-center text-[11px] text-muted-foreground">{stamp(m.at)}</div>}
            {!sameAsPrev && <div className={cn('mb-0.5 text-[11px] text-muted-foreground', mine ? 'mr-2 text-right' : 'ml-2')}>{m.name}</div>}
            <div className={cn('flex', mine ? 'justify-end' : 'justify-start', m.reactions?.length && 'pt-2.5')}>
              <Bubble m={m} mine={mine} canReact={canReact} picking={picking === m.id} onOpenImage={onOpenImage}
                onPick={(e) => { e.stopPropagation(); setPicking(picking === m.id ? null : m.id); }}
                onReact={(emoji) => { setPicking(null); onReact?.(m.id, emoji); }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
