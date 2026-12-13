import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { PlaceholderScreen } from '@/components/PlaceholderScreen';
import { Button } from '@/components/ui';
import { spacing } from '@/styles/theme';

export default function ProfileScreen() {
  return (
    <PlaceholderScreen
      title="Profile"
      message="Your account, plan and preferences will live here."
    >
      <View style={styles.actions}>
        <Button label="Open settings" variant="secondary" onPress={() => router.push('/settings')} />
      </View>
    </PlaceholderScreen>
  );
}

const styles = StyleSheet.create({
  actions: {
    marginTop: spacing.md,
    alignSelf: 'stretch',
  },
});
