// Sohbetler: every DM and group, newest first, with the last message (on iPhone a SwiftUI list: swift/ChatList), drawn like the web app's chat list
// (public/js/app.js appChatsHTML). Swipe a chat right to pin it, left to delete it from the list. At the top, while the
// native screens are in beta, a note leads to App look.
import { useMemo, useState } from 'react';
import { FtBanner } from '../../../components/FtPromo';
import { FlatList, Platform, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Name } from '../../../components/Name';
import { WrapBanner } from '../../../components/WrapPromo';
import { useRefresh } from '../../../lib/refresh';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { Text } from '../../../components/Txt';
import { Stack, router } from 'expo-router';
import { C } from '../../../lib/config';
import { S, setDnd, useS, sortedDMs, dmOther, typingIn, togglePin, hideChat } from '../../../lib/data';
import { chooseLook, openPage } from '../../../lib/nav';
import { previewText, listTime, statusLine, channelTitle } from '../../../lib/format';
import { Avatar, Badge, HeaderBtn, Icon, Row, Sheet, haptic } from '../../../components/ui';
import ChatList from '../../../components/swift/ChatList';
import IMList from '../../../components/IMList';
import URStrip from '../../../components/URStrip';
import { StreakChip } from '../../../components/Pet';
import { LiveAd } from '../../../components/LiveAd';
import { t } from '../../../lib/i18n';

function GroupPic({ c, size }) {
  const others = c.recipients.filter((r) => r !== S.me?.id).slice(0, 2).map((r) => S.users[r]);
  if (c.icon) return <Avatar src={c.icon} size={size} />;
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', top: 0, left: 0 }}><Avatar u={others[0]} size={size * 0.7} /></View>
      <View style={{ position: 'absolute', bottom: 0, right: 0, borderRadius: size, borderWidth: 2, borderColor: C.bg }}><Avatar u={others[1] || others[0]} size={size * 0.7} /></View>
    </View>
  );
}

