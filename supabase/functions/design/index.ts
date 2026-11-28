/**
 * AI post design: the database side. The work itself runs on Cloudflare (a Workflow with
 * Browser Rendering); it calls these routes with a one-run token.
 *
 *   POST start     (signed-in user)  check plan, client, post and credits; create the run
 *                                    kind: 'design' (new design), 'style' (style guide), 'edit' (chat edit of one version),
 *                                    'manual' (changes made by hand in the Edit tab: render only, no AI, no credits)
 *   POST context   (run token)       everything the workflow needs, no keys
 *   POST access    (run token)       the AI keys for this run (used inside a step, never stored)
 *   POST progress  (run token)       "Writing the layout", "Reviewing"… for the app
 *   POST usage     (run token)       log one AI call with its real cost
 *   POST media     (run token)       register a file the workflow stored (storage limit)
 *   POST charge    (run token)       a carousel's extra slides, once the designer has planned them
 *   POST finish    (run token)       save the result, or fail and refund
 */
import { adminClient, authenticatedContext } from '../_shared/auth.ts';
import { json, handleOptions } from '../_shared/http.ts';
import { brandText } from '../_shared/planShape.ts';
import { managedAccess, refundCredits, spendCredits, type AiAccess, type Provider } from '../_shared/ai.ts';

export const DESIGN_CREDITS = 20;
export const STYLE_CREDITS = 5;
export const EDIT_CREDITS = 3;
// Carousels: 20 for the cover plus 8 per extra slide. 3 slides are paid up front; the designer may add up to 4 more.
export const CAROUSEL_SLIDE_CREDITS = 8;
export const CAROUSEL_MIN = 3;
export const CAROUSEL_MAX = 7;
export const CAROUSEL_CREDITS = DESIGN_CREDITS + (CAROUSEL_MIN - 1) * CAROUSEL_SLIDE_CREDITS;
const DESIGN_MODELS: Record<Provider, string> = { openai: 'gpt-5.5', anthropic: 'claude-sonnet-4-5', google: 'gemini-2.5-pro' };
const IMAGE_MODELS = { openai: 'gpt-image-2', google: 'gemini-2.5-flash-image' } as const;
// The post fields a design is made from; kept with each design so the app can tell when the post changed since.
const SOURCE_FIELDS = ['topic', 'headline', 'caption', 'visual_notes', 'post_type', 'format'];
const sourceOf = (post: Record<string, any>) => Object.fromEntries(SOURCE_FIELDS.map((k) => [k, String(post?.[k] ?? '').slice(0, 3000)]));

class HttpError extends Error { constructor(message: string, public status = 400) { super(message); } }

const sha256 = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
  .map((b) => b.toString(16).padStart(2, '0')).join('');
const randomToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** The run behind a token. Only running runs accept calls. */
async function runFor(req: Request, body: { run_id?: string }) {
  const token = req.headers.get('x-run-token') || '';
  if (!token || !body.run_id) throw new HttpError('Unauthorized', 401);
  const { data: run } = await adminClient().from('design_runs').select('*').eq('id', body.run_id).maybeSingle();
  if (!run || run.token_hash !== await sha256(token)) throw new HttpError('Unauthorized', 401);
  if (run.status !== 'running') throw new HttpError('This run has finished.', 409);
  return run;
}

