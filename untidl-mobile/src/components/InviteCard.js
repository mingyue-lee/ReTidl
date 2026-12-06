// A server invite link in a chat (untidl.com/invite/CODE), as the web app shows it: "You've been invited to join a
// server", the server's icon, name, online and member counts, and Join (or Joined: go to it). invite:resolve, then
// server:join; the Servers tab opens on it (S.goServer).
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Text } from './Txt';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { C, url } from '../lib/config';
import { S, changed, req } from '../lib/data';
import { haptic } from './ui';
import { t } from '../lib/i18n';

export const INVITE_RE = /\/invite\/([A-Za-z0-9-]{3,32})\b/;

export default function InviteCard({ code }) {
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { req('invite:resolve', { code }).then(setR); }, [code]);
  if (!r) return <View style={[st.card, { alignItems: 'center', justifyContent: 'center', height: 110 }]}><ActivityIndicator color={C.muted} /></View>;
  const s = r.server;
  const go = (id) => { S.goServer = id; changed(); router.navigate('/servers'); };
  const join = async () => {
    if (r.member) return go(s.id);
    setBusy(true);
    const x = await req('server:join', { code });
    setBusy(false);
    if (x.error) return Alert.alert('ReTidl', t(x.error));
    haptic.success();
    setR({ ...r, member: true });
    go(s.id);
  };
  return (
    <View style={st.card}>
      <Text style={st.head}>{t(s ? "You've been invited to join a server" : 'This invite is not valid any more')}</Text>
      {s ? (
        <View style={st.row}>
          <View style={st.icon}>{s.icon ? <Image source={{ uri: url(s.icon) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Text style={st.initials}>{(s.name || '?').slice(0, 2)}</Text>}</View>
          <View style={{ flex: 1 }}>
            <Text style={st.name} numberOfLines={1}>{s.name}</Text>
            <View style={st.counts}>
              <View style={[st.dot, { backgroundColor: C.green }]} /><Text style={st.count}>{t('{n} Online', { n: s.onlineCount })}</Text>
              <View style={[st.dot, { backgroundColor: C.faint }]} /><Text style={st.count}>{t('{n} Members', { n: s.memberCount })}</Text>
            </View>
          </View>
          <Pressable onPress={join} disabled={busy} style={({ pressed }) => [st.join, r.member && st.joined, (pressed || busy) && { opacity: 0.7 }]}>
            {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={st.joinText}>{t(r.member ? 'Joined' : 'Join')}</Text>}
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  card: { width: 280, padding: 12, gap: 10, borderRadius: 14, backgroundColor: C.bg2, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.1)', marginTop: 4 },
  head: { color: C.muted, fontSize: 12, fontWeight: '800', textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  icon: { width: 50, height: 50, borderRadius: 16, overflow: 'hidden', backgroundColor: C.bg1, alignItems: 'center', justifyContent: 'center' },
  initials: { color: C.strong, fontWeight: '800', fontSize: 16 },
  name: { color: C.strong, fontSize: 16, fontWeight: '800' },
  counts: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  count: { color: C.muted, fontSize: 12.5, marginRight: 4 },
  join: { paddingHorizontal: 16, height: 38, borderRadius: 10, backgroundColor: '#248046', justifyContent: 'center' },
  joined: { backgroundColor: C.bg1 },
  joinText: { color: '#fff', fontWeight: '800', fontSize: 14 },
});
