/**
 * Help articles: Markdown files in src/content/help, named "NN-slug.md" (NN sets the order).
 * The first line is the title (# …); the first paragraph is the summary.
 */
const files = import.meta.glob('../content/help/*.md', { query: '?raw', import: 'default', eager: true });

export function parseArticle(path, raw) {
  const name = path.split('/').pop().replace(/\.md$/, '');
  const slug = name.replace(/^\d+-/, '');
  const lines = raw.replace(/\r/g, '').split('\n');
  const title = (lines.find((l) => l.startsWith('# ')) || `# ${slug}`).slice(2).trim();
  const body = lines.slice(lines.findIndex((l) => l.startsWith('# ')) + 1).join('\n').trim();
  const summary = body.split(/\n\s*\n/)[0]?.startsWith('#') ? '' : (body.split(/\n\s*\n/)[0] || '').replace(/[*`]/g, '');
  return { slug, order: name, title, summary, body };
}

export const ARTICLES = Object.entries(files).map(([p, raw]) => parseArticle(p, raw)).sort((a, b) => a.order.localeCompare(b.order));
export const articleBySlug = (slug) => ARTICLES.find((a) => a.slug === slug) || null;

/** "Notify client" → "notify-client", for heading anchors. */
export const anchor = (text) => String(text).toLowerCase().replace(/\*\*/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Words to match a search against. */
export function searchArticles(q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return ARTICLES;
  return ARTICLES.filter((a) => {
    const hay = `${a.title} ${a.body}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
