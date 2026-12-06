// Making a poll, native (a sheet): the question, 2 to 10 answers, how long it stays open, one answer or several.
// The same poll as the web app's (server/index.js makePoll).
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Text, TextInput } from '../components/Txt';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, IOS } from '../lib/config';
import { req, S } from '../lib/data';
import { Icon, haptic } from '../components/ui';
import { t } from '../lib/i18n';

const HOURS = [[1, '1h'], [4, '4h'], [8, '8h'], [24, '24h'], [72, '3d'], [168, '1w']];

export default function Poll() {
  const { cid, edit } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  // (editing: the poll as it is; each answer keeps its id, so its votes stay)
  const [ed] = useState(() => (edit ? (S.messages[cid] || []).find((x) => x.id === edit)?.poll || null : null));
  const [question, setQuestion] = useState(ed?.question || '');
  const [options, setOptions] = useState(() => (ed ? [...ed.options.map((o) => o.text), ...(ed.options.length < 10 ? [''] : [])] : ['', '']));
  const [ids, setIds] = useState(() => (ed ? ed.options.map((o) => o.id) : []));
  const [hours, setHours] = useState(ed ? 0 : 24);
  const [multi, setMulti] = useState(!!ed?.multi);
  const [busy, setBusy] = useState(false);
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const ok = question.trim() && filled.length >= 2 && !busy;

  const send = async () => {
    if (!ok) return;
    setBusy(true);
    const r = ed
      ? await req('poll:edit', { channelId: cid, messageId: edit, question: question.trim(), options: options.map((o, i) => ({ id: ids[i] || null, text: o.trim() })).filter((o) => o.text), multi, hours: hours || null })
      : await req('message:send', { channelId: cid, content: '', poll: { question: question.trim(), options: filled, hours, multi }, nonce: String(Date.now()) });
    setBusy(false);
    if (r.error) return Alert.alert('ReTidl', r.error);
    haptic.success();
    router.back();
  };
  const setOpt = (i, v) => setOptions((l) => {
    const next = l.map((x, j) => (j === i ? v : x));
    // (typing in the last answer adds an empty one under it, up to 10)
    if (i === next.length - 1 && v && next.length < 10) next.push('');
    return next;
  });

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg2 }} behavior={IOS ? 'padding' : undefined}>
      {/* (the title sits under the buttons and lets touches through: it overlapped Cancel before) */}
      <View style={[st.top, { paddingTop: IOS ? 16 : insets.top + 10 }]}>
        <Text style={st.title} pointerEvents="none">{t(ed ? 'Edit Poll' : 'Poll')}</Text>
        <Pressable hitSlop={12} onPress={() => router.back()} style={({ pressed }) => [st.topBtn, pressed && { opacity: 0.5 }]}><Text style={st.cancel}>{t('Cancel')}</Text></Pressable>
        <Pressable hitSlop={12} onPress={send} disabled={!ok} style={({ pressed }) => [st.topBtn, st.postBtn, !ok && { opacity: 0.4 }, pressed && { opacity: 0.6 }]}><Text style={st.post}>{t(ed ? 'Save' : 'Post')}</Text></Pressable>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 30 }} keyboardShouldPersistTaps="handled">
        <Text style={st.label}>{t('Question')}</Text>
        <TextInput value={question} onChangeText={setQuestion} placeholder={t('What do you want to ask?')} placeholderTextColor={C.faint} maxLength={300} style={st.input} keyboardAppearance={C.scheme} selectionColor={C.brand} autoFocus />
        <Text style={st.label}>{t('Answers')}</Text>
        {options.map((o, i) => (
          <View key={i} style={st.optRow}>
            <TextInput value={o} onChangeText={(v) => setOpt(i, v)} placeholder={t('Answer {n}', { n: i + 1 })} placeholderTextColor={C.faint} maxLength={55} style={[st.input, { flex: 1 }]} keyboardAppearance={C.scheme} selectionColor={C.brand} />
            {options.length > 2 ? <Pressable hitSlop={8} onPress={() => { setOptions((l) => l.filter((_, j) => j !== i)); setIds((l) => l.filter((_, j) => j !== i)); }}><Icon name="remove-circle-outline" size={22} color={C.muted} /></Pressable> : null}
          </View>
        ))}
        <Text style={st.label}>{t(ed ? 'Open for, from now' : 'Open for')}</Text>
        <View style={st.chips}>
          {ed ? (
            <Pressable onPress={() => { haptic.select(); setHours(0); }} style={[st.chip, hours === 0 && st.chipOn]}>
              <Text style={[st.chipText, hours === 0 && { color: C.onBrand }]}>{t('Keep')}</Text>
            </Pressable>
          ) : null}
          {HOURS.map(([h, label]) => (
            <Pressable key={h} onPress={() => { haptic.select(); setHours(h); }} style={[st.chip, hours === h && st.chipOn]}>
              <Text style={[st.chipText, hours === h && { color: C.onBrand }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={st.switchRow}>
          <Text style={{ color: C.strong, fontSize: 16, flex: 1 }}>{t('More than one answer')}</Text>
          <Switch value={multi} onValueChange={(v) => { haptic.select(); setMulti(v); }} trackColor={{ true: C.brand }} />
        </View>
        {ed ? <Text style={{ color: C.muted, fontSize: 13, marginTop: 6 }}>{t('Answers you keep keep their votes. Removing an answer removes its votes.')}</Text> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: 26, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, zIndex: 2 },
  topBtn: { minWidth: 70, height: 36, paddingHorizontal: 12, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg1 },
  postBtn: { backgroundColor: C.brand },
  cancel: { color: C.strong, fontSize: 15.5, fontWeight: '600' },
  title: { position: 'absolute', left: 0, right: 0, bottom: 17, textAlign: 'center', color: C.strong, fontSize: 17, fontWeight: '700' },
  post: { color: C.onBrand, fontSize: 15.5, fontWeight: '700' },
  label: { color: C.muted, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.4, marginTop: 8 },
  input: { minHeight: 46, borderRadius: 12, backgroundColor: C.bg1, color: C.strong, fontSize: 16, paddingHorizontal: 14 },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: C.bg1, justifyContent: 'center' },
  chipOn: { backgroundColor: C.brand },
  chipText: { color: C.text, fontWeight: '600' },
  switchRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14 },
});
