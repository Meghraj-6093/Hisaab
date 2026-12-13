import { useColorScheme } from 'react-native';
import { colors, type ThemeColors } from './colors';

export { colors, type ThemeColors } from './colors';
export { fonts, tabularNums, typography } from './typography';
export { motion, radius, spacing } from './spacing';
export { shadows } from './elevation';

// Returns the palette for the current system appearance (light or dark).
export function useTheme(): ThemeColors {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return colors[scheme];
}
