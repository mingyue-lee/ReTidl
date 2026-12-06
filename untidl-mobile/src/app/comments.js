// A clip's comments in a sheet over the clip (three quarters of the screen; tap above it or drag it down to close), as TikTok's: how many there are and
// a close button on top; each comment with the picture, the name (with "Creator" for the clip's own), the words or a
// GIF or picture, when, Reply, and a heart with its count on the right; the pinned one first; answers folded under
// "View 3 replies". Hold one: reply, copy, pin (the clip's owner), report, delete (yours, or any on your clip).
// The sheet is this screen's own (a full-screen see-through one), so while typing it simply sits on the keyboard.
// The clip keeps playing, small, in the room above the sheet (lib/nav.js commentOpen, components/ClipItem.js).
// ?kind=irl | art: the same sheet for IRL posts and art (server/irl.js, server/art.js: words only, no likes or
// replies there); ?owner: whose post it is (they can delete any comment). Counts go back with fireEvent('comments:count').
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, FlatList, Keyboard, PanResponder, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Alert } from '../lib/alert';
import { Text, TextInput } from '../components/Txt';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, IOS, url } from '../lib/config';
import { S, fireEvent, req } from '../lib/data';
import { onKeyboard } from '../lib/keyboard';
import { listTime, uname } from '../lib/format';
import { commentOpen, openPage, setCommenting } from '../lib/nav';
import { Avatar, Icon, Sheet, StickerIcon, haptic } from '../components/ui';
import { StickerSheet } from '../components/Pickers';
import MessageText from '../components/MessageText';
import { Marks, Name } from '../components/Name';
import { t } from '../lib/i18n';
import { cachedComments } from '../lib/clipcomments';

// (the sheet's curves: iOS's own sheet feel, quick at first and soft at the end; going away, the other way round)
const OUT = Easing.bezier(0.2, 0.9, 0.1, 1);
const IN = Easing.bezier(0.5, 0, 0.9, 0.4);

const pic = (src) => (/^https?:/.test(src || '') ? src : url(src));

function Comment({ m, clipId, onReply, onHold, small, clip = true }) {
  const [liked, setLiked] = useState(m.liked);
  const [likes, setLikes] = useState(m.likes);
  const [creatorLiked, setCreatorLiked] = useState(!!m.creatorLiked);
  const [allowed, setAllowed] = useState(false); // (a filtered comment the maker let through)
  const like = () => {
    haptic.light();
    const on = !liked;
    setLiked(on);
    setLikes((n) => n + (on ? 1 : -1));
    req('clips:comment:like', { id: clipId, commentId: m.id, on }).then((r) => { if (!r.error && 'creatorLiked' in r) setCreatorLiked(!!r.creatorLiked); });
  };
  const media = m.gif?.url || m.image;
  return (
    <Pressable onLongPress={() => { haptic.medium(); onHold(m); }} delayLongPress={300} style={({ pressed }) => [st.c, small && st.small, m.tip && st.gifted, pressed && { backgroundColor: 'rgba(255,255,255,0.04)' }]}>
      <Pressable onPress={() => router.push(`/user/${m.user.id}`)}><Avatar u={m.user} size={small ? 26 : 36} frame={false} /></Pressable>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={st.nameRow}>
          <Name u={m.user} style={st.name} numberOfLines={1} />
          <Marks u={m.user} size={14} />
          {m.uploader ? <Text style={st.creator}>{t('Creator')}</Text> : null}
          {m.tip ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}><Text style={[st.creator, { color: '#8fdcff' }]}>{m.tip / 10}</Text><Icon name="waves" size={13} color="#58c7ff" /></View> : null}
          {m.pinned ? <View style={st.pinned}><Icon name="push-pin" size={11} color={C.muted} /><Text style={st.pinnedText}>{t('Pinned')}</Text></View> : null}
          {m.filtered && !allowed ? <Text style={[st.creator, { color: C.red }]}>{t('Filtered')}</Text> : null}
        </View>
        {m.text ? <MessageText text={m.text} style={st.text} /> : null}
        {/* (a photo or GIF: tap it to see it full screen; it grows out of where it is) */}
        {media ? (
          <Pressable onPress={(e) => {
            const open = (r) => router.push({ pathname: '/media', params: { uri: pic(media), w: String(m.gif?.w || ''), h: String(m.gif?.h || ''), ...(r ? { x: String(r.x), y: String(r.y), rw: String(r.w), rh: String(r.h) } : {}) } });
            const el = e.currentTarget;
            if (el?.measureInWindow) el.measureInWindow((x, y, w, h) => open({ x, y, w, h })); else open();
          }} style={({ pressed }) => pressed && { opacity: 0.85 }}>
            <Image source={{ uri: pic(media) }} style={st.media} contentFit="cover" />
          </Pressable>
        ) : null}
        {m.sticker ? <Pressable onPress={() => router.push({ pathname: '/sticker', params: { url: m.sticker.url, name: m.sticker.name || '' } })}><Image source={{ uri: url(m.sticker.url) }} style={st.sticker} contentFit="contain" /></Pressable> : null}
        <View style={st.meta}>
          <Text style={st.when}>{listTime(m.at)}</Text>
          {onReply ? <Text style={st.reply} onPress={() => onReply(m)}>{t('Reply')}</Text> : null}
          {m.canAllow && !allowed ? <Text style={st.reply} onPress={() => req('clips:comment:allow', { id: clipId, commentId: m.id }).then((r) => { if (!r.error) setAllowed(true); })}>{t('Allow')}</Text> : null}
          {creatorLiked ? <View style={st.creatorLike}><Icon name="favorite" size={12} color="#fe2c55" /><Text style={st.creatorLikeText}>{t('Liked by the UnTiddler')}</Text></View> : null}
        </View>
      </View>
      {clip ? (
        <Pressable onPress={like} hitSlop={12} style={st.heart}>
          <Icon name={liked ? 'favorite' : 'favorite-border'} size={19} color={liked ? '#fe2c55' : C.muted} />
          {likes ? <Text style={st.likes}>{likes}</Text> : null}
        </Pressable>
      ) : <View style={{ width: 8 }} />}
    </Pressable>
  );
}

