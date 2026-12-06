// One IRL post (server/irl.js): who and when, the photos side by side (swipe; dots under), a heart (or double-tap a
// photo), comments (a sheet), the caption; ⋯ to report it, or delete your own.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import Animated, { ZoomIn, ZoomOut } from 'react-native-reanimated';
import { router } from 'expo-router';
import { Alert } from '../lib/alert';
import { Text, TextInput } from './Txt';
import { Avatar, Icon, haptic } from './ui';
import { Name } from './Name';
import { C, url } from '../lib/config';
import { onEvent, req } from '../lib/data';
import { staffCan } from '../lib/admin';
import { listTime } from '../lib/format';
import { t } from '../lib/i18n';

export function Comments({ post, onClose, onCount, ns = 'irl' }) {
  const [list, setList] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => { const r = await req(`${ns}:comments`, { id: post.id }); setList(r.error ? [] : r.comments); };
  if (list === null && !busy) { setBusy(true); load().finally(() => setBusy(false)); }
  const send = async () => {
    const v = text.trim();
    if (!v) return;
    setText('');
    const r = await req(`${ns}:comment`, { id: post.id, text: v });
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    haptic.light();
    setList((l) => [...(l || []), r.comment]);
    onCount?.(1);
  };
  const remove = (c) => Alert.alert(t('Delete comment?'), '', [{ text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: async () => { const r = await req(`${ns}:uncomment`, { id: post.id, commentId: c.id }); if (!r.error) { setList((l) => l.filter((x) => x.id !== c.id)); onCount?.(-1); } } }]);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={st.dim} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.sheet}>
        <View style={st.grab} />
        <Text style={st.sheetTitle}>{t('Comments')}</Text>
        {!list ? <ActivityIndicator color={C.muted} style={{ margin: 30 }} /> : (
          <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
            {list.length ? list.map((c) => (
              <Pressable key={c.id} onLongPress={() => (c.mine || post.mine) && remove(c)} style={st.comment}>
                <Avatar u={c.user} size={34} frame={false} />
                <View style={{ flex: 1 }}>
                  <Text style={st.cName}>{c.user?.displayName || c.user?.username} <Text style={st.cTime}>{listTime(c.at)}</Text></Text>
                  <Text style={st.cText}>{c.text}</Text>
                </View>
              </Pressable>
            )) : <Text style={st.none}>{t('No comments yet. Say something nice!')}</Text>}
          </ScrollView>
        )}
        <View style={st.inputRow}>
          <TextInput value={text} onChangeText={setText} placeholder={t('Add a comment…')} placeholderTextColor={C.faint} style={st.input} maxLength={300} keyboardAppearance={C.scheme} onSubmitEditing={send} />
          <Pressable onPress={send} hitSlop={8}><Icon name="send" size={24} color={text.trim() ? C.brand : C.faint} /></Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export default function IrlPost({ post, onGone }) {
  const { width } = useWindowDimensions();
  const [p, setP] = useState(post);
  const [at, setAt] = useState(0);
  const [heart, setHeart] = useState(false);
  const lastTap = useRef(0);
  const W = width;
  useEffect(() => onEvent('comments:count', (x) => { if (x.kind === 'irl' && x.id === p.id) setP((y) => ({ ...y, comments: Math.max(0, y.comments + x.d) })); }), [p.id]);
  const like = async (only) => {
    if (only && p.liked) return;
    haptic.light();
    setP((x) => ({ ...x, liked: !x.liked, likes: x.likes + (x.liked ? -1 : 1) }));
    const r = await req('irl:like', { id: p.id });
    if (!r.error) setP((x) => ({ ...x, liked: r.liked, likes: r.likes }));
  };
  const tap = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) { like(true); setHeart(true); setTimeout(() => setHeart(false), 700); }
    lastTap.current = now;
  };
  const menu = () => Alert.alert(t('IRL post'), '', [
    ...(p.mine ? [{ text: t('Delete'), style: 'destructive', onPress: () => remove() }]
      : [{ text: t('Report'), style: 'destructive', onPress: () => report() }, ...(staffCan('ban') || staffCan('deleteMessages') ? [{ text: t('Delete (staff)'), style: 'destructive', onPress: () => remove() }] : [])]),
    { text: t('Cancel'), style: 'cancel' },
  ]);
  const remove = () => Alert.alert(t('Delete IRL post'), t('This removes the post for everyone. It cannot be undone.'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: async () => { const r = await req('irl:delete', { id: p.id }); if (r.error) return Alert.alert('IRL', t(r.error)); haptic.success(); onGone?.(p.id); } }]);
  const report = () => Alert.alert(t('Report this post'), t("What's wrong?"), [
    ...[['inappropriate', 'Nudity or sexual'], ['harassment', 'Bullying or mean'], ['impersonation', "It's not them / someone else's photo"], ['other', 'Something else']].map(([cat, l]) => ({
      text: t(l), onPress: async () => { await req('irl:report', { id: p.id }); req('report:create', { type: 'user', userId: p.user.id, field: 'profile', category: cat, irlId: p.id, details: `IRL post ${p.id}` }); onGone?.(p.id); Alert.alert('IRL', t("Thanks. You won't see it again, and ReTidl staff will look at it.")); },
    })),
    { text: t('Cancel'), style: 'cancel' },
  ]);
  return (
    <View style={st.post}>
      <View style={st.head}>
        <Pressable onPress={() => router.push(`/user/${p.user.id}`)} style={st.who}>
          <Avatar u={p.user} size={36} frame={false} />
          <View style={{ flex: 1 }}><Name u={p.user} style={st.name} numberOfLines={1} /><Text style={st.time}>{listTime(p.at)}</Text></View>
        </Pressable>
        <Pressable onPress={menu} hitSlop={10}><Icon name="more-horiz" size={22} color={C.muted} /></Pressable>
      </View>
      <View>
        <FlatList data={p.photos} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyExtractor={(x, i) => x + i}
          onMomentumScrollEnd={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / W))}
          renderItem={({ item }) => <Pressable onPress={tap}><Image source={{ uri: url(item) }} style={{ width: W, height: W * 1.25, backgroundColor: C.bg1 }} contentFit="cover" transition={150} /></Pressable>} />
        {heart ? <Animated.View entering={ZoomIn.springify().damping(8)} exiting={ZoomOut} pointerEvents="none" style={st.bigHeart}><Icon name="favorite" size={96} color="#fff" /></Animated.View> : null}
        {p.photos.length > 1 ? <View style={st.count}><Text style={st.countText}>{at + 1}/{p.photos.length}</Text></View> : null}
      </View>
      <View style={st.actions}>
        <Pressable onPress={() => like(false)} hitSlop={8} style={st.act}><Icon name={p.liked ? 'favorite' : 'favorite-border'} size={27} color={p.liked ? '#ff3b5c' : C.strong} />{p.likes ? <Text style={st.actN}>{p.likes}</Text> : null}</Pressable>
        <Pressable onPress={() => router.push({ pathname: '/comments', params: { id: p.id, kind: 'irl', owner: p.user.id } })} hitSlop={8} style={st.act}><Icon name="chat-bubble-outline" size={25} color={C.strong} />{p.comments ? <Text style={st.actN}>{p.comments}</Text> : null}</Pressable>
        <View style={{ flex: 1 }} />
        {p.photos.length > 1 ? <View style={st.dots}>{p.photos.map((_, i) => <View key={i} style={[st.dot, i === at && st.dotOn]} />)}</View> : null}
      </View>
      {p.caption ? <Text style={st.caption}><Text style={st.capName}>{p.user.displayName || p.user.username} </Text>{p.caption}</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  post: { marginBottom: 18 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { color: C.strong, fontSize: 15, fontWeight: '800' },
  time: { color: C.muted, fontSize: 12 },
  bigHeart: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  count: { position: 'absolute', top: 12, right: 12, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.55)' },
  countText: { color: '#fff', fontWeight: '800', fontSize: 12.5 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 12, paddingTop: 10 },
  act: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  actN: { color: C.strong, fontWeight: '800', fontSize: 15 },
  dots: { flexDirection: 'row', gap: 4, position: 'absolute', left: 0, right: 0, justifyContent: 'center', top: 20 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.faint },
  dotOn: { backgroundColor: C.brand },
  caption: { color: C.text, fontSize: 15, lineHeight: 21, paddingHorizontal: 12, paddingTop: 8 },
  capName: { color: C.strong, fontWeight: '800' },
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { backgroundColor: C.bg1, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingBottom: 24 },
  grab: { width: 40, height: 5, borderRadius: 3, backgroundColor: C.bg2, alignSelf: 'center', marginTop: 8 },
  sheetTitle: { color: C.strong, fontWeight: '900', fontSize: 16, textAlign: 'center', marginTop: 8 },
  comment: { flexDirection: 'row', gap: 10 },
  cName: { color: C.strong, fontWeight: '800', fontSize: 14 },
  cTime: { color: C.faint, fontWeight: '400', fontSize: 12 },
  cText: { color: C.text, fontSize: 15, lineHeight: 20 },
  none: { color: C.muted, textAlign: 'center', padding: 20 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 12, paddingHorizontal: 14, height: 46, borderRadius: 23, backgroundColor: C.bg2 },
  input: { flex: 1, color: C.strong, fontSize: 15.5 },
});
