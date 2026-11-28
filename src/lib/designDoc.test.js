// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { applyEdits, hasEdits, nudge, originFor, previewHtml, roleName } from './designDoc';

const html = '<!DOCTYPE html><html><head></head><body><img data-role="logo" src="{{LOGO}}"><h1 data-role="headline" data-edit="text">TAKE THE <span>BITE</span></h1><p data-role="body" data-edit="text">Fold it.</p></body></html>';

describe('design edits', () => {
  it('changes words, size, color and font, keeping placeholders', () => {
    const out = applyEdits(html, { 1: { text: 'TAKE A\nBITE', scale: 1.2, origin: 'bottom left', color: '#FFFFFF', font: 'Bebas Neue' } });
    expect(out).toContain('TAKE A<br>BITE');
    expect(out).toContain('scale: 1.2');
    expect(out).toContain('transform-origin: bottom left');
    expect(out).toMatch(/font-family: (&quot;|')Bebas Neue(&quot;|'), sans-serif/);
    expect(out).toContain('{{LOGO}}');
    expect(out.startsWith('<!DOCTYPE html>')).toBe(true);
  });
  it('escapes typed text', () => {
    expect(applyEdits(html, { 2: { text: '<script>x</script>' } })).toContain('&lt;script&gt;');
  });
  it('fills the preview without scripts', () => {
    const out = previewHtml(html.replace('</body>', '<script>alert(1)</script></body>'), { logo: 'u/a/c/b/l.png', fonts: [{ family: 'Gotham', source: 'upload', files: [{ key: 'u/a/c/b/g.woff2', weight: 700, style: 'normal', format: 'woff2' }] }] });
    expect(out).toContain('/media/u/a/c/b/l.png');
    expect(out).toContain("font-family:'Gotham'");
    expect(out).not.toContain('<script>');
  });
  it('grows from the nearest edge', () => {
    expect(originFor({ x: 80, y: 1100, w: 400, h: 120 })).toBe('bottom left');
    expect(originFor({ x: 800, y: 80, w: 200, h: 80 })).toBe('top right');
    expect(originFor({ x: 90, y: 820, w: 860, h: 120 })).toBe('bottom left');
    expect(originFor({ x: 340, y: 600, w: 400, h: 80 })).toBe('top center');
  });
  it('names roles and spots changes', () => {
    expect(roleName('cta')).toBe('Button / call to action');
    expect(roleName('price_tag')).toBe('Price tag');
    expect(hasEdits({}, 'a', 'a')).toBe(false);
    expect(hasEdits({ 1: { text: 'x' } }, 'a', 'a')).toBe(true);
    expect(hasEdits({}, 'b', 'a')).toBe(true);
  });
});

describe('moving things', () => {
  it('nudges in canvas pixels and writes a translate', () => {
    let e = nudge({}, 'up'); e = nudge(e, 'up'); e = nudge(e, 'right', 50);
    expect(e).toEqual({ dx: 50, dy: -20 });
    expect(applyEdits(html, { 0: e })).toContain('translate: 50px -20px');
  });
});
