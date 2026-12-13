import { Delete, Divide, Minus, Plus, X } from 'lucide-react-native';
import { useEffect, type Dispatch, type SetStateAction } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { evaluateAmount, formatExpression, hasOperator, pressKey, type PadKey } from '@/lib/calc';
import { formatINR } from '@/lib/money';
import { fonts, radius, spacing, tabularNums, typography, useTheme } from '@/styles/theme';

const ROWS: PadKey[][] = [
  ['1', '2', '3', '/'],
  ['4', '5', '6', '*'],
  ['7', '8', '9', '-'],
  ['.', '0', 'back', '+'],
];

const LABELS: Partial<Record<PadKey, string>> = {
  '.': 'Point',
  '+': 'Plus',
  '-': 'Minus',
  '*': 'Times',
  '/': 'Divided by',
  back: 'Delete',
};

const OPERATOR_ICONS = { '+': Plus, '-': Minus, '*': X, '/': Divide } as const;

/** The big amount above the pad. Shows the working when there is any. */
export function AmountDisplay({
  expression,
  label,
  onPress,
}: {
  expression: string;
  label: string;
  onPress?: () => void;
}) {
  const c = useTheme();
  const working = hasOperator(expression);
  const paise = evaluateAmount(expression);
  const text = working
    ? paise === null ? '₹—' : formatINR(paise)
    : `₹${formatExpression(expression) || '0'}`;
  const dot = text.indexOf('.');

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={styles.display}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${label}, ${text}`}
      accessibilityLiveRegion="polite"
    >
      {working ? (
        <Text style={[styles.working, { color: c.textMuted }]} numberOfLines={2}>
          {formatExpression(expression)}
        </Text>
      ) : null}
      <Text
        style={[styles.value, { color: expression ? c.text : c.textFaint }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {dot === -1 ? text : text.slice(0, dot)}
        {dot === -1 ? null : <Text style={{ color: c.textFaint }}>{text.slice(dot)}</Text>}
      </Text>
    </Pressable>
  );
}

export function AmountPad({
  onChange,
  disabled = false,
}: {
  onChange: Dispatch<SetStateAction<string>>;
  disabled?: boolean;
}) {
  const c = useTheme();

  // A real keyboard works too on the web app.
  useEffect(() => {
    if (Platform.OS !== 'web' || disabled || typeof document === 'undefined') return;
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key === 'Backspace' ? 'back' : event.key;
      if (key !== 'back' && !/^[0-9.+\-*/]$/.test(key)) return;
      event.preventDefault();
      onChange((value) => pressKey(value, key as PadKey));
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onChange, disabled]);

  return (
    <View style={styles.pad}>
      {ROWS.map((row) => (
        <View key={row.join('')} style={styles.row}>
          {row.map((key) => {
            const Icon = key in OPERATOR_ICONS ? OPERATOR_ICONS[key as keyof typeof OPERATOR_ICONS] : null;
            return (
              <Pressable
                key={key}
                disabled={disabled}
                onPress={() => onChange((value) => pressKey(value, key))}
                onLongPress={key === 'back' ? () => onChange('') : undefined}
                accessibilityRole="button"
                accessibilityLabel={LABELS[key] ?? key}
                style={({ pressed }) => [
                  styles.key,
                  { backgroundColor: Icon ? c.surfaceAlt : c.surface },
                  pressed && { backgroundColor: c.border },
                  Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                ]}
              >
                {Icon ? (
                  <Icon size={22} strokeWidth={2.5} color={c.text} />
                ) : key === 'back' ? (
                  <Delete size={24} strokeWidth={2} color={c.text} />
                ) : (
                  <Text style={[styles.digit, { color: c.text }]}>{key}</Text>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  display: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 72,
    gap: spacing.xs,
  },
  working: {
    ...typography.body,
    ...tabularNums,
    textAlign: 'center',
  },
  value: {
    ...typography.hero,
    ...tabularNums,
    textAlign: 'center',
    alignSelf: 'stretch',
  },
  pad: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  key: {
    flex: 1,
    height: 48,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digit: {
    ...typography.title,
    fontFamily: fonts.semibold,
  },
});
