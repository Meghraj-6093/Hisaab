import type { Tabs } from 'expo-router';
import { CircleUser, House, ReceiptText, Users } from 'lucide-react-native';
import { type ComponentProps, useEffect, useState } from 'react';
import {
  Animated,
  type GestureResponderEvent,
  PanResponder,
  type PanResponderGestureState,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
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
const TAB_WIDTH = 64;
const TAB_HEIGHT = 48;
const TAB_STEP = TAB_WIDTH + spacing.xs;
// Smaller sideways movements stay taps.
const DRAG_START = 6;
const useNativeDriver = Platform.OS !== 'web';

/**
 * Height the floating bar covers at the bottom of a tab screen. Scroll views
 * add it as bottom padding so their last row can clear the bar.
 */
export function useTabBarSpace(): number {
  const insets = useSafeAreaInsets();
  return PILL_HEIGHT + Math.max(insets.bottom, spacing.sm) + spacing.sm;
}

/**
 * Floating pill bar, the same on Android, iPhone and web. Tap a tab, or drag
 * sideways and let go: the white pill follows the finger to the next tab.
 */
export function TabBar({ state, emitter, navigateToTab, insets }: Props) {
  const c = useTheme();
  const reduceMotion = useReducedMotion();
  const routes = state.routes.filter((route) => isTabKey(route.name));
  // -1 on Spending and Settings, which are not in the bar.
  const current = routes.findIndex((route) => route.key === state.routes[state.index]?.key);

  const [x] = useState(() => new Animated.Value(Math.max(current, 0) * TAB_STEP));
  const [dragOver, setDragOver] = useState<number | null>(null);
  const highlighted = dragOver ?? current;

  // Where the drag began, in page pixels. It is state because the PanResponder
  // is made again on every render, so it cannot remember this itself.
  const [startX, setStartX] = useState(0);

  function slideTo(slot: number) {
    if (reduceMotion) x.setValue(slot * TAB_STEP);
    else Animated.spring(x, { toValue: slot * TAB_STEP, useNativeDriver, bounciness: 4 }).start();
  }

  function open(slot: number) {
    const route = routes[slot];
    if (!route) return;
    const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (slot !== current && !event.defaultPrevented) navigateToTab(route.key);
  }

  // Follows the tab that is open, however it was opened.
  useEffect(() => {
    if (current < 0) return;
    if (reduceMotion) x.setValue(current * TAB_STEP);
    else Animated.spring(x, { toValue: current * TAB_STEP, useNativeDriver, bounciness: 4 }).start();
  }, [current, reduceMotion, x]);

  const positionFor = (pageX: number) =>
    Math.min((routes.length - 1) * TAB_STEP, Math.max(0, current * TAB_STEP + pageX - startX));
  const slotFor = (pageX: number) => Math.round(positionFor(pageX) / TAB_STEP);
  const isDrag = (e: GestureResponderEvent, g: PanResponderGestureState) => {
    const yes = current >= 0 && Math.abs(g.dx) > DRAG_START && Math.abs(g.dx) > Math.abs(g.dy);
    // Noted here because the distance moved starts again from zero once the drag is ours.
    if (yes) setStartX(e.nativeEvent.pageX - g.dx);
    return yes;
  };

  const drag = PanResponder.create({
    onMoveShouldSetPanResponder: isDrag,
    // Take over from the tab under the finger once it is clearly a drag.
    onMoveShouldSetPanResponderCapture: isDrag,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => x.stopAnimation(),
    onPanResponderMove: (e) => {
      x.setValue(positionFor(e.nativeEvent.pageX));
      setDragOver(slotFor(e.nativeEvent.pageX));
    },
    onPanResponderRelease: (e) => {
      const slot = slotFor(e.nativeEvent.pageX);
      setDragOver(null);
      slideTo(slot);
      if (slot !== current) open(slot);
    },
    onPanResponderTerminate: () => {
      setDragOver(null);
      slideTo(current);
    },
  });

  return (
    <View style={[styles.outer, { bottom: Math.max(insets.bottom, spacing.sm) }]}>
      <View
        {...drag.panHandlers}
        style={[
          styles.pill,
          shadows.floating,
          { backgroundColor: c.surface, borderColor: c.border },
          // Stop the browser from scrolling or selecting during a drag.
          Platform.OS === 'web' && ({ touchAction: 'none', userSelect: 'none' } as object),
        ]}
        accessibilityRole="tablist"
      >
        {current >= 0 ? (
          <Animated.View
            style={[styles.indicator, { backgroundColor: c.primary, transform: [{ translateX: x }] }]}
          />
        ) : null}
        {routes.map((route, index) => {
          if (!isTabKey(route.name)) return null;
          const { label, Icon } = TAB_META[route.name];
          const focused = current === index;
          const lit = highlighted === index;

          return (
            <Pressable
              key={route.key}
              onPress={() => open(index)}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              style={({ pressed }) => [
                styles.tab,
                pressed && !lit && { backgroundColor: c.surfaceAlt },
                Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
              ]}
            >
              <Icon size={24} strokeWidth={2} color={lit ? c.onPrimary : c.textMuted} />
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
  indicator: {
    position: 'absolute',
    pointerEvents: 'none',
    left: spacing.sm,
    // Centred in the pill, inside its 1px border.
    top: (PILL_HEIGHT - 2 - TAB_HEIGHT) / 2,
    width: TAB_WIDTH,
    height: TAB_HEIGHT,
    borderRadius: radius.full,
  },
  tab: {
    width: TAB_WIDTH,
    height: TAB_HEIGHT,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
