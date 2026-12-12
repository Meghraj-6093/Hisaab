export const colors = {
  light: {
    primary: '#0E7C66',
    primaryPressed: '#0A6553',
    onPrimary: '#FFFFFF',
    bg: '#F7F7F5',
    surface: '#FFFFFF',
    surfaceAlt: '#F0F0EC',
    border: '#E3E3DE',
    text: '#1A1A1A',
    textMuted: '#5F5F5A',
    textFaint: '#6F6F69',
    positive: '#12805C',
    negative: '#C2410C',
    warning: '#B45309',
    danger: '#B91C1C',
    info: '#1D4ED8',
    bubbleMine: '#DCF3EC',
    bubbleOther: '#FFFFFF',
    overlay: 'rgba(0,0,0,0.4)',
  },
  dark: {
    primary: '#3FC1A5',
    primaryPressed: '#2FA88E',
    onPrimary: '#0B1F1A',
    bg: '#121413',
    surface: '#1C1F1D',
    surfaceAlt: '#252927',
    border: '#313633',
    text: '#F2F2EE',
    textMuted: '#A3A39D',
    textFaint: '#8E8E88',
    positive: '#4ADE9A',
    negative: '#FB923C',
    warning: '#FBBF24',
    danger: '#F87171',
    info: '#93B4FF',
    bubbleMine: '#16352E',
    bubbleOther: '#1C1F1D',
    overlay: 'rgba(0,0,0,0.6)',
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
  display: { fontSize: 34, lineHeight: 40, fontWeight: '700' as const },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' as const },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: '600' as const },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' as const },
  bodyStrong: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  label: { fontSize: 14, lineHeight: 18, fontWeight: '500' as const },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: '600' as const },
} as const;

export type ThemeColors = (typeof colors)['light'] | (typeof colors)['dark'];
