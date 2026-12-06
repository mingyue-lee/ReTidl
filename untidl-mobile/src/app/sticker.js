// A sticker in a chat, tapped: who made it (whoever copied it since) and where it comes from, with what you can do: save
// it to your stickers (a profile's), join its server (a server's can't be saved), and for ReTidl staff delete it
// everywhere. Server: sticker:info, sticker:save, sticker:purge. Opened with ?url= and ?name=.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Text } from '../components/Txt';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { C, url } from '../lib/config';
import { S, changed, req } from '../lib/data';
import { uname } from '../lib/format';
import { Avatar, Icon, haptic } from '../components/ui';
import { t } from '../lib/i18n';

const leaveTo = (to) => { router.back(); setTimeout(to, 320); };

export default function StickerInfo() {
  const { url: src, name } = useLocalSearchParams();
  const [x, setX] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => req('sticker:info', { url: src, name }).then(setX);
  useEffect(() => { load(); }, [src]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (sid) => { S.goServer = sid; changed(); router.navigate('/servers'); }; // eslint-disable-line react-hooks/immutability -- (when tapped)
  const save = async () => {
    setBusy(true);
    const r = await req('sticker:save', { url: src, name });
    setBusy(false);
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    haptic.success();
    S.me.stickers = r.stickers; // eslint-disable-line react-hooks/immutability -- (when tapped)
    changed();
    load();
  };
  const join = async () => {
    setBusy(true);
    const r = await req('discover:join', { serverId: x.server.id });
    setBusy(false);
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    haptic.success();
    leaveTo(() => go(x.server.id));
  };
  const purge = () => Alert.alert(t('Delete this sticker everywhere?'), t('It goes from everyone who has it and from the chats it was sent in.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Delete'), style: 'destructive', onPress: async () => { const r = await req('sticker:purge', { url: src }); if (r.error) Alert.alert('ReTidl', t(r.error)); else router.back(); } },
  ]);
  const shownName = x?.name || name;
  return (
    <View style={st.page}>
      <Image source={{ uri: url(src) }} style={st.pic} contentFit="contain" />
      {shownName ? <Text style={st.name}>:{shownName}:</Text> : null}
      {!x ? <ActivityIndicator color={C.muted} /> : (
        <>
          {x.by ? (
            <Pressable onPress={() => leaveTo(() => router.push(`/user/${x.by.id}`))} style={st.row}>
              <Avatar u={x.by} size={34} frame={false} />
              <View style={{ flex: 1 }}><Text style={st.small}>{t('Made by')}</Text><Text style={st.main} numberOfLines={1}>{uname(x.by)}</Text></View>
              <Icon name="chevron-right" size={18} color={C.faint} />
            </Pressable>
          ) : null}
          <View style={st.row}>
            <View style={st.src}><Icon name={x.official ? 'verified' : x.server ? 'dns' : 'person'} size={19} color={C.strong} /></View>
            <View style={{ flex: 1 }}>
              <Text style={st.small}>{t('Comes from')}</Text>
              <Text style={st.main} numberOfLines={1}>{x.official ? 'ReTidl' : x.server ? x.server.name : x.serverGone ? t('A server that no longer has it') : t('A profile')}</Text>
            </View>
          </View>
          {x.canSave ? <Pressable disabled={busy} onPress={save} style={({ pressed }) => [st.btn, pressed && { opacity: 0.8 }]}><Text style={st.btnText}>{t('Save to my stickers')}</Text></Pressable> : null}
          {x.clip ? <Pressable onPress={() => leaveTo(() => router.push({ pathname: '/clipview', params: { id: x.clip } }))} style={[st.btn, st.grey]}><Text style={st.btnText}>{t('Watch clip')}</Text></Pressable> : null}
          {x.mine ? <Text style={st.note}>{t('It is in your stickers.')}</Text> : null}
          {x.server && x.server.member ? <Pressable onPress={() => leaveTo(() => go(x.server.id))} style={st.btn}><Text style={st.btnText}>{t('Go to server')}</Text></Pressable> : null}
          {x.server && !x.server.member && x.server.public ? <Pressable disabled={busy} onPress={join} style={st.btn}><Text style={st.btnText}>{t('Join the server to get it')}</Text></Pressable> : null}
          {x.server && !x.server.member && !x.server.public ? <Text style={st.note}>{t('This server is private: you need an invite to get it.')}</Text> : null}
          {x.canDelete ? <Pressable onPress={purge} style={[st.btn, st.danger]}><Text style={st.btnText}>{t('Delete everywhere')}</Text></Pressable> : null}
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, padding: 18, gap: 12 },
  pic: { width: 150, height: 150, alignSelf: 'center', marginTop: 8 },
  name: { color: C.muted, textAlign: 'center', fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 10, borderRadius: 12, backgroundColor: C.bg1 },
  src: { width: 34, height: 34, borderRadius: 10, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' },
  small: { color: C.muted, fontSize: 12 },
  main: { color: C.strong, fontSize: 15.5, fontWeight: '700' },
  btn: { height: 46, borderRadius: 12, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  danger: { backgroundColor: '#da373c' },
  grey: { backgroundColor: C.bg1 },
  btnText: { color: '#fff', fontSize: 15.5, fontWeight: '800' },
  note: { color: C.muted, fontSize: 13.5, textAlign: 'center' },
});
