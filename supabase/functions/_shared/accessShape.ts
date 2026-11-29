/** Landing page "Request early access": check what a visitor sent (tested). */
// deno-lint-ignore-file no-explicit-any
const clean = (v: unknown, max: number) => String(v ?? '').replace(/\u0000/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;
export const CLIENT_COUNTS = ['1-3', '4-10', '11-25', '26+'];

export function cleanRequest(input: any = {}) {
  if (clean(input.website, 200)) throw new Error('spam'); // a field only bots fill in
  const name = clean(input.name, 120);
  const email = clean(input.email, 254).toLowerCase();
  if (name.length < 2) throw new Error('Please add your name.');
  if (!EMAIL_RE.test(email)) throw new Error('Please check your email address.');
  const clients = CLIENT_COUNTS.includes(input.clients) ? input.clients : '';
  return { name, email, business: clean(input.business, 160), clients, message: String(input.message ?? '').replace(/\u0000/g, '').trim().slice(0, 2000) };
}
