import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

export async function authenticatedContext(req: Request) {
  const authorization = req.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) throw new Error('Unauthorized');
  const url = Deno.env.get('SUPABASE_URL')!;
  const publishableKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const userClient = createClient(url, publishableKey, { global: { headers: { Authorization: authorization } } });
  const token = authorization.slice('Bearer '.length);
  const { data: { user }, error } = await userClient.auth.getUser(token);
  if (error || !user) throw new Error('Unauthorized');
  return { user, userClient, authorization };
}

export const adminClient = () => createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
