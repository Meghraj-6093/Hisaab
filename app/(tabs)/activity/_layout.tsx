import { Stack } from 'expo-router';
import { largeTitleStack } from '@/styles/navigation';
import { useTheme } from '@/styles/theme';

export default function ActivityLayout() {
  const c = useTheme();
  return (
    <Stack screenOptions={{ ...largeTitleStack(c), title: 'Activity' }}>
      <Stack.Screen name="index" options={{ title: 'Activity' }} />
    </Stack>
  );
}
