/**
 * usePushNotifications.js — Production-grade Expo push notification hook
 *
 * Handles three distinct app states:
 *  1. Foreground  — notification banner shown while app is open
 *  2. Background  — user taps banner while app is backgrounded
 *  3. Killed      — user taps banner after fully closing the app
 *                   (handled via getLastNotificationResponseAsync with a
 *                   navigator-readiness polling loop)
 *
 * Routing contract (data payload fields expected from the server):
 *  Chat:      { chatId, senderId, senderName, senderPic? }
 *  Item:      { type: 'item' }
 *  LostFound: { type: 'lostFound' }
 *  Event:     { type: 'event' }
 *  Sport:     { type: 'sport' }
 */

import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import API from '../api/axios';

// ─── Permission + token registration ─────────────────────────────────────────

async function registerForPushNotificationsAsync() {
  if (!Device.isDevice) {
    console.warn('[Push] Push notifications require a physical device.');
    return null;
  }

  if (Platform.OS === 'android') {
    const channels = [
      { id: 'messages', name: 'Messages',      color: '#6366f1' },
      { id: 'items',    name: 'New Listings',   color: '#34d399' },
      { id: 'campus',   name: 'Campus Updates', color: '#f472b6' },
    ];
    for (const ch of channels) {
      await Notifications.setNotificationChannelAsync(ch.id, {
        name: ch.name,
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: ch.color,
        sound: 'default',
      });
    }
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    console.warn('[Push] Notification permission denied.');
    return null;
  }

  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;

  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    return token;
  } catch (err) {
    console.warn('[Push] Failed to get Expo push token:', err.message);
    return null;
  }
}

// ─── Navigation helper ────────────────────────────────────────────────────────

function navigateWhenReady(navigationRef, routeAction, maxAttempts = 15) {
  let attempts = 0;
  const tryOnce = () => {
    attempts += 1;
    if (navigationRef?.current?.isReady()) {
      routeAction();
    } else if (attempts < maxAttempts) {
      setTimeout(tryOnce, 200);
    } else {
      console.warn('[Push] Navigator not ready after maximum polling attempts.');
    }
  };
  setTimeout(tryOnce, 100);
}

// ─── Active chat resolver ─────────────────────────────────────────────────────
// Recursively walks the React Navigation state tree to find the chatId param
// of the currently focused ChatRoom screen, if any.

function getActiveChatId(navState) {
  if (!navState) return null;
  const route = navState.routes?.[navState.index];
  if (!route) return null;
  if (route.name === 'ChatRoom') {
    const chatId = route.params?.chat?._id;
    return chatId ? String(chatId) : null;
  }
  if (route.state) return getActiveChatId(route.state);
  return null;
}

// ─── Notification router ──────────────────────────────────────────────────────

function routeNotification(data, navigationRef) {
  if (!data || !navigationRef?.current) return;

  if (data.chatId) {
    navigateWhenReady(navigationRef, () => {
      navigationRef.current.navigate('ChatTab', {
        screen: 'ChatRoom',
        params: {
          chat: { _id: data.chatId, users: [] },
          otherUser: {
            _id: data.senderId,
            name: data.senderName || 'Unknown',
            profilePic: data.senderPic || '',
          },
        },
      });
    });
    return;
  }

  const KNOWN_TYPES = new Set(['item', 'lostFound', 'event', 'sport']);
  if (!data.type || !KNOWN_TYPES.has(data.type)) return;

  switch (data.type) {
    case 'item':
      navigateWhenReady(navigationRef, () => navigationRef.current.navigate('Home'));
      break;
    case 'lostFound':
      navigateWhenReady(navigationRef, () => navigationRef.current.navigate('Home', { screen: 'LostFound' }));
      break;
    case 'event':
      navigateWhenReady(navigationRef, () => navigationRef.current.navigate('Home', { screen: 'Events' }));
      break;
    case 'sport':
      navigateWhenReady(navigationRef, () => navigationRef.current.navigate('Home', { screen: 'Sports' }));
      break;
  }
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

/**
 * @param {React.RefObject|null} navigationRef
 *   Pass null when the user is not authenticated (e.g. guest mode) to skip
 *   token registration and notification routing.
 */
export function usePushNotifications(navigationRef) {
  const notificationListener = useRef(null);
  const responseListener     = useRef(null);
  // Stable ref so the notification handler (registered once) always reads
  // the latest navigationRef without needing to re-register.
  const navigationRefRef = useRef(navigationRef);
  useEffect(() => { navigationRefRef.current = navigationRef; }, [navigationRef]);

  // ── Notification handler: suppress if user is already viewing that chat ────
  // Registered once on mount. Dynamically checks nav state on every incoming
  // notification so no re-registration is needed when the user navigates.
  useEffect(() => {
    Notifications.setNotificationHandler({
      handleNotification: async (notification) => {
        const data = notification.request.content.data;
        if (data?.chatId && navigationRefRef.current?.current?.isReady()) {
          const state = navigationRefRef.current.current.getState();
          if (getActiveChatId(state) === String(data.chatId)) {
            // User is actively viewing this chat — suppress entirely
            return { shouldShowAlert: false, shouldPlaySound: false, shouldSetBadge: false };
          }
        }
        return { shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: true };
      },
    });
  }, []);

  // ── Token registration ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!navigationRef) return;
    registerForPushNotificationsAsync().then((token) => {
      if (token) {
        API.put('/users/push-token', { token }).catch((err) =>
          console.warn('[Push] Failed to save token to server:', err.message)
        );
      }
    });
  }, [navigationRef]);

  // ── Killed-state: check last notification ONCE on mount ───────────────────
  useEffect(() => {
    if (!navigationRef) return;
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!response) return;
        routeNotification(response.notification.request.content.data, navigationRef);
      })
      .catch(() => {});
  }, [navigationRef]);

  // ── Foreground: received listener ─────────────────────────────────────────
  useEffect(() => {
    notificationListener.current = Notifications.addNotificationReceivedListener(
      (notification) => {
        console.log('[Push] Notification received in foreground:', notification.request.identifier);
      }
    );
    return () => notificationListener.current?.remove();
  }, []);

  // ── Background + foreground tap: route to correct screen ──────────────────
  useEffect(() => {
    if (!navigationRef) return;
    responseListener.current = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        routeNotification(response.notification.request.content.data, navigationRef);
      }
    );
    return () => responseListener.current?.remove();
  }, [navigationRef]);
}
