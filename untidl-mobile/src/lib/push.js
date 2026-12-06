// Push notifications and the Android call screen. This file is loaded before anything else (index.js): the
// background task has to be defined at start, so a call can ring even when the app is closed.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import Constants from 'expo-constants';
import UntidlCall from '../../modules/untidl-call/src/UntidlCallModule';
import { SERVER } from './config';

const PUSH_TASK = 'untidl-push';

// Calls arrive as data-only pushes ({ type: 'call' | 'call-end', ... }); this runs even when the app is closed.
export function pushData(payload) {
  // the shape differs between platforms and Expo versions: find our fields wherever they are
  const tryParse = (x) => { if (typeof x !== 'string') return x; try { return JSON.parse(x); } catch { return null; } };
  for (const c of [payload, payload?.data, tryParse(payload?.data?.body), tryParse(payload?.data?.data), tryParse(payload?.body), payload?.notification?.request?.content?.data, payload?.request?.content?.data]) {
    const d = tryParse(c);
    if (d && typeof d === 'object' && typeof d.type === 'string') return d;
  }
  return null;
}
export function handleCallPush(d) {
  if (!d) return false;
  if (d.type === 'call') {
    const text = (() => { try { return JSON.parse(d.text); } catch { return {}; } })();
    const avatar = d.avatar ? new URL(d.avatar, SERVER).href : null;
    UntidlCall.showIncomingCall(d.channelId, d.name || 'UnTidl', avatar, text.incoming || 'Incoming voice call', text.accept || 'Accept', text.decline || 'Decline');
    return true;
  }
  if (d.type === 'call-end') {
    UntidlCall.cancelIncomingCall(d.channelId || null);
    return true;
  }
  return false;
}
TaskManager.defineTask(PUSH_TASK, ({ data, error }) => {
  if (!error) handleCallPush(pushData(data));
  return Notifications.BackgroundNotificationTaskResult?.NoData;
});
Notifications.registerTaskAsync(PUSH_TASK).catch(() => {});

// in front: the app shows messages itself, so nothing pops up from here; only a call ringing (the app's own
// reminder while the call screen shows, components/CallScreen.js) makes the phone's sound
Notifications.setNotificationHandler({
  handleNotification: async (n) => (n?.request?.content?.data?.kind === 'ring'
    ? { shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: false }
    : { shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: false, shouldShowList: true }),
});

export async function pushToken() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('messages', {
      name: 'Messages',
      importance: Notifications.AndroidImportance.HIGH, // eslint-disable-line import/namespace -- (re-exported by the package; the lint rule can't follow it)
      vibrationPattern: [0, 200, 120, 200],
      lightColor: '#8b5cf6',
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  // the push service can be unreachable for a moment (bad connection, just booted): keep trying
  for (const waitMs of [0, 5000, 15000, 30000, 60000, 120000]) {
    if (waitMs) await new Promise((r) => setTimeout(r, waitMs));
    try {
      return (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    } catch (e) {
      console.warn('[push] no token:', e?.message);
    }
  }
  return null;
}
