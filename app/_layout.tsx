import { AppCrash, ScreenCrash } from '@/components/CrashScreen';
import 'react-native-url-polyfill/auto';

import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { ClerkLoaded, ClerkProvider } from '@clerk/expo';
import { tokenCache } from '@clerk/expo/token-cache';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { DarkTheme, Stack, ThemeProvider, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ProfileErrorScreen } from '@/components/ProfileErrorScreen';
import { setPendingJoinCode } from '@/lib/guard';
import { canUsePush } from '@/lib/push';
import { colors } from '@/styles/theme';

if (Platform.OS !== 'web') {
  void SplashScreen.preventAutoHideAsync();
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

// Keeps headers and screen transitions dark, so nothing flashes white.
const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.dark.bg,
    card: colors.dark.bg,
    text: colors.dark.text,
    border: colors.dark.border,
    primary: colors.dark.primary,
  },
};

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

function DeepLinkWatcher() {
  const url = Linking.useURL();

  useEffect(() => {
    if (!url) return;
    const parsed = Linking.parse(url);
    const code = parsed.queryParams?.code;
    if (typeof code === 'string' && parsed.path?.includes('join')) {
      setPendingJoinCode(code);
    }
  }, [url]);

  return null;
}

function NotificationTapWatcher() {
  const router = useRouter();

  useEffect(() => {
    if (!canUsePush()) return;

    function handleData(data: Record<string, unknown> | undefined) {
      const roomId =
        typeof data?.room_id === 'string'
          ? data.room_id
          : typeof data?.roomId === 'string'
          ? data.roomId
          : null;
      if (!roomId) return;
      if (data?.screen === 'balances') {
        router.push({ pathname: '/balances/[roomId]', params: { roomId } });
      } else {
        router.push({ pathname: '/room/[id]', params: { id: roomId } });
      }
    }

    void Notifications.getLastNotificationResponseAsync().then((res) => {
      if (res) {
        handleData(res.notification.request.content.data as Record<string, unknown>);
      }
    });

    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      handleData(res.notification.request.content.data as Record<string, unknown>);
    });

    return () => sub.remove();
  }, [router]);

  return null;
}

/* A crash shows our own screen, not a blank one or the default. */
export { AppCrash as ErrorBoundary };
export const unstable_settings = { screenErrorBoundary: ScreenCrash };

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if ((fontsLoaded || fontError) && Platform.OS !== 'web') {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <ClerkProvider
      publishableKey={process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY!}
      tokenCache={Platform.OS === 'web' ? undefined : tokenCache}
    >
      <ClerkLoaded>
        <QueryClientProvider client={queryClient}>
          <SafeAreaProvider>
            <DeepLinkWatcher />
            <NotificationTapWatcher />
            <ThemeProvider value={navigationTheme}>
              <StatusBar style="light" />
              <Stack screenOptions={{ headerShown: false }} />
              <ProfileErrorScreen />
            </ThemeProvider>
          </SafeAreaProvider>
        </QueryClientProvider>
      </ClerkLoaded>
    </ClerkProvider>
  );
}
