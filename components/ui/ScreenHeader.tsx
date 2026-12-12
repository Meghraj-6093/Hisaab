import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { IconButton } from '@/components/ui/IconButton';
import { spacing, typography, useTheme } from '@/styles/theme';

type Props = {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  backLabel?: string;
  onTitlePress?: () => void;
  left?: ReactNode;
  right?: ReactNode;
};

export function ScreenHeader({
  title,
  subtitle,
  onBack,
  backLabel = 'Back',
  onTitlePress,
  left,
  right,
}: Props) {
  const c = useTheme();
  const handleBack = onBack ?? (() => router.back());

  return (
    <View
      style={[
        styles.header,
        { backgroundColor: c.structure, borderBottomColor: c.border },
      ]}
    >
      {left ?? (
        <IconButton
          icon={<ArrowLeft size={24} strokeWidth={2} color={c.text} />}
          label={backLabel}
          onPress={handleBack}
        />
      )}

      {onTitlePress ? (
        <Pressable
          style={styles.titleBtn}
          onPress={onTitlePress}
          accessibilityRole="button"
          accessibilityLabel={title}
        >
          <Text style={[typography.heading, { color: c.text }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[typography.caption, { color: c.textMuted }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </Pressable>
      ) : (
        <View style={styles.titleWrap}>
          <Text style={[typography.title, { color: c.text }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[typography.caption, { color: c.textMuted }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      )}

      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    gap: spacing.xs,
  },
  titleWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  titleBtn: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
});
