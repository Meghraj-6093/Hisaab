import { Stack } from 'expo-router';
import { largeTitleStack } from '@/styles/navigation';
import { useTheme } from '@/styles/theme';

export default function ProfileLayout() {
  const c = useTheme();
  return (
    <Stack screenOptions={{ ...largeTitleStack(c), title: 'Profile', headerShown: false }}>
      <Stack.Screen name="index" options={{ title: 'Profile' }} />
    </Stack>
  );
}
