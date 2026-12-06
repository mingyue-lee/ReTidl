// Sunucular: the servers down the left (as in Discord's app), the chosen one's channels by category on the right.
// A text channel opens the native chat; a voice channel joins the call (made by the web app). On iPhone the channels
// are a SwiftUI list (components/swift/ChannelList.ios.js). Under a voice channel: who is in it now. Holding a
// channel: the PC's channel menu (Move Up / Move Down / to another category, Edit, Permissions, Delete…); holding a
// category's name (Android): Move Up / Move Down.
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Alert } from '../../../lib/alert';
import * as Clipboard from 'expo-clipboard';
import { useRefresh } from '../../../lib/refresh';
import { Text } from '../../../components/Txt';
import { Stack, router } from 'expo-router';
import { Image } from 'expo-image';
import * as SecureStore from 'expo-secure-store';
import { C, url } from '../../../lib/config';
import { S, changed, req, useS, showCall, user } from '../../../lib/data';
import { can, canOpenSettings } from '../../../lib/perms';
import { Avatar, Icon, Sheet, haptic } from '../../../components/ui';
import { uname } from '../../../lib/format';
import { sendWeb } from '../../../lib/web';
import { startCall } from '../../../lib/call';
import { openPage } from '../../../lib/nav';
import ChannelList from '../../../components/swift/ChannelList';
import { t } from '../../../lib/i18n';

const initials = (name) => String(name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 3);

function ServerIcon({ s, on, onPress, onLongPress }) {
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} style={st.iconWrap}>
      <View style={[st.pill, { height: on ? 36 : 0 }]} />
      <View style={[st.icon, on && { borderRadius: 16 }]}>
        {s.icon ? <Image source={{ uri: url(s.icon) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Text style={st.initials}>{initials(s.name)}</Text>}
      </View>
    </Pressable>
  );
}

