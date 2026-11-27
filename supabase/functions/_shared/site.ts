/**
 * Read a client's website so the AI knows what the business actually does.
 * Home page plus up to 3 of its own service/about pages, as plain text.
 * (Mike learned this the hard way: planning from a business name alone goes wrong.)
 */
const SERVICE_PATH = /(service|what-we-do|solutions|products|about|offer|menu|treatments|procedures)/i;

function htmlToText(html: string) {
  return html
    .replace(/<(script|style|noscript|svg|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|br|section|article|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

function sameSiteLinks(html: string, base: URL) {
  const out = new Set<string>();
  for (const m of html.matchAll(/href=["']([^"'#]+)["']/gi)) {
    try {
      const u = new URL(m[1], base);
      if (u.hostname.replace(/^www\./, '') !== base.hostname.replace(/^www\./, '')) continue;
      if (/\.(png|jpe?g|gif|webp|svg|css|js|pdf|ico|xml)$/i.test(u.pathname)) continue;
      u.hash = ''; u.search = '';
      out.add(u.toString().replace(/\/$/, ''));
    } catch { /* skip */ }
    if (out.size >= 60) break;
  }
  return [...out];
}

async function fetchPage(url: string) {
  if (!isPublicHost(new URL(url).hostname)) return null;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MosscalBot/1.0)', Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(8000) });
  if (!res.ok || !(res.headers.get('content-type') || '').includes('html')) return null;
  return (await res.text()).slice(0, 600_000);
}

/** Only public web addresses: no local or private-network hosts. */
export function isPublicHost(host: string) {
  const h = host.toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return false;
  if (/^\[|^[0-9.]+$/.test(h)) return false; // raw IP addresses
  return /\.[a-z]{2,}$/.test(h);
}

export async function readWebsite(siteUrl: string): Promise<{ text: string; links: string[] }> {
  if (!siteUrl) return { text: '', links: [] };
  try {
    const base = new URL(siteUrl);
    if (!/^https?:$/.test(base.protocol) || !isPublicHost(base.hostname)) return { text: '', links: [] };
    const home = await fetchPage(base.toString());
    if (!home) return { text: '', links: [] };
    const links = sameSiteLinks(home, base);
    const more = links.filter((u) => SERVICE_PATH.test(new URL(u).pathname)).slice(0, 3);
    const pages = await Promise.all(more.map((u) => fetchPage(u).catch(() => null)));
    const parts = [`HOME PAGE (${base}):\n${htmlToText(home).slice(0, 7000)}`];
    pages.forEach((p, i) => { if (p) parts.push(`PAGE ${more[i]}:\n${htmlToText(p).slice(0, 2500)}`); });
    return { text: parts.join('\n\n').slice(0, 14000), links: [base.toString().replace(/\/$/, ''), ...links] };
  } catch {
    return { text: '', links: [] };
  }
}
