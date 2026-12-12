import type { SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export function canUsePush(): boolean {
  return (
    Platform.OS === 'android' &&
    Device.isDevice &&
    Constants.executionEnvironment !== 'storeClient'
  );
}

export async function getPushPermissionStatus(): Promise<
  'granted' | 'denied' | 'undetermined' | 'unavailable'
> {
  if (!canUsePush()) return 'unavailable';
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

export async function registerForPush(supabase: SupabaseClient): Promise<boolean> {
  if (!canUsePush()) return false;

  await Notifications.setNotificationChannelAsync('default', {
    name: 'Hisaab',
    importance: Notifications.AndroidImportance.HIGH,
  });

  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;
  if (existing !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') return false;

  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;
  if (!projectId) return false;

  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  const { error } = await supabase.rpc('save_push_token', {
    p_token: token,
    p_platform: 'android',
  });
  if (error) {
    console.error('[push] save_push_token', error);
    return false;
  }
  return true;
}

export async function unregisterPush(supabase: SupabaseClient): Promise<void> {
  if (!canUsePush()) return;
  try {
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;
    if (!projectId) return;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    if (token) {
      await supabase.from('push_tokens').delete().eq('token', token);
    }
  } catch (e) {
    console.warn('[push] unregister', e);
  }
}
