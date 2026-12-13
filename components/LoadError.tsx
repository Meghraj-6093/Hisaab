import { StyleSheet, Text } from 'react-native';
import { Button, Card } from '@/components/ui';
import { spacing, typography, useTheme } from '@/styles/theme';

/** The one "this didn't load" box, used by every screen. */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const c = useTheme();
  return (
    <Card style={styles.card}>
      <Text style={[typography.body, styles.text, { color: c.danger }]} accessibilityLiveRegion="polite">
        {message}
      </Text>
      <Button label="Try again" variant="secondary" onPress={onRetry} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: spacing.md },
  text: { textAlign: 'center' },
});
