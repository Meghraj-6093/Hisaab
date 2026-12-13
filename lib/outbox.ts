import AsyncStorage from '@react-native-async-storage/async-storage';
import type { QueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useSyncExternalStore } from 'react';
import { dbErrorText, isNetworkError } from '@/lib/errors';

/*
 * Bills and payments added with no internet wait here and are sent later.
 * Each one carries a client_request_id, so sending it twice is harmless.
 */

export type OutboxItem = {
  id: string; // same as args.p_client_request_id
  userId: string;
  fn: 'create_expense' | 'record_payment' | 'record_cash_received';
  args: Record<string, unknown>;
  roomId: string;
  label: string;
  amountPaise: number;
  /** The other person, for payments. */
  otherId?: string;
  /** Set when the server refused it. It then waits for Retry or Remove. */
  error?: string;
};

const KEY = 'hisaab.outbox.v1';

let items: OutboxItem[] = [];
let loaded: Promise<void> | null = null;
let flushing: Promise<void> | null = null;
const listeners = new Set<() => void>();

function load(): Promise<void> {
  loaded ??= AsyncStorage.getItem(KEY)
    .then((raw) => {
      if (raw) items = [...(JSON.parse(raw) as OutboxItem[]), ...items];
      listeners.forEach((l) => l());
    })
    .catch((e) => console.warn('[outbox] could not read', e));
  return loaded;
}

async function change(next: (current: OutboxItem[]) => OutboxItem[]) {
  await load();
  items = next(items);
  listeners.forEach((l) => l());
  await AsyncStorage.setItem(KEY, JSON.stringify(items));
}

export const addToOutbox = (item: OutboxItem) =>
  change((all) => [...all.filter((i) => i.id !== item.id), item]);

export const removeFromOutbox = (id: string) => change((all) => all.filter((i) => i.id !== id));

export const retryOutboxItem = (id: string) =>
  change((all) => all.map((i) => (i.id === id ? { ...i, error: undefined } : i)));

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const snapshot = () => items;

/** Everything waiting for this user. */
export function useOutbox(userId: string | null | undefined): OutboxItem[] {
  const all = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    void load();
  }, []);
  return all.filter((i) => i.userId === userId);
}

/** Sends what is waiting, oldest first. Stops at the first sign of no internet. */
export function flushOutbox(supabase: SupabaseClient, userId: string, queryClient: QueryClient) {
  flushing ??= (async () => {
    await load();
    for (const item of items.filter((i) => i.userId === userId && !i.error)) {
      const { error } = await supabase.rpc(item.fn, item.args);
      if (error && isNetworkError(error)) return;
      if (error) {
        await change((all) =>
          all.map((i) => (i.id === item.id ? { ...i, error: dbErrorText(error) } : i))
        );
        continue;
      }
      await removeFromOutbox(item.id);
      for (const key of ['expenses', 'messages', 'balances', 'payments', 'pending']) {
        void queryClient.invalidateQueries({ queryKey: [key, item.roomId] });
      }
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    }
  })()
    .catch((e) => console.warn('[outbox] send failed', e))
    .finally(() => {
      flushing = null;
    });
  return flushing;
}
