// Sharing a clip, as the web app's share window (public/js/clips.js sharePicker): "Add to your story" on top, a
// search, your groups and friends each with a Send button (it says Sent once it went, as a DM with the link), then
// the link to copy; under it Download (if its creator allows) and More (the phone's own share sheet). Repost is a row
// under Add to your story.
import { useState } from 'react';
import { FlatList, Linking, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import * as Clipboard from 'expo-clipboard';
import { Text, TextInput } from './Txt';
import { C, SERVER } from '../lib/config';
import { S, req, sortedDMs } from '../lib/data';
import { channelTitle, uname } from '../lib/format';
import { Avatar, Icon, SearchBox, Sheet, haptic } from './ui';
import { t } from '../lib/i18n';

/** a round button in the bottom row (story, repost, copy, download, more, options) */
function Round({ icon, label, onPress, color = C.bg1, on }) {
  return (
    <Pressable onPress={() => { haptic.light(); onPress(); }} style={({ pressed }) => [st.round, pressed && { opacity: 0.7 }]}>
      <View style={[st.roundIc, { backgroundColor: color }]}><Icon name={icon} size={24} color="#fff" /></View>
      <Text style={[st.roundText, on && { color: C.green }]} numberOfLines={2}>{label}</Text>
    </Pressable>
  );
}

function Chip({ icon, label, onPress, on }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.chip, on && { backgroundColor: 'rgba(167,139,250,0.18)' }, pressed && { opacity: 0.7 }]}>
      <Icon name={icon} size={18} color={on ? C.green : C.strong} />
      <Text style={[st.chipText, on && { color: C.green }]}>{label}</Text>
    </Pressable>
  );
}

export default function ShareSheet({ clip, visible, onClose, onRepost, inline, onMenu }) {
  const [q, setQ] = useState('');
  const [sent, setSent] = useState({}); // (key -> 'sending' | 'sent')
  const [story, setStory] = useState(''); // ('' | 'adding' | 'added')
  const [copied, setCopied] = useState(false);
  const link = `${SERVER}/clip/${clip.id}`;
  const done = () => { setQ(''); setSent({}); setStory(''); setCopied(false); onClose(); };
  // your groups, then your friends by name
  const low = (v) => String(v || '').toLocaleLowerCase('tr');
  const rows = visible ? [
    ...sortedDMs().filter((c) => c.type === 'group').map((c) => ({ key: 'c' + c.id, channelId: c.id, icon: c.icon, user: null, name: channelTitle(c), sub: t('{n} Members', { n: c.recipients.length }) })),
    ...Object.entries(S.rels || {}).filter(([, r]) => r === 'friend').map(([id]) => S.users[id]).filter(Boolean).sort((a, b) => uname(a).localeCompare(uname(b)))
      .map((u) => ({ key: 'u' + u.id, userId: u.id, user: u, name: uname(u), sub: '@' + u.username })),
  ].filter((r) => !q || low(r.name).includes(low(q)) || low(r.sub).includes(low(q))) : [];
  const send = async (r) => {
    if (sent[r.key]) return;
    setSent((x) => ({ ...x, [r.key]: 'sending' }));
    let channelId = r.channelId;
    if (!channelId) {
      const d = await req('dm:open', { userId: r.userId });
      if (d.error) { setSent((x) => ({ ...x, [r.key]: '' })); return Alert.alert('ReTidl', t(d.error)); }
      channelId = d.channelId;
    }
    const x = await req('message:send', { channelId, content: link, nonce: channelId + Date.now() }); // eslint-disable-line react-hooks/purity -- (when Send is pressed, not while drawing)
    if (x.error) { setSent((s) => ({ ...s, [r.key]: '' })); return Alert.alert('ReTidl', t(x.error)); }
    haptic.success();
    setSent((s) => ({ ...s, [r.key]: 'sent' }));
  };
  const toStory = async () => {
    if (story) return;
    setStory('adding');
    const r = await req('story:post', { clipId: clip.id });
    if (r.error) { setStory(''); return Alert.alert('ReTidl', t(r.error)); }
    haptic.success();
    setStory('added');
  };
  const download = async () => {
    const r = await req('clips:download', { id: clip.id });
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    Linking.openURL(SERVER + r.url).catch(() => {});
  };

  return (
    <Sheet inline={inline} visible={visible} onClose={done} tall height={0.86} header={<Text style={st.title}>{t('Share Clip')}</Text>}>
      <View style={{ flex: 1, gap: 8 }}>
        <SearchBox value={q} onChangeText={setQ} placeholder={t('Search friends and groups')} style={{ marginHorizontal: 0 }} />
        <FlatList
          style={{ flex: 1 }}
          data={rows}
          keyExtractor={(r) => r.key}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<Text style={st.empty}>{t(q ? 'Nobody matches that.' : 'Add friends to send clips to them.')}</Text>}
          renderItem={({ item: r }) => {
            const state = sent[r.key];
            return (
              <View style={st.row}>
                <Avatar u={r.user} src={r.user ? undefined : r.icon} size={46} frame={false} />
                <View style={{ flex: 1 }}>
                  <Text style={st.name} numberOfLines={1}>{r.name}</Text>
                  <Text style={st.sub} numberOfLines={1}>{r.sub}</Text>
                </View>
                <Pressable onPress={() => send(r)} disabled={!!state} style={({ pressed }) => [st.send, state === 'sent' && st.sentBtn, pressed && { opacity: 0.7 }]}>
                  {state === 'sent' ? <Icon name="check" size={16} color={C.green} /> : null}
                  <Text style={[st.sendText, state === 'sent' && { color: C.green }]}>{t(state === 'sent' ? 'Sent' : state ? 'Sending…' : 'Send')}</Text>
                </Pressable>
              </View>
            );
          }}
        />
        {/* along the bottom: story, repost, copy, download, the phone's share, the clip's menu */}
        <View style={st.line} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.rounds} style={{ flexGrow: 0 }}>
          <Round icon={story === 'added' ? 'check' : 'add-circle-outline'} color={C.brand} label={t(story === 'added' ? 'Added to your story' : 'Add to your story')} onPress={toStory} />
          {clip.user?.id !== S.me?.id ? <Round icon="autorenew" color={clip.reposted ? C.green : C.bg1} on={clip.reposted} label={t(clip.reposted ? 'Reposted' : 'Repost')} onPress={onRepost} /> : null}
          <Round icon={copied ? 'check' : 'link'} color={copied ? C.green : C.bg1} label={t(copied ? 'Copied' : 'Copy link')} onPress={() => { Clipboard.setStringAsync(link); haptic.success(); setCopied(true); setTimeout(() => setCopied(false), 1500); }} />
          {clip.download ? <Round icon="download" label={t('Download')} onPress={() => { done(); download(); }} /> : null}
          <Round icon="ios-share" label={t('More')} onPress={() => { done(); setTimeout(() => Share.share({ message: link, url: link }).catch(() => {}), 300); }} />
          {onMenu ? <Round icon="more-horiz" label={t('Options')} onPress={() => { done(); onMenu(); }} /> : null}
        </ScrollView>
      </View>
    </Sheet>
  );
}

