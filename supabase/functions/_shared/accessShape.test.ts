const assertEquals = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };
const assertThrows = (fn: () => unknown, msg?: string) => { try { fn(); } catch (e) { if (msg && !(e as Error).message.includes(msg)) throw e; return; } throw new Error('expected an error'); };
import { cleanRequest } from './accessShape.ts';

Deno.test('early access requests are checked', () => {
  assertEquals(cleanRequest({ name: '  Ana  Ruiz ', email: 'Ana@X.co', business: 'Ana Social', clients: '4-10', message: 'Hi' }),
    { name: 'Ana Ruiz', email: 'ana@x.co', business: 'Ana Social', clients: '4-10', message: 'Hi' });
  assertEquals(cleanRequest({ name: 'Bo', email: 'b@x.co', clients: 'lots' }).clients, '');
  assertThrows(() => cleanRequest({ name: 'A', email: 'a@x.co' }), 'name');
  assertThrows(() => cleanRequest({ name: 'Ana', email: 'nope' }), 'email');
  assertThrows(() => cleanRequest({ name: 'Ana', email: 'a@x.co', website: 'http://spam' }), 'spam');
});
