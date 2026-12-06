// Menü: everything ReTidl has, in one place, as the phone's Settings app lists things: sections with a title, a
// coloured icon, and a line under each name saying what it is, so nothing has to be guessed. A row opens a native
// screen, or the web app's screen (lib/nav.js openPage). Posting stories and clips is in Sosyal. On top: you (your
// profile), and for ReTidl's staff the Admin Panel; at the bottom, Log Out.
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Alert } from '../../../lib/alert';
import { Text } from '../../../components/Txt';
import { router } from 'expo-router';
import { C, IOS, VERSION } from '../../../lib/config';
import * as Updates from 'expo-updates';
import { checkForUpdate } from '../../../lib/updates';
import { Name } from '../../../components/Name';
import { logout, setDnd, setServerBubbles, askNonUnified, useS } from '../../../lib/data';
import { statusLine, uname } from '../../../lib/format';
import { sendWeb } from '../../../lib/web';
import { Avatar, Badge, Icon, Stagger, haptic } from '../../../components/ui';
import { openPage, chooseLook } from '../../../lib/nav';
import { t } from '../../../lib/i18n';

// [section, [icon, label, what it is, what it opens (a web screen's name, or a function), the icon's colour]]
const GROUPS = [
  ['Activity', [
    ['notifications', 'Notifications', 'Likes, follows, mentions and requests', () => router.push('/notifs'), '#ff453a'],
    ['people', 'Friends', 'Your friends and friend requests', () => router.push('/friends'), '#30d158'],
    ['qr-code-scanner', 'Scan a QR code', 'Log in on a computer, add a friend', () => router.push('/scan'), '#5e5ce6'],
    ['dashboard', 'ReTidl Studio', 'How your clips are doing', 'clips-studio', '#bf5af2'],
    ['bookmark', 'Saved clips', 'The clips you saved for later', () => router.push('/saved'), '#ffb800'],
  ]],
  ['Fun', [
    // (OmTidl: discontinued, low usage)
    ['emoji-events', 'Competitions', 'Join contests and win prizes', 'contests', '#ff9f0a'],
    ['military-tech', 'Awards', 'Your badges and rewards', 'awards', '#ff9500'],
  ]],
  ['Servers', [
    ['public', 'Discover', 'Find public servers to join', () => router.push('/discover'), '#0a84ff'],
    ['add-box', 'Add a Server', 'Create your own or join with an invite', 'add-server', C.brand],
    ['person-add', 'Invite Friends', 'Bring your friends to ReTidl', 'invites', '#32ade6'],
  ]],
  ['Account', [
    ['edit', 'Edit Profile', 'Picture, name and bio', 'profile-edit', C.brand],
    ['waves', 'Dalga', 'Your balance', 'dalga', '#58c7ff'],
    ['storefront', 'Store', 'Frames, banners and effects', 'store', '#ff9f0a'],
    ['alternate-email', 'UnReads', 'New: short posts, a little app inside ReTidl', () => router.push('/ureads'), '#000000'],
    ['music-note', 'Sounds', 'Your sounds and your servers\' sounds for calls', 'sounds', '#ff375f'],
    ['emoji-emotions', 'Status', 'Online, idle, do not disturb…', 'status', '#30d158'],
    ['favorite', 'Tide', 'Support ReTidl and get extras', 'sub', '#ff375f'],
    ['settings', 'Settings', 'Account, notifications, language, themes', 'settings', '#8e8e93'],
    ['palette', 'Themes', "The app's colours", 'themes', '#ff9f0a'],
    ['auto-awesome', 'ReTidl Wrapped 2026', 'Your year on ReTidl', () => router.push('/wrapped'), '#ff5fa2'],
    ['smart-display', 'App look', 'The new look, or Phone web (ends 1 January 2027)', chooseLook, '#5e5ce6'],
  ]],
  ['Help', [
    ['campaign', 'Announcements', "What's new in ReTidl", 'news', '#0a84ff'],
    ['menu-book', 'Tutorials', 'Learn how ReTidl works', 'tutorials', '#64d2ff'],
    ['help', 'Help', 'Questions and contact', 'help', '#5e5ce6'],
    ['confirmation-number', 'Reports & Tickets', 'Talk to the ReTidl team, send screenshots and videos', 'tickets', '#ff9f0a'],
  ]],
];

