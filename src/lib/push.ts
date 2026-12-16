/**
 * Push notifications (Expo push service) on iOS / Android.
 *
 * After login the app asks for permission, gets an Expo push token and registers it
 * (`POST /v1/me/push-tokens`); on logout it unregisters it. Without an EAS projectId
 * (no `extra.eas.projectId` in the app config), `getExpoPushTokenAsync` throws: that is
 * logged and ignored, so development builds and Expo Go keep working without push.
 * Web: see push.web.ts (no push).
 */
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { notificationsApi } from './chat';
import { openNotification } from './notification-links';
import type { NotificationPayload } from './types';

let registeredToken: string | null = null;

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    // Chat messages are only pushed when the app has no live socket, so show everything.
    void notification;
    return { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false };
  },
});

function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
}

/** Ask for permission and register this device. Never throws. */
export async function registerForPush(): Promise<void> {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Nexhand',
        importance: AndroidImportance.HIGH,
      });
    }
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) permission = await Notifications.requestPermissionsAsync();
    if (!permission.granted) return;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: projectId() });
    await notificationsApi.registerPushToken(token, Platform.OS);
    registeredToken = token;
  } catch (error) {
    // Expected in development without an EAS projectId, on simulators, and in Expo Go on Android.
    console.log('[push] not registered:', error instanceof Error ? error.message : error);
  }
}

/** Unregister this device (call while the session is still valid). Never throws. */
export async function unregisterPush(): Promise<void> {
  const token = registeredToken;
  registeredToken = null;
  if (!token) return;
  await notificationsApi.removePushToken(token).catch(() => undefined);
}

type PushData = { notification_id?: string; kind?: string; payload?: NotificationPayload };

function handle(response: Notifications.NotificationResponse | null) {
  const data = response?.notification.request.content.data as PushData | undefined;
  if (!data?.kind) return;
  const payload = data.payload ?? {};
  if (data.notification_id) notificationsApi.markRead([data.notification_id]).catch(() => undefined);
  openNotification(data.kind, payload);
}

/** Open the right screen when a push is tapped (also the one that launched the app). */
export function usePushNavigation(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!cancelled && response) {
        handle(response);
        Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
      }
    }, () => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener(handle);
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [enabled]);
}
