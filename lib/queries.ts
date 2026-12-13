import { useAuth } from '@clerk/expo';
import { keepPreviousData, useInfiniteQuery, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { INVITE_CODE_RE } from '@/lib/ids';
import { useSupabase } from '@/lib/supabase';
import type { Expense, Message, MyRoom, Payment, PlanInfo, Profile, RecurringBill, Room, RoomBalance, RoomPerson } from '@/types/db';

export type RoomPreview = {
  name: string;
  emoji: string;
  member_count: number;
};

export type RoomMemberRow = {
  user_id: string;
  role: 'owner' | 'member';
  joined_at: string;
  display_name: string;
};

export type UiMessage = Message & {
  _status?: 'sending' | 'error';
  _errorText?: string;
};

export const MESSAGES_PAGE_SIZE = 50;
export const ACTIVITY_PAGE_SIZE = 20;

export function useMyProfile() {
  const { isSignedIn, userId } = useAuth();
  const supabase = useSupabase();

  return useQuery<Profile | null>({
    queryKey: ['profile', userId],
    enabled: Boolean(isSignedIn && userId),
    queryFn: async () => {
      if (!userId) return null;
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();
      if (error) throw error;
      return data as Profile | null;
    },
  });
}

export function useMyRooms() {
  const { isSignedIn, userId } = useAuth();
  const supabase = useSupabase();

  return useQuery<MyRoom[]>({
    queryKey: ['rooms'],
    enabled: Boolean(isSignedIn && userId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_rooms');
      if (error) throw error;
      return ((data ?? []) as MyRoom[]).map((r) => ({
        ...r,
        my_net_paise: Number(r.my_net_paise ?? 0),
      }));
    },
  });
}

export function useRoomPreview(code: string) {
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();
  const valid = INVITE_CODE_RE.test(code);

  return useQuery<RoomPreview | null>({
    queryKey: ['room_preview', code],
    enabled: Boolean(isSignedIn && valid),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('room_preview', { p_code: code });
      if (error) throw error;
      const rows = (data ?? []) as RoomPreview[];
      return rows[0] ?? null;
    },
    retry: false,
  });
}

export function useRoom(roomId: string) {
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();

  return useQuery<Room | null>({
    queryKey: ['room', roomId],
    enabled: Boolean(isSignedIn && roomId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('rooms')
        .select('*')
        .eq('id', roomId)
        .maybeSingle();
      if (error) throw error;
      return (data as Room | null) ?? null;
    },
  });
}

export function useRoomMembers(roomId: string) {
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();

  return useQuery<RoomMemberRow[]>({
    queryKey: ['room', roomId, 'members'],
    enabled: Boolean(isSignedIn && roomId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('room_members')
        .select('user_id, role, joined_at, profiles(display_name)')
        .eq('room_id', roomId)
        .order('joined_at', { ascending: true });
      if (error) throw error;
      return ((data ?? []) as unknown as Array<{
        user_id: string;
        role: 'owner' | 'member';
        joined_at: string;
        profiles: { display_name: string } | null;
      }>).map((row) => ({
        user_id: row.user_id,
        role: row.role,
        joined_at: row.joined_at,
        display_name: row.profiles?.display_name ?? 'Member',
      }));
    },
  });
}

export function useRoomPeople(roomId: string) {
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();

  return useQuery<RoomPerson[]>({
    queryKey: ['people', roomId],
    enabled: Boolean(isSignedIn && roomId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('room_people', { p_room_id: roomId });
      if (error) throw error;
      return (data ?? []) as RoomPerson[];
    },
  });
}

export function useExpenses(roomId: string, ids: string[]) {
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();
  const queryClient = useQueryClient();
  const sortedIds = [...new Set(ids)].sort();

  return useQuery<Record<string, Expense>>({
    queryKey: ['expenses', roomId, sortedIds],
    enabled: Boolean(isSignedIn && roomId && sortedIds.length > 0),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('expenses')
        .select('*, expense_shares(user_id, share_paise, percent_bp)')
        .in('id', sortedIds);
      if (error) throw error;
      const map: Record<string, Expense> = {};
      for (const row of (data ?? []) as Expense[]) {
        const exp: Expense = {
          ...row,
          amount_paise: Number(row.amount_paise),
          items_extra_paise: Number(row.items_extra_paise ?? 0),
          expense_shares: (row.expense_shares ?? []).map((s) => ({
            ...s,
            share_paise: Number(s.share_paise),
          })),
        };
        map[exp.id] = exp;
        queryClient.setQueryData(['expense', exp.id], exp);
      }
      return map;
    },
  });
}

