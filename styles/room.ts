import { Platform, StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makeRoomStyles(c: ThemeColors) {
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
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      backgroundColor: c.surface,
      gap: spacing.sm,
      minHeight: 60,
    },
    headerBtn: {
      minHeight: 48,
      minWidth: 48,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.xs,
    },
    headerBtnText: {
      ...typography.label,
      color: c.primary,
    },
    headerCenter: {
      flex: 1,
      gap: 1,
    },
    headerTitle: {
      ...typography.heading,
      color: c.text,
    },
    headerSub: {
      ...typography.caption,
      color: c.textMuted,
    },
    balanceStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      backgroundColor: c.surface,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      minHeight: 44,
    },
    balanceTextPositive: {
      ...typography.label,
      color: c.positive,
      fontVariant: ['tabular-nums'],
    },
    balanceTextNegative: {
      ...typography.label,
      color: c.negative,
      fontVariant: ['tabular-nums'],
    },
    balanceTextSettled: {
      ...typography.label,
      color: c.textMuted,
    },
    balanceLink: {
      ...typography.caption,
      color: c.primary,
    },
    listContent: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      gap: spacing.xs,
      flexGrow: 1,
    },
    dayWrap: {
      alignItems: 'center',
      marginVertical: spacing.sm,
    },
    dayPill: {
      backgroundColor: c.surfaceAlt,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: radius.full,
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
      backgroundColor: c.surfaceAlt,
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
      borderWidth: 1,
      maxWidth: '100%',
      flexShrink: 1,
    },
    bubbleMine: {
      backgroundColor: c.bubbleMine,
      borderColor: c.primary,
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
    composerWrap: {
      borderTopWidth: 1,
      borderTopColor: c.border,
      backgroundColor: c.surface,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      gap: spacing.xs,
    },
    counterText: {
      ...typography.caption,
      color: c.warning,
      textAlign: 'right',
    },
    composerRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: spacing.sm,
    },
    input: {
      flex: 1,
      minHeight: 44,
      maxHeight: 120,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.bg,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      ...typography.body,
      color: c.text,
    },
    sendBtn: {
      height: 44,
      minWidth: 64,
      borderRadius: radius.button,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
    },
    sendBtnPressed: {
      backgroundColor: c.primaryPressed,
    },
    sendBtnDisabled: {
      opacity: 0.4,
    },
    sendBtnText: {
      ...typography.label,
      color: c.onPrimary,
    },
    addBillBtn: {
      height: 44,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.primary,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
    },
    addBillBtnText: {
      ...typography.label,
      color: c.primary,
    },
    toast: {
      position: 'absolute',
      bottom: 76,
      alignSelf: 'center',
      backgroundColor: c.text,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: radius.full,
    },
    toastText: {
      ...typography.caption,
      color: c.bg,
    },
    centerBox: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.xl,
      gap: spacing.md,
    },
    notMemberTitle: {
      ...typography.heading,
      color: c.text,
      textAlign: 'center',
    },
    backCardBtn: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.button,
      height: 48,
      paddingHorizontal: spacing.xl,
      justifyContent: 'center',
      alignItems: 'center',
    },
  });
}