/** Which AI does a design: the user's own key, or Mosscal AI. Design needs a model that can see images. */
async function designAccess(userId: string) {
  const db = adminClient();
  const { data: s } = await db.from('ai_settings').select('provider, credential_secret_id').eq('user_id', userId).maybeSingle();
  if (s && s.provider !== 'managed') {
    const provider = s.provider as Provider;
    const { data: apiKey } = s.credential_secret_id ? await db.rpc('read_secret', { secret_id: s.credential_secret_id }) : { data: null };
    if (!apiKey) throw new HttpError('Add your AI key in Settings → AI, or switch back to Mosscal AI.');
    return {
      managed: false,
      design: { provider, model: DESIGN_MODELS[provider], apiKey },
      image: provider === 'anthropic' ? null : { provider, model: IMAGE_MODELS[provider], apiKey },
      prices: null,
    };
  }
  const { data: m } = await db.rpc('managed_ai_access');
  const base = await managedAccess();
  if (!m || !base) throw new HttpError('Mosscal AI is not set up yet. An admin can add the key on the Admin page.');
  const provider = base.provider;
  const image = m.openai_key
    ? { provider: 'openai', model: (provider === 'openai' && m.image_model) || IMAGE_MODELS.openai, apiKey: m.openai_key }
    : m.google_key ? { provider: 'google', model: (provider === 'google' && m.image_model) || IMAGE_MODELS.google, apiKey: m.google_key } : null;
  return {
    managed: true,
    design: { provider, model: m.design_model || DESIGN_MODELS[provider], apiKey: base.apiKey },
    image,
    prices: { input: Number(m.design_input_price_per_mtok), output: Number(m.design_output_price_per_mtok), image: Number(m.image_price_each) },
  };
}

