import type { ComponentProps } from 'react';
import { Tabs } from 'expo-router';
import { BarChart3, Settings, Users } from 'lucide-react-native';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts, spacing, useTheme } from '@/styles/theme';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TAB_META = {
  rooms: { label: 'Rooms', Icon: Users },
  spending: { label: 'Spending', Icon: BarChart3 },
  settings: { label: 'Settings', Icon: Settings },
} as const;

type TabKey = keyof typeof TAB_META;

function isTabKey(name: string): name is TabKey {
  return name in TAB_META;
}

function HisaabTabBar({ state, emitter, navigateToTab, insets }: TabBarProps) {
  const c = useTheme();

  return (
    <View
      style={[
        styles.outer,
        {
          backgroundColor: c.structure,
          borderTopColor: c.border,
          paddingBottom: Math.max(insets.bottom, spacing.xs),
        },
      ]}
    >
      <View style={styles.inner}>
        {state.routes.map((route, index) => {
          if (!isTabKey(route.name)) return null;
          const { label, Icon } = TAB_META[route.name];
          const focused = state.index === index;
          const tint = focused ? c.primary : c.textMuted;

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          const onLongPress = () => {
            emitter.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              onLongPress={onLongPress}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              style={({ pressed }) => [
                styles.tab,
                pressed && { backgroundColor: c.surfaceAlt },
                Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
              ]}
            >
              <View
                style={[
                  styles.indicator,
                  { backgroundColor: focused ? c.primary : 'transparent' },
                ]}
              />
              <Icon size={24} strokeWidth={2} color={tint} />
              <Text
                style={[
                  styles.label,
                  {
                    color: tint,
                    fontFamily: focused ? fonts.semibold : fonts.medium,
                  },
                ]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <HisaabTabBar {...props} />}
    >
      <Tabs.Screen name="rooms" options={{ title: 'Rooms' }} />
      <Tabs.Screen name="spending" options={{ title: 'Spending' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  outer: {
    borderTopWidth: 1,
    width: '100%',
  },
  inner: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  tab: {
    flex: 1,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
    gap: 2,
  },
  indicator: {
    width: 24,
    height: 2,
    borderRadius: 1,
    marginBottom: 2,
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
  },
});