// ReTidl's own staff (the founder, or anyone with a staff permission)
const STAFF = ['Staff', [['security', 'Admin Panel', 'Reports, people, servers, clips and more', () => router.push('/admin'), '#ed4245']]];

export default function Menu() {
  const s = useS();
  const me = s.me;
  const staff = !!(me?.founder || me?.staffPerms?.length);
  const out = () => Alert.alert(t('Log Out'), t('Log out of ReTidl?'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Log Out'), style: 'destructive', onPress: () => { sendWeb({ type: 'logout' }); logout(); } }]);
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: C.bg }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30, paddingTop: 4 }}>
      <Stagger>
      {me ? (
        <Pressable onPress={() => { haptic.light(); router.push(`/user/${me.id}`); }} style={({ pressed }) => [st.me, pressed && { opacity: 0.8 }]}>
          <Avatar u={me} size={56} status />
          <View style={{ flex: 1 }}>
            <Name u={me} style={st.meName} numberOfLines={1} />
            <Text style={st.about} numberOfLines={1}>{statusLine(me) || `@${me.username}`}</Text>
          </View>
          <Icon name="chevron-right" size={18} color={C.faint} />
        </Pressable>
      ) : null}
      {me ? (
        // ReTidl Wrapped 2026: watch it again any time
        <Pressable onPress={() => { haptic.light(); router.push('/wrapped'); }} style={({ pressed }) => [{ marginTop: 12 }, pressed && { opacity: 0.85 }]}>
          <LinearGradient colors={['#ff5fa2', '#7b5cff', '#2bb3c0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={st.wrap}>
            <Text style={st.wrapYear}>2026</Text>
            <View style={{ flex: 1 }}><Text style={st.wrapTitle}>ReTidl Wrapped</Text><Text style={st.wrapSub}>{t('Watch your year again')}</Text></View>
            <Icon name="play-circle-filled" size={30} color="#fff" />
          </LinearGradient>
        </Pressable>
      ) : null}
      {me ? (
        // Do Not Disturb, right under you: one switch (the moon on Sohbetler does the same)
        <View style={[st.group, st.dnd]}>
          <View style={[st.ic, { backgroundColor: C.red }]}><Icon name="bedtime" size={18} color="#fff" /></View>
          <View style={{ flex: 1 }}>
            <Text style={st.label}>{t('Do Not Disturb')}</Text>
            <Text style={st.about} numberOfLines={1}>{t('No notifications, and calls do not ring')}</Text>
          </View>
          <Switch value={me.status === 'dnd'} onValueChange={(v) => { haptic.select(); setDnd(v); }} trackColor={{ true: C.red }} />
        </View>
      ) : null}
      {me ? (
        // how server channels look: Discord's rows (off) or bubbles, as group chats (on)
        <View style={[st.group, st.dnd, { marginTop: 8 }]}>
          <View style={[st.ic, { backgroundColor: '#5865f2' }]}><Icon name="chat-bubble" size={17} color="#fff" /></View>
          <View style={{ flex: 1 }}>
            <Text style={st.label}>{t('Bubbles in servers')}</Text>
            <Text style={st.about} numberOfLines={1}>{t('Server channels look like group chats')}</Text>
          </View>
          <Switch value={!!s.serverBubbles} onValueChange={(v) => { haptic.select(); setServerBubbles(v); }} trackColor={{ true: C.brand }} />
        </View>
      ) : null}
      {me ? (
        // NonUnified UI: each part looks like the app people know for it (chats: a phone's messages app…)
        <View style={[st.group, st.dnd, { marginTop: 8 }]}>
          <View style={[st.ic, { backgroundColor: '#0a84ff' }]}><Icon name="dashboard" size={17} color="#fff" /></View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Text style={st.label}>NonUnified UI</Text><Text style={nu.tag}>{t('Not recommended')}</Text></View>
            <Text style={st.about} numberOfLines={2}>{t('Experimental: each part looks like a different app; some things are missing or work differently')}</Text>
          </View>
          <Switch value={!!s.nonUnified} onValueChange={(v) => { haptic.select(); askNonUnified(v); }} trackColor={{ true: C.brand }} />
        </View>
      ) : null}
      {(staff ? [STAFF, ...GROUPS] : GROUPS).map(([title, items]) => (
        <View key={title}>
          <Text style={st.title}>{t(title)}</Text>
          <View style={st.group}>
            {items.filter(([, , , to]) => to !== 'sub' || s.me?.sub?.visible).map(([icon, label, about, to, color], i) => (
              <Pressable key={label} onPress={() => { haptic.light(); (typeof to === 'function' ? to : () => openPage(to))(); }} style={({ pressed }) => [st.row, pressed && { backgroundColor: 'rgba(255,255,255,0.06)' }]}>
                <View style={[st.ic, { backgroundColor: color }]}><Icon name={icon} size={19} color="#fff" /></View>
                <View style={[st.main, i > 0 && st.line]}>
                  <View style={{ flex: 1 }}>
                    <Text style={st.label}>{t(label)}</Text>
                    <Text style={st.about} numberOfLines={1}>{t(about)}</Text>
                  </View>
                  {label === 'Notifications' ? <Badge n={s.notifUnread} color={C.red} text="#fff" /> : null}
                  <Icon name="chevron-right" size={16} color={C.faint} />
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
      <Pressable onPress={() => { haptic.light(); checkForUpdate(); }} style={({ pressed }) => [st.group, st.logout, pressed && { opacity: 0.7 }]}><Text style={{ color: C.brand, fontSize: 16.5, fontWeight: '600' }}>{t('Check for updates')}</Text></Pressable>
      <Pressable onPress={out} style={({ pressed }) => [st.group, st.logout, pressed && { opacity: 0.7 }]}><Text style={{ color: C.red, fontSize: 16.5, fontWeight: '600' }}>{t('Log Out')}</Text></Pressable>
      {/* which version is running: the app's, and the update it runs (when it was published), or the one built in */}
      <Text style={st.ver}>ReTidl {VERSION} · {Updates.isEmbeddedLaunch || !Updates.createdAt ? t('built-in version') : `${t('update')} ${new Date(Updates.createdAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`}</Text>
      </Stagger>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  me: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 14, borderRadius: 16, backgroundColor: C.bg2, marginTop: 6 },
  meName: { color: C.strong, fontSize: 18, fontWeight: '800' },
  dnd: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 14, minHeight: 60, marginTop: 12 },
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16 },
  wrapYear: { color: '#fff', fontSize: 28, fontWeight: '900', letterSpacing: -1 },
  wrapTitle: { color: '#fff', fontSize: 16, fontWeight: '900' },
  wrapSub: { color: 'rgba(255,255,255,0.85)', fontSize: 13 },
  ver: { color: C.faint, fontSize: 12, textAlign: 'center', marginTop: 14 },
  logout: { marginTop: 22, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.muted, fontSize: 13, fontWeight: '600', textTransform: 'uppercase', marginTop: 18, marginBottom: 7, marginLeft: 14 },
  group: { borderRadius: 14, backgroundColor: C.bg2, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingLeft: 14 },
  ic: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 60, paddingVertical: 9, paddingRight: 14 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  label: { color: C.strong, fontSize: 16.5, fontWeight: '600' },
  about: { color: C.muted, fontSize: 13.5, marginTop: 1 },
});

// (NonUnified UI's warning tag)
const nu = StyleSheet.create({ tag: { color: '#ff9f0a', fontSize: 11, fontWeight: '800', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: 'rgba(255,159,10,0.15)', overflow: 'hidden' } });
