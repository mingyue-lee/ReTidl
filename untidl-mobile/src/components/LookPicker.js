// The first time the app opens (logged in): every App look side by side, with a picture of each, to pick one; then
// how to change it later (Android: Menü → Uygulama görünümü; iPhone: Sen → Uygulama görünümü; in the web looks:
// Sen → Ayarlar → Temalar). Recommended (and picked to start with): Native, on iPhone and Android. Under the looks, a switch for
// NonUnified UI (with Native). Shown
// once per phone (SecureStore 'untidl.lookChosen'); lib/data.js setUiMode switches the look.
import { useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Switch, View, useWindowDimensions } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Reanimated, { FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';
import { Text } from './Txt';
import { Icon, haptic } from './ui';
import { C } from '../lib/config';
import { S, changed, askNonUnified, setUiMode, useS } from '../lib/data';
import { t } from '../lib/i18n';

const LOOKS = [
  { key: 'native', name: 'Native', pic: require('../../assets/looks/native.jpg'), text: 'Fast, smooth screens made for your phone.' },
  { key: 'web', name: 'Phone web', pic: require('../../assets/looks/web.jpg'), text: 'The website made for phones, with tabs at the bottom.' },
  { key: 'browser', name: 'Full web', pic: require('../../assets/looks/browser.jpg'), text: 'Everything exactly as on the website.' },
];
const KEY = 'untidl.lookChosen';
const OFF = true; // (not asked any more: the app opens in Native; kept for if the choice comes back)
const BEST = 'native'; // (Native, recommended on iPhone and Android alike)

/** read once at start (lib/data.js boot does not know it): null = not asked yet */
let asked = null;
SecureStore.getItemAsync(KEY).then((v) => { asked = v === '1'; changed(); }).catch(() => { asked = true; });

export default function LookPicker() {
  const s = useS();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [pick, setPick] = useState(BEST);
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  // (not asked any more: the app is Native. The web looks are in Settings → Advanced → Older app looks)
  if (OFF || Platform.OS === 'web' || done || asked !== false || !s.token || !s.ready) return null;
  const card = Math.floor((width - 32 - 16) / 3);
  const finish = () => {
    haptic.success();
    asked = true;
    SecureStore.setItemAsync(KEY, '1').catch(() => {});
    setDone(true);
    if (pick !== S.uiMode) setUiMode(pick); else changed();
  };
  const ios = Platform.OS === 'ios';
  // (where it is: native, the Menu / You tab; the web looks, a button at the very top of Chats)
  const how = pick === 'native'
    ? (ios ? { tab: 'person', at: 3, tabName: t('You'), path: [t('You'), t('App look')], note: t('Tap {tab} at the bottom, then App look.', { tab: t('You') }) }
      : { tab: 'menu', at: 3, tabName: t('Menu'), path: [t('Menu'), t('App look')], note: t('Tap {tab} at the bottom, then App look.', { tab: t('Menu') }) })
    : { tab: 'person', at: 0, tabName: t('Chats'), path: [t('Chats'), t('App look')], note: t('Open Chats: the App look button is at the very top.') };
  return (
    <Reanimated.View entering={FadeIn.duration(250)} exiting={FadeOut.duration(200)} style={[StyleSheet.absoluteFill, st.wrap, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 16 }]}>
      {step === 0 ? (
        <Reanimated.View key="pick" entering={FadeInDown.duration(300)} style={{ flex: 1 }}>
          <Text style={st.h}>{t('How do you want UnTidl to look?')}</Text>
          <Text style={st.sub}>{t('Pick a look. You can change it any time.')}</Text>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
            <View style={st.row}>
              {LOOKS.map((l) => {
                const on = pick === l.key;
                return (
                  <Pressable key={l.key} onPress={() => { haptic.light(); setPick(l.key); }} style={[st.card, { width: card }, on && st.cardOn]}>
                    {l.key === BEST ? <View style={st.best}><Text style={st.bestT}>{t('Recommended')}</Text></View> : null}
                    <Image source={l.pic} style={{ width: card - 12, height: (card - 12) * 1.9, borderRadius: 10, backgroundColor: '#000' }} resizeMode="cover" />
                    <View style={st.nameRow}>
                      <View style={[st.radio, on && st.radioOn]}>{on ? <Icon name="check" size={13} color={C.onBrand} /> : null}</View>
                      <Text style={[st.name, on && { color: C.strong }]} numberOfLines={1}>{t(l.name)}</Text>
                    </View>
                    <Text style={st.desc}>{t(l.text)}</Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
          {/* NonUnified UI (the native screens only): each part in the look of the app people know for it */}
          {pick === 'native' ? (
            <Pressable onPress={() => { haptic.select(); askNonUnified(!S.nonUnified); }} style={st.nu}>
              <View style={st.nuIc}><Icon name="dashboard" size={18} color="#fff" /></View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Text style={st.nuT}>NonUnified UI</Text><Text style={st.nuTag}>{t('Not recommended')}</Text></View>
                <Text style={st.nuS}>{t('Experimental: each part looks like a different app; some things are missing or work differently')}</Text>
              </View>
              <Switch value={!!s.nonUnified} onValueChange={(v) => { haptic.select(); askNonUnified(v); }} trackColor={{ true: C.brand }} />
            </Pressable>
          ) : null}
          <Pressable onPress={() => { haptic.light(); setStep(1); }} style={({ pressed }) => [st.btn, pressed && { opacity: 0.85 }]}>
            <Text style={st.btnT}>{t('Continue')}</Text>
          </Pressable>
        </Reanimated.View>
      ) : (
        <Reanimated.View key="how" entering={FadeInDown.duration(300)} style={{ flex: 1 }}>
          <Text style={st.h}>{t('Want another look later?')}</Text>
          <Text style={st.sub}>{t('You can switch whenever you like, here:')}</Text>
          <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 18 }}>
            {/* (a little picture of the way there: the tab at the bottom, then the row) */}
            <View style={st.demo}>
              <View style={st.demoRow}>
                <View style={st.demoIcon}><Icon name="palette" size={20} color="#fff" /></View>
                <Text style={st.demoLabel}>{t('App look')}</Text>
                <Icon name="chevron-right" size={22} color={C.faint} />
              </View>
              <View style={st.demoBar}>
                {['chat', 'layers', 'play-arrow', how.tab].map((ic, i) => (
                  <View key={ic + i} style={[st.demoTab, i === how.at && st.demoTabOn]}>
                    <Icon name={ic} size={22} color={i === how.at ? C.brand : C.faint} />
                    {i === how.at ? <Text style={st.demoTabT}>{how.tabName}</Text> : null}
                  </View>
                ))}
              </View>
            </View>
            <View style={st.path}>
              {how.path.map((p, i) => (
                <View key={p} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {i ? <Icon name="chevron-right" size={18} color={C.faint} /> : null}
                  <Text style={st.pathT}>{p}</Text>
                </View>
              ))}
            </View>
            <Text style={st.note}>{how.note}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16 }}>
            <Pressable onPress={() => setStep(0)} style={({ pressed }) => [st.btn, st.btn2, { flex: 1, marginHorizontal: 0 }, pressed && { opacity: 0.85 }]}><Text style={[st.btnT, { color: C.strong }]}>{t('Back')}</Text></Pressable>
            <Pressable onPress={finish} style={({ pressed }) => [st.btn, { flex: 2, marginHorizontal: 0 }, pressed && { opacity: 0.85 }]}><Text style={st.btnT}>{t('Got it')}</Text></Pressable>
          </View>
        </Reanimated.View>
      )}
    </Reanimated.View>
  );
}