async function start(req: Request) {
  const { user, userClient } = await authenticatedContext(req);
  const body = await req.json().catch(() => ({}));
  const kind = (['style', 'edit', 'manual'].includes(body.kind) ? body.kind : 'design') as 'design' | 'style' | 'edit' | 'manual';
  // Where a new design's photo comes from: 'ai' (always an AI photo), 'own' (the user's photo in photo_key), 'auto' (older apps).
  const photoMode = kind === 'design' && ['ai', 'own'].includes(body.photo_mode) ? body.photo_mode as 'ai' | 'own' : 'auto';
  const db = adminClient();

  const { data: entitlement } = await userClient.rpc('current_entitlement');
  if (!entitlement?.is_active) throw new HttpError('Your plan is not active. Choose a plan to keep using AI.', 402);
  const { data: client } = await userClient.from('clients').select('id, name, website, brand').eq('id', body.client_id).is('archived_at', null).maybeSingle();
  if (!client) throw new HttpError('Client not found.', 404);
  const { data: style } = await db.from('client_styles').select('*').eq('client_id', client.id).maybeSingle();

  let post = null;
  let parent: Record<string, any> | null = null;
  let carousel = false;
  let ownKeys: string[] = [];
  let slideIndex: number | null = null;
  const instruction = String(body.instruction || '').trim().slice(0, 1000);
  const manualHtml = kind === 'manual' ? String(body.html || '') : '';
  if (kind === 'edit' || kind === 'manual') {
    if (kind === 'edit' && !instruction) throw new HttpError('Say what you\'d like to change.');
    if (kind === 'manual' && (manualHtml.length < 50 || manualHtml.length > 200000 || !/<(html|body|div)[\s>]/i.test(manualHtml))) throw new HttpError('The edited design came back empty.');
    const { data } = await db.from('design_runs').select('id, user_id, client_id, post_id, status, png_key, slides, source').eq('id', body.parent_id).maybeSingle();
    if (!data || data.user_id !== user.id || data.client_id !== client.id || data.status !== 'ready' || !data.png_key || !data.post_id) throw new HttpError('That design can\'t be edited.', 404);
    // A carousel is edited one slide at a time.
    if (Array.isArray(data.slides)) slideIndex = Math.min(Math.max(0, Math.round(Number(body.slide) || 0)), data.slides.length - 1);
    const { data: p } = await userClient.from('posts').select('id, format, media').eq('id', data.post_id).maybeSingle();
    if (!p) throw new HttpError('Post not found.', 404);
    parent = data; post = p;
  } else if (kind === 'design') {
    const { data } = await userClient.from('posts').select('id, format, media, is_placeholder, topic, headline, caption, visual_notes, post_type').eq('id', body.post_id).eq('client_id', client.id).maybeSingle();
    if (!data) throw new HttpError('Post not found.', 404);
    if (['reel', 'story', 'video'].includes(data.format)) throw new HttpError('Designs are for image posts. Reels and videos use the client\'s own footage.');
    if (!client.brand?.logo?.key) throw new HttpError(`Add ${client.name}'s logo first (Client settings → Brand).`);
    const hasPhoto = (data.media || []).some((m: { mime?: string; design?: boolean }) => String(m.mime).startsWith('image/') && !m.design);
    carousel = data.format === 'carousel';
    if (photoMode === 'own') {
      ownKeys = [...new Set((carousel && Array.isArray(body.photo_keys) ? body.photo_keys : [body.photo_key]).map((k: unknown) => String(k)))].slice(0, carousel ? 6 : 1) as string[];
      const mine = ownKeys.filter((k) => k.startsWith(`u/${user.id}/c/${client.id}/`));
      const { data: files } = mine.length ? await db.from('media_objects').select('key, mime').in('key', mine).eq('user_id', user.id) : { data: [] };
      if (!ownKeys.length || (files || []).filter((f) => String(f.mime).startsWith('image/')).length !== ownKeys.length) {
        throw new HttpError(carousel ? 'Pick the photos for the carousel again.' : 'Pick a photo for the design.');
      }
    } else if (!carousel && (photoMode === 'ai' || !hasPhoto) && style?.ai_photos === false) {
      throw new HttpError('AI photos are off for this client. Use "Design with my image" instead.');
    }
    post = data;
  } else if (!(style?.reference_keys?.length) && !client.website) {
    throw new HttpError('Add a few example posts or the client\'s website first.');
  }

  const { data: busy } = await db.from('design_runs').select('id').eq('client_id', client.id).eq('status', 'running')
    .eq(kind === 'style' ? 'kind' : 'post_id', kind === 'style' ? 'style' : post!.id).gt('created_at', new Date(Date.now() - 20 * 60_000).toISOString()).limit(1);
  if (busy?.length) throw new HttpError(kind === 'style' ? 'The style guide is already being built.' : 'This post is already being designed. Wait for it to finish.', 409);

  const access = kind === 'manual' ? { managed: false, image: null } : await designAccess(user.id);
  const needsAiPhoto = photoMode === 'ai' || (photoMode === 'auto' && !post?.media?.some((m: { mime?: string; design?: boolean }) => String(m.mime).startsWith('image/') && !m.design));
  if (kind === 'design' && !carousel && needsAiPhoto && !access.image) {
    throw new HttpError('Your AI provider can\'t make photos. Use "Design with my image", or switch to Mosscal AI.');
  }
  const credits = access.managed ? { design: carousel ? CAROUSEL_CREDITS : DESIGN_CREDITS, style: STYLE_CREDITS, edit: EDIT_CREDITS, manual: 0 }[kind] : 0;
  const spendAs = { managed: access.managed } as AiAccess;
  if (!(await spendCredits(user.id, spendAs, credits, { design: `Design a ${carousel ? 'carousel' : 'post'} for ${client.name}`, style: `Style guide for ${client.name}`, edit: `Edit a design for ${client.name}`, manual: '' }[kind]))) {
    throw new HttpError(`This needs ${credits} AI credits. Add credits, upgrade, or use your own AI key in Settings.`, 402);
  }

  const token = randomToken();
  const { data: run, error } = await db.from('design_runs').insert({
    user_id: user.id, client_id: client.id, post_id: post?.id || null, kind, token_hash: await sha256(token),
    credits, managed: access.managed, new_photo: Boolean(body.new_photo),
    parent_id: parent?.id || null, instruction: kind === 'edit' ? instruction : null, photo_mode: photoMode,
    ...(photoMode === 'own' ? { photo_key: ownKeys[0], photo_keys: carousel ? ownKeys : null } : {}),
    slide_index: slideIndex,
    source: kind === 'design' ? sourceOf(post!) : parent?.source ?? null,
    ...(kind === 'manual' ? {
      html: manualHtml,
      photo_key: typeof body.photo_key === 'string' && body.photo_key.startsWith(`u/${user.id}/c/${client.id}/`) ? body.photo_key : null,
      step: 'Saving your changes',
    } : {}),
  }).select('id, kind, status, step, created_at').single();
  if (error) { await refundCredits(user.id, spendAs, credits, 'Design could not start'); throw error; }
  if (kind === 'style') {
    await db.from('client_styles').upsert({ client_id: client.id, user_id: user.id, status: 'building', error: null }, { onConflict: 'client_id' });
  }
  return json({ run, token });
}