export default function Servers() {
  const s = useS();
  const [sid, setSid] = useState(null);
  const [menu, setMenu] = useState(false);
  const [held, setHeld] = useState(null); // (the channel whose menu is open)
  const [heldCat, setHeldCat] = useState(null);
  const [moving, setMoving] = useState(null); // (the channel being moved to another category)
  const [refreshing, onRefresh] = useRefresh();
  useEffect(() => { SecureStore.getItemAsync('untidl.lastServer').then((x) => x && setSid(x)).catch(() => {}); }, []);
  // (a server just joined or picked in Keşfet: app/discover.js)
  useEffect(() => { if (s.goServer && s.servers[s.goServer]) { setSid(s.goServer); SecureStore.setItemAsync('untidl.lastServer', s.goServer).catch(() => {}); S.goServer = null; } }, [s.goServer, s.servers[s.goServer]]); // eslint-disable-line react-hooks/set-state-in-effect -- (opened from elsewhere)
  const order = s.serverOrder.filter((id) => s.servers[id]);
  const cur = s.servers[sid] || s.servers[order[0]];
  const pick = (id) => { haptic.select(); setSid(id); SecureStore.setItemAsync('untidl.lastServer', id).catch(() => {}); };

  const chans = cur ? cur.channels.map((id) => s.channels[id]).filter(Boolean) : [];
  const groups = [];
  if (cur) {
    const loose = chans.filter((c) => !c.categoryId || !cur.categories.some((k) => k.id === c.categoryId));
    if (loose.length) groups.push({ id: '-', name: '', list: loose });
    // (a category whose channels are all hidden from you is hidden too; those who manage channels see it, to fill it)
    const manager = can(cur, 'manageChannels');
    for (const cat of cur.categories) {
      const list = chans.filter((c) => c.categoryId === cat.id);
      if (list.length || manager) groups.push({ id: cat.id, name: cat.name, list });
    }
  }
  // who is in a voice channel: [{ id, muted, video }]
  const peopleIn = (c) => Object.entries(s.voice || {}).filter(([, v]) => v?.channelId === c.id).map(([id, v]) => ({ id, muted: !!(v.muted || v.deafened), video: !!(v.video || v.screen) }));
  const unreadOf = (c) => !!(c.type === 'text' && c.lastMessageId && (!s.lastRead[c.id] || c.lastMessageId > s.lastRead[c.id]));
  // moving: the server puts the channel before `beforeId` in that category (none: at its end)
  const send = async (ev, d) => { const r = await req(ev, { serverId: cur.id, ...d }); if (r.error) Alert.alert('ReTidl', t(r.error)); else haptic.select(); };
  const catOf = (c) => (c.categoryId && cur.categories.some((k) => k.id === c.categoryId) ? c.categoryId : null);
  const channelActions = (c) => {
    if (!cur) return [];
    const mine = can(cur, 'manageChannels');
    const g = (groups.find((x) => x.list.includes(c)) || { list: [] }).list;
    const i = g.indexOf(c);
    return [
      c.type === 'text' && { label: t('Mark As Read'), icon: 'check', sf: 'checkmark', onPress: () => { if (c.lastMessageId) S.lastRead[c.id] = c.lastMessageId; changed(); } },
      can(cur, 'createInvite') && { label: t('Invite People'), icon: 'person-add', sf: 'person.badge.plus', onPress: () => openPage('invite', cur.id) },
      mine && { label: t('Edit Channel'), icon: 'edit', sf: 'pencil', onPress: () => openPage('channel-edit', c.id) },
      mine && i > 0 && { label: t('Move Up'), icon: 'arrow-upward', sf: 'arrow.up', onPress: () => send('channel:move', { channelId: c.id, categoryId: catOf(c), beforeId: g[i - 1].id }) },
      mine && i >= 0 && i < g.length - 1 && { label: t('Move Down'), icon: 'arrow-downward', sf: 'arrow.down', onPress: () => send('channel:move', { channelId: c.id, categoryId: catOf(c), beforeId: g[i + 2]?.id || null }) },
      mine && cur.categories.length > 0 && { label: t('Move to Category'), icon: 'layers', sf: 'folder', onPress: () => setTimeout(() => setMoving(c), 350) },
      mine && { label: t('Permissions'), icon: 'lock', sf: 'lock', onPress: () => openPage('channel-perms', c.id) },
      mine && { label: t('Delete Channel'), icon: 'delete', sf: 'trash', danger: true, onPress: () => Alert.alert(t('Delete Channel'), t('Are you sure you want to delete {name}? This cannot be undone.', { name: c.name }), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: () => req('channel:delete', { channelId: c.id }).then((r) => r.error && Alert.alert('ReTidl', t(r.error))) }]) },
      { label: t('Copy Channel ID'), icon: 'content-copy', sf: 'doc.on.doc', onPress: () => Clipboard.setStringAsync(c.id) },
    ].filter(Boolean);
  };
  const categoryActions = (k) => {
    if (!cur || !can(cur, 'manageChannels')) return [];
    const i = cur.categories.findIndex((x) => x.id === k.id);
    return [
      i > 0 && { label: t('Move Up'), icon: 'arrow-upward', onPress: () => send('category:move', { categoryId: k.id, beforeId: cur.categories[i - 1].id }) },
      i < cur.categories.length - 1 && { label: t('Move Down'), icon: 'arrow-downward', onPress: () => send('category:move', { categoryId: k.id, beforeId: cur.categories[i + 2]?.id || null }) },
      { label: t('Create Channel'), icon: 'add', onPress: () => openPage('create-channel', cur.id) },
    ].filter(Boolean);
  };
  const open = (c) => {
    haptic.light();
    if (c.type === 'voice') { startCall(c.id); return; }
    if (c.type === 'text') return router.push(`/chat/${c.id}`);
    openPage('channel', c.id); // (forums and the rest: the web app's screen)
  };

  return (
    <>
      <Stack.Screen options={{
        title: cur ? cur.name : t('Servers'),
        headerRight: () => (cur ? <Pressable hitSlop={10} onPress={() => setMenu(true)}><Icon name="more-horiz" size={26} color={C.strong} /></Pressable> : null),
      }} />
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: C.bg }}>
        <ScrollView style={st.rail} contentContainerStyle={{ paddingVertical: 8, gap: 8, alignItems: 'center' }} contentInsetAdjustmentBehavior="automatic" showsVerticalScrollIndicator={false}>
          {order.map((id) => <ServerIcon key={id} s={s.servers[id]} on={cur?.id === id} onPress={() => pick(id)} onLongPress={() => { haptic.medium(); pick(id); setMenu(true); }} />)}
          <Pressable onPress={() => openPage('add-server')} style={[st.icon, st.add]}><Icon name="add" size={26} color={C.brand} /></Pressable>
          <Pressable onPress={() => router.push('/discover')} style={[st.icon, st.add]}><Icon name="explore" size={24} color={C.brand} /></Pressable>
        </ScrollView>
        {ChannelList ? <ChannelList groups={cur ? groups : null} isUnread={unreadOf} onOpen={open} onAdd={() => openPage('add-server')} peopleIn={peopleIn} menuFor={channelActions} /> : (
        <ScrollView style={{ flex: 1 }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingBottom: 24 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.muted} />}>
          {!cur ? (
            <View style={st.empty}>
              <Icon name="layers" size={44} color={C.faint} />
              <Text style={st.emptyText}>{t("You're not in a server yet.")}</Text>
              <Pressable style={st.btn} onPress={() => openPage('add-server')}><Text style={st.btnText}>{t('Add a Server')}</Text></Pressable>
            </View>
          ) : groups.map((g) => (
            // (each category a rounded card with its channels, as the iPhone's grouped list)
            <View key={g.id} style={{ marginTop: 16 }}>
              {g.name ? <Pressable onLongPress={() => { const k = cur.categories.find((x) => x.id === g.id); if (k && categoryActions(k).length) { haptic.medium(); setHeldCat(k); } }} delayLongPress={350}><Text style={st.cat}>{g.name.toLocaleUpperCase('tr')}</Text></Pressable> : null}
              <View style={st.card}>
              {g.list.map((c, ci) => {
                const unread = unreadOf(c);
                const people = c.type === 'voice' ? peopleIn(c) : [];
                return (
                  <View key={c.id} style={ci > 0 && st.sep}>
                    <Pressable onPress={() => open(c)} onLongPress={() => { haptic.medium(); setHeld(c); }} delayLongPress={350} style={({ pressed }) => [st.ch, pressed && { backgroundColor: 'rgba(255,255,255,0.06)' }]}>
                      <Icon name={c.type === 'voice' ? 'volume-up' : c.type === 'forum' ? 'forum' : 'tag'} size={20} color={unread || people.length ? C.strong : C.muted} />
                      <Text style={[st.chName, unread && { color: C.strong, fontWeight: '700' }]} numberOfLines={1}>{c.name}</Text>
                      {unread ? <View style={st.unread} /> : null}
                    </Pressable>
                    {people.map((p) => (
                      <View key={p.id} style={st.person}>
                        <Avatar u={user(p.id)} size={22} frame={false} />
                        <Text style={st.personName} numberOfLines={1}>{uname(user(p.id))}</Text>
                        {p.video ? <Icon name="videocam" size={14} color={C.muted} /> : null}
                        {p.muted ? <Icon name="mic-off" size={14} color={C.red} /> : null}
                      </View>
                    ))}
                  </View>
                );
              })}
              </View>
            </View>
          ))}
        </ScrollView>
        )}
      </View>
      <Sheet visible={!!held} onClose={() => setHeld(null)} title={held ? `${held.type === 'voice' ? '🔊' : '#'} ${held.name}` : ''} actions={held ? channelActions(held) : []} />
      <Sheet visible={!!heldCat} onClose={() => setHeldCat(null)} title={heldCat?.name} actions={heldCat ? categoryActions(heldCat) : []} />
      <Sheet visible={!!moving} onClose={() => setMoving(null)} title={t('Move to Category')} actions={moving ? [
        { label: t('No category'), icon: 'remove-circle-outline', onPress: () => send('channel:move', { channelId: moving.id, categoryId: null, beforeId: null }) },
        ...cur.categories.filter((k) => k.id !== moving.categoryId).map((k) => ({ label: k.name, icon: 'layers', onPress: () => send('channel:move', { channelId: moving.id, categoryId: k.id, beforeId: null }) })),
      ] : []} />
      {/* (what the PC's menu under the server's name has, for what I may do here) */}
      <Sheet visible={menu} onClose={() => setMenu(false)} actions={cur ? [
        { label: t('Mark As Read'), icon: 'check', onPress: () => { cur.channels.forEach((id) => { const c = S.channels[id]; if (c?.lastMessageId) S.lastRead[id] = c.lastMessageId; }); changed(); } },
        can(cur, 'createInvite') && { label: t('Invite People'), icon: 'person-add', onPress: () => openPage('invite', cur.id) },
        { label: t('Boost This Server'), icon: 'diamond', onPress: () => router.push({ pathname: '/boost', params: { sid: cur.id } }) },
        canOpenSettings(cur) && { label: t('Server Settings'), icon: 'settings', onPress: () => openPage('server-settings', cur.id) },
        { label: t('Edit Server Profile'), icon: 'person', onPress: () => openPage('server-profile', cur.id) },
        cur.boost?.perks?.serverClips && { label: t('Server Clips'), icon: 'smart-display', onPress: () => openPage('server-clips', cur.id) },
        can(cur, 'manageChannels') && { label: t('Create Channel'), icon: 'add', onPress: () => openPage('create-channel', cur.id) },
        can(cur, 'manageChannels') && { label: t('Create Category'), icon: 'layers', onPress: () => openPage('create-category', cur.id) },
        can(cur, 'manageServer') && { label: t('Copy Server'), icon: 'content-copy', onPress: () => openPage('copy-server', cur.id) },
        cur.ownerId === s.me?.id ? { label: t('Delete Server'), icon: 'delete', danger: true, onPress: () => openPage('delete-server', cur.id) }
          : { label: t('Leave Server'), icon: 'logout', danger: true, onPress: () => openPage('leave-server', cur.id) },
        cur.ownerId !== s.me?.id && { label: t('Report Server'), icon: 'flag', danger: true, onPress: () => openPage('report-server', cur.id) },
      ].filter(Boolean) : []} />
    </>
  );
}

