// Dalga, native: your balance, the packs with their Google Play prices (in the phone's currency), and buying one with
// Google's own payment sheet (lib/billing.js; the server checks the purchase, server/googleplay.js). The rest of the Dalga
// page (sending to a friend, codes, frames, the history) is still the web app's: "More" opens it.
// Anything bought with Dalga that you can't afford brings you here (lib/data.js and the web app's net.js).
import { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Stack, useFocusEffect } from 'expo-router';
import { Text } from '../components/Txt';
import { Icon, haptic } from '../components/ui';
import { C } from '../lib/config';
import { S, req } from '../lib/data';
import { openPage } from '../lib/nav';
import * as billing from '../lib/billing';
import { t } from '../lib/i18n';

const SEA = '#58c7ff';
const shown = (units) => ((units || 0) / 10).toLocaleString('tr-TR', { maximumFractionDigits: 1 });

export default function Dalga() {
  const [info, setInfo] = useState(null);
  const [prices, setPrices] = useState({});
  const [busy, setBusy] = useState(null); // the pack being bought
  const load = useCallback(() => {
    req('dalga:info').then((r) => !r.error && setInfo(r));
    if (billing.available()) billing.products().then((list) => setPrices(Object.fromEntries(list.map((x) => [x.id, x.price])))).catch(() => {});
  }, []);
  useFocusEffect(load);
  const ios = Platform.OS === 'ios';
  const canBuy = !ios && billing.available() && !S.me?.salesPaused; // (sales paused: server/lockdown.js)
  const buy = (n) => {
    if (busy) return;
    haptic.light();
    setBusy(n);
    billing.buy(`dalga_${n}`, (r) => {
      if (r.type === 'pending') { Alert.alert(t('Payment pending'), t('The payment is still pending. Your Dalga arrives when it goes through.')); return; }
      setBusy(null);
      if (r.type === 'done') { haptic.success(); Alert.alert(t('Dalga added!'), t('Your Dalga is in your wallet.')); load(); }
      else if (r.type === 'error') Alert.alert(t('The payment did not go through'), t(r.message || 'Try again in a moment.'));
    });
  };
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: 40 }} contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen options={{ headerShown: true, title: 'Dalga', headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false }} />
      <View style={st.hero}>
        <View style={st.brand}><Icon name="waves" size={18} color="#fff" /><Text style={st.brandT}>ReTidl Dalga</Text></View>
        {info ? <View style={st.amount}><Text style={st.amountT}>{shown(info.balance)}</Text><Icon name="waves" size={36} color="#fff" /></View> : <ActivityIndicator color="#fff" style={{ marginVertical: 18 }} />}
        <Text style={st.heroS}>{t('Your Dalga')}</Text>
      </View>
      {ios ? (
        <Text style={st.note}>{t('Dalga cannot be bought in the iPhone app.')}</Text>
      ) : (
        <>
          <Text style={st.h}>{t('Buy Dalga')}</Text>
          <View style={st.grid}>
            {(info?.packs || [4, 25, 50, 100]).map((n, i) => {
              const bonus = info?.bonus?.[n] || 0;
              const price = prices[`dalga_${n}`];
              return (
                <Pressable key={n} disabled={!canBuy || !!busy} onPress={() => buy(n)} style={({ pressed }) => [st.card, i === 1 && st.best, pressed && { opacity: 0.85 }, !canBuy && { opacity: 0.6 }]}>
                  {i === 1 ? <View style={st.tag}><Text style={st.tagT}>{t('Popular')}</Text></View> : null}
                  <Icon name="waves" size={28} color={SEA} />
                  <Text style={st.n}>{n + bonus}</Text>
                  {bonus ? <Text style={st.bonus}>{t('{n} + {extra} free', { n, extra: bonus })}</Text> : <Text style={st.bonus}> </Text>}
                  <View style={st.price}>{busy === n ? <ActivityIndicator color={C.onBrand} /> : <Text style={st.priceT}>{price || (canBuy ? '…' : '—')}</Text>}</View>
                </Pressable>
              );
            })}
          </View>
          {S.me?.salesPaused ? <Text style={st.note}>{t('Purchases are paused for now.')}</Text> : !canBuy ? <Text style={st.note}>{t('Update the app from Google Play to buy Dalga here.')}</Text> : null}
          <Text style={st.fine}>{t('You pay with Google Play. Dalga can only be used inside ReTidl and can never be cashed out or refunded.')}</Text>
        </>
      )}
      <Pressable onPress={() => { haptic.light(); openPage('dalga'); }} style={st.more}>
        <Icon name="more-horiz" size={22} color={C.strong} />
        <View style={{ flex: 1 }}><Text style={st.moreT}>{t('More Dalga')}</Text><Text style={st.moreS}>{t('Send to a friend, use a code, frames, history')}</Text></View>
        <Icon name="chevron-right" size={22} color={C.faint} />
      </Pressable>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  hero: { margin: 16, padding: 22, borderRadius: 24, backgroundColor: '#1d6fa5', alignItems: 'flex-start', gap: 4, overflow: 'hidden' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  brandT: { color: '#fff', fontWeight: '800', fontSize: 14, opacity: 0.9 },
  amount: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  amountT: { color: '#fff', fontSize: 48, fontWeight: '900' },
  heroS: { color: 'rgba(255,255,255,0.8)', fontSize: 14 },
  h: { color: C.strong, fontSize: 19, fontWeight: '800', marginHorizontal: 16, marginTop: 8, marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 },
  card: { width: '48%', flexGrow: 1, alignItems: 'center', gap: 4, paddingTop: 18, paddingBottom: 12, paddingHorizontal: 10, borderRadius: 20, backgroundColor: C.bg2, borderWidth: 2, borderColor: 'transparent' },
  best: { borderColor: SEA },
  tag: { position: 'absolute', top: -10, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 99, backgroundColor: SEA },
  tagT: { color: '#06263a', fontSize: 11.5, fontWeight: '800' },
  n: { color: C.strong, fontSize: 30, fontWeight: '900' },
  bonus: { color: SEA, fontSize: 12.5, fontWeight: '700' },
  price: { marginTop: 8, alignSelf: 'stretch', height: 40, borderRadius: 12, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  priceT: { color: C.onBrand, fontWeight: '800', fontSize: 15.5 },
  note: { color: C.muted, fontSize: 14, marginHorizontal: 16, marginTop: 12, lineHeight: 20 },
  fine: { color: C.faint, fontSize: 12.5, marginHorizontal: 16, marginTop: 14, lineHeight: 18 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 12, margin: 16, marginTop: 22, padding: 14, borderRadius: 16, backgroundColor: C.bg2 },
  moreT: { color: C.strong, fontWeight: '700', fontSize: 15.5 },
  moreS: { color: C.muted, fontSize: 13, marginTop: 2 },
});
