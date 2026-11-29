/**
 * Landing page → "Request early access" (public, no login). Saves the request and emails the
 * admins. One request per email address per day; a hidden field catches most bots.
 */
import { adminClient } from '../_shared/auth.ts';
import { json, handleOptions } from '../_shared/http.ts';
import { escapeHtml, sendEmail } from '../_shared/email.ts';
import { cleanRequest } from '../_shared/accessShape.ts';

Deno.serve(async (req) => {
  const options = handleOptions(req); if (options) return options;
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  let input;
  try {
    input = cleanRequest(await req.json().catch(() => ({})));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Please check the form.';
    return message === 'spam' ? json({ ok: true }) : json({ error: message }, 400);
  }
  const db = adminClient();
  const since = new Date(Date.now() - 86400_000).toISOString();
  const { count } = await db.from('access_requests').select('id', { count: 'exact', head: true }).ilike('email', input.email).gt('created_at', since);
  if (count) return json({ ok: true }); // already asked today
  const { error } = await db.from('access_requests').insert(input);
  if (error) return json({ error: 'Could not send your request. Try again in a minute.' }, 500);

  try {
    const { data: admins } = await db.rpc('admin_emails');
    const appUrl = (Deno.env.get('APP_URL') || 'https://mosscal.ilanborowski.com').replace(/\/$/, '');
    const rows = [['Name', input.name], ['Email', input.email], ['Business', input.business], ['Clients', input.clients], ['Message', input.message]].filter(([, v]) => v);
    const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#1d2433;max-width:520px">
<p style="font-size:18px;font-weight:600">New early access request</p>
${rows.map(([k, v]) => `<p style="margin:4px 0"><strong>${k}:</strong> ${escapeHtml(v).replace(/\n/g, '<br>')}</p>`).join('')}
<p style="margin-top:20px"><a href="${appUrl}/admin?tab=requests" style="color:#1B7069">See all requests</a></p></div>`;
    const text = `New early access request\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nSee all requests: ${appUrl}/admin?tab=requests`;
    // deno-lint-ignore no-explicit-any
    const list = ((admins || []) as any[]).map((a) => (typeof a === 'string' ? a : a?.admin_emails)).filter(Boolean);
    for (const to of list) await sendEmail({ to, subject: `Early access request: ${input.name}`, html, text, replyTo: input.email });
  } catch (err) {
    console.warn('access request email failed', err instanceof Error ? err.message : err);
  }
  return json({ ok: true });
});
