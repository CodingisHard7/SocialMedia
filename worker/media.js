// Media rules shared by the Worker (and mirrored in src/lib/media.js for the browser).

export const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
export const VIDEO_TYPES = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
export const FONT_TYPES = { 'font/woff2': 'woff2', 'font/woff': 'woff', 'font/ttf': 'ttf', 'font/otf': 'otf' };
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_FONT_BYTES = 5 * 1024 * 1024;
// Cloudflare Workers accept request bodies up to 100 MB.
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v) => UUID.test(String(v || ''));

/** Checks a file before it is stored. Returns { ext } or throws a readable error. */
export function checkUpload(mime, bytes) {
  const type = String(mime || '').split(';')[0].trim().toLowerCase();
  const ext = IMAGE_TYPES[type] || VIDEO_TYPES[type] || FONT_TYPES[type];
  if (!ext) throw new Error('Only PNG, JPG or WebP images, MP4, MOV or WebM videos, and WOFF2, WOFF, TTF or OTF fonts can be uploaded.');
  if (!Number.isFinite(bytes) || bytes <= 0) throw new Error('The file is empty.');
  if (FONT_TYPES[type]) {
    if (bytes > MAX_FONT_BYTES) throw new Error('Font files can be up to 5 MB.');
    return { type, ext, isVideo: false, isFont: true };
  }
  const isVideo = Boolean(VIDEO_TYPES[type]);
  const max = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (bytes > max) throw new Error(`${isVideo ? 'Videos' : 'Images'} can be up to ${Math.round(max / 1048576)} MB.`);
  return { type, ext, isVideo };
}

/** Storage key: u/<user>/c/<client>/<random>.<ext>. The random part makes links unguessable. */
export function mediaKey(userId, clientId, ext, random = crypto.randomUUID()) {
  if (!isUuid(userId) || !isUuid(clientId)) throw new Error('Invalid owner');
  return `u/${userId}/c/${clientId}/${random}.${ext}`;
}

/** Only keys this app writes may be served or deleted. */
export function isMediaKey(key) {
  return /^u\/[0-9a-f-]{36}\/c\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(png|jpg|webp|mp4|mov|webm|woff2|woff|ttf|otf)$/i.test(String(key || ''));
}

export function cleanFileName(name) {
  return String(name || '').replace(/[^\w.\- ()]/g, '').slice(0, 120) || 'file';
}
