import { AppCrash, ScreenCrash } from '@/components/CrashScreen';
import 'react-native-url-polyfill/auto';

import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { ClerkLoaded, ClerkProvider, useAuth } from '@clerk/expo';
import { resourceCache } from '@clerk/expo/resource-cache';
import { tokenCache } from '@clerk/expo/token-cache';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { DarkTheme, Stack, ThemeProvider, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { OutboxSender } from '@/components/OutboxBanner';
import { ProfileErrorScreen } from '@/components/ProfileErrorScreen';
import { setPendingJoinCode } from '@/lib/guard';
import { CACHE_MAX_AGE, clearCache, keepCacheSaved, restoreCache } from '@/lib/offlineCache';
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
      // Saved data stays usable offline.
      gcTime: CACHE_MAX_AGE,
    },
  },
});

function SignOutCleaner() {
  const { isLoaded, isSignedIn } = useAuth();
  const queryClient = useQueryClient();
  const wasSignedIn = useRef(false);

  useEffect(() => {
    if (!isLoaded) return;
    if (isSignedIn) wasSignedIn.current = true;
    else if (wasSignedIn.current) {
      wasSignedIn.current = false;
      void clearCache(queryClient);
    }
  }, [isLoaded, isSignedIn, queryClient]);

  return null;
}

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

  const [restored, setRestored] = useState(false);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let gone = false;
    void restoreCache(queryClient).then(() => {
      if (gone) return;
      stop = keepCacheSaved(queryClient);
      setRestored(true);
    });
    return () => {
      gone = true;
      stop?.();
    };
  }, []);

  useEffect(() => {
    if ((fontsLoaded || fontError) && restored && Platform.OS !== 'web') {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError, restored]);

  if ((!fontsLoaded && !fontError) || !restored) {
    return null;
  }

  return (
    <ClerkProvider
      publishableKey={process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY!}
      tokenCache={Platform.OS === 'web' ? undefined : tokenCache}
      // Lets the phone app open while offline.
      __experimental_resourceCache={Platform.OS === 'web' ? undefined : resourceCache}
    >
      <ClerkLoaded>
        <QueryClientProvider client={queryClient}>
          <SafeAreaProvider>
            <DeepLinkWatcher />
            <SignOutCleaner />
            <OutboxSender />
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
