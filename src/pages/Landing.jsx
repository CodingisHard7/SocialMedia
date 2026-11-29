/**
 * The public home page (mosscal…/): what Mosscal is, for freelance social media managers.
 * Private beta: "Log in" for existing users and "Request early access" for everyone else.
 * Screens shown are the real app with sample data (public/landing/, made by the screenshot script).
 */
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { AtSign, Bell, CheckCircle2, FolderDown, KeyRound, Loader2, Smartphone } from 'lucide-react';
import { backend } from '@/api/backend';
import { APP_NAME } from '@/lib/app';
import { cn } from '@/lib/utils';
import { useDisplayFont, SiteHeader, SiteFooter } from '@/components/site/SiteChrome';

const INK = '#16302B';

// The hero's week: four posts moving through the month's stages.
const STAGES = [
  { label: 'Draft', tone: 'bg-white/90 text-slate-700 ring-1 ring-slate-200' },
  { label: 'With client', tone: 'bg-[#F6DE93] text-[#4A3A06]' },
  { label: 'Approved', tone: 'bg-[#CDE7D6] text-[#0F4A2B]' },
  { label: 'Scheduled', tone: 'bg-[#CFE3F2] text-[#0E3A5C]' },
  { label: 'Posted', tone: 'bg-[#1B7069] text-white' },
];
const WEEK = [
  { day: 'Mon 7', img: '/landing/post-d1.webp', alt: 'A post reading “48-hour dough”', end: 4 },
  { day: 'Wed 9', img: '/landing/post-d4.webp', alt: 'A post reading “Fold it. Tilt it. Take the bite.”', end: 3 },
  { day: 'Fri 11', img: '/landing/post-d3.webp', alt: 'A post reading “Fresh basil Friday”', end: 2 },
  { day: 'Sun 13', img: '/landing/post-d2.webp', alt: 'A post reading “Open till 9 on Christmas Eve”', end: 1 },
];

function useStep(max) {
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [step, setStep] = useState(reduce ? max : 0);
  useEffect(() => {
    if (reduce || step >= max) return undefined;
    const t = setTimeout(() => setStep((s) => s + 1), step === 0 ? 700 : 520);
    return () => clearTimeout(t);
  }, [step, max, reduce]);
  return step;
}