/** One slide of a carousel run, shaped like a single design (or the run itself when it isn't a carousel). */
function slideOf(run: Record<string, any> | null, index: number | null) {
  if (!run || index == null || !Array.isArray(run.slides)) return run;
  const s = run.slides[index];
  return s && { ...run, html: run.slide_html?.[index] ?? null, png_key: s.png_key, photo_key: s.photo_key, photo_ai: Boolean(s.photo_ai) };
}

/** A carousel's extra slides beyond the 3 paid up front, as many as the user's credits allow. Safe to repeat. */
async function charge(run: Record<string, any>, body: Record<string, any>) {
  const want = Math.min(Math.max(Math.round(Number(body.slides) || CAROUSEL_MIN), CAROUSEL_MIN), CAROUSEL_MAX);
  if (run.kind !== 'design' || !run.managed) return json({ slides: want });
  const already = Math.max(0, Math.round((run.credits - CAROUSEL_CREDITS) / CAROUSEL_SLIDE_CREDITS));
  if (already) return json({ slides: CAROUSEL_MIN + already });
  let extra = 0;
  for (; extra < want - CAROUSEL_MIN; extra++) {
    if (!(await spendCredits(run.user_id, { managed: true } as AiAccess, CAROUSEL_SLIDE_CREDITS, 'Extra carousel slide'))) break;
  }
  if (extra) await adminClient().from('design_runs').update({ credits: run.credits + extra * CAROUSEL_SLIDE_CREDITS }).eq('id', run.id);
  return json({ slides: CAROUSEL_MIN + extra });
}

