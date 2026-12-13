import * as Clipboard from 'expo-clipboard';
import * as IntentLauncher from 'expo-intent-launcher';
import { Linking, Platform } from 'react-native';
import {
  buildUpiLink,
  formatINR,
  isValidUpiId,
  normaliseUpiId,
  type Paise,
} from '@/lib/money';

export { buildUpiLink, isValidUpiId, normaliseUpiId };

export type UpiApp = {
  key: 'gpay' | 'phonepe' | 'paytm' | 'bhim';
  label: string;
  pkg: string;
  prefill: boolean;
};

export const UPI_APPS: UpiApp[] = [
  { key: 'gpay', label: 'Google Pay', pkg: 'com.google.android.apps.nbu.paisa.user', prefill: false },
  { key: 'phonepe', label: 'PhonePe', pkg: 'com.phonepe.app', prefill: false },
  { key: 'paytm', label: 'Paytm', pkg: 'net.one97.paytm', prefill: true },
  { key: 'bhim', label: 'BHIM', pkg: 'in.org.npci.upiapp', prefill: true },
];

export function payLink(
  to: { upiId: string; upiName: string },
  amountPaise: Paise,
  roomName: string
): string {
  return buildUpiLink({
    upiId: to.upiId,
    payeeName: to.upiName,
    amountPaise,
    note: `${roomName} - Hisaab`,
  });
}

export async function openInApp(
  app: UpiApp,
  link: string,
  upiId: string,
  amountPaise: Paise,
  onToast: (msg: string) => void
): Promise<{ ok: boolean; error?: string }> {
  if (Platform.OS !== 'android') {
    return { ok: false, error: 'Only available on Android.' };
  }
  try {
    if (app.prefill) {
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
        data: link,
        packageName: app.pkg,
      });
    } else {
      await Clipboard.setStringAsync(normaliseUpiId(upiId));
      onToast(`UPI ID copied. Paste it in ${app.label} and pay ${formatINR(amountPaise)}`);
      IntentLauncher.openApplication(app.pkg);
    }
    return { ok: true };
  } catch {
    return { ok: false, error: `${app.label} isn't installed` };
  }
}

export async function openAnyUpi(link: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await Linking.openURL(link);
    return { ok: true };
  } catch {
    return { ok: false, error: 'No UPI app found on this phone. Use the QR code or copy the UPI ID.' };
  }
}
