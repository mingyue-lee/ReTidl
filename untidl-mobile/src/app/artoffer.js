// A commission (server/art.js art:offer:save), also a type on + (components/PlusTypes): its title and price first, then
// how many days it takes and the details. ?offer (JSON): editing one (or stopping it). People pay when they order; the
// artist gets 70% once it's done.
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Alert } from '../lib/alert';
import { Text, TextInput } from '../components/Txt';
import { Icon, haptic } from '../components/ui';
import PlusTypes from '../components/PlusTypes';
import { C, SERVER } from '../lib/config';
import { req } from '../lib/data';
import { t } from '../lib/i18n';

export default function ArtOffer() {
  const p = useLocalSearchParams();
  const [offer] = useState(() => { try { return p.offer ? JSON.parse(String(p.offer)) : null; } catch { return null; } });
  const [title, setTitle] = useState(offer?.title || '');
  const [desc, setDesc] = useState(offer?.desc || '');
  const [price, setPrice] = useState(offer ? String(offer.price) : '');
  const [days, setDays] = useState(String(offer?.days || 7));
  const [busy, setBusy] = useState(false);
  const n = parseInt(price, 10) || 0;
  const save = async () => {
    if (busy) return;
    if (!title.trim()) return Alert.alert('ReTidl', t('Say what you can make.'));
    if (!n) return Alert.alert('ReTidl', t('Choose a price between 1 and 5000 Dalga.'));
    setBusy(true);
    const r = await req('art:offer:save', { id: offer?.id, title, desc, price: n, days: parseInt(days, 10) || 7 });
    setBusy(false);
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    haptic.success();
    if (p.cid) {
      // (from a chat's +: the commission goes into the chat as a card that can be ordered)
      await req('message:send', { channelId: String(p.cid), content: `${SERVER}/commission/${r.offer.id}`, nonce: String(Date.now()) });
      return router.back();
    }
    if (offer) router.back(); else router.replace({ pathname: '/art', params: { userId: r.offer.user.id } });
  };
  const stop = () => Alert.alert(t('Stop offering it?'), '', [{ text: t('Cancel'), style: 'cancel' }, { text: t('Stop'), style: 'destructive', onPress: async () => { const r = await req('art:offer:close', { id: offer.id }); if (r.error) return Alert.alert('ReTidl', t(r.error)); router.back(); } }]);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ headerShown: true, title: offer ? t('Edit commission') : t('New commission'), headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false, headerRight: () => (busy ? <ActivityIndicator color={C.brand} /> : <Pressable onPress={save} hitSlop={8}><Text style={{ color: C.brand, fontWeight: '800', fontSize: 16 }}>{offer ? t('Save') : p.cid ? t('Send') : t('Post')}</Text></Pressable>) }} />
      {!offer && !p.cid ? <PlusTypes on="commission" /> : null}
      <Text style={st.label}>{t('Title')}</Text>
      <TextInput value={title} onChangeText={(v) => setTitle(v.slice(0, 80))} placeholder={t('e.g. A drawing of your profile picture')} placeholderTextColor={C.faint} style={st.input} keyboardAppearance={C.scheme} autoFocus={!offer} />
      <Text style={st.label}>{t('Price')}</Text>
      <View style={st.priceRow}>
        <Icon name="waves" size={22} color="#2aa7e8" />
        <TextInput value={price} onChangeText={(v) => setPrice(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" placeholder="25" placeholderTextColor={C.faint} style={st.priceInput} keyboardAppearance={C.scheme} />
        <Text style={st.priceUnit}>Dalga</Text>
      </View>
      {n ? <Text style={st.hint}>{t('You get {n} Dalga for each order.', { n: Math.round(n * 7) / 10 })}</Text> : null}
      <Text style={st.label}>{t('Days to make it')}</Text>
      <TextInput value={days} onChangeText={(v) => setDays(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" style={st.input} keyboardAppearance={C.scheme} />
      <Text style={st.label}>{t('Details')}</Text>
      <TextInput value={desc} onChangeText={(v) => setDesc(v.slice(0, 600))} placeholder={t('Style, size, what is included…')} placeholderTextColor={C.faint} multiline style={[st.input, { minHeight: 100, textAlignVertical: 'top' }]} keyboardAppearance={C.scheme} />
      <Text style={st.hint}>{t('Say what you can make and the price in Dalga. People pay when they order; ReTidl holds the Dalga until you deliver and they accept it, then you get 70% (ReTidl keeps 30%).')}</Text>
      {offer ? <Pressable onPress={stop} style={st.stop}><Text style={{ color: '#ff6b6b', fontWeight: '800' }}>{t('Stop offering it')}</Text></Pressable> : null}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  hint: { color: C.muted, fontSize: 13.5, lineHeight: 19 },
  label: { color: C.strong, fontWeight: '700', marginTop: 6 },
  input: { backgroundColor: C.bg1, color: C.strong, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.bg1, borderRadius: 12, paddingHorizontal: 12 },
  priceInput: { flex: 1, color: C.strong, fontSize: 24, fontWeight: '800', paddingVertical: 10 },
  priceUnit: { color: '#2aa7e8', fontWeight: '800', fontSize: 16 },
  stop: { marginTop: 18, alignSelf: 'flex-start', paddingVertical: 8 },
});
