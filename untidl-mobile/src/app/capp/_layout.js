// ReTidl Sosyal as its own app inside the app, as on the web (clips.js .capp): its own tab bar (the system's, liquid
// glass on iPhone) with Home, Explore, + to post, Profile, and Chats to go back to the rest of ReTidl. Opened by the
// Sosyal tab ((tabs)/clips), over everything. Icons only, no words under them (as TikTok's: they say what they are).
import { useCallback } from 'react';
import { BackHandler, Platform } from 'react-native';
import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { VectorIcon, useFocusEffect } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { exitClips } from '../../lib/nav';
import { t } from '../../lib/i18n';

export default function SocialApp() {
  // (Android's back: out of Sosyal, to the chats)
  // (only while Sosyal itself shows: a page opened over it, like FriendTidl's "Wants to be your friend", goes back itself)
  useFocusEffect(useCallback(() => { const b = BackHandler.addEventListener('hardwareBackPress', () => { exitClips(); return true; }); return () => b.remove(); }, []));
  const tab = (name, label, sf, sfOn, md, hidden) => (
    <NativeTabs.Trigger name={name} hidden={hidden}>
      {Platform.OS === 'web' ? null : <NativeTabs.Trigger.Icon sf={{ default: sf, selected: sfOn }} src={<VectorIcon family={MaterialIcons} name={md} />} />}
      <NativeTabs.Trigger.Label hidden>{t(label)}</NativeTabs.Trigger.Label>
    </NativeTabs.Trigger>
  );
  return (
    <NativeTabs tintColor="#ffffff" iconColor="rgba(255,255,255,0.6)" labelStyle={{ fontSize: 10.5, fontWeight: '600' }} {...(Platform.OS === 'android' ? { backgroundColor: '#000000', indicatorColor: 'rgba(255,255,255,0.14)', rippleColor: 'rgba(255,255,255,0.08)' } : {})}>
      {tab('index', 'Home', 'house', 'house.fill', 'home')}
      {/* (IRL where Explore was: an iPhone tab bar shows five; Explore is the search button at the top of Home) */}
      {tab('irl', 'IRL', 'camera', 'camera.fill', 'photo-camera')}
      {tab('explore', 'Explore', 'magnifyingglass', 'magnifyingglass', 'search', true)}
      {tab('friends', 'FriendTidl', 'person.2', 'person.2.fill', 'people')}
      {/* (Notifications: the bell next to the LIVE button; app/capp/notifs.js stays for old links) */}
      {tab('notifs', 'Notifications', 'bell', 'bell.fill', 'notifications', true)}
      {/* (LIVE: the LIVE button at the top of Home; app/capp/lives.js stays for old links) */}
      {tab('lives', 'LIVE', 'dot.radiowaves.left.and.right', 'dot.radiowaves.left.and.right', 'live-tv', true)}
      {tab('me', 'Profile', 'person.crop.circle', 'person.crop.circle.fill', 'account-circle')}
      {tab('chats', 'Chats', 'bubble.left.and.bubble.right', 'bubble.left.and.bubble.right.fill', 'chat')}
    </NativeTabs>
  );
}
