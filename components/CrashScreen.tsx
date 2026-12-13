import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { type ErrorBoundaryProps, router, SplashScreen } from 'expo-router';
import { TriangleAlert } from 'lucide-react-native';
import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Button, EmptyState } from '@/components/ui';
import { spacing, useTheme } from '@/styles/theme';

/** Shown instead of a screen (or the whole app) that crashed. */
function Crash({ error, onRetry, onHome }: { error: Error; onRetry: () => void; onHome?: () => void }) {
  const c = useTheme();
  // The app may have crashed before it loaded its fonts.
  useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });

  useEffect(() => {
    console.warn('[crash]', error);
    // A crash during start-up would otherwise leave the splash screen up.
    if (Platform.OS !== 'web') void SplashScreen.hideAsync();
  }, [error]);

  return (
    <View style={[styles.safe, { backgroundColor: c.bg }]}>
      {/* The wrapper keeps the second button right under the first. */}
      <View style={styles.message}>
        <EmptyState
          icon={<TriangleAlert size={28} strokeWidth={2} color={c.danger} />}
          title="Something went wrong"
          body="Anything already saved is safe. Try again, and if it keeps happening, tell Meghraj."
          actionLabel="Try again"
          onAction={onRetry}
        />
      </View>
      {onHome ? <Button label="Go to Rooms" variant="ghost" onPress={onHome} /> : null}
    </View>
  );
}

/** For one screen: navigation still works. */
export function ScreenCrash({ error, retry }: ErrorBoundaryProps) {
  return (
    <Crash
      error={error}
      onRetry={() => void retry()}
      onHome={() => router.replace('/rooms')}
    />
  );
}

/** For the whole app: there is no navigation to use. */
export function AppCrash({ error, retry }: ErrorBoundaryProps) {
  return <Crash error={error} onRetry={() => void retry()} />;
}

const styles = StyleSheet.create({
  message: { alignSelf: 'stretch' },
  safe: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
});
