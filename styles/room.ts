import { Platform, StyleSheet } from 'react-native';
import { radius, spacing, tabularNums, typography, type ThemeColors } from '@/styles/theme';

export function makeRoomStyles(c: ThemeColors) {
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
    balanceStripOuter: {
      width: '100%',
      paddingHorizontal: spacing.md,
      paddingBottom: spacing.sm,
    },
    balanceStrip: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: spacing.md,
      gap: spacing.md,
      minHeight: 72,
      borderRadius: radius.card,
    },
    balanceLeft: {
      flex: 1,
      minWidth: 0,
    },
    balanceWords: {
      ...typography.caption,
    },
    balanceAmount: {
      ...typography.largeTitle,
      ...tabularNums,
    },
    balanceAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      flexShrink: 0,
      minHeight: 40,
      paddingLeft: spacing.md,
      paddingRight: spacing.sm,
      borderRadius: radius.full,
    },
    balanceActionText: {
      ...typography.label,
    },
    reviewText: {
      ...typography.label,
      color: c.text,
    },
    pendingBanner: {
      width: '100%',
      paddingHorizontal: spacing.md,
      paddingBottom: spacing.sm,
    },
    pendingInner: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      minHeight: 48,
      backgroundColor: c.surface,
      borderRadius: radius.card,
    },
    pendingText: {
      ...typography.caption,
      color: c.warning,
      flex: 1,
    },
    listContent: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      gap: spacing.xs,
      flexGrow: 1,
    },
    dayWrap: {
      alignItems: 'center',
      marginVertical: spacing.sm,
    },
    dayPill: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    dayText: {
      ...typography.caption,
      color: c.textMuted,
    },
    systemWrap: {
      alignItems: 'center',
      marginVertical: spacing.xs,
      paddingHorizontal: spacing.md,
    },
    systemPill: {
      backgroundColor: c.surface,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: radius.full,
    },
    systemText: {
      ...typography.caption,
      color: c.textMuted,
      textAlign: 'center',
    },
    bubbleRow: {
      marginVertical: 2,
      maxWidth: '82%',
    },
    bubbleRowMine: {
      alignSelf: 'flex-end',
      alignItems: 'flex-end',
    },
    bubbleRowOther: {
      alignSelf: 'flex-start',
      alignItems: 'flex-start',
    },
    senderName: {
      ...typography.caption,
      color: c.textMuted,
      marginLeft: spacing.xs,
      marginBottom: 2,
    },
    bubble: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radius.bubble,
      borderWidth: 1,
      borderColor: 'transparent',
      maxWidth: '100%',
      flexShrink: 1,
    },
    bubbleMine: {
      backgroundColor: c.bubbleMine,
      borderBottomRightRadius: radius.bubbleTail,
    },
    bubbleOther: {
      backgroundColor: c.bubbleOther,
      borderBottomLeftRadius: radius.bubbleTail,
    },
    bubbleSending: {
      opacity: 0.6,
    },
    bubbleError: {
      borderColor: c.danger,
    },
    bubbleText: {
      ...typography.body,
      color: c.text,
      ...(Platform.OS === 'web'
        ? ({ wordBreak: 'break-word', overflowWrap: 'anywhere' } as object)
        : {}),
    },
    bubbleTime: {
      ...typography.micro,
      color: c.textMuted,
      marginTop: 2,
      marginHorizontal: spacing.xs,
    },
    retryText: {
      ...typography.caption,
      color: c.danger,
      marginTop: 2,
      marginHorizontal: spacing.xs,
    },

    // Composer near thumb
    composerOuter: {
      width: '100%',
      backgroundColor: c.bg,
    },
    composerWrap: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      gap: spacing.xs,
    },
    archivedNotice: {
      minHeight: 44,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.md,
    },
    counterText: {
      ...typography.caption,
      color: c.warning,
      textAlign: 'right',
    },
    composerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    addBillBtn: {
      minHeight: 48,
      borderRadius: radius.full,
      backgroundColor: c.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      gap: spacing.xs,
    },
    addBillBtnPressed: {
      backgroundColor: c.primaryPressed,
    },
    addBillBtnText: {
      ...typography.label,
      color: c.onPrimary,
    },
    input: {
      flex: 1,
      minHeight: 48,
      maxHeight: 120,
      borderRadius: 24,
      backgroundColor: c.surface,
      paddingHorizontal: spacing.lg,
      paddingVertical: 10,
      textAlignVertical: 'center',
      ...typography.body,
      color: c.text,
    },
    sendIconBtn: {
      width: 48,
      height: 48,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.primary,
    },
    sendIconBtnDisabled: {
      backgroundColor: c.surfaceAlt,
    },
    toastOverlay: {
      position: 'absolute',
      bottom: 84,
      left: 0,
      right: 0,
      alignItems: 'center',
      pointerEvents: 'none',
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
    skeletonList: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      padding: spacing.lg,
      gap: spacing.md,
      flex: 1,
    },
    skeletonBubbleLeft: {
      alignSelf: 'flex-start',
      width: '72%',
      gap: spacing.xs,
    },
    skeletonBubbleRight: {
      alignSelf: 'flex-end',
      width: '68%',
      gap: spacing.xs,
    },
    errorCard: {
      gap: spacing.md,
    },
    errorText: {
      ...typography.body,
      color: c.danger,
    },
  });
}
