// A profile's sections, as tabs: Stickers (the ones they made: stickers:of), Commissions (finished ones the artist
// chose to show: art:of commissions, with a watermark and the buyer's stars), Art (components/ArtSection.js) and IRL
// (their IRL posts: irl:user; a tap opens them full screen, app/irlview.js). Only tabs with something in them show on
// someone else's profile; all four on your own.
import { useCallback, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { Text } from './Txt';
import { Icon, haptic } from './ui';
import Stars from './Stars';
import ArtSection from './ArtSection';
import { C, url } from '../lib/config';
import { req } from '../lib/data';
import { t } from '../lib/i18n';

const TABS = [['stickers', 'Stickers', 'emoji-emotions'], ['commissions', 'Commissions', 'workspace-premium'], ['art', 'Art', 'palette'], ['irl', 'IRL', 'photo-camera']];

/** the watermark over a shown commission: so it can't be passed off as someone else's */
export function Watermark({ name, small }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }]}>
      <Text style={[st.wm, small && { fontSize: 10 }]}>{`ReTidl · @${name}`}</Text>
      {!small ? <Text style={[st.wm, { position: 'absolute', top: '15%' }]}>{`ReTidl · @${name}`}</Text> : null}
      {!small ? <Text style={[st.wm, { position: 'absolute', bottom: '15%' }]}>{`ReTidl · @${name}`}</Text> : null}
    </View>
  );
}

