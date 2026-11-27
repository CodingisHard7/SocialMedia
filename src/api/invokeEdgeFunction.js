const sessionError = (cause) => {
  const error = new Error('Your session could not be verified. Please sign out and sign back in, then try again.');
  error.code = 'AUTH_SESSION_EXPIRED';
  error.cause = cause;
  return error;
};

const normalizeFunctionError = async (error) => {
  const response = error?.context instanceof Response ? error.context : null;
  const payload = response ? await response.clone().json().catch(() => null) : null;
  if (!payload?.error) {
    if (response && error && error.status == null) error.status = response.status;
    return error;
  }

  const functionError = new Error(payload.error);
  functionError.status = response.status;
  if (payload.code) functionError.code = payload.code;
  if (typeof payload.transient === 'boolean') functionError.transient = payload.transient;
  return functionError;
};

const isUnauthorizedError = (error) => (
  error?.status === 401
  || error?.code === 401
  || error?.code === '401'
  || error?.message?.trim().toLowerCase() === 'unauthorized'
);

export async function invokeEdgeFunction(client, name, body, options = {}) {
  const invokeOptions = {
    method: options.method || 'POST',
    ...(body === undefined ? {} : { body }),
  };
  const invokeOnce = async () => {
    const result = await client.functions.invoke(name, invokeOptions);
    return { ...result, error: result.error ? await normalizeFunctionError(result.error) : null };
  };

  const firstResult = await invokeOnce();
  if (!isUnauthorizedError(firstResult.error)) return firstResult;

  const { data: refreshed, error: refreshError } = await client.auth.refreshSession();
  if (refreshError || !refreshed?.session) {
    return { data: null, error: sessionError(refreshError || firstResult.error) };
  }

  const retryResult = await invokeOnce();
  if (isUnauthorizedError(retryResult.error)) {
    return { data: null, error: sessionError(retryResult.error) };
  }
  return retryResult;
}
