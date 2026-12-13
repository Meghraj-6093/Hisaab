import { useAuth } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import { usePathname } from 'expo-router';
import { CloudOff } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { EmptyState } from '@/components/ui';
import { useMyProfile } from '@/lib/queries';
import { useTheme } from '@/styles/theme';

/* These screens already show their own message. */
const OWN_MESSAGE = new Set(['/', '/onboarding', '/settings', '/profile']);

/**
 * Covers a screen that would otherwise stay on loading blocks forever because
 * the signed-in profile could not be loaded and there is no saved copy.
 */
export function ProfileErrorScreen() {
  const c = useTheme();
  const { isSignedIn } = useAuth();
  const { data: profile, isError } = useMyProfile();
  const queryClient = useQueryClient();
  const pathname = usePathname();

  if (!isSignedIn || !isError || profile || OWN_MESSAGE.has(pathname)) return null;

  return (
    <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: c.bg }]}>
      <EmptyState
        icon={<CloudOff size={28} strokeWidth={2} color={c.textMuted} />}
        title="Couldn't load this"
        body="Check your internet and try again."
        actionLabel="Try again"
        // Reload everything on screen, not only the profile.
        onAction={() => void queryClient.refetchQueries({ type: 'active' })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { justifyContent: 'center' },
});
