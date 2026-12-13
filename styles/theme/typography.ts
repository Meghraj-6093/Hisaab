import { Platform, type TextStyle } from 'react-native';

// Inter is loaded in app/_layout.tsx. iPhone uses the system font (SF) so text
// matches the rest of iOS; Android and web keep Inter.
export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

const systemFirst = (family: string): string | undefined =>
  Platform.OS === 'ios' ? undefined : family;

const face = {
  regular: systemFirst(fonts.regular),
  medium: systemFirst(fonts.medium),
  semibold: systemFirst(fonts.semibold),
  bold: systemFirst(fonts.bold),
};

// Sizes follow Apple's default Dynamic Type scale (large text style).
// Text scales with the user's system font size by default (allowFontScaling),
// so do not set fixed sizes on Text anywhere.
export const typography = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: '700', fontFamily: face.bold, letterSpacing: 0.37 },
  hero: { fontSize: 48, lineHeight: 56, fontWeight: '700', fontFamily: face.bold, letterSpacing: -1 },
  display: { fontSize: 34, lineHeight: 41, fontWeight: '700', fontFamily: face.bold, letterSpacing: 0.37 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', fontFamily: face.bold, letterSpacing: 0.35 },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: '600', fontFamily: face.semibold, letterSpacing: -0.41 },
  body: { fontSize: 17, lineHeight: 22, fontWeight: '400', fontFamily: face.regular, letterSpacing: -0.41 },
  bodyStrong: { fontSize: 17, lineHeight: 22, fontWeight: '600', fontFamily: face.semibold, letterSpacing: -0.41 },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '500', fontFamily: face.medium, letterSpacing: -0.24 },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400', fontFamily: face.regular, letterSpacing: -0.08 },
  micro: { fontSize: 11, lineHeight: 13, fontWeight: '600', fontFamily: face.semibold, letterSpacing: 0.07 },
} satisfies Record<string, TextStyle>;

export const tabularNums = {
  fontVariant: ['tabular-nums'] as ('tabular-nums')[],
};
