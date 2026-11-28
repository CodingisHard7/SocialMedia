/**
 * The design workflow (Cloudflare Workflows): each step is saved, so a long design run
 * survives restarts and never hits a request time limit.
 *
 *   kind "design": prepare images → (AI photo) → layout → render ⇄ review → revise (×2) → save
 *   kind "style":  prepare example posts → screenshot the website → write the style guide
 *
 * Data and money go through the Supabase "design" function with a one-run token; the AI key is
 * fetched inside each step and never returned from one, so it is not stored with the run.
 */
import { WorkflowEntrypoint } from 'cloudflare:workers';
import puppeteer from '@cloudflare/puppeteer';
import { mediaKey } from '../media.js';
import { generatePhoto, imagePart, toBase64, visionChat } from './ai.js';
import {
  better, buildDocument, carouselBrief, carouselCritiqueText, CAROUSEL_PLAN_SYSTEM, carouselPlanText, carouselReviseText, carouselSystem,
  cleanCarouselPlan, CRITIQUE_SYSTEM, extractSlides, trimSlides, fontFaceCss, critiqueText, designBrief, designFonts, designSystem, EDIT_SYSTEM, editText, extractHtml, extractJson,
  fixText, GUIDE_SYSTEM, guideText, H, layoutFor, layoutProblems, parseEdit, PHOTO_PROMPT_SYSTEM, photoPromptText, rationaleOf, reviseText,
  seriousProblems, W,
} from './shape.js';

const STEP = { retries: { limit: 1, delay: '10 seconds', backoff: 'constant' }, timeout: '15 minutes' };

