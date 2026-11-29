/** Send one email through Cloudflare Email Service (set up on the Admin page), or Resend. False when neither is set up. */
import { adminClient } from './auth.ts';

export async function sendEmail(mail: { to: string; subject: string; html: string; text: string; replyTo?: string }) {
  const { data: saved } = await adminClient().rpc('email_access');
  const from = saved?.mail_from || Deno.env.get('MAIL_FROM') || 'notifications@ilanborowski.com';
  const cfToken = saved?.token || Deno.env.get('CLOUDFLARE_EMAIL_TOKEN');
  const cfAccount = saved?.account_id || Deno.env.get('CLOUDFLARE_ACCOUNT_ID');
  const resend = Deno.env.get('RESEND_API_KEY');
  let res: Response;
  if (cfToken && cfAccount) {
    res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfAccount}/email/sending/send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: { address: from, name: 'Mosscal' }, to: mail.to, subject: mail.subject, html: mail.html, text: mail.text }),
      signal: AbortSignal.timeout(10_000),
    });
  } else if (resend) {
    res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resend}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: `Mosscal <${from}>`, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text, ...(mail.replyTo ? { reply_to: mail.replyTo } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
  } else {
    return false;
  }
  if (!res.ok) console.warn('email failed', res.status, await res.text().catch(() => ''));
  return res.ok;
}

export const escapeHtml = (t: string) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