async function context(run: Record<string, any>) {
  const db = adminClient();
  const [{ data: client }, { data: style }, { data: post }, { count }, { data: lastPhoto }] = await Promise.all([
    db.from('clients').select('id, name, website, brand, rules').eq('id', run.client_id).single(),
    db.from('client_styles').select('guide, reference_keys, ai_photos').eq('client_id', run.client_id).maybeSingle(),
    run.post_id ? db.from('posts').select('*').eq('id', run.post_id).single() : Promise.resolve({ data: null }),
    run.post_id ? db.from('design_runs').select('id', { count: 'exact', head: true }).eq('post_id', run.post_id).neq('id', run.id) : Promise.resolve({ count: 0 }),
    // The last AI photo for this post, reused by "Try another" unless the reviewer disliked it or the user wants a new one.
    run.post_id && !run.new_photo && run.photo_mode !== 'own'
      ? db.from('design_runs').select('photo_key').eq('post_id', run.post_id).eq('status', 'ready').eq('photo_ai', true)
        .not('photo_key', 'is', null).or('photo_ok.is.null,photo_ok.eq.true').order('created_at', { ascending: false }).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (!client) throw new HttpError('Client not found.', 404);
  const brand = client.brand || {};
  let edit = null;
  if (run.kind === 'manual') {
    const { data: p0 } = await db.from('design_runs').select('photo_key, photo_ai, slides').eq('id', run.parent_id).maybeSingle();
    const parent = slideOf(p0, run.slide_index);
    const photo = run.photo_key || parent?.photo_key;
    if (!photo && run.slide_index == null) throw new HttpError('This design has no photo.', 404);
    // The photo is AI-made unless it is one of the post's own uploads.
    const ownPhotos = ((post?.media || []) as { key: string }[]).map((m) => m.key);
    const photoAi = photo === parent?.photo_key ? Boolean(parent?.photo_ai) : !ownPhotos.includes(photo);
    edit = { parent_html: run.html, parent_photo: photo, parent_photo_ai: photoAi, parent_png: null, instruction: null, history: [], slide: run.slide_index, slide_count: p0?.slides?.length || 0 };
  } else if (run.kind === 'edit') {
    const [{ data: p0 }, { data: all }] = await Promise.all([
      db.from('design_runs').select('id, html, photo_key, photo_ai, png_key, slides, slide_html').eq('id', run.parent_id).maybeSingle(),
      db.from('design_runs').select('id, parent_id, kind, instruction, reply, png_key, slide_index, created_at').eq('post_id', run.post_id).neq('id', run.id).limit(200),
    ]);
    const parent = slideOf(p0, run.slide_index);
    if (!parent?.html) throw new HttpError('The design to edit is gone.', 404);
    // The chat so far for this version only: the edits that led to it, and answers given on it.
    const byId = new Map((all || []).map((r) => [r.id, r]));
    const chain: Record<string, any>[] = [];
    for (let r = byId.get(run.parent_id), n = 0; r && n < 50; r = byId.get(r.parent_id), n++) if (r.kind === 'edit') chain.push(r);
    const here = (all || []).filter((r) => r.parent_id === run.parent_id && r.kind === 'edit' && !r.png_key && r.reply);
    // On a carousel, only what was said about this same slide.
    const history = [...chain, ...here].filter((r) => r.instruction && r.reply && (r.slide_index ?? null) === (run.slide_index ?? null))
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)).slice(-6).map((r) => ({ instruction: r.instruction, reply: r.reply }));
    edit = { parent_html: parent.html, parent_photo: parent.photo_key, parent_photo_ai: parent.photo_ai, parent_png: parent.png_key, instruction: run.instruction, history, slide: run.slide_index, slide_count: p0?.slides?.length || 0 };
  }
  return json({
    run_id: run.id, kind: run.kind, user_id: run.user_id, attempt: count || 0, edit, photo_mode: run.photo_mode,
    client: { id: client.id, name: client.name, website: client.website || '', brand_text: brandText(brand), colors: brand.colors || [], logo: brand.logo || null, fonts: brand.fonts || [] },
    style: { guide: style?.guide || '', reference_keys: style?.reference_keys || [], ai_photos: style?.ai_photos !== false },
    rules: { caption: client.rules?.caption || {}, avoid: client.rules?.avoid || '' },
    post: post && {
      id: post.id, post_type: post.post_type, format: post.format, topic: post.topic, headline: post.headline, caption: post.caption,
      visual_notes: post.visual_notes, link_url: post.link_url,
      carousel: run.kind === 'design' && post.format === 'carousel',
      min_slides: CAROUSEL_MIN, max_slides: CAROUSEL_MAX,
      photos: run.kind === 'design' && post.format === 'carousel'
        ? (run.photo_mode === 'own' ? (run.photo_keys || []) : (post.media || []).filter((m: { mime?: string; design?: boolean }) => String(m.mime).startsWith('image/') && !m.design).map((m: { key: string }) => m.key)).slice(0, 6)
        : run.kind !== 'design' || run.photo_mode === 'auto'
        ? (post.media || []).filter((m: { mime?: string; design?: boolean }) => String(m.mime).startsWith('image/') && !m.design).map((m: { key: string }) => m.key).slice(0, 2)
        : run.photo_mode === 'own' && run.photo_key ? [run.photo_key] : [],
      reuse_photo: lastPhoto?.photo_key && ownKey(run, lastPhoto.photo_key) ? lastPhoto.photo_key : null,
    },
  });
}

