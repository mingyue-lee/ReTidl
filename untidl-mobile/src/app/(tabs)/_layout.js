// The tab bar: the system's own (UITabBar with liquid glass on iPhone, Material on Android), with unread badges.
// The screens in it are drawn like the web app; the bar is the phone's.
import { Platform } from 'react-native';
import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { VectorIcon } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { C } from '../../lib/config';
import { S, useS, sortedDMs } from '../../lib/data';
import { t } from '../../lib/i18n';

const count = (n) => (n ? (n > 99 ? '99+' : String(n)) : undefined);

export default function Tabs() {
  const s = useS();
  const chats = sortedDMs().reduce((n, c) => n + (S.viewing === c.id ? 0 : s.unread[c.id] || 0), 0);
  const tab = (name, label, sf, sfOn, md, badge) => (
    <NativeTabs.Trigger name={name}>
      {Platform.OS === 'web' ? null : <NativeTabs.Trigger.Icon sf={{ default: sf, selected: sfOn }} src={<VectorIcon family={MaterialIcons} name={md} />} />}
      <NativeTabs.Trigger.Label>{t(label)}</NativeTabs.Trigger.Label>
      {badge ? <NativeTabs.Trigger.Badge>{badge}</NativeTabs.Trigger.Badge> : null}
    </NativeTabs.Trigger>
  );
  return (
    // (Android: the bar in the app's dark colour with every tab's name, as the iPhone's; Material's default is light)
    <NativeTabs tintColor={C.brand} iconColor={C.muted} badgeBackgroundColor={C.red} labelStyle={{ fontSize: 10.5, fontWeight: '600' }}
      {...(Platform.OS === 'android' ? { backgroundColor: C.bg2, indicatorColor: 'rgba(139,92,246,0.22)', rippleColor: 'rgba(255,255,255,0.08)', labelVisibilityMode: 'labeled' } : {})}>
      {tab('chats', 'Chats', 'bubble.left.and.bubble.right', 'bubble.left.and.bubble.right.fill', 'chat', count(chats))}
      {tab('servers', 'Servers', 'square.stack.3d.up', 'square.stack.3d.up.fill', 'layers', undefined)}
      {tab('clips', 'Social', 'play.rectangle', 'play.rectangle.fill', 'smart-display', undefined)}
      {/* (Menü is a button in Chats' top bar now, next to the QR one; UnReads has its place) */}
      {/* (named "reads": "/ureads" is UnReads' own app, which this tab opens) */}
      {tab('reads', 'UnReads', 'at', 'at', 'alternate-email', undefined)}
      {/* (your profile: Sosyal's Profile tab, and the top of Menü) */}
      {tab('support', 'Store', 'bag', 'bag.fill', 'storefront', undefined)}
    </NativeTabs>
  );
}