/** a comment and its answers, folded until "View n replies" */
function Thread({ m, clipId, onReply, onHold, clip }) {
  const [open, setOpen] = useState(false);
  const replies = m.replies || [];
  return (
    <View>
      <Comment m={m} clipId={clipId} onReply={onReply} onHold={onHold} clip={clip} />
      {open ? replies.map((r) => <Comment key={r.id} m={r} clipId={clipId} onHold={onHold} small />) : null}
      {replies.length ? (
        <Pressable onPress={() => { haptic.select(); setOpen(!open); }} hitSlop={6} style={st.more}>
          <View style={st.moreLine} />
          <Text style={st.moreText}>{open ? t('Hide') : replies.length === 1 ? t('View 1 reply') : t('View {n} replies', { n: replies.length })}</Text>
          <Icon name="keyboard-arrow-down" size={16} color={C.muted} style={open && { transform: [{ rotate: '180deg' }] }} />
        </Pressable>
      ) : null}
    </View>
  );
}

export default function Comments() {
  const { id, kind = 'clip', owner } = useLocalSearchParams();
  const clip = kind === 'clip';
  const insets = useSafeAreaInsets();
  // (fetched while the clip played: at once)
  const [list, setList] = useState(() => (clip ? cachedComments(String(id))?.comments || null : null));
  const [count, setCount] = useState(() => (clip ? cachedComments(String(id))?.count || 0 : 0));
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [kb, setKb] = useState(0);
  const [input, setInput] = useState(null);
  const { height: H } = useWindowDimensions();
  // (the sheet slides up from below, and back down to close)
  const y = commentOpen.interpolate({ inputRange: [0, 1], outputRange: [H, 0], extrapolate: 'clamp' });
  useEffect(() => {
    commentOpen.setValue(0);
    Animated.timing(commentOpen, { toValue: 1, duration: 340, easing: OUT, useNativeDriver: true }).start();
  }, []);
  // (the clip plays on while this is in front; a moment after, as the clip's own screen must be in front again first)
  useFocusEffect(useCallback(() => {
    if (!clip) return;
    setCommenting(id);
    return () => { setTimeout(() => setCommenting(null), 60); };
  }, [id, clip]));
  const close = () => {
    Keyboard.dismiss();
    Animated.timing(commentOpen, { toValue: 0, duration: 240, easing: IN, useNativeDriver: true }).start(() => router.back());
  };
  // eslint-disable-next-line react-hooks/refs -- (the handlers run when dragged, not while drawing)
  const [drag] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_, g) => commentOpen.setValue(1 - Math.max(0, g.dy) / H),
    onPanResponderRelease: (_, g) => { if (g.dy > 110 || g.vy > 0.8) close(); else Animated.timing(commentOpen, { toValue: 1, duration: 220, easing: OUT, useNativeDriver: true }).start(); },
  }));
  // the list at its top: pulling down on it moves the sheet with the finger instead
  const atTop = useRef(true);
  // eslint-disable-next-line react-hooks/refs -- (the handlers read the ref when dragged, not while drawing)
  const [pull] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => atTop.current && g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => commentOpen.setValue(1 - Math.max(0, g.dy) / H),
    onPanResponderRelease: (_, g) => { if (g.dy > 110 || g.vy > 0.8) close(); else Animated.timing(commentOpen, { toValue: 1, duration: 220, easing: OUT, useNativeDriver: true }).start(); },
    onPanResponderTerminate: () => Animated.timing(commentOpen, { toValue: 1, duration: 220, easing: OUT, useNativeDriver: true }).start(),
  }));
  const load = () => (clip
    ? req('clips:comments', { id }).then((r) => { if (r.error) return Alert.alert('ReTidl', t(r.error)); setList(r.comments || []); setCount(r.count || 0); })
    : req(`${kind}:comments`, { id }).then((r) => { if (r.error) return Alert.alert('ReTidl', t(r.error)); const l = (r.comments || []).map((c) => ({ ...c, own: c.mine })); setList(l); setCount(l.length); }));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  // the keyboard's height: the sheet sits on it (on every phone: some Androids shrink the window, some don't; lib/keyboard.js)
  useEffect(() => onKeyboard(setKb), []);
  const send = async () => {
    const v = text.trim();
    if (!v) return;
    haptic.light();
    setText('');
    Keyboard.dismiss();
    const r = await req(clip ? 'clips:comment' : `${kind}:comment`, { id, text: v, ...(replyTo && clip ? { replyTo: replyTo.id } : {}) });
    setReplyTo(null);
    if (r.error) { Alert.alert('ReTidl', t(r.error)); setText(v); return; }
    haptic.success();
    if (!clip) fireEvent('comments:count', { kind, id, d: 1 });
    load();
  };
  const [stickers, setStickers] = useState(false);
  const sendSticker = async (x) => {
    const r = await req('clips:comment', { id, text: text.trim(), sticker: x, ...(replyTo ? { replyTo: replyTo.id } : {}) });
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    haptic.success();
    setText('');
    setReplyTo(null);
    load();
  };
  const reply = (m) => { haptic.light(); setReplyTo(m); input?.focus(); };
  const isOwner = clip ? list?.some((m) => m.canPin) : owner === S.me?.id;
  // holding a comment: its menu (drawn inside this screen: it is shown over everything)
  const [held, setHeld] = useState(null);
  const onHold = setHeld;
  const holdActions = held && !clip ? [
    held.text && { label: t('Copy'), icon: 'content-copy', onPress: () => { Clipboard.setStringAsync(held.text); haptic.success(); } },
    (held.mine || isOwner) && { label: t('Delete'), icon: 'delete', danger: true, onPress: () => req(`${kind}:uncomment`, { id, commentId: held.id }).then((r) => { if (r.error) return Alert.alert('ReTidl', t(r.error)); fireEvent('comments:count', { kind, id, d: -1 }); load(); }) },
  ].filter(Boolean) : held ? [
    !held.replyTo && { label: t('Reply'), icon: 'reply', onPress: () => reply(held) },
    held.text && { label: t('Copy'), icon: 'content-copy', onPress: () => { Clipboard.setStringAsync(held.text); haptic.success(); } },
    held.canPin && { label: held.pinned ? t('Unpin') : t('Pin'), icon: 'push-pin', onPress: () => req('clips:comment:pin', { id, commentId: held.id, on: !held.pinned }).then(load) },
    !held.own && { label: t('Report'), icon: 'flag', onPress: () => req('clips:comment:report', { id, commentId: held.id }).then((r) => Alert.alert('ReTidl', r.error ? t(r.error) : t('Thanks, we will look at it.'))) },
    (held.own || held.mine || isOwner) && { label: t('Delete'), icon: 'delete', danger: true, onPress: () => req('clips:comment:delete', { id, commentId: held.id }).then((r) => (r.error ? Alert.alert('ReTidl', t(r.error)) : load())) },
  ].filter(Boolean) : [];

  return (
    <View style={{ flex: 1 }}>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} />
      <Animated.View style={[st.sheet, { bottom: kb, height: kb ? Math.max(220, H * 0.75 - kb) : H * 0.75, transform: [{ translateY: y }] }]}>
      <View {...drag.panHandlers} style={st.top}>
        <View style={st.grab} />
        <Text style={st.title}>{count ? t('{n} comments', { n: count }) : t('Comments')}</Text>
        {!IOS && clip ? <Pressable onPress={() => { haptic.light(); Keyboard.dismiss(); openPage('dalga-tip', id); }} hitSlop={8} style={st.gift}><Icon name="waves" size={15} color="#fff" /><Text style={st.giftText}>{t('Send a gift')}</Text></Pressable> : null}
        <Pressable onPress={close} hitSlop={12} style={st.close}><Icon name="close" size={20} color={C.strong} /></Pressable>
      </View>
      {!list ? <ActivityIndicator color={C.muted} style={{ marginTop: 30 }} /> : (
        <View style={{ flex: 1 }} {...pull.panHandlers}>
        <FlatList
          style={{ flex: 1 }}
          data={list}
          keyExtractor={(m) => m.id}
          bounces={false}
          overScrollMode="never"
          scrollEventThrottle={16}
          onScroll={(e) => { atTop.current = e.nativeEvent.contentOffset.y <= 1; }}
          initialNumToRender={7}
          windowSize={7}
          renderItem={({ item }) => <Thread m={item} clipId={id} onReply={clip ? reply : undefined} onHold={onHold} clip={clip} />}
          ListEmptyComponent={(
            <View style={st.empty}>
              <Icon name="chat-bubble-outline" size={40} color={C.faint} />
              <Text style={st.emptyText}>{t('No comments yet. Be the first!')}</Text>
            </View>
          )}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 12 }}
        />
        </View>
      )}
      <View style={[st.bottom, { paddingBottom: kb ? 8 : Math.max(insets.bottom, 10) }]}>
        {replyTo ? (
          <View style={st.replyBar}>
            <Text style={st.replyText} numberOfLines={1}>{t('Replying to {name}', { name: uname(replyTo.user) })}</Text>
            <Pressable hitSlop={10} onPress={() => setReplyTo(null)}><Icon name="close" size={16} color={C.muted} /></Pressable>
          </View>
        ) : null}
        <View style={st.box}>
          <Avatar u={S.me} size={32} frame={false} />
          <TextInput ref={setInput} value={text} onChangeText={setText} placeholder={t('Add a comment…')} placeholderTextColor={C.faint} style={st.input} keyboardAppearance="dark" selectionColor={C.brand} maxLength={300} multiline />
          {clip ? <Pressable onPress={() => { haptic.light(); Keyboard.dismiss(); setStickers(true); }} hitSlop={8}><StickerIcon size={23} color={C.muted} /></Pressable> : null}
          {text.trim() ? <Pressable onPress={send} hitSlop={8} style={st.send}><Icon name="arrow-upward" size={19} color="#fff" /></Pressable> : null}
        </View>
      </View>
      </Animated.View>
      <StickerSheet inline visible={stickers} onClose={() => setStickers(false)} officialStickers={S.officialStickers} onPick={sendSticker} />
      <Sheet inline visible={!!held} onClose={() => setHeld(null)} title={held ? uname(held.user) : ''} actions={holdActions} />
    </View>
  );
}