/** NonUnified UI: pinned chats as big round pictures, three in a row (a blue dot for unread) */
function Pinned({ list }) {
  const s = useS();
  if (!list.length) return null;
  return (
    <View style={st.pins}>
      {list.map((c) => {
        const other = c.type === 'dm' ? dmOther(c) : null;
        const n = s.unread[c.id] || 0;
        return (
          <Pressable key={c.id} onPress={() => router.push(`/chat/${c.id}`)} style={st.pin}>
            <View>{other ? <Avatar u={other} size={78} frame={false} /> : <GroupPic c={c} size={78} />}{n ? <View style={st.pinDot} /> : null}</View>
            <Text style={st.pinName} numberOfLines={1}>{channelTitle(c)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function ChatRow({ c, onMenu }) {
  const s = useS();
  const p = s.previews[c.id];
  const n = s.unread[c.id] || 0;
  const other = c.type === 'dm' ? dmOther(c) : null;
  const typing = typingIn(c.id).length > 0;
  const pinned = s.pins.includes(c.id);
  const act = (icon, label, color, fn) => (
    <Pressable onPress={() => { haptic.medium(); fn(); }} style={[st.swipeBtn, { backgroundColor: color }]}>
      <Icon name={icon} size={22} color="#fff" />
      <Text style={st.swipeText}>{label}</Text>
    </Pressable>
  );
  // (harder to pull: it only starts after a real sideways drag, moves slower than the finger, and the buttons stay
  // open only when pulled most of the way; a small or slanted drag springs back)
  return (
    <Swipeable friction={2.8} overshootLeft={false} overshootRight={false}
      dragOffsetFromLeftEdge={28} dragOffsetFromRightEdge={28} leftThreshold={70} rightThreshold={70}
      renderLeftActions={() => act('push-pin', t(pinned ? 'Unpin' : 'Pin'), '#8e8e93', () => togglePin(c.id))}
      renderRightActions={() => act('delete', t('Delete'), C.red, () => hideChat(c.id))}>
    {s.nonUnified ? (
      <Row onPress={() => router.push(`/chat/${c.id}`)} onLongPress={() => { haptic.medium(); onMenu(c); }} style={st.imRow}>
        <View style={st.imDot}>{n ? <View style={st.imDotIn} /> : null}</View>
        <View style={st.pic}>{other ? <Avatar u={other} size={48} frame={false} /> : <GroupPic c={c} size={48} />}</View>
        <View style={st.imMain}>
          <View style={st.top}>
            <Text style={st.name} numberOfLines={1}>{channelTitle(c)}</Text>
            {p ? <Text style={st.time}>{listTime(p.ts)}</Text> : null}
            <Icon name="chevron-right" size={20} color={C.faint} />
          </View>
          <Text style={[st.line, typing && { color: '#0a84ff' }]} numberOfLines={2}>
            {typing ? t('typing…') : p ? previewText(c, p) : other ? statusLine(other) : t('{n} members', { n: c.recipients.length })}
          </Text>
        </View>
      </Row>
    ) : (
    <Row onPress={() => router.push(`/chat/${c.id}`)} onLongPress={() => { haptic.medium(); onMenu(c); }} style={st.row}>
      {/* (room around the picture, so a frame doesn't reach over the next row; as the iPhone's list) */}
      <View style={st.pic}>{other ? <Avatar u={other} size={50} status /> : <GroupPic c={c} size={50} />}</View>
      <View style={st.main}>
        <View style={st.top}>
          {other && c.type === 'dm' ? <View style={{ flex: 1 }}><Name u={other} style={st.name} numberOfLines={1} /></View> : <Text style={st.name} numberOfLines={1}>{channelTitle(c)}</Text>}
          {p ? <Text style={[st.time, n && { color: C.brand, fontWeight: '700' }]}>{listTime(p.ts)}</Text> : null}
        </View>
        <View style={st.bottom}>
          <Text style={[st.line, n && { color: C.text }, typing && { color: C.brand }]} numberOfLines={1}>
            {typing ? t('typing…') : p ? previewText(c, p) : other ? statusLine(other) : t('{n} members', { n: c.recipients.length })}
          </Text>
          <StreakChip c={c} />
          {pinned ? <Icon name="push-pin" size={15} color={C.muted} /> : null}
          <Badge n={n} />
        </View>
      </View>
    </Row>
    )}
    </Swipeable>
  );
}


/** the new look's note at the top of Chats, as before: tap to choose how the app looks (Native, or Phone web until it ends) */
function Beta() {
  return (
    <Pressable onPress={chooseLook} style={({ pressed }) => [st.beta, pressed && { opacity: 0.8 }]}>
      <View style={st.betaTag}><Text style={st.betaTagText}>BETA</Text></View>
      <Text style={st.betaText}>{t('This is the beta of the new mobile UI.')} <Text style={{ color: C.brand, fontWeight: '700' }}>{t('Tap to choose how the app looks')}</Text></Text>
    </Pressable>
  );
}

export default function Chats() {
  const s = useS();
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState(null);
  const [refreshing, onRefresh] = useRefresh();
  // (worked out on every redraw: a new message, a pin or a read changes the order, and those change S in place)
  const dms = sortedDMs();
  const k = q.trim().toLocaleLowerCase('tr');
  const all = k ? dms.filter((c) => channelTitle(c).toLocaleLowerCase('tr').includes(k)) : dms;
  const incoming = Object.values(s.rels).filter((x) => x === 'incoming').length;
  const dnd = s.me?.status === 'dnd';
  // (kept the same between redraws: new options reset the system's search bar, which closed it on each letter and message)
  const options = useMemo(() => ({
        headerSearchBarOptions: { placeholder: t('Search'), onChangeText: (e) => setQ(e.nativeEvent.text), onCancelButtonPress: () => setQ(''), hideWhenScrolling: false, barTintColor: C.scheme === 'light' ? undefined : C.bg1, textColor: C.strong, hintTextColor: C.muted, headerIconColor: C.muted, tintColor: C.brand },
        // (the moon: Do Not Disturb on / off in one tap; red while it is on)
        headerLeft: () => <HeaderBtn icon={dnd ? 'bedtime' : 'bedtime-off'} color={dnd ? C.red : C.muted} onPress={() => { setDnd(!dnd); haptic[dnd ? 'light' : 'success'](); }} />,
        headerRight: () => (
          // (Android: a Settings button, easy to find; the QR scanner is in the Menu there, so the title isn't covered)
          <View style={{ flexDirection: 'row', gap: Platform.OS === 'android' ? 8 : 14 }}>
            <HeaderBtn icon="menu" dot={s.notifUnread > 0} onPress={() => router.push('/menu')} />
            {Platform.OS === 'android' ? <HeaderBtn icon="settings" onPress={() => openPage('settings')} /> : <HeaderBtn icon="qr-code-scanner" onPress={() => router.push('/scan')} />}
            <HeaderBtn icon="people" dot={incoming > 0} onPress={() => router.push('/friends')} />
            <HeaderBtn icon="edit-square" onPress={() => router.push({ pathname: '/friends', params: { pick: '1' } })} />
          </View>
        ),
        // (NonUnified UI: the big "Messages" title is in the list itself)
        ...(s.nonUnified ? { headerTitle: () => null } : {}),
  }), [dnd, incoming, s.nonUnified, s.notifUnread]);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={s.nonUnified ? { headerShown: false } : options} />
      {s.nonUnified ? <IMList chats={dms} /> : ChatList ? <ChatList chats={all} q="" header={<><WrapBanner /><FtBanner /><URStrip /><LiveAd where="chats" /></>} /> : <FlatList
        data={all}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.muted} />}
        contentInsetAdjustmentBehavior="automatic"
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => <ChatRow c={item} onMenu={setMenu} />}
        keyboardDismissMode="on-drag"
        ListHeaderComponent={s.nonUnified ? <><Text style={st.imTitle}>{t('Messages')}</Text><Pinned list={all.filter((c) => s.pins.includes(c.id)).slice(0, 9)} /><URStrip /></> : <><WrapBanner /><Beta /><FtBanner /><URStrip /><LiveAd where="chats" /></>}
        ListEmptyComponent={s.ready && !q ? (
          <View style={st.empty}>
            <Icon name="chat-bubble-outline" size={44} color={C.faint} />
            <Text style={st.emptyText}>{t('No chats yet. Find your friends and say hi!')}</Text>
            <Pressable style={st.btn} onPress={() => router.push('/friends')}><Text style={st.btnText}>{t('Friends')}</Text></Pressable>
          </View>
        ) : null}
      />}
      <Sheet visible={!!menu} onClose={() => setMenu(null)} actions={menu ? [
        { label: channelTitle(menu), icon: 'chat', onPress: () => router.push(`/chat/${menu.id}`) },
        menu.type === 'dm' && { label: t('Profile'), icon: 'person', onPress: () => router.push(`/user/${dmOther(menu).id}`) },
      ].filter(Boolean) : []} />
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 12, gap: 8, backgroundColor: C.bg },
  // (NonUnified UI)
  imTitle: { color: C.strong, fontSize: 34, fontWeight: '800', letterSpacing: -0.5, paddingHorizontal: 18, paddingTop: 4, paddingBottom: 8 },
  pins: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingBottom: 8 },
  pin: { width: '33.33%', alignItems: 'center', gap: 6, paddingVertical: 8 },
  pinName: { color: C.muted, fontSize: 12, maxWidth: 100 },
  pinDot: { position: 'absolute', left: -2, top: 30, width: 12, height: 12, borderRadius: 6, backgroundColor: '#0a84ff', borderWidth: 2, borderColor: C.bg },
  imRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.bg, paddingVertical: 4 },
  imDot: { width: 22, alignItems: 'center' },
  imDotIn: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#0a84ff' },
  imMain: { flex: 1, paddingVertical: 10, paddingRight: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, gap: 2 },
  pic: { padding: 6 },
  swipeBtn: { width: 84, alignItems: 'center', justifyContent: 'center', gap: 4 },
  swipeText: { color: '#fff', fontSize: 12.5, fontWeight: '700' },
  main: { flex: 1, minWidth: 0, paddingVertical: 14, paddingRight: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, color: C.strong, fontSize: 17, fontWeight: '700' },
  time: { color: C.muted, fontSize: 13.5 },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3, minHeight: 22 },
  line: { flex: 1, color: C.muted, fontSize: 15, lineHeight: 20 },
  beta: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginBottom: 10, padding: 10, paddingRight: 12, borderRadius: 12, backgroundColor: 'rgba(139,92,246,0.12)', borderWidth: 1, borderColor: 'rgba(139,92,246,0.3)' },
  betaTag: { backgroundColor: C.brand, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  betaTagText: { color: C.onBrand, fontSize: 10.5, fontWeight: '800' },
  betaText: { flex: 1, color: C.text, fontSize: 13, lineHeight: 18 },
  empty: { alignItems: 'center', gap: 14, paddingTop: 70, paddingHorizontal: 32 },
  emptyText: { color: C.muted, fontSize: 15, textAlign: 'center' },
  btn: { backgroundColor: C.brand, paddingHorizontal: 28, height: 44, borderRadius: 12, justifyContent: 'center' },
  btnText: { color: C.onBrand, fontWeight: '700', fontSize: 15.5 },
});
