import { requireSupabase } from '@/api/supabaseClient';
import { invokeEdgeFunction } from '@/api/invokeEdgeFunction';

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
    async signOut() {
      await db().auth.signOut();
    },
  },

  billing: {
    status: async () => unwrap(await invokeEdgeFunction(db(), 'billing', undefined, { method: 'GET' })),
    portal: async () => unwrap(await invokeEdgeFunction(db(), 'billing', { action: 'portal-session' })),
  },

  profile: {
    async get(userId) {
      return unwrap(await db().from('profiles').select('*').eq('id', userId).single());
    },
    async update(userId, patch) {
      return unwrap(await db().from('profiles').update({ full_name: patch.full_name }).eq('id', userId).select().single());
    },
  },

  accountSettings: {
    async get(userId) {
      return unwrap(await db().from('account_settings').select('*').eq('user_id', userId).single());
    },
    async update(userId, patch) {
      const { business_name, logo_url, brand_color, reply_to_email, timezone } = patch;
      return unwrap(await db().from('account_settings')
        .update({ business_name, logo_url, brand_color, reply_to_email, timezone })
        .eq('user_id', userId).select().single());
    },
  },

  clients: {
    async list() {
      return unwrap(await db().from('clients').select('*').is('archived_at', null).order('name'));
    },
    async create(userId, { name, website = '' }) {
      return unwrap(await db().from('clients').insert({ user_id: userId, name: name.trim(), website: website.trim() }).select().single());
    },
    async archive(id) {
      return unwrap(await db().from('clients').update({ archived_at: new Date().toISOString() }).eq('id', id).select().single());
    },
  },
};
