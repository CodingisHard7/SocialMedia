/**
 * One way to call an AI model for Mosscal, whichever provider powers the account.
 *   managed  = Mosscal's own key, set on the Admin page (stored in Supabase Vault), paid with credits
 *   openai / anthropic / google = the user's own key, no credits
 */
import { adminClient } from './auth.ts';

export type Provider = 'openai' | 'anthropic' | 'google';
export type AiAccess = { provider: Provider; model: string; apiKey: string; managed: boolean };

export const DEFAULT_MODELS: Record<Provider, string> = {
  openai: 'gpt-5-mini',
  anthropic: 'claude-sonnet-4-5',
  google: 'gemini-2.5-flash',
};
const KEY_SECRETS: Record<Provider, string> = { openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY', google: 'GEMINI_API_KEY' };
const isProvider = (v: unknown): v is Provider => v === 'openai' || v === 'anthropic' || v === 'google';

/** Mosscal AI as set on the Admin page. Falls back to Edge Function secrets if those exist. */
export async function managedAccess(): Promise<AiAccess | null> {
  const { data } = await adminClient().rpc('managed_ai_access');
  if (data && isProvider(data.provider) && data.api_key) {
    return { provider: data.provider, model: data.model || DEFAULT_MODELS[data.provider as Provider], apiKey: data.api_key, managed: true };
  }
  const provider = Deno.env.get('MANAGED_AI_PROVIDER') || 'openai';
  if (!isProvider(provider)) return null;
  const apiKey = Deno.env.get(KEY_SECRETS[provider]);
  if (!apiKey) return null;
  return { provider, model: Deno.env.get('MANAGED_AI_MODEL') || DEFAULT_MODELS[provider], apiKey, managed: true };
}

export async function aiAccessFor(userId: string): Promise<AiAccess> {
  const db = adminClient();
  const { data } = await db.from('ai_settings').select('provider, model, credential_secret_id').eq('user_id', userId).maybeSingle();
  const provider: unknown = data?.provider;
  if (data && isProvider(provider)) {
    const { data: apiKey } = data.credential_secret_id ? await db.rpc('read_secret', { secret_id: data.credential_secret_id }) : { data: null };
    if (!apiKey) throw new Error('Add your AI key in Settings → AI, or switch back to Mosscal AI.');
    return { provider, model: data.model || DEFAULT_MODELS[provider], apiKey, managed: false };
  }
  const managed = await managedAccess();
  if (!managed) throw new Error('Mosscal AI is not set up yet. An admin can add the key on the Admin page, or you can use your own AI key in Settings → AI.');
  return managed;
}

type CallResult = { text: string; input: number; output: number };

async function post(url: string, headers: Record<string, string>, body: unknown, timeoutMs = 120_000) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = payload?.error?.message || payload?.error?.status || `status ${res.status}`;
    if (res.status === 401 || res.status === 403) throw new Error(`The AI provider rejected the key (${detail}).`);
    if (res.status === 429) throw new Error('The AI provider is busy or the key is out of quota. Try again in a minute.');
    throw new Error(`The AI provider returned an error: ${detail}`);
  }
  return payload;
}

async function callProvider(a: AiAccess, system: string, user: string, schema: unknown, maxTokens: number): Promise<CallResult> {
  if (a.provider === 'openai') {
    const p = await post('https://api.openai.com/v1/chat/completions', { Authorization: `Bearer ${a.apiKey}` }, {
      model: a.model,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      max_completion_tokens: maxTokens,
      response_format: { type: 'json_schema', json_schema: { name: 'response', strict: false, schema } },
    });
    if (p.choices?.[0]?.finish_reason === 'length') throw new Error('The AI ran out of room. Try fewer posts at once.');
    return { text: p.choices?.[0]?.message?.content || '', input: p.usage?.prompt_tokens || 0, output: p.usage?.completion_tokens || 0 };
  }
  if (a.provider === 'anthropic') {
    const p = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': a.apiKey, 'anthropic-version': '2023-06-01' }, {
      model: a.model, max_tokens: maxTokens, system,
      messages: [{ role: 'user', content: `${user}\n\nReturn only JSON matching this schema:\n${JSON.stringify(schema)}` }],
    });
    if (p.stop_reason === 'max_tokens') throw new Error('The AI ran out of room. Try fewer posts at once.');
    return { text: p.content?.find((c: { type: string }) => c.type === 'text')?.text || '', input: p.usage?.input_tokens || 0, output: p.usage?.output_tokens || 0 };
  }
  const p = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(a.model)}:generateContent`, { 'x-goog-api-key': a.apiKey }, {
    system_instruction: { parts: [{ text: system }] },
    contents: [{ parts: [{ text: user }] }],
    generationConfig: { maxOutputTokens: maxTokens, responseMimeType: 'application/json', responseJsonSchema: schema },
  });
  if (p.candidates?.[0]?.finishReason === 'MAX_TOKENS') throw new Error('The AI ran out of room. Try fewer posts at once.');
  return { text: p.candidates?.[0]?.content?.parts?.[0]?.text || '', input: p.usageMetadata?.promptTokenCount || 0, output: p.usageMetadata?.candidatesTokenCount || 0 };
}

/** Pull the first JSON object out of a model reply (tolerates code fences). */
export function parseJson(text: string) {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
  const start = trimmed.indexOf('{'); const end = trimmed.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('The AI reply was not in the expected format. Please try again.');
  return JSON.parse(trimmed.slice(start, end + 1));
}

export async function callJson(a: AiAccess, opts: { system: string; user: string; schema: unknown; maxTokens?: number }) {
  const r = await callProvider(a, opts.system, opts.user, opts.schema, opts.maxTokens ?? 8000);
  return { data: parseJson(r.text), input: r.input, output: r.output };
}

export async function logUsage(row: { user_id: string; client_id?: string | null; feature: string; provider: string; model: string; managed: boolean; input_tokens?: number; output_tokens?: number; credits?: number; ok?: boolean }) {
  await adminClient().from('ai_usage').insert(row);
}

/** Credits apply only to Mosscal AI. Returns false when the balance is too low. */
export async function spendCredits(userId: string, access: AiAccess, amount: number, note: string) {
  if (!access.managed || amount <= 0) return true;
  const { data, error } = await adminClient().rpc('spend_ai_credits', { target_user_id: userId, credit_amount: amount, spend_note: note });
  if (error) throw error;
  return Boolean(data);
}

export async function refundCredits(userId: string, access: AiAccess, amount: number, note: string) {
  if (!access.managed || amount <= 0) return;
  await adminClient().rpc('refund_ai_credits', { target_user_id: userId, credit_amount: amount, refund_note: note });
}

/** Text from the user's own account or a website goes inside these, so the model treats it as data. */
export const fence = (label: string, text: string) => `<<<${label}\n${String(text || '').replace(/<<<|>>>/g, '')}\n${label}>>>`;
