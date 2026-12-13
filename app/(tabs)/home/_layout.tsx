import { Stack } from 'expo-router';
import { useTheme } from '@/styles/theme';

// Home draws its own header: greeting and one large figure.
export default function HomeLayout() {
  const c = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }} />;
}