const st = StyleSheet.create({
  nu: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginBottom: 12, padding: 12, borderRadius: 14, backgroundColor: C.bg2 },
  nuIc: { width: 32, height: 32, borderRadius: 8, backgroundColor: '#0a84ff', alignItems: 'center', justifyContent: 'center' },
  nuT: { color: C.strong, fontSize: 15.5, fontWeight: '700' },
  nuS: { color: C.muted, fontSize: 12.5, marginTop: 1 },
  nuTag: { color: '#ff9f0a', fontSize: 11, fontWeight: '800', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: 'rgba(255,159,10,0.15)', overflow: 'hidden' },
  wrap: { backgroundColor: C.bg, zIndex: 50, elevation: 50 },
  h: { color: C.strong, fontSize: 26, fontWeight: '800', paddingHorizontal: 20, lineHeight: 32 },
  sub: { color: C.muted, fontSize: 15, paddingHorizontal: 20, marginTop: 6, marginBottom: 18 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  card: { padding: 6, paddingBottom: 10, borderRadius: 16, backgroundColor: C.bg2, borderWidth: 2, borderColor: 'transparent', gap: 6 },
  cardOn: { borderColor: C.brand },
  best: { position: 'absolute', top: -9, alignSelf: 'center', zIndex: 2, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, backgroundColor: C.brand },
  bestT: { color: C.onBrand, fontSize: 10.5, fontWeight: '800' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: C.faint, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: C.brand, backgroundColor: C.brand },
  name: { flex: 1, color: C.text, fontSize: 14, fontWeight: '800' },
  desc: { color: C.muted, fontSize: 11.5, lineHeight: 15 },
  btn: { height: 52, marginHorizontal: 16, borderRadius: 14, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  btn2: { backgroundColor: C.bg2 },
  btnT: { color: C.onBrand, fontSize: 16.5, fontWeight: '800' },
  demo: { borderRadius: 20, backgroundColor: C.bg2, overflow: 'hidden' },
  demoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, margin: 14, padding: 12, borderRadius: 14, backgroundColor: C.bg1, borderWidth: 2, borderColor: C.brand },
  demoIcon: { width: 34, height: 34, borderRadius: 9, backgroundColor: '#e8577d', alignItems: 'center', justifyContent: 'center' },
  demoLabel: { flex: 1, color: C.strong, fontSize: 16, fontWeight: '700' },
  demoBar: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  demoTab: { alignItems: 'center', justifyContent: 'center', minWidth: 56, height: 44, borderRadius: 22 },
  demoTabOn: { backgroundColor: 'rgba(139,92,246,0.16)', paddingHorizontal: 12, borderWidth: 2, borderColor: C.brand },
  demoTabT: { color: C.brand, fontSize: 11, fontWeight: '800' },
  path: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 6 },
  pathT: { color: C.strong, fontSize: 16, fontWeight: '800' },
  note: { color: C.muted, fontSize: 14.5, textAlign: 'center' },
});
