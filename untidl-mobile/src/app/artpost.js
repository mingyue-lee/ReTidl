// Posting your art (server/art.js art:post): one picture and a caption; it shows on your profile ("Your Art") and in Art.
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Stack, router } from 'expo-router';
import { Alert } from '../lib/alert';
import { Text, TextInput } from '../components/Txt';
import { Icon, haptic } from '../components/ui';
import { C } from '../lib/config';
import { req } from '../lib/data';
import { pickArt, sendArt } from '../lib/art';
import PlusTypes from '../components/PlusTypes';
import { t } from '../lib/i18n';

export default function ArtPost() {
  const [pic, setPic] = useState(null);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const post = async () => {
    if (busy) return;
    if (!pic) return Alert.alert('ReTidl', t('Choose a picture of your art.'));
    setBusy(true);
    const up = await sendArt(pic);
    const r = up.error ? up : await req('art:post', { photo: up.url, caption: caption.trim() });
    setBusy(false);
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    haptic.success();
    router.replace('/art');
  };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ headerShown: true, title: t('Post your art'), headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false, headerRight: () => (busy ? <ActivityIndicator color={C.brand} /> : <Pressable onPress={post} hitSlop={8}><Text style={{ color: C.brand, fontWeight: '800', fontSize: 16 }}>{t('Post')}</Text></Pressable>) }} />
      <PlusTypes on="art" />
      <Text style={st.hint}>{t('Only art you made yourself. Everyone on ReTidl can see it on your profile and in the Art tab.')}</Text>
      <Pressable onPress={async () => { const p = await pickArt(); if (p) setPic(p); }} style={st.pick}>
        {pic ? <Image source={{ uri: pic.uri }} style={StyleSheet.absoluteFill} contentFit="contain" /> : <View style={{ alignItems: 'center', gap: 8 }}><Icon name="add-photo-alternate" size={40} color={C.muted} /><Text style={{ color: C.muted, fontWeight: '700' }}>{t('Choose a picture')}</Text></View>}
      </Pressable>
      <TextInput value={caption} onChangeText={(v) => setCaption(v.slice(0, 300))} placeholder={t('Say something about it (optional)')} placeholderTextColor={C.faint} multiline style={st.input} keyboardAppearance={C.scheme} />
    </ScrollView>
  );
}

const st = StyleSheet.create({
  hint: { color: C.muted, fontSize: 14, lineHeight: 20 },
  pick: { height: 320, borderRadius: 16, backgroundColor: C.bg1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  input: { minHeight: 90, backgroundColor: C.bg1, color: C.strong, borderRadius: 14, padding: 12, fontSize: 16, textAlignVertical: 'top' },
});
