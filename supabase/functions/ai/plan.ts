/**
 * "Plan month with AI": drafts every open slot for one client and month.
 * Body: { client_id, month: 'YYYY-MM', slots: [ISO times], replace_drafts?: boolean }
 * The browser works out the open slots from the client's rules; this function re-checks them.
 * Cost with Mosscal AI: CREDITS_PER_POST credits per drafted post, refunded for any that fail.
 */
import { adminClient, authenticatedContext } from '../_shared/auth.ts';
import { aiAccessFor, callJson, fence, logUsage, refundCredits, spendCredits } from '../_shared/ai.ts';
import { json } from '../_shared/http.ts';
import { readWebsite } from '../_shared/site.ts';
import { brandText, cleanPlannedPost, PLAN_SCHEMA, PLAN_SYSTEM, planPrompt, platformsFor } from '../_shared/planShape.ts';

const CREDITS_PER_POST = 2;
const BATCH = 5; // batches run side by side so a whole month finishes well inside the time limit
const MAX_SLOTS = 40;
const VIDEO = ['reel', 'story', 'video'];

class HttpError extends Error { constructor(message: string, public status = 400) { super(message); } }

export async function handlePlan(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  let charged = 0; let access: Awaited<ReturnType<typeof aiAccessFor>> | null = null; let userId = '';
  try {
    const { user, userClient } = await authenticatedContext(req);
    userId = user.id;
    const body = await req.json().catch(() => ({}));
    const month = String(body.month || '');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new HttpError('Pick a month.');

    const { data: entitlement } = await userClient.rpc('current_entitlement');
    if (!entitlement?.is_active) throw new HttpError('Your plan is not active. Choose a plan to keep using AI.', 402);

    // RLS: the user can only read their own client.
    const { data: client } = await userClient.from('clients').select('*').eq('id', body.client_id).is('archived_at', null).maybeSingle();
    if (!client) throw new HttpError('Client not found.', 404);
    const rules = { timezone: 'America/New_York', platforms: ['instagram', 'facebook'], formats: ['single_image'], ...(client.rules || {}) };
    const db = adminClient();

    // Learn about the client before touching anything, so a refusal loses no drafts.
    const [{ data: monthRow }, site] = await Promise.all([
      db.from('content_months').select('brief').eq('client_id', client.id).eq('month', month).maybeSingle(),
      readWebsite(client.website),
    ]);
    const brand = brandText(client.brand);
    if (brand.length < 60 && !site.text) {
      throw new HttpError(`There isn't enough about ${client.name} to plan posts yet. Add their website, or fill in "What they do" and "Voice" under Client settings → Brand, then try again.`);
    }
    access = await aiAccessFor(user.id);

    if (body.replace_drafts) {
      await db.from('posts').delete().eq('user_id', user.id).eq('client_id', client.id).eq('month', month)
        .eq('drafted_by_ai', true).eq('version', 1).eq('client_status', 'not_shared').eq('media', '[]');
    }
    const { data: existing } = await db.from('posts').select('scheduled_for, post_type, topic, format').eq('user_id', user.id).eq('client_id', client.id).eq('month', month);
    const taken = new Set((existing || []).filter((p) => p.scheduled_for).map((p) => new Date(p.scheduled_for).toISOString()));
    const toIso = (s: unknown) => { try { return new Date(String(s)).toISOString(); } catch { return ''; } };
    const requested: string[] = (Array.isArray(body.slots) ? body.slots : []).map(toIso);
    // Only times inside the chosen month (with a day of slack for time zones), not already taken.
    const inMonth = (iso: string) => { const t = Date.parse(iso); const [y, m] = month.split('-').map(Number); return t >= Date.UTC(y, m - 1, 0) && t < Date.UTC(y, m, 2); };
    const open = [...new Set(requested)].filter((iso) => iso && inMonth(iso) && !taken.has(iso)).sort().slice(0, MAX_SLOTS);
    if (!open.length) return json({ created: 0, message: 'Every slot this month already has a post.' });

    const want = open.length * CREDITS_PER_POST;
    if (!(await spendCredits(user.id, access, want, `Plan ${month} for ${client.name}`))) {
      throw new HttpError(`Planning ${open.length} posts needs ${want} AI credits. Add credits, upgrade, or use your own AI key in Settings.`, 402);
    }
    charged = want;

    const already = (existing || []).filter((p) => p.topic).map((p) => ({ post_type: p.post_type, topic: p.topic }));
    const reelsLeft = { n: Math.max(0, Number(rules.max_reels_per_month ?? 3) - (existing || []).filter((p) => VIDEO.includes(p.format)).length) };
    const rows: Record<string, unknown>[] = [];
    let inTokens = 0; let outTokens = 0; let failure = '';
    const batches: { n: number; at: string; platforms: string[] }[][] = [];
    for (let i = 0; i < open.length; i += BATCH) {
      batches.push(open.slice(i, i + BATCH).map((at, j) => ({ n: j + 1, at, platforms: platformsFor('', rules) })));
    }
    // Each batch gets a share of the remaining reels so parallel batches don't overspend them.
    const reelShare = (k: number) => Math.floor(reelsLeft.n / batches.length) + (k < reelsLeft.n % batches.length ? 1 : 0);
    const results = await Promise.allSettled(batches.map((chunk, k) => callJson(access!, {
      system: PLAN_SYSTEM,
      user: planPrompt({ clientName: client.name, brand, website: site.text, links: site.links, rules, month, brief: monthRow?.brief || '', slots: chunk, already, reelsLeft: reelShare(k), fence })
        + (batches.length > 1 ? `\n\nThis is part ${k + 1} of ${batches.length} of the month; other parts are written at the same time, so pick topics that suit these dates.` : ''),
      schema: PLAN_SCHEMA, maxTokens: 10000,
    })));
    results.forEach((result, k) => {
      if (result.status === 'rejected') { failure = result.reason instanceof Error ? result.reason.message : 'The AI did not answer.'; return; }
      inTokens += result.value.input; outTokens += result.value.output;
      const data = result.value.data;
      const bySlot = new Map((Array.isArray(data?.posts) ? data.posts : []).map((p: { slot: number }) => [Number(p?.slot), p]));
      const budget = { n: reelShare(k) };
      for (const slot of batches[k]) rows.push(cleanPlannedPost(bySlot.get(slot.n), slot, rules, site.links, budget));
    });

    const unused = (open.length - rows.length) * CREDITS_PER_POST;
    if (unused > 0) { await refundCredits(user.id, access, unused, `Plan ${month} for ${client.name}`); charged -= unused; }
    await logUsage({ user_id: user.id, client_id: client.id, feature: 'plan_month', provider: access.provider, model: access.model, managed: access.managed, input_tokens: inTokens, output_tokens: outTokens, credits: charged, ok: !failure });
    if (!rows.length) throw new HttpError(`The AI couldn't draft the month: ${failure}`, 502);

    const { error: insertError } = await db.from('posts').insert(rows.map((r) => ({ ...r, user_id: user.id, client_id: client.id, month })));
    if (insertError) {
      await refundCredits(user.id, access, charged, `Plan ${month} (not saved)`);
      throw insertError;
    }
    await db.from('content_months').upsert({ user_id: user.id, client_id: client.id, month, brief: monthRow?.brief || '', planned_at: new Date().toISOString() }, { onConflict: 'client_id,month' });

    return json({
      created: rows.length,
      credits_used: access.managed ? charged : 0,
      read_website: Boolean(site.text),
      message: failure ? `Drafted ${rows.length} of ${open.length} posts. The rest failed: ${failure}` : `Drafted ${rows.length} post${rows.length === 1 ? '' : 's'}.`,
    });
  } catch (error) {
    if (charged > 0 && access) await refundCredits(userId, access, charged, 'Plan month failed').catch(() => {});
    const message = error instanceof Error ? error.message : 'Unexpected error';
    const status = error instanceof HttpError ? error.status : message === 'Unauthorized' ? 401 : 500;
    return json({ error: message }, status);
  }
}
