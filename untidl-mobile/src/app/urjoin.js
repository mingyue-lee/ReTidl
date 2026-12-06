// Joining UnReads (native), as on the web: "Log in with ReTidl ID" (your username and password, or just carry on as
// the account you're logged in with), your profile (bio, link, Import from ReTidl), the people you follow on ReTidl to
// follow here, how UnReads works, Join. With ?edit=1: only the profile, to change it.
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Alert } from '../lib/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Text } from '../components/Txt';
import { Avatar, Icon, haptic } from '../components/ui';
import URLogo from '../components/URLogo';
import { SERVER } from '../lib/config';
import { req, useS } from '../lib/data';
import { UR, loadMe, useUR, leaveUnreads } from '../lib/ureads';
import { t } from '../lib/i18n';

export default function Join() {
  const { edit } = useLocalSearchParams();
  const s = useS();
  const c = useUR();
  const ins = useSafeAreaInsets();
  const [step, setStep] = useState(edit ? 'profile' : 'login');
  const [login, setLogin] = useState(s.me?.username || '');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [bio, setBio] = useState(UR.me?.profile?.bio || '');
  const [link, setLink] = useState(UR.me?.profile?.link || '');
  const [people, setPeople] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (step === 'follow' && !people) req('reads:suggest').then((r) => setPeople(r.users || [])); }, [step, people]);
  // (not joining now: out of UnReads altogether, or its Home would ask again)
  const leave = () => { router.back(); if (!edit) setTimeout(leaveUnreads, 60); };

  const doLogin = async () => {
    if (!login.trim() || !pw) return setErr(t('Write your username and password.'));
    setBusy(true);
    const r = await req('reads:login', { login, password: pw });
    setBusy(false);
    if (r.error) { setPw(''); return setErr(t(r.error)); }
    if (!r.me) return Alert.alert(t('Use another ReTidl account'), t('Log in to that account in ReTidl first (Menu → your profile → switch accounts), then open UnReads again.'));
    setErr('');
    setStep('profile');
  };
  const saveProfile = async () => {
    setBusy(true);
    const r = await req('reads:profile:save', { bio, link });
    setBusy(false);
    if (r.error) return Alert.alert(t(r.error));
    await loadMe();
    router.back();
  };
  const join = async () => {
    setBusy(true);
    const r = await req('reads:join', { bio, link, follow: [...picked] });
    setBusy(false);
    if (r.error) return Alert.alert(t(r.error));
    haptic.success();
    await loadMe();
    router.back();
  };

  const head = (next, onNext) => (
    <View style={[st.head, { paddingTop: ins.top + 6 }]}>
      <Pressable onPress={() => (step === 'login' || (edit && step === 'profile') ? leave() : setStep(step === 'how' ? 'follow' : step === 'follow' ? 'profile' : 'login'))} hitSlop={10} style={st.row}>
        <Icon name="arrow-back-ios-new" size={18} color={c.text} /><Text style={{ color: c.text, fontSize: 16 }}>{t('Back')}</Text>
      </Pressable>
      {next ? <Pressable onPress={onNext} hitSlop={10} style={st.row}><Text style={{ color: c.text, fontSize: 16 }}>{next}</Text><Icon name="arrow-forward-ios" size={16} color={c.text} /></Pressable> : null}
    </View>
  );
  const big = (title, onPress, dark = true, icon = null) => (
    <Pressable onPress={onPress} disabled={busy} style={({ pressed }) => [st.big, dark ? { backgroundColor: c.dark } : { borderWidth: 1, borderColor: c.line }, (pressed || busy) && { opacity: 0.7 }]}>
      {busy && dark ? <ActivityIndicator color={c.darkText} /> : <>{icon ? <Icon name={icon} size={20} color={dark ? c.darkText : c.text} /> : null}<Text style={{ color: dark ? c.darkText : c.text, fontWeight: '700', fontSize: 16 }}>{title}</Text></>}
    </Pressable>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {step === 'login' ? (
        <ScrollView contentContainerStyle={[st.center, { paddingTop: ins.top + 30 }]} keyboardShouldPersistTaps="handled">
          <URLogo size={84} color={c.text} />
          <Text style={[st.h1, { color: c.text }]}>UnReads</Text>
          <Text style={{ color: c.muted, textAlign: 'center', marginBottom: 26 }}>{t('Say it in a few words. Read what your people are saying.')}</Text>
          <Text style={{ color: c.text, fontWeight: '700', marginBottom: 10 }}>{t('Log in with ReTidl ID')}</Text>
          <TextInput value={login} onChangeText={setLogin} autoCapitalize="none" autoCorrect={false} placeholder={t('Username or email')} placeholderTextColor={c.muted} style={[st.input, { backgroundColor: c.bg2, borderColor: c.line, color: c.text }]} textContentType="username" />
          <TextInput value={pw} onChangeText={setPw} secureTextEntry placeholder={t('Password')} placeholderTextColor={c.muted} style={[st.input, { backgroundColor: c.bg2, borderColor: c.line, color: c.text }]} textContentType="password" onSubmitEditing={doLogin} returnKeyType="go" />
          {err ? <Text style={{ color: c.like, alignSelf: 'stretch', marginBottom: 6 }}>{err}</Text> : null}
          {big(t('Log in'), doLogin)}
          <View style={st.or}><View style={[st.orLine, { backgroundColor: c.line }]} /><Text style={{ color: c.muted }}>{t('or')}</Text><View style={[st.orLine, { backgroundColor: c.line }]} /></View>
          <Text style={{ color: c.muted, fontWeight: '600', marginBottom: 8, fontSize: 13 }}>{t('Already logged in on this device')}</Text>
          <Pressable onPress={() => { haptic.light(); setStep('profile'); }} style={[st.acc, { borderColor: c.line }]}>
            {s.me ? <Avatar u={s.me} size={44} /> : null}
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: '700' }}>{s.me?.displayName || s.me?.username}</Text>
              <Text style={{ color: c.muted }}>@{s.me?.username} · {t('logged in')}</Text>
            </View>
            <Icon name="chevron-right" size={22} color={c.muted} />
          </Pressable>
          <Pressable onPress={leave} style={{ marginTop: 18 }}><Text style={{ color: c.muted }}>{t('Not now')}</Text></Pressable>
        </ScrollView>
      ) : step === 'profile' ? (
        <View style={{ flex: 1 }}>
          {head(edit ? null : t('Skip'), () => setStep('follow'))}
          <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
            <Text style={[st.h2, { color: c.text }]}>{t(edit ? 'Edit profile' : 'Profile')}</Text>
            <Text style={{ color: c.muted, textAlign: 'center', marginBottom: 22 }}>{t('Customize your UnReads profile.')}</Text>
            <View style={[st.card, { borderColor: c.line }]}>
              <View style={[st.field, { borderBottomColor: c.line }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[st.label, { color: c.text }]}>{t('Name')}</Text>
                  <View style={st.row}><Icon name="lock-outline" size={14} color={c.text} /><Text style={{ color: c.text }}>{s.me?.displayName || s.me?.username} (@{s.me?.username})</Text></View>
                </View>
                {s.me ? <Avatar u={s.me} size={48} /> : null}
              </View>
              <View style={[st.field, { borderBottomColor: c.line }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[st.label, { color: c.text }]}>{t('Bio')}</Text>
                  <TextInput value={bio} onChangeText={setBio} maxLength={150} multiline placeholder={'+ ' + t('Write bio')} placeholderTextColor={c.muted} style={{ color: c.text, fontSize: 15, padding: 0 }} />
                </View>
              </View>
              <View style={[st.field, { borderBottomWidth: 0 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[st.label, { color: c.text }]}>{t('Link')}</Text>
                  <TextInput value={link} onChangeText={setLink} maxLength={120} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder={'+ ' + t('Add link')} placeholderTextColor={c.muted} style={{ color: c.text, fontSize: 15, padding: 0 }} />
                </View>
              </View>
            </View>
            <View style={{ height: 16 }} />
            {!edit ? big(t('Import from ReTidl'), () => { setBio(String(s.me?.about || '').replace(/<[@#&]?[^>]*>/g, '').trim().slice(0, 150)); haptic.success(); }, true, 'download') : null}
            <View style={{ height: 10 }} />
            {big(t(edit ? 'Save' : 'Next'), edit ? saveProfile : () => setStep('follow'), !!edit)}
            {edit ? (
              <Pressable onPress={() => Alert.alert(t('Delete UnReads profile?'), t('Your reads, replies, follows, likes and UnReads activity are deleted. This cannot be undone. Your ReTidl account, messages, clips and friends are not touched.'), [
                { text: t('Cancel'), style: 'cancel' },
                { text: t('Delete'), style: 'destructive', onPress: async () => {
                  const r = await req('reads:leave');
                  if (r.error) return Alert.alert(t(r.error));
                  haptic.success();
                  UR.me = { ...(UR.me || {}), joined: false, profile: null };
                  router.back();
                  setTimeout(leaveUnreads, 80);
                } },
              ])} style={{ marginTop: 26, alignSelf: 'center', padding: 10 }}>
                <Text style={{ color: '#e5534b', fontWeight: '700', fontSize: 15 }}>{t('Delete UnReads profile')}</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </View>
      ) : step === 'follow' ? (
        <View style={{ flex: 1 }}>
          {head(t('Next'), () => setStep('how'))}
          <Text style={[st.h2, { color: c.text, paddingHorizontal: 24 }]}>{t('Follow the same people you follow on ReTidl?')}</Text>
          {!people ? <ActivityIndicator color={c.muted} style={{ marginTop: 30 }} /> : (
            <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 120 }}>
              {!people.length ? <Text style={{ color: c.muted, textAlign: 'center', marginTop: 20 }}>{t("You don't follow anyone on ReTidl yet. You can find people on UnReads later.")}</Text> : null}
              {people.map((u) => {
                const on = picked.has(u.id);
                return (
                  <View key={u.id} style={[st.row, { paddingVertical: 8, gap: 12 }]}>
                    <Avatar u={u} size={44} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: c.text, fontWeight: '700' }}>{u.username}</Text>
                      <Text style={{ color: c.muted, fontSize: 13.5 }} numberOfLines={1}>{u.joined ? u.displayName || '' : t('Not on UnReads yet')}</Text>
                    </View>
                    <Pressable onPress={() => setPicked((was) => { const n = new Set(was); if (n.has(u.id)) n.delete(u.id); else n.add(u.id); return n; })} style={[st.fb, { borderColor: c.line }]}>
                      <Text style={{ color: on ? c.muted : c.text, fontWeight: '700' }}>{t(on ? 'Following' : 'Follow')}</Text>
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          )}
          <View style={[st.bottom, { paddingBottom: ins.bottom + 14, backgroundColor: c.bg }]}>{big(t('Follow all'), () => { setPicked(new Set((people || []).map((u) => u.id))); setStep('how'); })}</View>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          {head(null, null)}
          <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 130 }}>
            <Text style={[st.h2, { color: c.text, marginBottom: 30 }]}>{t('How UnReads works')}</Text>
            {[['forum', 'Powered by ReTidl', 'UnReads is part of ReTidl and uses your ReTidl account: your name, username and picture come from it. Change them on ReTidl and they change here too.'],
              ['people', 'Your own followers', "Who you follow on UnReads is separate from ReTidl. People you block on ReTidl can't see or answer your reads."],
              ['shield', 'Your data', 'By joining UnReads you agree to the ReTidl Terms and acknowledge the Privacy Policy. Reads are public to everyone on ReTidl.']].map(([ic, h, p]) => (
              <View key={h} style={{ flexDirection: 'row', gap: 16, marginBottom: 24 }}>
                <Icon name={ic} size={26} color={c.text} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '700', marginBottom: 4 }}>{t(h)}</Text>
                  <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20 }}>{t(p)}</Text>
                </View>
              </View>
            ))}
            <Text style={{ color: c.blue, textAlign: 'center' }} onPress={() => Linking.openURL(`${SERVER}/terms`)}>{t('ReTidl Terms')} · <Text onPress={() => Linking.openURL(`${SERVER}/privacy`)}>{t('Privacy Policy')}</Text></Text>
          </ScrollView>
          <View style={[st.bottom, { paddingBottom: ins.bottom + 14, backgroundColor: c.bg }]}>{big(t('Join UnReads'), join)}</View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  center: { alignItems: 'center', paddingHorizontal: 28, paddingBottom: 40 },
  h1: { fontSize: 34, fontWeight: '800', marginTop: 12, marginBottom: 4 },
  h2: { fontSize: 25, fontWeight: '800', textAlign: 'center', marginBottom: 6 },
  input: { alignSelf: 'stretch', height: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, fontSize: 15, marginBottom: 8 },
  big: { alignSelf: 'stretch', height: 52, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  or: { flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'stretch', marginVertical: 16 },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth },
  acc: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  card: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  field: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  label: { fontWeight: '700', marginBottom: 2 },
  fb: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 7, minWidth: 96, alignItems: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 10 },
});
