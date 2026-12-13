import * as Application from 'expo-application';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

export type AppUpdateInfo = {
  versionName: string;
  apkUrl: string;
  notes: string;
};

// The newest published GitHub release. Drafts and pre-releases are not returned.
const LATEST_RELEASE_URL = 'https://api.github.com/repos/Meghraj-6093/Hisaab/releases/latest';
const CHECK_INTERVAL_MS = 6 * 3600 * 1000;

/** True when release "v1.2.0" is newer than the installed "1.1.0". */
export function isNewerVersion(release: string, installed: string): boolean {
  const parts = (v: string) => v.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const a = parts(release);
  const b = parts(installed);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

/** Small changes sent with `eas update`: download now, use at the next start. */
async function fetchSmallUpdate() {
  if (!Updates.isEnabled) return;
  const found = await Updates.checkForUpdateAsync();
  if (found.isAvailable) await Updates.fetchUpdateAsync();
}

async function findNewRelease(): Promise<AppUpdateInfo | null> {
  const res = await fetch(LATEST_RELEASE_URL, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) return null;
  const release = (await res.json()) as {
    tag_name?: string;
    body?: string | null;
    assets?: { name: string; browser_download_url: string }[];
  };
  const installed = Application.nativeApplicationVersion;
  const apk = release.assets?.find((a) => a.name.toLowerCase().endsWith('.apk'));
  if (!apk || !installed || !release.tag_name || !isNewerVersion(release.tag_name, installed)) return null;
  return {
    versionName: release.tag_name.replace(/^v/i, ''),
    apkUrl: apk.browser_download_url,
    notes: (release.body ?? '').split('\n')[0].replace(/^[#*\s-]+/, '').trim(),
  };
}

/** Keeps the Android app up to date. Returns a release that needs installing, if any. */
export function useUpdateCheck(): AppUpdateInfo | null {
  const [update, setUpdate] = useState<AppUpdateInfo | null>(null);
  const lastCheckRef = useRef(0);

  useEffect(() => {
    const isAndroidApk =
      Platform.OS === 'android' && Constants.executionEnvironment !== 'storeClient';
    if (!isAndroidApk) return;

    let active = true;

    async function check() {
      const now = Date.now();
      if (now - lastCheckRef.current < CHECK_INTERVAL_MS) return;
      lastCheckRef.current = now;

      // Offline or a network error: say nothing and try again later.
      void fetchSmallUpdate().catch(() => {});
      try {
        const found = await findNewRelease();
        if (active && found) setUpdate(found);
      } catch {
        // Same here.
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
