// UnReads at the top of Sohbetler: a box to write a read and the latest reads of the people you follow, side by side,
// so UnReads is part of the app's home and not a separate thing behind a button. Not joined yet: one card to join.
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Text } from './Txt';
import { Avatar, Icon, haptic } from './ui';
import { C } from '../lib/config';
import { req, useS } from '../lib/data';
import { UR, ago, keep, loadMe, num } from '../lib/ureads';
import { t } from '../lib/i18n';

let cache = { items: null, joined: null, at: 0 }; // (kept between visits: shown at once, refreshed after 90 s)

export default function URStrip() {
  const s = useS();
  const [st, setSt] = useState(cache);
  useFocusEffect(useCallback(() => {
    if (Date.now() - cache.at < 90e3 && cache.joined !== null) return;
    let live = true;
    (async () => {
      const me = UR.me || (await loadMe());
      if (!live || !me || me.error) return;
      let items = [];
      if (me.joined) {
        let r = await req('reads:feed', { tab: 'following' });
        if (!r.error && !(r.items || []).length) r = await req('reads:feed', {});
        items = (r.items || []).filter((p) => p?.user && (p.text || p.images?.length)).slice(0, 8);
        items.forEach(keep);
      }
      cache = { items, joined: !!me.joined, at: Date.now() };
      if (live) setSt(cache);
    })();
    return () => { live = false; };
  }, []));
  if (st.joined === null) return null;
  const open = (path) => { haptic.light(); router.push(path); };
  return (
    <View style={x.wrap}>
      <Pressable onPress={() => open('/ureads')} style={x.head}>
        <View style={x.logo}><Icon name="chat-bubble" size={14} color={C.bg} /></View>
        <Text style={x.title}>UnReads</Text>
        <Text style={x.all}>{t('See all')}</Text>
        <Icon name="chevron-right" size={18} color={C.muted} />
      </Pressable>
      {!st.joined ? (
        <Pressable onPress={() => open('/ureads')} style={x.join}>
          <Text style={x.joinT}>{t('See what your friends are saying')}</Text>
          <Text style={x.joinS}>{t('UnReads: short posts from your people, right in ReTidl. One tap to join with your account.')}</Text>
          <View style={x.joinBtn}><Text style={x.joinBtnT}>{t('Join UnReads')}</Text></View>
        </Pressable>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={x.row}>
          <Pressable onPress={() => open('/urcompose')} style={[x.card, x.write]}>
            {s.me ? <Avatar u={s.me} size={36} /> : null}
            <Text style={x.writeT}>{t("What's on your mind?")}</Text>
            <View style={x.post}><Text style={x.postT}>{t('Post')}</Text></View>
          </Pressable>
          {st.items.map((p) => (
            <Pressable key={p.id} onPress={() => open({ pathname: '/urthread', params: { id: p.id } })} style={x.card}>
              <View style={x.who}>
                <Avatar u={p.user} size={26} />
                <Text style={x.name} numberOfLines={1}>{p.user.displayName || p.user.username}</Text>
                <Text style={x.time}>{ago(p.at)}</Text>
              </View>
              <Text style={x.text} numberOfLines={4}>{p.text || '📷'}</Text>
              <View style={x.meta}>
                <Icon name="favorite-border" size={14} color={C.muted} /><Text style={x.metaT}>{num(p.likes || 0)}</Text>
                <Icon name="chat-bubble-outline" size={14} color={C.muted} /><Text style={x.metaT}>{num(p.replies || 0)}</Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const x = StyleSheet.create({
  wrap: { paddingTop: 6, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line || 'rgba(255,255,255,0.08)' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 6 },
  logo: { width: 24, height: 24, borderRadius: 7, backgroundColor: C.strong, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: C.strong, fontSize: 17, fontWeight: '800' },
  all: { color: C.muted, fontSize: 14 },
  row: { gap: 10, paddingHorizontal: 16, paddingTop: 4 },
  card: { width: 230, minHeight: 128, padding: 12, borderRadius: 16, backgroundColor: C.bg2, gap: 6 },
  write: { width: 150, alignItems: 'flex-start', justifyContent: 'space-between' },
  writeT: { color: C.muted, fontSize: 14 },
  post: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 99, backgroundColor: C.strong },
  postT: { color: C.bg, fontWeight: '700', fontSize: 13 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flex: 1, color: C.strong, fontWeight: '700', fontSize: 14 },
  time: { color: C.muted, fontSize: 12 },
  text: { color: C.text, fontSize: 14, lineHeight: 19 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 'auto' },
  metaT: { color: C.muted, fontSize: 12.5, marginRight: 8 },
  join: { marginHorizontal: 16, padding: 14, borderRadius: 16, backgroundColor: C.bg2, gap: 4 },
  joinT: { color: C.strong, fontWeight: '800', fontSize: 15 },
  joinS: { color: C.muted, fontSize: 13.5, lineHeight: 19 },
  joinBtn: { alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 99, backgroundColor: C.brand },
  joinBtnT: { color: C.onBrand, fontWeight: '800' },
});
