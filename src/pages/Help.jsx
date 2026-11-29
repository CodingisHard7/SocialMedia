/**
 * Help (/help and /help/<article>): public guides, readable signed in or not.
 * Articles are Markdown files in src/content/help.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { APP_NAME } from '@/lib/app';
import { ARTICLES, articleBySlug, searchArticles } from '@/lib/help';
import { cn } from '@/lib/utils';
import Markdown from '@/components/site/Markdown';
import { SiteFooter, SiteHeader, useDisplayFont } from '@/components/site/SiteChrome';
import NotFound from '@/pages/NotFound';

function ArticleList({ current }) {
  return (
    <nav aria-label="Help articles">
      <ul className="space-y-0.5">
        {ARTICLES.map((a) => (
          <li key={a.slug}>
            <Link to={`/help/${a.slug}`} aria-current={current === a.slug ? 'page' : undefined}
              className={cn('flex min-h-11 items-center rounded-lg px-3 text-[15px]', current === a.slug ? 'bg-[#1B7069]/10 font-semibold text-[#16302B]' : 'text-slate-600 hover:bg-[#16302B]/5 hover:text-[#16302B]')}>
              {a.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Index() {
  const [q, setQ] = useState('');
  const found = useMemo(() => searchArticles(q), [q]);
  return (
    <div className="mx-auto max-w-3xl px-5 py-12 sm:px-8 lg:py-16">
      <h1 className="font-display text-4xl font-extrabold tracking-[-0.03em] sm:text-5xl">Help</h1>
      <p className="mt-3 text-lg text-slate-600">How to plan, design, get approval and post with {APP_NAME}.</p>
      <label className="relative mt-8 block">
        <span className="sr-only">Search help</span>
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search help"
          className="h-12 w-full rounded-full border border-[#16302B]/15 bg-white pl-12 pr-4 text-base focus:outline-none focus-visible:ring-4 focus-visible:ring-[#1B7069]/25" />
      </label>
      <ul className="mt-8 divide-y divide-[#16302B]/10 border-y border-[#16302B]/10">
        {found.map((a) => (
          <li key={a.slug}>
            <Link to={`/help/${a.slug}`} className="group flex items-center gap-4 py-4">
              <span className="min-w-0 flex-1">
                <span className="block font-display text-lg font-bold text-[#16302B] group-hover:text-[#1B7069]">{a.title}</span>
                {a.summary && <span className="mt-0.5 line-clamp-2 block text-slate-600">{a.summary}</span>}
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
            </Link>
          </li>
        ))}
        {!found.length && <li className="py-6 text-slate-600">Nothing matches “{q}”. Try another word, or browse the list without searching.</li>}
      </ul>
    </div>
  );
}

function Article({ article }) {
  const { hash } = useLocation();
  const at = ARTICLES.indexOf(article);
  const next = ARTICLES[at + 1];
  useEffect(() => {
    if (hash) setTimeout(() => document.querySelector(hash)?.scrollIntoView(), 50); else window.scrollTo(0, 0);
  }, [article.slug, hash]);
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[240px_1fr] lg:py-14">
      <aside className="hidden lg:block">
        <div className="sticky top-24"><ArticleList current={article.slug} /></div>
      </aside>
      <article className="min-w-0 max-w-[42rem]">
        <Link to="/help" className="-ml-1 inline-flex h-11 items-center gap-1 text-sm font-medium text-slate-600 hover:text-[#16302B]"><ChevronLeft className="h-4 w-4" aria-hidden="true" />All help</Link>
        <h1 className="mt-2 font-display text-4xl font-extrabold tracking-[-0.03em]">{article.title}</h1>
        <div className="mt-6"><Markdown source={article.body} /></div>
        {next && (
          <Link to={`/help/${next.slug}`} className="mt-12 flex items-center justify-between gap-4 rounded-2xl border border-[#16302B]/15 bg-white p-4 hover:border-[#1B7069]">
            <span><span className="block text-sm text-slate-500">Next</span><span className="font-display text-lg font-bold">{next.title}</span></span>
            <ChevronRight className="h-5 w-5 text-slate-400" aria-hidden="true" />
          </Link>
        )}
      </article>
    </div>
  );
}

export default function Help() {
  useDisplayFont();
  const { slug } = useParams();
  const article = slug ? articleBySlug(slug) : null;
  useEffect(() => { document.title = article ? `${article.title} · ${APP_NAME} help` : `${APP_NAME} help`; }, [article]);
  if (slug && !article) return <NotFound />;
  return (
    <div className="min-h-[100dvh] bg-[#F7F7F5] text-[#16302B]">
      <SiteHeader />
      <main>{article ? <Article article={article} /> : <Index />}</main>
      <SiteFooter />
    </div>
  );
}
