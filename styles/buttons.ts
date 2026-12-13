import { radius, shadows, spacing, type ThemeColors } from '@/styles/theme';

export function buttonLook(c: ThemeColors) {
  const base = {
    minHeight: 50,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: c.border,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  } as const;
  return {
    primary: { ...base, ...shadows.card, backgroundColor: c.primary },
    secondary: { ...base, backgroundColor: c.surface },
    danger: { ...base, ...shadows.card, backgroundColor: c.danger },
    disabled: { ...shadows.none, backgroundColor: c.surfaceAlt, borderColor: c.textFaint },
  };
}
