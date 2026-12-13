import { Platform, StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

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
      backgroundColor: c.structure,
      borderBottomWidth: 2,
      borderBottomColor: c.border,
    },
    balanceStrip: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      gap: spacing.sm,
      minHeight: 48,
    },
    balanceLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      flexWrap: 'wrap',
      flexShrink: 1,
    },
    balanceWordsPositive: {
      ...typography.label,
      color: c.positive,
    },
    balanceWordsNegative: {
      ...typography.label,
      color: c.negative,
    },
    balanceWordsSettled: {
      ...typography.label,
      color: c.textMuted,
    },
    balanceAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      flexShrink: 0,
    },
    balanceLink: {
      ...typography.label,
      color: c.primary,
    },
    pendingBanner: {
      width: '100%',
      backgroundColor: c.surfaceAlt,
      borderBottomWidth: 2,
      borderBottomColor: c.border,
    },
    pendingInner: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      minHeight: 48,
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
      backgroundColor: c.structure,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: radius.input,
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
      backgroundColor: c.structure,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: radius.card,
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
      color: c.primary,
      marginLeft: spacing.xs,
      marginBottom: 2,
    },
    bubble: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radius.bubble,
      borderWidth: 2,
      maxWidth: '100%',
      flexShrink: 1,
    },
    bubbleMine: {
      backgroundColor: c.bubbleMine,
      borderColor: c.border,
      borderBottomRightRadius: radius.bubbleTail,
    },
    bubbleOther: {
      backgroundColor: c.bubbleOther,
      borderColor: c.border,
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
      borderTopWidth: 2,
      borderTopColor: c.border,
      backgroundColor: c.surface,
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
      minHeight: 44,
      borderRadius: radius.button,
      backgroundColor: c.surface,
      borderWidth: 2,
      borderColor: c.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      gap: spacing.xs,
    },
    addBillBtnPressed: {
      backgroundColor: c.surfaceAlt,
    },
    addBillBtnText: {
      ...typography.label,
      color: c.text,
    },
    input: {
      flex: 1,
      minHeight: 44,
      maxHeight: 120,
      borderRadius: radius.button,
      backgroundColor: c.surface,
      borderWidth: 2,
      borderColor: c.border,
      paddingHorizontal: spacing.lg,
      paddingVertical: 10,
      textAlignVertical: 'center',
      ...typography.body,
      color: c.text,
    },
    sendIconBtn: {
      width: 44,
      height: 44,
      borderRadius: radius.button,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.primary,
      borderWidth: 2,
      borderColor: c.border,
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