export function useExpense(expenseId: string) {
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();

  return useQuery<Expense | null>({
    queryKey: ['expense', expenseId],
    enabled: Boolean(isSignedIn && expenseId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('expenses')
        .select(
          '*, expense_shares(user_id, share_paise, percent_bp), expense_items(id, expense_id, position, name, amount_paise, expense_item_people(user_id))'
        )
        .eq('id', expenseId)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const row = data as Expense;
      return {
        ...row,
        amount_paise: Number(row.amount_paise),
        items_extra_paise: Number(row.items_extra_paise ?? 0),
        expense_shares: (row.expense_shares ?? []).map((s) => ({
          ...s,
          share_paise: Number(s.share_paise),
        })),
        expense_items: (row.expense_items ?? [])
          .map((it) => ({
            ...it,
            position: Number(it.position),
            amount_paise: Number(it.amount_paise),
          }))
          .sort((a, b) => a.position - b.position),
      };
    },
  });
}

export function useBalances(roomId: string) {
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();

  return useQuery<RoomBalance[]>({
    queryKey: ['balances', roomId],
    enabled: Boolean(isSignedIn && roomId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('room_balances')
        .select('*')
        .eq('room_id', roomId);
      if (error) throw error;
      return ((data ?? []) as RoomBalance[]).map((r) => ({
        ...r,
        paid_paise: Number(r.paid_paise ?? 0),
        share_paise: Number(r.share_paise ?? 0),
        sent_paise: Number(r.sent_paise ?? 0),
        received_paise: Number(r.received_paise ?? 0),
        net_paise: Number(r.net_paise ?? 0),
      }));
    },
  });
}

export function usePayments(roomId: string, ids: string[]) {
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();
  const queryClient = useQueryClient();
  const sortedIds = [...new Set(ids)].sort();

  return useQuery<Record<string, Payment>>({
    queryKey: ['payments', roomId, sortedIds],
    enabled: Boolean(isSignedIn && roomId && sortedIds.length > 0),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('payments')
        .select('*')
        .in('id', sortedIds);
      if (error) throw error;
      const map: Record<string, Payment> = {};
      for (const row of (data ?? []) as Payment[]) {
        const pay: Payment = {
          ...row,
          amount_paise: Number(row.amount_paise),
        };
        map[pay.id] = pay;
        queryClient.setQueryData(['payment', pay.id], pay);
      }
      return map;
    },
  });
}

