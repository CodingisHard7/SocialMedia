import { describe, expect, it, vi } from 'vitest';
import { invokeEdgeFunction } from './invokeEdgeFunction';

const functionError = (payload, status = 400) => ({
  context: new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  }),
});

describe('invokeEdgeFunction', () => {
  it('refreshes the session once and retries an unauthorized request', async () => {
    const invoke = vi.fn()
      .mockResolvedValueOnce({ data: null, error: functionError({ error: 'Unauthorized' }) })
      .mockResolvedValueOnce({ data: { selected_provider: 'managed' }, error: null });
    const refreshSession = vi.fn().mockResolvedValue({ data: { session: { access_token: 'renewed' } }, error: null });

    const result = await invokeEdgeFunction({ functions: { invoke }, auth: { refreshSession } }, 'ai-management', undefined, { method: 'GET' });

    expect(result).toEqual({ data: { selected_provider: 'managed' }, error: null });
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(invoke).toHaveBeenNthCalledWith(1, 'ai-management', { method: 'GET' });
    expect(invoke).toHaveBeenNthCalledWith(2, 'ai-management', { method: 'GET' });
  });

  it('returns an actionable error when the session cannot be renewed', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: null, error: functionError({ error: 'Unauthorized' }) });
    const refreshSession = vi.fn().mockResolvedValue({ data: { session: null }, error: new Error('Refresh token expired') });

    const result = await invokeEdgeFunction({ functions: { invoke }, auth: { refreshSession } }, 'ai-management');

    expect(result.error).toMatchObject({
      code: 'AUTH_SESSION_EXPIRED',
      message: 'Your session could not be verified. Please sign out and sign back in, then try again.',
    });
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('does not retry non-authentication failures and preserves safe error metadata', async () => {
    const invoke = vi.fn().mockResolvedValue({
      data: null,
      error: functionError({ error: 'Provider unavailable', code: 'provider_unavailable', transient: true }, 503),
    });
    const refreshSession = vi.fn();

    const result = await invokeEdgeFunction({ functions: { invoke }, auth: { refreshSession } }, 'llm-gateway', { prompt: 'test' });

    expect(result.error).toMatchObject({
      message: 'Provider unavailable',
      code: 'provider_unavailable',
      transient: true,
      status: 503,
    });
    expect(refreshSession).not.toHaveBeenCalled();
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});
