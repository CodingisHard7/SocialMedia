/**
 * Lenient website input: "joespizza.com", "www.joespizza.com/menu" or a full https:// link
 * all work. Returns the cleaned https link, '' for empty, or throws if it isn't a web address.
 */
export function normalizeUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/+/, '')}`;
  let url;
  try { url = new URL(withScheme); } catch { throw new Error(`"${raw}" doesn't look like a web address.`); }
  // Needs a name and an ending, e.g. joespizza.com or shop.co.uk.
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(url.hostname)) {
    throw new Error(`"${raw}" doesn't look like a web address. Try something like joespizza.com.`);
  }
  return url.toString().replace(/\/$/, '');
}

/** For display: drop https:// and www. */
export const displayUrl = (url) => String(url || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '');
