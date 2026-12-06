import { useSyncExternalStore } from 'react';
import { Animated } from 'react-native';
import { Alert } from './alert';
import { router } from 'expo-router';
import { S, changed, phoneWebOpen, req, setUiMode } from './data';
import { sendWeb } from './web';
import { t } from './i18n';

/** out of ReTidl Clips (app/capp), back to the chats */
export function exitClips() {
  try { router.dismissTo('/chats'); } catch { if (router.canGoBack()) router.back(); }
}

/** a list of clips played full screen from one of them (app/clipview.js takes it) */
let clipList = null;
export function playClips(list, start = 0) {
  clipList = list;
  router.push({ pathname: '/clipview', params: { list: '1', start: String(start) } });
}
export const takeClips = () => clipList;

/** App look: these native screens, the web app made for phones, or the web app as a phone's browser shows it */
export function chooseLook() {
  if (!phoneWebOpen()) return Alert.alert(t('App look'), t('Phone web has ended. ReTidl uses the new look.'));
  Alert.alert(t('App look'), t('How the ReTidl app looks on this phone.'), [
    { text: `${t('Native (new)')}${S.uiMode === 'native' ? '  ✓' : ''}`, onPress: () => S.uiMode !== 'native' && setUiMode('native') },
    { text: `${t('Phone web (old)')}${S.uiMode === 'web' ? '  ✓' : ''}`, onPress: () => S.uiMode !== 'web' && warnPhoneWeb(() => setUiMode('web')) },
    { text: t('Cancel'), style: 'cancel' },
  ]);
}
/** before switching to Phone web: it gets no new updates and ends on 1 January 2027 */
export function warnPhoneWeb(go) {
  Alert.alert(t('Phone web is ending'), t('Phone web gets no new updates: new features only come to the new look. It will stop working on 1 January 2027, and ReTidl will then open in the new look.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Use Phone web anyway'), onPress: go },
  ]);
}

/** the DM with someone (made if there is none yet); `replace`: instead of the screen it was opened from */
export async function openDM(uid, replace = false) {
  const r = await req('dm:open', { userId: uid });
  if (r.error) return Alert.alert('ReTidl', t(r.error));
  for (let i = 0; i < 10 && !S.channels[r.channelId]; i++) await new Promise((ok) => setTimeout(ok, 100)); // (the new DM's details arrive just after)
  (replace ? router.replace : router.push)(`/chat/${r.channelId}`);
}

/**
 * A screen that is still the web app's (Settings, Server Settings, posting a clip, …). The web app already runs
 * behind the native screens (components/WebHost.js), logged in, so it opens that screen at once and slides in over
 * them, with a back button and the swipe back from the edge. `to` is what public/js/mobileapp.js opens.
 */
export function openPage(to, arg) {
  // (screens that are native now: the Store)
  if (to === 'store') { require('expo-router').router.push('/store'); return; }
  if (to === 'sub' && !arg) { require('expo-router').router.push('/tide'); return; }
  S.page = { to, arg: arg ? String(arg) : null };
  changed();
  sendWeb({ type: 'page', to, arg: arg ? String(arg) : null });
}
/** the web app's screen is closed (the back button, the swipe, or the screen closed itself) */
export function closePage(tell = true) {
  if (!S.page) return;
  S.page = null;
  changed();
  // (once it has slid away; not if another one was opened meanwhile)
  if (tell) setTimeout(() => { if (!S.page) sendWeb({ type: 'closePage' }); }, 260);
}

/**
 * The clip whose comments are open: it keeps playing behind them (app/comments.js), small, on top. `commentOpen` goes
 * from 0 to 1 as the sheet comes up, so the clip shrinks with it, also while the sheet is dragged.
 */
export const commentOpen = new Animated.Value(0);
let commenting = null;
let commentFeed = null; // (which feed opened them: only that one keeps the clip playing; another feed with the same clip stays quiet)
const commentSubs = new Set();
export function setCommenting(id, feed) { if (id == null) commentFeed = null; else if (feed !== undefined) commentFeed = feed; commenting = id; commentSubs.forEach((f) => f()); }
export const commentingFeed = () => commentFeed;
export const useCommenting = () => useSyncExternalStore((f) => { commentSubs.add(f); return () => commentSubs.delete(f); }, () => commenting);
