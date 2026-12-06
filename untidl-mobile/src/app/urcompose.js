// Writing a read in UnReads (native): up to 500 characters, up to 4 pictures (library or camera), a topic; or a reply
// (parent), a quote, or editing one of yours (edit, the first 15 minutes). Laid out as a phone app's composer: your
// picture with a line down the side, your name and the topic, the words, the pictures, then the tools; the footer with
// who can answer and Post sits on the keyboard.
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Text, TextInput } from '../components/Txt';
import { Avatar, Icon, haptic } from '../components/ui';
import { askCamera, askPhotos } from '../lib/photos';
import { fireEvent, req, useS } from '../lib/data';
import { change, keep, num, postById, useUR } from '../lib/ureads';
import { url } from '../lib/config';
import { t } from '../lib/i18n';

const MAX = 500;

/** how much of the 500 is used: a small ring that fills, red past the end */
function Ring({ n, c }) {
  const left = MAX - n;
  if (n < MAX - 100) return null;
  return (
    <View style={[st.ring, { borderColor: left < 0 ? c.like : left < 20 ? '#ffb020' : c.muted }]}>
      <Text style={{ color: left < 0 ? c.like : c.muted, fontSize: 11, fontWeight: '700' }}>{left}</Text>
    </View>
  );
}

export default function Compose() {
  const { parent, quote, edit } = useLocalSearchParams();
  const s = useS();
  const c = useUR();
  const ins = useSafeAreaInsets();
  const par = parent ? postById(String(parent)) : null;
  const quo = quote ? postById(String(quote)) : null;
  const ed = edit ? postById(String(edit)) : null;
  const [text, setText] = useState(ed?.text || '');
  const [tag, setTag] = useState('');
  const [pics, setPics] = useState([]); // [{ uri, data }]
  const [busy, setBusy] = useState(false);
  const n = [...text].length;
  const can = !busy && n <= MAX && !!(text.trim() || pics.length);
  const close = () => {
    if ((text.trim() && text !== ed?.text) || pics.length) {
      return Alert.alert(t('Discard this read?'), '', [{ text: t('Keep writing'), style: 'cancel' }, { text: t('Discard'), style: 'destructive', onPress: () => router.back() }]);
    }
    router.back();
  };
  const addAssets = (assets) => setPics((was) => [...was, ...(assets || []).filter((a) => a.base64).map((a) => ({ uri: a.uri, data: `data:${a.mimeType || 'image/jpeg'};base64,${a.base64}` }))].slice(0, 4));
  const library = async () => {
    if (!(await askPhotos())) return;
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.5, base64: true, allowsMultipleSelection: true, selectionLimit: 4 - pics.length, preferredAssetRepresentationMode: 'compatible' });
    if (!r.canceled) addAssets(r.assets);
  };
  const camera = async () => {
    if (!(await askCamera())) return;
    const r = await ImagePicker.launchCameraAsync({ quality: 0.5, base64: true });
    if (!r.canceled) addAssets(r.assets);
  };
  // a new read without a topic: the popular topics first ("This read could be more popular…"), Continue or Skip
  const [ask, setAsk] = useState(null); // { topics, pick }
  const send = async (withTag) => {
    if (!can) return;
    let useTag = typeof withTag === 'string' ? withTag : tag;
    if (typeof withTag !== 'string' && !ed && !par && !tag.trim()) {
      setBusy(true);
      const x = await Promise.race([req('reads:topics'), new Promise((ok) => setTimeout(() => ok({ topics: [] }), 4000))]);
      setBusy(false);
      if (x.topics?.length) { haptic.light(); return setAsk({ topics: x.topics, pick: null }); }
      useTag = '';
    }
    setAsk(null);
    setBusy(true);
    const r = ed ? await req('reads:edit', { id: ed.id, text }) : await req('reads:post', { text, tag: useTag, images: pics.map((p) => p.data), parent: par?.id, quote: quo?.id });
    setBusy(false);
    if (r.error) return Alert.alert(t(r.error));
    haptic.success();
    keep(r.post);
    if (par) change(par.id, { replies: (par.replies || 0) + 1 });
    fireEvent('ur:posted', r.post);
    router.back();
  };
  const title = t(ed ? 'Edit read' : par ? 'Reply' : 'New read');
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* (a full-screen sheet: the safe area is ours to keep, under the notch / island) */}
      <View style={[st.bar, { paddingTop: ins.top + 6, borderBottomColor: c.line }]}>
        <Pressable onPress={close} hitSlop={12} style={st.side}><Text style={{ color: c.text, fontSize: 16 }}>{t('Cancel')}</Text></Pressable>
        <Text style={{ color: c.text, fontWeight: '700', fontSize: 16.5 }}>{title}</Text>
        <View style={st.side} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 14, paddingBottom: 24 }}>
        {par ? (
          <View style={st.row}>
            <View style={st.left}>
              <Avatar u={par.user} size={36} />
              <View style={[st.line, { backgroundColor: c.line }]} />
            </View>
            <View style={{ flex: 1, paddingBottom: 14 }}>
              <Text style={[st.name, { color: c.text }]}>{par.user.username}</Text>
              {par.text ? <Text style={{ color: c.text, fontSize: 15, lineHeight: 21 }} numberOfLines={6}>{par.text}</Text> : null}
              {par.images?.[0] ? <Image source={{ uri: url(par.images[0]) }} style={st.parPic} contentFit="cover" /> : null}
            </View>
          </View>
        ) : null}
        <View style={st.row}>
          <View style={st.left}>
            {s.me ? <Avatar u={s.me} size={36} /> : null}
            <View style={[st.line, { backgroundColor: c.line }]} />
            {s.me ? <View style={{ opacity: 0.45 }}><Avatar u={s.me} size={18} frame={false} /></View> : null}
          </View>
          <View style={{ flex: 1, paddingRight: 16 }}>
            <View style={st.who}>
              <Text style={[st.name, { color: c.text }]}>{s.me?.username}</Text>
              {!par && !ed ? (
                <View style={st.topic}>
                  <Text style={{ color: c.muted, fontSize: 15 }}>›</Text>
                  <TextInput value={tag} onChangeText={setTag} placeholder={t('Add a topic')} placeholderTextColor={c.muted} maxLength={50} style={[st.topicIn, { color: c.text }]} />
                </View>
              ) : null}
            </View>
            <TextInput
              value={text} onChangeText={setText} autoFocus multiline scrollEnabled={false}
              placeholder={par ? t('Reply to {name}…', { name: par.user.username }) : t("What's new?")} placeholderTextColor={c.muted}
              style={[st.input, { color: c.text }]}
            />
            {pics.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginTop: 10 }}>
                {pics.map((p, i) => (
                  <View key={i}>
                    <Image source={{ uri: p.uri }} style={[st.pic, pics.length === 1 && { width: 230, height: 290 }]} contentFit="cover" />
                    <Pressable onPress={() => setPics((was) => was.filter((_, j) => j !== i))} hitSlop={8} style={st.rm}><Icon name="close" size={15} color="#fff" /></Pressable>
                  </View>
                ))}
              </ScrollView>
            ) : null}
            {quo ? (
              <View style={[st.quote, { borderColor: c.line }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Avatar u={quo.user} size={20} frame={false} /><Text style={[st.name, { color: c.text, fontSize: 14 }]}>{quo.user.username}</Text></View>
                {quo.text ? <Text style={{ color: c.text, marginTop: 4, fontSize: 14 }} numberOfLines={5}>{quo.text}</Text> : null}
              </View>
            ) : null}
            {!ed ? (
              <View style={st.tools}>
                <Tool icon="image" c={c} on={pics.length < 4} onPress={library} />
                <Tool icon="photo-camera" c={c} on={pics.length < 4} onPress={camera} />
                <Tool icon="tag" c={c} on={!par} onPress={() => setTag((v) => v || ' ')} />
              </View>
            ) : null}
          </View>
        </View>
      </ScrollView>
      <View style={[st.foot, { paddingBottom: Math.max(ins.bottom, 10) + 4, borderTopColor: c.line, backgroundColor: c.bg }]}>
        <Text style={{ color: c.muted, flex: 1, fontSize: 13.5 }} numberOfLines={1}>{ed ? t('Reads can be edited for 15 minutes.') : par ? '' : t('Anyone on ReTidl can see and reply')}</Text>
        <Ring n={n} c={c} />
        <Pressable onPress={() => send()} disabled={!can} style={({ pressed }) => [st.post, { backgroundColor: c.dark, opacity: can ? (pressed ? 0.8 : 1) : 0.35 }]}>
          <Text style={{ color: c.darkText, fontWeight: '700', fontSize: 15 }}>{t(ed ? 'Save' : 'Post')}</Text>
        </Pressable>
      </View>
      <Modal visible={!!ask} transparent animationType="fade" onRequestClose={() => setAsk(null)}>
        <Pressable style={st.tpBack} onPress={() => setAsk(null)}>
          <Pressable style={[st.tp, { backgroundColor: c.bg, borderColor: c.line }]} onPress={() => {}}>
            <View style={[st.tpIc, { backgroundColor: c.bg2 }]}><Text style={{ color: c.text, fontSize: 28, fontWeight: '800' }}>#</Text></View>
            <Text style={[st.tpH, { color: c.text }]}>{t('Add a topic?')}</Text>
            <Text style={[st.tpP, { color: c.muted }]}>{t('This read could be more popular if it was attached to a topic.')}</Text>
            <ScrollView style={{ alignSelf: 'stretch', maxHeight: 300 }} contentContainerStyle={{ gap: 6 }}>
              {(ask?.topics || []).map((x) => {
                const on = ask?.pick === x.tag;
                return (
                  <Pressable key={x.tag} onPress={() => { haptic.select(); setAsk((a) => ({ ...a, pick: x.tag })); }} style={[st.tpItem, { borderColor: on ? c.text : c.line }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: c.text, fontWeight: '700', fontSize: 15.5 }}>{x.tag}</Text>
                      <Text style={{ color: c.muted, fontSize: 13 }}>{t(x.users === 1 ? '1 person posts here' : '{n} people post here', { n: num(x.users) })}</Text>
                    </View>
                    <View style={[st.tpCheck, { borderColor: on ? c.text : c.line, backgroundColor: on ? c.text : 'transparent' }]}>{on ? <Icon name="check" size={14} color={c.bg} /> : null}</View>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Pressable disabled={!ask?.pick || busy} onPress={() => send(ask.pick)} style={[st.tpGo, { backgroundColor: c.dark, opacity: ask?.pick && !busy ? 1 : 0.4 }]}>
              <Text style={{ color: c.darkText, fontWeight: '800', fontSize: 16 }}>{t('Continue')}</Text>
            </Pressable>
            <Pressable disabled={busy} onPress={() => send('')} hitSlop={8} style={{ paddingVertical: 10 }}>
              <Text style={{ color: c.muted, fontWeight: '600', fontSize: 15 }}>{t('Skip')}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function Tool({ icon, c, on, onPress }) {
  return (
    <Pressable onPress={on ? onPress : undefined} hitSlop={8} style={({ pressed }) => [st.tool, { opacity: on ? (pressed ? 0.5 : 1) : 0.3 }]}>
      <Icon name={icon} size={22} color={c.muted} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  tpBack: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  tp: { width: '100%', maxWidth: 400, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 18, paddingTop: 22, paddingBottom: 8, alignItems: 'center' },
  tpIc: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  tpH: { fontSize: 20, fontWeight: '800', marginTop: 12 },
  tpP: { fontSize: 15, textAlign: 'center', marginTop: 4, marginBottom: 14, lineHeight: 20 },
  tpItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, borderWidth: 1 },
  tpCheck: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tpGo: { alignSelf: 'stretch', height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  side: { minWidth: 64 },
  row: { flexDirection: 'row' },
  left: { width: 68, alignItems: 'center' },
  line: { width: 2, flex: 1, minHeight: 18, borderRadius: 1, marginVertical: 6 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontWeight: '700', fontSize: 15 },
  topic: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  topicIn: { flex: 1, fontSize: 15, padding: 0 },
  input: { fontSize: 16, lineHeight: 22, minHeight: 44, padding: 0, marginTop: 3, textAlignVertical: 'top' },
  parPic: { width: 120, height: 150, borderRadius: 10, marginTop: 8 },
  pic: { width: 150, height: 200, borderRadius: 12 },
  rm: { position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center' },
  quote: { marginTop: 10, padding: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14 },
  tools: { flexDirection: 'row', gap: 18, marginTop: 14 },
  tool: { paddingVertical: 2 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  post: { borderRadius: 20, paddingHorizontal: 20, paddingVertical: 10, minWidth: 74, alignItems: 'center' },
  ring: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
