import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

export type AppUpdateInfo = {
  versionName: string;
  apkUrl: string;
  notes: string;
};

const CHECK_INTERVAL_MS = 6 * 3600 * 1000;

export function useUpdateCheck(): AppUpdateInfo | null {
  const [update, setUpdate] = useState<AppUpdateInfo | null>(null);
  const lastCheckRef = useRef(0);

  useEffect(() => {
    const isAndroidApk =
      Platform.OS === 'android' && Constants.executionEnvironment !== 'storeClient';
    if (!isAndroidApk) return;

    const siteUrl = (process.env.EXPO_PUBLIC_SITE_URL ?? '').replace(/\/$/, '');
    if (!siteUrl) return;

    let active = true;

    async function check() {
      const now = Date.now();
      if (now - lastCheckRef.current < CHECK_INTERVAL_MS) return;
      lastCheckRef.current = now;

      try {
        const res = await fetch(`${siteUrl}/latest.json`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          versionCode?: number;
          versionName?: string;
          apk_url?: string;
          apkUrl?: string;
          notes?: string;
        };
        const latestCode = Number(data.versionCode ?? 0);
        const currentCode = Number(Application.nativeBuildVersion ?? 0);
        if (!active || !Number.isFinite(latestCode) || !Number.isFinite(currentCode)) return;
        if (latestCode > currentCode) {
          setUpdate({
            versionName: String(data.versionName ?? latestCode),
            apkUrl: String(data.apk_url ?? data.apkUrl ?? process.env.EXPO_PUBLIC_APK_URL ?? ''),
            notes: String(data.notes ?? ''),
          });
        }
      } catch {
        // Offline or network error: fail silently.
      }
    }

    void check();

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void check();
      }
    });

    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  return update;
}