export default function ProfileSections({ id, self }) {
  const { width, height } = useWindowDimensions();
  const [d, setD] = useState(null); // { stickers, art, irl }
  const [tab, setTab] = useState(null);
  const [big, setBig] = useState(null); // a commission, big
  useFocusEffect(useCallback(() => {
    let on = true;
    Promise.all([req('stickers:of', { userId: id }), req('art:of', { userId: id }), req('irl:user', { userId: id })]).then(([s, a, i]) => {
      if (on) setD({ stickers: s.error ? [] : s.stickers || [], art: a.error ? null : a, irl: i.error ? [] : i.posts || [] });
    });
    return () => { on = false; };
  }, [id]));
  if (!d) return null;
  const has = {
    stickers: d.stickers.length > 0,
    commissions: (d.art?.commissions || []).length > 0,
    art: !!(d.art && (d.art.count || d.art.offers?.length)),
    irl: d.irl.length > 0,
  };
  const shown = TABS.filter(([k]) => self || has[k]);
  if (!shown.length) return null;
  const cur = shown.some(([k]) => k === tab) ? tab : shown[0][0];
  const tile = (width - 32 - 12) / 3;
  return (
    <View style={st.box}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.tabs}>
        {shown.map(([k, label, ic]) => (
          <Pressable key={k} onPress={() => { haptic.select(); setTab(k); }} style={[st.tab, cur === k && st.tabOn]}>
            <Icon name={ic} size={17} color={cur === k ? C.onBrand : C.strong} />
            <Text style={[st.tabText, cur === k && { color: C.onBrand }]}>{t(label)}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {cur === 'stickers' ? (
        d.stickers.length ? (
          <View style={st.grid}>
            {d.stickers.map((x) => <View key={x.url} style={[st.cell, { width: tile, height: tile }]}><Image source={{ uri: url(x.url) }} style={{ width: '82%', height: '82%' }} contentFit="contain" /></View>)}
          </View>
        ) : <Text style={st.none}>{t('Stickers you make show here.')}</Text>
      ) : null}

      {cur === 'commissions' ? (
        <View style={{ gap: 10 }}>
          {d.art?.rating ? <View style={st.rating}><Stars value={d.art.rating.avg} size={18} /><Text style={st.ratingText}>{d.art.rating.avg.toFixed(1)} · {t('{n} ratings', { n: d.art.rating.n })}</Text></View> : null}
          {(d.art?.commissions || []).length ? (
            <View style={st.grid}>
              {d.art.commissions.map((c) => (
                <Pressable key={c.id} onPress={() => { haptic.light(); setBig(c); }} style={[st.cell, { width: tile, height: tile }]}>
                  <Image source={{ uri: url(c.photo) }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  <Watermark name={c.artist?.username || ''} small />
                  {c.stars ? <View style={st.tileStars}><Stars value={c.stars} size={11} gap={0} /></View> : null}
                </Pressable>
              ))}
            </View>
          ) : <Text style={st.none}>{self ? t('Finished commissions you choose to show (My commissions → Show on my profile) appear here.') : t('No commissions to show yet.')}</Text>}
        </View>
      ) : null}

      {cur === 'art' ? <ArtSection id={id} self={self} bare /> : null}

      {cur === 'irl' ? (
        d.irl.length ? (
          <View style={st.grid}>
            {d.irl.map((p) => (
              <Pressable key={p.id} onPress={() => { haptic.light(); router.push({ pathname: '/irlview', params: { userId: id, start: p.id } }); }} style={{ width: tile, height: tile * 1.3, borderRadius: 10, overflow: 'hidden', backgroundColor: C.bg2 }}>
                <Image source={{ uri: url(p.photos[0]) }} style={StyleSheet.absoluteFill} contentFit="cover" />
                {p.photos.length > 1 ? <View style={st.multi}><Icon name="collections" size={15} color="#fff" /></View> : null}
                {p.title ? <Text style={st.irlTitle} numberOfLines={2}>{p.title}</Text> : null}
              </Pressable>
            ))}
          </View>
        ) : <Text style={st.none}>{self ? t('Your IRL posts show here.') : t('No IRL posts yet.')}</Text>
      ) : null}

      <Modal visible={!!big} transparent animationType="fade" onRequestClose={() => setBig(null)}>
        <Pressable style={st.dim} onPress={() => setBig(null)}>
          {big ? (
            <View style={{ width, alignItems: 'center', gap: 10, paddingHorizontal: 16 }}>
              <View style={{ width: width - 32, height: Math.min(height * 0.65, width - 32 + 120), borderRadius: 14, overflow: 'hidden', backgroundColor: '#000' }}>
                <Image source={{ uri: url(big.photo) }} style={StyleSheet.absoluteFill} contentFit="contain" />
                <Watermark name={big.artist?.username || ''} />
              </View>
              <Text style={st.bigTitle}>{big.title}</Text>
              {big.stars ? <Stars value={big.stars} size={22} /> : null}
              {big.review ? <Text style={st.bigReview}>“{big.review}”</Text> : null}
            </View>
          ) : null}
        </Pressable>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  box: { marginHorizontal: 16, marginTop: 14, marginBottom: 4, padding: 12, borderRadius: 16, backgroundColor: C.bg1, gap: 12 },
  tabs: { gap: 8 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 17, backgroundColor: C.bg2 },
  tabOn: { backgroundColor: C.brand },
  tabText: { color: C.strong, fontWeight: '800', fontSize: 13.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: { borderRadius: 10, overflow: 'hidden', backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' },
  none: { color: C.muted, fontSize: 13.5, lineHeight: 19 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ratingText: { color: C.strong, fontWeight: '800', fontSize: 14 },
  tileStars: { position: 'absolute', left: 4, bottom: 4, paddingHorizontal: 4, paddingVertical: 2, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.55)' },
  wm: { color: 'rgba(255,255,255,0.38)', fontWeight: '900', fontSize: 16, transform: [{ rotate: '-24deg' }], textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 3 },
  multi: { position: 'absolute', right: 6, top: 6 },
  irlTitle: { position: 'absolute', left: 6, right: 6, bottom: 6, color: '#fff', fontWeight: '800', fontSize: 12.5, textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 4 },
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.88)', alignItems: 'center', justifyContent: 'center' },
  bigTitle: { color: '#fff', fontWeight: '900', fontSize: 18, textAlign: 'center' },
  bigReview: { color: 'rgba(255,255,255,0.85)', fontSize: 15, textAlign: 'center', fontStyle: 'italic' },
});
