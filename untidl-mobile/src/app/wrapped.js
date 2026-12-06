// ReTidl Wrapped 2026 (server/wrapped.js), as in the website (public/js/wrapped.js): your year as full-screen story
// slides. Bars at the top fill as each slide plays; tap the right side for the next, the left for the one before,
// hold to pause. Slides with nothing to show are left out. The last one is a card to share (a link to
// untidl.com/wrapped/<code>: only numbers and the title).
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated as RNAnimated, Pressable, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown, FadeInLeft, ZoomIn } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Text } from '../components/Txt';
import { Avatar, Icon, haptic } from '../components/ui';
import { LANG, SERVER, url } from '../lib/config';
import { S, req } from '../lib/data';
import { t } from '../lib/i18n';

const TITLES = {
  creator: ['The Creator', 'You made things people watched.'], streak: ['The Streak Legend', 'You never let a streak die.'],
  night: ['The Night Owl', 'Your best talks happen after midnight.'], chatter: ['The Chatterbox', 'You never ran out of things to say.'],
  explorer: ['The Explorer', 'Everywhere at once, in every server.'], loyal: ['The Loyal Friend', 'One person was your whole year.'],
  thinker: ['The Thinker', 'You said it in UnReads.'], connector: ['The Connector', 'You found new friends and kept them.'],
  butterfly: ['The Social Butterfly', 'A little bit of everything, with everyone.'],
};
const BGS = [['#7b5cff', '#ff5fa2'], ['#ff5fa2', '#ff9f1c'], ['#2bb3c0', '#7b5cff'], ['#3ecf8e', '#2bb3c0'], ['#ff9f1c', '#ff5470'], ['#5b2bd6', '#2bb3c0'], ['#ff5470', '#7b5cff'], ['#ffd23f', '#ff5fa2'], ['#2bb3c0', '#3ecf8e'], ['#7b5cff', '#120d26'], ['#ff5fa2', '#5b2bd6']];
const DAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
const DUR = 6500;
const locale = LANG === 'tr' ? 'tr-TR' : 'en-US';
const num = (n) => Number(n || 0).toLocaleString(locale);
const hh = (h) => `${String(h).padStart(2, '0')}:00`;
export const WRAP_SEEN = (uid) => `untidl.wrapSeen.${uid || ''}`;

/** a number counting up to its value */
function Count({ to, style }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const tm = setInterval(() => { const p = Math.min(1, (Date.now() - start) / 1400); setN(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p >= 1) clearInterval(tm); }, 30);
    return () => clearInterval(tm);
  }, [to]);
  return <Text style={style}>{num(n)}</Text>;
}
const Pre = ({ children }) => <Text style={st.pre}>{children}</Text>;

