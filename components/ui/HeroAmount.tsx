import { StyleSheet, Text } from 'react-native';
import { formatINR, type Paise } from '@/lib/money';
import { tabularNums, typography, useTheme } from '@/styles/theme';

/** The one very large figure on a screen. Paise are dimmed. */
export function HeroAmount({ paise }: { paise: Paise }) {
  const c = useTheme();
  const full = formatINR(Math.abs(paise));
  const [rupees, fraction] = full.split('.');

  return (
    <Text
      style={[typography.hero, tabularNums, styles.text, { color: c.text }]}
      accessibilityLabel={full}
      numberOfLines={1}
      adjustsFontSizeToFit
    >
      {rupees}
      {fraction ? <Text style={[typography.title, { color: c.textFaint }]}>.{fraction}</Text> : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: {
    alignSelf: 'stretch',
  },
});
