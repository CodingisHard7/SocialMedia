/**
 * The Edit tab works on a design's HTML in the browser: a live preview, and hand edits
 * (words, size, color, font) applied to the saved HTML. Placeholders {{PHOTO}} and {{LOGO}}
 * stay in the HTML that is saved; only the preview fills them in.
 */
import { googleFontCss } from './fonts';
import { mediaUrl } from './media';

export const CANVAS = { W: 1080, H: 1350 };
const FORMAT = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };

/** Fonts for the preview: Google stylesheets, and the client's uploaded files from storage. */
export function fontHead(fonts = []) {
  const google = fonts.filter((f) => f.source !== 'upload').map((f) => `<link rel="stylesheet" href="${googleFontCss(f.family).replace('wght@400;700', 'wght@400;500;600;700;800;900')}">`);
  const faces = fonts.filter((f) => f.source === 'upload').flatMap((f) => (f.files || []).map((x) =>
    `@font-face{font-family:'${f.family.replace(/'/g, '')}';src:url(${mediaUrl(x.key)}) format('${FORMAT[x.format] || 'woff2'}');font-weight:${x.weight};font-style:${x.style}}`));
  const defaults = ['Montserrat', 'Inter'].map((f) => `<link rel="stylesheet" href="${googleFontCss(f).replace('wght@400;700', 'wght@400;500;600;700;800;900')}">`);
  return `${[...google, ...defaults].join('')}<style>${faces.join('')}html,body{margin:0;padding:0}</style>`;
}

const strip = (html) => String(html || '')
  .replace(/<script[\s\S]*?<\/script>/gi, '')
  .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');

/** The HTML for the preview iframe. */
export function previewHtml(html, { photo, logo, fonts }) {
  const filled = strip(html).split('{{PHOTO}}').join(photo ? mediaUrl(photo) : '').split('{{LOGO}}').join(logo ? mediaUrl(logo) : '');
  const head = fontHead(fonts);
  return /<head[^>]*>/i.test(filled) ? filled.replace(/<head[^>]*>/i, (m) => `${m}${head}`) : `<!doctype html><html><head>${head}</head><body>${filled}</body></html>`;
}

const escapeHtml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Apply hand edits to the saved HTML. Elements are matched by their order among [data-role] elements.
 * edits: { [index]: { text?, scale?, color?, font?, origin?, dx?, dy? } }   (dx/dy: canvas pixels)
 */
export function applyEdits(html, edits = {}, parse = (h) => new DOMParser().parseFromString(h, 'text/html')) {
  const doc = parse(String(html || ''));
  const els = [...doc.querySelectorAll('[data-role]')];
  for (const [i, e] of Object.entries(edits)) {
    const el = els[Number(i)];
    if (!el || !e) continue;
    if (typeof e.text === 'string') el.innerHTML = escapeHtml(e.text).replace(/\n/g, '<br>');
    if (e.scale && e.scale !== 1) { el.style.setProperty('scale', String(Math.round(e.scale * 100) / 100)); el.style.setProperty('transform-origin', e.origin || 'top left'); }
    else if (e.scale === 1) el.style.removeProperty('scale');
    if (e.dx || e.dy) el.style.setProperty('translate', `${Math.round(e.dx || 0)}px ${Math.round(e.dy || 0)}px`);
    if (e.color) el.style.setProperty('color', e.color);
    if (e.font) el.style.setProperty('font-family', `'${e.font.replace(/'/g, '')}', sans-serif`);
  }
  const out = doc.documentElement.outerHTML;
  return /^<!doctype/i.test(String(html).trim()) ? `<!DOCTYPE html>\n${out}` : out;
}

/** Where to grow from when resizing: the corner/edge the element sits closest to, so it stays in place. */
export function originFor(rect, { W, H } = CANVAS) {
  const cy = rect.y + rect.h / 2;
  // Text that starts near the left margin grows to the right; things against the right edge grow left.
  const h = rect.x <= W * 0.15 ? 'left' : rect.x + rect.w >= W * 0.85 ? 'right' : 'center';
  const v = cy < H / 2 ? 'top' : 'bottom';
  return `${v} ${h}`;
}

export const ROLE_NAMES = { headline: 'Headline', body: 'Body text', cta: 'Button / call to action', logo: 'Logo', kicker: 'Small heading', list: 'List', subhead: 'Subheading', tagline: 'Tagline' };
export const roleName = (role) => ROLE_NAMES[role] || (role ? role.charAt(0).toUpperCase() + role.slice(1).replace(/[-_]/g, ' ') : 'Element');
export const hasEdits = (edits, photo, startPhoto) => Object.values(edits).some((e) => e && Object.keys(e).length) || (photo && photo !== startPhoto);

export const NUDGE = 10; // canvas pixels per tap (about 1% of the width)
/** Move by one nudge, kept on the canvas. */
export function nudge(e = {}, dir, step = NUDGE) {
  const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir] || [0, 0];
  const clamp = (v, max) => Math.max(-max, Math.min(max, v));
  return { dx: clamp((e.dx || 0) + d[0] * step, CANVAS.W), dy: clamp((e.dy || 0) + d[1] * step, CANVAS.H) };
}
