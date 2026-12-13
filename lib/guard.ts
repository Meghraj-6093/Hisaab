import { useAuth } from '@clerk/expo';
import { usePathname, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useMyProfile } from '@/lib/queries';

let pendingJoinCode: string | null = null;

export function setPendingJoinCode(code: string | null) {
  pendingJoinCode = code ? code.replace(/\s/g, '').toUpperCase() : null;
}

export function peekPendingJoinCode(): string | null {
  return pendingJoinCode;
}

export function consumePendingJoinCode(): string | null {
  const code = pendingJoinCode;
  pendingJoinCode = null;
  return code;
}

/**
 * Route guard used by app screens (everything except `/` and `/onboarding`).
 * Returns `{ ready: boolean }` — render nothing or a loader until `ready` is true.
 */
export function useGuard(): { ready: boolean; profileError: boolean } {
  const { isLoaded, isSignedIn } = useAuth();
  const { data: profile, isLoading: profileLoading, isError } = useMyProfile();
  const router = useRouter();
  const pathname = usePathname();
  // A failed profile fetch is NOT the same as "no profile": never send the user
  // to onboarding because of a network error.
  const profileError = Boolean(isSignedIn && isError && !profile);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      if (pathname !== '/') {
        router.replace('/');
      }
      return;
    }
    if (profileLoading || profileError) return;
    if (!profile) {
      if (pathname !== '/onboarding') {
        router.replace('/onboarding');
      }
    }
  }, [isLoaded, isSignedIn, profileLoading, profileError, profile, pathname, router]);

  const ready = Boolean(isLoaded && isSignedIn && !profileLoading && profile);
  return { ready, profileError };
}

/**
 * Redirects away from `/` or `/onboarding` once the user is signed in with a profile
 * (or to `/onboarding` if signed in on `/` without a profile).
 */
export function useAuthScreenRedirect(screen: 'index' | 'onboarding'): {
  checking: boolean;
  profileError: boolean;
  retryProfile: () => void;
} {
  const { isLoaded, isSignedIn } = useAuth();
  const { data: profile, isLoading: profileLoading, isError, refetch } = useMyProfile();
  const router = useRouter();
  const profileError = Boolean(isSignedIn && isError && !profile);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      if (screen === 'onboarding') {
        router.replace('/');
      }
      return;
    }
    if (profileLoading || profileError) return;
    if (profile) {
      const code = consumePendingJoinCode();
      if (code) {
        router.replace({ pathname: '/join' as never, params: { code } } as never);
      } else {
        router.replace('/rooms');
      }
      return;
    }
    if (screen === 'index') {
      router.replace('/onboarding');
    }
  }, [isLoaded, isSignedIn, profileLoading, profileError, profile, screen, router]);

  const checking = !isLoaded || (Boolean(isSignedIn) && (profileLoading || Boolean(profile)));
  return { checking, profileError, retryProfile: () => void refetch() };
}
