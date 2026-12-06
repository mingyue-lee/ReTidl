// LIVE (server/lives.js), native: before lives open, "Coming This Christmas" in heavy snow that piles up on the words
// (components/SnowTitle), a countdown, "Remind me" and what going live will give; the founder and staff can test the
// real thing from there. Once open (or in test mode): who is live now (friends and people you follow first) and
// "Go LIVE". Opened from the LIVE button in Clips, the ads around the app and the "lives are open" notification.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Stack, router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../components/Txt';
import { Avatar, Icon, haptic } from '../components/ui';
import SnowTitle from '../components/SnowTitle';
import { C, LANG } from '../lib/config';
import { S, onEvent, req, useS } from '../lib/data';
import { uname } from '../lib/format';
import { t } from '../lib/i18n';

const RED = '#ff2d55';
// (the title, in the app's language)
const TITLE = LANG === 'tr' ? ['Noel', 'Güncellemesiyle', 'Geliyor'] : ['Coming', 'with', 'the', 'Christmas', 'Update'];

export function rewardText(r) {
  if (r.k === 'remind') return t('Tap "Remind me": {n} Dalga when lives open', { n: r.n });
  if (r.k === 'first') return t('Your first live (5 minutes or more): {n} Dalga', { n: r.n });
  if (r.k === 'viewers100') return t('100 people watching you at once: {n} Dalga', { n: r.n });
  if (r.k === 'nocut') return t('Launch weeks: you keep 100% of your gifts');
  return '';
}
const REWARD_ICON = { remind: 'notifications', first: 'videocam', viewers100: 'visibility', nocut: 'card-giftcard' };
const short = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n || 0));

function Countdown({ at }) {
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(i); }, []);
  const s = Math.max(0, Math.floor((at - Date.now()) / 1000));
  const parts = [[Math.floor(s / 86400), t('days')], [Math.floor((s % 86400) / 3600), t('hours')], [Math.floor((s % 3600) / 60), t('min')], [s % 60, t('sec')]];
  return (
    <View style={st.count}>
      {parts.map(([n, l]) => <View key={l} style={st.countBox}><Text style={st.countN}>{String(n).padStart(2, '0')}</Text><Text style={st.countL}>{l.toUpperCase()}</Text></View>)}
    </View>
  );
}

function Teaser({ info, setInfo, onTest, tab }) {
  const insets = useSafeAreaInsets();
  const remind = async () => {
    haptic.success();
    const r = await req('lives:remind', { on: !info.reminded });
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    setInfo({ ...info, ...r });
    if (r.reminded) Alert.alert('🎄', t("We'll tell you when lives open, with your Dalga."));
  };
  const openAll = () => Alert.alert(t('Open lives for everyone?'), t('Everyone can go live and watch from now on, and everyone who asked to be reminded is told and gets their Dalga.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Open lives'), onPress: async () => { const r = await req('lives:open', { on: true }); if (r.error) return Alert.alert('ReTidl', t(r.error)); setInfo({ ...info, ...r }); onTest(); } },
  ]);
  return (
    <View style={{ flex: 1, backgroundColor: '#0c0e12' }}>
      <SnowTitle
        words={TITLE}
        titleStyle={() => st.word}
        header={(
          <View style={[st.head, { paddingTop: insets.top + 8 }]}>
            {tab ? <View style={{ width: 40 }} /> : <Pressable onPress={() => router.back()} hitSlop={12} style={st.back}><Icon name="close" size={24} color="#fff" /></Pressable>}
            <View style={st.bigBadge}><Text style={st.bigBadgeText}>{t('LIVE')}</Text></View>
            <View style={{ width: 40 }} />
          </View>
        )}
      >
        <ScrollView style={{ flex: 1 }} contentContainerStyle={[st.body, { paddingBottom: insets.bottom + 170 }]} showsVerticalScrollIndicator={false}>
          <Countdown at={info.launch} />
          <Text style={st.lead}>{t('Go live with your camera, chat with everyone watching, get wave gifts and bring friends onto your live.')}</Text>
          <Pressable onPress={remind} style={({ pressed }) => [st.remind, info.reminded && st.remindOn, pressed && { transform: [{ scale: 0.97 }] }]}>
            <Icon name={info.reminded ? 'check' : 'notifications'} size={20} color={info.reminded ? '#fff' : '#0c0e12'} />
            <Text style={[st.remindText, info.reminded && { color: '#fff' }]}>{info.reminded ? t("You'll be told when it opens") : t('Remind me')}</Text>
          </Pressable>
          <Text style={st.waiting}>{t('{n} people are waiting', { n: info.reminders || 0 })}</Text>
          <View style={st.rewards}>
            {info.rewards.map((r) => (
              <View key={r.k} style={[st.reward, r.done && { opacity: 0.6 }]}>
                <Icon name={r.done ? 'check' : REWARD_ICON[r.k] || 'star'} size={20} color={r.done ? '#fff' : 'rgba(255,255,255,0.5)'} />
                <Text style={st.rewardText}>{rewardText(r)}</Text>
              </View>
            ))}
          </View>
          {info.tester ? (
            <View style={{ gap: 8, marginTop: 6, alignSelf: 'stretch' }}>
              <Pressable onPress={() => { haptic.light(); onTest(); }} style={({ pressed }) => [st.btnRed, pressed && { opacity: 0.85 }]}><Icon name="videocam" size={18} color="#fff" /><Text style={st.btnText}>{t('Test lives (only staff see them)')}</Text></Pressable>
              {S.me?.founder ? <Pressable onPress={openAll} style={({ pressed }) => [st.btnGrey, pressed && { opacity: 0.85 }]}><Text style={st.btnText}>{t('Open lives for everyone now')}</Text></Pressable> : null}
            </View>
          ) : null}
        </ScrollView>
      </SnowTitle>
    </View>
  );
}

