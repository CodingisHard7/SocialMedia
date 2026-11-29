/**
 * How a post will look in each channel's feed: header, caption with the channel's "more" fold,
 * media (swipe through a carousel), action bar. Close to the real thing, not a pixel copy.
 * Built from the exact text each channel will publish.
 */
import { useState } from 'react';
import { Bookmark, Globe, Heart, MessageCircle, MoreHorizontal, Music2, Repeat2, Send, Share2, ThumbsUp } from 'lucide-react';
import { VIDEO_FORMATS } from '@/lib/constants';
import { cn } from '@/lib/utils';

export const handleOf = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '') || 'yourbrand';

function Avatar({ client, size = 40 }) {
  const style = { width: size, height: size };
  return client.logo
    ? <img src={client.logo} alt="" style={style} className="shrink-0 rounded-full border bg-white object-contain" />
    : <div style={style} className="flex shrink-0 items-center justify-center rounded-full bg-slate-800 font-semibold text-white">{(client.name || '?')[0].toUpperCase()}</div>;
}

function Caption({ text, lead = '', lines = 3, linkCls = 'text-[#385898]', more = 'See more', className = '' }) {
  const [open, setOpen] = useState(false);
  const body = String(text || '');
  const long = body.length > lines * 60 || body.split('\n').length > lines;
  const parts = body.split(/(https?:\/\/\S+|#[\w-]+|@[\w.]+)/g);
  if (!body && !lead) return null;
  return (
    <div className={cn('whitespace-pre-wrap break-words text-[14px] leading-[1.4]', className)}>
      <span style={!open && long ? { display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : undefined}>
        {lead && <span className="font-semibold">{lead} </span>}
        {parts.map((p, i) => (/^(https?:|#|@)/.test(p) ? <span key={i} className={linkCls}>{p}</span> : p))}
      </span>
      {long && !open && <button type="button" onClick={() => setOpen(true)} className="min-h-6 font-medium text-slate-500">{more}</button>}
    </div>
  );
}

function Media({ media, vertical, onOpen, dots = false }) {
  const [at, setAt] = useState(0);
  const shape = vertical ? 'aspect-[9/16] max-h-[70vh]' : 'aspect-[4/5]';
  if (!media.length) return <div className={cn(shape, 'mx-auto flex w-full items-center justify-center bg-slate-100 text-xs text-slate-500')}>Image coming soon</div>;
  if (media[0].type === 'video') return <video src={media[0].url} controls playsInline preload="metadata" className={cn(shape, 'mx-auto w-full bg-black object-contain')} />;
  const images = media.filter((m) => m.type === 'image');
  return (
    <div className="relative bg-black/5">
      <div className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>
        {images.map((m, i) => (
          <button key={m.url} type="button" className="w-full shrink-0 snap-center" onClick={() => onOpen?.(images.map((x) => x.url), i)}
            aria-label={images.length > 1 ? `Slide ${i + 1} of ${images.length}, view full screen` : 'View full screen'}>
            <img src={m.url} alt="" className={cn(shape, 'mx-auto w-full object-cover')} loading={i ? 'lazy' : 'eager'} />
          </button>
        ))}
      </div>
      {images.length > 1 && (dots
        ? <div className="pointer-events-none absolute -bottom-5 inset-x-0 flex justify-center gap-1">{images.map((m, k) => <span key={m.url} className={cn('h-1.5 w-1.5 rounded-full', k === at ? 'bg-[#0095f6]' : 'bg-slate-300')} />)}</div>
        : <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">{at + 1}/{images.length}</span>)}
    </div>
  );
}

const card = 'overflow-hidden rounded-xl border bg-white text-slate-900 shadow-sm font-[system-ui]';
const bar = 'flex items-center justify-center gap-1.5 py-2';

function Instagram({ client, text, media, vertical, onOpen }) {
  const handle = handleOf(client.name);
  return (
    <div className={card}>
      <div className="flex items-center gap-2 px-3 py-2.5">
        <div className="rounded-full bg-gradient-to-tr from-amber-400 via-pink-500 to-purple-600 p-[2px]"><div className="rounded-full bg-white p-[2px]"><Avatar client={client} size={30} /></div></div>
        <span className="flex-1 text-[14px] font-semibold">{handle}</span>
        <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
      </div>
      <Media media={media} vertical={vertical} onOpen={onOpen} dots />
      <div className="flex items-center gap-4 px-3 pt-3" aria-hidden="true">
        <Heart className="h-6 w-6" /><MessageCircle className="h-6 w-6 -scale-x-100" /><Send className="h-6 w-6" /><Bookmark className="ml-auto h-6 w-6" />
      </div>
      <div className="px-3 pb-3 pt-2"><Caption text={text} lead={handle} lines={2} linkCls="text-[#00376b]" more="more" /></div>
    </div>
  );
}

function Facebook({ client, text, media, vertical, when, onOpen }) {
  return (
    <div className={card}>
      <div className="flex items-center gap-2 px-3 pt-3">
        <Avatar client={client} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold leading-tight">{client.name}</div>
          <div className="flex items-center gap-1 text-[12px] text-slate-500">{when} · <Globe className="h-3 w-3" aria-hidden="true" /></div>
        </div>
        <MoreHorizontal className="h-5 w-5 text-slate-500" aria-hidden="true" />
      </div>
      <div className="px-3 py-2"><Caption text={text} /></div>
      <Media media={media} vertical={vertical} onOpen={onOpen} />
      <div className="mx-3 mt-1 grid grid-cols-3 border-t text-[14px] font-semibold text-slate-500" aria-hidden="true">
        <span className={bar}><ThumbsUp className="h-4 w-4" />Like</span><span className={bar}><MessageCircle className="h-4 w-4" />Comment</span><span className={bar}><Share2 className="h-4 w-4" />Share</span>
      </div>
    </div>
  );
}

function LinkedIn({ client, text, media, vertical, when, onOpen }) {
  return (
    <div className={card}>
      <div className="flex items-start gap-2 px-3 pt-3">
        <Avatar client={client} size={48} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold leading-tight">{client.name}</div>
          <div className="text-[12px] text-slate-500">Company page</div>
          <div className="flex items-center gap-1 text-[12px] text-slate-500">{when} · <Globe className="h-3 w-3" aria-hidden="true" /></div>
        </div>
        <MoreHorizontal className="h-5 w-5 text-slate-500" aria-hidden="true" />
      </div>
      <div className="px-3 py-2"><Caption text={text} linkCls="font-semibold text-[#0a66c2]" more="more" /></div>
      <Media media={media} vertical={vertical} onOpen={onOpen} />
      <div className="mx-3 mt-1 grid grid-cols-4 border-t text-[12px] font-semibold text-slate-600" aria-hidden="true">
        <span className={bar}><ThumbsUp className="h-4 w-4" />Like</span><span className={bar}><MessageCircle className="h-4 w-4" />Comment</span>
        <span className={bar}><Repeat2 className="h-4 w-4" />Repost</span><span className={bar}><Send className="h-4 w-4" />Send</span>
      </div>
    </div>
  );
}

function TikTok({ client, text, media, onOpen }) {
  const handle = handleOf(client.name);
  const first = media[0];
  return (
    <div className="relative mx-auto aspect-[9/16] max-h-[75vh] w-full overflow-hidden rounded-xl bg-black text-white font-[system-ui]">
      {first?.type === 'video'
        ? <video src={first.url} controls playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover" />
        : first
          ? <button type="button" className="absolute inset-0" onClick={() => onOpen?.(media.filter((m) => m.type === 'image').map((m) => m.url), 0)} aria-label="View full screen"><img src={first.url} alt="" className="h-full w-full object-contain" /></button>
          : <div className="absolute inset-0 flex items-center justify-center text-xs text-white/60">Video coming soon</div>}
      <div className="pointer-events-none absolute bottom-28 right-2 flex flex-col items-center gap-4 text-[11px]" aria-hidden="true">
        <Avatar client={client} size={40} />
        <span className="flex flex-col items-center"><Heart className="h-7 w-7 fill-white" />Like</span>
        <span className="flex flex-col items-center"><MessageCircle className="h-7 w-7 fill-white" />Comment</span>
        <span className="flex flex-col items-center"><Bookmark className="h-7 w-7 fill-white" />Save</span>
        <span className="flex flex-col items-center"><Share2 className="h-7 w-7" />Share</span>
      </div>
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-3 pb-3 pt-10 pr-16">
        <div className="text-[15px] font-semibold">@{handle}</div>
        <Caption text={text} lines={2} linkCls="font-semibold text-white" more="more" className="text-white [&_button]:text-white/80" />
        <div className="mt-1 flex items-center gap-1 text-[12px]"><Music2 className="h-3.5 w-3.5" aria-hidden="true" /> Original sound · {client.name}</div>
      </div>
    </div>
  );
}

const MOCKS = { instagram: Instagram, facebook: Facebook, linkedin: LinkedIn, tiktok: TikTok };

/** media: [{ url, type: 'image' | 'video' }] */
export default function PlatformMock({ platform, client, text, media = [], format, when, onOpen }) {
  const Mock = MOCKS[platform] || Instagram;
  return <Mock client={client} text={text} media={media} vertical={VIDEO_FORMATS.includes(format)} when={when} onOpen={onOpen} />;
}
