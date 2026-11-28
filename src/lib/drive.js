/**
 * Google Drive import with the Google Picker. The user signs in to Google in a popup and picks
 * files; the app only gets access to the files they pick (drive.file scope), downloads them in
 * the browser and uploads them like any other file.
 */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DRIVE_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const DRIVE_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
const MAX_IMAGE = 15 * 1048576;
const MAX_VIDEO = 100 * 1048576;

const loaded = new Map();
function loadScript(src) {
  if (!loaded.has(src)) {
    loaded.set(src, new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = resolve;
      s.onerror = () => { loaded.delete(src); reject(new Error('Google Drive couldn\'t load. Check your connection and try again.')); };
      document.head.appendChild(s);
    }));
  }
  return loaded.get(src);
}

let cached = null; // { token, expires }

/** A Google access token for the picked files, asking the user to sign in when needed. */
async function accessToken(clientId) {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  await loadScript('https://accounts.google.com/gsi/client');
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) { reject(new Error(r.error === 'access_denied' ? 'Google Drive access was not allowed.' : 'Google sign-in didn\'t finish.')); return; }
        cached = { token: r.access_token, expires: Date.now() + (Number(r.expires_in) || 3600) * 1000 };
        resolve(r.access_token);
      },
      error_callback: (e) => reject(new Error(e?.type === 'popup_closed' ? 'Google sign-in was closed.' : 'Google sign-in was blocked. Allow pop-ups and try again.')),
    });
    client.requestAccessToken();
  });
}

async function loadPicker() {
  await loadScript('https://apis.google.com/js/api.js');
  await new Promise((resolve, reject) => window.gapi.load('picker', { callback: resolve, onerror: () => reject(new Error('Google Drive couldn\'t load.')) }));
}

/** Which picked files can be imported, and why the others can't. Pure (tested). */
export function sortPicked(docs, { videos = false } = {}) {
  const ok = []; const skipped = [];
  for (const d of docs || []) {
    const mime = String(d.mimeType || '');
    const size = Number(d.sizeBytes) || 0;
    const isImage = DRIVE_IMAGE_TYPES.includes(mime);
    const isVideo = videos && DRIVE_VIDEO_TYPES.includes(mime);
    if (!isImage && !isVideo) skipped.push(`${d.name}: only JPG, PNG or WebP${videos ? ' images, or MP4, MOV or WebM videos' : ' photos'}`);
    else if (size > (isVideo ? MAX_VIDEO : MAX_IMAGE)) skipped.push(`${d.name}: too large (${isVideo ? 'videos up to 100 MB' : 'images up to 15 MB'})`);
    else ok.push({ id: d.id, name: d.name, mimeType: mime });
  }
  return { ok, skipped };
}

/**
 * The Picker lives outside our open dialogs, which block clicks and pull focus back. While it is
 * open, events that start in the Picker don't reach the dialogs (see the .picker-dialog CSS too).
 */
function shieldPicker() {
  const inPicker = (n) => n instanceof Element && Boolean(n.closest('.picker-dialog, .picker-dialog-bg, .picker'));
  const stop = (e) => { if (inPicker(e.target) || inPicker(e.relatedTarget)) e.stopImmediatePropagation(); };
  const types = ['focusin', 'focusout', 'pointerdown', 'mousedown', 'touchstart', 'keydown'];
  types.forEach((t) => window.addEventListener(t, stop, true));
  return () => types.forEach((t) => window.removeEventListener(t, stop, true));
}

/** What the browser blocked while Drive was opening (shown in the error, so problems can be fixed). */
function watchBlocked() {
  const blocked = new Set();
  const on = (e) => blocked.add(`${e.violatedDirective} ${String(e.blockedURI).slice(0, 80)}`);
  document.addEventListener('securitypolicyviolation', on);
  return { list: () => [...blocked].join('; '), stop: () => document.removeEventListener('securitypolicyviolation', on) };
}

const withTimeout = (promise, ms, message) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(message)), ms))]);

/** Open the Google Picker. Resolves with the picked files (empty if cancelled). */
export async function pickFromDrive(config, opts = {}) {
  const blocked = watchBlocked();
  try {
    return await openPicker(config, opts, blocked);
  } catch (err) {
    const why = blocked.list();
    throw new Error(why ? `${err.message} (blocked: ${why})` : err.message);
  } finally {
    blocked.stop();
  }
}

async function openPicker(config, { multiple = false, videos = false }) {
  const [token] = await Promise.all([
    withTimeout(accessToken(config.client_id), 180_000, 'Google sign-in didn\'t finish.'),
    withTimeout(loadPicker(), 30_000, 'Google Drive couldn\'t load.'),
  ]);
  const { google } = window;
  const types = [...DRIVE_IMAGE_TYPES, ...(videos ? DRIVE_VIDEO_TYPES : [])].join(',');
  const unshield = shieldPicker();
  return new Promise((resolve, reject) => {
    // If the picker never reports that it loaded, stop waiting and say so.
    let loadedYet = false;
    const timer = setTimeout(() => { if (!loadedYet) { unshield(); document.querySelectorAll('.picker-dialog, .picker-dialog-bg').forEach((el) => el.remove()); reject(new Error('Google Drive didn\'t open.')); } }, 25_000);
    const done = (value) => { clearTimeout(timer); unshield(); resolve(value); };
    const view = new google.picker.DocsView(google.picker.ViewId.DOCS).setMimeTypes(types).setIncludeFolders(true).setSelectFolderEnabled(false);
    const builder = new google.picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(token)
      .setDeveloperKey(config.api_key)
      .setTitle(multiple ? 'Pick photos' : 'Pick a photo')
      .setSize(Math.min(1051, window.innerWidth), Math.min(650, window.innerHeight))
      .setCallback((data) => {
        const action = data[google.picker.Response.ACTION];
        if (action === google.picker.Action.LOADED) loadedYet = true;
        if (action === google.picker.Action.PICKED) done({ token, docs: data[google.picker.Response.DOCUMENTS] || [] });
        else if (action === google.picker.Action.CANCEL) done({ token, docs: [] });
      });
    if (config.app_id) builder.setAppId(config.app_id);
    if (multiple) builder.enableFeature(google.picker.Feature.MULTISELECT_ENABLED);
    builder.build().setVisible(true);
  });
}

/** Download one picked file as a File, ready to upload. */
export async function downloadFromDrive(token, file) {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${file.name} couldn't be downloaded from Google Drive (${res.status}).`);
  const blob = await res.blob();
  return new File([blob], file.name, { type: file.mimeType });
}
