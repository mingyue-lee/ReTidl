// The Store, native (the website's public/js/store.js; server/shop.js): frames, banners, profile effects and bundles,
// bought with Dalga (Wave in English). Featured (the slides, free frames, the categories, new things, bundles) and
// Browse (search, what kind, sort); tapping one opens it big: buy it, use it or take it off, make a gift code of it.
// Everything is shown on your own picture.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { Alert } from '../lib/alert';
import { Text, TextInput } from './Txt';
import { Avatar, Icon, haptic } from './ui';
import { C, url } from '../lib/config';
import { S, req, useS } from '../lib/data';
import { openPage } from '../lib/nav';
import { t } from '../lib/i18n';
import { FRAME_NAMES, catPlace, catTag, hueOf, tagOf } from '../lib/storetags';
import * as billing from '../lib/billing';
import { CARDS } from '../lib/store';

const KINDS = [['frame', 'Profile Frames', 'stars'], ['banner', 'Banners', 'image'], ['effect', 'Profile Effects', 'auto-awesome'], ['bundle', 'Bundles', 'card-giftcard']];
const KIND_ONE = { frame: 'Frame', banner: 'Banner', effect: 'Profile Effect', bundle: 'Bundle' };
const TIER_NAMES = ['', 'Tide Basic', 'Tide Plus', 'Tide Pro'];
const TIDE_NAME = TIER_NAMES;
const TIDE_COLOR = [null, '#cd7f32', '#c0c7d1', '#ffd24a'];
const SORTS = [['high', 'Price: high to low'], ['low', 'Price: low to high'], ['new', 'Recently added'], ['name', 'Name']];
const hsl = (h, s = 70, l = 45, a = 1) => `hsla(${h}, ${s}%, ${l}%, ${a})`;
const rank = (x) => (x.tier || 0) * 1e5 + (x.price || 0);

