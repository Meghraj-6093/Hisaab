import { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { useUpdateCheck } from '@/lib/update';
import { colors, spacing, typography, type ThemeColors } from '@/styles/theme';

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    banner: {
      backgroundColor: c.bubbleMine,
      borderBottomWidth: 1,
      borderBottomColor: c.primary,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    textCol: {
      flex: 1,
      gap: 2,
    },
    title: {
      ...typography.label,
      color: c.text,
    },
    notes: {
      ...typography.caption,
      color: c.textMuted,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    downloadText: {
      ...typography.label,
      color: c.primary,
    },
    laterText: {
      ...typography.caption,
      color: c.textMuted,
    },
  });
}

export function UpdateBanner() {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeStyles(c), [c]);
  const update = useUpdateCheck();
  const [dismissed, setDismissed] = useState(false);

  if (!update || dismissed) return null;

  return (
    <View style={styles.banner}>
      <View style={styles.textCol}>
        <Text style={styles.title}>A new version ({update.versionName}) is ready</Text>
        {update.notes ? (
          <Text style={styles.notes} numberOfLines={1}>
            {update.notes}
          </Text>
        ) : null}
      </View>
      <View style={styles.actions}>
        <Pressable
          onPress={() => {
            const url = update.apkUrl || process.env.EXPO_PUBLIC_APK_URL || '';
            if (url) void Linking.openURL(url);
          }}
          accessibilityRole="button"
          accessibilityLabel="Download update"
        >
          <Text style={styles.downloadText}>Download</Text>
        </Pressable>
        <Pressable
          onPress={() => setDismissed(true)}
          accessibilityRole="button"
          accessibilityLabel="Later"
        >
          <Text style={styles.laterText}>Later</Text>
        </Pressable>
      </View>
    </View>
  );
}
