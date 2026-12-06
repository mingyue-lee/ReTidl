// A commission sent to a chat (its link, untidl.com/commission/ID, from the chat's + → Commission): a card with what it
// is, who makes it and the price; Order opens app/artorder.js (you pay, ReTidl holds it). Gone: says so (art:offer:get).
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Text } from './Txt';
import { Avatar, Icon, haptic } from './ui';
import { C } from '../lib/config';
import { S, req } from '../lib/data';
import { uname } from '../lib/format';
import { t } from '../lib/i18n';

export const COMMISSION_RE = /\/commission\/([a-z0-9]{6,24})\b/;

export default function CommissionLink({ id }) {
  const [o, setO] = useState(null);
  useEffect(() => { req('art:offer:get', { id }).then((r) => setO(r.offer || { error: true })); }, [id]);
  if (!o) return <View style={[st.card, { height: 120 }]} />;
  if (o.error) return <View style={[st.card, st.gone]}><Icon name="palette" size={20} color={C.muted} /><Text style={{ color: C.muted }}>{t('This commission is not available any more.')}</Text></View>;
  const mine = o.user.id === S.me?.id;
  return (
    <View style={st.card}>
      <View style={st.head}><Icon name="palette" size={16} color={C.brand} /><Text style={st.kind}>{t('Commission')}</Text></View>
      <Text style={st.title} numberOfLines={2}>{o.title}</Text>
      {o.desc ? <Text style={st.desc} numberOfLines={3}>{o.desc}</Text> : null}
      <View style={st.who}><Avatar u={o.user} size={20} frame={false} /><Text style={st.whoName} numberOfLines={1}>{uname(o.user)}</Text></View>
      <View style={st.foot}>
        <Icon name="waves" size={16} color="#2aa7e8" /><Text style={st.price}>{o.price} Dalga</Text>
        <Text style={st.days}>{t('{n} days', { n: o.days })}</Text>
        <View style={{ flex: 1 }} />
        {mine ? <Text style={st.days}>{t('Your commission')}</Text> : (
          <Pressable onPress={() => { haptic.light(); router.push({ pathname: '/artorder', params: { offer: JSON.stringify(o) } }); }} style={st.order}><Text style={st.orderText}>{t('Order')}</Text></Pressable>
        )}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  card: { width: 260, padding: 12, borderRadius: 16, backgroundColor: C.bg1, gap: 6, marginTop: 4, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  gone: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  kind: { color: C.brand, fontWeight: '800', fontSize: 12.5, textTransform: 'uppercase', letterSpacing: 0.4 },
  title: { color: C.strong, fontWeight: '900', fontSize: 16 },
  desc: { color: C.text, fontSize: 13.5, lineHeight: 18 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  whoName: { color: C.muted, fontWeight: '700', fontSize: 13, flexShrink: 1 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  price: { color: '#2aa7e8', fontWeight: '900' },
  days: { color: C.muted, fontSize: 12.5, marginLeft: 6 },
  order: { backgroundColor: C.brand, paddingHorizontal: 16, height: 34, borderRadius: 17, justifyContent: 'center' },
  orderText: { color: C.onBrand, fontWeight: '900' },
});
