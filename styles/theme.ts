import { Platform, useColorScheme } from 'react-native';

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const colors = {
  light: {
    bg: '#F7F7FB',
    structure: '#E8E7F6',
    surface: '#FFFFFF',
    surfaceAlt: '#F1F0F9',
    border: '#DEDDEC',
    primary: '#4F46E5',
    primaryPressed: '#4338CA',
    onPrimary: '#FFFFFF',
    text: '#17162B',
    textMuted: '#55546B',
    textFaint: '#66657A',
    positive: '#0D7250',
    negative: '#B93E0A',
    warning: '#9A4A06',
    danger: '#B91C1C',
    onDanger: '#FFFFFF',
    info: '#1D4ED8',
    bubbleMine: '#E4E2FB',
    bubbleOther: '#FFFFFF',
    overlay: 'rgba(0,0,0,0.4)',
    qrBg: '#FFFFFF',
    categories: {
      food: '#C2410C',
      travel: '#1D4ED8',
      stay: '#6D28D9',
      rent: '#4F46E5',
      utilities: '#B45309',
      groceries: '#0D7250',
      shopping: '#BE185D',
      fun: '#7C3AED',
      other: '#55546B',
    },
    avatarPalette: [
      '#E8E7F6',
      '#E0E7FF',
      '#E2F2EA',
      '#FCE8DF',
      '#F3E8FF',
      '#E0F2FE',
      '#FEF3C7',
      '#FCE7F3',
    ],
  },
  dark: {
    bg: '#101017',
    structure: '#232236',
    surface: '#1A1A25',
    surfaceAlt: '#2A2940',
    border: '#34334A',
    primary: '#A5A0FF',
    primaryPressed: '#8F89F5',
    onPrimary: '#17153B',
    text: '#F1F0F8',
    textMuted: '#ABAAC0',
    textFaint: '#9291A8',
    positive: '#4ADE9A',
    negative: '#FB923C',
    warning: '#FBBF24',
    danger: '#F87171',
    onDanger: '#2A0A0A',
    info: '#93B4FF',
    bubbleMine: '#2C2A55',
    bubbleOther: '#1A1A25',
    overlay: 'rgba(0,0,0,0.6)',
    qrBg: '#FFFFFF',
    categories: {
      food: '#FB923C',
      travel: '#93B4FF',
      stay: '#C4B5FD',
      rent: '#A5A0FF',
      utilities: '#FBBF24',
      groceries: '#4ADE9A',
      shopping: '#F472B6',
      fun: '#C084FC',
      other: '#ABAAC0',
    },
    avatarPalette: [
      '#232236',
      '#2C2A55',
      '#1C332B',
      '#3B251E',
      '#312445',
      '#1D2F40',
      '#382E1C',
      '#3B2233',
    ],
  },
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  xxxxl: 40,
} as const;

export const radius = {
  input: 8,
  card: 12,
  button: 12,
  bubble: 18,
  bubbleTail: 4,
  sheet: 20,
  full: 9999,
} as const;

export const typography = {
  display: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '700' as const,
    fontFamily: fonts.bold,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700' as const,
    fontFamily: fonts.bold,
  },
  heading: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600' as const,
    fontFamily: fonts.semibold,
  },
  body: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400' as const,
    fontFamily: fonts.regular,
  },
  bodyStrong: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600' as const,
    fontFamily: fonts.semibold,
  },
  label: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '500' as const,
    fontFamily: fonts.medium,
  },
  caption: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400' as const,
    fontFamily: fonts.regular,
  },
  micro: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600' as const,
    fontFamily: fonts.semibold,
  },
} as const;

export const tabularNums = {
  fontVariant: ['tabular-nums'] as ('tabular-nums')[],
};

export const shadows = {
  floating: Platform.select({
    android: { elevation: 6 },
    web: { boxShadow: '0 4px 16px rgba(0, 0, 0, 0.12)' } as object,
    default: {
      shadowColor: '#000',
      shadowOpacity: 0.12,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 4 },
    },
  }),
  sheet: Platform.select({
    android: { elevation: 6 },
    web: { boxShadow: '0 -4px 16px rgba(0, 0, 0, 0.12)' } as object,
    default: {
      shadowColor: '#000',
      shadowOpacity: 0.12,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: -4 },
    },
  }),
} as const;

export type ThemeColors = (typeof colors)['light'] | (typeof colors)['dark'];

export function useTheme(): ThemeColors {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return colors[scheme];
}