function List({ info, reload, refreshing, tab }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={[st.listHead, { paddingTop: insets.top + 8 }]}>
        {tab ? null : <Pressable onPress={() => router.back()} hitSlop={12} style={st.backDark}><Icon name="arrow-back" size={24} color={C.strong} /></Pressable>}
        <Text style={st.listTitle}><Text style={{ color: RED }}>●</Text> {t('LIVE')}</Text>
        <Pressable onPress={() => { haptic.medium(); router.push({ pathname: '/live', params: { start: '1' } }); }} style={({ pressed }) => [st.goLive, pressed && { opacity: 0.85 }]}><Icon name="videocam" size={18} color="#fff" /><Text style={st.btnText}>{t('Go LIVE')}</Text></Pressable>
      </View>
      {!info.open ? <View style={st.testBar}><Icon name="shield" size={16} color="#ffb020" /><Text style={st.testText}>{t('Test mode: only the founder and staff see lives until they open.')}</Text></View> : null}
      <ScrollView contentContainerStyle={st.grid} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor="#fff" />}>
        {info.lives.length ? info.lives.map((l) => (
          <Pressable key={l.id} onPress={() => { haptic.light(); router.push({ pathname: '/live', params: { id: l.id } }); }} style={({ pressed }) => [st.card, pressed && { opacity: 0.8 }]}>
            <View style={st.ring}><Avatar u={l.host} size={84} frame={false} /></View>
            <View style={st.badge}><Text style={st.badgeText}>{t('LIVE')}</Text></View>
            <Text style={st.cardName} numberOfLines={1}>{uname(l.host)}</Text>
            {l.title ? <Text style={st.cardTitle} numberOfLines={1}>{l.title}</Text> : null}
            <View style={st.meta}><Icon name="visibility" size={13} color={C.muted} /><Text style={st.metaText}>{short(l.viewers)}</Text></View>
          </Pressable>
        )) : (
          <View style={st.empty}><Icon name="videocam" size={44} color={RED} /><Text style={st.emptyText}>{t('Nobody is live right now. Be the first!')}</Text></View>
        )}
      </ScrollView>
    </View>
  );
}

