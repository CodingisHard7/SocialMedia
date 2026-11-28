import { describe, expect, it } from 'vitest';
import { better, buildDocument, designFonts, fontFaceCss, extractHtml, extractJson, fillPlaceholders, layoutFor, layoutProblems, rationaleOf, safeHtml } from './shape.js';

describe('design helpers', () => {
  it('reads JSON and HTML from model replies', () => {
    expect(extractJson('Sure:\n```json\n{"score": 8, "issues": [],}\n```')).toEqual({ score: 8, issues: [] });
    expect(extractHtml('Bold split.\n```html\n<html></html>\n```')).toBe('<html></html>');
    expect(() => extractHtml('nothing')).toThrow();
    expect(rationaleOf('**Rationale:** Bold split layout.\n```html')).toBe('Bold split layout.');
  });
  it('fills placeholders and strips unsafe parts', () => {
    expect(fillPlaceholders('<img src="{{PHOTO}}"><img src="{{LOGO}}">', { PHOTO: 'a.jpg' })).toBe('<img src="a.jpg"><img src="{{LOGO}}">');
    const out = safeHtml('<script>x()</script><div onclick="x()"><link rel="stylesheet" href="http://x"><a href="javascript:x">y</a></div>');
    expect(out).not.toMatch(/script|onclick|<link|javascript:/i);
  });
  it('adds fonts to the document head', () => {
    const doc = buildDocument('<html><head></head><body>{{PHOTO}}</body></html>', { PHOTO: 'p' }, ['Inter', 'bad<font>']);
    expect(doc).toContain('family=Inter');
    expect(doc).not.toContain('bad');
    expect(doc).toContain('<body>p</body>');
  });
  it('finds layout problems', () => {
    const p = layoutProblems([{ role: 'headline', x: 100, y: 100, w: 800, h: 200 }, { role: 'logo', x: 800, y: 250, w: 200, h: 100 }, { role: 'cta', x: 1000, y: 1300, w: 200, h: 100 }]);
    expect(p).toContain('headline overlaps logo');
    expect(p).toContain('cta leaves the canvas');
  });
  it('picks fonts and layouts', () => {
    expect(designFonts([], '## Typography\nHeadlines in Bebas Neue, body in open sans.').families.slice(0, 2)).toEqual(['Bebas Neue', 'Open Sans']);
    const brand = designFonts([{ family: 'Gotham', source: 'upload', role: 'headline', files: [{ key: 'k', weight: 700 }] }, { family: 'Inter', source: 'google', role: 'body' }], 'Use Lato');
    expect(brand.families).toEqual(['Gotham', 'Inter', 'Montserrat']);
    expect(brand.google).toEqual(['Inter', 'Montserrat']);
    expect(brand.roles).toBe("headlines in 'Gotham'; body text in 'Inter'");
    expect(layoutFor(0)).not.toBe(layoutFor(1));
    expect(layoutFor(4)).toBe(layoutFor(0));
    expect(better({ score: 7 }, { score: 6 }).score).toBe(7);
    expect(better(null, { score: 6 }).score).toBe(6);
  });
});

import { parseEdit, seriousProblems } from './shape.js';
describe('chat edits', () => {
  it('splits the reply, html and photo prompt', () => {
    const out = parseEdit('Made the logo smaller.\n```html\n<html></html>\n```\n```photo\nA chef folding a slice\n```');
    expect(out).toEqual({ reply: 'Made the logo smaller.', html: '<html></html>', photo: 'A chef folding a slice' });
    expect(parseEdit('That color is off-brand; try the brand red instead.').html).toBe('');
  });
  it('only auto-fixes collisions and clipping', () => {
    expect(seriousProblems(['logo overlaps headline', 'cta is inside the outer 76px safe margin', 'body leaves the canvas'])).toEqual(['logo overlaps headline', 'body leaves the canvas']);
  });
});

describe('uploaded fonts', () => {
  it('inlines font files as @font-face rules', () => {
    const css = fontFaceCss([{ family: 'Gotham', weight: 700, style: 'normal', format: 'otf', mime: 'font/otf', data: 'AAA' }]);
    expect(css).toContain("font-family:'Gotham'");
    expect(css).toContain("format('opentype')");
    expect(buildDocument('<html><head></head><body></body></html>', {}, ['Inter'], css)).toContain('@font-face');
  });
});

describe('photoFraming', () => {
  it('is empty for AI photos', async () => {
    const { photoFraming } = await import('./shape.js');
    expect(photoFraming({ own: false })).toBe('');
  });
  it('tells the designer the shape of the client photo', async () => {
    const { photoFraming } = await import('./shape.js');
    const t = photoFraming({ own: true, width: 4000, height: 3000 });
    expect(t).toContain('landscape');
    expect(t).toContain('data-photo');
  });
});
