import { useAuth } from '@clerk/expo';
import { type InfiniteData, useMutation, useQueryClient } from '@tanstack/react-query';
import { dbErrorText, isNetworkError } from '@/lib/errors';
import { addToOutbox, type OutboxItem } from '@/lib/outbox';
import type { UiMessage } from '@/lib/queries';
import { useSupabase } from '@/lib/supabase';
import type { ExpenseCategory, Message, Room } from '@/types/db';

export type ShareInput = {
  user_id: string;
  share_paise: number;
  percent_bp?: number;
};

export type ItemInput = {
  name: string;
  amount_paise: number;
  user_ids: string[];
};

export type CreateExpenseInput = {
  title: string;
  amount_paise: number;
  paid_by: string;
  split_type: 'equal' | 'exact' | 'percent' | 'items';
  shares: ShareInput[];
  category: ExpenseCategory;
  spent_on: string;
  note: string | null;
  items?: ItemInput[] | null;
  items_extra_paise?: number;
  receipt_path?: string | null;
  client_request_id: string;
};

/** What a save returns when there was no internet and it is waiting to be sent. */
export const QUEUED = 'queued';

/** Saves now, or keeps it on the device to send later if there is no internet. */
async function saveOrQueue(supabase: ReturnType<typeof useSupabase>, item: OutboxItem) {
  const { data, error } = await supabase.rpc(item.fn, item.args);
  if (!error) return data as string;
  if (!isNetworkError(error) || !item.userId) throw error;
  await addToOutbox(item);
  return QUEUED;
}

export function useCreateRoom() {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<Room, Error, { name: string; emoji: string }>({
    mutationFn: async ({ name, emoji }) => {
      const { data, error } = await supabase.rpc('create_room', {
        p_name: name.trim(),
        p_emoji: emoji,
      });
      if (error) throw error;
      return data as Room;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    },
  });
}

export function useJoinRoom() {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<string | null, Error, { code: string }>({
    mutationFn: async ({ code }) => {
      const { data, error } = await supabase.rpc('join_room', { p_code: code });
      if (error) throw error;
      return (data as string | null) ?? null;
    },
    onSuccess: (roomId) => {
      if (roomId) {
        void queryClient.invalidateQueries({ queryKey: ['rooms'] });
      }
    },
  });
}

export function useSendMessage(roomId: string) {
  const { userId } = useAuth();
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  async function send(rawBody: string, retryTempId?: number) {
    const body = rawBody.trim();
    if (!body || body.length > 2000 || !userId) return;

    const tempId =
      retryTempId ?? -(Date.now() * 1000 + Math.floor(Math.random() * 1000));
    const optimistic: UiMessage = {
      id: tempId,
      room_id: roomId,
      sender_id: userId,
      kind: 'text',
      body,
      expense_id: null,
      payment_id: null,
      created_at: new Date().toISOString(),
      _status: 'sending',
    };

    queryClient.setQueryData<InfiniteData<UiMessage[]>>(['messages', roomId], (old) => {
      if (!old) {
        return { pages: [[optimistic]], pageParams: [null] };
      }
      if (retryTempId !== undefined) {
        return {
          ...old,
          pages: old.pages.map((page) =>
            page.map((m) => (m.id === tempId ? { ...m, _status: 'sending', _errorText: undefined } : m))
          ),
        };
      }
      const [firstPage, ...rest] = old.pages;
      return {
        ...old,
        pages: [[optimistic, ...(firstPage ?? [])], ...rest],
      };
    });

    try {
      const { data, error } = await supabase
        .from('messages')
        .insert({
          room_id: roomId,
          sender_id: userId,
          kind: 'text',
          body,
        })
        .select('*')
        .single();

      if (error) throw error;
      const saved = data as Message;

      queryClient.setQueryData<InfiniteData<UiMessage[]>>(['messages', roomId], (old) => {
        if (!old) return old;
        const alreadySaved = old.pages.some((page) => page.some((m) => m.id === saved.id));
        return {
          ...old,
          pages: old.pages.map((page) =>
            alreadySaved
              ? page.filter((m) => m.id !== tempId)
              : page.map((m) => (m.id === tempId ? saved : m))
          ),
        };
      });
    } catch (err) {
      const msg = dbErrorText(err);
      queryClient.setQueryData<InfiniteData<UiMessage[]>>(['messages', roomId], (old) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((page) =>
            page.map((m) => (m.id === tempId ? { ...m, _status: 'error', _errorText: msg } : m))
          ),
        };
      });
    }
  }

  return { send };
}