/** the LIVE screen; `tab`: shown as a tab of Sosyal (app/capp/lives.js), so without a close / back button */
export function LivesView({ tab = false }) {
  const s = useS();
  const [info, setInfo] = useState(null);
  const [test, setTest] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // (a server that doesn't know lives yet, or doesn't answer: the teaser anyway, with the launch's usual rewards)
  const load = useCallback(async () => {
    const r = await Promise.race([req('lives:list'), new Promise((res) => setTimeout(() => res({ error: 'timeout' }), 4000))]);
    setInfo(r && !r.error && r.rewards ? r : (o) => o || { lives: [], n: 0, open: false, tester: false, launch: Date.parse('2026-12-24T21:00:00Z'), reminded: false, reminders: 0, rewards: [{ k: 'remind', n: 3 }, { k: 'viewers100', n: 50 }, { k: 'nocut' }] });
  }, []);
  useFocusEffect(useCallback(() => { if (s.ready && s.online) load(); }, [s.ready, s.online, load]));
  useEffect(() => onEvent('lives:open', () => load()), [load]);
  const reload = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  return (
    <>
      {!info ? <View style={{ flex: 1, backgroundColor: '#05070d', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View>
        : info.open || (info.tester && test) ? <List info={info} reload={reload} refreshing={refreshing} tab={tab} />
          : <Teaser info={info} setInfo={setInfo} tab={tab} onTest={() => { setTest(true); load(); }} />}
    </>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, marginBottom: 34 },
  back: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  bigBadge: { backgroundColor: RED, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 6 },
  bigBadgeText: { color: '#fff', fontWeight: '800', fontSize: 13, letterSpacing: 0.5 },
  word: { color: '#fff', fontSize: 40, lineHeight: 48, fontWeight: '800', letterSpacing: -0.8 },
  body: { alignItems: 'center', gap: 14, paddingHorizontal: 22, paddingTop: 22 },
  count: { flexDirection: 'row', gap: 22 },
  countBox: { minWidth: 44, alignItems: 'center' },
  countN: { color: '#fff', fontSize: 26, fontWeight: '800', fontVariant: ['tabular-nums'] },
  countL: { color: 'rgba(255,255,255,0.55)', fontSize: 12 },
  lead: { color: 'rgba(255,255,255,0.7)', fontSize: 15, textAlign: 'center', lineHeight: 21 },
  remind: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, paddingHorizontal: 24, borderRadius: 10, backgroundColor: '#fff', marginTop: 4 },
  remindOn: { backgroundColor: 'transparent', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  remindText: { color: '#0c0e12', fontSize: 16, fontWeight: '700' },
  waiting: { color: 'rgba(255,255,255,0.5)', fontSize: 13 },
  rewards: { alignSelf: 'stretch', marginTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.15)' },
  reward: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.15)' },
  rewardText: { flex: 1, color: 'rgba(255,255,255,0.85)', fontSize: 14.5 },
  btnRed: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, borderRadius: 14, backgroundColor: RED },
  btnGrey: { alignItems: 'center', justifyContent: 'center', height: 46, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.14)' },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  listHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingBottom: 10 },
  backDark: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  listTitle: { flex: 1, color: C.strong, fontSize: 22, fontWeight: '900' },
  goLive: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 19, backgroundColor: RED },
  testBar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 14, marginBottom: 8, padding: 10, borderRadius: 10, backgroundColor: 'rgba(255,176,32,0.14)' },
  testText: { flex: 1, color: C.strong, fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 14 },
  card: { width: '48%', flexGrow: 1, alignItems: 'center', gap: 3, paddingVertical: 16, paddingHorizontal: 8, borderRadius: 16, backgroundColor: C.bg2 },
  ring: { padding: 3, borderRadius: 50, borderWidth: 3, borderColor: RED },
  badge: { marginTop: -12, backgroundColor: RED, paddingHorizontal: 7, paddingVertical: 1, borderRadius: 6 },
  badgeText: { color: '#fff', fontWeight: '900', fontSize: 11 },
  cardName: { color: C.strong, fontWeight: '800', fontSize: 15, marginTop: 6 },
  cardTitle: { color: C.muted, fontSize: 13 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { color: C.muted, fontSize: 12.5 },
  empty: { flex: 1, alignItems: 'center', gap: 10, paddingVertical: 60 },
  emptyText: { color: C.muted, fontSize: 15, textAlign: 'center' },
});

export default function Lives() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false, animation: 'slide_from_bottom' }} />
      <LivesView />
    </>
  );
}
