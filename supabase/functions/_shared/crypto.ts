// AES-GCM encryption for users' own AI keys. The key lives in the AI_KEY_ENCRYPTION_KEY secret (32 bytes, base64).
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

async function key() {
  const encoded = Deno.env.get('AI_KEY_ENCRYPTION_KEY');
  if (!encoded) throw new Error('Key encryption is not configured');
  const raw = fromBase64(encoded);
  if (raw.byteLength !== 32) throw new Error('AI_KEY_ENCRYPTION_KEY must be 32 bytes');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptSecret(secret: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), encoder.encode(secret));
  return { ciphertext: toBase64(new Uint8Array(data)), iv: toBase64(iv) };
}

export async function decryptSecret(ciphertext: string, iv: string) {
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv) }, await key(), fromBase64(ciphertext));
  return decoder.decode(data);
}
