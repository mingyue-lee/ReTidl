// Tide (app/tide.js, from the Store tab's banner and the menus): ReTidl's subscription, Tide Basic / Tide Plus / Tide Pro. On top, your Tide (or what Tide is) over a
// moving wave; a switch between the three; the one picked as a big card with its price and the button to subscribe
// (Android: a real monthly subscription through Google Play, lib/billing.js subscribe, server/googleplay.js; or paid
// with Wave once, for 30 days); everything side by side; a gift code box, boosts and your gift codes.
// iPhone: nothing can be bought outside Apple's in-app purchase (App Store rules), so no prices and no buy buttons.
import { useCallback, useEffect, useState } from 'react';
import { Animated, Easing, Linking, Pressable, RefreshControl, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Alert } from '../lib/alert';
import { Text, TextInput } from './Txt';
import { useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import Reanimated, { FadeIn } from 'react-native-reanimated';
import { C, IOS } from '../lib/config';
import { S, changed, req, useS } from '../lib/data';
import { Icon, Stagger, haptic } from './ui';
import { TIERS, giftWhat, lookOf, redeemCode } from './Gifts';
import { openPage } from '../lib/nav';
import { useRefresh } from '../lib/refresh';
import * as billing from '../lib/billing';
import { CARDS } from '../lib/store';
import { t } from '../lib/i18n';

const SKU = [null, 'tide_basic', 'tide_plus', 'tide_pro'];
const ICON = [null, 'waves', 'water', 'tsunami'];
const TAG = [null, 'Start riding the wave', 'Stand out everywhere', 'Everything, and a gift every month'];
// side by side: [what, Basic, Plus, Pro] (true: included, false: not, text: how much)
const COMPARE = [
  ['Supporter badge', 'Bronze', 'Silver', 'Gold'],
  ['Server boosts', '1', '2', '3'],
  ['Sound panel', '10', '15', '20'],
  ['Stickers of your own', '60', '100', '100'],
  ['Clip length', '90 s', '120 s', '120 s'],
  ['Clip size', '100 MB', '150 MB', '150 MB'],
  ['Streak freezes a month', '1', '2', '4'],
  ['Profile slots 6-10', true, true, true],
  ['Name colours', false, true, true],
  ['Special profile picture frames', false, '13', 'All + custom'],
  ['Name fonts and effects', false, false, true],
  ['Profile effects', false, false, true],
  ["Your servers' sounds in any call", false, false, true],
  ['A Tide Basic to gift every month', false, false, true],
];
const day = (ts) => new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

/** the wave under the header, rolling sideways */
function Wave({ color, width }) {
  const [x] = useState(() => new Animated.Value(0));
  useEffect(() => { const a = Animated.loop(Animated.timing(x, { toValue: 1, duration: 5200, easing: Easing.linear, useNativeDriver: true })); a.start(); return () => a.stop(); }, [x]);
  const hump = (o, h, d) => (
    <Animated.View style={{ position: 'absolute', bottom: 0, left: 0, width: width * 2, height: h, opacity: o, flexDirection: 'row', transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: d ? [0, -width] : [-width, 0] }) }] }}>
      {Array.from({ length: 8 }, (_, i) => <View key={i} style={{ width: width / 2, height: h * 2, borderRadius: width, backgroundColor: color, marginTop: i % 2 ? h * 0.25 : 0 }} />)}
    </Animated.View>
  );
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>{hump(0.22, 70, false)}{hump(0.16, 52, true)}</View>;
}

