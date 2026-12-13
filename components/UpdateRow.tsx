import { RefreshCw } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, Text, View } from 'react-native';
import { ErrorNote } from '@/components/ErrorNote';
import { type AppUpdateInfo, checkForUpdatesNow } from '@/lib/update';
import type { makeSettingsStyles } from '@/styles/settings';
import { useTheme } from '@/styles/theme';

/** The "Check for updates" row in Settings. */
export function UpdateRow({ styles }: { styles: ReturnType<typeof makeSettingsStyles> }) {
  const c = useTheme();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [release, setRelease] = useState<AppUpdateInfo | null>(null);
  const [failed, setFailed] = useState(false);

  async function onPress() {
    if (release) {
      void Linking.openURL(release.apkUrl);
      return;
    }
    if (busy) return;
    setBusy(true);
    setFailed(false);
    setMessage(null);
    try {
      const result = await checkForUpdatesNow();
      if (result.kind === 'release') setRelease(result.release);
      else setMessage(result.kind === 'restarting' ? 'Updating' : 'You have the latest version');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const status = release
    ? `Version ${release.versionName} is ready. Tap to download.`
    : busy
      ? 'Checking'
      : (message ?? 'Get the newest Hisaab');

  return (
    <View style={styles.rowDivider}>
      <Pressable
        style={({ pressed }) => [
          styles.rowItem,
          pressed && { backgroundColor: c.surfaceAlt },
          Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
        ]}
        onPress={() => void onPress()}
        accessibilityRole="button"
        accessibilityLabel="Check for updates"
      >
        <View style={styles.rowLeft}>
          <RefreshCw size={22} strokeWidth={2} color={c.textMuted} />
          <View style={styles.rowTextCol}>
            <Text style={styles.rowTitle}>Check for updates</Text>
            <Text style={styles.rowSub} accessibilityLiveRegion="polite">
              {status}
            </Text>
          </View>
        </View>
        {busy ? <ActivityIndicator color={c.primary} /> : null}
      </Pressable>
      {failed ? (
        <View style={styles.rowItem}>
          <ErrorNote>{"Couldn't check for updates. Check your internet and try again."}</ErrorNote>
        </View>
      ) : null}
    </View>
  );
}
