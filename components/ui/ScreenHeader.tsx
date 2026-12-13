import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { IconButton } from '@/components/ui/IconButton';
import { spacing, typography, useTheme } from '@/styles/theme';

type Props = {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  backLabel?: string;
  onTitlePress?: () => void;
  left?: ReactNode;
  right?: ReactNode;
};

export function ScreenHeader({
  title,
  subtitle,
  showBack = true,
  onBack,
  backLabel = 'Back',
  onTitlePress,
  left,
  right,
}: Props) {
  const c = useTheme();
  const handleBack = onBack ?? (() => router.back());
  const leading =
    left !== undefined
      ? left
      : showBack
      ? (
        <IconButton
          icon={<ArrowLeft size={24} strokeWidth={2} color={c.text} />}
          label={backLabel}
          onPress={handleBack}
        />
      )
      : null;

  return (
    <View
      style={[
        styles.header,
        { backgroundColor: c.structure, borderBottomColor: c.border },
      ]}
    >
      <View style={[styles.inner, !leading && styles.innerNoLeading]}>
        {leading}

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
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    borderBottomWidth: 1,
    width: '100%',
  },
  inner: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    gap: spacing.xs,
  },
  innerNoLeading: {
    paddingHorizontal: spacing.lg,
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
