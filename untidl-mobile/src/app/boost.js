// A server's boosts, native (the web app's Server Settings → Boost): its level and how many boosts it has, a bar to
// the next level, Boost this server / Take a boost back with yours, what each level gives, and who boosts it.
// Opened with ?sid= from the server's menu. Getting boosts (paying) is the web app's (not on iPhone: App Store rules).
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Text } from '../components/Txt';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { C, IOS } from '../lib/config';
import { req, useS } from '../lib/data';
import { uname } from '../lib/format';
import { Avatar, Icon, Stagger, haptic } from '../components/ui';
import { openPage } from '../lib/nav';
import { useRefresh } from '../lib/refresh';
import { t } from '../lib/i18n';

const PINK = '#ff73fa';
const LEVEL_NAMES = ['No level', 'Level 1', 'Level 2', 'Level 3'];
// what each level gives, in words (the numbers come from the server: boosts.js PERKS)
const ROWS = [
  ['emojis', (v) => t('{n} custom emoji', { n: v })], ['stickers', (v) => t('{n} stickers', { n: v })], ['sounds', (v) => t('{n} sounds', { n: v })], ['uploadMB', (v) => t('Images up to {n} MB', { n: v })],
  ['voiceKbps', (v) => (v ? t('Voice at {n} kbps', { n: v }) : '')], ['screen', (v) => (v === 'hd60' ? t('Screen share 1080p 60 fps') : v === 'hd' ? t('Screen share 1080p') : '')],
  ['animatedIcon', (v) => (v ? t('Animated server icon') : '')], ['serverClips', (v) => (v ? t('Server clips') : '')], ['streak', (v) => (v ? t('Server streak and pet') : '')],
  ['vanity', (v) => (v ? t('Custom invite link') : '')], ['roleIcons', (v) => (v ? t('Role icons') : '')], ['stage', (v) => (v ? t('Stage channels') : '')],
  ['voiceLimit', (v) => (v ? t('Voice channel user limits') : '')], ['omRooms', (v) => (v ? t('The server’s own OmTidl') : '')], ['animatedBanner', (v) => (v ? t('Animated banner') : '')],
  ['profilesForAll', (v) => (v ? t('Server profiles for every member') : '')], ['hostedBot', (v) => (v ? t('A hosted Bot Builder bot') : '')], ['featured', (v) => (v ? t('Highlighted in Discover') : '')],
];

