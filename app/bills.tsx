import { LoadError } from '@/components/LoadError';
import { useAuth } from '@clerk/expo';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { Search } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Chip, EmptyState, ScreenHeader, Skeleton, TextField } from '@/components/ui';
import { dbErrorText } from '@/lib/errors';
import { formatDay } from '@/lib/date';
import { useGuard } from '@/lib/guard';
import { formatINR } from '@/lib/money';
import { useMyRooms, useRoomPeople } from '@/lib/queries';
import { useSupabase } from '@/lib/supabase';
import { radius, spacing, tabularNums, typography, useTheme, type ThemeColors } from '@/styles/theme';
import type { ExpenseCategory } from '@/types/db';

const CATEGORIES: { key: ExpenseCategory; label: string }[] = [
  { key: 'food', label: 'Food' },
  { key: 'travel', label: 'Travel' },
  { key: 'stay', label: 'Stay' },
  { key: 'rent', label: 'Rent' },
  { key: 'utilities', label: 'Bills' },
  { key: 'groceries', label: 'Groceries' },
  { key: 'shopping', label: 'Shopping' },
  { key: 'fun', label: 'Fun' },
  { key: 'other', label: 'Other' },
];

const PAGE = 30;

type Row = {
  id: string;
  room_id: string;
  title: string;
  amount_paise: number;
  category: ExpenseCategory;
  spent_on: string;
};

export default function BillSearchScreen() {
  const c = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  const { ready } = useGuard();
  const { userId, isSignedIn } = useAuth();
  const supabase = useSupabase();
  const router = useRouter();
  const params = useLocalSearchParams<{ roomId?: string }>();

  const [text, setText] = useState('');
  const [roomId, setRoomId] = useState(typeof params.roomId === 'string' ? params.roomId : '');
  const [paidBy, setPaidBy] = useState('');
  const [category, setCategory] = useState<ExpenseCategory | ''>('');
  const [limit, setLimit] = useState(PAGE);

  const { data: rooms } = useMyRooms();
  // People are listed per room, so the "Paid by" filter needs a room picked.
  const { data: people } = useRoomPeople(roomId);
  const roomNames = useMemo(() => new Map((rooms ?? []).map((r) => [r.room_id, r.name])), [rooms]);
  const term = text.trim();

  const { data, isLoading, isFetching, error, refetch } = useQuery<Row[]>({
    queryKey: ['bill_search', userId, term, roomId, paidBy, category, limit],
    enabled: Boolean(ready && isSignedIn),
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let query = supabase
        .from('expenses')
        .select('id, room_id, title, amount_paise, category, spent_on')
        .is('deleted_at', null);
      // %, _ and \ mean something else to the database, so search them as plain text.
      if (term) query = query.ilike('title', `%${term.replace(/[\\%_]/g, '\\$&')}%`);
      if (roomId) query = query.eq('room_id', roomId);
      if (paidBy) query = query.eq('paid_by', paidBy);
      if (category) query = query.eq('category', category);
      const { data: rows, error: queryError } = await query
        .order('spent_on', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(limit);
      if (queryError) throw queryError;
      return ((rows ?? []) as Row[]).map((r) => ({ ...r, amount_paise: Number(r.amount_paise) }));
    },
  });

  function pickRoom(id: string) {
    setRoomId(id);
    setPaidBy('');
    setLimit(PAGE);
  }

  const filtered = Boolean(term || roomId || paidBy || category);

  const filters = (
    <View style={styles.filters}>
      <TextField
        label="Search by title"
        value={text}
        onChangeText={(t) => {
          setText(t);
          setLimit(PAGE);
        }}
        placeholder="Dinner"
        autoCorrect={false}
        maxLength={80}
      />
      <ChipRow label="Room">
        <Chip label="All rooms" selected={!roomId} onPress={() => pickRoom('')} />
        {(rooms ?? []).map((r) => (
          <Chip key={r.room_id} label={r.name} selected={roomId === r.room_id} onPress={() => pickRoom(r.room_id)} />
        ))}
      </ChipRow>
      {roomId ? (
        <ChipRow label="Paid by">
          <Chip label="Anyone" selected={!paidBy} onPress={() => setPaidBy('')} />
          {(people ?? []).map((p) => (
            <Chip
              key={p.user_id}
              label={p.user_id === userId ? 'You' : p.display_name}
              selected={paidBy === p.user_id}
              onPress={() => setPaidBy(p.user_id)}
            />
          ))}
        </ChipRow>
      ) : null}
      <ChipRow label="Category">
        <Chip label="All" selected={!category} onPress={() => setCategory('')} />
        {CATEGORIES.map((cat) => (
          <Chip key={cat.key} label={cat.label} selected={category === cat.key} onPress={() => setCategory(cat.key)} />
        ))}
      </ChipRow>
      {error ? (
        <LoadError message={dbErrorText(error)} onRetry={() => void refetch()} />
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScreenHeader title="Search bills" />
      <FlatList
        data={data ?? []}
        keyExtractor={(row) => row.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListHeaderComponent={filters}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/bill/[id]', params: { id: item.id } } as Href)}
            accessibilityRole="button"
            accessibilityLabel={`${item.title}, ${formatINR(item.amount_paise)}`}
            style={({ pressed }) => [
              styles.row,
              pressed && { backgroundColor: c.surfaceAlt },
              Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
            ]}
          >
            <View style={styles.words}>
              <Text style={styles.title} numberOfLines={1}>
                {item.title}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {roomNames.get(item.room_id) ?? 'Room'} · {formatDay(item.spent_on)}
              </Text>
            </View>
            <Text style={styles.amount}>{formatINR(item.amount_paise)}</Text>
          </Pressable>
        )}
        ListEmptyComponent={
          isLoading ? (
            <View style={styles.filters}>
              <Skeleton width="100%" height={56} />
              <Skeleton width="100%" height={56} />
            </View>
          ) : error ? undefined : (
            <EmptyState
              icon={<Search size={28} strokeWidth={2} color={c.textMuted} />}
              title={filtered ? 'No bills found' : 'No bills yet'}
              body={filtered ? 'Try another word or remove a filter.' : 'Bills from your rooms will show here.'}
            />
          )
        }
        ListFooterComponent={
          (data?.length ?? 0) >= limit ? (
            <Button
              label="Show more"
              variant="secondary"
              loading={isFetching}
              onPress={() => setLimit((n) => n + PAGE)}
            />
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

function ChipRow({ label, children }: { label: string; children: React.ReactNode }) {
  const c = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <Text style={[typography.caption, { color: c.textMuted }]}>{label}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: spacing.sm }}
      >
        {children}
      </ScrollView>
    </View>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    list: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      padding: spacing.lg,
      gap: spacing.sm,
      paddingBottom: spacing.xxxl,
    },
    filters: { gap: spacing.md, marginBottom: spacing.sm },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: 64,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    words: { flex: 1, gap: 2 },
    title: { ...typography.bodyStrong, color: c.text },
    meta: { ...typography.caption, color: c.textMuted },
    amount: { ...typography.bodyStrong, ...tabularNums, color: c.text },
    errorBox: { gap: spacing.sm },
    errorText: { ...typography.caption, color: c.danger },
  });
}
