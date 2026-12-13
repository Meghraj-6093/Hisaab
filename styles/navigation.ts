import type { NativeStackNavigationOptions } from 'expo-router';
import type { ThemeColors } from '@/styles/theme';

/** Stack header options for tab screens that show a large native title. */
export function largeTitleStack(c: ThemeColors): NativeStackNavigationOptions {
  return {
    headerLargeTitle: true,
    headerLargeTitleShadowVisible: false,
    headerShadowVisible: false,
    headerTintColor: c.primary,
    headerStyle: { backgroundColor: c.bg },
    headerLargeStyle: { backgroundColor: c.bg },
    headerTitleStyle: { color: c.text },
    headerLargeTitleStyle: { color: c.text },
    contentStyle: { backgroundColor: c.bg },
  };
}