export default function Boost() {
  const { sid } = useLocalSearchParams();
  const s = useS();
  const srv = s.servers[sid];
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => req('boost:info', { serverId: sid }).then((x) => { if (x.error) { Alert.alert('ReTidl', t(x.error)); router.back(); } else setR(x); });
  useEffect(() => { load(); }, [sid]); // eslint-disable-line react-hooks/exhaustive-deps
  const [refreshing, onRefresh] = useRefresh(load);
  const act = async (kind) => {
    setBusy(true);
    const x = await req(kind === 'give' ? 'boost:give' : 'boost:remove', { serverId: sid });
    setBusy(false);
    if (x.error) return Alert.alert('ReTidl', t(x.error));
    haptic.success();
    load();
  };
  const head = <Stack.Screen options={{ headerShown: true, title: t('Server Boost'), headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false }} />;
  if (!r) return <View style={{ flex: 1, backgroundColor: C.bg }}>{head}<ActivityIndicator color={C.muted} style={{ marginTop: 60 }} /></View>;
  const free = r.mine.slots - r.mine.given;
  const next = r.levels[r.level + 1];
  const from = r.levels[r.level] || 0;
  const fill = next ? Math.max(0.04, Math.min(1, (r.count - from) / (next - from))) : 1;
  // a level's perks: what is new or bigger than the level before
  const perksOf = (lv) => ROWS.map(([k, f]) => { const now = f(r.all[lv][k]); return now && now !== f(r.all[lv - 1][k]) ? now : null; }).filter(Boolean);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.muted} />}>
      <Stagger>
      {head}
      <View style={st.hero}>
        <LinearGradient colors={[PINK + '55', '#5865f222']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={st.gem}><Icon name="diamond" size={30} color="#fff" /><Text style={st.gemN}>{r.level}</Text></View>
        <Text style={st.server} numberOfLines={1}>{srv?.name}</Text>
        <Text style={st.level}>{t(LEVEL_NAMES[r.level])} · {t('{n} boosts', { n: r.count })}</Text>
        <View style={st.bar}><View style={[st.barFill, { width: `${fill * 100}%` }]} /></View>
        <Text style={st.next}>{next ? t('{n} more for {lv}', { n: next - r.count, lv: t(LEVEL_NAMES[r.level + 1]) }) : t('Every perk is unlocked')}</Text>
      </View>

      <View style={st.box}>
        <Text style={st.mine}>{r.mine.slots ? t('You have {n} boosts · {u} in use · {h} here', { n: r.mine.slots, u: r.mine.given, h: r.mine.here }) : t('Boosts come with Tide Basic (1), Tide Plus (2) and Tide Pro (3), or on their own.')}</Text>
        {free > 0 ? (
          <Pressable disabled={busy} onPress={() => act('give')} style={({ pressed }) => [st.cta, (busy || pressed) && { opacity: 0.7 }]}>
            <Icon name="diamond" size={18} color="#fff" /><Text style={st.ctaText}>{t('Boost this server')}</Text>
          </Pressable>
        ) : null}
        {r.mine.here ? <Pressable disabled={busy} onPress={() => act('remove')} style={st.link}><Text style={st.linkText}>{t('Take a boost back')}</Text></Pressable> : null}
        {false ? ( /* (boosts are paid with money: not in the app) */
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={() => openPage('buy-boosts')} style={({ pressed }) => [st.ghost, { flex: 1 }, pressed && { opacity: 0.7 }]}><Icon name="add" size={18} color={C.strong} /><Text style={st.ghostText}>{t('Get it for yourself')}</Text></Pressable>
            <Pressable onPress={() => openPage('gift-boosts')} style={({ pressed }) => [st.ghost, { flex: 1 }, pressed && { opacity: 0.7 }]}><Icon name="card-giftcard" size={18} color={C.strong} /><Text style={st.ghostText}>{t('Get a code')}</Text></Pressable>
          </View>
        ) : <Text style={[st.mine, { textAlign: 'center' }]}>{t('You cannot buy boosts in the app.')}</Text>}
      </View>

      <Text style={st.h}>{t('What each level gives')}</Text>
      {[1, 2, 3].map((lv) => (
        <View key={lv} style={[st.box, r.level >= lv && { borderColor: PINK, borderWidth: 1 }]}>
          <View style={st.lvHead}>
            <View style={st.lvBadge}><Icon name="diamond" size={12} color="#fff" /><Text style={st.lvBadgeText}>{lv}</Text></View>
            <Text style={st.lvName}>{t(LEVEL_NAMES[lv])}</Text>
            <View style={{ flex: 1 }} />
            <Text style={[st.lvState, r.level >= lv && { color: PINK }]}>{r.level >= lv ? t('Unlocked') : t('{n} boosts', { n: r.levels[lv] })}</Text>
          </View>
          {perksOf(lv).map((p) => <View key={p} style={st.perk}><Icon name="check" size={15} color={r.level >= lv ? PINK : C.faint} /><Text style={st.perkText}>{p}</Text></View>)}
        </View>
      ))}

      <Text style={st.h}>{t('Boosters')} · {r.boosters.length}</Text>
      <View style={st.box}>
        {r.boosters.length ? r.boosters.map((u) => (
          <Pressable key={u.id} onPress={() => router.push(`/user/${u.id}`)} style={st.booster}>
            <Avatar u={u} size={32} frame={false} />
            <Text style={st.boosterName} numberOfLines={1}>{uname(u)}</Text>
            <Icon name="diamond" size={13} color={PINK} /><Text style={st.boosterN}>{u.boosts}</Text>
          </Pressable>
        )) : <Text style={st.mine}>{t('Nobody boosts this server yet. Be the first!')}</Text>}
      </View>
      </Stagger>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  hero: { alignItems: 'center', gap: 6, padding: 22, borderRadius: 20, overflow: 'hidden', backgroundColor: C.bg2 },
  gem: { width: 70, height: 70, borderRadius: 22, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center' },
  gemN: { position: 'absolute', right: 6, bottom: 3, color: '#fff', fontSize: 15, fontWeight: '900' },
  server: { color: C.strong, fontSize: 21, fontWeight: '900', marginTop: 6 },
  level: { color: C.text, fontSize: 15 },
  bar: { alignSelf: 'stretch', height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden', marginTop: 8 },
  barFill: { height: 10, borderRadius: 5, backgroundColor: PINK },
  next: { color: C.muted, fontSize: 13 },
  box: { padding: 14, gap: 10, borderRadius: 16, backgroundColor: C.bg2, borderWidth: 1, borderColor: 'transparent' },
  mine: { color: C.muted, fontSize: 14 },
  cta: { flexDirection: 'row', gap: 8, height: 48, borderRadius: 14, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center' },
  ctaText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  link: { alignSelf: 'center', padding: 4 },
  linkText: { color: C.muted, fontWeight: '700' },
  ghost: { flexDirection: 'row', gap: 6, height: 44, borderRadius: 14, backgroundColor: C.bg1, alignItems: 'center', justifyContent: 'center' },
  ghostText: { color: C.strong, fontWeight: '700' },
  h: { color: C.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', marginTop: 6, marginLeft: 4 },
  lvHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lvBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, height: 22, borderRadius: 11, backgroundColor: PINK },
  lvBadgeText: { color: '#fff', fontWeight: '900', fontSize: 12 },
  lvName: { color: C.strong, fontSize: 16, fontWeight: '800' },
  lvState: { color: C.muted, fontSize: 13, fontWeight: '700' },
  perk: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  perkText: { color: C.text, fontSize: 14.5, flex: 1 },
  booster: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  boosterName: { flex: 1, color: C.strong, fontSize: 15, fontWeight: '600' },
  boosterN: { color: C.muted, fontWeight: '700' },
});
