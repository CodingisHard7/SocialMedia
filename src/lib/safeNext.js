/** Only allow same-site paths as post-login destinations. */
export function safeNext(value, fallback = '/clients') {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return fallback;
  return value;
}