export default function Tide() {
  const s = useS();
  const { width } = useWindowDimensions();
  const sub = s.me?.sub || {};
  const [pick, setPick] = useState(sub.tier || 2);
  const [prices, setPrices] = useState({});
  const [playTrial, setPlayTrial] = useState(null); // { days, price }: Google offers this person the Tide Pro trial
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [gifts, setGifts] = useState(null);
  const loadGifts = () => req('gift:mine', {}).then((r) => !r.error && setGifts(r.gifts || []));
  useFocusEffect(useCallback(() => {
    if (s.ready) loadGifts();
    if (billing.available()) billing.subProducts().then((l) => {
      setPrices(Object.fromEntries(l.map((p) => [p.id, p.price])));
      const pro = l.find((p) => p.id === 'tide_pro');
      setPlayTrial(pro?.trialToken ? { days: pro.trialDays || 7, price: pro.price } : null);
    }).catch(() => {});
  }, [s.ready])); // eslint-disable-line react-hooks/exhaustive-deps
  const [refreshing, onRefresh] = useRefresh(loadGifts);
  const cur = sub.tier ? TIERS[sub.tier] : null;
  const x = TIERS[pick];
  // (Google Play subscriptions only in a Play build; the APK from untidl.com pays by card, through Stripe)
  const play = billing.available() && !CARDS;
  const mine = sub.tier === pick;

  const subscribe = () => {
    haptic.medium();
    setBusy(true);
    billing.subscribe(SKU[pick], (r) => {
      setBusy(false);
      if (r.type === 'done') { if (r.sub && S.me) { S.me.sub = r.sub; changed(); } haptic.success(); Alert.alert(t('Welcome to {tier}!', { tier: TIERS[pick].name }), t('Your Tide is on. Thank you for keeping ReTidl going.')); }
      else if (r.type === 'pending') Alert.alert('ReTidl', t('The payment is still pending. Your Tide starts when it goes through.'));
      else if (r.type === 'error') Alert.alert('ReTidl', t(r.message || 'Something went wrong. Try again in a moment.'));
    });
  };
  // 7 days of Tide Pro free, with a card (Stripe's page, in the browser), renewing after (the APK from untidl.com)
  const trial = async () => {
    haptic.medium();
    const ok = await new Promise((res) => Alert.alert(t('Try Tide Pro free for 7 days'), t('Your card is needed. After 7 days it renews as Tide Pro every month until you cancel; cancel any time before and nothing is charged.'), [{ text: t('Cancel'), style: 'cancel', onPress: () => res(false) }, { text: t('Continue'), onPress: () => res(true) }]));
    if (!ok) return;
    const r = await req('sub:trial', {});
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    Linking.openURL(r.url).catch(() => {});
  };
  // the Google Play free trial (an offer on tide_pro in the Play Console): free for its days, then monthly through
  // Google Play unless cancelled there; Google allows each Google account one
  const tryPlay = async () => {
    haptic.medium();
    const ok = await new Promise((res) => Alert.alert(t('Try Tide Pro free for {n} days', { n: playTrial.days }), t('Free for {n} days. After that it renews as Tide Pro for {price} a month through Google Play, until you cancel. Cancel in Google Play before the trial ends and you pay nothing.', { n: playTrial.days, price: playTrial.price }), [{ text: t('Cancel'), style: 'cancel', onPress: () => res(false) }, { text: t('Start free trial'), onPress: () => res(true) }]));
    if (!ok) return;
    setBusy(true);
    billing.subscribe('tide_pro', (r) => {
      setBusy(false);
      if (r.type === 'done') { if (r.sub && S.me) { S.me.sub = r.sub; changed(); } setPlayTrial(null); haptic.success(); Alert.alert(t('Welcome to {tier}!', { tier: 'Tide Pro' }), t('Your free trial has started.')); }
      else if (r.type === 'pending') Alert.alert('ReTidl', t('The payment is still pending. Your Tide starts when it goes through.'));
      else if (r.type === 'error') Alert.alert('ReTidl', t(r.message || 'Something went wrong. Try again in a moment.'));
    }, { trial: true });
  };
  const trialHere = play && !cur && playTrial;
  const manage = () => { haptic.light(); if (sub.play) billing.manageSubs(); else openPage('sub'); };
  const share = (g) => { haptic.light(); Share.share({ message: `${giftWhat(g)} ${g.link}` }).catch(() => {}); };
  const monthly = async () => {
    const r = await req('sub:gift', {});
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    if (r.sub && S.me) { S.me.sub = r.sub; changed(); }
    haptic.success();
    loadGifts();
    Alert.alert(t('Your Gift Code'), r.code, [{ text: t('Copy link'), onPress: () => Clipboard.setStringAsync(r.link) }, { text: t('Share'), onPress: () => Share.share({ message: r.link }) }, { text: t('Done'), style: 'cancel' }]);
  };
  const cell = (v, color) => (v === true ? <Icon name="check-circle" size={18} color={color} /> : v === false ? <Icon name="remove" size={18} color={C.faint} /> : <Text style={st.cellText}>{t(v)}</Text>);

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: 48 }}
      keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.muted} />}>
      <Stagger gap={16}>
        {/* the header: your Tide, over a rolling wave */}
        <View style={[st.hero, { marginHorizontal: 16, marginTop: 12 }]}>
          <LinearGradient colors={cur ? [cur.color + 'aa', '#0a2a4a', '#04101e'] : ['#2aa7e8', '#0b4a8a', '#04101e']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Wave color={cur ? cur.color : '#7fd8ff'} width={width - 32} />
          <Text style={st.brand}>TIDE</Text>
          <Text style={st.heroName}>{cur ? cur.name : t('Ride the wave')}</Text>
          <Text style={st.heroLine}>{cur ? (sub.renews ? t('Renews on {date}', { date: day(sub.until) }) : t('Until {date}', { date: day(sub.until) })) : t('ReTidl is free and has no ads. Tide adds the extras, and keeps ReTidl going.')}</Text>
          {cur ? <Pressable onPress={manage} style={({ pressed }) => [st.ghost, pressed && { opacity: 0.7 }]}><Text style={st.ghostText}>{sub.play ? t('Manage in Google Play') : t('Manage')}</Text></Pressable> : null}
          {trialHere ? (
            <Pressable disabled={busy} onPress={tryPlay} style={({ pressed }) => [st.trialBtn, pressed && { opacity: 0.85 }]}><Icon name="workspace-premium" size={18} color="#2b1d00" /><Text style={st.trialText}>{t('Try Tide Pro free for {n} days', { n: playTrial.days })}</Text></Pressable>
          ) : null}
          {sub.trial && CARDS && !cur ? (
            <Pressable onPress={trial} style={({ pressed }) => [st.trialBtn, pressed && { opacity: 0.85 }]}><Icon name="workspace-premium" size={18} color="#2b1d00" /><Text style={st.trialText}>{t('Try Tide Pro free for 7 days')}</Text></Pressable>
          ) : null}
          <View style={st.heroStats}>
            <View style={st.stat}><Text style={st.statN}>{sub.boosts || 0}</Text><Text style={st.statL}>{t('Boosts')}</Text></View>
            <View style={st.statLine} />
            <View style={st.stat}><Text style={st.statN}>{gifts ? gifts.filter((g) => !g.claimed).length : '–'}</Text><Text style={st.statL}>{t('Gift codes')}</Text></View>
          </View>
        </View>

        {/* Basic / Plus / Pro */}
        <View style={[st.seg, { marginHorizontal: 16 }]}>
          {[1, 2, 3].map((n) => (
            <Pressable key={n} onPress={() => { haptic.select(); setPick(n); }} style={[st.segBtn, pick === n && { backgroundColor: TIERS[n].color }]}>
              <Text style={[st.segText, pick === n && { color: '#111' }]}>{TIERS[n].name.replace('Tide ', '')}</Text>
            </Pressable>
          ))}
        </View>

        {/* the one picked */}
        <Reanimated.View key={pick} entering={FadeIn.duration(220)} style={[st.card, { marginHorizontal: 16, borderColor: x.color }]}>
          <LinearGradient colors={[x.color + '55', x.color + '10', 'transparent']} start={{ x: 0, y: 0 }} end={{ x: 0.7, y: 1 }} style={StyleSheet.absoluteFill} />
          <View style={st.row}>
            <View style={[st.cardIc, { backgroundColor: x.color + '33' }]}><Icon name={ICON[pick]} size={26} color={x.color} /></View>
            <View style={{ flex: 1 }}>
              <Text style={[st.cardName, { color: x.color }]}>{x.name}</Text>
              <Text style={st.cardTag}>{t(TAG[pick])}</Text>
            </View>
            {mine ? <View style={[st.badge, { backgroundColor: x.color }]}><Text style={st.badgeText}>{t('Your tier')}</Text></View> : pick === 3 && (trialHere || (sub.trial && CARDS && !cur)) ? <View style={st.freeTag}><Text style={st.freeTagText}>{t('{n} days free', { n: trialHere ? playTrial.days : 7 })}</Text></View> : null}
          </View>
          {!IOS && prices[SKU[pick]] ? <Text style={st.price}>{prices[SKU[pick]]}<Text style={st.per}> / {t('month')}</Text></Text> : null}
          {pick === 3 ? <View style={st.two}><Icon name="card-giftcard" size={16} color="#ffd24a" /><Text style={st.twoLine}>{t('Tide Pro for you, and a Tide Basic every month to give anyone')}</Text></View> : null}
          <View style={{ gap: 8 }}>
            {COMPARE.filter((r) => r[pick] !== false).slice(0, 7).map((r) => (
              <View key={r[0]} style={st.perk}><View style={[st.check, { backgroundColor: x.color }]}><Icon name="check" size={12} color="#111" /></View><Text style={st.perkText}>{t(r[0])}{typeof r[pick] === 'string' ? `: ${t(r[pick])}` : ''}</Text></View>
            ))}
          </View>
          {mine ? (
            <Pressable onPress={manage} style={({ pressed }) => [st.cta, st.ctaGhost, { borderColor: x.color }, pressed && { opacity: 0.8 }]}><Text style={[st.ctaText, { color: x.color }]}>{sub.play ? t('Manage in Google Play') : t('Manage')}</Text></Pressable>
          ) : IOS ? (
            <Text style={st.noBuy}>{t('You cannot upgrade from the app.')}</Text>
          ) : (
            <>
              {play && pick === 3 && trialHere ? (
                <Pressable disabled={busy} onPress={tryPlay} style={({ pressed }) => [st.cta, st.trialCta, (pressed || busy) && { opacity: 0.85, transform: [{ scale: 0.98 }] }]}>
                  <Text style={[st.ctaText, { color: '#2b1d00' }]}>{busy ? t('Opening Google Play…') : t('Start {n} days free', { n: playTrial.days })}</Text>
                </Pressable>
              ) : null}
              {play ? (
                <Pressable disabled={busy} onPress={subscribe} style={({ pressed }) => [st.cta, { backgroundColor: x.color }, (pressed || busy) && { opacity: 0.85, transform: [{ scale: 0.98 }] }]}>
                  <Text style={st.ctaText}>{busy ? t('Opening Google Play…') : sub.tier ? t('Switch to {tier}', { tier: x.name }) : t('Subscribe')}</Text>
                </Pressable>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={() => { haptic.light(); openPage('buy-sub', `${pick}:me`); }} style={({ pressed }) => [st.cta, st.ctaGhost, { flex: 1, borderColor: x.color }, pressed && { opacity: 0.8 }]}><Icon name={CARDS ? 'credit-card' : 'waves'} size={17} color={x.color} /><Text style={[st.ctaText, { color: x.color }]}>{CARDS ? t('Card or Dalga') : t('30 days with Dalga')}</Text></Pressable>
                <Pressable onPress={() => { haptic.light(); openPage('buy-sub', `${pick}:code`); }} style={({ pressed }) => [st.cta, st.ctaGhost, { borderColor: x.color, paddingHorizontal: 14 }, pressed && { opacity: 0.8 }]}><Icon name="card-giftcard" size={17} color={x.color} /><Text style={[st.ctaText, { color: x.color }]}>{t('Gift')}</Text></Pressable>
              </View>
              {play && pick === 3 && trialHere ? <Text style={st.fine}>{t('Free for {n} days, then {price} a month through Google Play until you cancel. Cancel in Google Play before the trial ends and you pay nothing.', { n: playTrial.days, price: playTrial.price })}</Text> : null}
              {play ? <Text style={st.fine}>{t('Renews every month through Google Play until you cancel. Cancel any time in Google Play.')}</Text> : null}
            </>
          )}
        </Reanimated.View>

        {/* everything side by side */}
        <View style={[st.box, { marginHorizontal: 16, gap: 0, paddingVertical: 8 }]}>
          <View style={[st.cmpRow, { borderTopWidth: 0 }]}>
            <Text style={[st.cmpWhat, { color: C.strong, fontWeight: '900' }]}>{t('Compare')}</Text>
            {[1, 2, 3].map((n) => <Text key={n} style={[st.cmpHead, { color: TIERS[n].color }]}>{TIERS[n].name.replace('Tide ', '')}</Text>)}
          </View>
          {COMPARE.map((r) => (
            <View key={r[0]} style={st.cmpRow}>
              <Text style={st.cmpWhat}>{t(r[0])}</Text>
              {[1, 2, 3].map((n) => <View key={n} style={[st.cmpCell, pick === n && { backgroundColor: TIERS[n].color + '14' }]}>{cell(r[n], TIERS[n].color)}</View>)}
            </View>
          ))}
        </View>

        {/* a gift code (a tier or boosts) */}
        <View style={[st.box, { marginHorizontal: 16 }]}>
          <View style={st.row}><Icon name="redeem" size={20} color={C.brand} /><Text style={st.boxTitle}>{t('Redeem a gift code')}</Text></View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput value={code} onChangeText={setCode} placeholder="XXXX-XXXX-XXXX-XXXX" placeholderTextColor={C.faint} autoCapitalize="characters" autoCorrect={false} style={st.input} keyboardAppearance={C.scheme} selectionColor={C.brand} />
            <Pressable onPress={() => redeemCode(code, () => { setCode(''); loadGifts(); })} disabled={!code.trim()} style={({ pressed }) => [st.small, { backgroundColor: C.brand }, (!code.trim() || pressed) && { opacity: 0.55 }]}><Text style={[st.smallText, { color: C.onBrand }]}>{t('Use code')}</Text></Pressable>
          </View>
        </View>

        {/* boosts */}
        <View style={[st.box, { marginHorizontal: 16 }]}>
          <View style={st.row}><Icon name="diamond" size={20} color="#ff73fa" /><Text style={st.boxTitle}>{t('Server boosts')}</Text></View>
          <Text style={st.boxLine}>{sub.boosts ? t('You have {n} boosts. Give them to a server from its menu: Boost This Server.', { n: sub.boosts }) : t('Boosts come with Tide Basic (1), Tide Plus (2) and Tide Pro (3), or on their own.')}</Text>
        </View>

        {/* gifts */}
        <View style={[st.box, { marginHorizontal: 16 }]}>
          <View style={st.row}><Icon name="card-giftcard" size={20} color={C.brand} /><Text style={st.boxTitle}>{t('Gifts')}</Text></View>
          {sub.giftLeft ? (
            <Pressable onPress={monthly} style={({ pressed }) => [st.monthly, pressed && { opacity: 0.8 }]}>
              <Icon name="card-giftcard" size={18} color="#ffd24a" />
              <Text style={st.monthlyText}>{t("Get this month's code")}</Text>
              <Icon name="chevron-right" size={18} color={C.faint} />
            </Pressable>
          ) : null}
          {gifts?.length ? gifts.map((g) => (
            <Reanimated.View entering={FadeIn.duration(200)} key={g.code} style={[st.giftRow, g.claimed && { opacity: 0.5 }]}>
              <View style={[st.giftIc, { backgroundColor: lookOf(g).color + '26' }]}><Icon name={g.boosts ? 'diamond' : 'card-giftcard'} size={18} color={lookOf(g).color} /></View>
              <View style={{ flex: 1 }}>
                <Text style={st.giftWhat} numberOfLines={1}>{giftWhat(g)}</Text>
                <Text style={st.giftCode}>{g.claimed ? (g.claimedBy ? t('Taken by {name}', { name: g.claimedBy }) : t('Used')) : g.code}</Text>
              </View>
              {!g.claimed ? <Pressable onPress={() => share(g)} hitSlop={8} style={st.share}><Icon name="ios-share" size={18} color={C.strong} /></Pressable> : null}
            </Reanimated.View>
          )) : <Text style={st.boxLine}>{gifts ? t('You have no gift codes yet.') : '…'}</Text>}
        </View>

        {sub.founder ? (
          <Pressable onPress={() => openPage('sub')} style={({ pressed }) => [st.box, st.row, { marginHorizontal: 16 }, pressed && { opacity: 0.8 }]}>
            <Icon name="military-tech" size={20} color="#ffd24a" />
            <View style={{ flex: 1 }}><Text style={st.boxTitle}>{t('Founder')}</Text><Text style={st.boxLine}>{t('Free gift codes and boost codes')}</Text></View>
            <Icon name="chevron-right" size={18} color={C.faint} />
          </Pressable>
        ) : null}
      </Stagger>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  hero: { alignItems: 'center', gap: 6, paddingTop: 26, paddingBottom: 84, paddingHorizontal: 20, borderRadius: 28, overflow: 'hidden', backgroundColor: '#04101e' },
  brand: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '900', letterSpacing: 6 },
  heroName: { color: '#fff', fontSize: 32, fontWeight: '900', letterSpacing: -0.5 },
  heroLine: { color: 'rgba(255,255,255,0.85)', fontSize: 14.5, textAlign: 'center', lineHeight: 20 },
  ghost: { marginTop: 6, paddingHorizontal: 20, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.18)', justifyContent: 'center' },
  ghostText: { color: '#fff', fontWeight: '800' },
  heroStats: { position: 'absolute', bottom: 16, flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 22, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.3)' },
  stat: { alignItems: 'center', minWidth: 90 },
  statN: { color: '#fff', fontSize: 19, fontWeight: '900' },
  statL: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '600' },
  statLine: { width: 1, height: 26, backgroundColor: 'rgba(255,255,255,0.18)' },
  seg: { flexDirection: 'row', padding: 4, borderRadius: 18, backgroundColor: C.bg2, gap: 4 },
  segBtn: { flex: 1, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  segText: { color: C.strong, fontSize: 15.5, fontWeight: '900' },
  card: { padding: 18, gap: 14, borderRadius: 26, overflow: 'hidden', backgroundColor: C.bg2, borderWidth: 1.5 },
  cardIc: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  cardName: { fontSize: 24, fontWeight: '900' },
  cardTag: { color: C.text, fontSize: 13.5, fontWeight: '600' },
  price: { color: C.strong, fontSize: 30, fontWeight: '900' },
  per: { color: C.muted, fontSize: 15, fontWeight: '700' },
  badge: { paddingHorizontal: 10, height: 26, borderRadius: 13, justifyContent: 'center' },
  badgeText: { color: '#111', fontSize: 12, fontWeight: '900' },
  two: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,210,74,0.45)', backgroundColor: 'rgba(255,210,74,0.1)' },
  twoLine: { color: C.text, fontSize: 13.5, flex: 1 },
  perk: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  check: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  perkText: { color: C.text, fontSize: 14.5, flex: 1 },
  noBuy: { color: C.muted, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  cta: { flexDirection: 'row', gap: 6, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  ctaGhost: { backgroundColor: 'transparent', borderWidth: 1.5, height: 44 },
  ctaText: { color: '#111', fontSize: 15.5, fontWeight: '900' },
  trialBtn: { marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, height: 46, borderRadius: 23, backgroundColor: '#ffc83d' },
  trialText: { color: '#2b1d00', fontWeight: '900', fontSize: 15.5 },
  trialCta: { backgroundColor: '#ffc83d' },
  freeTag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: '#ffc83d' },
  freeTagText: { color: '#2b1d00', fontWeight: '900', fontSize: 12 },
  fine: { color: C.muted, fontSize: 12, textAlign: 'center', lineHeight: 16 },
  cmpRow: { flexDirection: 'row', alignItems: 'center', minHeight: 40, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.08)' },
  cmpWhat: { flex: 1.6, color: C.text, fontSize: 13, paddingRight: 6 },
  cmpHead: { flex: 1, textAlign: 'center', fontSize: 13.5, fontWeight: '900' },
  cmpCell: { flex: 1, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  cellText: { color: C.strong, fontSize: 12.5, fontWeight: '700', textAlign: 'center' },
  box: { padding: 16, gap: 12, borderRadius: 22, backgroundColor: C.bg2 },
  boxTitle: { color: C.strong, fontSize: 17, fontWeight: '800' },
  boxLine: { color: C.muted, fontSize: 14, lineHeight: 19 },
  input: { flex: 1, height: 46, borderRadius: 14, backgroundColor: C.bg1, color: C.strong, paddingHorizontal: 12, fontSize: 15, letterSpacing: 1 },
  small: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, height: 46, borderRadius: 14, justifyContent: 'center' },
  smallText: { color: '#111', fontWeight: '800', fontSize: 14.5 },
  monthly: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13, borderRadius: 14, backgroundColor: 'rgba(255,210,74,0.12)' },
  monthlyText: { flex: 1, color: C.strong, fontWeight: '700' },
  giftRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 4 },
  giftIc: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  giftWhat: { color: C.strong, fontSize: 14.5, fontWeight: '700' },
  giftCode: { color: C.muted, fontSize: 12.5, fontFamily: IOS ? 'Menlo' : 'monospace' },
  share: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.bg1, alignItems: 'center', justifyContent: 'center' },
});
