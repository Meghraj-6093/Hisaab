import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { mustEnv } from './http';

let admin: SupabaseClient | null = null;

// Service role: bypasses RLS. Server only. Never import /api from app code.
export function adminDb(): SupabaseClient {
  if (!admin) {
    admin = createClient(mustEnv('SUPABASE_URL'), mustEnv('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return admin;
}

// Acts as the signed-in user (RLS and requesting_user_id() apply).
export function userDb(clerkToken: string): SupabaseClient {
  return createClient(mustEnv('SUPABASE_URL'), mustEnv('EXPO_PUBLIC_SUPABASE_ANON_KEY'), {
    accessToken: async () => clerkToken,
  });
}
