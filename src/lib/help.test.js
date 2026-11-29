import { describe, expect, it } from 'vitest';
import { anchor, ARTICLES, articleBySlug, parseArticle, searchArticles } from './help';

describe('help articles', () => {
  it('reads title, slug and summary', () => {
    const a = parseArticle('../content/help/03-the-thing.md', '# The thing\n\nWhat it does.\n\n## More\n\nText');
    expect(a).toMatchObject({ slug: 'the-thing', title: 'The thing', summary: 'What it does.' });
  });
  it('loads every article in order, with unique slugs and working internal links', () => {
    expect(ARTICLES[0].slug).toBe('getting-started');
    expect(new Set(ARTICLES.map((a) => a.slug)).size).toBe(ARTICLES.length);
    for (const a of ARTICLES) {
      for (const [, slug, hash] of a.body.matchAll(/\]\(\/help\/([a-z0-9-]+)(?:#([a-z0-9-]+))?\)/g)) {
        const target = articleBySlug(slug);
        expect(target, `${a.slug} links to ${slug}`).toBeTruthy();
        if (hash) expect(target.body.split('\n').some((l) => /^#{2,3} /.test(l) && anchor(l.replace(/^#+ /, '')) === hash), `${a.slug} → ${slug}#${hash}`).toBe(true);
      }
    }
  });
  it('searches', () => {
    expect(searchArticles('tiktok').length).toBeGreaterThan(0);
    expect(searchArticles('zzzz nothing')).toEqual([]);
  });
});
