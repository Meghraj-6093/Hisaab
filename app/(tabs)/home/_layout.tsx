import { Stack } from 'expo-router';
import { largeTitleStack } from '@/styles/navigation';
import { useTheme } from '@/styles/theme';

export default function HomeLayout() {
  const c = useTheme();
  return (
    <Stack screenOptions={{ ...largeTitleStack(c), title: 'Home' }}>
      <Stack.Screen name="index" options={{ title: 'Home' }} />
    </Stack>
  );
}
