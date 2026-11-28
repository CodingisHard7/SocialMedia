/**
 * Post design: prompts and pure helpers (tested). Ported from Mike's postDesign engine,
 * which was proven on real client feeds: an HTML/CSS layout from the client's style guide,
 * rendered, reviewed by an "art director" pass that sees the render plus measured layout
 * problems, and revised up to twice. The best-scoring round wins.
 */

import { fontRolesText, GOOGLE_FONTS } from '../../src/lib/fonts.js';

export const W = 1080;
export const H = 1350;
export const DEFAULT_FONTS = ['Montserrat', 'Inter', 'Playfair Display', 'Poppins', 'Oswald', 'Lora', 'DM Sans'];

/** "Try another" walks through these, so each new run looks different. */
export const LAYOUTS = [
  'The client\'s most common layout (the first one in "Layouts we use", if the style guide lists them).',
  'A different layout from the style guide than the most common one: mirror the composition or change the structure.',
  'Your strongest idea for this specific post that still clearly belongs in this client\'s feed: e.g. a textured or solid brand-color card, an oversized keyword, a split photo, or a short list.',
  'A clean, minimal layout: lots of breathing room, one strong headline, the photo as the hero.',
];
export const layoutFor = (attempt) => LAYOUTS[Math.abs(Number(attempt) || 0) % LAYOUTS.length];

/** JSON from a model reply: a ```json block or the outermost {…}; tolerant of // comments and trailing commas. */
export function extractJson(text) {
  const t = String(text || '');
  const m = t.match(/```json\s*([\s\S]*?)```/) || t.match(/(\{[\s\S]*\})/);
  const raw = m ? m[1] : t;
  try { return JSON.parse(raw); } catch {
    return JSON.parse(raw.replace(/^\s*\/\/.*$/gm, '').replace(/,\s*([\]}])/g, '$1'));
  }
}

/** The HTML document in a model reply. */
export function extractHtml(text) {
  const m = String(text || '').match(/```html\s*([\s\S]*?)```/);
  if (!m) throw new Error('The design model did not return a layout. Please try again.');
  return m[1].trim();
}

/** Text before the first code block: the designer's one-line rationale. */
export function rationaleOf(text) {
  return String(text || '').split('```')[0].replace(/\*\*/g, '').replace(/^rationale:\s*/i, '').trim().slice(0, 400);
}

/** Swap {{PLACEHOLDER}} tokens for real sources. */
export function fillPlaceholders(html, map) {
  return Object.entries(map).reduce((h, [k, v]) => (v ? h.split(`{{${k}}}`).join(v) : h), String(html));
}

/** Strip anything that could reach out of the page: scripts, handlers, frames, outside links. */
export function safeHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<(iframe|object|embed|base|meta)\b[^>]*>/gi, '')
    .replace(/<link\b[^>]*>/gi, '')
    .replace(/\s(on[a-z]+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

/** Google Fonts stylesheet links for the allowed families. */
export function fontLinks(families) {
  return [...new Set(families)].filter((f) => /^[A-Za-z0-9 ]{2,40}$/.test(f))
    .map((f) => `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;500;600;700;800;900&display=block">`)
    .join('');
}

/** The final document: safe model HTML, real images, fonts loaded first (Google links plus inlined brand fonts). */
export function buildDocument(html, map, families, faceCss = '') {
  const filled = fillPlaceholders(safeHtml(html), map);
  const head = `${fontLinks(families)}<style>${faceCss}html,body{margin:0;padding:0}</style>`;
  return /<head[^>]*>/i.test(filled) ? filled.replace(/<head[^>]*>/i, (m) => `${m}${head}`) : `<!doctype html><html><head>${head}</head><body>${filled}</body></html>`;
}

/** Layout problems from measured element boxes on a W×H canvas with a safe margin. */
export function layoutProblems(boxes = [], { width = W, height = H, margin = 0.07 } = {}) {
  const M = Math.round(width * margin);
  const problems = [];
  for (const b of boxes) {
    if (b.x < 0 || b.y < 0 || b.x + b.w > width || b.y + b.h > height) problems.push(`${b.role} leaves the canvas`);
    else if (b.x < M || b.x + b.w > width - M || b.y < M * 0.8 || b.y + b.h > height - M * 0.8) problems.push(`${b.role} is inside the outer ${M}px safe margin`);
  }
  const inside = (p, q) => p.x >= q.x - 2 && p.y >= q.y - 2 && p.x + p.w <= q.x + q.w + 2 && p.y + p.h <= q.y + q.h + 2;
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i]; const b = boxes[j];
    if (a.role === b.role || inside(a, b) || inside(b, a)) continue;
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ox > 4 && oy > 4) problems.push(`${a.role} overlaps ${b.role}`);
  }
  return problems;
}

