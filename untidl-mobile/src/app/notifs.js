// Bildirimler (the bell on Sohbetler, and the Menu): likes, comments, follows, friend requests… newest first, several people on the same thing in one row
// (the same list as the web app's, server/notifs.js). Pull down to refresh. On iPhone the SwiftUI list
// (components/swift/NotifList.ios.js); this one is Android's.
import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { Text } from '../components/Txt';
import { Stack, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { C, url } from '../lib/config';
import { S, changed, req } from '../lib/data';
import { listTime, uname } from '../lib/format';
import { Avatar, Icon, Row } from '../components/ui';
import { openNotif } from '../lib/notifopen';
import NotifList from '../components/swift/NotifList';
import { LiveAd } from '../components/LiveAd';
import { t } from '../lib/i18n';

const KIND = {
  clip_like: ['favorite', '#ff3b5c', 'liked your clip'], clip_repost: ['repeat', C.green, 'reposted your clip'], clip_comment: ['mode-comment', '#5aa2ff', 'commented on your clip'],
  comment_reply: ['reply', '#5aa2ff', 'replied to your comment'], comment_like: ['favorite', '#ff3b5c', 'liked your comment'],
  creator_prize: ['emoji-events', '#ffc83d', 'You won a Clip of the Week prize!'], creator_milestone: ['star', '#58c7ff', 'Your clip reached a milestone!'],
  clip_approved: ['check-circle', C.green, 'Your clip is now public'], clip_rejected: ['error', C.red, 'Your clip was not approved'],
  friend_request: ['person-add', C.brand, 'sent you a friend request'], friend_accept: ['people', C.brand, 'accepted your friend request'],
  profile_like: ['thumb-up', '#ff3b5c', 'liked your profile'], story_like: ['favorite', '#ff3b5c', 'liked your story'],
  story_mention: ['alternate-email', '#5aa2ff', 'mentioned you'], clip_mention: ['alternate-email', '#5aa2ff', 'mentioned you'], bio_mention: ['alternate-email', '#5aa2ff', 'mentioned you'],
  follow: ['person-add', C.green, 'started following you'],
  art_like: ['favorite', '#ff3b5c', 'liked your art'], art_comment: ['mode-comment', '#5aa2ff', 'commented on your art'], art_repost: ['repeat', C.green, 'reposted your art'],
  art_order: ['palette', C.brand, 'ordered a commission from you'], art_delivered: ['palette', C.green, 'delivered your commission'],
  art_paid: ['waves', C.green, 'accepted your commission. The Dalga is yours!'], art_refund: ['waves', '#5aa2ff', 'Your Dalga for a commission came back'],
  art_disputed: ['flag', C.red, 'reported your commission as not completed'],
  irl_like: ['favorite', '#ff3b5c', 'liked your IRL photos'], irl_comment: ['mode-comment', '#5aa2ff', 'commented on your IRL photos'],
  ft_match: ['handshake', '#7b5cff', 'is your friend now: you found each other on FriendTidl!'],
  unreads_activity: ['forum', '#6e3def', 'New UnReads notifications'],
  live: ['videocam', '#ff2d55', 'is LIVE now'], lives_open: ['videocam', '#ff2d55', 'LIVE is here! You got {n} Dalga for waiting.'],
};
const GROUPS = new Set(['clip_like', 'clip_repost', 'comment_like', 'story_like', 'follow']);

function rows(items) {
  const out = [];
  for (const n of items) {
    const prev = out[out.length - 1];
    const key = GROUPS.has(n.kind) ? `${n.kind}:${n.clip?.id || ''}:${n.comment || ''}:${n.story || ''}` : null;
    if (key && prev?.key === key && prev.at - n.at < 3 * 86400e3) { if (n.user && !prev.users.some((u) => u.id === n.user.id)) prev.users.push(n.user); prev.unread ||= n.unread; continue; }
    out.push({ ...n, key, users: n.user ? [n.user] : [] });
  }
  return out;
}

export default function Notifs() { return <NotifsView />; }

/** `tab`: shown as a tab of Sosyal (app/capp/notifs.js), with its own title instead of the stack's header */
export function NotifsView({ tab = false }) {
  const insets = useSafeAreaInsets();
  const [list, setList] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = async () => {
    const r = await req('notifs:list');
    if (r.items) setList(rows(r.items));
    if (S.notifUnread) { S.notifUnread = 0; changed(); req('notifs:seen'); }
  };
  useFocusEffect(useCallback(() => { load(); }, []));
  const open = (n) => openNotif(n);
  const head = tab
    ? <View style={[st.tabHead, { paddingTop: insets.top }]}><Text style={st.tabTitle}>{t('Notifications')}</Text></View>
    : <Stack.Screen options={{ headerShown: true, title: t('Notifications'), headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false }} />;
  if (NotifList) return <View style={{ flex: 1, backgroundColor: C.bg }}>{head}<View style={{ flex: 1, backgroundColor: C.bg }}><LiveAd where="notifs" /><NotifList list={list} kinds={KIND} onOpen={open} onRefresh={load} /></View></View>;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>{head}<FlatList
      data={list || []}
      keyExtractor={(n) => n.id}
      ListHeaderComponent={<LiveAd where="notifs" />}
      contentInsetAdjustmentBehavior={tab ? 'never' : 'automatic'}
      style={{ backgroundColor: C.bg }}
      refreshControl={<RefreshControl tintColor={C.muted} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      renderItem={({ item: n }) => {
        const [ic, color, what] = KIND[n.kind] || ['notifications', C.muted, n.text || ''];
        const who = n.users.length ? `${uname(n.users[0])}${n.users.length > 1 ? ' ' + t('and {n} others', { n: n.users.length - 1 }) : ''} ` : '';
        return (
          <Row onPress={() => open(n)} style={[st.row, n.unread && { backgroundColor: 'rgba(139,92,246,0.08)' }]}>
            <View style={{ padding: 4 }}>
              {n.users[0] ? <Avatar u={n.users[0]} size={46} /> : <View style={[st.icon, { backgroundColor: color }]}><Icon name={ic} size={24} color="#fff" /></View>}
              {n.users[0] ? <View style={[st.badge, { backgroundColor: color }]}><Icon name={ic} size={12} color="#fff" /></View> : null}
            </View>
            <Text style={st.text} numberOfLines={3}>
              <Text style={{ fontWeight: '700', color: C.strong }}>{who}</Text>{t(what, { n: n.text || '' })}{n.text && KIND[n.kind] && n.kind !== 'lives_open' ? `: ${n.text}` : ''}
              <Text style={st.when}>  {listTime(n.at)}</Text>
            </Text>
            {n.clip?.thumb ? <Image source={{ uri: url(n.clip.thumb) }} style={st.thumb} contentFit="cover" /> : null}
          </Row>
        );
      }}
      ListEmptyComponent={list ? <View style={st.empty}><Icon name="notifications-none" size={44} color={C.faint} /><Text style={st.emptyText}>{t('Nothing here yet')}</Text></View> : null}
    /></View>
  );
}

const st = StyleSheet.create({
  tabHead: { backgroundColor: C.bg, paddingHorizontal: 16 },
  tabTitle: { color: C.strong, fontSize: 26, fontWeight: '800', height: 50, lineHeight: 50 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  icon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: 1, bottom: 1, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.bg },
  text: { flex: 1, color: C.text, fontSize: 15, lineHeight: 20 },
  when: { color: C.faint, fontSize: 13 },
  thumb: { width: 44, height: 58, borderRadius: 6, backgroundColor: C.bg1 },
  empty: { alignItems: 'center', gap: 12, paddingTop: 90 },
  emptyText: { color: C.muted, fontSize: 15 },
});
