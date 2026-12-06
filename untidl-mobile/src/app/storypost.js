// A new story, native: the phone's photo library opens at once (cropped to the phone's shape), the photo shows full
// screen, and "Your story" shares it (server story:post, as the web editor does). For text, stickers, songs and
// videos the web editor is one tap away ("More").
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Text } from '../components/Txt';
import { Stack, router } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { askPhotos } from '../lib/photos';
import { S, req } from '../lib/data';
import { Avatar, Icon, haptic } from '../components/ui';
import { openPage } from '../lib/nav';
import { t } from '../lib/i18n';

export default function StoryPost() {
  const insets = useSafeAreaInsets();
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const pick = async (first = false) => {
    if (!(await askPhotos())) { if (first) router.back(); return; }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [9, 16], quality: 0.7, base64: true, preferredAssetRepresentationMode: 'compatible' });
    if (r.canceled || !r.assets?.[0]?.base64) { if (first) router.back(); return; }
    setPhoto(r.assets[0]);
  };
  useEffect(() => { pick(true); }, []); // eslint-disable-line react-hooks/set-state-in-effect -- (the library opens at once; the choice comes back later)
  const share = async () => {
    if (!photo || busy) return;
    setBusy(true);
    const mime = photo.mimeType && /png|webp/.test(photo.mimeType) ? photo.mimeType : 'image/jpeg';
    const r = await req('story:post', { image: `data:${mime};base64,${photo.base64}` });
    setBusy(false);
    if (r.error) return Alert.alert('ReTidl', r.error);
    haptic.success();
    router.back();
  };
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Stack.Screen options={{ headerShown: false }} />
      {photo ? <Image source={{ uri: photo.uri }} style={[StyleSheet.absoluteFill, { borderRadius: 14, marginTop: insets.top }]} contentFit="cover" /> : <ActivityIndicator color="#fff" style={{ flex: 1 }} />}
      <View style={[st.top, { top: insets.top + 10 }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={st.round}><Icon name="close" size={22} color="#fff" /></Pressable>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable onPress={() => pick()} hitSlop={10} style={st.round}><Icon name="photo-library" size={20} color="#fff" /></Pressable>
          <Pressable onPress={() => { router.back(); setTimeout(() => openPage('story-new'), 250); }} hitSlop={10} style={st.round}><Icon name="more-horiz" size={22} color="#fff" /></Pressable>
        </View>
      </View>
      {photo ? (
        <View style={[st.bottom, { paddingBottom: insets.bottom + 14 }]}>
          <Pressable onPress={share} disabled={busy} style={({ pressed }) => [st.share, (pressed || busy) && { opacity: 0.7 }]}>
            {busy ? <ActivityIndicator color="#000" /> : <><Avatar u={S.me} size={26} frame={false} /><Text style={st.shareText}>{t('Your story')}</Text></>}
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  top: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', justifyContent: 'space-between' },
  round: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'flex-end', paddingHorizontal: 16 },
  share: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, paddingLeft: 8, paddingRight: 18, borderRadius: 23, backgroundColor: '#fff' },
  shareText: { color: '#000', fontWeight: '700', fontSize: 15.5 },
});