const st = StyleSheet.create({
  rail: { width: 76, flexGrow: 0, backgroundColor: 'rgba(0,0,0,0.22)' }, // (a little darker than the theme's background)
  iconWrap: { width: 76, alignItems: 'center', justifyContent: 'center' },
  pill: { position: 'absolute', left: 0, width: 4, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: C.strong },
  icon: { width: 52, height: 52, borderRadius: 26, backgroundColor: C.bg1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  add: { backgroundColor: C.bg2 },
  initials: { color: C.strong, fontWeight: '700', fontSize: 16 },
  cat: { color: C.muted, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.4, marginHorizontal: 24, marginBottom: 6 },
  card: { marginHorizontal: 10, borderRadius: 14, backgroundColor: C.bg2, overflow: 'hidden' },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  ch: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 14 },
  chName: { flex: 1, color: C.text, fontSize: 16.5, fontWeight: '500' },
  person: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 46, marginRight: 14, height: 34 },
  personName: { flex: 1, color: C.text, fontSize: 14.5 },
  unread: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.strong },
  empty: { alignItems: 'center', gap: 14, paddingTop: 80, paddingHorizontal: 20 },
  emptyText: { color: C.muted, fontSize: 15, textAlign: 'center' },
  btn: { backgroundColor: C.brand, paddingHorizontal: 22, height: 44, borderRadius: 12, justifyContent: 'center' },
  btnText: { color: C.onBrand, fontWeight: '700', fontSize: 15 },
});