const st = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, backgroundColor: C.bg2, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden' },
  grab: { position: 'absolute', top: 6, width: 36, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)' },
  top: { height: 52, alignItems: 'center', justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  title: { color: C.strong, fontSize: 15, fontWeight: '700' },
  close: { position: 'absolute', right: 14, top: 14, width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  sticker: { width: 110, height: 110, marginTop: 2 },
  gift: { position: 'absolute', left: 14, top: 13, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, height: 28, borderRadius: 14, backgroundColor: '#1f9be0' },
  giftText: { color: '#fff', fontSize: 12.5, fontWeight: '700' },
  gifted: { backgroundColor: 'rgba(42,167,232,0.14)', borderLeftWidth: 3, borderLeftColor: '#2aa7e8' },
  c: { flexDirection: 'row', gap: 11, paddingLeft: 14, paddingRight: 8, paddingVertical: 10 },
  small: { paddingLeft: 61, paddingVertical: 7 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { color: C.muted, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  creator: { color: '#fe2c55', fontSize: 12, fontWeight: '700' },
  pinned: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  pinnedText: { color: C.muted, fontSize: 11.5 },
  text: { color: C.strong, fontSize: 15, lineHeight: 20 },
  media: { width: 140, height: 140, borderRadius: 10, marginTop: 2, backgroundColor: C.bg1 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 1 },
  creatorLike: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  creatorLikeText: { color: C.muted, fontSize: 12, fontWeight: '600' },
  when: { color: C.faint, fontSize: 12.5 },
  reply: { color: C.muted, fontSize: 12.5, fontWeight: '700' },
  heart: { width: 40, alignItems: 'center', paddingTop: 14, gap: 1 },
  likes: { color: C.muted, fontSize: 11.5 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 61, paddingBottom: 8, marginTop: -2 },
  moreLine: { width: 22, height: StyleSheet.hairlineWidth * 2, backgroundColor: C.faint },
  moreText: { color: C.muted, fontSize: 12.5, fontWeight: '700' },
  empty: { alignItems: 'center', gap: 10, marginTop: 50 },
  emptyText: { color: C.muted, fontSize: 15 },
  bottom: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line, backgroundColor: C.bg2 },
  replyBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingTop: 8 },
  replyText: { flex: 1, color: C.muted, fontSize: 13 },
  box: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 12, paddingTop: 8 },
  input: { flex: 1, minHeight: 38, maxHeight: 100, borderRadius: 19, backgroundColor: C.bg1, color: C.strong, fontSize: 15.5, paddingHorizontal: 14, paddingTop: IOS ? 9 : 7, paddingBottom: IOS ? 9 : 7 },
  send: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' },
});
