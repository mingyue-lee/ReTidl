// One read in UnReads (native): picture with a line down to the next one in a conversation, name, topic, time, the
// words (links and @people tappable), pictures, a quoted read, a link's card, and ♥ comment repost share.
import { useState } from 'react';
import { Linking, Pressable, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Alert } from '../lib/alert';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import PhotoModal from './PhotoModal';
import { Text } from './Txt';
import { Avatar, Icon, haptic } from './ui';
import LinkCard, { previewLink } from './LinkCard';
import { SERVER, url } from '../lib/config';
import { req } from '../lib/data';
import { useUR, usePosts, postById, like, repost, ago, num, change } from '../lib/ureads';
import { t } from '../lib/i18n';

/** the words: links open, @names go to their UnReads profile, #tags to their page */
export function Rich({ text, style, c }) {
  const parts = [];
  const re = /(https?:\/\/[^\s<]+)|@([a-z0-9_.]{2,32})|(?<![\p{L}\p{N}_&#])#([\p{L}\p{N}_]{1,40})/giu;
  let last = 0, m, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[1]) {
      const u = m[1].replace(/[).,!?:;'"]+$/, '');
      re.lastIndex = m.index + u.length;
      parts.push(<Text key={i++} style={{ color: c.blue }} onPress={() => Linking.openURL(u).catch(() => {})}>{u.replace(/^https?:\/\/(www\.)?/, '')}</Text>);
    } else if (m[3]) {
      const tag = m[3];
      parts.push(<Text key={i++} style={{ color: c.blue }} onPress={() => router.push({ pathname: '/ureads/search', params: { q: '#' + tag } })}>#{tag}</Text>);
    } else {
      const name = m[2].toLowerCase();
      parts.push(<Text key={i++} style={{ color: c.blue }} onPress={() => router.push({ pathname: '/uruser', params: { username: name } })}>@{m[2]}</Text>);
    }
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <Text style={style}>{parts}</Text>;
}

export default function ReadItem({ id, line = false, big = false, inThread = false, repostBy = null, onReply }) {
  const [viewing, setViewing] = useState(null); // (which photo is open full screen)
  usePosts();
  const c = useUR();
  const p = postById(id);
  if (!p) return null;
  if (p.gone) return <Text style={[st.gone, { color: c.muted, borderBottomColor: c.line }]}>{t('This read is unavailable.')}</Text>;
  const open = () => { if (!big) { haptic.light(); router.push({ pathname: '/urthread', params: { id: p.id } }); } };
  const user = () => router.push({ pathname: '/uruser', params: { id: p.user.id } });
  const link = !p.images?.length && !p.quote && p.text ? previewLink(p.text) : null;
  const more = () => {
    haptic.medium();
    const opts = [
      { text: t('Copy link'), onPress: () => Share.share({ message: `${SERVER}/reads/${p.id}` }) },
      p.canEdit ? { text: t('Edit'), onPress: () => router.push({ pathname: '/urcompose', params: { edit: p.id } }) } : null,
      !p.mine ? { text: t('Report'), style: 'destructive', onPress: () => report(p) } : null,
      p.canDelete ? { text: t('Delete'), style: 'destructive', onPress: () => Alert.alert(t('Delete this read?'), '', [{ text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: async () => { const r = await req('reads:delete', { id: p.id }); if (!r.error) change(p.id, { gone: true }); } }]) } : null,
      { text: t('Cancel'), style: 'cancel' },
    ].filter(Boolean);
    Alert.alert('', '', opts);
  };
  const doRepost = () => {
    haptic.light();
    if (p.mine) return router.push({ pathname: '/urcompose', params: { quote: p.id } });
    Alert.alert('', '', [
      { text: p.reposted ? t('Remove repost') : t('Repost'), style: p.reposted ? 'destructive' : 'default', onPress: () => repost(p) },
      { text: t('Quote'), onPress: () => router.push({ pathname: '/urcompose', params: { quote: p.id } }) },
      { text: t('Cancel'), style: 'cancel' },
    ]);
  };
  const comment = () => { haptic.light(); if (inThread) return onReply ? onReply(p) : router.push({ pathname: '/urcompose', params: { parent: p.id } }); open(); };
  return (
    <Pressable onPress={open} style={({ pressed }) => [st.row, { borderBottomColor: line ? 'transparent' : c.line }, pressed && !big && { backgroundColor: c.bg2 }]}>
      {repostBy ? <View style={st.repostBy}><Icon name="repeat" size={14} color={c.muted} /><Text style={[st.small, { color: c.muted, fontWeight: '600' }]}>{t('{name} reposted', { name: repostBy.username })}</Text></View> : null}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ alignItems: 'center' }}>
          <Pressable onPress={user}><Avatar u={p.user} size={36} /></Pressable>
          {line ? <View style={[st.line, { backgroundColor: c.line }]} /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={st.head}>
            <Text style={[st.name, { color: c.text }]} numberOfLines={1} onPress={user}>{p.user.username}</Text>
            {p.user.badges?.includes('verified') ? <Icon name="verified" size={14} color={c.blue} /> : null}
            {p.tag ? <Text style={[st.small, { color: c.muted }]} numberOfLines={1} onPress={() => router.push({ pathname: '/ureads/search', params: { q: p.tag } })}>›  {p.tag}</Text> : null}
            <Text style={[st.small, { color: c.muted }]}>{ago(p.at)}{p.edited ? ` · ${t('edited')}` : ''}</Text>
            <Pressable onPress={more} hitSlop={10} style={{ marginLeft: 'auto' }}><Icon name="more-horiz" size={20} color={c.text} /></Pressable>
          </View>
          {p.parentUser && !inThread ? <Text style={[st.small, { color: c.muted }]}>{t('Replying to')} <Text style={{ color: c.blue }}>@{p.parentUser.username}</Text></Text> : null}
          {p.text ? <Rich text={p.text} c={c} style={[st.text, { color: c.text }, big && { fontSize: 16.5 }]} /> : null}
          {p.images?.length ? <Pics list={p.images} c={c} onOpen={(i) => { haptic.light(); setViewing(i); }} /> : null}
          {p.quote ? <Quote q={p.quote} c={c} /> : null}
          {link ? <LinkCard url={link} width={290} /> : null}
          <View style={st.acts}>
            <Act icon={p.liked ? 'favorite' : 'favorite-border'} color={p.liked ? c.like : c.text} n={p.likes} onPress={() => { haptic.light(); like(p); }} />
            <Act icon="chat-bubble-outline" color={c.text} n={p.replies} onPress={comment} />
            <Act icon="repeat" color={p.reposted ? c.blue : c.text} n={p.reposts} onPress={doRepost} />
            <Act icon="send" color={c.text} onPress={() => Share.share({ message: `${p.text ? p.text.slice(0, 120) + '\n' : ''}${SERVER}/reads/${p.id}` })} />
          </View>
          {!big && (p.replies || p.likes) ? (
            <Text style={[st.small, { color: c.muted, marginTop: 2 }]} onPress={open}>
              {[p.replies ? t(p.replies === 1 ? '1 reply' : '{n} replies', { n: num(p.replies) }) : '', p.likes ? t(p.likes === 1 ? '1 like' : '{n} likes', { n: num(p.likes) }) : ''].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
        </View>
      </View>
    {viewing !== null ? <PhotoModal list={p.images} start={viewing} onClose={() => setViewing(null)} /> : null}
    </Pressable>
  );
}

/** a read's pictures, as Threads shows them: one fills the width at its own shape; several go side by side at one
 * height, swiped through, running to the right edge of the screen */
function Pics({ list, c, onOpen }) {
  const { width: W } = useWindowDimensions();
  const [shape, setShape] = useState({}); // (each picture's width / height, once loaded)
  const col = W - 16 - 36 - 12 - 16; // (the column the words are in)
  const one = list.length === 1;
  const H = one ? null : Math.min(300, Math.round(col * 0.82));
  const size = (i) => {
    const r = shape[i] || 0.8;
    if (one) { const w = col; return { width: w, height: Math.max(150, Math.min(Math.round(w / r), 460)) }; }
    return { width: Math.max(140, Math.min(Math.round(H * r), Math.round(col * 0.9))), height: H };
  };
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" scrollEnabled={!one}
      style={{ marginTop: 8, marginRight: -16, marginLeft: -64, flexGrow: 0 }} contentContainerStyle={{ gap: 6, paddingLeft: 64, paddingRight: 16 }}>
      {list.map((src, i) => (
        <Pressable key={i} onPress={() => onOpen(i)} style={({ pressed }) => pressed && { opacity: 0.85 }}>
          <Image source={{ uri: url(src) }} style={[st.pic, { borderColor: c.line }, size(i)]} contentFit="cover" transition={120}
            onLoad={(e) => { const w = e?.source?.width, h = e?.source?.height; if (w && h && !shape[i]) setShape((x) => ({ ...x, [i]: w / h })); }} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

function Act({ icon, color, n, onPress }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} style={({ pressed }) => [st.act, pressed && { opacity: 0.5 }]}>
      <Icon name={icon} size={20} color={color} />
      {n ? <Text style={[st.small, { color }]}>{num(n)}</Text> : null}
    </Pressable>
  );
}

function Quote({ q, c }) {
  if (q.gone || q.more) return <Text style={[st.quote, { borderColor: c.line, color: c.muted }]}>{q.more ? t('Quoted read') : t('This read is unavailable.')}</Text>;
  return (
    <Pressable onPress={() => router.push({ pathname: '/urthread', params: { id: q.id } })} style={[st.quote, { borderColor: c.line }]}>
      <View style={st.head}><Avatar u={q.user} size={20} /><Text style={[st.name, { color: c.text, fontSize: 13.5 }]}>{q.user.username}</Text><Text style={[st.small, { color: c.muted }]}>{ago(q.at)}</Text></View>
      {q.text ? <Text style={{ color: c.text, fontSize: 14, marginTop: 3 }} numberOfLines={6}>{q.text}</Text> : null}
      {q.images?.[0] ? <Image source={{ uri: url(q.images[0]) }} style={{ height: 140, borderRadius: 8, marginTop: 6 }} contentFit="cover" /> : null}
    </Pressable>
  );
}

function report(p) {
  const why = [t('Spam'), t('Bullying or harassment'), t('Hate speech'), t('Nudity or sexual content'), t('Violence or dangerous things'), t('Something else')];
  Alert.alert(t('Report'), t('Why are you reporting this read? The ReTidl team will look at it.'), [
    ...why.map((x) => ({ text: x, onPress: async () => { const r = await req('reads:report', { id: p.id, reason: x }); Alert.alert(r.error ? t(r.error) : t('Thanks. The ReTidl team will look at it.')); } })),
    { text: t('Cancel'), style: 'cancel' },
  ]);
}

const st = StyleSheet.create({
  row: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  repostBy: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 18, marginBottom: 6 },
  line: { flex: 1, width: 2, borderRadius: 1, marginTop: 6, marginBottom: -12, minHeight: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontWeight: '700', fontSize: 15, flexShrink: 1 },
  small: { fontSize: 13.5 },
  text: { fontSize: 15, lineHeight: 21, marginTop: 1 },
  pic: { width: 200, height: 250, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  quote: { marginTop: 8, padding: 10, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  acts: { flexDirection: 'row', gap: 6, marginTop: 6, marginLeft: -8 },
  act: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 34 },
  gone: { padding: 16, fontSize: 14, borderBottomWidth: StyleSheet.hairlineWidth },
});
