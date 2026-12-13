import { router, Stack } from 'expo-router';
import { SearchX } from 'lucide-react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyState } from '@/components/ui';
import { useTheme } from '@/styles/theme';

export default function NotFoundScreen() {
  const c = useTheme();
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: c.bg }]}>
      <Stack.Screen options={{ title: 'Not found' }} />
      <EmptyState
        icon={<SearchX size={28} strokeWidth={2} color={c.textMuted} />}
        title="This page isn't here"
        body="The link may be old or typed wrong."
        actionLabel="Go to Rooms"
        onAction={() => router.replace('/rooms')}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, justifyContent: 'center' },
});