/** Keep the best-scoring round. */
export function better(best, round) {
  return !best || (Number(round.score) || 0) > (Number(best.score) || 0) ? round : best;
}

export function designSystem({ fonts, roles = '' }) {
  return `You are a senior social media designer at a marketing agency. You design finished, publish-ready social graphics in HTML/CSS, judged by an art director who knows this client's feed.

Hard rules:
- One complete HTML document. Canvas exactly ${W}×${H} px: body{margin:0;width:${W}px;height:${H}px;overflow:hidden;position:relative}. Absolute positioning is fine.
- Fonts: only these families, already loaded (do not add font links): ${fonts.map((f) => `'${f}'`).join(', ')}.${roles ? `
- These are the client's brand fonts; use each for its job: ${roles}.` : ''}
- Images only from these placeholders, used literally: {{PHOTO}} (the photo for this post) and {{LOGO}} (the client's logo). Use <img> or CSS background-image with object-fit / background-size cover and a chosen focal position. Keep the logo at its natural aspect ratio; put it on a calm area or a small panel so it stays legible.
- No scripts, no external links, no other images.
- Safe margins: keep every text block, the logo and any button at least 80px from every edge of the canvas. Only the photo and background shapes may run to the edge.
- The logo gets its own reserved corner with at least 40px of clear space around it. No headline, kicker or other text may sit in the same corner or touch that clear space. Keep it modest: about 160–260px wide.
- Leave at least 32px between separate text blocks; nothing may overlap except text on top of the photo or a background shape.
- Every text block and the logo carry data-role: "headline", "body", "cta", "logo", "kicker", "list"… and every text element also carries data-edit="text".
- Follow the client's rules for text on the graphic. Never put prices, phone numbers or emoji on the graphic unless the style guide says the client does. Text must read on a phone: headline ≥ 64px, body ≥ 30px.
- Strong contrast for text, never colliding with the photo's subject, but keep the photo alive like the client's real posts: gradients only where text sits (up to ~85% black there), the rest of the photo at most ~25% darkened. A flat near-black frame is a failure.
Think like a designer: hierarchy, a grid, consistent margins, breathing room, one focal point.`;
}

/** How to frame the client's own photo (crop, zoom, position) instead of just filling the space. */
export function photoFraming(photo) {
  if (!photo?.own) return '';
  const size = photo.width && photo.height ? ` It is ${photo.width}×${photo.height} px (${photo.width > photo.height * 1.05 ? 'landscape' : photo.height > photo.width * 1.05 ? 'portrait' : 'square'}); the canvas is portrait ${W}×${H}.` : '';
  return `
PHOTO: this is the client's own photo, so frame it like a photo editor would.${size}
- Put it in <img src="{{PHOTO}}" data-photo> inside a box with overflow:hidden, object-fit: cover.
- Choose object-position so the main subject (the person, the dish, the product) is fully visible and sits away from the text.
- Zoom in when it helps (transform: scale(1.05–1.6) with a matching transform-origin) to cut clutter, empty edges or distractions. Never zoom so far that the photo looks soft.
- Never stretch, flip, recolor or add filters to it, and never crop through the subject (heads, hands, the food).`;
}

export function designBrief({ ctx, layout, hasRefs, photo = null }) {
  const c = ctx.client; const p = ctx.post;
  const website = String(c.website || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
  return `CLIENT: ${c.name}
WEBSITE for any call to action: ${website || '(none: leave out the website)'}
BRAND COLORS: ${(c.colors || []).map((x) => `${x.name || ''} ${x.hex}`.trim()).join(', ') || '(see style guide)'}
BRAND NOTES:
${c.brand_text || '(none)'}

CLIENT STYLE GUIDE:
${ctx.style.guide || '(No style guide yet. Design in a clean, professional style that suits the brand notes and colors.)'}
${ctx.rules.avoid ? `\nNEVER mention or claim: ${ctx.rules.avoid}` : ''}

${hasRefs ? 'The first images are the client\'s real recent posts: match this look and quality bar. ' : ''}The last image is the photo for this post ({{PHOTO}}).

POST
Type: ${p.post_type || '-'} · Topic: ${p.topic || '-'}
Working headline: ${p.headline || '-'}
Caption (published under the post, NOT on the graphic): ${String(p.caption || '-').slice(0, 1500)}
Art direction note: ${p.visual_notes || '-'}
${photoFraming(photo)}

YOUR TASK: ${layout} Use {{PHOTO}} as the main image. Write the on-graphic copy yourself (rewrite the headline if a punchier one fits the client's voice).
Return a one-line design rationale, then the HTML in a \`\`\`html block.`;
}

export const CRITIQUE_SYSTEM = 'You are the client\'s art director reviewing a designer\'s social graphic before it goes to the client. Be demanding and concrete.';

export function critiqueText({ ctx, problems, hasRefs, ownPhoto = false }) {
  return `The last image is the designer's render (${W}×${H}) for: "${ctx.post.topic || ctx.post.headline}". Measured layout problems (computed, treat as real): ${JSON.stringify(problems)}.

Judge it as a finished post${hasRefs ? ' in this client\'s feed (the first images)' : ' for this brand'}: readability at phone size, hierarchy, alignment and margins, text/photo collisions, contrast, whether the photo stays visible and alive, copy quality, anything clipped, missing images or broken placeholders, polish.
${ownPhoto ? 'The photo is the client\'s own and must stay: judge only how it is framed (is the subject fully visible, well placed and not cut off; is the crop or zoom too tight or too loose). Set "photo_ok" to true.' : 'Also judge the photo on its own, apart from the layout: is it a good, believable photo for this post and brand ("photo_ok")?'}
Return JSON only: {"score": 1-10, "issues": ["specific, actionable"], "verdict": "ship" | "revise", "photo_ok": true | false}. 9+ only if you would send it to the client as is.`;
}

export function reviseText({ review, problems, html }) {
  return `This is your current render (last image). The art director's review:
${JSON.stringify(review)}
Measured problems: ${JSON.stringify(problems)}

Fix every issue; keep what works. Overlaps and safe-margin problems are mandatory fixes: if something doesn't fit, make the text shorter or smaller rather than crowding. Current HTML:
\`\`\`html
${html}
\`\`\`
Return one line on what you changed, then the full revised HTML in a \`\`\`html block.`;
}

export const PHOTO_PROMPT_SYSTEM = 'You write prompts for a photorealistic image model. B-roll photography only: never any text, signs with words, logos, brand names, watermarks or readable license plates.';

export function photoPromptText(ctx) {
  const photo = (String(ctx.style.guide).match(/##\s*Photography[\s\S]*?(?=\n##\s|$)/i) || [''])[0].slice(0, 1500);
  const p = ctx.post;
  return `Client: ${ctx.client.name}.
What they do: ${String(ctx.client.brand_text || '').slice(0, 800) || '(see post)'}
Their photo style: ${photo || 'real, professional photography of their work and setting.'}
Post: ${p.headline || ''} - ${p.topic || ''}. ${String(p.caption || '').slice(0, 500)}
Art direction: ${p.visual_notes || ''}

Write ONE b-roll photo prompt for a 2:3 portrait image a designer will put a headline over: a calmer, darker area lower-left for text; subject upper or right. Realistic light; people only as workers or customers whose faces aren't the focus. Return JSON {"prompt":"..."}.`;
}

export const GUIDE_SYSTEM = 'You are a senior social media art director. Be precise and concrete.';

export function guideText({ name, brandText, refCount, site, fontsText = '' }) {
  const sources = [
    refCount ? `The first ${refCount} image${refCount === 1 ? ' is' : 's are'} the client's recent social posts, newest first.` : '',
    site ? `The ${refCount ? 'last' : ''} image is a screenshot of the client's website (${site.url}). Fonts found on the site: ${site.fonts.join(', ') || 'unknown'}. Colors found on the site: ${site.colors.join(', ') || 'unknown'}.` : '',
  ].filter(Boolean).join(' ');
  return `Client: ${name}.
${brandText ? `Brand notes:\n${brandText}\n` : ''}${fontsText ? `The client's brand fonts (use these names in Typography): ${fontsText}.\n` : ''}
${sources}

Write the style guide a new designer would need to make social posts that look like they came from this client's team.${refCount ? '' : ' There are no past posts yet, so translate the website\'s look into social posts: same colors, type character, photo style and tone.'}

Write it in plain Markdown with these sections (use ## headings), concrete and measurable (proportions as % of the canvas, colors as hex, font character, sizes):
## Format
## Layouts we use  (3–6 layouts for 1080×1350 posts, most fitting first, each with where the photo, headline, body, logo and button sit)
## Typography  (name Google Fonts that match the client's type)
## Color
## Photography
## Logo
## Call to action / buttons
## Text on the graphic  (headline length, body length, tone, what never goes on the graphic)
## Do
## Don't

No preamble, no closing remarks.`;
}

/**
 * Fonts a design may use: the client's brand fonts first, then any Google Fonts the style guide names,
 * then safe defaults. Returns { families, google, uploads, roles } — uploads are embedded from storage.
 */
export function designFonts(brandFonts = [], guide = '') {
  const brand = (brandFonts || []).map((f) => (typeof f === 'string' ? { family: f, source: 'google', role: 'body' } : f)).filter((f) => f?.family);
  const named = GOOGLE_FONTS.filter((f) => new RegExp(`\\b${f.replace(/ /g, '\\s+')}\\b`, 'i').test(String(guide)));
  const uploads = brand.filter((f) => f.source === 'upload' && f.files?.length);
  const google = [...new Set([...brand.filter((f) => f.source !== 'upload').map((f) => f.family), ...(brand.length ? [] : named), ...DEFAULT_FONTS.slice(0, brand.length ? 2 : 7)])]
    .filter((f) => !uploads.some((u) => u.family.toLowerCase() === f.toLowerCase()));
  return { families: [...uploads.map((f) => f.family), ...google].slice(0, 12), google: google.slice(0, 10), uploads, roles: fontRolesText(brand) };
}

/** @font-face rules for uploaded brand fonts, with the files inlined (the render can't reach our storage). */
export function fontFaceCss(faces) {
  return faces.map((f) => `@font-face{font-family:'${f.family.replace(/'/g, '')}';src:url(data:${f.mime};base64,${f.data}) format('${({ woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' })[f.format] || 'woff2'}');font-weight:${f.weight};font-style:${f.style};font-display:block}`).join('');
}

/* ---------- Chat edits: one design, one change ---------- */

export const EDIT_SYSTEM = `You are the senior designer who made this social graphic. The social media manager asks for a change by chat; you make exactly that change and keep everything else as it is.
- The graphic is an HTML/CSS document, canvas ${W}×${H}px, rendered to an image. You see the current render and its HTML.
- Keep the same rules as before: fonts only from the allowed list; images only {{PHOTO}} and {{LOGO}}; no scripts or external links; text and logo at least 80px from the edges; the logo in its own clear corner; nothing overlapping except text on the photo or a shape; data-role and data-edit attributes kept.
- Follow the client's brand and style guide. If a request would break the brand (off-brand colors, fonts not allowed, claims the client must never make), don't do it: explain briefly and suggest an on-brand alternative instead of changing the design.
- If the request is unclear, make the most sensible small change and say what you did.
- If the user asks for a different photo, describe the new photo in a \`\`\`photo block (a b-roll prompt: no text, logos or watermarks) and keep {{PHOTO}} in the HTML.
Answer format: one or two friendly sentences for the user saying what you changed (plain words, no code talk), then the full updated HTML in a \`\`\`html block. If you changed nothing, give only the sentences.`;

export function editText({ ctx, fonts }) {
  const c = ctx.client; const p = ctx.post; const e = ctx.edit;
  const history = (e.history || []).map((h) => `User: ${h.instruction}\nYou: ${h.reply}`).join('\n');
  return `CLIENT: ${c.name}
BRAND COLORS: ${(c.colors || []).map((x) => `${x.name || ''} ${x.hex}`.trim()).join(', ') || '(see style guide)'}
BRAND NOTES:
${c.brand_text || '(none)'}
ALLOWED FONTS: ${fonts.families.join(', ')}${fonts.roles ? `\nBRAND FONT ROLES: ${fonts.roles}` : ''}
STYLE GUIDE:
${String(ctx.style.guide || '(none)').slice(0, 6000)}
${ctx.rules.avoid ? `NEVER mention or claim: ${ctx.rules.avoid}\n` : ''}
POST: ${p.topic || p.headline || ''}
Caption (published under the post, not on the graphic): ${String(p.caption || '').slice(0, 800)}
${history ? `\nEARLIER IN THIS CHAT:\n${history}\n` : ''}
The image above is the current render. Current HTML:
\`\`\`html
${e.parent_html}
\`\`\`

THE USER ASKS: ${e.instruction}`;
}

/** The reply text and optional new-photo prompt from an edit answer. */
export function parseEdit(text) {
  const t = String(text || '');
  const reply = t.split('```')[0].replace(/\*\*/g, '').trim().slice(0, 1500);
  const html = (t.match(/```html\s*([\s\S]*?)```/) || [])[1]?.trim() || '';
  const photo = (t.match(/```photo\s*([\s\S]*?)```/) || [])[1]?.trim().slice(0, 2000) || '';
  return { reply, html, photo };
}

export function fixText({ problems, html }) {
  return `After your change, these layout problems were measured on the render (last image): ${JSON.stringify(problems)}.
Fix only these, keep the requested change and everything else. Shorten or shrink text if something doesn't fit.
\`\`\`html
${html}
\`\`\`
Return one line on what you fixed, then the full HTML in a \`\`\`html block.`;
}

/** Problems worth an automatic fix after an edit: things colliding or falling off the canvas. */
export const seriousProblems = (problems) => problems.filter((p) => p.includes('overlaps') || p.includes('leaves the canvas'));