const st = StyleSheet.create({
  title: { color: C.strong, fontSize: 17, fontWeight: '800', textAlign: 'center', marginBottom: 10 },
  story: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: 'rgba(139,92,246,0.14)', borderWidth: 1, borderColor: 'rgba(139,92,246,0.35)' },
  repost: { backgroundColor: C.bg2, borderColor: C.line },
  reposted: { backgroundColor: 'rgba(167,139,250,0.12)', borderColor: 'rgba(167,139,250,0.4)' },
  storyIc: { width: 42, height: 42, borderRadius: 21, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  storyTitle: { color: C.strong, fontSize: 15.5, fontWeight: '800' },
  storySub: { color: C.muted, fontSize: 12.5, marginTop: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 4 },
  name: { color: C.strong, fontSize: 15.5, fontWeight: '700' },
  sub: { color: C.muted, fontSize: 13 },
  send: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 16, height: 34, borderRadius: 10, borderWidth: 1.5, borderColor: C.green },
  sentBtn: { borderColor: 'transparent', backgroundColor: 'rgba(167,139,250,0.14)' },
  sendText: { color: C.green, fontWeight: '800', fontSize: 14 },
  empty: { color: C.muted, textAlign: 'center', marginTop: 20 },
  label: { color: C.muted, fontSize: 12.5, fontWeight: '700', textTransform: 'uppercase', marginLeft: 4 },
  copyBox: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 6, paddingLeft: 12, borderRadius: 14, backgroundColor: C.bg1 },
  link: { flex: 1, color: C.text, fontSize: 14 },
  copy: { paddingHorizontal: 16, height: 36, borderRadius: 10, backgroundColor: C.brand, justifyContent: 'center' },
  copyText: { color: C.onBrand, fontWeight: '800' },
  chips: { flexDirection: 'row', gap: 8 },
  line: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.1)', marginHorizontal: -4 },
  rounds: { gap: 6, paddingTop: 4, paddingHorizontal: 2 },
  round: { width: 72, alignItems: 'center', gap: 6 },
  roundIc: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  roundText: { color: C.text, fontSize: 11.5, fontWeight: '600', textAlign: 'center' },
  chip: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 42, borderRadius: 12, backgroundColor: C.bg1 },
  chipText: { color: C.strong, fontWeight: '700', fontSize: 14 },
});
