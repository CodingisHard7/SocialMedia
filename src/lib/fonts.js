/**
 * Brand fonts (pure, tested; shared by the app and the design worker).
 * A brand font: { family, role: 'headline' | 'body' | 'accent', source: 'google' | 'upload',
 *                 files?: [{ key, weight, style, format }] }   (files only for uploads)
 */
export const FONT_ROLES = [['headline', 'Headlines'], ['body', 'Body text'], ['accent', 'Accent']];
export const ROLE_LABEL = Object.fromEntries(FONT_ROLES);
export const FONT_EXT_TYPES = { woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf' };
export const MAX_BRAND_FONTS = 6;

/** Popular Google Fonts, for the picker and for spotting font names in a style guide. Any other Google font can be typed in. */
export const GOOGLE_FONTS = ['Roboto', 'Open Sans', 'Lato', 'Montserrat', 'Poppins', 'Inter', 'Raleway', 'Oswald', 'Nunito', 'Nunito Sans',
  'Playfair Display', 'Merriweather', 'Lora', 'PT Sans', 'PT Serif', 'Source Sans 3', 'Work Sans', 'Rubik', 'Mulish', 'Quicksand',
  'Barlow', 'Barlow Condensed', 'DM Sans', 'DM Serif Display', 'Manrope', 'Karla', 'Libre Baskerville', 'Libre Franklin',
  'Josefin Sans', 'Bebas Neue', 'Anton', 'Archivo', 'Cormorant Garamond', 'EB Garamond', 'Crimson Text', 'Fira Sans', 'Heebo',
  'IBM Plex Sans', 'IBM Plex Serif', 'Jost', 'Kanit', 'Outfit', 'Plus Jakarta Sans', 'Sora', 'Space Grotesk', 'Urbanist',
  'Figtree', 'Lexend', 'Cabin', 'Bitter', 'Arvo', 'Abril Fatface', 'Pacifico', 'Dancing Script', 'Great Vibes', 'Caveat',
  'Satisfy', 'Righteous', 'Alfa Slab One', 'Zilla Slab', 'Roboto Slab', 'Roboto Condensed', 'Noto Sans', 'Noto Serif',
  'Titillium Web', 'Exo 2', 'Prompt', 'Hind', 'Assistant', 'Red Hat Display', 'Syne', 'Fraunces', 'Instrument Serif', 'Archivo Black',
  'Lobster', 'Permanent Marker', 'Shadows Into Light', 'Amatic SC', 'Comfortaa', 'Varela Round', 'Questrial', 'Teko', 'Fjalla One',
  'Yanone Kaffeesatz', 'Spectral', 'Domine', 'Old Standard TT', 'Playfair Display SC', 'Cinzel', 'Marcellus', 'Josefin Slab'].sort();

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const cleanFamily = (v) => str(v, 60).replace(/[^\p{L}\p{N} '-]/gu, '').replace(/\s+/g, ' ').trim();

export function normalizeFonts(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).map((f) => {
    const family = cleanFamily(f?.family);
    const source = f?.source === 'upload' ? 'upload' : 'google';
    const role = FONT_ROLES.some(([r]) => r === f?.role) ? f.role : 'body';
    const files = source === 'upload' ? (Array.isArray(f.files) ? f.files : []).map((x) => ({
      key: str(x?.key, 300), weight: Math.min(900, Math.max(100, Math.round((Number(x?.weight) || 400) / 100) * 100)),
      style: x?.style === 'italic' ? 'italic' : 'normal', format: Object.keys(FONT_EXT_TYPES).includes(x?.format) ? x.format : 'woff2',
    })).filter((x) => x.key).slice(0, 8) : undefined;
    return { family, role, source, ...(files ? { files } : {}) };
  }).filter((f) => f.family && (f.source === 'google' || f.files.length) && !seen.has(f.family.toLowerCase()) && seen.add(f.family.toLowerCase()))
    .slice(0, MAX_BRAND_FONTS);
}

const WEIGHT_WORDS = [[/thin|hairline/i, 100], [/extra ?light|ultra ?light/i, 200], [/light/i, 300], [/medium/i, 500], [/semi ?bold|demi ?bold/i, 600],
  [/extra ?bold|ultra ?bold/i, 800], [/black|heavy/i, 900], [/bold/i, 700]];

/** "Gotham-BoldItalic.woff2" → { family: 'Gotham', weight: 700, style: 'italic', format: 'woff2' } */
export function fontFromFileName(name) {
  const m = String(name || '').match(/^(.*)\.(woff2|woff|ttf|otf)$/i);
  if (!m) return null;
  const base = m[1].replace(/[_]+/g, ' ');
  const style = /italic|oblique/i.test(base) ? 'italic' : 'normal';
  const weight = (WEIGHT_WORDS.find(([re]) => re.test(base.replace(/italic|oblique/ig, ''))) || [null, 400])[1];
  const family = cleanFamily(base
    .replace(/[-\s]?(thin|hairline|extra ?light|ultra ?light|light|regular|book|normal|medium|semi ?bold|demi ?bold|extra ?bold|ultra ?bold|bold|black|heavy|italic|oblique|variable|vf|webfont)+$/ig, '')
    .replace(/[-\s]?(thin|hairline|extra ?light|ultra ?light|light|regular|book|normal|medium|semi ?bold|demi ?bold|extra ?bold|ultra ?bold|bold|black|heavy|italic|oblique)$/ig, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2').replace(/-/g, ' ')) || 'Brand Font';
  return { family, weight, style, format: m[2].toLowerCase() };
}

/** Google Fonts stylesheet address for a family. */
export const googleFontCss = (family, text) => `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}:wght@400;700&display=swap${text ? `&text=${encodeURIComponent(text)}` : ''}`;

/** One line for the AI: which font does which job. */
export function fontRolesText(fonts) {
  const by = (role) => fonts.filter((f) => f.role === role).map((f) => `'${f.family}'`);
  return [['headline', 'headlines'], ['body', 'body text'], ['accent', 'small accents (kicker, script touches)']]
    .filter(([r]) => by(r).length).map(([r, label]) => `${label} in ${by(r).join(' or ')}`).join('; ');
}

/** Did the fonts change in a way the style guide cares about (which fonts, which job)? */
export const fontsSignature = (fonts) => JSON.stringify((fonts || []).map((f) => [String(f.family).toLowerCase(), f.role, f.source]).sort());
