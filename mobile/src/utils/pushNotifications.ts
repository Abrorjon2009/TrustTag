import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { api } from '../api/client';

/**
 * Push notifications via the Expo push service (FCM on Android).
 * Web is skipped entirely; emulators and Expo Go fail quietly.
 * Needs an EAS dev/preview build on a real device to actually receive pushes.
 */

let handlerSet = false;
let lastHandledId: string | null = null;

function ensureHandler() {
  if (handlerSet || Platform.OS === 'web') return;
  handlerSet = true;
  // Show pushes as banners even while the app is open.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

/** Asks for permission, gets this device's Expo push token and sends it to the server. */
export async function registerForPushNotifications(): Promise<void> {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  try {
    ensureHandler();

    // Android 13+ only shows the permission prompt once a channel exists.
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#FF231F7C',
      });
    }

    const { status: existing } = await Notifications.getPermissionsAsync();
    let status = existing;
    if (existing !== 'granted') {
      status = (await Notifications.requestPermissionsAsync()).status;
    }
    if (status !== 'granted') return;

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
    if (!projectId) return;

    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    if (token) await api.registerPushToken(token);
  } catch (err) {
    console.log('Push registration skipped:', err);
  }
}

/** Tells the server to stop pushing to this device. Must run while still signed in. */
export function unregisterPushNotifications(): void {
  if (Platform.OS === 'web') return;
  api.unregisterPushToken().catch(() => {});
}

/**
 * Calls `onOpenTrade` when the user taps a push that belongs to a trade,
 * including the tap that launched the app. Returns an unsubscribe function.
 */
export function listenForTradeTaps(onOpenTrade: (tradeId: string) => void): () => void {
  if (Platform.OS === 'web') return () => {};
  ensureHandler();

  const handle = (response: Notifications.NotificationResponse | null) => {
    // The launch tap is returned again on every resubscribe; open it only once.
    const id = response?.notification.request.identifier;
    if (!id || id === lastHandledId) return;
    lastHandledId = id;
    const tradeId = response?.notification.request.content.data?.tradeId;
    if (typeof tradeId === 'string' && tradeId) onOpenTrade(tradeId);
  };

  Notifications.getLastNotificationResponseAsync().then(handle).catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}
