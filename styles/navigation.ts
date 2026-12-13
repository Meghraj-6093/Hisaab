import type { NativeStackNavigationOptions } from 'expo-router';
import { Platform } from 'react-native';
import { typography, type ThemeColors } from '@/styles/theme';

/** Stack header options for tab screens that show a large native title. */
export function largeTitleStack(c: ThemeColors): NativeStackNavigationOptions {
  return {
    headerLargeTitle: true,
    headerLargeTitleShadowVisible: false,
    headerShadowVisible: false,
    headerTintColor: c.primary,
    headerStyle: { backgroundColor: c.structure },
    headerLargeStyle: { backgroundColor: c.structure },
    headerTitleStyle:
      Platform.OS === 'web'
        ? // Web has no large titles, so match the size ScreenHeader uses.
          {
            color: c.text,
            fontFamily: typography.title.fontFamily,
            fontSize: typography.title.fontSize,
            fontWeight: typography.title.fontWeight,
          }
        : { color: c.text },
    headerLargeTitleStyle: { color: c.text },
    contentStyle: { backgroundColor: c.bg },
  };
}
