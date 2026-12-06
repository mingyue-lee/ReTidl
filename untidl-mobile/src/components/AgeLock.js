// Under 13 (server/agelock.js): staff marked this account as under 13, so the app shows only this instead of its
// screens. The way back is a face scan on Didit's page (opens in the browser; Didit asks for an ID itself when the
// face is unclear). Coming back asks the server for the result, and the account opens by itself through the 'me'
// update. "In review" (Didit's console) and an old form still being checked show a waiting screen. Nothing the
// account made was deleted.
// Also the age check for everyone (me.ageGate, server/agelock.js): a date of birth under 13 or over 20 does the same scan;
// 'fix' = after it, pick the real date of birth in the range the scan showed.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Text, TextInput } from './Txt';
import { Icon, haptic } from './ui';
import { C, SERVER } from '../lib/config';
import { req, useS } from '../lib/data';
import { Alert } from '../lib/alert';
import { DialogHost } from './Dialog';
import { t } from '../lib/i18n';

export default function AgeLock() {
  const s = useS();
  const ins = useSafeAreaInsets();
  const [state, setState] = useState(null); // { check, scan, canScan, scanWhy }
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [day, setDay] = useState(''), [month, setMonth] = useState(''), [year, setYear] = useState('');
  const load = () => req('agecheck:mine').then((r) => { if (!r.error) setState(r); });
  useEffect(() => { if (s.ready && s.online) load(); }, [s.ready, s.online, s.me]); // eslint-disable-line react-hooks/exhaustive-deps
  const scan = state?.scan;
  const gate = !state?.underage ? state?.gate : null;
  const review = scan?.status === 'review';
  const pending = state?.check?.status === 'pending' || review;
  const canScan = !pending && !!state?.canScan;
  const scanNo = !pending && scan?.status === 'declined' && scan.reason;
  const scanning = useRef(false);
  // (back from the browser: ask once whether the result is in)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (a) => {
      if (a !== 'active' || !scanning.current) return;
      scanning.current = false;
      req('agecheck:scanned').then((r) => { if (!r.error) setState(r); });
    });
    return () => sub.remove();
  }, []);
  const startScan = async () => {
    haptic.light();
    setBusy(true);
    const r = await req('agecheck:scan');
    setBusy(false);
    if (r.error) return Alert.alert(t('Scan my face'), t(r.error));
    scanning.current = true;
    Linking.openURL(r.url).catch(() => { scanning.current = false; Alert.alert(t('Scan my face'), t('The face scan could not be started. Try again in a moment.')); });
  };
  const saveBirth = async () => {
    const d = +day, m = +month, y = +year;
    if (!d || !m || !(y > 1900)) return Alert.alert(t('Date of birth'), t('Please enter your date of birth.'));
    setBusy(true);
    const r = await req('agecheck:birth', { birth: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` });
    setBusy(false);
    if (r.error) return Alert.alert(t('Date of birth'), t(r.error));
    haptic.success();
    setState(r);
  };
  const diditBox = (
    <View style={st.didit}>
      {/* Secured by Didit: their logo untouched (made for light backgrounds, so on white), at their 50 px minimum, one mark-height (17 px) clear space */}
      <View style={st.diditRow}>
        <View style={st.secured}>
          <Text style={st.securedText}>{t('Secured by')}</Text>
          <Pressable onPress={() => Linking.openURL('https://didit.me').catch(() => {})} style={st.badge} accessibilityLabel="Didit"><Image source={{ uri: `${SERVER}/img/partners/didit.png` }} style={{ width: 50, height: 17.3 }} contentFit="contain" /></Pressable>
        </View>
        <View style={{ gap: 6, alignItems: 'flex-end', flexShrink: 1 }}>
          <Text style={st.link} onPress={() => Linking.openURL('https://didit.me/terms/verification-privacy-notice').catch(() => {})}>{t('Didit privacy notice')}</Text>
          <Text style={st.link} onPress={() => Linking.openURL(`${SERVER}/privacy`).catch(() => {})}>{t('UnTidl privacy policy')}</Text>
        </View>
      </View>
      <Text style={st.diditT}>{t('By scanning, you agree that Didit checks your face and UnTidl may receive the scan (biometric data) and, if asked, your ID photo to check your age.')}</Text>
    </View>
  );

  // closed after two failed age checks: a ticket to the team, and their answer
  if (state?.closed) {
    const tk = state.ticket, open = tk && tk.status !== 'closed';
    const send = async () => {
      const text = msg.trim();
      if (!text) return Alert.alert(t('Open a ticket'), t('Please describe your problem.'));
      setBusy(true);
      const x = open ? await req('ticket:reply', { id: tk.id, text }) : await req('ticket:create', { category: 'appeal', subject: t('Age check: please check my account'), text });
      setBusy(false);
      if (x.error) return Alert.alert(t('Open a ticket'), t(x.error));
      haptic.success();
      setMsg('');
      load();
    };
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <ScrollView contentContainerStyle={[st.wrap, { paddingTop: ins.top + 30, paddingBottom: ins.bottom + 24 }]} keyboardShouldPersistTaps="handled">
          <View style={[st.ic, { backgroundColor: 'rgba(242,63,67,0.15)' }]}><Icon name="lock" size={36} color="#f23f43" /></View>
          <Text style={st.h}>{t('Your account is closed')}</Text>
          <Text style={[st.p, { color: C.muted }]}>{t('The age check failed twice, so your account is closed. If you think this is a mistake, open a ticket and our team will check your account.')}</Text>
          {open ? (
            <View style={st.ticket}>
              <Text style={st.optT}>{t('Ticket #{n}', { n: tk.number })}</Text>
              <Text style={st.optS}>{tk.status === 'resolved' ? t('Answered') : t('Our team is checking your account.')}</Text>
              {tk.reply ? <Text style={st.reply}>{tk.reply}</Text> : null}
            </View>
          ) : <Text style={[st.q, { marginTop: 4 }]}>{t('Why should we open your account again?')}</Text>}
          <TextInput value={msg} onChangeText={setMsg} maxLength={2000} multiline placeholder={open ? t('Add a message to your ticket') : ''} placeholderTextColor={C.faint} style={[st.input, { minHeight: 90, textAlignVertical: 'top', alignSelf: 'stretch' }]} keyboardAppearance="dark" />
          <Pressable disabled={busy} onPress={send} style={({ pressed }) => [st.btn, (pressed || busy) && { opacity: 0.85 }]}>{busy ? <ActivityIndicator color={C.onBrand} /> : <><Icon name="send" size={18} color={C.onBrand} /><Text style={st.btnText}>{open ? t('Send') : t('Open a ticket')}</Text></>}</Pressable>
        </ScrollView>
        <DialogHost />
      </View>
    );
  }

  // the age check (not locked): the scan, or after it the real date of birth
  if (gate) {
    const fix = gate.mode === 'fix';
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <ScrollView contentContainerStyle={[st.wrap, { paddingTop: ins.top + 30, paddingBottom: ins.bottom + 24 }]} keyboardShouldPersistTaps="handled">
          <View style={st.ic}><Icon name={fix ? 'check' : 'verified-user'} size={36} color={C.brand} /></View>
          <Text style={st.h}>{fix ? t('Set your real date of birth') : t('Confirm your age')}</Text>
          <Text style={[st.p, { color: C.muted }]}>{fix ? ((gate.max ?? 120) >= 120 ? t('Your age check showed you are 13 or older. Enter your real date of birth.') : t('Your age check showed you are between 13 and 20. Enter your real date of birth.')) : gate.said === 'young' ? t('Your date of birth says you are under 13. If that is wrong, a quick face scan lets you fix it.') : t('To keep UnTidl safe for teens, accounts with a date of birth over 20 need a quick age check.')}</Text>
          {!fix && scanNo ? <View style={st.warn}><Icon name="error-outline" size={18} color="#f0b232" /><Text style={st.warnText}>{t(scan.reason)}</Text></View> : null}
          {fix ? (
            <>
              <View style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch' }}>
                <TextInput value={day} onChangeText={(v) => setDay(v.replace(/\D/g, '').slice(0, 2))} placeholder={t('Day')} placeholderTextColor={C.faint} keyboardType="number-pad" style={[st.input, { flex: 1 }]} keyboardAppearance="dark" />
                <TextInput value={month} onChangeText={(v) => setMonth(v.replace(/\D/g, '').slice(0, 2))} placeholder={t('Month')} placeholderTextColor={C.faint} keyboardType="number-pad" style={[st.input, { flex: 1 }]} keyboardAppearance="dark" />
                <TextInput value={year} onChangeText={(v) => setYear(v.replace(/\D/g, '').slice(0, 4))} placeholder={t('Year')} placeholderTextColor={C.faint} keyboardType="number-pad" style={[st.input, { flex: 1.4 }]} keyboardAppearance="dark" />
              </View>
              <Text style={[st.p, { color: C.muted, fontSize: 13 }]}>{t('You can only set it once. After that, it can only be changed with a ticket.')}</Text>
              <Pressable disabled={busy} onPress={saveBirth} style={({ pressed }) => [st.btn, (pressed || busy) && { opacity: 0.85 }]}>{busy ? <ActivityIndicator color={C.onBrand} /> : <Text style={st.btnText}>{t('Save')}</Text>}</Pressable>
            </>
          ) : (
            <>
              <Pressable disabled={busy} onPress={startScan} style={({ pressed }) => [st.opt, (pressed || busy) && { opacity: 0.85 }]}>
                <View style={st.optIc}>{busy ? <ActivityIndicator color={C.brand} /> : <Icon name="photo-camera" size={22} color={C.brand} />}</View>
                <View style={{ flex: 1 }}><Text style={st.optT}>{t('Scan my face')}</Text><Text style={st.optS}>{t('About a minute. Didit may also ask for a photo of your ID.')}{state?.triesLeft === 1 ? ` ${t('Last try.')}` : ''}</Text></View>
                <Icon name="chevron-right" size={22} color={C.muted} />
              </Pressable>
              {diditBox}
            </>
          )}
        </ScrollView>
        <DialogHost />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={[st.wrap, { paddingTop: ins.top + 30, paddingBottom: ins.bottom + 24 }]}>
        <View style={st.ic}><Icon name={pending ? 'schedule' : 'lock'} size={36} color={C.brand} /></View>
        <Text style={st.h}>{review ? t('Your face scan is being reviewed') : pending ? t('We are checking your form') : t('Your account is locked')}</Text>
        <Text style={[st.p, { color: C.muted }]}>{review ? t('Your scan needs a closer look. This takes 24–48 hours. Your account opens again by itself as soon as it is accepted.') : pending ? t('The UnTidl team will look at your date of birth and your photo soon. Your account opens again as soon as it is accepted.') : t('UnTidl is for people aged 13 and over. Our team thinks you might be younger, so your account is locked for now. Nothing you made has been deleted.')}</Text>
        {scanNo ? <View style={st.warn}><Icon name="error-outline" size={18} color="#f0b232" /><Text style={st.warnText}>{t(scan.reason)}</Text></View> : null}
        {state && !pending && !canScan && state.scanWhy ? <View style={st.warn}><Icon name="error-outline" size={18} color="#f0b232" /><Text style={st.warnText}>{t(state.scanWhy)}</Text></View> : null}
        {!state ? <ActivityIndicator color={C.muted} style={{ marginTop: 10 }} /> : null}
        {canScan ? (
          <>
            <Text style={st.q}>{t('Are you 13 or older? Get your account back:')}</Text>
            <Pressable disabled={busy} onPress={startScan} style={({ pressed }) => [st.opt, (pressed || busy) && { opacity: 0.85 }]}>
              <View style={st.optIc}>{busy ? <ActivityIndicator color={C.brand} /> : <Icon name="photo-camera" size={22} color={C.brand} />}</View>
              <View style={{ flex: 1 }}><Text style={st.optT}>{t('Scan my face')}</Text><Text style={st.optS}>{t('About a minute. Your account opens by itself. Didit may also ask for a photo of your ID.')}{state?.triesLeft === 1 ? ` ${t('Last try.')}` : ''}</Text></View>
              <Icon name="chevron-right" size={22} color={C.muted} />
            </Pressable>
            {diditBox}
          </>
        ) : null}
      </ScrollView>
      <DialogHost />
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, gap: 12 },
  ic: { width: 84, height: 84, borderRadius: 42, backgroundColor: 'rgba(139,92,246,0.16)', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  h: { color: C.strong, fontSize: 23, fontWeight: '800', textAlign: 'center' },
  p: { color: C.text, fontSize: 15, lineHeight: 21, textAlign: 'center' },
  warn: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', padding: 12, borderRadius: 12, backgroundColor: 'rgba(240,178,50,0.12)', alignSelf: 'stretch' },
  warnText: { color: '#f0b232', fontSize: 14, flex: 1 },
  q: { alignSelf: 'stretch', color: C.strong, fontSize: 15, fontWeight: '800', marginTop: 10 },
  opt: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(139,92,246,0.55)', backgroundColor: 'rgba(139,92,246,0.10)' },
  optIc: { width: 44, height: 44, borderRadius: 12, backgroundColor: 'rgba(139,92,246,0.16)', alignItems: 'center', justifyContent: 'center' },
  optT: { color: C.strong, fontSize: 16, fontWeight: '800' },
  optS: { color: C.muted, fontSize: 13, lineHeight: 17, marginTop: 2 },
  didit: { alignSelf: 'stretch', paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.22)', gap: 6 },
  diditT: { color: C.muted, fontSize: 11.5, lineHeight: 15 },
  diditRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  secured: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 },
  securedText: { color: C.muted, fontSize: 13, fontWeight: '700' },
  badge: { padding: 18, backgroundColor: '#fff', borderRadius: 10 },
  link: { textDecorationLine: 'underline', color: C.muted, fontSize: 11.5 },
  btn: { alignSelf: 'stretch', minHeight: 52, borderRadius: 14, backgroundColor: C.brand, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4, paddingHorizontal: 14 },
  btnText: { color: C.onBrand, fontSize: 16, fontWeight: '800' },
  ticket: { alignSelf: 'stretch', padding: 14, borderRadius: 14, backgroundColor: C.bg1, gap: 4 },
  reply: { color: C.text, fontSize: 14, lineHeight: 19, marginTop: 6, paddingLeft: 10, borderLeftWidth: 3, borderLeftColor: C.brand },
  input: { color: C.strong, fontSize: 16, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, backgroundColor: C.bg1 },
});
