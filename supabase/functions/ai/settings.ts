/**
 * Settings → AI. GET: which AI powers the account (never returns the key).
 * PUT: switch to Mosscal AI, or save the user's own key (checked with the provider first).
 */
import { adminClient, authenticatedContext } from '../_shared/auth.ts';
import { DEFAULT_MODELS, managedAccess, type Provider } from '../_shared/ai.ts';
import { json } from '../_shared/http.ts';

const PROVIDERS: Provider[] = ['openai', 'anthropic', 'google'];

async function checkKey(provider: Provider, apiKey: string) {
  const res = provider === 'openai'
    ? await fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${apiKey}` } })
    : provider === 'anthropic'
      ? await fetch('https://api.anthropic.com/v1/models?limit=1', { headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' } })
      : await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': apiKey } });
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? 'That key was not accepted by the provider.' : `Could not check the key (${res.status}).`);
}

export async function handleSettings(req: Request): Promise<Response> {
  try {
    const { user } = await authenticatedContext(req);
    const db = adminClient();

    if (req.method === 'GET') {
      const { data } = await db.from('ai_settings').select('provider, model, credential_secret_id, updated_at').eq('user_id', user.id).maybeSingle();
      const managed = await managedAccess();
      return json({
        provider: data?.provider || 'managed',
        model: data?.model || null,
        has_key: Boolean(data?.credential_secret_id),
        managed_available: Boolean(managed),
        default_models: DEFAULT_MODELS,
      });
    }
    if (req.method !== 'PUT') return json({ error: 'Method not allowed' }, 405);

    const body = await req.json().catch(() => ({}));
    const { data: existing } = await db.from('ai_settings').select('provider, credential_secret_id').eq('user_id', user.id).maybeSingle();
    if (body.provider === 'managed') {
      if (existing?.credential_secret_id) await db.rpc('forget_secret', { secret_id: existing.credential_secret_id });
      await db.from('ai_settings').upsert({ user_id: user.id, provider: 'managed', model: null, credential_secret_id: null });
      return json({ provider: 'managed', has_key: false });
    }
    if (!PROVIDERS.includes(body.provider)) return json({ error: 'Choose OpenAI, Anthropic or Google.' }, 400);
    const provider = body.provider as Provider;
    const model = typeof body.model === 'string' && body.model.trim() ? body.model.trim().slice(0, 100) : DEFAULT_MODELS[provider];
    const apiKey = typeof body.api_key === 'string' ? body.api_key.trim() : '';

    const update: Record<string, unknown> = { user_id: user.id, provider, model };
    if (apiKey) {
      if (apiKey.length < 20) return json({ error: 'That does not look like a complete API key.' }, 400);
      await checkKey(provider, apiKey);
      const { data: secretId, error: secretError } = await db.rpc('store_secret', { existing_id: existing?.credential_secret_id || null, secret_value: apiKey, secret_name: `user-ai-key-${user.id}` });
      if (secretError) throw secretError;
      update.credential_secret_id = secretId;
    } else if (existing?.provider !== provider || !existing?.credential_secret_id) {
      return json({ error: 'Paste your API key.' }, 400);
    }
    const { error } = await db.from('ai_settings').upsert(update);
    if (error) throw error;
    return json({ provider, model, has_key: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return json({ error: message }, message === 'Unauthorized' ? 401 : 400);
  }
}
