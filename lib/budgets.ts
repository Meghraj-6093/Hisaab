import { useAuth } from '@clerk/expo';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Budget, SummaryRow } from '@/lib/spending';
import { toCategory } from '@/lib/spending';
import { useSupabase } from '@/lib/supabase';
import type { ExpenseCategory } from '@/types/db';

/** My share of room bills between two days, by month and category. */
export function useSpending(from: string, to: string, roomId: string | null = null, enabled = true) {
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();

  return useQuery<SummaryRow[]>({
    queryKey: ['spending_summary', from, to, roomId],
    enabled: Boolean(enabled && isSignedIn),
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_spending_summary', {
        p_from: from,
        p_to: to,
        p_room_id: roomId,
      });
      if (error) throw error;
      return ((data ?? []) as SummaryRow[]).map((r) => ({
        ...r,
        my_share_paise: Number(r.my_share_paise),
        bills: Number(r.bills),
      }));
    },
  });
}

export function useBudgets() {
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();

  return useQuery<Budget[]>({
    queryKey: ['budgets'],
    enabled: Boolean(isSignedIn),
    queryFn: async () => {
      const { data, error } = await supabase.from('budgets').select('category, limit_paise');
      if (error) throw error;
      return (data ?? []).map((b) => ({
        category: toCategory(String(b.category)),
        limit_paise: Number(b.limit_paise),
      }));
    },
  });
}

/** A null limit removes the budget. */
export function useSetBudget() {
  const supabase = useSupabase();
  const queryClient = useQueryClient();

  return useMutation<void, Error, { category: ExpenseCategory; limitPaise: number | null }>({
    // 'always': offline it fails with a message instead of waiting without one.
    networkMode: 'always',
    mutationFn: async ({ category, limitPaise }) => {
      const { error } = await supabase.rpc('set_budget', {
        p_category: category,
        p_limit_paise: limitPaise,
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['budgets'] }),
  });
}
