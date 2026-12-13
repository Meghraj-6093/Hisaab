import type { ComponentProps } from 'react';
import { NativeTabs } from 'expo-router/native-tabs';
import { Tabs } from 'expo-router';
import { CircleUser, House, ReceiptText, Users } from 'lucide-react-native';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts, spacing, useTheme } from '@/styles/theme';

/*
 * iOS and Android use native bottom tabs (Liquid Glass on iOS 26+).
 * Web uses a custom bar: the Radix fallback that NativeTabs renders on web
 * cannot be styled reliably and overflows horizontally.
 * Spending and Settings stay routable (for existing links) but are not in the bar.
 */
export default function TabsLayout() {
  return Platform.OS === 'web' ? <WebTabs /> : <NativeBottomTabs />;
}

function NativeBottomTabs() {
  const c = useTheme();

  return (
    <NativeTabs tintColor={c.primary} backgroundColor={c.surface} minimizeBehavior="onScrollDown">
      <NativeTabs.Trigger name="home">
        <NativeTabs.Trigger.Icon
          sf={{ default: 'house', selected: 'house.fill' }}
          md="home"
        />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="rooms">
        <NativeTabs.Trigger.Icon
          sf={{ default: 'person.2', selected: 'person.2.fill' }}
          md="group"
        />
        <NativeTabs.Trigger.Label>Rooms</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="activity">
        <NativeTabs.Trigger.Icon
          sf={{ default: 'list.bullet.rectangle', selected: 'list.bullet.rectangle.fill' }}
          md="receipt_long"
        />
        <NativeTabs.Trigger.Label>Activity</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Icon
          sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }}
          md="account_circle"
        />
        <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="spending" hidden />
      <NativeTabs.Trigger name="settings" hidden />
    </NativeTabs>
  );
}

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

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

function WebTabs() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <WebTabBar {...props} />}>
      <Tabs.Screen name="home" />
      <Tabs.Screen name="rooms" />
      <Tabs.Screen name="activity" />
      <Tabs.Screen name="profile" />
      <Tabs.Screen name="spending" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}

function WebTabBar({ state, emitter, navigateToTab, insets }: TabBarProps) {
  const c = useTheme();

  return (
    <View
      style={[
        styles.outer,
        {
          backgroundColor: c.surface,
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
          const tint = c.text;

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
                pressed && { backgroundColor: c.surfaceAlt },
                { cursor: 'pointer' } as object,
              ]}
            >
              <View
                style={[
                  styles.iconPill,
                  focused && { backgroundColor: c.primary, borderColor: c.border },
                ]}
              >
                <Icon size={22} strokeWidth={2} color={focused ? c.onPrimary : c.text} />
              </View>
              <Text
                style={[
                  styles.label,
                  { color: tint, fontFamily: focused ? fonts.semibold : fonts.medium },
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

const styles = StyleSheet.create({
  outer: {
    borderTopWidth: 2,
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
    paddingVertical: spacing.xs,
    gap: 2,
  },
  iconPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 2,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
  },
});
