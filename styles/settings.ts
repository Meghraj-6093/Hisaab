import { StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makeSettingsStyles(c: ThemeColors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: c.structure,
    },
    bodyWrap: {
      flex: 1,
      backgroundColor: c.bg,
    },
    wrapper: {
      flex: 1,
      width: '100%',
    },
    scroll: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      padding: spacing.lg,
      gap: spacing.lg,
      paddingBottom: spacing.xxxl,
    },
    sectionHeading: {
      ...typography.heading,
      color: c.text,
    },
    sectionLabel: {
      ...typography.caption,
      color: c.textMuted,
      marginBottom: -spacing.sm,
      paddingHorizontal: spacing.xs,
    },
    profileHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    profileMeta: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    profileName: {
      ...typography.bodyStrong,
      color: c.text,
    },
    profileUpi: {
      ...typography.caption,
      color: c.textMuted,
    },
    rowsCard: {
      padding: 0,
      overflow: 'hidden',
    },
    rowItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 52,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      gap: spacing.md,
    },
    rowDivider: {
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    rowLeft: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    rowTextCol: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    rowTitle: {
      ...typography.bodyStrong,
      color: c.text,
    },
    rowSub: {
      ...typography.caption,
      color: c.textMuted,
    },
    chipsRow: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    helper: {
      ...typography.caption,
      color: c.textMuted,
    },
    validText: {
      ...typography.caption,
      color: c.positive,
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
    },
    actionsGroup: {
      gap: spacing.sm,
    },
    dialogOverlay: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.lg,
    },
    dialogBackdrop: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    dialogCard: {
      width: '100%',
      maxWidth: 420,
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.xl,
      gap: spacing.md,
    },
    dialogBtns: {
      flexDirection: 'row',
      gap: spacing.md,
      marginTop: spacing.xs,
    },
    dialogSlot: {
      flex: 1,
    },
    skeletonWrap: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      padding: spacing.lg,
      gap: spacing.lg,
    },
    centerBox: {
      flex: 1,
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      justifyContent: 'center',
      padding: spacing.lg,
      gap: spacing.md,
    },
  });
}
