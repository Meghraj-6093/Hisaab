import * as Clipboard from 'expo-clipboard';
import { Platform, Share } from 'react-native';

/**
 * Opens the phone's share sheet (WhatsApp is one of the choices). Where there
 * is no share sheet, the text is copied instead.
 */
export async function shareText(message: string): Promise<'shared' | 'copied'> {
  if (Platform.OS === 'web') {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ text: message });
        return 'shared';
      } catch (e) {
        // Closing the share sheet is not an error.
        if ((e as { name?: string }).name === 'AbortError') return 'shared';
      }
    }
    await Clipboard.setStringAsync(message);
    return 'copied';
  }
  await Share.share({ message });
  return 'shared';
}
