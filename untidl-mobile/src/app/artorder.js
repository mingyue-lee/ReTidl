// Ordering a commission (server/art.js art:order): what you want, then you pay its price in Dalga now. ReTidl holds it
// until the artist delivers and you accept (or report it as not completed). ?offer: the offer (JSON).
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Alert } from '../lib/alert';
import { Text, TextInput } from '../components/Txt';
import { Avatar, Icon, haptic } from '../components/ui';
import { Name } from '../components/Name';
import { C } from '../lib/config';
import { S, req, useS } from '../lib/data';
import { t } from '../lib/i18n';

export default function ArtOrder() {
  const p = useLocalSearchParams();
  useS();
  const [o] = useState(() => { try { return JSON.parse(String(p.offer)); } catch { return null; } });
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  if (!o) return null;
  const have = Math.floor((S.me?.dalga || 0) / 10);
  const name = o.user.displayName || o.user.username;
  const pay = () => {
    if (busy) return;
    if (!details.trim()) return Alert.alert('ReTidl', t('Tell the artist what you want.'));
    if (have < o.price) return Alert.alert('ReTidl', t('You do not have enough Dalga.'));
    Alert.alert(t('Pay {n} Dalga', { n: o.price }), t('You pay {n} Dalga now. ReTidl holds it until {name} delivers the art and you accept it. If it never comes, report it as not completed and ReTidl staff will look.', { n: o.price, name }), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Pay {n} Dalga', { n: o.price }), onPress: async () => {
          setBusy(true);
          const r = await req('art:order', { offerId: o.id, details });
          setBusy(false);
          if (r.error) return Alert.alert('ReTidl', t(r.error));
          haptic.success();
          router.replace('/artorders');
        },
      },
    ]);
  };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ headerShown: true, title: t('Order'), headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false }} />
      <View style={st.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Avatar u={o.user} size={30} frame={false} /><Name u={o.user} style={{ color: C.strong, fontWeight: '800', flexShrink: 1 }} numberOfLines={1} /></View>
        <Text style={st.title}>{o.title}</Text>
        {o.desc ? <Text style={st.desc}>{o.desc}</Text> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Icon name="waves" size={16} color="#2aa7e8" /><Text style={{ color: '#2aa7e8', fontWeight: '800' }}>{o.price} Dalga</Text><Text style={{ color: C.muted, marginLeft: 8 }}>{t('{n} days', { n: o.days })}</Text></View>
      </View>
      <Text style={st.label}>{t('What do you want?')}</Text>
      <TextInput value={details} onChangeText={(v) => setDetails(v.slice(0, 1000))} placeholder={t('Describe it: the idea, colours, references…')} placeholderTextColor={C.faint} multiline style={st.input} keyboardAppearance={C.scheme} />
      <Text style={st.hint}>{t('You have {n} Dalga.', { n: have })}</Text>
      <Pressable onPress={pay} disabled={busy} style={({ pressed }) => [st.pay, (pressed || busy) && { opacity: 0.8 }]}>
        {busy ? <ActivityIndicator color={C.onBrand} /> : <Text style={st.payText}>{t('Pay {n} Dalga', { n: o.price })}</Text>}
      </Pressable>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  card: { padding: 14, borderRadius: 16, backgroundColor: C.bg1, gap: 8 },
  title: { color: C.strong, fontWeight: '900', fontSize: 18 },
  desc: { color: C.text, fontSize: 14, lineHeight: 20 },
  label: { color: C.strong, fontWeight: '700' },
  input: { minHeight: 120, backgroundColor: C.bg1, color: C.strong, borderRadius: 14, padding: 12, fontSize: 16, textAlignVertical: 'top' },
  hint: { color: C.muted, fontSize: 13.5 },
  pay: { height: 50, borderRadius: 25, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  payText: { color: C.onBrand, fontWeight: '900', fontSize: 16 },
});
