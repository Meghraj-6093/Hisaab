import { StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makeProStyles(c: ThemeColors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: c.bg,
    },
    wrapper: {
      flex: 1,
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      backgroundColor: c.surface,
      gap: spacing.md,
    },
    backBtn: {
      minHeight: 48,
      minWidth: 48,
      justifyContent: 'center',
    },
    backText: {
      ...typography.label,
      color: c.primary,
    },
    headerTitle: {
      ...typography.heading,
      color: c.text,
    },
    centerBox: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xxl,
      gap: spacing.md,
    },
    scroll: {
      padding: spacing.lg,
      gap: spacing.lg,
      paddingBottom: spacing.xxxxl,
    },
    card: {
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.lg,
      gap: spacing.md,
    },
    badge: {
      alignSelf: 'flex-start',
      backgroundColor: c.bubbleMine,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: radius.full,
    },
    badgeText: {
      ...typography.label,
      color: c.primary,
    },
    title: {
      ...typography.title,
      color: c.text,
    },
    subtitle: {
      ...typography.body,
      color: c.textMuted,
    },
    priceRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: spacing.xs,
    },
    price: {
      ...typography.display,
      color: c.text,
    },
    pricePeriod: {
      ...typography.body,
      color: c.textMuted,
    },
    tableHeader: {
      flexDirection: 'row',
      paddingBottom: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    tableRow: {
      flexDirection: 'row',
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      alignItems: 'center',
    },
    tableRowLast: {
      borderBottomWidth: 0,
    },
    colFeature: {
      flex: 2,
      ...typography.body,
      color: c.text,
    },
    colPlan: {
      flex: 1,
      textAlign: 'center',
      ...typography.caption,
      color: c.textMuted,
    },
    colPlanHeader: {
      flex: 1,
      textAlign: 'center',
      ...typography.label,
      color: c.text,
    },
    colProValue: {
      flex: 1,
      textAlign: 'center',
      ...typography.label,
      color: c.primary,
    },
    primaryBtn: {
      minHeight: 48,
      borderRadius: radius.button,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    primaryBtnText: {
      ...typography.label,
      color: c.onPrimary,
    },
    outlineBtn: {
      minHeight: 48,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    outlineBtnText: {
      ...typography.label,
      color: c.text,
    },
    dangerOutlineBtn: {
      minHeight: 48,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.danger,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    dangerOutlineBtnText: {
      ...typography.label,
      color: c.danger,
    },
    disabled: {
      opacity: 0.45,
    },
    noticeBox: {
      backgroundColor: c.surfaceAlt,
      borderRadius: radius.card,
      padding: spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    noticeText: {
      flex: 1,
      ...typography.body,
      color: c.text,
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'center',
      padding: spacing.xl,
    },
    modalCard: {
      width: '100%',
      maxWidth: 420,
      alignSelf: 'center',
      backgroundColor: c.surface,
      borderRadius: radius.card,
      padding: spacing.xl,
      gap: spacing.md,
    },
    modalTitle: {
      ...typography.heading,
      color: c.text,
    },
    modalBody: {
      ...typography.body,
      color: c.textMuted,
    },
    modalActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: spacing.md,
      marginTop: spacing.xs,
    },
  });
}
