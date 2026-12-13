import { ArrowDownLeft, ArrowUpRight, CheckCircle2 } from 'lucide-react-native';
import { StyleSheet, Text, View, type TextStyle } from 'react-native';
import { formatINR, type Paise } from '@/lib/money';
import { spacing, tabularNums, typography, useTheme } from '@/styles/theme';

type Props = {
  paise: Paise;
  tone?: 'neutral' | 'positive' | 'negative' | 'muted';
  direction?: 'owe' | 'getBack' | 'settled';
  prefix?: string;
  size?: 'display' | 'title' | 'heading' | 'bodyStrong' | 'label';
  style?: TextStyle;
};

export function Money({
  paise,
  tone = 'neutral',
  direction,
  prefix,
  size = 'bodyStrong',
  style,
}: Props) {
  const c = useTheme();
  const color =
    tone === 'positive'
      ? c.positive
      : tone === 'negative'
      ? c.negative
      : tone === 'muted'
      ? c.textMuted
      : c.text;

  const iconSize = size === 'display' ? 24 : size === 'title' ? 20 : 16;
  const formatted = formatINR(Math.abs(paise));
  const text = prefix ? `${prefix} ${formatted}` : formatted;

  return (
    <View style={styles.row}>
      {direction === 'getBack' ? (
        <ArrowDownLeft size={iconSize} strokeWidth={2} color={color} />
      ) : direction === 'owe' ? (
        <ArrowUpRight size={iconSize} strokeWidth={2} color={color} />
      ) : direction === 'settled' ? (
        <CheckCircle2 size={iconSize} strokeWidth={2} color={color} />
      ) : null}
      <Text style={[typography[size], tabularNums, { color }, style]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 0,
  },
});
