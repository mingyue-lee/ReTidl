// Gift codes in the app, as the web app has them (public/js/subs.js): what a code gives in words, the gift card a
// gift link becomes in a chat (the tier's colour and name, or the boost look, from whom, and Accept), and using a
// code (gift:peek, then gift:redeem). A code gives a tier for a while, or server boosts (a boost code).
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Text } from './Txt';
import { LinearGradient } from 'expo-linear-gradient';
import { C } from '../lib/config';
import { S, changed, onEvent, req } from '../lib/data';
import { Icon, haptic } from './ui';
import { t } from '../lib/i18n';

export const TIERS = [null, { name: 'Tide Basic', color: '#cd7f32' }, { name: 'Tide Plus', color: '#c0c7d1' }, { name: 'Tide Pro', color: '#ffd24a' }];
export const BOOST = { name: 'Server Boost', color: '#ff73fa' };
/** a gift link's code (untidl.com/gift/ABCD-EFGH-JKLM-NPQR) */
export const GIFT_RE = /\/gift\/([A-Z0-9]{4}(?:-[A-Z0-9]{4}){3})(?![A-Z0-9-])/;

const time = (days = 30) => (days % 365 === 0 ? t('{n} years', { n: days / 365 }) : days % 30 === 0 ? (days === 30 ? t('a month') : t('{n} months', { n: days / 30 })) : days === 1 ? t('a day') : t('{n} days', { n: days }));
/** what a code gives, in words: "1 month of Tide Pro", "3 server boosts for a month" */
export function giftWhat(g) {
  if (g.dalga) return `${g.dalga} Dalga`;
  if (g.shop) return g.shopName;
  if (g.frame) return t('The {name} frame', { name: g.frameName });
  if (g.boosts) return t(g.boosts === 1 ? '1 server boost for {time}' : '{n} server boosts for {time}', { n: g.boosts, time: time(g.days) });
  return t('{tier} for {time}', { tier: TIERS[g.tier]?.name || '', time: time(g.days) });
}
export const lookOf = (g) => (g.dalga ? { name: String(g.dalga), color: '#1f9be0' } : g.frame ? { name: g.frameName, color: '#8a5cf6' } : g.boosts ? { ...BOOST, name: t(BOOST.name) } : TIERS[g.tier] || TIERS[1]);

/** use a code: what it gives, from whom, and Accept */
export async function redeemCode(raw, done) {
  const code = String(raw || '').trim();
  if (!code) return;
  const p = await req('gift:peek', { code });
  if (p.error) return Alert.alert('ReTidl', t(p.error));
  if (p.claimed) return Alert.alert('ReTidl', t(p.byMe ? 'You already used this gift.' : 'That gift code was already used.'));
  Alert.alert(t('A Gift for You'), `${giftWhat(p)}${p.from ? `\n${t('from {name}', { name: p.from })}` : ''}`, [
    { text: t('Cancel'), style: 'cancel' },
    {
      text: t('Accept'),
      onPress: async () => {
        const r = await req('gift:redeem', { code: p.code });
        if (r.error) return Alert.alert('ReTidl', t(r.error));
        if (r.trolled) return Alert.alert('😂', t('Got you! This gift was a joke.'));
        haptic.success();
        if (r.sub && S.me) { S.me.sub = r.sub; changed(); }
        Alert.alert('ReTidl', r.dalga ? t('{what} added.', { what: `${r.dalga} Dalga` }) : r.frame ? t('The frame is yours!') : r.boosts ? t('You got {n} server boosts. Give them to a server from its menu: Boost This Server.', { n: r.boosts }) : t('You now have {name}.', { name: TIERS[r.tier]?.name || '' }));
        done?.();
      },
    },
  ]);
}

/**
 * A gift link in a chat, as a card laid out like the web app's (subs.js giftBoxHTML): the words and Accept on the
 * left, the gift's own artwork on the right (its colour, name, "ReTidl SUPPORTER" or "SERVER BOOST", a big gift).
 */
export function GiftCard({ code }) {
  const [g, setG] = useState(null);
  const load = () => req('gift:peek', { code }).then(setG);
  useEffect(() => { load(); return onEvent('gift:gone', (c) => c === code && load()); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!g) return <View style={[st.card, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color="#fff" /></View>;
  const x = g.error ? { name: t('Gift'), color: '#80848e' } : lookOf(g);
  const title = g.error ? t('This gift is not available') : t(g.claimed ? 'This gift was taken' : g.dalga ? "You've been gifted Dalga!" : g.frame ? "You've been gifted a frame!" : g.boosts ? "You've been gifted server boosts!" : "You've been gifted a subscription!");
  const line = g.error ? t(g.error) : g.claimed ? (g.claimedBy ? t('Taken by {name}', { name: g.claimedBy }) : t('That gift code was already used.')) : g.from ? t('{name} has gifted you {what}!', { name: g.from, what: giftWhat(g) }) : giftWhat(g);
  const gone = !!(g.error || g.claimed);
  return (
    <View style={[st.card, gone && st.gone]}>
      <View style={st.left}>
        <Text style={st.title}>{title}</Text>
        <Text style={st.line}>{line}</Text>
        {!gone ? (
          <Pressable onPress={() => redeemCode(g.code, load)} style={({ pressed }) => [st.accept, pressed && { opacity: 0.8 }]}>
            <Text style={st.acceptText}>{t('Accept')}</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={st.art}>
        <LinearGradient colors={[x.color, x.color + 'aa', '#00000066']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={st.big}><Icon name={g.dalga ? 'waves' : g.boosts ? 'diamond' : 'card-giftcard'} size={64} color="#fff" /></View>
        <Text style={st.artName} numberOfLines={2}>{x.name}</Text>
        <Text style={st.artSmall}>{g.dalga ? 'ReTidl DALGA' : g.frame ? t('ReTidl FRAME') : g.boosts ? 'SERVER BOOST' : 'ReTidl TIDE'}</Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  card: { width: 290, minHeight: 130, flexDirection: 'row', borderRadius: 12, overflow: 'hidden', backgroundColor: C.bg2, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.1)', marginTop: 4 },
  gone: { opacity: 0.65 },
  left: { flex: 1, padding: 12, gap: 5 },
  title: { color: '#fff', fontSize: 15, fontWeight: '800', lineHeight: 19 },
  line: { color: 'rgba(255,255,255,0.8)', fontSize: 13, lineHeight: 17 },
  accept: { marginTop: 'auto', alignSelf: 'flex-start', paddingHorizontal: 18, height: 34, borderRadius: 6, backgroundColor: '#248046', justifyContent: 'center' },
  acceptText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  art: { width: 108, alignItems: 'center', justifyContent: 'center', padding: 8, overflow: 'hidden' },
  big: { position: 'absolute', right: -16, bottom: -14, opacity: 0.25, transform: [{ rotate: '-14deg' }] },
  artName: { color: '#fff', fontSize: 17, fontWeight: '900', fontStyle: 'italic', textTransform: 'uppercase', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.3)', textShadowRadius: 8 },
  artSmall: { color: '#fff', fontSize: 8, fontWeight: '800', letterSpacing: 1, opacity: 0.9, marginTop: 2, textAlign: 'center' },
});
