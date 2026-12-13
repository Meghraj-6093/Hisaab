import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  dehydrate,
  type DehydratedState,
  hydrate,
  type QueryClient,
} from '@tanstack/react-query';

/*
 * Keeps the last data seen on the device, so rooms, bills and balances can be
 * read (and a bill added) with no internet.
 */

const KEY = 'hisaab.cache.v1';
export const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const NOT_KEPT = new Set(['room_preview', 'bill_search']);

export async function restoreCache(queryClient: QueryClient) {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as { savedAt: number; state: DehydratedState };
    if (Date.now() - saved.savedAt > CACHE_MAX_AGE) return;
    hydrate(queryClient, saved.state);
  } catch (e) {
    console.warn('[cache] could not restore', e);
  }
}

/** Saves a second after the data stops changing. Returns a stop function. */
export function keepCacheSaved(queryClient: QueryClient) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const save = () => {
    timer = null;
    const state = dehydrate(queryClient, {
      // Keep data we already have even if the latest refresh failed.
      shouldDehydrateQuery: (q) =>
        q.state.data !== undefined && !NOT_KEPT.has(String(q.queryKey[0])),
    });
    void AsyncStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), state })).catch((e) =>
      console.warn('[cache] could not save', e)
    );
  };
  const stop = queryClient.getQueryCache().subscribe(() => {
    timer ??= setTimeout(save, 1000);
  });
  return () => {
    stop();
    if (timer) clearTimeout(timer);
  };
}

/** Called on sign out, so the next person never sees this account's data. */
export async function clearCache(queryClient: QueryClient) {
  queryClient.clear();
  await AsyncStorage.removeItem(KEY).catch(() => {});
}