async function usage(run: Record<string, any>, body: Record<string, any>) {
  const input = Math.max(0, Math.round(Number(body.input) || 0));
  const output = Math.max(0, Math.round(Number(body.output) || 0));
  const images = Math.max(0, Math.round(Number(body.images) || 0));
  let cost: number | null = null;
  if (run.managed) {
    const { data: m } = await adminClient().rpc('managed_ai_access');
    cost = input * Number(m?.design_input_price_per_mtok || 0) / 1e6 + output * Number(m?.design_output_price_per_mtok || 0) / 1e6
      + images * Number(m?.image_price_each || 0);
  }
  await adminClient().from('ai_usage').insert({
    user_id: run.user_id, client_id: run.client_id, feature: run.kind === 'design' && body.feature === 'design_carousel' ? 'design_carousel' : ({ design: 'design', style: 'style_guide', edit: 'design_edit', manual: 'design_manual' } as Record<string, string>)[run.kind],
    provider: String(body.provider || '').slice(0, 20), model: String(body.model || '').slice(0, 100), managed: run.managed,
    input_tokens: input, output_tokens: output, images, cost_usd: cost, credits: body.first ? run.credits : 0, ok: body.ok !== false,
  });
  return json({ ok: true });
}

const ownKey = (run: Record<string, any>, key: unknown) => typeof key === 'string' && key.startsWith(`u/${run.user_id}/c/${run.client_id}/`) && key.length < 200;

async function media(run: Record<string, any>, body: Record<string, any>) {
  if (!ownKey(run, body.key)) throw new HttpError('Bad key.');
  await adminClient().from('media_objects').upsert({
    key: body.key, user_id: run.user_id, client_id: run.client_id, mime: String(body.mime || 'image/png').slice(0, 40),
    bytes: Math.max(0, Math.round(Number(body.bytes) || 0)), name: String(body.name || 'design.png').slice(0, 120),
  });
  return json({ ok: true });
}