function slidesOf(x, width) {
  const title = TITLES[x.title] || TITLES.butterfly;
  const out = [];
  out.push(
    <View style={st.center}>
      <Text style={st.kicker}>RETIDL WRAPPED</Text>
      <Animated.Text entering={ZoomIn.delay(150).springify().damping(9)} style={st.year}>{x.year}</Animated.Text>
      <Text style={st.h1}>{t('Your year on ReTidl')}</Text>
      <Text style={st.p}>{t("Let's see how {year} went, {name}.", { year: x.year, name: x.name })}</Text>
      <Text style={st.float}>💬  🔥  🎮  ✨</Text>
    </View>,
  );
  if (x.messages) {
    out.push(
      <View style={st.center}>
        <Pre>{t('This year you sent')}</Pre>
        <Count to={x.messages} style={st.big} />
        <Text style={st.h2}>{t('messages')}</Text>
        <Text style={st.p}>{t("That's about {n} pages of a book.", { n: num(Math.max(1, Math.round(x.chars / 1800))) })}</Text>
        {x.percentile ? <Animated.View entering={FadeInDown.delay(500)} style={st.pill}><Text style={st.pillText}>{t('More than {p}% of ReTidlers', { p: x.percentile })}</Text></Animated.View> : null}
      </View>,
    );
    const max = Math.max(...x.hours, 1);
    out.push(
      <View style={st.center}>
        <Pre>{t('You write most at')}</Pre>
        <Text style={st.big}>{hh(x.topHour)}</Text>
        <View style={[st.bars, { width: width - 48 }]}>
          {x.hours.map((n, h) => (
            <Animated.View key={h} entering={FadeInDown.delay(h * 25)} style={[st.bar, { height: Math.max(3, Math.round((n / max) * 120)) }, h === x.topHour && { backgroundColor: '#ffd23f' }]} />
          ))}
        </View>
        <View style={[st.hours, { width: width - 48 }]}>{['00', '06', '12', '18', '23'].map((h) => <Text key={h} style={st.hour}>{h}</Text>)}</View>
        <Text style={st.p}>{t('And {day} are your days.', { day: t(DAYS[x.topDay]) })}</Text>
        {x.busiestDay ? <View style={st.pill}><Text style={st.pillText}>{t('Your biggest day: {date}, {n} messages', { date: new Date(x.busiestDay.day + 'T12:00:00Z').toLocaleDateString(locale, { day: 'numeric', month: 'long' }), n: num(x.busiestDay.n) })}</Text></View> : null}
      </View>,
    );
  }
  if (x.friends.length) {
    out.push(
      <View style={st.list}>
        <Pre>{t('Your people')}</Pre>
        <Text style={[st.h2, { textAlign: 'center' }]}>{t('Your top friends')}</Text>
        {x.friends.map((f, i) => (
          <Animated.View key={f.user.id} entering={FadeInLeft.delay(200 + i * 160).springify().damping(14)} style={st.row}>
            <Text style={st.rank}>{i + 1}</Text><Avatar u={f.user} size={42} frame={false} />
            <Text style={st.rowName} numberOfLines={1}>{f.user.displayName || f.user.username}</Text><Text style={st.rowN}>{num(f.n)}</Text>
          </Animated.View>
        ))}
        <Text style={st.note}>{t('messages between you this year')}</Text>
      </View>,
    );
  }
  if (x.servers.length) {
    out.push(
      <View style={st.list}>
        <Pre>{t('Your places')}</Pre>
        <Text style={[st.h2, { textAlign: 'center' }]}>{t('Your top servers')}</Text>
        {x.servers.map((s, i) => (
          <Animated.View key={s.id} entering={FadeInLeft.delay(200 + i * 160).springify().damping(14)} style={st.row}>
            <Text style={st.rank}>{i + 1}</Text>
            {s.icon ? <Image source={{ uri: url(s.icon) }} style={st.sicon} /> : <View style={[st.sicon, st.sl]}><Text style={st.slText}>{(s.name || '?').slice(0, 1)}</Text></View>}
            <Text style={st.rowName} numberOfLines={1}>{s.name}</Text><Text style={st.rowN}>{num(s.n)}</Text>
          </Animated.View>
        ))}
        <Text style={st.note}>{t('messages you sent there')}</Text>
      </View>,
    );
  }
  if (x.streak?.best) {
    out.push(
      <View style={st.center}>
        <Animated.Text entering={ZoomIn.springify().damping(8)} style={{ fontSize: 80 }}>🔥</Animated.Text>
        <Count to={x.streak.best} style={st.big} />
        <Text style={st.h2}>{t('days: your best streak')}</Text>
        <Text style={st.p}>{t('with {name}. That is real friendship.', { name: x.streak.user.displayName || x.streak.user.username })}</Text>
      </View>,
    );
  }
  if (x.emoji.length) {
    out.push(
      <View style={st.center}>
        <Pre>{t('Your emoji of the year')}</Pre>
        <Animated.Text entering={ZoomIn.springify().damping(8)} style={{ fontSize: 130, lineHeight: 150 }}>{x.emoji[0].e}</Animated.Text>
        <Text style={st.h2}>{t('{n} times', { n: num(x.emoji[0].n) })}</Text>
        {x.emoji.length > 1 ? <Text style={st.p}>{t('Then: {list}', { list: x.emoji.slice(1).map((e) => `${e.e} ${num(e.n)}`).join('   ') })}</Text> : null}
      </View>,
    );
  }
  if (x.clips || x.reads) {
    out.push(
      <View style={st.center}>
        <Pre>{t('You made things')}</Pre>
        <View style={st.grid}>
          {x.clips ? [[x.clips.count, 'clips'], [x.clips.views, 'views'], [x.clips.likes, 'likes']].map(([n, l]) => <View key={l} style={st.cell}><Count to={n} style={st.cellN} /><Text style={st.cellL}>{t(l)}</Text></View>) : null}
          {x.reads ? <View style={st.cell}><Count to={x.reads} style={st.cellN} /><Text style={st.cellL}>{t('reads')}</Text></View> : null}
        </View>
      </View>,
    );
  }
  out.push(
    <View style={st.center}>
      <Pre>{t('Your circle')}</Pre>
      <View style={st.grid}>
        <View style={st.cell}><Count to={x.friendsCount} style={st.cellN} /><Text style={st.cellL}>{t('friends')}</Text></View>
        <View style={st.cell}><Count to={x.followers} style={st.cellN} /><Text style={st.cellL}>{t('followers')}</Text></View>
        {x.ftFound ? <View style={st.cell}><Count to={x.ftFound} style={st.cellN} /><Text style={st.cellL}>{t('found on FriendTidl')}</Text></View> : null}
      </View>
      {x.newThisYear ? <Text style={st.p}>{t('And you only joined this year. Welcome!')}</Text> : null}
    </View>,
  );
  out.push(
    <View style={st.center}>
      <Pre>{t('Your {year} title', { year: x.year })}</Pre>
      <Animated.Text entering={ZoomIn.delay(300).springify().damping(8)} style={st.title}>{t(title[0])}</Animated.Text>
      <Text style={st.p}>{t(title[1])}</Text>
    </View>,
  );
  out.push('card');
  return out;
}

