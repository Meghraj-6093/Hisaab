import { router } from 'expo-router';
import { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import type { ProFeature } from '@/lib/errors';
import { colors, radius, spacing, typography, type ThemeColors } from '@/styles/theme';

const FEATURE_COPY: Record<ProFeature, { title: string; body: string }> = {
  general: {
    title: 'Unlock Hisaab Pro',
    body: 'Get unlimited rooms, receipt scanning, item splits, monthly bills, reminders, charts and export.',
  },
  rooms: {
    title: 'Unlimited active rooms',
    body: 'Free includes up to 3 active rooms. Upgrade to Pro to create or join as many rooms as you need.',
  },
  receipt_scan: {
    title: 'Scan receipts with your camera',
    body: 'Snap a receipt and Hisaab fills in the total and line items automatically, up to 30 scans a day.',
  },
  item_split: {
    title: 'Split bills item by item',
    body: 'Assign each dish or item to the people who shared it, with tax and tip split proportionally.',
  },
  recurring: {
    title: 'Monthly recurring bills',
    body: 'Set up rent, Wi-Fi, or maid bills once and let Hisaab add them automatically every month.',
  },
  charts: {
    title: 'Spending charts',
    body: 'See your monthly spending broken down by category and room over time.',
  },
  export: {
    title: 'Export room history',
    body: 'Download a clean CSV or PDF summary of every bill and payment in a room.',
  },
  auto_remind: {
    title: 'Automatic payment reminders',
    body: 'Hisaab gently reminds friends who still owe you every 3 or 7 days.',
  },
};

type Props = {
  open: boolean;
  feature: ProFeature | null;
  onClose: () => void;
};

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'flex-end',
      alignItems: 'center',
    },
    backdrop: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    sheet: {
      width: '100%',
      maxWidth: 560,
      backgroundColor: c.surface,
      borderTopLeftRadius: radius.sheet,
      borderTopRightRadius: radius.sheet,
      padding: spacing.xl,
      gap: spacing.md,
    },
    handle: {
      width: 36,
      height: 4,
      borderRadius: radius.full,
      backgroundColor: c.border,
      alignSelf: 'center',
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
    body: {
      ...typography.body,
      color: c.textMuted,
    },
    price: {
      ...typography.label,
      color: c.text,
    },
    primaryBtn: {
      minHeight: 48,
      borderRadius: radius.button,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: spacing.xs,
    },
    primaryBtnText: {
      ...typography.label,
      color: c.onPrimary,
    },
    secondaryBtn: {
      minHeight: 48,
      borderRadius: radius.button,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryBtnText: {
      ...typography.label,
      color: c.textMuted,
    },
  });
}

export function ProUpsellSheet({ open, feature, onClose }: Props) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const c = colors[scheme];
  const styles = useMemo(() => makeStyles(c), [c]);

  const copy = feature ? FEATURE_COPY[feature] : FEATURE_COPY.general;

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.badge}>
            <Text style={styles.badgeText}>Hisaab Pro</Text>
          </View>
          <Text style={styles.title}>{copy.title}</Text>
          <Text style={styles.body}>{copy.body}</Text>
          <Text style={styles.price}>₹10/month · Cancel any time</Text>
          <Pressable
            style={styles.primaryBtn}
            onPress={() => {
              onClose();
              router.push('/pro');
            }}
          >
            <Text style={styles.primaryBtnText}>Get Pro</Text>
          </Pressable>
          <Pressable style={styles.secondaryBtn} onPress={onClose}>
            <Text style={styles.secondaryBtnText}>Not now</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
