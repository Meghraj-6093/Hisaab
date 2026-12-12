import { createClient } from '@supabase/supabase-js';
import { useAuth } from '@clerk/expo';
import { useMemo } from 'react';

export function useSupabase() {
  const { getToken } = useAuth();
  return useMemo(
    () =>
      createClient(
        process.env.EXPO_PUBLIC_SUPABASE_URL!,
        process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!,
        { accessToken: async () => (await getToken()) ?? null }
      ),
    [getToken]
  );
}
