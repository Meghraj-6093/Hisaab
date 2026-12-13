import { colors, type ThemeColors } from './colors';

export { colors, pickById, type ThemeColors } from './colors';
export { fonts, tabularNums, typography } from './typography';
export { motion, radius, spacing, stroke } from './spacing';
export { shadows } from './elevation';

// The app is dark only, whatever the phone is set to.
export function useTheme(): ThemeColors {
  return colors.dark;
}