export function useCreateExpense(roomId: string) {
  const { userId } = useAuth();
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<string, Error, CreateExpenseInput>({
    // 'always': the save has to run offline too, so it can be queued.
    networkMode: 'always',
    mutationFn: (input) =>
      saveOrQueue(supabase, {
        id: input.client_request_id,
        userId: userId ?? '',
        fn: 'create_expense',
        roomId,
        label: `Bill: ${input.title}`,
        amountPaise: input.amount_paise,
        args: {
          p_room_id: roomId,
          p_title: input.title,
          p_amount_paise: input.amount_paise,
          p_paid_by: input.paid_by,
          p_split_type: input.split_type,
          p_shares: input.shares,
          p_category: input.category,
          p_spent_on: input.spent_on,
          p_note: input.note,
          p_items: input.items ?? null,
          p_items_extra_paise: input.items_extra_paise ?? 0,
          p_receipt_path: input.receipt_path ?? null,
          p_client_request_id: input.client_request_id,
        },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['expenses', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
      void queryClient.invalidateQueries({ queryKey: ['balances', roomId] });
    },
  });
}

export type UpdateExpenseInput = Omit<CreateExpenseInput, 'client_request_id'>;

export function useUpdateExpense(expenseId: string, roomId: string) {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<string, Error, UpdateExpenseInput>({
    mutationFn: async (input) => {
      const { data, error } = await supabase.rpc('update_expense', {
        p_expense_id: expenseId,
        p_title: input.title,
        p_amount_paise: input.amount_paise,
        p_paid_by: input.paid_by,
        p_split_type: input.split_type,
        p_shares: input.shares,
        p_category: input.category,
        p_spent_on: input.spent_on,
        p_note: input.note,
        p_items: input.items ?? null,
        p_items_extra_paise: input.items_extra_paise ?? 0,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['expense', expenseId] });
      void queryClient.invalidateQueries({ queryKey: ['expenses', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['balances', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    },
  });
}

export function useDeleteExpense(roomId: string) {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<void, Error, { expenseId: string }>({
    mutationFn: async ({ expenseId }) => {
      const { error } = await supabase.rpc('delete_expense', {
        p_expense_id: expenseId,
      });
      if (error) throw error;
    },
    onSuccess: (_, { expenseId }) => {
      void queryClient.invalidateQueries({ queryKey: ['expense', expenseId] });
      void queryClient.invalidateQueries({ queryKey: ['expenses', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['balances', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    },
  });
}

export type CreateRecurringBillInput = {
  title: string;
  amount_paise: number;
  paid_by: string;
  split_type: 'equal' | 'exact';
  people: { user_id: string; share_paise: number | null }[];
  day_of_month: number;
  category: ExpenseCategory;
};

export function useCreateRecurringBill(roomId: string) {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<string, Error, CreateRecurringBillInput>({
    mutationFn: async (input) => {
      const { data, error } = await supabase.rpc('create_recurring_bill', {
        p_room_id: roomId,
        p_title: input.title,
        p_amount_paise: input.amount_paise,
        p_paid_by: input.paid_by,
        p_split_type: input.split_type,
        p_people: input.people,
        p_day_of_month: input.day_of_month,
        p_category: input.category,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['recurring_bills', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
    },
  });
}

export function useUpdateRecurringBill(roomId: string) {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<void, Error, CreateRecurringBillInput & { billId: string }>({
    mutationFn: async (input) => {
      const { error } = await supabase.rpc('update_recurring_bill', {
        p_bill_id: input.billId,
        p_title: input.title,
        p_amount_paise: input.amount_paise,
        p_paid_by: input.paid_by,
        p_split_type: input.split_type,
        p_people: input.people,
        p_day_of_month: input.day_of_month,
        p_category: input.category,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['recurring_bills', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
    },
  });
}

export function useSetRecurringBillActive(roomId: string) {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<void, Error, { billId: string; active: boolean }>({
    mutationFn: async ({ billId, active }) => {
      const { error } = await supabase.rpc('set_recurring_bill_active', {
        p_bill_id: billId,
        p_active: active,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['recurring_bills', roomId] });
    },
  });
}

export function useDeleteRecurringBill(roomId: string) {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<void, Error, { billId: string }>({
    mutationFn: async ({ billId }) => {
      const { error } = await supabase.rpc('delete_recurring_bill', {
        p_bill_id: billId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['recurring_bills', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
    },
  });
}

export type RecordPaymentInput = {
  to_user: string;
  amount_paise: number;
  method: 'upi' | 'cash';
  note?: string | null;
  client_request_id: string;
};

export function useRecordPayment(roomId: string) {
  const { userId } = useAuth();
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<string, Error, RecordPaymentInput>({
    networkMode: 'always',
    mutationFn: (input) =>
      saveOrQueue(supabase, {
        id: input.client_request_id,
        userId: userId ?? '',
        fn: 'record_payment',
        roomId,
        label: 'Payment you made',
        amountPaise: input.amount_paise,
        otherId: input.to_user,
        args: {
          p_room_id: roomId,
          p_to_user: input.to_user,
          p_amount_paise: input.amount_paise,
          p_method: input.method,
          p_note: input.note ?? null,
          p_client_request_id: input.client_request_id,
        },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['balances', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['payments', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['pending', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    },
  });
}

export function useConfirmPayment(roomId: string) {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<string, Error, { paymentId: string; accepted: boolean }>({
    mutationFn: async ({ paymentId, accepted }) => {
      const { data, error } = await supabase.rpc('confirm_payment', {
        p_payment_id: paymentId,
        p_accepted: accepted,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (_, { paymentId }) => {
      void queryClient.invalidateQueries({ queryKey: ['payment', paymentId] });
      void queryClient.invalidateQueries({ queryKey: ['payments', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['pending', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['balances', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    },
  });
}

export function useCancelPayment(roomId: string) {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<void, Error, { paymentId: string }>({
    mutationFn: async ({ paymentId }) => {
      const { error } = await supabase.rpc('cancel_payment', {
        p_payment_id: paymentId,
      });
      if (error) throw error;
    },
    onSuccess: (_, { paymentId }) => {
      void queryClient.invalidateQueries({ queryKey: ['payment', paymentId] });
      void queryClient.invalidateQueries({ queryKey: ['payments', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['pending', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['balances', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    },
  });
}

export function useRecordCashReceived(roomId: string) {
  const { userId } = useAuth();
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<
    string,
    Error,
    { from_user: string; amount_paise: number; note?: string | null; client_request_id: string }
  >({
    networkMode: 'always',
    mutationFn: (input) =>
      saveOrQueue(supabase, {
        id: input.client_request_id,
        userId: userId ?? '',
        fn: 'record_cash_received',
        roomId,
        label: 'Cash you got',
        amountPaise: input.amount_paise,
        otherId: input.from_user,
        args: {
          p_room_id: roomId,
          p_from_user: input.from_user,
          p_amount_paise: input.amount_paise,
          p_note: input.note ?? null,
          p_client_request_id: input.client_request_id,
        },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['payments', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['pending', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['balances', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    },
  });
}

export function useUpdateRoom(roomId: string) {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<void, Error, { name: string; emoji: string }>({
    mutationFn: async ({ name, emoji }) => {
      const { error } = await supabase.rpc('update_room', {
        p_room_id: roomId,
        p_name: name.trim(),
        p_emoji: emoji,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['room', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['people', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
      void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
    },
  });
}

export function useRotateInviteCode(roomId: string) {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<string, Error, void>({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('rotate_invite_code', {
        p_room_id: roomId,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['room', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
      void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
    },
  });
}

export function useRemoveMember(roomId: string) {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<void, Error, { userId: string }>({
    mutationFn: async ({ userId }) => {
      const { error } = await supabase.rpc('remove_member', {
        p_room_id: roomId,
        p_user: userId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['room', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['people', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['room', roomId, 'members'] });
      void queryClient.invalidateQueries({ queryKey: ['balances'] });
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
      void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
    },
  });
}

export function useLeaveRoom(roomId: string) {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<void, Error, void>({
    mutationFn: async () => {
      const { error } = await supabase.rpc('leave_room', { p_room_id: roomId });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['room', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['people', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['balances'] });
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    },
  });
}

export function useArchiveRoom(roomId: string) {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<void, Error, void>({
    mutationFn: async () => {
      const { error } = await supabase.rpc('archive_room', { p_room_id: roomId });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['room', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['people', roomId] });
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
      void queryClient.invalidateQueries({ queryKey: ['messages', roomId] });
    },
  });
}

export function useUpdateProfile() {
  const { userId } = useAuth();
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<
    void,
    Error,
    { display_name: string; upi_id: string; upi_name: string }
  >({
    mutationFn: async ({ display_name, upi_id, upi_name }) => {
      if (!userId) throw new Error('not_signed_in');
      const { error } = await supabase
        .from('profiles')
        .update({ display_name, upi_id, upi_name })
        .eq('id', userId);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['profile', userId] });
      void queryClient.invalidateQueries({ queryKey: ['people'] });
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    },
  });
}