export default function Wrapped() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [x, setX] = useState(null);
  const [i, setI] = useState(0);
  const prog = useState(() => new RNAnimated.Value(0))[0];
  const anim = useRef(null);
  useEffect(() => {
    req('wrapped:get').then((r) => {
      if (r.error) { router.back(); return; }
      setX(r);
      SecureStore.setItemAsync(WRAP_SEEN(S.me?.id), '1').catch(() => {});
    });
  }, []);
  const list = x ? slidesOf(x, width) : [];
  const last = i === list.length - 1;
  const go = (d) => { haptic.light(); setI((k) => Math.max(0, Math.min(list.length - 1, k + d))); };
  // (each slide's bar fills; full: the next one)
  useEffect(() => {
    if (!x) return;
    prog.setValue(0);
    if (last) return;
    anim.current = RNAnimated.timing(prog, { toValue: 1, duration: DUR, useNativeDriver: false });
    anim.current.start(({ finished }) => { if (finished) setI((k) => Math.min(list.length - 1, k + 1)); });
    return () => anim.current?.stop();
  }, [i, x]); // eslint-disable-line react-hooks/exhaustive-deps
  const pause = () => anim.current?.stop();
  const resume = () => {
    if (last) return;
    prog.stopAnimation((v) => {
      anim.current = RNAnimated.timing(prog, { toValue: 1, duration: Math.max(300, DUR * (1 - v)), useNativeDriver: false });
      anim.current.start(({ finished }) => { if (finished) setI((k) => Math.min(list.length - 1, k + 1)); });
    });
  };
  const share = () => Share.share({ message: `${t('My ReTidl Wrapped {year}', { year: x.year })} ${SERVER}/wrapped/${x.code}` }).catch(() => {});
  const bg = BGS[i % BGS.length];
  const title = x ? (TITLES[x.title] || TITLES.butterfly) : null;
  return (
    <View style={{ flex: 1, backgroundColor: '#120d26' }}>
      <Stack.Screen options={{ headerShown: false, animation: 'fade', gestureEnabled: false }} />
      <LinearGradient colors={bg} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {!x ? (
        <View style={st.loading}><ActivityIndicator color="#fff" /><Text style={st.loadText}>{t('Wrapping up your year…')}</Text></View>
      ) : (
        <>
          <View style={[st.barsTop, { top: insets.top + 8 }]}>
            {list.map((_, k) => (
              <View key={k} style={st.track}>
                <RNAnimated.View style={[st.fill, { width: k < i ? '100%' : k === i ? prog.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) : '0%' }]} />
              </View>
            ))}
          </View>
          <Pressable onPress={() => router.back()} hitSlop={12} style={[st.x, { top: insets.top + 22 }]}><Icon name="close" size={28} color="#fff" /></Pressable>
          <Animated.View key={i} entering={FadeInDown.springify().damping(15)} style={[st.slide, { paddingTop: insets.top + 60, paddingBottom: insets.bottom + 30 }]}>
            {list[i] === 'card' ? (
              <View style={st.center}>
                <LinearGradient colors={['#ff5fa2', '#7b5cff', '#2bb3c0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={st.card}>
                  <Text style={st.ck}>RETIDL WRAPPED</Text>
                  <Text style={st.cy}>{x.year}</Text>
                  <Text style={st.cn} numberOfLines={1}>{x.name}{x.emoji[0] ? ` ${x.emoji[0].e}` : ''}</Text>
                  <View style={st.ct}><Text style={st.ctText}>{t(title[0])}</Text></View>
                  <Text style={st.cbig}>{num(x.messages)}</Text>
                  <Text style={st.cl}>{t('messages')}</Text>
                  <View style={st.cg}>
                    {x.streak?.best ? <View style={st.cgi}><Text style={st.cgb}>{x.streak.best}</Text><Text style={st.cgs}>{t('day streak')}</Text></View> : null}
                    <View style={st.cgi}><Text style={st.cgb}>{x.servers.length}</Text><Text style={st.cgs}>{t('servers')}</Text></View>
                    {x.topHour != null ? <View style={st.cgi}><Text style={st.cgb}>{hh(x.topHour)}</Text><Text style={st.cgs}>{t('favourite hour')}</Text></View> : null}
                  </View>
                </LinearGradient>
                <Pressable onPress={share} style={({ pressed }) => [st.btn, pressed && { opacity: 0.85 }]}><Icon name="ios-share" size={20} color="#1b1530" /><Text style={st.btnText}>{t('Share')}</Text></Pressable>
                <Pressable onPress={() => setI(0)} hitSlop={8}><Text style={st.again}>{t('Watch again')}</Text></Pressable>
              </View>
            ) : list[i]}
          </Animated.View>
          {last ? null : (
            <>
              <Pressable onPress={() => go(-1)} onLongPress={pause} onPressOut={resume} delayLongPress={200} style={[st.tap, { left: 0, width: '30%', top: insets.top + 60 }]} />
              <Pressable onPress={() => go(1)} onLongPress={pause} onPressOut={resume} delayLongPress={200} style={[st.tap, { right: 0, width: '70%', top: insets.top + 60 }]} />
            </>
          )}
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  barsTop: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', gap: 4, zIndex: 3 },
  track: { flex: 1, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)', overflow: 'hidden' },
  fill: { height: 4, backgroundColor: '#fff' },
  x: { position: 'absolute', right: 14, zIndex: 4 },
  slide: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  tap: { position: 'absolute', bottom: 0, zIndex: 2 },
  center: { alignItems: 'center', gap: 12, alignSelf: 'stretch' },
  list: { alignSelf: 'stretch', gap: 10 },
  kicker: { color: '#fff', fontWeight: '900', letterSpacing: 2, fontSize: 14, opacity: 0.85 },
  year: { color: '#fff', fontSize: 110, fontWeight: '900', letterSpacing: -4, lineHeight: 116 },
  h1: { color: '#fff', fontSize: 34, fontWeight: '900', textAlign: 'center' },
  h2: { color: '#fff', fontSize: 26, fontWeight: '900', textAlign: 'center' },
  p: { color: 'rgba(255,255,255,0.92)', fontSize: 17, lineHeight: 24, textAlign: 'center' },
  pre: { color: 'rgba(255,255,255,0.85)', fontSize: 14, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase', textAlign: 'center' },
  big: { color: '#fff', fontSize: 84, fontWeight: '900', letterSpacing: -3, lineHeight: 92, fontVariant: ['tabular-nums'] },
  pill: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.25)' },
  pillText: { color: '#fff', fontWeight: '800', textAlign: 'center' },
  float: { fontSize: 30, marginTop: 8 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 124, marginTop: 6 },
  bar: { flex: 1, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.45)' },
  hours: { flexDirection: 'row', justifyContent: 'space-between' },
  hour: { color: 'rgba(255,255,255,0.75)', fontSize: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, paddingHorizontal: 14, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.22)' },
  rank: { color: '#fff', fontSize: 22, fontWeight: '900', width: 22 },
  rowName: { flex: 1, color: '#fff', fontSize: 17, fontWeight: '800' },
  rowN: { color: '#fff', fontWeight: '900' },
  note: { color: 'rgba(255,255,255,0.75)', fontSize: 13, textAlign: 'center' },
  sicon: { width: 42, height: 42, borderRadius: 14 },
  sl: { backgroundColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' },
  slText: { color: '#fff', fontWeight: '900', fontSize: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center', alignSelf: 'stretch' },
  cell: { minWidth: 130, flexGrow: 1, paddingVertical: 18, paddingHorizontal: 10, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.22)', alignItems: 'center', gap: 4 },
  cellN: { color: '#fff', fontSize: 38, fontWeight: '900' },
  cellL: { color: 'rgba(255,255,255,0.85)', fontWeight: '700', textAlign: 'center' },
  title: { color: '#fff', fontSize: 48, fontWeight: '900', textAlign: 'center', lineHeight: 54, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 20 },
  card: { alignSelf: 'stretch', borderRadius: 30, padding: 22 },
  ck: { color: 'rgba(255,255,255,0.85)', fontWeight: '900', letterSpacing: 1.5, fontSize: 12 },
  cy: { color: '#fff', fontSize: 68, fontWeight: '900', letterSpacing: -2, lineHeight: 74 },
  cn: { color: '#fff', fontSize: 20, fontWeight: '800' },
  ct: { alignSelf: 'flex-start', marginVertical: 12, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.28)' },
  ctText: { color: '#fff', fontWeight: '900' },
  cbig: { color: '#fff', fontSize: 50, fontWeight: '900', lineHeight: 56 },
  cl: { color: 'rgba(255,255,255,0.9)', fontWeight: '700' },
  cg: { flexDirection: 'row', gap: 8, marginTop: 14 },
  cgi: { flex: 1, padding: 10, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.22)' },
  cgb: { color: '#fff', fontSize: 22, fontWeight: '900' },
  cgs: { color: 'rgba(255,255,255,0.85)', fontSize: 12 },
  btn: { alignSelf: 'stretch', height: 52, borderRadius: 26, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 6 },
  btnText: { color: '#1b1530', fontSize: 16, fontWeight: '900' },
  again: { color: 'rgba(255,255,255,0.85)', fontWeight: '800', fontSize: 15, padding: 8 },
});
