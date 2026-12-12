import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { spacing, typography, useTheme } from '@/styles/theme';

type Props = {
  icon?: ReactNode;
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function EmptyState({ icon, title, body, actionLabel, onAction }: Props) {
  const c = useTheme();

  return (
    <View style={styles.container}>
      {icon ? <View style={styles.iconWrap}>{icon}</View> : null}
      <Text style={[typography.heading, styles.centerText, { color: c.text }]}>
        {title}
      </Text>
      <Text style={[typography.body, styles.centerText, { color: c.textMuted }]}>
        {body}
      </Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} style={styles.btn} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.xxxl,
    gap: spacing.md,
  },
  iconWrap: {
    marginBottom: spacing.xs,
  },
  centerText: {
    textAlign: 'center',
  },
  btn: {
    marginTop: spacing.sm,
    minWidth: 160,
  },
});