export default function Store({ inTab = false }) {
  const s = useS();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [D, setD] = useState(null);
  const [tab, setTab] = useState('home');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [sort, setSort] = useState('high');
  const [open, setOpen] = useState(null);
  const [pulling, setPulling] = useState(false);
  const [now] = useState(() => Date.now());
  const sub = s.me?.sub || {};
  // (the Tide Pro free trial: Google Play's offer, or the card trial in the APK from untidl.com)
  const [freeTrial, setFreeTrial] = useState(false);
  useEffect(() => { let live = true; billing.trialOffered().then((v) => { if (live) setFreeTrial(!!v || (!!sub.trial && CARDS)); }); return () => { live = false; }; }, [sub.trial]);
  const load = useCallback(async () => { const r = await req('shop:list'); if (!r.error) setD(r); else Alert.alert('ReTidl', t(r.error)); }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const byKey = (k) => D?.items.find((x) => x.key === k);
  const mine = (x) => D.owned.includes(x.key);
  const nameOf = (x) => (x.renamed ? x.name : x.kind === 'frame' && FRAME_NAMES[x.frame] ? t(FRAME_NAMES[x.frame]) : x.kind === 'effect' ? t(x.name) : x.name);
  const worth = (x) => (x.members || []).reduce((n, k) => n + (byKey(k)?.price || 0), 0);
  const offOf = (x) => { const w = worth(x); return x.kind === 'bundle' && w > x.price ? Math.round((1 - x.price / w) * 100) : 0; };
  const cardW = (width - 16 * 2 - 10) / 2;

  /** a picture of the thing (on your own picture) */
  const art = (x, size) => {
    const me = { ...S.me, frame: '' };
    if (x.kind === 'frame') return <View style={{ alignItems: 'center', justifyContent: 'center', height: size * 1.45 }}><Avatar preview u={{ ...me, frame: x.frame, frameImg: x.frameImg, frameFit: x.frameFit }} size={size} /></View>;
    if (x.kind === 'banner') return <View style={{ height: size * 1.45, justifyContent: 'center' }}><Image source={{ uri: url(x.image) }} style={{ width: '100%', height: size * 0.8, borderRadius: 12 }} contentFit="cover" /><View style={{ marginTop: -size * 0.25, marginLeft: 12 }}><Avatar u={me} size={size * 0.45} frame={false} /></View></View>;
    if (x.kind === 'effect') {
      return (
        <View style={{ height: size * 1.45, alignItems: 'center', justifyContent: 'center' }}>
          <LinearGradient colors={[hsl(hueOf(x), 80, 55, 0.55), hsl((hueOf(x) + 60) % 360, 80, 40, 0.25)]} style={[StyleSheet.absoluteFill, { borderRadius: 14 }]} />
          <Icon name="auto-awesome" size={size * 0.32} color="#fff" />
          <View style={{ position: 'absolute', bottom: 8 }}><Avatar u={me} size={size * 0.42} frame={false} /></View>
        </View>
      );
    }
    const parts = (x.members || []).map(byKey).filter(Boolean);
    const ring = parts.find((p) => p.kind === 'frame'), pic = parts.find((p) => p.kind === 'banner');
    return (
      <View style={{ height: size * 1.45, alignItems: 'center', justifyContent: 'center' }}>
        {pic ? <Image source={{ uri: url(pic.image) }} style={[StyleSheet.absoluteFill, { borderRadius: 14, opacity: 0.45 }]} contentFit="cover" blurRadius={6} /> : null}
        <Avatar preview u={ring ? { ...me, frame: ring.frame, frameImg: ring.frameImg, frameFit: ring.frameFit } : me} size={size * 0.8} />
        <View style={st.chest}><Icon name="card-giftcard" size={12} color="#fff" /><Text style={st.chestText}>{parts.length}</Text></View>
      </View>
    );
  };
  const priceView = (x) => {
    if (mine(x)) return <View style={st.owned}><Icon name="check" size={13} color="#30d158" /><Text style={[st.priceText, { color: '#30d158' }]}>{t('Yours')}</Text></View>;
    if (!x.price && x.tier) return <Text style={st.tierText}>{t('With {name}', { name: TIER_NAMES[x.tier] })}</Text>;
    if (!x.price) return <Text style={st.tierText}>{t('Free')}</Text>;
    const off = offOf(x);
    return <View style={st.row}><Icon name="waves" size={14} color="#58c7ff" /><Text style={st.priceText}>{x.price}</Text>{off ? <Text style={st.off}>-{off}%</Text> : null}</View>;
  };
  const card = (x, w = cardW) => (
    <Pressable key={x.key} onPress={() => { haptic.light(); setOpen(x.key); }} style={({ pressed }) => [st.card, { width: w }, pressed && { transform: [{ scale: 0.97 }] }]}>
      <LinearGradient colors={[hsl(hueOf(x), 70, 45, 0.35), hsl(hueOf(x), 70, 20, 0.08)]} style={StyleSheet.absoluteFill} />
      {art(x, w * 0.42)}
      {x.at && now - x.at < 14 * 864e5 && !mine(x) ? <View style={st.new}><Text style={st.newText}>{t('New')}</Text></View> : null}
      <Text style={st.cardName} numberOfLines={1}>{nameOf(x)}</Text>
      <Text style={st.cardTag} numberOfLines={1}>{tagOf(x)}</Text>
      {priceView(x)}
    </Pressable>
  );

  if (!D) return <View style={{ flex: 1, backgroundColor: C.bg }}><Stack.Screen options={{ headerShown: true, title: t('Store'), headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false }} /><ActivityIndicator color={C.muted} style={{ marginTop: 60 }} /></View>;

  const lowCat = (x) => catPlace(x.theme || '') === 9;
  const themes = [...new Set(D.items.map((x) => x.theme).filter(Boolean))].sort((a, b) => catPlace(a) - catPlace(b) || a.localeCompare(b));
  const sell = D.items.filter((x) => x.price && !lowCat(x));
  const by = { new: (a, b) => (b.at || 0) - (a.at || 0), low: (a, b) => rank(a) - rank(b), high: (a, b) => rank(b) - rank(a), name: (a, b) => nameOf(a).localeCompare(nameOf(b)) }[sort];
  const browse = D.items.filter((x) => (!kind || x.kind === kind) && (!q.trim() || `${nameOf(x)} ${x.theme || ''}`.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()))).sort(by);
  const free = D.items.filter((x) => x.kind === 'frame' && !x.price && !x.tier && !lowCat(x)).sort((a, b) => mine(a) - mine(b)).slice(0, 12);
  const slide = D.slides?.[0];
  const balance = Math.floor(D.balance / 10);

  const row = (title, list, tag) => (list.length ? (
    <View key={title} style={{ gap: 10 }}>
      <View><Text style={st.h}>{title}</Text>{tag ? <Text style={st.hTag}>{tag}</Text> : null}</View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
        {list.map((x) => card(x, cardW * 0.92))}
      </ScrollView>
    </View>
  ) : null);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{
        ...(inTab ? {} : { headerShown: true, title: t('Store'), headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false }),
        headerRight: () => <Pressable onPress={() => router.push('/dalga')} style={st.bal}><Icon name="waves" size={15} color="#58c7ff" /><Text style={st.balText}>{balance}</Text></Pressable>,
      }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardDismissMode="on-drag" contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40, gap: 18 }}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={async () => { setPulling(true); await load(); setPulling(false); }} tintColor={C.muted} />}>
        {/* Tide, ReTidl's subscription: a big banner over the Store (app/tide.js) */}
        <Pressable onPress={() => { haptic.medium(); router.push('/tide'); }} style={({ pressed }) => [st.tide, pressed && { transform: [{ scale: 0.98 }] }]}>
          <LinearGradient colors={sub.tier ? [TIDE_COLOR[sub.tier] + 'cc', '#0b4a8a', '#04101e'] : ['#2aa7e8', '#0b4a8a', '#04101e']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <View style={st.tideWaveA} /><View style={st.tideWaveB} />
          <Text style={st.tideWord}>TIDE</Text>
          <Text style={st.tideTitle}>{sub.tier ? TIDE_NAME[sub.tier] : t('Ride the wave')}</Text>
          <Text style={st.tideLine}>{sub.tier ? t('Your Tide: badges, longer clips, more stickers and more. Tap to manage it.') : t('A badge, a name that stands out, server boosts, longer clips and more. Basic, Plus and Pro.')}</Text>
          {!sub.tier && freeTrial ? <View style={st.tideFree}><Text style={st.tideFreeText}>{t('Tide Pro: 7 days free')}</Text></View> : null}
          <View style={st.tideBtn}><Text style={st.tideBtnText}>{sub.tier ? t('Manage') : t('See Tide')}</Text><Icon name="chevron-right" size={18} color="#062347" /></View>
        </Pressable>
        <View style={st.seg}>
          {[['home', 'Featured'], ['browse', 'Browse']].map(([k, l]) => <Pressable key={k} onPress={() => { haptic.select(); setTab(k); }} style={[st.segBtn, tab === k && { backgroundColor: C.brand }]}><Text style={[st.segText, tab === k && { color: C.onBrand }]}>{t(l)}</Text></Pressable>)}
        </View>
        {tab === 'home' ? (
          <>
            {slide ? (
              <Pressable onPress={() => { if (slide.theme) { setTab('browse'); setQ(slide.theme); } }} style={st.slide}>
                <Image source={{ uri: url(slide.image) }} style={StyleSheet.absoluteFill} contentFit="cover" />
                {slide.title ? <LinearGradient colors={['transparent', 'rgba(0,0,0,0.7)']} style={StyleSheet.absoluteFill} /> : null}
                {slide.title ? <Text style={st.slideTitle}>{slide.title}</Text> : null}
              </Pressable>
            ) : (
              <View style={[st.slide, { padding: 18, justifyContent: 'flex-end' }]}>
                <LinearGradient colors={['#0b4a8a', '#2aa7e8', '#7c3aed']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                <Icon name="waves" size={28} color="#fff" />
                <Text style={st.slideTitle}>{t('The Wave Vault')}</Text>
                <Text style={{ color: 'rgba(255,255,255,0.85)' }}>{t('Relics, skies and old magic. Claim them and they are yours forever.')}</Text>
              </View>
            )}
            <View style={st.tiles}>
              {KINDS.filter(([k]) => D.items.some((x) => x.kind === k)).map(([k, l, ic]) => (
                <Pressable key={k} onPress={() => { haptic.light(); setKind(k); setTab('browse'); }} style={st.tile}>
                  <Icon name={ic} size={22} color={C.brand} /><Text style={st.tileText} numberOfLines={1}>{t(l)}</Text><Text style={st.tileN}>{D.items.filter((x) => x.kind === k).length}</Text>
                </Pressable>
              ))}
            </View>
            {row(t('Free frames'), free, t('Tap one, then Get for free. Then it is in your frame picker.'))}
            {themes.filter((th) => catPlace(th) <= 2).map((th) => row(t(th), D.items.filter((x) => x.theme === th).sort((a, b) => rank(b) - rank(a)), catTag(th)))}
            {row(t('New'), [...sell].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 8))}
            {row(t('Bundles'), sell.filter((x) => x.kind === 'bundle').slice(0, 10))}
            {row(t('Find your style'), [...sell].sort((a, b) => rank(b) - rank(a)).slice(0, 12))}
            {themes.filter((th) => catPlace(th) > 2).map((th) => row(t(th), D.items.filter((x) => x.theme === th).sort((a, b) => rank(b) - rank(a)), catTag(th)))}
          </>
        ) : (
          <>
            <View style={st.search}><Icon name="search" size={20} color={C.muted} /><TextInput value={q} onChangeText={setQ} placeholder={t('Search the store')} placeholderTextColor={C.muted} style={st.searchInput} keyboardAppearance={C.scheme} autoCorrect={false} />{q ? <Pressable hitSlop={8} onPress={() => setQ('')}><Icon name="cancel" size={18} color={C.faint} /></Pressable> : null}</View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 6 }}>
              {[['', 'All'], ...KINDS.map(([k, l]) => [k, l])].map(([k, l]) => <Pressable key={k} onPress={() => { haptic.select(); setKind(k); }} style={[st.chip, kind === k && { backgroundColor: C.brand }]}><Text style={[st.chipText, kind === k && { color: C.onBrand }]}>{t(l)}</Text></Pressable>)}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 6 }}>
              {SORTS.map(([k, l]) => <Pressable key={k} onPress={() => { haptic.select(); setSort(k); }} style={[st.chip, sort === k && { backgroundColor: C.bg2, borderColor: C.brand, borderWidth: 1.5 }]}><Text style={st.chipText}>{t(l)}</Text></Pressable>)}
            </ScrollView>
            {browse.length ? <View style={st.grid}>{browse.map((x) => card(x))}</View> : <Text style={{ color: C.muted, textAlign: 'center', marginTop: 30 }}>{t('Nothing here yet.')}</Text>}
          </>
        )}
      </ScrollView>
      {open ? <Item x={byKey(open)} D={D} setD={setD} nameOf={nameOf} art={art} priceView={priceView} byKey={byKey} onClose={() => setOpen(null)} reload={load} me={s.me} /> : null}
    </View>
  );
}

