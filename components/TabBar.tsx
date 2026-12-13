import type { Tabs } from 'expo-router';
import { CircleUser, House, ReceiptText, Users } from 'lucide-react-native';
import type { ComponentProps } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, shadows, spacing, useTheme } from '@/styles/theme';

const TAB_META = {
  home: { label: 'Home', Icon: House },
  rooms: { label: 'Rooms', Icon: Users },
  activity: { label: 'Activity', Icon: ReceiptText },
  profile: { label: 'Profile', Icon: CircleUser },
} as const;

type TabKey = keyof typeof TAB_META;

function isTabKey(name: string): name is TabKey {
  return name in TAB_META;
}

type Props = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const PILL_HEIGHT = 64;

/**
 * Height the floating bar covers at the bottom of a tab screen. Scroll views
 * add it as bottom padding so their last row can clear the bar.
 */
export function useTabBarSpace(): number {
  const insets = useSafeAreaInsets();
  return PILL_HEIGHT + Math.max(insets.bottom, spacing.sm) + spacing.sm;
}

/** Floating pill bar, the same on Android, iPhone and web. */
export function TabBar({ state, emitter, navigateToTab, insets }: Props) {
  const c = useTheme();

  return (
    <View style={[styles.outer, { bottom: Math.max(insets.bottom, spacing.sm) }]}>
      <View
        style={[styles.pill, shadows.floating, { backgroundColor: c.surface, borderColor: c.border }]}
        accessibilityRole="tablist"
      >
        {state.routes.map((route, index) => {
          if (!isTabKey(route.name)) return null;
          const { label, Icon } = TAB_META[route.name];
          const focused = state.index === index;

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              style={({ pressed }) => [
                styles.tab,
                focused && { backgroundColor: c.primary },
                pressed && !focused && { backgroundColor: c.surfaceAlt },
                Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
              ]}
            >
              <Icon size={24} strokeWidth={2} color={focused ? c.onPrimary : c.textMuted} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    pointerEvents: 'box-none',
  },
  pill: {
    flexDirection: 'row',
    height: PILL_HEIGHT,
    alignItems: 'center',
    padding: spacing.sm,
    gap: spacing.xs,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  tab: {
    width: 64,
    height: 48,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
