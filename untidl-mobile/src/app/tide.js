// Tide, ReTidl's subscription (components/TidePage.js): opened from the big banner on the Store tab and the menus.
import { Stack } from 'expo-router';
import { Pressable, Text as RNText, View } from 'react-native';
import TidePage from '../components/TidePage';
import { Text } from '../components/Txt';
import { useS } from '../lib/data';
import { openPage } from '../lib/nav';
import { C } from '../lib/config';
import { t } from '../lib/i18n';

/** sales paused (server/lockdown.js): the page is closed; someone with a tier can still manage or cancel it */
function Closed({ sub }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: 24, justifyContent: 'center', gap: 14 }}>
      <Text style={{ color: C.strong, fontSize: 24, fontWeight: '900', textAlign: 'center' }}>{t('Purchases are paused for now.')}</Text>
      <Text style={{ color: C.muted, fontSize: 15.5, textAlign: 'center' }}>{t('Nothing can be bought at the moment. Everything free on ReTidl keeps working.')}</Text>
      {sub?.tier ? <Pressable onPress={() => openPage('sub')} style={{ alignSelf: 'center', marginTop: 8, paddingHorizontal: 22, height: 44, borderRadius: 22, backgroundColor: C.brand, justifyContent: 'center' }}><RNText style={{ color: C.onBrand, fontWeight: '800' }}>{t('Manage')}</RNText></Pressable> : null}
    </View>
  );
}

export default function Tide() {
  const s = useS();
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: t('Tide'), headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false }} />
      {s.me?.salesPaused ? <Closed sub={s.me.sub} /> : <TidePage />}
    </>
  );
}