/** Call the Supabase design function for this run. */
export async function edge(env, route, token, body) {
  const res = await fetch(`${env.SUPABASE_URL}/functions/v1/design/${route}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: env.SUPABASE_PUBLISHABLE_KEY, ...(token ? { 'x-run-token': token } : {}) },
    body: JSON.stringify(body),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.error || `Design service error (${res.status})`);
  return payload;
}

async function bytesOf(env, key) {
  const obj = await env.MEDIA.get(key);
  if (!obj) throw new Error('A file for this design is missing.');
  return new Uint8Array(await obj.arrayBuffer());
}

/** Resize with Cloudflare Images (never larger than the original). */
async function shrink(env, bytes, { width, height, format = 'image/jpeg', quality = 82 }) {
  const out = await env.IMAGES.input(new Response(bytes).body)
    .transform({ width, ...(height ? { height } : {}), fit: 'scale-down' })
    .output({ format, quality });
  return new Uint8Array(await out.response().arrayBuffer());
}

async function putFinal(env, call, ctx, bytes, mime, name) {
  const key = mediaKey(ctx.user_id, ctx.client.id, mime === 'image/png' ? 'png' : 'jpg');
  await env.MEDIA.put(key, bytes, { httpMetadata: { contentType: mime, cacheControl: 'public, max-age=31536000, immutable' } });
  await call('media', { key, mime, bytes: bytes.length, name });
  return key;
}

function isPublicHost(host) {
  const h = String(host).toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return false;
  if (/^\[|^[0-9.]+$/.test(h)) return false;
  return /\.[a-z]{2,}$/.test(h);
}

/** Only fonts from Google and inline images may load inside a design. */
async function lockDown(page) {
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const url = req.url();
    if (url.startsWith('data:') || url.startsWith('about:') || /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url)) req.continue();
    else req.abort();
  });
}

/** Render a design to PNG (for the post) and JPEG (for the review), and measure its layout. */
/** The client's uploaded font files, inlined as @font-face rules (up to ~4 MB in total). */
async function uploadedFaces(env, uploads) {
  const faces = []; let total = 0;
  for (const f of uploads) {
    for (const file of f.files || []) {
      const obj = await env.MEDIA.get(file.key);
      if (!obj) continue;
      const bytes = new Uint8Array(await obj.arrayBuffer());
      if ((total += bytes.length) > 4 * 1024 * 1024) break;
      faces.push({ family: f.family, weight: file.weight, style: file.style, format: file.format, mime: `font/${file.format}`, data: toBase64(bytes) });
    }
  }
  return fontFaceCss(faces);
}

// A 1×1 transparent pixel for slides without a photo, so a stray {{PHOTO}} never shows a broken image.
const BLANK = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

/** Render designs to PNG (for the post) and JPEG (for the review) in one browser, and measure their layout. */
async function renderMany(env, items, { logo, fonts }) {
  const [l, faces] = await Promise.all([bytesOf(env, logo), uploadedFaces(env, fonts.uploads)]);
  const logoSrc = `data:image/png;base64,${toBase64(l)}`;
  const browser = await puppeteer.launch(env.BROWSER);
  try {
    const out = [];
    for (const item of items) {
      const photo = item.photo ? `data:image/jpeg;base64,${toBase64(await bytesOf(env, item.photo))}` : BLANK;
      const doc = buildDocument(item.html, { PHOTO: photo, LOGO: logoSrc }, fonts.google, faces);
      const page = await browser.newPage();
      try {
        await lockDown(page);
        await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
        await page.setContent(doc, { waitUntil: 'networkidle0', timeout: 45000 });
        await page.evaluate(async () => { await document.fonts.ready; });
        const boxes = await page.evaluate(() => [...document.querySelectorAll('[data-role]')].map((el) => {
          const range = document.createRange(); range.selectNodeContents(el);
          const r = el.matches('img,svg') ? el.getBoundingClientRect() : range.getBoundingClientRect();
          return { role: el.dataset.role, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
        }).filter((b) => b.w > 0 && b.h > 0));
        const clip = { x: 0, y: 0, width: W, height: H };
        const png = await page.screenshot({ type: 'png', clip });
        const jpg = await page.screenshot({ type: 'jpeg', quality: 80, clip });
        out.push({ png: new Uint8Array(png), jpg: new Uint8Array(jpg), problems: layoutProblems(boxes) });
      } finally {
        await page.close().catch(() => {});
      }
    }
    return out;
  } finally {
    await browser.close().catch(() => {});
  }
}

async function render(env, html, { photo, logo, fonts }) {
  return (await renderMany(env, [{ html, photo }], { logo, fonts }))[0];
}

/** A screenshot of the client's website, plus the fonts and colors it uses. */
async function shootWebsite(env, url) {
  const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
  if (!/^https?:$/.test(u.protocol) || !isPublicHost(u.hostname)) throw new Error('That website address can\'t be read.');
  const browser = await puppeteer.launch(env.BROWSER);
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 1600, deviceScaleFactor: 1 });
    await page.goto(u.toString(), { waitUntil: 'networkidle2', timeout: 40000 });
    await new Promise((r) => setTimeout(r, 1500));
    const found = await page.evaluate(() => {
      const fonts = {}; const colors = {};
      const hex = (c) => { const m = c.match(/\d+(\.\d+)?/g); if (!m || (m[3] !== undefined && Number(m[3]) < 0.5)) return null; return `#${m.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`.toUpperCase(); };
      for (const el of document.querySelectorAll('h1,h2,h3,p,a,button,li,nav,header,footer,section,body')) {
        const s = getComputedStyle(el);
        const f = s.fontFamily.split(',')[0].replace(/["']/g, '').trim();
        if (f) fonts[f] = (fonts[f] || 0) + 1;
        for (const c of [s.color, s.backgroundColor]) { const h = hex(c); if (h) colors[h] = (colors[h] || 0) + 1; }
      }
      const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
      return { fonts: top(fonts, 5), colors: top(colors, 8) };
    });
    const jpg = await page.screenshot({ type: 'jpeg', quality: 75 });
    return { jpg: new Uint8Array(jpg), url: u.toString(), ...found };
  } finally {
    await browser.close().catch(() => {});
  }
}

