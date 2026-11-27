/** Admin page "Test Mosscal AI": one tiny call with the saved key, so a typo shows up right away. */
import { authenticatedContext } from '../_shared/auth.ts';
import { callJson, logUsage, managedAccess } from '../_shared/ai.ts';
import { json } from '../_shared/http.ts';

export async function handleTest(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const { user, userClient } = await authenticatedContext(req);
    const { data: isAdmin } = await userClient.rpc('is_admin');
    if (!isAdmin) return json({ error: 'Admins only' }, 403);
    const access = await managedAccess();
    if (!access) return json({ error: 'No key saved for the chosen provider.' }, 400);
    const started = Date.now();
    const { data, input, output } = await callJson(access, {
      system: 'You are a connection test.',
      user: 'Reply with {"ok": true, "word": "<one cheerful word>"}.',
      schema: { type: 'object', properties: { ok: { type: 'boolean' }, word: { type: 'string' } }, required: ['ok', 'word'] },
      maxTokens: 2000,
    });
    await logUsage({ user_id: user.id, feature: 'admin_test', provider: access.provider, model: access.model, managed: true, input_tokens: input, output_tokens: output });
    return json({ ok: Boolean(data?.ok), word: String(data?.word || ''), provider: access.provider, model: access.model, ms: Date.now() - started });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Unexpected error' }, 400);
  }
}