function WeekBoard() {
  const step = useStep(4);
  return (
    <figure className="rounded-[28px] bg-white p-3 shadow-[0_30px_60px_-30px_rgba(22,48,43,0.45)] ring-1 ring-[#16302B]/10 sm:p-4">
      <figcaption className="flex items-baseline justify-between px-1 pb-3">
        <span className="font-display text-lg font-bold" style={{ color: INK }}>Joe&apos;s Pizza</span>
        <span className="text-sm text-slate-500">December</span>
      </figcaption>
      <ol className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {WEEK.map((p) => {
          const stage = STAGES[Math.min(step, p.end)];
          return (
            <li key={p.day} className="min-w-0">
              <p className="px-0.5 pb-1.5 text-xs font-medium text-slate-500">{p.day}</p>
              <div className="relative overflow-hidden rounded-2xl">
                <img src={p.img} alt={p.alt} width="540" height="675" className="aspect-[4/5] w-full object-cover" />
                <span aria-live="polite" className={cn('absolute bottom-2 left-2 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors duration-300', stage.tone)}>
                  {stage.label}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

function Phone({ src, alt, className = '' }) {
  return (
    <div className={cn('w-[230px] shrink-0 rounded-[2.4rem] bg-[#16302B] p-[7px] shadow-[0_40px_70px_-35px_rgba(22,48,43,0.6)] sm:w-[260px]', className)}>
      <img src={src} alt={alt} width="390" height="844" loading="lazy" className="aspect-[390/844] w-full rounded-[2rem] bg-white object-cover object-top" />
    </div>
  );
}

const STEPS = [
  {
    title: 'Plan the month',
    body: 'Set each client’s rules once: how often they post, on which days, on which channels, and their mix of content. Mosscal lays out the month’s open slots, and AI drafts posts to fill them in the client’s voice.',
    img: '/landing/calendar.webp', alt: 'A client’s month of posts in Mosscal',
  },
  {
    title: 'Design on brand',
    body: 'Make each graphic from the client’s colors, fonts and logo. Start from one of your photos or let AI make the image, try another version, or ask for changes in plain words. Carousels too.',
    img: '/landing/design.webp', alt: 'An AI design for a post, with earlier versions to compare',
  },
  {
    title: 'Get it approved',
    body: 'Send posts to the client’s review link. They see each one the way it will look on Instagram, Facebook, LinkedIn and TikTok, approve it with their name, or message you about it. They never need a login.',
    img: '/landing/review-post.webp', alt: 'The client’s review link showing a post as it will look on Instagram',
  },
  {
    title: 'Post it',
    body: 'Schedule approved posts to go out on Instagram, Facebook and LinkedIn at their time, and get a link to each live post. For anything else, copy the text and download the files from Ready to post.',
    img: '/landing/posting.webp', alt: 'A post scheduled to go out on Instagram and Facebook',
  },
];

const EXTRAS = [
  { icon: Bell, title: 'One place for every client', body: 'Messages, approvals and finished designs from all your clients, with a link straight to each post.' },
  { icon: AtSign, title: 'A caption for each channel', body: 'Write one caption or a different one per channel, with tracking tags added to links for you.' },
  { icon: CheckCircle2, title: 'Tell clients when it’s ready', body: 'Notify client emails their reviewers a link to the exact post you changed.' },
  { icon: FolderDown, title: 'Photos from anywhere', body: 'Add photos and videos from your phone, your computer or Google Drive.' },
  { icon: Smartphone, title: 'Made for your phone', body: 'Every screen works on a phone first. Add it to your home screen and it opens like an app.' },
  { icon: KeyRound, title: 'Your own AI key, if you like', body: 'AI comes included as monthly credits, or connect your own AI key and use that instead.' },
];

const CLIENT_COUNTS = ['1-3', '4-10', '11-25', '26+'];

function EarlyAccess() {
  const [form, setForm] = useState({ name: '', email: '', business: '', clients: '', message: '', website: '' });
  const send = useMutation({ mutationFn: () => backend.accessRequest(form) });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const field = 'mt-1.5 block h-12 w-full rounded-xl border border-white/20 bg-white px-3.5 text-base text-[#16302B] placeholder:text-slate-400 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#F6DE93]';
  if (send.isSuccess) {
    return (
      <div className="rounded-3xl bg-white/10 p-6 text-white ring-1 ring-white/20 sm:p-8" role="status">
        <CheckCircle2 className="h-8 w-8 text-[#F6DE93]" aria-hidden="true" />
        <p className="mt-3 font-display text-2xl font-bold">Thanks, {form.name.split(' ')[0]}.</p>
        <p className="mt-2 text-white/80">We&apos;ll email {form.email} when there&apos;s a spot for you.</p>
      </div>
    );
  }
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-white">Your name<input required autoComplete="name" value={form.name} onChange={set('name')} className={field} /></label>
        <label className="block text-sm font-medium text-white">Email<input required type="email" autoComplete="email" value={form.email} onChange={set('email')} className={field} /></label>
        <label className="block text-sm font-medium text-white">Business name <span className="font-normal text-white/60">(optional)</span><input autoComplete="organization" value={form.business} onChange={set('business')} className={field} /></label>
        <label className="block text-sm font-medium text-white">How many clients do you manage?
          <select value={form.clients} onChange={set('clients')} className={field}>
            <option value="">Choose one</option>
            {CLIENT_COUNTS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-sm font-medium text-white">Anything you&apos;d like us to know? <span className="font-normal text-white/60">(optional)</span>
        <textarea rows={3} value={form.message} onChange={set('message')} className={cn(field, 'h-auto py-3')} placeholder="The tools you use now, what slows you down…" />
      </label>
      <label className="sr-only" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} /></label>
      {send.error && <p className="rounded-lg bg-white px-3 py-2 text-sm text-red-700" role="alert">{send.error.message}</p>}
      <button type="submit" disabled={send.isPending}
        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#F6DE93] px-7 font-semibold text-[#16302B] hover:bg-[#F2D27A] focus:outline-none focus-visible:ring-4 focus-visible:ring-white disabled:opacity-60 sm:w-auto">
        {send.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Request early access
      </button>
    </form>
  );
}

export default function Landing() {
  useDisplayFont();
  const { hash } = useLocation();
  useEffect(() => { document.title = `${APP_NAME}: content calendars for freelance social media managers`; }, []);
  useEffect(() => { if (hash) setTimeout(() => document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' }), 150); }, [hash]);

  return (
    <div className="min-h-[100dvh] bg-[#F7F7F5] text-[#16302B]">
      <SiteHeader />

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-10 sm:px-8 lg:grid-cols-[1fr_1.15fr] lg:gap-14 lg:pb-24 lg:pt-16">
          <div>
            <h1 className="font-display text-[2.6rem] font-extrabold leading-[1.02] tracking-[-0.03em] sm:text-6xl lg:text-[4.2rem]">
              Every client&rsquo;s month of posts, from plan to posted.
            </h1>
            <p className="mt-5 max-w-[34rem] text-lg leading-relaxed text-slate-600">
              {APP_NAME} is the content calendar for freelance social media managers. Plan each client&apos;s month with AI, design posts in their brand, get approval from a link, and schedule it all to go out.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a href="#early-access" className="inline-flex h-12 items-center rounded-full bg-[#1B7069] px-7 font-semibold text-white hover:bg-[#165E58] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#1B7069]/30">Request early access</a>
              <Link to="/login" className="inline-flex h-12 items-center rounded-full px-5 font-semibold text-[#16302B] hover:bg-[#16302B]/5 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#1B7069]/30">Log in</Link>
            </div>
          </div>
          <WeekBoard />
        </section>

        <section id="how-it-works" className="scroll-mt-20 border-t border-[#16302B]/10 bg-white">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-24">
            <h2 className="max-w-2xl font-display text-3xl font-bold tracking-[-0.02em] sm:text-[2.6rem] sm:leading-[1.08]">How a month comes together</h2>
            <ol className="mt-12 space-y-16 lg:space-y-24">
              {STEPS.map((s, i) => (
                <li key={s.title} className={cn('flex flex-col items-center gap-8 lg:flex-row lg:gap-20', i % 2 && 'lg:flex-row-reverse')}>
                  <div className="max-w-md lg:flex-1">
                    <span className="font-display text-5xl font-extrabold text-[#1B7069]/25" aria-hidden="true">{i + 1}</span>
                    <h3 className="mt-1 font-display text-2xl font-bold tracking-[-0.01em] sm:text-3xl"><span className="sr-only">Step {i + 1}: </span>{s.title}</h3>
                    <p className="mt-3 text-[1.05rem] leading-relaxed text-slate-600">{s.body}</p>
                  </div>
                  <div className="flex justify-center lg:flex-1"><Phone src={s.img} alt={s.alt} /></div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="features" className="scroll-mt-20 bg-[#E3EBDA]">
          <div className="mx-auto grid max-w-6xl gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[1fr_auto] lg:items-center lg:gap-20 lg:py-24">
            <div>
              <h2 className="max-w-xl font-display text-3xl font-bold tracking-[-0.02em] sm:text-[2.6rem] sm:leading-[1.08]">Built for working across clients</h2>
              <dl className="mt-10 grid gap-x-12 gap-y-8 sm:grid-cols-2">
                {EXTRAS.map(({ icon: Icon, title, body }) => (
                  <div key={title} className="flex gap-3.5">
                    <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#1B7069]" aria-hidden="true" />
                    <div>
                      <dt className="font-semibold">{title}</dt>
                      <dd className="mt-1 leading-relaxed text-slate-700">{body}</dd>
                    </div>
                  </div>
                ))}
              </dl>
            </div>
            <div className="flex justify-center">
              <Phone src="/landing/notifs.webp" alt="Notifications from every client in one list" />
            </div>
          </div>
        </section>

        <section className="bg-white">
          <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-baseline sm:gap-8">
              <h2 className="font-display text-2xl font-bold">Pricing</h2>
              <p className="max-w-2xl text-[1.05rem] leading-relaxed text-slate-600">
                Plans will be priced by how many clients you manage, and every plan includes every feature. Prices are coming soon.
              </p>
            </div>
          </div>
        </section>

        <section id="early-access" className="scroll-mt-16 bg-[#16302B]">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:py-24">
            <div>
              <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-white sm:text-[2.6rem] sm:leading-[1.08]">Get early access</h2>
              <p className="mt-4 max-w-md text-lg leading-relaxed text-white/75">
                {APP_NAME} is in private beta. Tell us a little about your work and we&apos;ll send you an invite.
              </p>
              <p className="mt-6 text-white/75">Already have an account? <Link to="/login" className="font-semibold text-white underline underline-offset-4">Log in</Link></p>
            </div>
            <EarlyAccess />
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