export class DesignFlow extends WorkflowEntrypoint {
  async run(event, step) {
    const { run_id: runId, token } = event.payload;
    const call = (route, body = {}) => edge(this.env, route, token, { run_id: runId, ...body });
    try {
      const ctx = await step.do('context', STEP, () => call('context'));
      const result = ctx.kind === 'style' ? await this.style(ctx, step, call)
        : ctx.kind === 'edit' ? await this.edit(ctx, step, call)
          : ctx.kind === 'manual' ? await this.manual(ctx, step, call) : await this.design(ctx, step, call);
      await step.do('finish', STEP, () => call('finish', { ok: true, ...result }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Something went wrong.';
      await step.do('fail', STEP, () => call('finish', { ok: false, error: message })).catch(() => {});
    }
    await step.do('clean up', STEP, async () => {
      const list = await this.env.MEDIA.list({ prefix: `tmp/${runId}/` });
      if (list.objects.length) await this.env.MEDIA.delete(list.objects.map((o) => o.key));
      return true;
    }).catch(() => {});
  }

  async usage(call, design, r, extra = {}) {
    await call('usage', { provider: design.provider, model: design.model, input: r.input, output: r.output, ...extra });
  }

  async design(ctx, step, call) {
    if (ctx.post.carousel) return this.carousel(ctx, step, call);
    const env = this.env;
    const tmp = (name) => `tmp/${ctx.run_id}/${name}`;
    const fonts = designFonts(ctx.client.fonts, ctx.style.guide);

    const prep = await step.do('prepare images', STEP, async () => {
      await call('progress', { step: 'Getting the images ready' });
      const refs = [];
      for (const [i, key] of ctx.style.reference_keys.slice(0, 5).entries()) {
        const obj = await env.MEDIA.get(key);
        if (!obj) continue;
        await env.MEDIA.put(tmp(`ref-${i}.jpg`), await shrink(env, obj.body, { width: 480 }));
        refs.push(tmp(`ref-${i}.jpg`));
      }
      const logoObj = ctx.client.logo?.key && await env.MEDIA.get(ctx.client.logo.key);
      if (!logoObj) throw new Error('The client\'s logo couldn\'t be read. Upload it again in Client settings → Brand.');
      await env.MEDIA.put(tmp('logo.png'), await shrink(env, logoObj.body, { width: 800, height: 800, format: 'image/png' }));
      let photo = null; let size = null;
      if (ctx.post.photos[0]) {
        const obj = await env.MEDIA.get(ctx.post.photos[0]);
        if (!obj && ctx.photo_mode === 'own') throw new Error('That photo is gone. Pick it again.');
        if (obj) {
          const original = new Uint8Array(await obj.arrayBuffer());
          size = await env.IMAGES.info(new Response(original).body).then((i) => ({ width: i.width, height: i.height })).catch(() => null);
          await env.MEDIA.put(tmp('photo.jpg'), await shrink(env, original, { width: 1600, height: 1600, quality: 86 }));
          await env.MEDIA.put(tmp('photo-small.jpg'), await shrink(env, original, { width: 512 }));
          photo = ctx.post.photos[0];
        }
      }
      return { refs, photo, size };
    });
    const ownPhoto = Boolean(prep.photo);

    let photoKey = prep.photo;
    let photoAi = false;
    let generated = false;
    if (!photoKey && ctx.post.reuse_photo) {
      // "Try another": keep the last AI photo the reviewer was happy with.
      photoKey = await step.do('reuse photo', STEP, async () => {
        const obj = await env.MEDIA.get(ctx.post.reuse_photo);
        if (!obj) return null;
        const original = new Uint8Array(await obj.arrayBuffer());
        await env.MEDIA.put(tmp('photo.jpg'), await shrink(env, original, { width: 1600, height: 1600, quality: 86 }));
        await env.MEDIA.put(tmp('photo-small.jpg'), await shrink(env, original, { width: 512 }));
        return ctx.post.reuse_photo;
      });
      photoAi = Boolean(photoKey);
    }
    if (!photoKey) {
      if (!ctx.style.ai_photos) throw new Error('AI photos are off for this client. Add one of their photos to the post first.');
      const prompt = await step.do('photo idea', STEP, async () => {
        const { design } = await call('access', { step: 'Planning the photo' });
        const r = await visionChat(design, { system: PHOTO_PROMPT_SYSTEM, parts: [{ type: 'text', text: photoPromptText(ctx) }], maxTokens: 4000 });
        await this.usage(call, design, r, { first: true });
        return String(extractJson(r.text).prompt || '').slice(0, 2000);
      });
      photoKey = await step.do('make photo', STEP, async () => {
        const { image } = await call('access', { step: 'Making the photo' });
        if (!image) throw new Error('Your AI provider can\'t make photos. Add a photo to the post first.');
        const made = await generatePhoto(image, prompt);
        await call('usage', { provider: image.provider, model: image.model, input: 0, output: 0, images: 1 });
        const key = await putFinal(env, call, ctx, made.bytes, made.mime === 'image/png' ? 'image/png' : 'image/jpeg', 'ai-photo');
        await env.MEDIA.put(tmp('photo.jpg'), await shrink(env, made.bytes, { width: 1600, height: 1600, quality: 86 }));
        await env.MEDIA.put(tmp('photo-small.jpg'), await shrink(env, made.bytes, { width: 512 }));
        return key;
      });
      photoAi = true;
      generated = true;
    }

    const refParts = async (n) => Promise.all(prep.refs.slice(0, n).map(async (k) => imagePart(await bytesOf(env, k))));
    const first = await step.do('design', STEP, async () => {
      const { design } = await call('access', { step: 'Designing the layout' });
      const parts = [...await refParts(5), imagePart(await bytesOf(env, tmp('photo-small.jpg'))),
        { type: 'text', text: designBrief({ ctx, layout: layoutFor(ctx.attempt), hasRefs: prep.refs.length > 0, photo: { own: ownPhoto, ...(prep.size || {}) } }) }];
      const r = await visionChat(design, { system: designSystem({ fonts: fonts.families, roles: fonts.roles }), parts, maxTokens: 24000 });
      await this.usage(call, design, r, { first: !generated });
      return { html: extractHtml(r.text), rationale: rationaleOf(r.text) };
    });

    let html = first.html;
    let best = null;
    for (let round = 1; round <= 3; round++) {
      const shot = await step.do(`render ${round}`, STEP, async () => {
        const r = await render(env, html, { photo: tmp('photo.jpg'), logo: tmp('logo.png'), fonts });
        await env.MEDIA.put(tmp(`r${round}.png`), r.png);
        await env.MEDIA.put(tmp(`r${round}.jpg`), r.jpg);
        return { png: tmp(`r${round}.png`), jpg: tmp(`r${round}.jpg`), problems: r.problems };
      });
      const review = await step.do(`review ${round}`, STEP, async () => {
        const { design } = await call('access', { step: round === 1 ? 'Reviewing the design' : 'Reviewing the changes' });
        const parts = [...await refParts(3), imagePart(await bytesOf(env, shot.jpg)), { type: 'text', text: critiqueText({ ctx, problems: shot.problems, hasRefs: prep.refs.length > 0, ownPhoto }) }];
        const r = await visionChat(design, { system: CRITIQUE_SYSTEM, parts, maxTokens: 6000 });
        await this.usage(call, design, r);
        const j = extractJson(r.text);
        return { score: Number(j.score) || 0, issues: (Array.isArray(j.issues) ? j.issues : []).map(String).slice(0, 12), verdict: j.verdict === 'ship' ? 'ship' : 'revise', photoOk: ownPhoto || j.photo_ok !== false };
      });
      // Measured overlaps are real defects: they cost points and block "ship" even if the reviewer missed them.
      const overlaps = shot.problems.filter((p) => p.includes('overlaps')).length;
      const score = Math.max(0, review.score - Math.min(3, overlaps * 2));
      best = better(best, { html, png: shot.png, score, issues: review.issues, photoOk: review.photoOk });
      // Good enough to send (8+) with nothing colliding: stop here rather than polish for minutes more.
      if (((review.verdict === 'ship' || review.score >= 8) && !overlaps) || round === 3) break;
      html = await step.do(`revise ${round}`, STEP, async () => {
        const { design } = await call('access', { step: 'Improving the design' });
        const parts = [...await refParts(3), imagePart(await bytesOf(env, shot.jpg)), { type: 'text', text: reviseText({ review, problems: shot.problems, html }) }];
        const r = await visionChat(design, { system: designSystem({ fonts: fonts.families, roles: fonts.roles }), parts, maxTokens: 24000 });
        await this.usage(call, design, r);
        return extractHtml(r.text);
      });
    }

    const pngKey = await step.do('save design', STEP, async () => {
      return putFinal(env, call, ctx, await bytesOf(env, best.png), 'image/png', 'design.png');
    });
    return { png_key: pngKey, html: best.html, score: best.score, issues: best.issues, rationale: first.rationale, photo_key: photoKey, photo_ai: photoAi, photo_ok: best.photoOk };
  }

  /**
   * A carousel: plan 3–7 slides (the client's photos first, a few AI photos where needed, text-only
   * slides where they fit), pay for the extra slides, design every slide in one go so they match,
   * then review the whole set and fix the slides that need it.
   */
  async carousel(ctx, step, call) {
    const env = this.env;
    const tmp = (name) => `tmp/${ctx.run_id}/${name}`;
    const fonts = designFonts(ctx.client.fonts, ctx.style.guide);
    const own = ctx.photo_mode === 'own';
    const use = (design, r, extra = {}) => this.usage(call, design, r, { feature: 'design_carousel', ...extra });

    const prep = await step.do('prepare images', STEP, async () => {
      await call('progress', { step: 'Getting the images ready' });
      const refs = [];
      for (const [i, key] of ctx.style.reference_keys.slice(0, 4).entries()) {
        const obj = await env.MEDIA.get(key);
        if (!obj) continue;
        await env.MEDIA.put(tmp(`ref-${i}.jpg`), await shrink(env, obj.body, { width: 480 }));
        refs.push(tmp(`ref-${i}.jpg`));
      }
      const logoObj = ctx.client.logo?.key && await env.MEDIA.get(ctx.client.logo.key);
      if (!logoObj) throw new Error('The client\'s logo couldn\'t be read. Upload it again in Client settings → Brand.');
      await env.MEDIA.put(tmp('logo.png'), await shrink(env, logoObj.body, { width: 800, height: 800, format: 'image/png' }));
      const photos = [];
      for (const key of ctx.post.photos) {
        const obj = await env.MEDIA.get(key);
        if (!obj) continue;
        const original = new Uint8Array(await obj.arrayBuffer());
        const n = photos.length;
        const size = await env.IMAGES.info(new Response(original).body).then((i) => ({ width: i.width, height: i.height })).catch(() => ({}));
        await env.MEDIA.put(tmp(`photo-${n}.jpg`), await shrink(env, original, { width: 1600, height: 1600, quality: 86 }));
        await env.MEDIA.put(tmp(`photo-${n}-small.jpg`), await shrink(env, original, { width: 384 }));
        photos.push({ key, full: tmp(`photo-${n}.jpg`), small: tmp(`photo-${n}-small.jpg`), own: true, ...size });
      }
      if (own && !photos.length) throw new Error('Those photos are gone. Pick them again.');
      return { refs, photos };
    });

    const maxAi = own || !ctx.style.ai_photos ? 0 : Math.min(2, Math.max(1, 3 - prep.photos.length));
    let plan = await step.do('plan', STEP, async () => {
      const { design, image } = await call('access', { step: 'Planning the slides' });
      const parts = [
        ...(await Promise.all(prep.photos.map(async (ph, i) => [{ type: 'text', text: `Client photo ${i + 1}:` }, imagePart(await bytesOf(env, ph.small))]))).flat(),
        { type: 'text', text: carouselPlanText({ ctx, photoCount: prep.photos.length, maxAi: image ? maxAi : 0, min: ctx.post.min_slides, max: ctx.post.max_slides }) },
      ];
      const r = await visionChat(design, { system: CAROUSEL_PLAN_SYSTEM, parts, maxTokens: 8000 });
      await use(design, r, { first: true });
      return cleanCarouselPlan(extractJson(r.text), { photoCount: prep.photos.length, maxAi: image ? maxAi : 0, min: ctx.post.min_slides, max: ctx.post.max_slides });
    });

    // Slides beyond the 3 paid up front cost extra; trim to what the user's credits cover.
    const allowed = await step.do('charge slides', STEP, async () => (await call('charge', { slides: plan.slides.length })).slides);
    plan = { ...plan, slides: trimSlides(plan.slides, allowed) };

    // Each slide's photo: a client photo, a new AI photo, or none.
    const slidePhotos = [];
    for (const [i, s] of plan.slides.entries()) {
      if (typeof s.photo === 'number') { slidePhotos.push(prep.photos[s.photo - 1]); continue; }
      if (s.photo !== 'ai') { slidePhotos.push(null); continue; }
      const made = await step.do(`make photo ${i + 1}`, STEP, async () => {
        const { image } = await call('access', { step: `Making a photo for slide ${i + 1}` });
        if (!image) return null;
        const photo = await generatePhoto(image, s.ai_prompt);
        await call('usage', { provider: image.provider, model: image.model, input: 0, output: 0, images: 1, feature: 'design_carousel' });
        const key = await putFinal(env, call, ctx, photo.bytes, photo.mime === 'image/png' ? 'image/png' : 'image/jpeg', 'ai-photo');
        await env.MEDIA.put(tmp(`ai-${i}.jpg`), await shrink(env, photo.bytes, { width: 1600, height: 1600, quality: 86 }));
        await env.MEDIA.put(tmp(`ai-${i}-small.jpg`), await shrink(env, photo.bytes, { width: 384 }));
        return { key, full: tmp(`ai-${i}.jpg`), small: tmp(`ai-${i}-small.jpg`), own: false };
      }).catch(() => null);
      slidePhotos.push(made);
    }

    const refParts = async (n) => Promise.all(prep.refs.slice(0, n).map(async (k) => imagePart(await bytesOf(env, k))));
    const system = carouselSystem({ fonts: fonts.families, roles: fonts.roles, count: plan.slides.length });
    const first = await step.do('design', STEP, async () => {
      const { design } = await call('access', { step: `Designing ${plan.slides.length} slides` });
      const photoParts = (await Promise.all(slidePhotos.map(async (ph, i) => (ph ? [{ type: 'text', text: `Slide ${i + 1} photo:` }, imagePart(await bytesOf(env, ph.small))] : [])))).flat();
      const parts = [...await refParts(4), ...photoParts, { type: 'text', text: carouselBrief({ ctx, plan, hasRefs: prep.refs.length > 0, layout: layoutFor(ctx.attempt), photos: slidePhotos }) }];
      const r = await visionChat(design, { system, parts, maxTokens: 64000 });
      await use(design, r);
      const htmls = extractSlides(r.text);
      if (htmls.filter(Boolean).length < plan.slides.length) throw new Error('The designer didn\'t return every slide. Please try again.');
      return { htmls: htmls.slice(0, plan.slides.length), rationale: rationaleOf(r.text) };
    });

    let htmls = first.htmls;
    let best = null;
    for (let round = 1; round <= 2; round++) {
      const shot = await step.do(`render ${round}`, STEP, async () => {
        await call('progress', { step: round === 1 ? 'Rendering the slides' : 'Rendering the changes' });
        const rs = await renderMany(env, htmls.map((html, i) => ({ html, photo: slidePhotos[i]?.full || null })), { logo: tmp('logo.png'), fonts });
        const out = { pngs: [], jpgs: [], problems: [] };
        for (const [i, r] of rs.entries()) {
          await env.MEDIA.put(tmp(`r${round}-${i}.png`), r.png);
          await env.MEDIA.put(tmp(`r${round}-${i}.jpg`), await shrink(env, r.jpg, { width: 540, quality: 80 }));
          out.pngs.push(tmp(`r${round}-${i}.png`)); out.jpgs.push(tmp(`r${round}-${i}.jpg`)); out.problems.push(r.problems);
        }
        return out;
      });
      const slideParts = async (list) => (await Promise.all(list.map(async (i) => [{ type: 'text', text: `Slide ${i + 1}:` }, imagePart(await bytesOf(env, shot.jpgs[i]))]))).flat();
      const review = await step.do(`review ${round}`, STEP, async () => {
        const { design } = await call('access', { step: round === 1 ? 'Reviewing the slides' : 'Reviewing the changes' });
        const parts = [...await refParts(2), ...await slideParts(htmls.map((_, i) => i)), { type: 'text', text: carouselCritiqueText({ ctx, problems: shot.problems, hasRefs: prep.refs.length > 0 }) }];
        const r = await visionChat(design, { system: CRITIQUE_SYSTEM, parts, maxTokens: 6000 });
        await use(design, r);
        const j = extractJson(r.text);
        const slides = (Array.isArray(j.slides) ? j.slides : []).map((x) => ({ slide: Number(x.slide) || 0, issues: (Array.isArray(x.issues) ? x.issues : []).map(String).slice(0, 6) })).filter((x) => x.slide >= 1 && x.issues.length);
        return { score: Number(j.score) || 0, verdict: j.verdict === 'ship' ? 'ship' : 'revise', slides };
      });
      const overlaps = shot.problems.flat().filter((p) => p.includes('overlaps')).length;
      const score = Math.max(0, review.score - Math.min(3, overlaps));
      best = better(best, { htmls, pngs: shot.pngs, score, issues: review.slides.flatMap((x) => x.issues.map((t) => `Slide ${x.slide}: ${t}`)).slice(0, 12) });
      if (((review.verdict === 'ship' || review.score >= 8) && !overlaps) || round === 2) break;
      const todo = carouselReviseText({ review, problems: shot.problems, htmls });
      if (!todo.slides.length) break;
      htmls = await step.do(`revise ${round}`, STEP, async () => {
        const { design } = await call('access', { step: 'Improving the slides' });
        const parts = [...await slideParts(todo.slides), { type: 'text', text: todo.text }];
        const r = await visionChat(design, { system, parts, maxTokens: 48000 });
        await use(design, r);
        const fixed = extractSlides(r.text);
        return htmls.map((h, i) => (todo.slides.includes(i) && fixed[i] ? fixed[i] : h));
      });
    }

    const slides = await step.do('save slides', STEP, async () => {
      await call('progress', { step: 'Saving the slides' });
      const out = [];
      for (const [i, png] of best.pngs.entries()) {
        const key = await putFinal(env, call, ctx, await bytesOf(env, png), 'image/png', `slide-${i + 1}.png`);
        out.push({ png_key: key, photo_key: slidePhotos[i]?.key || null, photo_ai: Boolean(slidePhotos[i] && !slidePhotos[i].own) });
      }
      return out;
    });
    return { slides, slide_html: best.htmls, score: best.score, issues: best.issues, rationale: first.rationale || plan.reason, photo_ok: true };
  }

  /** Edit tab: the user's own changes. No AI: render and save. */
  async manual(ctx, step, call) {
    const env = this.env;
    const tmp = (name) => `tmp/${ctx.run_id}/${name}`;
    const fonts = designFonts(ctx.client.fonts, ctx.style.guide);
    const e = ctx.edit;
    await step.do('prepare images', STEP, async () => {
      const logoObj = ctx.client.logo?.key && await env.MEDIA.get(ctx.client.logo.key);
      if (!logoObj) throw new Error('The client\'s logo couldn\'t be read. Upload it again in Client settings → Brand.');
      await env.MEDIA.put(tmp('logo.png'), await shrink(env, logoObj.body, { width: 800, height: 800, format: 'image/png' }));
      if (!e.parent_photo) return false;
      const photo = await env.MEDIA.get(e.parent_photo);
      if (!photo) throw new Error('That photo is gone. Pick another one.');
      await env.MEDIA.put(tmp('photo.jpg'), await shrink(env, new Uint8Array(await photo.arrayBuffer()), { width: 1600, height: 1600, quality: 86 }));
      return true;
    });
    const pngKey = await step.do('render', STEP, async () => {
      const r = await render(env, e.parent_html, { photo: e.parent_photo ? tmp('photo.jpg') : null, logo: tmp('logo.png'), fonts });
      return putFinal(env, call, ctx, r.png, 'image/png', 'design.png');
    });
    return { reply: 'Saved your changes.', html: e.parent_html, png_key: pngKey, photo_key: e.parent_photo, photo_ai: e.parent_photo_ai };
  }

  /** Chat edit: change one design the way the user asked, check the layout, fix collisions once. */
  async edit(ctx, step, call) {
    const env = this.env;
    const tmp = (name) => `tmp/${ctx.run_id}/${name}`;
    const fonts = designFonts(ctx.client.fonts, ctx.style.guide);
    const e = ctx.edit;

    await step.do('prepare images', STEP, async () => {
      await call('progress', { step: 'Looking at the design' });
      const logoObj = ctx.client.logo?.key && await env.MEDIA.get(ctx.client.logo.key);
      if (!logoObj) throw new Error('The client\'s logo couldn\'t be read. Upload it again in Client settings → Brand.');
      await env.MEDIA.put(tmp('logo.png'), await shrink(env, logoObj.body, { width: 800, height: 800, format: 'image/png' }));
      const photo = e.parent_photo && await env.MEDIA.get(e.parent_photo);
      if (e.parent_photo && !photo) throw new Error('The photo in this design is gone. Try a new design instead.');
      if (photo) await env.MEDIA.put(tmp('photo.jpg'), await shrink(env, new Uint8Array(await photo.arrayBuffer()), { width: 1600, height: 1600, quality: 86 }));
      const current = e.parent_png && await env.MEDIA.get(e.parent_png);
      if (current) await env.MEDIA.put(tmp('current.jpg'), await shrink(env, current.body, { width: 720 }));
      return true;
    });

    const answer = await step.do('edit', STEP, async () => {
      const { design } = await call('access', { step: 'Making your change' });
      const current = await env.MEDIA.get(tmp('current.jpg'));
      const parts = [...(current ? [imagePart(new Uint8Array(await current.arrayBuffer()))] : []), { type: 'text', text: editText({ ctx, fonts }) }];
      const r = await visionChat(design, { system: EDIT_SYSTEM, parts, maxTokens: 20000 });
      await this.usage(call, design, r, { first: true });
      return parseEdit(r.text);
    });
    if (!answer.html) return { reply: answer.reply || 'I didn\'t change anything. Could you say a bit more about what you\'d like?' };

    let photoKey = e.parent_photo;
    let photoAi = e.parent_photo_ai;
    if (answer.photo && ctx.style.ai_photos) {
      photoKey = await step.do('new photo', STEP, async () => {
        const { image } = await call('access', { step: 'Making a new photo' });
        if (!image) return null;
        const made = await generatePhoto(image, answer.photo);
        await call('usage', { provider: image.provider, model: image.model, input: 0, output: 0, images: 1 });
        const key = await putFinal(env, call, ctx, made.bytes, made.mime === 'image/png' ? 'image/png' : 'image/jpeg', 'ai-photo');
        await env.MEDIA.put(tmp('photo.jpg'), await shrink(env, made.bytes, { width: 1600, height: 1600, quality: 86 }));
        return key;
      }) || e.parent_photo;
      photoAi = photoKey !== e.parent_photo ? true : photoAi;
    }

    let html = answer.html;
    let shot = await step.do('render 1', STEP, async () => {
      await call('progress', { step: 'Checking the layout' });
      const r = await render(env, html, { photo: photoKey ? tmp('photo.jpg') : null, logo: tmp('logo.png'), fonts });
      await env.MEDIA.put(tmp('r1.png'), r.png);
      await env.MEDIA.put(tmp('r1.jpg'), r.jpg);
      return { png: tmp('r1.png'), jpg: tmp('r1.jpg'), problems: r.problems };
    });
    const serious = seriousProblems(shot.problems);
    if (serious.length) {
      const fixed = await step.do('fix', STEP, async () => {
        const { design } = await call('access', { step: 'Tidying up the layout' });
        const parts = [imagePart(await bytesOf(env, shot.jpg)), { type: 'text', text: fixText({ problems: serious, html }) }];
        const r = await visionChat(design, { system: EDIT_SYSTEM, parts, maxTokens: 20000 });
        await this.usage(call, design, r);
        return parseEdit(r.text).html;
      });
      if (fixed) {
        const again = await step.do('render 2', STEP, async () => {
          const r = await render(env, fixed, { photo: photoKey ? tmp('photo.jpg') : null, logo: tmp('logo.png'), fonts });
          await env.MEDIA.put(tmp('r2.png'), r.png);
          return { png: tmp('r2.png'), problems: r.problems };
        });
        if (seriousProblems(again.problems).length <= serious.length) { html = fixed; shot = again; }
      }
    }

    const pngKey = await step.do('save edit', STEP, async () => putFinal(env, call, ctx, await bytesOf(env, shot.png), 'image/png', 'design.png'));
    return { reply: answer.reply || 'Done.', html, png_key: pngKey, photo_key: photoKey, photo_ai: photoAi };
  }

  async style(ctx, step, call) {
    const env = this.env;
    const tmp = (name) => `tmp/${ctx.run_id}/${name}`;
    const refs = await step.do('prepare examples', STEP, async () => {
      await call('progress', { step: 'Looking at the example posts' });
      const out = [];
      for (const [i, key] of ctx.style.reference_keys.slice(0, 8).entries()) {
        const obj = await env.MEDIA.get(key);
        if (!obj) continue;
        await env.MEDIA.put(tmp(`ref-${i}.jpg`), await shrink(env, obj.body, { width: 640 }));
        out.push(tmp(`ref-${i}.jpg`));
      }
      return out;
    });

    let site = null;
    if (ctx.client.website) {
      try {
        site = await step.do('read website', STEP, async () => {
          await call('progress', { step: 'Looking at the website' });
          const s = await shootWebsite(env, ctx.client.website);
          const key = await putFinal(env, call, ctx, s.jpg, 'image/jpeg', 'website.jpg');
          await env.MEDIA.put(tmp('site.jpg'), await shrink(env, s.jpg, { width: 900 }));
          return { key, small: tmp('site.jpg'), url: s.url, fonts: s.fonts, colors: s.colors };
        });
      } catch (error) {
        if (!refs.length) throw new Error(`Couldn't read ${ctx.client.website}: ${error instanceof Error ? error.message : 'unknown error'}. Add a few example posts instead.`);
      }
    }
    if (!refs.length && !site) throw new Error('Add a few example posts or the client\'s website first.');

    const guide = await step.do('write guide', STEP, async () => {
      const { design } = await call('access', { step: 'Writing the style guide' });
      const parts = [
        ...await Promise.all(refs.map(async (k) => imagePart(await bytesOf(env, k)))),
        ...(site ? [imagePart(await bytesOf(env, site.small))] : []),
        { type: 'text', text: guideText({ name: ctx.client.name, brandText: ctx.client.brand_text, refCount: refs.length, site, fontsText: designFonts(ctx.client.fonts).roles }) },
      ];
      const r = await visionChat(design, { system: GUIDE_SYSTEM, parts, maxTokens: 12000 });
      await this.usage(call, design, r, { first: true });
      if (!r.text.trim()) throw new Error('The AI returned an empty style guide.');
      return r.text.trim();
    });
    return { guide, site_shot_key: site?.key || null };
  }
}
