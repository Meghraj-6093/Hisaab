import { Tabs } from 'expo-router';
import { TabBar } from '@/components/TabBar';

/*
 * One floating tab bar on every platform.
 * Spending and Settings stay routable (for existing links) but are not in the bar.
 */
export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="home" />
      <Tabs.Screen name="rooms" />
      <Tabs.Screen name="activity" />
      <Tabs.Screen name="profile" />
      <Tabs.Screen name="spending" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}
