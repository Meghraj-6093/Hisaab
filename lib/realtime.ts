import { useAuth } from '@clerk/expo';
import { type InfiniteData, useQueryClient } from '@tanstack/react-query';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import type { UiMessage } from '@/lib/queries';
import { useSupabase } from '@/lib/supabase';
import type { Message } from '@/types/db';

export function useRoomChannel(roomId: string) {
  const supabase = useSupabase();
  const { getToken, isSignedIn } = useAuth();
  const queryClient = useQueryClient();
  const channelRef = useRef<RealtimeChannel | null>(null);

  useEffect(() => {
    if (!roomId || !isSignedIn) return;
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    async function subscribe() {
      if (!active) return;
      const token = await getToken();
      if (token) {
        await supabase.realtime.setAuth(token);
      }
      if (!active) return;

      if (channelRef.current) {
        await supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }

      const channel = supabase
        .channel(`room:${roomId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'messages',
            filter: `room_id=eq.${roomId}`,
          },
          (payload) => {
            const incoming = payload.new as Message;
            queryClient.setQueryData<InfiniteData<UiMessage[]>>(
              ['messages', roomId],
              (old) => {
                if (!old) return old;
                const alreadyExists = old.pages.some((page) =>
                  page.some((m) => m.id === incoming.id)
                );
                if (alreadyExists) return old;
                const [firstPage, ...rest] = old.pages;
                return {
                  ...old,
                  pages: [[incoming, ...(firstPage ?? [])], ...rest],
                };
              }
            );
            if (incoming.kind === 'system') {
              void queryClient.invalidateQueries({ queryKey: ['room', roomId] });
              void queryClient.invalidateQueries({ queryKey: ['people', roomId] });
              void queryClient.invalidateQueries({ queryKey: ['room', roomId, 'members'] });
              void queryClient.invalidateQueries({ queryKey: ['expenses', roomId] });
              void queryClient.invalidateQueries({ queryKey: ['payments', roomId] });
              void queryClient.invalidateQueries({ queryKey: ['pending', roomId] });
              void queryClient.invalidateQueries({ queryKey: ['balances', roomId] });
              void queryClient.invalidateQueries({ queryKey: ['rooms'] });
            } else if (incoming.kind === 'expense') {
              void queryClient.invalidateQueries({ queryKey: ['expenses', roomId] });
              void queryClient.invalidateQueries({ queryKey: ['balances', roomId] });
              void queryClient.invalidateQueries({ queryKey: ['rooms'] });
            } else if (incoming.kind === 'payment') {
              void queryClient.invalidateQueries({ queryKey: ['payments', roomId] });
              void queryClient.invalidateQueries({ queryKey: ['pending', roomId] });
              void queryClient.invalidateQueries({ queryKey: ['balances', roomId] });
              void queryClient.invalidateQueries({ queryKey: ['rooms'] });
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'expenses',
            filter: `room_id=eq.${roomId}`,
          },
          (payload) => {
            const expId =
              (payload.new as { id?: string } | null)?.id ??
              (payload.old as { id?: string } | null)?.id;
            if (expId) {
              void queryClient.invalidateQueries({ queryKey: ['expense', expId] });
            }
            void queryClient.invalidateQueries({ queryKey: ['expenses', roomId] });
            void queryClient.invalidateQueries({ queryKey: ['balances', roomId] });
            void queryClient.invalidateQueries({ queryKey: ['rooms'] });
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'payments',
            filter: `room_id=eq.${roomId}`,
          },
          (payload) => {
            const payId =
              (payload.new as { id?: string } | null)?.id ??
              (payload.old as { id?: string } | null)?.id;
            if (payId) {
              void queryClient.invalidateQueries({ queryKey: ['payment', payId] });
            }
            void queryClient.invalidateQueries({ queryKey: ['payments', roomId] });
            void queryClient.invalidateQueries({ queryKey: ['pending', roomId] });
            void queryClient.invalidateQueries({ queryKey: ['balances', roomId] });
            void queryClient.invalidateQueries({ queryKey: ['rooms'] });
          }
        )
        .subscribe((status) => {
          if (!active) return;
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
            if (retryTimer) clearTimeout(retryTimer);
            retryTimer = setTimeout(() => {
              void subscribe();
            }, 2000);
          }
        });

      channelRef.current = channel;
    }

    void subscribe();

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && active) {
        void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
        void subscribe();
      }
    });

    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
      sub.remove();
      if (channelRef.current) {
        void supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [roomId, isSignedIn, getToken, supabase, queryClient]);
}