/** one thing, large: what it is, and buying or wearing it */
function Item({ x, D, setD, nameOf, art, priceView, byKey, onClose, reload }) {
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState('');
  if (!x) return null;
  const mine = D.owned.includes(x.key), kit = x.kind === 'bundle';
  const on = x.kind === 'frame' ? D.wearing.frame === x.frame : x.kind === 'banner' ? D.wearing.banner === x.image : D.wearing.effect === x.effect;
  const short = x.price && !mine && D.balance / 10 < x.price;
  const freeFrame = x.kind === 'frame' && !x.price && !x.tier;
  const usable = !kit && (mine || (x.tier ? D.tier >= x.tier : !x.price && !freeFrame));
  const parts = (x.members || []).map(byKey).filter(Boolean);
  const act = async (name, fn) => { if (busy) return; setBusy(name); try { await fn(); } finally { setBusy(''); } };
  const giftShow = (r) => Alert.alert(t('Your Gift Code'), r.code, [{ text: t('Copy link'), onPress: () => Clipboard.setStringAsync(r.link || r.code) }, { text: t('Done'), style: 'cancel' }]);
  const buy = () => act('buy', async () => {
    if (x.price) {
      const ok = await new Promise((res) => Alert.alert(t('Buy for {n}', { n: `${x.price} Dalga` }), t('Yours forever. Dalga cannot be paid back. By buying you agree to the Paid Item Terms.'), [{ text: t('Cancel'), style: 'cancel', onPress: () => res(false) }, { text: t('Buy'), onPress: () => res(true) }]));
      if (!ok) return;
    }
    const r = await req('shop:buy', { key: x.key });
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    haptic.success();
    setD((o) => ({ ...o, owned: r.owned, balance: r.balance }));
  });
  const wear = () => act('wear', async () => {
    const r = await req('shop:use', { key: x.key, off: on });
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    haptic.success();
    setD((o) => ({ ...o, wearing: r.wearing }));
  });
  const gift = () => act('gift', async () => {
    const r = await req('shop:gift', { key: x.key });
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    setD((o) => ({ ...o, balance: r.balance }));
    giftShow(r);
  });
  const freeCode = () => act('free', async () => {
    const r = await req('shop:code', { key: x.key, count: 1 });
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    giftShow(r.codes[0]);
  });
  const btn = (k, label, onPress, primary) => (
    <Pressable key={k} disabled={!!busy} onPress={onPress} style={({ pressed }) => [st.btn, primary ? { backgroundColor: C.brand } : { backgroundColor: C.bg1 }, (pressed || busy === k) && { opacity: 0.75 }]}>
      {busy === k ? <ActivityIndicator color={primary ? C.onBrand : C.strong} /> : <Text style={[st.btnText, primary && { color: C.onBrand }]}>{label}</Text>}
    </Pressable>
  );
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 30, gap: 12 }}>
          <Pressable onPress={onClose} hitSlop={12} style={{ alignSelf: 'flex-end' }}><Icon name="close" size={24} color={C.muted} /></Pressable>
          <View style={[st.big, { borderColor: `hsla(${hueOf(x)}, 70%, 55%, 0.6)` }]}>
            <LinearGradient colors={[`hsla(${hueOf(x)}, 70%, 45%, 0.4)`, 'transparent']} style={StyleSheet.absoluteFill} />
            {art(x, 110)}
          </View>
          <Text style={st.kind}>{t(KIND_ONE[x.kind])}{x.theme ? ` · ${t(x.theme)}` : ''}</Text>
          <Text style={st.bigName}>{nameOf(x)}</Text>
          <Text style={st.bigTag}>{tagOf(x)}</Text>
          {priceView(x)}
          {x.tier && x.price ? <Text style={st.tierText}>{t('or {name}', { name: TIER_NAMES[x.tier] })}</Text> : null}
          {kit ? parts.map((p) => (
            <View key={p.key} style={st.part}>
              <View style={{ width: 54 }}>{art(p, 34)}</View>
              <View style={{ flex: 1 }}><Text style={st.partName}>{nameOf(p)}</Text><Text style={st.cardTag}>{t(KIND_ONE[p.kind])}</Text></View>
              {p.price ? <Text style={[st.cardTag, { textDecorationLine: 'line-through' }]}>{p.price}</Text> : null}
            </View>
          )) : null}
          <View style={{ gap: 8, marginTop: 6 }}>
            {usable ? btn('wear', t(on ? 'Take off' : 'Use'), wear, true) : null}
            {freeFrame && !mine ? btn('buy', t('Get for free'), buy, true) : null}
            {x.price && !mine && !short ? btn('buy', t('Buy for {n}', { n: `${x.price} Dalga` }), buy, true) : null}
            {short ? btn('more', t('Get more Dalga'), () => { onClose(); router.push('/dalga'); }, true) : null}
            {x.tier && D.tier < x.tier ? btn('tier', t('Get {name}', { name: TIER_NAMES[x.tier] }), () => { onClose(); openPage('sub'); }) : null}
            {x.price && D.balance / 10 >= x.price ? btn('gift', t('Gift code for {n}', { n: `${x.price} Dalga` }), gift) : null}
            {D.founder ? btn('free', t('Free gift code'), freeCode) : null}
            {D.founder ? <Text style={st.cardTag}>{t('Editing the Store is on the website.')}</Text> : null}
          </View>
          {x.price && !mine ? <Text style={st.cardTag}>{t('Yours forever. Dalga cannot be paid back.')}</Text> : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tide: { minHeight: 200, borderRadius: 26, overflow: 'hidden', padding: 20, justifyContent: 'flex-end', gap: 6, backgroundColor: '#04101e' },
  tideWaveA: { position: 'absolute', left: -60, right: -60, bottom: -120, height: 190, borderRadius: 300, backgroundColor: 'rgba(127,216,255,0.16)' },
  tideWaveB: { position: 'absolute', left: -100, right: 40, bottom: -150, height: 200, borderRadius: 300, backgroundColor: 'rgba(42,167,232,0.22)' },
  tideWord: { color: 'rgba(255,255,255,0.85)', fontSize: 12.5, fontWeight: '900', letterSpacing: 6 },
  tideTitle: { color: '#fff', fontSize: 30, fontWeight: '900', letterSpacing: -0.5 },
  tideLine: { color: 'rgba(255,255,255,0.85)', fontSize: 14, lineHeight: 19 },
  tideBtn: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 6, paddingLeft: 16, paddingRight: 10, height: 38, borderRadius: 19, backgroundColor: '#fff' },
  tideBtnText: { color: '#062347', fontWeight: '900', fontSize: 14.5 },
  tideFree: { alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: '#ffc83d' },
  tideFreeText: { color: '#2b1d00', fontWeight: '900', fontSize: 12.5 },
  seg: { flexDirection: 'row', padding: 4, borderRadius: 16, backgroundColor: C.bg2, gap: 4 },
  segBtn: { flex: 1, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  segText: { color: C.strong, fontWeight: '800', fontSize: 15 },
  bal: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 30, borderRadius: 15, backgroundColor: C.bg1 },
  balText: { color: C.strong, fontWeight: '800' },
  slide: { height: 170, borderRadius: 22, overflow: 'hidden', backgroundColor: C.bg2, justifyContent: 'flex-end', gap: 4 },
  slideTitle: { color: '#fff', fontSize: 22, fontWeight: '900', padding: 14, paddingTop: 0 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '48.5%', flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 16, backgroundColor: C.bg2 },
  tileText: { flex: 1, color: C.strong, fontWeight: '800' },
  tileN: { color: C.muted, fontWeight: '700' },
  h: { color: C.strong, fontSize: 19, fontWeight: '900' },
  hTag: { color: C.muted, fontSize: 13, marginTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: { borderRadius: 18, padding: 10, gap: 3, overflow: 'hidden', backgroundColor: C.bg2 },
  cardName: { color: C.strong, fontSize: 14.5, fontWeight: '800' },
  cardTag: { color: C.muted, fontSize: 12 },
  priceText: { color: C.strong, fontWeight: '800', fontSize: 13.5 },
  owned: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tierText: { color: '#ffd24a', fontWeight: '800', fontSize: 12.5 },
  off: { color: '#30d158', fontWeight: '900', fontSize: 12, marginLeft: 4 },
  new: { position: 'absolute', top: 8, left: 8, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: C.red },
  newText: { color: '#fff', fontSize: 11, fontWeight: '900' },
  chest: { position: 'absolute', right: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.5)' },
  chestText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 42, borderRadius: 13, backgroundColor: C.bg1, paddingHorizontal: 12 },
  searchInput: { flex: 1, color: C.strong, fontSize: 16, paddingVertical: 0 },
  chip: { paddingHorizontal: 13, height: 34, borderRadius: 17, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' },
  chipText: { color: C.strong, fontWeight: '700', fontSize: 13.5 },
  big: { borderRadius: 24, padding: 16, overflow: 'hidden', backgroundColor: C.bg2, borderWidth: 1.5 },
  kind: { color: C.muted, fontWeight: '700', fontSize: 13 },
  bigName: { color: C.strong, fontSize: 26, fontWeight: '900' },
  bigTag: { color: C.text, fontSize: 15, fontStyle: 'italic' },
  part: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 14, backgroundColor: C.bg2 },
  partName: { color: C.strong, fontWeight: '700' },
  btn: { height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: C.strong, fontWeight: '900', fontSize: 15.5 },
});
