import { requireSupabase } from '@/api/supabaseClient';
import { invokeEdgeFunction } from '@/api/invokeEdgeFunction';
import { normalizeRules } from '@/lib/rules';
import { normalizeBrand } from '@/lib/brand';
import { cleanPost } from '@/lib/post';
import { deleteMedia } from '@/lib/media';
import { startDesign } from '@/lib/design';
import { newReviewToken } from '@/lib/reviewStatus';
import { normalizeUrl } from '@/lib/url';

const unwrap = ({ data, error }) => {
  if (error) throw error;
  return data;
};

const db = () => requireSupabase();

export const backend = {
  auth: {
    async signIn(email, password) {
      return unwrap(await db().auth.signInWithPassword({ email, password }));
    },
    async signUp({ email, password, fullName }) {
      return unwrap(await db().auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName }, emailRedirectTo: `${window.location.origin}/auth/callback` },
      }));
    },
    async sendPasswordReset(email) {
      return unwrap(await db().auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth/callback?next=/settings` }));
    },
    async updatePassword(password) {
      return unwrap(await db().auth.updateUser({ password }));
    },
    /** Sign in or sign up with Google; Google sends the user back to /auth/callback. */
    async signInWithGoogle(next = '/') {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
      const { error } = await db().auth.signInWithOAuth({ provider: 'google', options: { redirectTo, queryParams: { prompt: 'select_account' } } });
      if (error) throw new Error(/not enabled|unsupported provider/i.test(error.message) ? 'Google sign-in isn\'t switched on yet.' : error.message);
    },
    async signOut() {
      await db().auth.signOut();
    },
  },

  billing: {
    status: async () => unwrap(await invokeEdgeFunction(db(), 'billing', undefined, { method: 'GET' })),
    portal: async () => unwrap(await invokeEdgeFunction(db(), 'billing', { action: 'portal-session' })),
  },

  ai: {
    settings: async () => unwrap(await invokeEdgeFunction(db(), 'ai/settings', undefined, { method: 'GET' })),
    saveSettings: async (body) => unwrap(await invokeEdgeFunction(db(), 'ai/settings', body, { method: 'PUT' })),
    planMonth: async ({ clientId, month, slots, replaceDrafts = false }) =>
      unwrap(await invokeEdgeFunction(db(), 'ai/plan', { client_id: clientId, month, slots, replace_drafts: replaceDrafts })),
    writePost: async ({ clientId, post, instruction }) =>
      unwrap(await invokeEdgeFunction(db(), 'ai/write', { client_id: clientId, post, instruction })),
    /** Brand fonts changed: rewrite only the style guide's Typography section. */
    updateStyleFonts: async (clientId) => unwrap(await invokeEdgeFunction(db(), 'ai/style-fonts', { client_id: clientId })),
  },

  admin: {
    isAdmin: async () => Boolean(unwrap(await db().rpc('is_admin'))),
    aiConfig: async () => unwrap(await db().rpc('admin_ai_config')),
    saveAiConfig: async ({ provider, model, inputPrice, outputPrice, apiKey }) => unwrap(await db().rpc('admin_save_ai_config', {
      new_provider: provider, new_model: model || null, new_input_price: Number(inputPrice) || 0, new_output_price: Number(outputPrice) || 0, new_key: apiKey || null,
    })),
    saveDesignConfig: async ({ designModel, designInput, designOutput, imageModel, imagePrice }) => unwrap(await db().rpc('admin_save_design_config', {
      new_design_model: designModel || null, new_design_input: Number(designInput) || 0, new_design_output: Number(designOutput) || 0,
      new_image_model: imageModel || null, new_image_price: Number(imagePrice) || 0,
    })),
    emailConfig: async () => unwrap(await db().rpc('admin_email_config')),
    postingConfig: async () => unwrap(await db().rpc('admin_posting_config')),
    savePostingConfig: async (key) => unwrap(await db().rpc('admin_save_posting_config', { new_key: key || null })),
    accessRequests: async () => unwrap(await db().rpc('admin_access_requests')),
    setAccessRequest: async (id, status) => unwrap(await db().rpc('admin_set_access_request', { target_id: id, new_status: status })),
    setupPostingWebhook: async () => unwrap(await invokeEdgeFunction(db(), 'posting/setup', {})),
    saveEmailConfig: async ({ accountId, mailFrom, token }) => unwrap(await db().rpc('admin_save_email_config', { new_account_id: accountId || null, new_mail_from: mailFrom || null, new_token: token || null })),
    saveDriveConfig: async ({ clientId, apiKey, appId }) => unwrap(await db().rpc('admin_save_drive_config', { new_client_id: clientId || null, new_api_key: apiKey || null, new_app_id: appId || null })),
    testAi: async () => unwrap(await invokeEdgeFunction(db(), 'ai/test', {})),
    users: async (days = 30) => unwrap(await db().rpc('admin_user_overview', { days })),
    usageByFeature: async (days = 30) => unwrap(await db().rpc('admin_usage_by_feature', { days })),
    adjustCredits: async (userId, amount, note) => unwrap(await db().rpc('admin_adjust_credits', { target_user_id: userId, credit_amount: amount, adjust_note: note || '' })),
    setAccess: async (userId, unlimited, extendTrialDays = 0) => unwrap(await db().rpc('admin_set_access', { target_user_id: userId, unlimited, extend_trial_days: extendTrialDays })),
  },

  drive: {
    config: async () => unwrap(await db().rpc('drive_config')) || { ready: false },
  },
  styles: {
    async get(clientId) {
      return unwrap(await db().from('client_styles').select('*').eq('client_id', clientId).maybeSingle());
    },
    /** Save the guide, example posts or AI photo switch (creates the row the first time). */
    async save(userId, clientId, patch) {
      const fields = {};
      if ('guide' in patch) { fields.guide = String(patch.guide || '').slice(0, 20000); fields.edited_at = new Date().toISOString(); }
      if ('reference_keys' in patch) fields.reference_keys = patch.reference_keys.slice(0, 8);
      if ('ai_photos' in patch) fields.ai_photos = Boolean(patch.ai_photos);
      const existing = unwrap(await db().from('client_styles').select('client_id').eq('client_id', clientId).maybeSingle());
      return existing
        ? unwrap(await db().from('client_styles').update(fields).eq('client_id', clientId).select().single())
        : unwrap(await db().from('client_styles').insert({ client_id: clientId, user_id: userId, ...fields }).select().single());
    },
  },

  design: {
    start: startDesign,
    async runs(postId) {
      return unwrap(await db().from('design_runs').select('id, kind, parent_id, instruction, reply, status, step, png_key, photo_key, photo_mode, photo_keys, slides, slide_index, source, score, issues, rationale, error, photo_ai, photo_ok, created_at')
        .eq('post_id', postId).in('kind', ['design', 'edit', 'manual']).order('created_at', { ascending: false }).limit(60));
    },
    /** Recent design runs for a client's posts, newest first (for the calendar badges). */
    async clientRuns(clientId) {
      return unwrap(await db().from('design_runs').select('post_id, status, png_key, created_at')
        .eq('client_id', clientId).in('kind', ['design', 'edit', 'manual']).or('status.eq.running,png_key.not.is.null').gt('created_at', new Date(Date.now() - 45 * 86400e3).toISOString())
        .order('created_at', { ascending: false }).limit(200));
    },
    /** A version's HTML, for the Edit tab's live preview. */
    async html(id) {
      return unwrap(await db().from('design_runs').select('html').eq('id', id).single())?.html || '';
    },
    /** One slide's HTML of a carousel design. */
    async slideHtml(id, index) {
      return unwrap(await db().from('design_runs').select('slide_html').eq('id', id).single())?.slide_html?.[index] || '';
    },
    async latestStyleRun(clientId) {
      return unwrap(await db().from('design_runs').select('id, status, step, error, created_at')
        .eq('client_id', clientId).eq('kind', 'style').order('created_at', { ascending: false }).limit(1).maybeSingle());
    },
  },

  storage: {
    status: async () => unwrap(await db().rpc('storage_status')),
  },

  profile: {
    async get(userId) {
      return unwrap(await db().from('profiles').select('*').eq('id', userId).single());
    },
    async update(userId, patch) {
      return unwrap(await db().from('profiles').update({ full_name: patch.full_name }).eq('id', userId).select().single());
    },
  },

  /** Landing page: "Request early access" (no login). */
  accessRequest: async (form) => unwrap(await invokeEdgeFunction(db(), 'access-request', form)),

  /** Posting through Zernio (see supabase/functions/posting). */
  posting: {
    channels: async (clientId) => unwrap(await invokeEdgeFunction(db(), 'posting/channels', { client_id: clientId })).channels,
    connect: async (clientId, platform) => unwrap(await invokeEdgeFunction(db(), 'posting/connect', { client_id: clientId, platform })).url,
    disconnect: async (clientId, accountId) => unwrap(await invokeEdgeFunction(db(), 'posting/disconnect', { client_id: clientId, account_id: accountId })).channels,
    schedule: async (postId) => unwrap(await invokeEdgeFunction(db(), 'posting/schedule', { post_id: postId })).post,
    unschedule: async (postId) => unwrap(await invokeEdgeFunction(db(), 'posting/unschedule', { post_id: postId })).post,
    refresh: async (postId) => unwrap(await invokeEdgeFunction(db(), 'posting/refresh', { post_id: postId })).post,
    markPosted: async (postId, posted, link = '') => unwrap(await db().rpc('mark_posted', { target_post_id: postId, posted, link })),
    setClient: async (clientId, patch) => {
      const allowed = Object.fromEntries(Object.entries(patch).filter(([k]) => ['posting_enabled', 'require_approval'].includes(k)));
      return unwrap(await db().from('clients').update(allowed).eq('id', clientId).select('id, posting_enabled, require_approval').single());
    },
  },

  /** The Notifications page: client activity on review links and finished designs, last 30 days. */
  notifications: {
    async list() {
      const since = new Date(Date.now() - 30 * 86400_000).toISOString();
      const [messages, runs, published] = await Promise.all([
        db().from('review_messages').select('id, post_id, client_id, author, kind, name, message, attachments, created_at, posts(topic, headline, media)')
          .eq('author', 'client').gte('created_at', since).order('created_at', { ascending: false }).limit(200),
        db().from('design_runs').select('id, post_id, client_id, status, error, png_key, updated_at, posts(topic, headline)')
          .eq('kind', 'design').in('status', ['ready', 'failed']).is('parent_id', null).gte('updated_at', since).order('updated_at', { ascending: false }).limit(100),
        db().from('posts').select('id, client_id, topic, headline, media, publish_status, publish_error, live_url, published_at, updated_at')
          .not('zernio_post_id', 'is', null).in('publish_status', ['posted', 'partial', 'failed']).gte('updated_at', since).order('updated_at', { ascending: false }).limit(100),
      ]);
      return { messages: unwrap(messages) || [], runs: unwrap(runs) || [], published: unwrap(published) || [] };
    },
    async markSeen(userId) {
      return unwrap(await db().from('account_settings').update({ notifications_seen_at: new Date().toISOString() }).eq('user_id', userId).select('notifications_seen_at').single());
    },
  },

  accountSettings: {
    async get(userId) {
      return unwrap(await db().from('account_settings').select('*').eq('user_id', userId).single());
    },
    async update(userId, patch) {
      const { business_name, logo_url, brand_color, reply_to_email, timezone, notify_email } = patch;
      return unwrap(await db().from('account_settings')
        .update({ business_name, logo_url, brand_color, reply_to_email, timezone, notify_email: notify_email !== false })
        .eq('user_id', userId).select().single());
    },
  },

  clients: {
    async list() {
      return unwrap(await db().from('clients').select('*').is('archived_at', null).order('name'));
    },
    async create(userId, { name, website = '' }) {
      return unwrap(await db().from('clients').insert({ user_id: userId, name: name.trim(), website: normalizeUrl(website) }).select().single());
    },
    async get(id) {
      const client = unwrap(await db().from('clients').select('*').eq('id', id).single());
      return { ...client, rules: normalizeRules(client.rules), brand: normalizeBrand(client.brand) };
    },
    async updateDetails(id, { name, website, timezone }) {
      return unwrap(await db().from('clients').update({ name: name.trim(), website: normalizeUrl(website), timezone }).eq('id', id).select().single());
    },
    async updateRules(id, rules) {
      const clean = normalizeRules(rules);
      unwrap(await db().from('clients').update({ rules: clean, rules_saved_at: new Date().toISOString(), timezone: clean.timezone }).eq('id', id).select('id').single());
      return clean;
    },
    async updateBrand(id, brand) {
      const clean = normalizeBrand(brand);
      unwrap(await db().from('clients').update({ brand: clean }).eq('id', id).select('id').single());
      return clean;
    },
    async archive(id) {
      return unwrap(await db().from('clients').update({ archived_at: new Date().toISOString() }).eq('id', id).select().single());
    },
  },

  months: {
    async get(clientId, month) {
      return unwrap(await db().from('content_months').select('*').eq('client_id', clientId).eq('month', month).maybeSingle());
    },
    async saveBrief(userId, clientId, month, brief) {
      const existing = await backend.months.get(clientId, month);
      if (existing) return unwrap(await db().from('content_months').update({ brief }).eq('id', existing.id).select().single());
      return unwrap(await db().from('content_months').insert({ user_id: userId, client_id: clientId, month, brief }).select().single());
    },
  },

  /** The client review link: the link itself, which posts are on it, and the chat on each post. */
  review: {
    /** "Notify client": emails the client a link straight to this post. */
    notify: async (postId) => unwrap(await invokeEdgeFunction(db(), 'review/notify', { post_id: postId })),
    async link(clientId) {
      return unwrap(await db().from('review_links').select('*').eq('client_id', clientId).maybeSingle());
    },
    async createLink(userId, clientId) {
      return unwrap(await db().from('review_links').insert({ user_id: userId, client_id: clientId, token: newReviewToken() }).select().single());
    },
    async setEnabled(clientId, enabled) {
      return unwrap(await db().from('review_links').update({ enabled }).eq('client_id', clientId).select().single());
    },
    /** A new address; the old link stops working. */
    async newLink(clientId) {
      return unwrap(await db().from('review_links').update({ token: newReviewToken(), enabled: true }).eq('client_id', clientId).select().single());
    },
    share: async (postIds, share = true) => unwrap(await db().rpc('share_posts', { post_ids: postIds, share })),
    reopen: async (postId) => unwrap(await db().rpc('reopen_post', { target_post_id: postId })),
    markSeen: async (postId) => unwrap(await db().rpc('mark_review_seen', { target_post_id: postId })),
    react: async (messageId, emoji, name) => unwrap(await db().rpc('react_review_message', { target_message_id: messageId, emoji, reactor_name: name })),
    async messages(postId) {
      return unwrap(await db().from('review_messages').select('*').eq('post_id', postId).order('created_at', { ascending: true }));
    },
    async send({ userId, clientId, postId, name, message }) {
      return unwrap(await db().from('review_messages').insert({ user_id: userId, client_id: clientId, post_id: postId, author: 'team', kind: 'message', name, message }).select().single());
    },
  },
  posts: {
    async get(id) {
      return unwrap(await db().from('posts').select('*').eq('id', id).maybeSingle());
    },
    async list(clientId, month) {
      return unwrap(await db().from('posts').select('*').eq('client_id', clientId).eq('month', month)
        .order('scheduled_for', { ascending: true, nullsFirst: false }).order('created_at'));
    },
    async create(userId, clientId, month, fields) {
      return unwrap(await db().from('posts').insert({ ...cleanPost(fields), media: fields.media || [], user_id: userId, client_id: clientId, month }).select().single());
    },
    async update(id, fields) {
      const patch = cleanPost(fields);
      if ('media' in fields) patch.media = fields.media;
      if ('month' in fields) patch.month = fields.month;
      return unwrap(await db().from('posts').update(patch).eq('id', id).select().single());
    },
    async remove(post) {
      unwrap(await db().from('posts').delete().eq('id', post.id));
      await Promise.allSettled((post.media || []).map((m) => deleteMedia(m.key)));
    },
  },
};