async function finish(run: Record<string, any>, body: Record<string, any>) {
  const db = adminClient();
  if (!body.ok) {
    const error = String(body.error || 'Something went wrong.').slice(0, 400);
    await db.from('design_runs').update({ status: 'failed', error, step: 'Failed' }).eq('id', run.id);
    if (run.kind === 'edit') await db.from('design_runs').update({ reply: 'Sorry, that change didn\'t work. Please try again.' }).eq('id', run.id);
    if (run.credits) await refundCredits(run.user_id, { managed: run.managed } as AiAccess, run.credits, ({ design: 'Design failed', style: 'Style guide failed', edit: 'Edit failed', manual: 'Edit failed' } as Record<string, string>)[run.kind]);
    if (run.kind === 'style') await db.from('client_styles').update({ status: 'failed', error }).eq('client_id', run.client_id);
    return json({ ok: true });
  }
  if (run.kind === 'style') {
    const guide = String(body.guide || '').trim().slice(0, 20000);
    if (!guide) return finish(run, { ok: false, error: 'The AI returned an empty style guide.' });
    await db.from('client_styles').update({
      guide, status: 'ready', error: null, built_at: new Date().toISOString(),
      site_shot_key: ownKey(run, body.site_shot_key) ? body.site_shot_key : null,
    }).eq('client_id', run.client_id);
    await db.from('design_runs').update({ status: 'ready', step: 'Done' }).eq('id', run.id);
    return json({ ok: true });
  }
  if (run.kind === 'edit' || run.kind === 'manual') {
    const reply = String(body.reply || '').trim().slice(0, 2000) || 'Done.';
    if (!body.png_key) {
      // Nothing changed (e.g. the request was off-brand): answer, and give the credits back.
      await db.from('design_runs').update({ status: 'ready', step: 'Done', reply }).eq('id', run.id);
      if (run.credits) await refundCredits(run.user_id, { managed: run.managed } as AiAccess, run.credits, 'Edit made no change');
      return json({ ok: true });
    }
    if (!ownKey(run, body.png_key)) throw new HttpError('Bad design file.');
    const html = String(body.html || '').slice(0, 200000);
    const photoKey = ownKey(run, body.photo_key) ? body.photo_key : null;
    if (run.slide_index != null) {
      // The new version is the whole carousel with this one slide changed.
      const { data: parent } = await db.from('design_runs').select('slides, slide_html').eq('id', run.parent_id).single();
      const slides = [...(parent?.slides || [])];
      const slideHtml = [...(parent?.slide_html || [])];
      slides[run.slide_index] = { png_key: body.png_key, photo_key: photoKey, photo_ai: Boolean(body.photo_ai) };
      slideHtml[run.slide_index] = html;
      await db.from('design_runs').update({
        status: 'ready', step: 'Done', reply, slides, slide_html: slideHtml, html: slideHtml[0], png_key: slides[0].png_key,
        photo_key: slides[0].photo_key, photo_ai: Boolean(slides[0].photo_ai), photo_ok: true,
      }).eq('id', run.id);
      return json({ ok: true });
    }
    await db.from('design_runs').update({
      status: 'ready', step: 'Done', reply, html, png_key: body.png_key,
      photo_key: photoKey, photo_ai: Boolean(body.photo_ai), photo_ok: true,
    }).eq('id', run.id);
    return json({ ok: true });
  }
  let carouselFields = {};
  if (Array.isArray(body.slides)) {
    const slides = body.slides.slice(0, 10).map((x: Record<string, any>) => ({ png_key: x.png_key, photo_key: ownKey(run, x.photo_key) ? x.photo_key : null, photo_ai: Boolean(x.photo_ai) }));
    if (!slides.length || slides.some((x: Record<string, any>) => !ownKey(run, x.png_key))) throw new HttpError('Bad design file.');
    const slideHtml = slides.map((_: unknown, i: number) => String(body.slide_html?.[i] || '').slice(0, 150000));
    carouselFields = { slides, slide_html: slideHtml };
    body.png_key = slides[0].png_key; body.photo_key = slides[0].photo_key; body.photo_ai = slides[0].photo_ai; body.html = slideHtml[0];
  }
  if (!ownKey(run, body.png_key)) throw new HttpError('Bad design file.');
  await db.from('design_runs').update({
    ...carouselFields,
    status: 'ready', step: 'Done', html: String(body.html || '').slice(0, 200000), png_key: body.png_key,
    photo_key: ownKey(run, body.photo_key) ? body.photo_key : null, photo_ai: Boolean(body.photo_ai),
    photo_ok: typeof body.photo_ok === 'boolean' ? body.photo_ok : null,
    score: Number.isFinite(Number(body.score)) ? Math.round(Number(body.score)) : null,
    issues: Array.isArray(body.issues) ? body.issues.slice(0, 12).map((i: unknown) => String(i).slice(0, 300)) : [],
    rationale: String(body.rationale || '').slice(0, 400),
  }).eq('id', run.id);
  return json({ ok: true });
}

Deno.serve(async (req) => {
  const options = handleOptions(req); if (options) return options;
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const action = new URL(req.url).pathname.split('/').filter(Boolean).pop();
  try {
    if (action === 'start') return await start(req);
    const body = await req.json().catch(() => ({}));
    const run = await runFor(req, body);
    if (action === 'context') return await context(run);
    if (action === 'access') {
      // The step name rides along with the key request (fewer calls per run).
      if (body.step) await adminClient().from('design_runs').update({ step: String(body.step).slice(0, 60) }).eq('id', run.id);
      const a = await designAccess(run.user_id);
      return json({ managed: a.managed, design: a.design, image: a.image });
    }
    if (action === 'progress') {
      await adminClient().from('design_runs').update({ step: String(body.step || '').slice(0, 60) }).eq('id', run.id);
      return json({ ok: true });
    }
    if (action === 'usage') return await usage(run, body);
    if (action === 'media') return await media(run, body);
    if (action === 'charge') return await charge(run, body);
    if (action === 'finish') return await finish(run, body);
    return json({ error: 'Not found' }, 404);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    const status = error instanceof HttpError ? error.status : message === 'Unauthorized' ? 401 : 500;
    return json({ error: message }, status);
  }
});