export function usePending(roomId: string) {
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();

  return useQuery<Payment[]>({
    queryKey: ['pending', roomId],
    enabled: Boolean(isSignedIn && roomId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('payments')
        .select('*')
        .eq('room_id', roomId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return ((data ?? []) as Payment[]).map((p) => ({
        ...p,
        amount_paise: Number(p.amount_paise),
      }));
    },
  });
}

type MessageCursor = { created_at: string; id: number };

export function useMessages(roomId: string) {
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();

  return useInfiniteQuery<UiMessage[], Error, { pages: UiMessage[][]; pageParams: (MessageCursor | null)[] }, readonly ['messages', string], MessageCursor | null>({
    queryKey: ['messages', roomId],
    enabled: Boolean(isSignedIn && roomId),
    initialPageParam: null,
    getNextPageParam: (lastPage) => {
      if (lastPage.length < MESSAGES_PAGE_SIZE) return undefined;
      const tail = lastPage[lastPage.length - 1];
      return tail ? { created_at: tail.created_at, id: tail.id } : undefined;
    },
    queryFn: async ({ pageParam }) => {
      let query = supabase
        .from('messages')
        .select('*')
        .eq('room_id', roomId);
      if (pageParam) {
        query = query.or(
          `created_at.lt.${pageParam.created_at},and(created_at.eq.${pageParam.created_at},id.lt.${pageParam.id})`
        );
      }
      const { data, error } = await query
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(MESSAGES_PAGE_SIZE);
      if (error) throw error;
      return (data ?? []) as UiMessage[];
    },
  });
}

/**
 * Recent bill, payment and system events for each room, one query per room.
 * Plain chat text is left out; those rows are conversation, not money history.
 */
export function useRoomActivity(roomIds: string[]) {
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();

  return useQueries({
    queries: roomIds.map((roomId) => ({
      queryKey: ['activity', roomId] as const,
      enabled: Boolean(isSignedIn && roomId),
      queryFn: async (): Promise<Message[]> => {
        const { data, error } = await supabase
          .from('messages')
          .select('*')
          .eq('room_id', roomId)
          .neq('kind', 'text')
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(ACTIVITY_PAGE_SIZE);
        if (error) throw error;
        return (data ?? []) as Message[];
      },
    })),
  });
}

export type ActivityAmount = {
  paise: number;
  /** The bill was deleted, or the payment was rejected or cancelled. */
  cancelled: boolean;
};

/**
 * Amounts for history rows, keyed by bill or payment id. A change to a bill or
 * payment posts a new message, so the newest message id keeps this fresh.
 */
export function useActivityAmounts(messages: Message[]) {
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();
  const expenseIds = [...new Set(messages.flatMap((m) => m.expense_id ?? []))].sort();
  const paymentIds = [...new Set(messages.flatMap((m) => m.payment_id ?? []))].sort();
  const newest = messages.reduce((max, m) => Math.max(max, m.id), 0);

  return useQuery<Record<string, ActivityAmount>>({
    queryKey: ['activity-amounts', expenseIds, paymentIds, newest],
    enabled: Boolean(isSignedIn && (expenseIds.length > 0 || paymentIds.length > 0)),
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const map: Record<string, ActivityAmount> = {};
      if (expenseIds.length > 0) {
        const { data, error } = await supabase
          .from('expenses')
          .select('id, amount_paise, deleted_at')
          .in('id', expenseIds);
        if (error) throw error;
        for (const row of data ?? []) {
          map[row.id] = { paise: Number(row.amount_paise), cancelled: Boolean(row.deleted_at) };
        }
      }
      if (paymentIds.length > 0) {
        const { data, error } = await supabase
          .from('payments')
          .select('id, amount_paise, status')
          .in('id', paymentIds);
        if (error) throw error;
        for (const row of data ?? []) {
          map[row.id] = {
            paise: Number(row.amount_paise),
            cancelled: row.status === 'rejected' || row.status === 'cancelled',
          };
        }
      }
      return map;
    },
  });
}

export function useMyPlan() {
  const { isSignedIn, userId } = useAuth();
  const supabase = useSupabase();

  return useQuery<PlanInfo>({
    queryKey: ['my_plan', userId],
    enabled: Boolean(isSignedIn && userId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_plan').single();
      if (error) throw error;
      const row = data as PlanInfo;
      return {
        ...row,
        is_pro: Boolean(row.is_pro),
        cancel_at_period_end: Boolean(row.cancel_at_period_end),
        active_rooms: Number(row.active_rooms ?? 0),
        room_limit: row.room_limit === null ? null : Number(row.room_limit),
      };
    },
  });
}

export function useRecurringBills(roomId: string) {
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();

  return useQuery<RecurringBill[]>({
    queryKey: ['recurring_bills', roomId],
    enabled: Boolean(isSignedIn && roomId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('recurring_bills')
        .select('*, recurring_bill_people(user_id, share_paise)')
        .eq('room_id', roomId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return ((data ?? []) as RecurringBill[]).map((b) => ({
        ...b,
        amount_paise: Number(b.amount_paise),
        day_of_month: Number(b.day_of_month),
        recurring_bill_people: (b.recurring_bill_people ?? []).map((p) => ({
          user_id: p.user_id,
          share_paise: p.share_paise === null ? null : Number(p.share_paise),
        })),
      }));
    },
  });
}
