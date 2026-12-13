import { Platform } from 'react-native';

// Subtle elevation. Apple relies on surfaces and separators more than shadows,
// so these stay light.
export const shadows = {
  card: Platform.select({
    android: { elevation: 1 },
    web: { boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)' } as object,
    default: {
      shadowColor: '#000000',
      shadowOpacity: 0.05,
      shadowRadius: 3,
      shadowOffset: { width: 0, height: 1 },
    },
  }),
  floating: Platform.select({
    android: { elevation: 6 },
    web: { boxShadow: '0 4px 16px rgba(0, 0, 0, 0.12)' } as object,
    default: {
      shadowColor: '#000000',
      shadowOpacity: 0.12,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 4 },
    },
  }),
  sheet: Platform.select({
    android: { elevation: 6 },
    web: { boxShadow: '0 -4px 16px rgba(0, 0, 0, 0.12)' } as object,
    default: {
      shadowColor: '#000000',
      shadowOpacity: 0.12,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: -4 },
    },
  }),
} as const;
