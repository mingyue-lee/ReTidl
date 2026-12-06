// My commissions (server/art.js art:orders): the ones you ordered and the ones you make. The artist delivers (a photo
// and a note) or cancels (refund); the buyer accepts (the artist is paid 70%) or reports it as not completed.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Stack, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert } from '../lib/alert';
import { Text, TextInput } from '../components/Txt';
import { Avatar, Icon, haptic } from '../components/ui';
import { C, url } from '../lib/config';
import { onEvent, req } from '../lib/data';
import { STATUS, pickArt, sendArt } from '../lib/art';
import Stars from '../components/Stars';
import { t } from '../lib/i18n';

const nm = (u) => u?.displayName || u?.username || '';

export default function ArtOrders() {
  const insets = useSafeAreaInsets();
  const [list, setList] = useState(null);
  const [sheet, setSheet] = useState(null); // { kind: 'deliver' | 'report', o }
  const [text, setText] = useState('');
  const [pic, setPic] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { const r = await req('art:orders'); setList(r.error ? [] : r.orders); }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => onEvent('art:order', () => load()), [load]);
  const open = (kind, o) => { setText(''); setPic(null); setSheet({ kind, o }); };
  const act = async (ev, o, msg) => { const r = await req(ev, { id: o.id }); if (r.error) Alert.alert('ReTidl', t(r.error)); else { haptic.success(); if (msg) Alert.alert('ReTidl', t(msg)); } load(); };
  const cancel = (o) => Alert.alert(t('Cancel this commission?'), t('{name} gets all {n} Dalga back.', { name: nm(o.buyer), n: o.price }), [{ text: t('Back'), style: 'cancel' }, { text: t('Cancel and refund'), style: 'destructive', onPress: () => act('art:cancel', o) }]);
  const accept = (o) => Alert.alert(t('Accept the art?'), t('{name} gets paid now. This cannot be undone.', { name: nm(o.artist) }), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Accept'), onPress: () => act('art:accept', o, 'Done! Thanks for supporting an artist.') }]);
  const rate = async (o, stars) => {
    const r = await req('art:rate', { id: o.id, stars });
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    haptic.success();
    setList((l) => l.map((x) => (x.id === o.id ? r.order : x)));
  };
  const showIt = async (o) => {
    haptic.select();
    const r = await req('art:public', { id: o.id, on: !o.public });
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    setList((l) => l.map((x) => (x.id === o.id ? r.order : x)));
  };
  const submit = async () => {
    if (busy || !sheet) return;
    const { kind, o } = sheet;
    setBusy(true);
    let r;
    if (kind === 'deliver') {
      if (!pic) { setBusy(false); return Alert.alert('ReTidl', t('Add a photo of the finished art.')); }
      const up = await sendArt(pic);
      r = up.error ? up : await req('art:deliver', { id: o.id, photo: up.url, note: text });
    } else {
      if (!text.trim()) { setBusy(false); return Alert.alert('ReTidl', t('What went wrong?')); }
      r = await req('art:report', { id: o.id, reason: text });
      if (!r.error) req('report:create', { type: 'user', userId: o.artist.id, field: 'profile', category: 'other', artOrderId: o.id, details: `Art commission not completed: ${o.title}\n${text}` });
    }
    setBusy(false);
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    haptic.success();
    setSheet(null);
    Alert.alert('ReTidl', t(kind === 'deliver' ? 'Delivered!' : 'Reported. ReTidl staff will look at it.'));
    load();
  };
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ headerShown: true, title: t('My commissions'), headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false }} />
      {!list ? <ActivityIndicator style={{ marginTop: 60 }} color={C.muted} /> : (
        <FlatList
          data={list}
          keyExtractor={(o) => o.id}
          contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: insets.bottom + 30 }}
          ListEmptyComponent={<View style={{ alignItems: 'center', gap: 10, padding: 40 }}><Icon name="palette" size={48} color={C.faint} /><Text style={{ color: C.muted, textAlign: 'center' }}>{t('No commissions yet. Order one from an artist in the Art tab, or offer your own.')}</Text></View>}
          renderItem={({ item: o }) => {
            const other = o.mine === 'buyer' ? o.artist : o.buyer;
            const [label, color] = STATUS[o.status] || [o.status, C.muted];
            return (
              <View style={st.card}>
                <View style={st.head}>
                  <Avatar u={other} size={34} frame={false} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.title} numberOfLines={1}>{o.title}</Text>
                    <Text style={st.sub} numberOfLines={1}>{t(o.mine === 'buyer' ? 'from {name}' : 'for {name}', { name: nm(other) })} · {o.price} Dalga{o.mine === 'artist' ? ` · ${t('you get {n}', { n: o.get })}` : ''}</Text>
                  </View>
                  <View style={[st.pill, { backgroundColor: color + '33' }]}><Text style={[st.pillText, { color }]}>{t(label)}</Text></View>
                </View>
                <Text style={st.details}>{o.details}</Text>
                {o.delivery ? <View style={{ gap: 6 }}><Image source={{ uri: url(o.delivery.photo) }} style={st.delivery} contentFit="contain" />{o.delivery.note ? <Text style={st.details}>{o.delivery.note}</Text> : null}</View> : null}
                {o.status === 'done' && o.mine === 'buyer' ? (
                  <View style={st.rate}>
                    <Text style={st.rateText}>{o.rating ? t('Your rating') : t('Rate this commission')}</Text>
                    <Stars value={o.rating?.stars || 0} size={26} gap={4} onPick={(n) => rate(o, n)} />
                  </View>
                ) : null}
                {o.status === 'done' && o.mine === 'artist' && o.rating ? <View style={st.rate}><Text style={st.rateText}>{t('Their rating')}</Text><Stars value={o.rating.stars} size={20} />{o.rating.text ? <Text style={st.details}>“{o.rating.text}”</Text> : null}</View> : null}
                {o.status === 'done' && o.mine === 'artist' && o.delivery ? (
                  <Pressable onPress={() => showIt(o)} style={st.pubRow}>
                    <Icon name={o.public ? 'check-box' : 'check-box-outline-blank'} size={22} color={o.public ? C.brand : C.muted} />
                    <Text style={st.rateText}>{t('Show on my profile (with a watermark)')}</Text>
                  </Pressable>
                ) : null}
                {o.autoAt && o.mine === 'buyer' ? <Text style={st.sub}>{t('Accepted by itself on {date} unless you report it.', { date: new Date(o.autoAt).toLocaleDateString() })}</Text> : null}
                <View style={st.acts}>
                  {o.mine === 'artist' && o.status === 'paid' ? <><Pressable onPress={() => open('deliver', o)} style={[st.btn, st.brand]}><Text style={[st.btnText, { color: C.onBrand }]}>{t('Deliver')}</Text></Pressable><Pressable onPress={() => cancel(o)} style={st.btn}><Text style={st.btnText}>{t('Cancel and refund')}</Text></Pressable></> : null}
                  {o.mine === 'buyer' && o.status === 'delivered' ? <Pressable onPress={() => accept(o)} style={[st.btn, st.brand]}><Text style={[st.btnText, { color: C.onBrand }]}>{t('Accept')}</Text></Pressable> : null}
                  {o.mine === 'buyer' && ['paid', 'delivered'].includes(o.status) ? <Pressable onPress={() => open('report', o)} style={st.btn}><Icon name="flag" size={15} color="#ff6b6b" /><Text style={[st.btnText, { color: '#ff6b6b' }]}>{t('Not completed')}</Text></Pressable> : null}
                </View>
              </View>
            );
          }}
        />
      )}
      <Modal visible={!!sheet} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }} onPress={() => setSheet(null)} />
        {sheet ? (
          <View style={[st.sheet, { paddingBottom: insets.bottom + 16 }]}>
            <Text style={st.sheetTitle}>{sheet.kind === 'deliver' ? t('Deliver: {title}', { title: sheet.o.title }) : t('Report: not completed')}</Text>
            <Text style={st.sub}>{sheet.kind === 'deliver' ? t('Add the finished art. {name} can accept it (you get paid) or report it; with no answer you are paid after 3 days.', { name: nm(sheet.o.buyer) }) : t('The Dalga stays held while ReTidl staff look at it. They give it back to you or pay the artist.')}</Text>
            {sheet.kind === 'deliver' ? (
              <Pressable onPress={async () => { const p = await pickArt(); if (p) setPic(p); }} style={st.pick}>
                {pic ? <Image source={{ uri: pic.uri }} style={StyleSheet.absoluteFill} contentFit="contain" /> : <><Icon name="add-photo-alternate" size={34} color={C.muted} /><Text style={{ color: C.muted, fontWeight: '700' }}>{t('Choose the finished art')}</Text></>}
              </Pressable>
            ) : null}
            <TextInput value={text} onChangeText={setText} placeholder={sheet.kind === 'deliver' ? t('A note (optional)') : t('Nothing was delivered, it is not what I ordered, it was stolen art…')} placeholderTextColor={C.faint} multiline maxLength={1000} style={st.input} keyboardAppearance={C.scheme} />
            <Pressable onPress={submit} disabled={busy} style={[st.go, sheet.kind === 'report' && { backgroundColor: '#ed4245' }]}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={st.goText}>{sheet.kind === 'deliver' ? t('Deliver') : t('Report')}</Text>}
            </Pressable>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  card: { padding: 12, borderRadius: 16, backgroundColor: C.bg1, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { color: C.strong, fontWeight: '800', fontSize: 15 },
  sub: { color: C.muted, fontSize: 12.5, lineHeight: 17 },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  pillText: { fontSize: 11.5, fontWeight: '800' },
  details: { color: C.text, fontSize: 14, lineHeight: 19 },
  delivery: { width: '100%', height: 240, borderRadius: 12, backgroundColor: C.bg2 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rate: { gap: 6, padding: 10, borderRadius: 12, backgroundColor: C.bg2 },
  rateText: { color: C.strong, fontWeight: '700', fontSize: 13.5, flex: 1 },
  pubRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 12, backgroundColor: C.bg2 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: C.bg2 },
  brand: { backgroundColor: C.brand },
  btnText: { color: C.strong, fontWeight: '700', fontSize: 13.5 },
  sheet: { backgroundColor: C.bg1, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, gap: 10 },
  sheetTitle: { color: C.strong, fontWeight: '900', fontSize: 17 },
  pick: { height: 200, borderRadius: 14, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center', gap: 6, overflow: 'hidden' },
  input: { minHeight: 80, backgroundColor: C.bg2, color: C.strong, borderRadius: 12, padding: 12, fontSize: 15, textAlignVertical: 'top' },
  go: { height: 48, borderRadius: 24, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  goText: { color: '#fff', fontWeight: '900', fontSize: 16 },
});
