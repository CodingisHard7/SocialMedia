/** A client's brand basics (pure, tested). */
import { normalizeFonts } from './fonts';
const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const HEX = /^#[0-9A-Fa-f]{6}$/;

export const BRAND_DEFAULTS = Object.freeze({
  colors: [],          // [{ name, hex }]
  logo: null,          // { key, mime, name }
  fonts: [],           // see src/lib/fonts.js
  voice: '',
  positioning: '',
  pillars: [],         // ['Education', ...]
  compliance: '',
});

export function normalizeBrand(input = {}) {
  const i = input && typeof input === 'object' ? input : {};
  return {
    colors: (Array.isArray(i.colors) ? i.colors : [])
      .map((c) => ({ name: str(c?.name, 40), hex: str(c?.hex, 7).toUpperCase() }))
      .filter((c) => HEX.test(c.hex)).slice(0, 12),
    logo: i.logo?.key ? { key: str(i.logo.key, 300), mime: str(i.logo.mime, 60), name: str(i.logo.name, 120) } : null,
    fonts: normalizeFonts(i.fonts),
    voice: str(i.voice, 1500),
    positioning: str(i.positioning, 1500),
    pillars: [...new Set((Array.isArray(i.pillars) ? i.pillars : typeof i.pillars === 'string' ? i.pillars.split(/[\n,]/) : [])
      .map((p) => str(String(p), 60)).filter(Boolean))].slice(0, 12),
    compliance: str(i.compliance, 3000),
  };
}
