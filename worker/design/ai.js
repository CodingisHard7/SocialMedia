/**
 * Model calls for design, on whichever provider the run uses. Designs need a model that
 * can see images (the client's posts, the photo, its own render).
 *   visionChat(access, { system, parts, maxTokens }) → { text, input, output }
 *   generatePhoto(image, prompt) → { bytes, mime, input, output }
 * A part is { type: 'text', text } or { type: 'image', mime, data } (base64).
 */

export function toBase64(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export const imagePart = (bytes, mime = 'image/jpeg') => ({ type: 'image', mime, data: toBase64(bytes) });

async function post(url, headers, body) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const payload = await res.json().catch(() => ({}));
    if (res.ok) return payload;
    const detail = payload?.error?.message || payload?.error?.status || `status ${res.status}`;
    if ([429, 500, 502, 503, 529].includes(res.status) && attempt < 3) { await new Promise((r) => setTimeout(r, 4000 * (attempt + 1))); continue; }
    if (res.status === 401 || res.status === 403) throw new Error(`The AI provider rejected the key (${detail}).`);
    throw new Error(`The AI provider returned an error: ${detail}`);
  }
  throw new Error('The AI provider is busy. Try again in a minute.');
}

export async function visionChat(a, { system, parts, maxTokens = 16000 }) {
  if (a.provider === 'openai') {
    const p = await post('https://api.openai.com/v1/chat/completions', { authorization: `Bearer ${a.apiKey}` }, {
      model: a.model, max_completion_tokens: maxTokens,
      messages: [{ role: 'system', content: system }, {
        role: 'user',
        content: parts.map((x) => (x.type === 'image'
          ? { type: 'image_url', image_url: { url: `data:${x.mime};base64,${x.data}`, detail: 'high' } }
          : { type: 'text', text: x.text })),
      }],
    });
    return { text: p.choices?.[0]?.message?.content || '', input: p.usage?.prompt_tokens || 0, output: p.usage?.completion_tokens || 0 };
  }
  if (a.provider === 'anthropic') {
    const p = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': a.apiKey, 'anthropic-version': '2023-06-01' }, {
      model: a.model, max_tokens: Math.min(maxTokens, 32000), system,
      messages: [{
        role: 'user',
        content: parts.map((x) => (x.type === 'image'
          ? { type: 'image', source: { type: 'base64', media_type: x.mime, data: x.data } }
          : { type: 'text', text: x.text })),
      }],
    });
    return { text: (p.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n'), input: p.usage?.input_tokens || 0, output: p.usage?.output_tokens || 0 };
  }
  const p = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(a.model)}:generateContent`, { 'x-goog-api-key': a.apiKey }, {
    system_instruction: { parts: [{ text: system }] },
    contents: [{ parts: parts.map((x) => (x.type === 'image' ? { inline_data: { mime_type: x.mime, data: x.data } } : { text: x.text })) }],
    generationConfig: { maxOutputTokens: maxTokens },
  });
  return {
    text: (p.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join(''),
    input: p.usageMetadata?.promptTokenCount || 0,
    output: (p.usageMetadata?.candidatesTokenCount || 0) + (p.usageMetadata?.thoughtsTokenCount || 0),
  };
}

/** A photorealistic portrait b-roll photo for a post (no text, ever). */
export async function generatePhoto(image, prompt) {
  const full = `${prompt} No text, no logos, no watermarks.`;
  if (image.provider === 'openai') {
    const p = await post('https://api.openai.com/v1/images/generations', { authorization: `Bearer ${image.apiKey}` }, {
      model: image.model, prompt: full, size: '1024x1536', quality: 'high', n: 1, output_format: 'jpeg', output_compression: 90,
    });
    const b64 = p.data?.[0]?.b64_json;
    if (!b64) throw new Error('The image model returned no photo.');
    return { bytes: fromBase64(b64), mime: 'image/jpeg', input: p.usage?.input_tokens || 0, output: p.usage?.output_tokens || 0 };
  }
  const p = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(image.model)}:generateContent`, { 'x-goog-api-key': image.apiKey }, {
    contents: [{ parts: [{ text: full }] }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '2:3' } },
  });
  const part = (p.candidates?.[0]?.content?.parts || []).find((x) => x.inlineData || x.inline_data);
  const data = part?.inlineData || part?.inline_data;
  if (!data?.data) throw new Error('The image model returned no photo.');
  return { bytes: fromBase64(data.data), mime: data.mimeType || data.mime_type || 'image/png', input: 0, output: 0 };
}
