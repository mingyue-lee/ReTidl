// A chat (DM, group or server text channel), native, laid out like WhatsApp: bubbles (mine on the right) with the time
// and ticks inside them (one tick: sent, two blue ones: read), the newest at the bottom, older ones loading as you
// scroll up, a bubble with three bouncing dots while someone types. Swiping a message right answers it; holding it
// lifts it over a dimmed chat with reactions above it and a menu under it (reply, forward, copy, edit, delete).
// The composer rides on the keyboard: + opens the attachments in place of the keyboard (photos, camera, GIF,
// sticker, poll, gift), the camera is next to the box, the send button pops in once there is something to send.
// A video call and a voice call are at the top right. New messages rise into place.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Dimensions, FlatList, Keyboard, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Alert } from '../../lib/alert';
import Reanimated, { FadeInDown, FadeIn, FadeOut, Keyframe, Easing as REasing } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
// (moves with the keyboard frame by frame, on the UI thread, in builds that have it: lib/keyboard.js)
import { KeyboardAvoidingView } from '../../lib/keyboard';
import { Text, TextInput } from '../../components/Txt';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/build/react-navigation/elements';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { C, IOS, LANG, SERVER, url } from '../../lib/config';
import { S, useS, dmOther, user, loadMessages, markRead, sendMessage, req, isDM, showCall, typingIn, tick, sortedDMs } from '../../lib/data';
import { clock, dayLabel, sameDay, statusLine, uname, channelTitle, plain, nameColor } from '../../lib/format';
import { Avatar, HeaderBtn, Icon, Sheet, StickerIcon, haptic, emojiUrl } from '../../components/ui';
import { Glass } from '../../components/Glass';
import { EMOJI, twemoji } from '../../lib/emoji';
import EmojiPicker from '../../components/EmojiPicker';
import BotBits, { OnlyYou, Used } from '../../components/BotBits';
import { GIFT_RE, GiftCard, giftWhat, lookOf } from '../../components/Gifts';
import InviteCard, { INVITE_RE } from '../../components/InviteCard';
import SystemMessage, { isSystem } from '../../components/SystemMessage';
import { can } from '../../lib/perms';
import StoryLink, { STORY_RE } from '../../components/StoryLink';
import ClipLink, { CLIP_RE } from '../../components/ClipLink';
import CommissionLink, { COMMISSION_RE } from '../../components/CommissionLink';
import ArtLink, { ART_RE } from '../../components/ArtLink';
import LinkCard, { previewLink } from '../../components/LinkCard';
import ReadCard, { READ_RE } from '../../components/ReadCard';
import { askCamera, askPhotos } from '../../lib/photos';
import ChatVideo from '../../components/ChatVideo';
import VoiceRecorder from '../../components/VoiceRecorder';
import VoiceNote from '../../components/VoiceNote';

const now = () => Date.now(); // (read when sending, not while drawing)
import { Pet, StreakChip } from '../../components/Pet';
import { Portal } from '../../components/Portal';
import MessageText, { APP_LINKS, Emoji } from '../../components/MessageText';
import { GifSheet, StickerSheet } from '../../components/Pickers';
import { sendWeb } from '../../lib/web';
import { startCall } from '../../lib/call';
import { openPage } from '../../lib/nav';
import { Marks, Name } from '../../components/Name';
import { Tag } from '../../components/ProfileBits';
import BannedCard, { BANNED_RE } from '../../components/BannedCard';
import { t } from '../../lib/i18n';

const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const GAP = 5 * 60e3;
// the icon of each of UnTidl's own pages in the # suggestions
const APP_ICONS = { sub: 'favorite', invites: 'person-add', awards: 'military-tech', contests: 'emoji-events', news: 'campaign', clips: 'smart-display', omtidl: 'shuffle', tutorials: 'menu-book', download: 'download' };
const ALBUM = 2 * 60e3; // (photos one person sends this close together show as one group, as WhatsApp's albums)

/** only photos: no words, reply, sticker, GIF or poll (those can be put in a group) */
/** is this message for you: @you, @everyone / @here (when the sender may use it), or a role you have (as the web's
 *  mentionsMe, public/js/markdown.js); a reply to one of yours is lit up too, where the message is drawn */
const mentionsMe = (m, c) => {
  if (!S.me) return false;
  const text = m.content || '';
  if (m.everyone || text.includes(`<@${S.me.id}>`) || new RegExp(`(^|\\s)@${S.me.username.replace(/\./g, '\\.')}(?![a-zA-Z0-9_.])`, 'i').test(text)) return true;
  const mine = c?.serverId ? S.servers[c.serverId]?.memberRoles?.[S.me.id] || [] : [];
  return !!m.roleMentions?.some((r) => mine.includes(r));
};
const onlyPhotos = (m) => !!m.attachments?.length && !m.content && !m.replyTo && !m.sticker && !m.gif && !m.poll && !isSystem(m);
/** the messages, with photo-only ones sent close together by the same person made into one: the last of them, with `group` */
function albums(list) {
  const out = [];
  for (const m of list) {
    const prev = out[out.length - 1];
    const ms = prev?.group || [prev];
    const tail = ms[ms.length - 1];
    if (prev && onlyPhotos(m) && onlyPhotos(tail) && tail.authorId === m.authorId && m.ts - tail.ts <= ALBUM) {
      out[out.length - 1] = { ...m, key: 'g:' + ms[0].id, group: [...ms, m] };
    } else out.push(m);
  }
  return out;
}
const MINE = C.mine;
const THEIRS = C.bg1;
const BLUE = '#53bdeb';
const spring = { useNativeDriver: true, damping: 26, stiffness: 260, mass: 0.8 }; // (settles without bouncing)

function Reactions({ m, c, flat, mine }) {
  const entries = Object.entries(m.reactions || {}).filter(([, us]) => us.length);
  if (!entries.length) return null;
  if (IM(c)) {
    // (a tapback: a round bubble on the top corner, blue when it's yours, the emoji in it; several overlap a little)
    return (
      <View pointerEvents="box-none" style={[st.tapbacks, mine ? { left: -14 } : { right: -14 }]}>
        {entries.slice(0, 3).map(([e, us], i) => {
          const me = us.includes(S.me?.id);
          const custom = /^<:[a-z0-9_]{2,32}:([a-f0-9]{40}\.[a-z]+)>$/i.exec(e);
          return (
            <Pressable key={e} onPress={() => { haptic.select(); req('reaction:toggle', { channelId: c.id, id: m.id, emoji: e }); }} style={[st.tapback, { marginLeft: i ? -10 : 0, backgroundColor: me ? IM_BLUE : imGrey(), borderColor: C.bg }]}>
              {custom ? <Image source={{ uri: emojiUrl(custom[1]) }} style={{ width: 18, height: 18 }} /> : <Emoji e={e} size={18} />}
              {us.length > 1 ? <Text style={[st.tapN, me && { color: '#fff' }]}>{us.length}</Text> : null}
            </Pressable>
          );
        })}
      </View>
    );
  }
  return (
    <View style={flat ? st.reactsFlat : st.reacts}>
      {entries.map(([e, us]) => {
        const me = us.includes(S.me?.id);
        const custom = /^<:[a-z0-9_]{2,32}:([a-f0-9]{40}\.[a-z]+)>$/i.exec(e);
        return (
          <Pressable key={e} onPress={() => { haptic.select(); req('reaction:toggle', { channelId: c.id, id: m.id, emoji: e }); }} style={[flat ? st.reactFlat : st.react, me && { borderColor: C.brand, backgroundColor: '#231140' }]}>
            {custom ? <Image source={{ uri: emojiUrl(custom[1]) }} style={{ width: flat ? 20 : 16, height: flat ? 20 : 16 }} /> : <Emoji e={e} size={flat ? 20 : 16} />}
            {flat || us.length > 1 || me ? <Text style={[st.reactN, flat && { fontSize: 14.5 }, me && { color: C.strong }]}>{us.length}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** swipe a message to the right to answer it: it follows the finger, a reply arrow appears, a tap is felt when it's far enough */
/* eslint-disable react-hooks/immutability -- (the drag's own state, changed while dragging and never drawn) */
function SwipeReply({ onReply, children }) {
  const x = useState(() => new Animated.Value(0))[0];
  const [armed] = useState(() => ({ current: false })); // (changed while dragging, never drawn)
  const pan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-9999, 16])
    .failOffsetY([-12, 12])
    .hitSlop({ left: -30 }) // (the very left edge is the screen's own swipe back)
    .onUpdate((e) => {
      const d = Math.max(0, Math.min(90, e.translationX * 0.75));
      x.setValue(d);
      const on = d >= 56;
      if (on !== armed.current) { armed.current = on; if (on) haptic.select(); }
    })
    .onFinalize(() => {
      if (armed.current) onReply();
      armed.current = false;
      Animated.spring(x, { toValue: 0, useNativeDriver: true, damping: 18, stiffness: 280 }).start();
    });
  return (
    <GestureDetector gesture={pan}>
      <View>
        <Animated.View pointerEvents="none" style={[st.swipeIc, { opacity: x.interpolate({ inputRange: [10, 56], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ scale: x.interpolate({ inputRange: [10, 56], outputRange: [0.4, 1], extrapolate: 'clamp' }) }] }]}>
          <View style={st.swipeCircle}><Icon name="reply" size={16} color={C.strong} /></View>
        </Animated.View>
        <Animated.View style={{ transform: [{ translateX: x }] }}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
}
/* eslint-enable react-hooks/immutability */

/** a poll in a message: answers as bars, tap one to vote (again: take it back) */
function PollCard({ m, c }) {
  const p = m.poll;
  const total = Object.values(p.votes || {}).reduce((n, v) => n + v.length, 0);
  const mine = Object.entries(p.votes || {}).filter(([, v]) => v.includes(S.me?.id)).map(([k]) => k);
  const ended = Date.now() >= p.endsAt; // eslint-disable-line react-hooks/purity
  const vote = (oid) => {
    if (ended) return;
    haptic.select();
    const next = p.multi ? (mine.includes(oid) ? mine.filter((x) => x !== oid) : [...mine, oid]) : mine.includes(oid) ? [] : [oid];
    req('poll:vote', { channelId: c.id, messageId: m.id, options: next });
  };
  return (
    <View style={st.poll}>
      <Text style={st.pollQ}>{p.question}</Text>
      {p.options.map((o) => {
        const n = (p.votes?.[o.id] || []).length;
        const on = mine.includes(o.id);
        return (
          <Pressable key={o.id} onPress={() => vote(o.id)} style={[st.pollOpt, on && { borderColor: C.brand }]}>
            <View style={[st.pollFill, { width: `${total ? (n / total) * 100 : 0}%` }, on && { backgroundColor: 'rgba(139,92,246,0.28)' }]} />
            <Icon name={on ? (p.multi ? 'check-box' : 'radio-button-checked') : p.multi ? 'check-box-outline-blank' : 'radio-button-unchecked'} size={18} color={on ? C.brand : C.muted} />
            <Text style={st.pollText} numberOfLines={2}>{o.text}</Text>
            {total ? <Text style={st.pollN}>{Math.round((n / total) * 100)}%</Text> : null}
          </Pressable>
        );
      })}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={st.pollFoot}>{t('{n} votes', { n: total })}{ended ? ` · ${t('Ended')}` : ''}{p.edited ? ` · ${t('edited')}` : ''}</Text>
        {!ended && m.authorId === S.me?.id ? <Pressable hitSlop={10} onPress={() => { haptic.light(); router.push({ pathname: '/poll', params: { cid: c.id, edit: m.id } }); }}><Text style={[st.pollFoot, { color: C.brand, fontWeight: '700' }]}>{t('Edit')}</Text></Pressable> : null}
      </View>
    </View>
  );
}

/** WhatsApp's ticks under my messages: a clock while it goes, one grey tick once sent, two blue ones once read */
function Ticks({ state, color = 'rgba(255,255,255,0.7)' }) {
  if (state === 'pending') return <Icon name="schedule" size={12} color={color} />;
  const c = state === 'read' ? BLUE : color;
  return (
    <View style={{ width: state === 'read' ? 17 : 12, height: 12 }}>
      <Icon name="check" size={13} color={c} style={{ position: 'absolute', left: 0, top: -0.5 }} />
      {state === 'read' ? <Icon name="check" size={13} color={c} style={{ position: 'absolute', left: 5, top: -0.5 }} /> : null}
    </View>
  );
}

/** the time (and my ticks) at the bottom right of a bubble, as in WhatsApp */
function Meta({ m, c, mine, onPhoto }) {
  const showTicks = mine && isDM(c);
  const color = onPhoto ? '#fff' : mine ? 'rgba(255,255,255,0.68)' : C.faint;
  return (
    <View style={[st.meta, onPhoto && st.metaPhoto]}>
      {m.edited ? <Text style={[st.metaText, { color }]}>{t('Edited')}</Text> : null}
      <Text style={[st.metaText, { color }]}>{clock(m.ts)}</Text>
      {showTicks ? <Ticks state={tick(c, m)} color={color} /> : null}
    </View>
  );
}

/** a sticker in a message: tapping it says who made it and where it comes from (app/sticker.js) */
const StickerPic = ({ m, onHold }) => (
  <Pressable onPress={() => { haptic.light(); router.push({ pathname: '/sticker', params: { url: m.sticker.url, name: m.sticker.name || '' } }); }} onLongPress={onHold} delayLongPress={260}>
    <Image source={{ uri: url(m.sticker.url) }} style={{ width: 150, height: 150, borderRadius: 12 }} contentFit="contain" />
  </Pressable>
);

/** the card a link in a message becomes: a gift (Accept), a server invite (Join), a story, a clip */
function cardFor(text) {
  const v = text || '';
  let m;
  if ((m = v.match(GIFT_RE))) return <GiftCard code={m[1]} />;
  if ((m = v.match(BANNED_RE))) return <BannedCard id={m[1]} />;
  if ((m = v.match(INVITE_RE))) return <InviteCard code={m[1]} />;
  if ((m = v.match(STORY_RE))) return <StoryLink id={m[1]} />;
  if ((m = v.match(CLIP_RE))) return <ClipLink id={m[1]} />;
  if ((m = v.match(COMMISSION_RE))) return <CommissionLink id={m[1]} />;
  if ((m = v.match(ART_RE))) return <ArtLink id={m[1]} />;
  if ((m = v.match(READ_RE))) return <ReadCard id={m[1]} />;
  const link = previewLink(v);
  if (link) return <LinkCard url={link} />;
  return null;
}

/**
 * Several photos (one message's, or a group sent close together) as WhatsApp shows them: small squares, two a row, at
 * most four, the last one with "+3" over it when there are more. Tapping one opens them all, from that one.
 */
function Album({ pics, m, c, mine, onPhoto, onHold, words, width = 250, im = false }) {
  const W = width, G = 3;
  const half = (W - G) / 2;
  const n = pics.length;
  const shown = pics.slice(0, 4);
  // [width, height] of each tile: two side by side; three: one wide on top; four: two by two
  const size = (i) => (n === 3 && i === 0 ? [W, half * 0.75] : [half, n === 2 ? half * 1.25 : half]);
  const tap = (i) => (e) => {
    const el = e.currentTarget;
    if (el?.measureInWindow) el.measureInWindow((x, y, w, h) => onPhoto?.(pics[i], { x, y, w, h }, pics, i));
    else onPhoto?.(pics[i], null, pics, i);
  };
  return (
    <View style={{ width: W, flexDirection: 'row', flexWrap: 'wrap', gap: G, marginBottom: words ? 4 : 0 }}>
      {shown.map((p, i) => {
        const [w, h] = size(i);
        const more = i === 3 && n > 4 ? n - 4 : 0;
        return (
          <Pressable key={i} disabled={!onPhoto} onPress={tap(i)} onLongPress={onHold} delayLongPress={260} style={{ width: w, height: h, borderRadius: im ? 16 : 12, overflow: 'hidden', backgroundColor: C.bg1 }}>
            <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} recyclingKey={p.uri} />
            {more ? <View style={st.more}><Text style={st.moreText}>+{more}</Text></View> : null}
          </Pressable>
        );
      })}
      {words || im ? null : <View style={st.metaFloat}><Meta m={m} c={c} mine={mine} onPhoto /></View>}
    </View>
  );
}

/**
 * What the message box suggests while typing, as on the web: after "@", the people in this chat (a server's members,
 * or the others in the DM / group); a message starting with "/", the commands of the bots here. Tapping one fills it in.
 */
function Suggestions({ items, onPick }) {
  if (!items.length) return null;
  return (
    <Reanimated.View entering={FadeIn.duration(150)} style={st.sugg}>
      {items.map((x, i) => (
        <Pressable key={x.key} onPress={() => { haptic.select(); onPick(x); }} style={({ pressed }) => [st.suggRow, i > 0 && st.suggLine, pressed && { backgroundColor: 'rgba(255,255,255,0.07)' }]}>
          {x.user ? <Avatar u={x.user} size={30} frame={false} />
            : x.dot ? <View style={[st.suggIc, { backgroundColor: x.dot + '33' }]}><View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: x.dot }} /></View>
              : <View style={st.suggIc}><Icon name={x.icon} size={18} color={C.muted} /></View>}
          <View style={{ flex: 1 }}>
            <Text style={st.suggName} numberOfLines={1}>{x.title}{x.usage ? <Text style={st.suggUsage}>  {x.usage}</Text> : null}</Text>
            {x.sub ? <Text style={st.suggSub} numberOfLines={1}>{x.sub}</Text> : null}
          </View>
          {x.right ? <Text style={st.suggRight} numberOfLines={1}>{x.right}</Text> : null}
        </Pressable>
      ))}
    </Reanimated.View>
  );
}

/** the first photo (or GIF / sticker) of a message, for the small picture in a reply's quote */
const firstPic = (m) => (m.attachments?.[0] ? url(m.attachments[0].url) : m.gif ? m.gif.url : m.sticker ? url(m.sticker.url) : null);

/**
 * The message a reply answers, as a small card over it: a line in its author's colour, their picture and name, a bit
 * of what they said, and their photo on the right when it had one.
 */
// (tapping a reply's quote scrolls to the message it answers: set by the chat screen that is open)
let jumpTo = null;
function Quote({ reply, c, mine, flat, onHold }) {
  const ru = user(reply.authorId);
  const color = (c.serverId && nameColor(c.serverId, ru.id)) || (mine ? '#b691f6' : C.brand);
  const pic = firstPic(reply);
  return (
    <Pressable disabled={flat} onPress={() => { haptic.light(); jumpTo?.(reply.id); }} onLongPress={onHold} delayLongPress={260} style={({ pressed }) => [st.quote, { borderLeftColor: color }, flat && st.quoteFlat, pressed && { opacity: 0.7 }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          {flat ? <Avatar u={ru} size={16} frame={false} /> : null}
          <Text style={[st.quoteName, { color }]} numberOfLines={1}>{uname(ru)}</Text>
        </View>
        <Text style={st.quoteText} numberOfLines={flat ? 1 : 2}>{plain(reply.content) || (pic ? `📷 ${t('Photo')}` : '…')}</Text>
      </View>
      {pic ? <Image source={{ uri: pic }} style={st.quotePic} contentFit="cover" /> : null}
    </Pressable>
  );
}

/** the message a reply answers, in a server's channel: a thin curved line from the picture, then one small line over the row */
function ReplyLine({ reply, c }) {
  const ru = user(reply.authorId);
  const color = nameColor(c.serverId, ru.id) || C.muted;
  return (
    <Pressable onPress={() => { haptic.light(); jumpTo?.(reply.id); }} style={({ pressed }) => [st.dReply, pressed && { opacity: 0.7 }]}>
      <View style={st.dSpine} />
      <Avatar u={ru} size={20} frame={false} />
      <Text style={st.dReplyText} numberOfLines={2}>
        <Text style={{ color, fontWeight: '700' }}>@{uname(ru)}</Text>  {plain(reply.content) || (firstPic(reply) ? `📷 ${t('Photo')}` : '…')}
      </Text>
    </Pressable>
  );
}

/** what a message shows (photos, words, a sticker, a poll): drawn in the chat and again, lifted, when it is held */
/**
 * A message in a server's channel, as Discord shows it (no bubble: DMs and groups keep theirs): a reply is a small
 * line over it (its author's picture and name, a bit of what they said), then the words, photos, a sticker, a poll,
 * a card and what a bot added, all flat on the chat's background. `lifted`: drawn in the hold menu, on a card.
 */
function Flat({ m, c, list, onPhoto, onHold, lifted }) {
  const pics = [...(m.group || [m]).flatMap((x) => (x.attachments || []).map((a) => ({ uri: url(a.url), w: a.w, h: a.h }))), ...(m.gif ? [{ uri: m.gif.url, w: m.gif.w, h: m.gif.h }] : [])];
  const reply = m.replyTo ? list.find((x) => x.id === m.replyTo) : null;
  const emojiOnly = !!m.content && m.content.length <= 200 && !pics.length && /^(\s*(<:[a-z0-9_]{2,32}:[a-f0-9]{40}\.[a-z]+>|\p{Extended_Pictographic}[\u{FE0F}\u{200D}\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}]*)\s*){1,3}$/u.test(m.content);
  const card = cardFor(m.content);
  const onlyCard = card && /^https?:\/\/\S+$/.test((m.content || '').trim());
  const gif = !!m.gif && !m.attachments?.length;
  const W = gif ? 160 : 220;
  // (a single emoji: tapping it starts Emoji Jump with it, as in DMs)
  const one = emojiOnly && (m.content.match(EMOJI) || []).length + (m.content.match(/<:[a-z0-9_]{2,32}:[a-f0-9]{40}\.[a-z]+>/gi) || []).length === 1;
  const custom = one && /<:[a-z0-9_]{2,32}:([a-f0-9]{40}\.[a-z]+)>/i.exec(m.content);
  const jumper = one ? (custom ? emojiUrl(custom[1]) : twemoji(m.content.trim())) : null;
  // (big emoji on their own, not inside another text: there the line cut their tops off)
  const big = <MessageText text={m.content} big style={{ fontSize: 46, lineHeight: 56 }} />;
  return (
    <View style={[{ gap: 4, alignItems: 'flex-start' }, m.pending && { opacity: 0.6 }, lifted && st.flatLifted]}>
      {reply && lifted ? <Quote reply={reply} c={c} flat /> : null}
      {emojiOnly ? (
        jumper ? <Pressable onPress={() => { haptic.light(); openPage('emoji-jump', jumper); }} onLongPress={onHold} delayLongPress={260} style={{ paddingTop: 2 }}>{big}</Pressable> : <View style={{ paddingTop: 2 }}>{big}</View>
      ) : m.content && !onlyCard ? (
        <Text style={{ flexShrink: 1, alignSelf: 'stretch' }}>
          <MessageText text={m.content} serverId={c.serverId} style={st.dText} />
          {m.edited ? <Text style={st.dEdited}>  ({t('edited')})</Text> : null}
        </Text>
      ) : null}
      {pics.length > 1 ? <Album pics={pics} m={m} c={c} mine={false} onPhoto={onPhoto} onHold={onHold} words width={220} /> : pics.map((p, i) => (
        <Pressable key={i} disabled={!onPhoto} onPress={(e) => { const el = e.currentTarget; if (el?.measureInWindow) el.measureInWindow((x, y, w, h) => onPhoto?.(p, { x, y, w, h })); else onPhoto?.(p); }} onLongPress={onHold} delayLongPress={260}>
          <Image source={{ uri: p.uri }} style={{ width: W, height: p.w && p.h ? Math.max(90, Math.min(gif ? 180 : 260, W * (p.h / p.w))) : W, borderRadius: 10, backgroundColor: C.bg1 }} contentFit="cover" transition={150} />
        </Pressable>
      ))}
      {m.video ? <ChatVideo m={m} onHold={onHold} width={240} /> : null}
      {m.voice ? <VoiceNote m={m} c={c} onHold={onHold} width={250} /> : null}
      {m.sticker ? <StickerPic m={m} onHold={onHold} /> : null}
      {m.poll ? <PollCard m={m} c={c} /> : null}
      {card}
      <BotBits m={m} />
    </View>
  );
}

// NonUnified UI's chats: the look of a phone's messages app (blue and grey round bubbles with a tail on the last
// one, no times in them, "Delivered" under my newest, the bubble springing in, a round header with the picture over
// the name). Only DMs and group chats: server channels keep their own look.
const IM = (c) => !!S.nonUnified && !c.serverId;
// (sizes and colours from the "iOS 17 iMessage UI Kit" Figma file: sent #0078FF, received #E9E9EB (dark #262628), radius 20,
// padding 12 / 7, text 15 at 1.25; photos 212 wide, radius 19, no bubble; several photos as a fanned stack under "▦ N photos";
// times 10–11 grey #909093 with the day in medium; the top bar #F1F1F2 with a 48 picture and the name small under it)
const IM_BLUE = '#0078ff';
const IM_PHOTO = 212;
// how a bubble arrives: mine flies up from the message box and settles; theirs rises a little and pops
const IM_IN_MINE = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 70 }, { scale: 0.55 }] },
  45: { opacity: 1, transform: [{ translateY: -6 }, { scale: 1.04 }], easing: REasing.out(REasing.cubic) },
  100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: REasing.inOut(REasing.quad) },
}).duration(420);
const IM_IN_THEIRS = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 16 }, { scale: 0.8 }] },
  60: { opacity: 1, transform: [{ translateY: -2 }, { scale: 1.03 }], easing: REasing.out(REasing.cubic) },
  100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: REasing.inOut(REasing.quad) },
}).duration(380);
const imGrey = () => (C.scheme === 'light' ? '#e9e9eb' : '#262628');
const imBar = () => (C.scheme === 'light' ? '#f1f1f2' : '#1c1c1e');
const imLine = () => (C.scheme === 'light' ? '#b2b2b2' : 'rgba(255,255,255,0.14)');
const IM_TINT = '#3478f6';
const IM_GREY = '#909093';
/** several photos: fanned like a little stack of prints, the first one on top; tap opens them all */
function PhotoStack({ pics, onPhoto, onHold }) {
  const n = pics.length;
  const back = pics.slice(1, 5);
  const tilt = [2, 5, 6, 8];
  const open = (e) => { const el = e.currentTarget; if (el?.measureInWindow) el.measureInWindow((x, y, w, h) => onPhoto?.(pics[0], { x, y, w, h }, pics, 0)); else onPhoto?.(pics[0], null, pics, 0); };
  return (
    <View>
      <View style={st.imCount}><Icon name="grid-view" size={11} color={IM_TINT} /><Text style={st.imCountText}>{t('{n} photos', { n })}</Text></View>
      <Pressable onPress={open} onLongPress={onHold} delayLongPress={260} style={{ width: IM_PHOTO + 34, height: 290 }}>
        {back.map((p, i) => {
          const k = back.length - 1 - i; // (drawn back to front)
          const q = back[k];
          const w = IM_PHOTO - 8 * (k + 1), h = 270 - 14 * (k + 1);
          return <Image key={q.uri + k} source={{ uri: q.uri }} style={{ position: 'absolute', left: 14 + 10 * (k + 1), top: 6 + 7 * (k + 1), width: w, height: h, borderRadius: 19, transform: [{ rotate: `${tilt[k]}deg` }], backgroundColor: C.bg1 }} contentFit="cover" />;
        })}
        <Image source={{ uri: pics[0].uri }} style={{ position: 'absolute', left: 0, top: 0, width: IM_PHOTO, height: 282, borderRadius: 19, backgroundColor: C.bg1 }} contentFit="cover" transition={150} />
      </Pressable>
    </View>
  );
}
/** the little tail under the last bubble of a row (two rounded squares: the bubble's colour, cut by the background's) */
function Tail({ mine, color }) {
  const side = mine ? { right: -7 } : { left: -7 };
  const cut = mine ? { right: -19 } : { left: -19 };
  return (
    <>
      <View pointerEvents="none" style={[{ position: 'absolute', bottom: 0, width: 20, height: 18, backgroundColor: color }, side, mine ? { borderBottomLeftRadius: 16 } : { borderBottomRightRadius: 16 }]} />
      <View pointerEvents="none" style={[{ position: 'absolute', bottom: 0, width: 20, height: 20, backgroundColor: C.bg }, cut, mine ? { borderBottomLeftRadius: 10 } : { borderBottomRightRadius: 10 }]} />
    </>
  );
}

function Bubble({ m, c, mine, first, last, list, onPhoto, onHold, lifted }) {
  if (c.serverId && !S.serverBubbles) return <Flat m={m} c={c} list={list} onPhoto={onPhoto} onHold={onHold} lifted={lifted} />;
  if (m.voice) {
    return (
      <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: 4 }}>
        <VoiceNote m={m} c={c} onHold={onHold} width={250} />
        <Meta m={m} c={c} mine={mine} />
      </View>
    );
  }
  if (m.video) {
    return (
      <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: 4 }}>
        <ChatVideo m={m} onHold={onHold} width={240} />
        {m.content || m.replyTo ? <Bubble m={{ ...m, video: undefined }} c={c} mine={mine} first={false} last={last} list={list} onPhoto={onPhoto} onHold={onHold} lifted={lifted} /> : <Meta m={m} c={c} mine={mine} />}
      </View>
    );
  }
  const im = IM(c);
  const pics = [...(m.group || [m]).flatMap((x) => (x.attachments || []).map((a) => ({ uri: url(a.url), w: a.w, h: a.h }))), ...(m.gif ? [{ uri: m.gif.url, w: m.gif.w, h: m.gif.h }] : [])];
  const reply = m.replyTo ? list.find((x) => x.id === m.replyTo) : null;
  const mentioned = !mine && (mentionsMe(m, c) || reply?.authorId === S.me?.id);
  const emojiOnly = !!m.content && m.content.length <= 200 && !pics.length && /^(\s*(<:[a-z0-9_]{2,32}:[a-f0-9]{40}\.[a-z]+>|\p{Extended_Pictographic}[\u{FE0F}\u{200D}\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}]*)\s*){1,3}$/u.test(m.content);
  const R = 18;
  const S2 = 5; // (the corner where two bubbles of a row meet)
  const radius = im ? { borderRadius: 20 } : mine
    ? { borderTopRightRadius: first ? R : S2, borderBottomRightRadius: last ? R : S2 }
    : { borderTopLeftRadius: first ? R : S2, borderBottomLeftRadius: last ? R : S2 };
  const imColor = mine ? IM_BLUE : imGrey();
  const W = 250;
  const gif = !!m.gif && !m.attachments?.length;
  const PW = gif ? 170 : W; // (a GIF is a reaction: smaller than a photo)
  // a gift, an invite or a story link shows as its card; a message that is only that link shows only the card
  const card = cardFor(m.content);
  if (card && /^https?:\/\/\S+$/.test((m.content || '').trim()) && !pics.length && !reply) {
    return (
      <View style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
        {m.tag === 'clip' ? <View style={st.tagLine}><Icon name="alternate-email" size={14} color={C.muted} /><Text style={st.tagLineText}>{mine ? t('You tagged them in a clip') : t('Tagged you in a clip')}</Text></View> : null}
        {m.tag === 'commission' ? <View style={st.tagLine}><Icon name="palette" size={14} color={C.muted} /><Text style={st.tagLineText}>{mine ? t('You bought their commission') : t('Bought your commission')}</Text></View> : null}
        {card}
        <View style={{ marginTop: 3 }}><Meta m={m} c={c} mine={mine} /></View>
      </View>
    );
  }
  // (a single emoji: its picture, the jumper of Emoji Jump)
  const one = emojiOnly && (m.content.match(EMOJI) || []).length + (m.content.match(/<:[a-z0-9_]{2,32}:[a-f0-9]{40}\.[a-z]+>/gi) || []).length === 1;
  const custom = one && /<:[a-z0-9_]{2,32}:([a-f0-9]{40}\.[a-z]+)>/i.exec(m.content);
  const jumper = one ? (custom ? emojiUrl(custom[1]) : twemoji(m.content.trim())) : null;
  if (im && pics.length) {
    const p = pics[0];
    const h = p.w && p.h ? Math.min(300, IM_PHOTO * (p.h / p.w)) : 282;
    return (
      <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: 4 }}>
        {pics.length > 1 ? <PhotoStack pics={pics} onPhoto={onPhoto} onHold={onHold} /> : (
          <Pressable disabled={!onPhoto} onPress={(e) => { const el = e.currentTarget; if (el?.measureInWindow) el.measureInWindow((x, y, w, hh) => onPhoto?.(p, { x, y, w, h: hh })); else onPhoto?.(p); }} onLongPress={onHold} delayLongPress={260}>
            <Image source={{ uri: p.uri }} style={{ width: gif ? 180 : IM_PHOTO, height: gif ? Math.min(220, 180 * ((p.h || 1) / (p.w || 1))) : h, borderRadius: 19, backgroundColor: C.bg1 }} contentFit="cover" transition={150} />
          </Pressable>
        )}
        {m.content ? (
          <View style={[st.imBubble, { backgroundColor: imColor }]}>
            {last && !c.bg ? <Tail mine={mine} color={imColor} /> : null}
            <MessageText text={m.content} mine={mine} serverId={c.serverId} style={[st.text, st.imText, mine ? { color: '#fff' } : C.scheme === 'light' && { color: '#000' }]} />
          </View>
        ) : null}
      </View>
    );
  }
  if (emojiOnly || (m.sticker && !m.content)) {
    return (
      <View style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
        {m.sticker ? <StickerPic m={m} onHold={onHold} />
          : jumper ? (
            // one emoji on its own: tapping it starts Emoji Jump with it as the jumper (the web app's game)
            <Pressable onPress={() => { haptic.light(); openPage('emoji-jump', jumper); }} onLongPress={onHold} delayLongPress={260}><MessageText text={m.content} big style={{ fontSize: 46, lineHeight: 54 }} /></Pressable>
          ) : <MessageText text={m.content} big style={{ fontSize: 46, lineHeight: 54 }} />}
        {/* (the time under big emoji or a sticker, in a small pill: over them it covered them) */}
        <View style={st.metaUnder}><Meta m={m} c={c} mine={mine} onPhoto /></View>
      </View>
    );
  }
  return (
    <View style={[st.bubble, mine ? st.mine : st.theirs, radius, im && st.imBubble, im && { backgroundColor: imColor }, mentioned && st.mention, m.pending && { opacity: 0.7 }, pics.length && !m.content && { padding: 3 }]}>
      {im && last && m.content && !pics.length && !c.bg ? <Tail mine={mine} color={imColor} /> : null}
      {reply ? <Quote reply={reply} c={c} mine={mine} onHold={onHold} /> : null}
      {pics.length > 1 ? <Album pics={pics} m={m} c={c} mine={mine} onPhoto={onPhoto} onHold={onHold} words={!!m.content} /> : pics.map((p, i) => (
        <Pressable key={i} disabled={!onPhoto} onPress={(e) => { const el = e.currentTarget; if (el?.measureInWindow) el.measureInWindow((x, y, w, h) => onPhoto?.(p, { x, y, w, h })); else onPhoto?.(p); }} onLongPress={onHold} delayLongPress={260} style={{ marginBottom: m.content ? 4 : 0 }}>
          <Image source={{ uri: p.uri }} style={{ width: PW, height: p.w && p.h ? Math.min(gif ? 200 : 330, PW * (p.h / p.w)) : PW, borderRadius: 14, backgroundColor: C.bg1 }} contentFit="cover" transition={150} />
          {!m.content && i === pics.length - 1 ? <View style={st.metaFloat}><Meta m={m} c={c} mine={mine} onPhoto /></View> : null}
        </Pressable>
      ))}
      {m.content ? (
        <Text style={{ flexShrink: 1 }}>
          <MessageText text={m.content} mine={mine} serverId={c.serverId} style={[st.text, mine && { color: '#fff' }, im && st.imText, im && !mine && C.scheme === 'light' && { color: '#000' }]} />
          {/* (room for the time on the last line, as WhatsApp leaves it; none in NonUnified's chats: no time in the bubble) */}
          {im ? null : <Text style={st.spacer}>{' '.repeat(m.edited ? 26 : mine && isDM(c) ? 15 : 10)}</Text>}
        </Text>
      ) : null}
      {m.content && !im ? <View style={st.metaIn}><Meta m={m} c={c} mine={mine} /></View> : null}
      {m.poll ? <PollCard m={m} c={c} /> : null}
      {card}
      <BotBits m={m} />
    </View>
  );
}

/**
 * A message in its row: in groups and servers the name is over the first one of a row and the picture next to the
 * last. A date pill shows in the middle when a while has passed. New messages rise in.
 */
function Message({ m, older, newer, c, onHold, onReply, list, fresh, flash }) {
  const author = user(m.authorId);
  const mine = m.authorId === S.me?.id;
  const many = c.type !== 'dm'; // (names and pictures only where there are more than two people)
  const box = useRef(null);
  const joins = (a, b) => !!a && !!b && a.authorId === b.authorId && Math.abs(b.ts - a.ts) <= GAP && sameDay(a.ts, b.ts) && !isSystem(a) && !isSystem(b);
  const first = !joins(older, m) || !!m.replyTo;
  const last = !joins(m, newer) || !!newer?.replyTo;
  const timeBreak = !older || !sameDay(older.ts, m.ts) || m.ts - older.ts > GAP * 12;
  // (a call, someone joining, the streak…: a line in the middle, components/SystemMessage.js)
  if (isSystem(m)) return <SystemMessage m={m} c={c} />;
  const hold = () => {
    haptic.medium();
    Keyboard.dismiss(); // (the menu needs the screen; the keyboard comes back when you write again)
    box.current?.measureInWindow((x, y, w, h) => onHold({ m, rect: { x, y, w, h }, mine, first, last }));
  };
  // (the photo grows out of where it is in the chat: app/media.js)
  const open = (p, r, all, i) => router.push({ pathname: '/media', params: {
    uri: p.uri, w: String(p.w || ''), h: String(p.h || ''), ...(r ? { x: String(r.x), y: String(r.y), rw: String(r.w), rh: String(r.h) } : {}),
    ...(all ? { list: JSON.stringify(all.map(({ uri, w, h }) => ({ uri, w: String(w || ''), h: String(h || '') }))), index: String(i) } : {}),
  } });
  // a server's channel: Discord's rows (the picture on the left, the name in its colour and when, the messages under
  // it with no bubble); a mention of you is lit up in yellow with a line on the left
  const replied = m.replyTo ? list.find((x) => x.id === m.replyTo) : null;
  const mentioned = !mine && (mentionsMe(m, c) || replied?.authorId === S.me?.id);
  const when = sameDay(m.ts, Date.now()) ? clock(m.ts) : `${dayLabel(m.ts)} ${clock(m.ts)}`; // eslint-disable-line react-hooks/purity
  const flatRow = c.serverId && !S.serverBubbles ? (
    <View style={[first && { marginTop: 18 }, mentioned && st.dMention]}>
    {replied ? <ReplyLine reply={replied} c={c} /> : null}
    <View style={st.dRow}>
      <View style={st.dPic}>
        {first ? <Pressable onPress={() => router.push(`/user/${author.id}`)}><Avatar u={author} size={46} /></Pressable> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        {first ? (
          <View style={st.dHead}>
            <Pressable onPress={() => router.push(`/user/${author.id}`)} style={{ flexShrink: 1 }}><Name u={author} style={st.dName} color={nameColor(c.serverId, author.id) || C.strong} numberOfLines={1} /></Pressable>
            {author.bot ? <View style={st.botTag}><Text style={st.botTagText}>{t('BOT')}</Text></View> : null}
            <Tag u={author} />
            <Marks u={author} size={17} />
            <Text style={st.dTime}>{when}</Text>
          </View>
        ) : null}
        <Used m={m} />
        <Pressable onLongPress={hold} delayLongPress={260} style={({ pressed }) => [pressed && { opacity: 0.85 }]}>
          <View ref={box} collapsable={false}>
            <Bubble m={m} c={c} mine={mine} first={first} last={last} list={list} onPhoto={open} onHold={hold} />
          </View>
        </Pressable>
        {m.ephemeral ? <OnlyYou /> : null}
        {m.failed ? <Text style={{ color: C.red, fontSize: 12.5, marginTop: 2 }}>{t('Could not send.')}</Text> : null}
        <Reactions m={m} c={c} flat />
      </View>
    </View>
    </View>
  ) : null;
  const row = flatRow || (
    <View style={[st.row, { justifyContent: mine ? 'flex-end' : 'flex-start', marginTop: (first ? 7 : 2) + (IM(c) && Object.values(m.reactions || {}).some((u) => u.length) ? 14 : 0) }]}>
      {!mine && many ? (
        <View style={{ width: 30, alignSelf: 'flex-end' }}>
          {last ? <Pressable onPress={() => router.push(`/user/${author.id}`)}><Avatar u={author} size={28} /></Pressable> : null}
        </View>
      ) : null}
      <View style={{ maxWidth: '80%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
        {first && !mine && many ? (
          <Pressable onPress={() => router.push(`/user/${author.id}`)} hitSlop={6} style={st.bNameRow}>
            <Name u={author} style={[st.bName, IM(c) && { fontWeight: '500', fontSize: 12, marginLeft: 6 }]} color={IM(c) ? C.faint : nameColor(c.serverId, author.id) || C.brand} numberOfLines={1} />
            <Marks u={author} size={14} />
            {author.bot ? <View style={st.botTag}><Text style={st.botTagText}>{t('BOT')}</Text></View> : null}
          </Pressable>
        ) : null}
        <Used m={m} />
        <Pressable onLongPress={hold} delayLongPress={260} style={({ pressed }) => [pressed && { transform: [{ scale: 0.97 }] }]}>
          <View ref={box} collapsable={false}>
            {/* (a photo takes the touch for opening it, so holding it is passed down too) */}
            <Bubble m={m} c={c} mine={mine} first={first} last={last} list={list} onPhoto={open} onHold={hold} />
            {IM(c) ? <Reactions m={m} c={c} mine={mine} /> : null}
          </View>
        </Pressable>
        {m.ephemeral ? <OnlyYou /> : null}
        {m.failed ? <Text style={{ color: C.red, fontSize: 12.5, marginTop: 2 }}>{t('Could not send.')}</Text> : null}
        {IM(c) ? null : <Reactions m={m} c={c} />}
        {IM(c) && mine && !newer && !m.failed ? <Text style={st.imState}>{t(m.pending ? 'Sending…' : isDM(c) && tick(c, m) === 'read' ? 'Read' : 'Delivered')}</Text> : null}
      </View>
    </View>
  );
  return (
    <>
      {timeBreak && IM(c) ? <Text style={st.imWhen}><Text style={{ fontWeight: '600' }}>{sameDay(m.ts, Date.now()) ? t('Today') : dayLabel(m.ts)}</Text>{` ${clock(m.ts)}`}</Text> : null/* eslint-disable-line react-hooks/purity */}
      {timeBreak && !IM(c) ? <View style={st.pill}><Text style={st.pillText}>{sameDay(m.ts, Date.now()) ? t('Today') : dayLabel(m.ts)}</Text></View>/* eslint-disable-line react-hooks/purity */ : null}
      <SwipeReply onReply={() => onReply(m)}>
        {fresh ? <Reanimated.View entering={IM(c) ? (mine ? IM_IN_MINE : IM_IN_THEIRS) : FadeInDown.duration(200)}>{row}</Reanimated.View> : row}
        {flash ? <Reanimated.View pointerEvents="none" entering={FadeIn.duration(150)} exiting={FadeOut.duration(600)} style={st.flash} /> : null}
      </SwipeReply>
    </>
  );
}

/** someone is typing: their bubble with three dots going up and down, one after the other */
function TypingBubble({ c }) {
  useS();
  const who = typingIn(c.id);
  const dots = useState(() => [0, 1, 2].map(() => new Animated.Value(0)))[0];
  const on = who.length > 0;
  useEffect(() => {
    if (!on) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.stagger(140, dots.map((d) => Animated.sequence([
        Animated.timing(d, { toValue: 1, duration: 260, useNativeDriver: true }),
        Animated.timing(d, { toValue: 0, duration: 260, useNativeDriver: true }),
      ]))),
      Animated.delay(180),
    ]));
    loop.start();
    return () => loop.stop();
  }, [on]);
  if (!on) return null;
  const u = user(who[0]);
  return (
    <Reanimated.View entering={FadeIn.duration(160)} style={[st.row, { marginTop: 8, marginBottom: 2 }]}>
      {c.type !== 'dm' ? <Avatar u={u} size={28} frame={false} /> : null}
      <View style={[st.bubble, st.theirs, st.typing, IM(c) && { backgroundColor: imGrey(), borderRadius: 19 }]}>
        {dots.map((d, i) => (
          <Animated.View key={i} style={[st.dot, { opacity: d.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }), transform: [{ translateY: d.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) }] }]} />
        ))}
      </View>
    </Reanimated.View>
  );
}

/**
 * Holding a message, as in WhatsApp: the chat dims, the message lifts (moved up if the menu would not fit under
 * it), the reactions pop in above it one by one, the menu grows out under it.
 */
function HoldMenu({ hold, c, list, onClose, onReact, onMore, actions }) {
  const insets = useSafeAreaInsets();
  const { height: H, width: W } = Dimensions.get('window');
  const a = useState(() => new Animated.Value(0))[0];
  const pops = useState(() => [...QUICK, '+'].map(() => new Animated.Value(0)))[0];
  const { m, rect, mine, first, last } = hold;
  const menuH = actions.length * 46 + 8;
  const barH = 52;
  // a tall message (a photo) is made smaller to fit between the reactions and the menu, then it all fits the screen
  const room = H - insets.top - insets.bottom - 20 - barH - 10 - menuH - 10;
  const fit = Math.min(1, room / rect.h);
  const bh = rect.h * fit;
  let ty = rect.y;
  if (ty + bh + 10 + menuH > H - insets.bottom - 12) ty = H - insets.bottom - 12 - menuH - 10 - bh;
  if (ty - barH - 10 < insets.top + 8) ty = insets.top + 8 + barH + 10;
  const top = ty - barH - 10;
  // (scaled about its middle: moved so its top lands at ty, and its own side stays where it was)
  const dy = ty + bh / 2 - (rect.y + rect.h / 2);
  const dx = ((mine ? 1 : -1) * (rect.w - rect.w * fit)) / 2;
  useEffect(() => {
    Animated.spring(a, { toValue: 1, ...spring }).start();
    Animated.stagger(28, pops.map((p) => Animated.spring(p, { toValue: 1, useNativeDriver: true, damping: 26, stiffness: 320 }))).start();
  }, []);
  const close = (then) => {
    Animated.timing(a, { toValue: 0, duration: 160, useNativeDriver: true }).start(() => { onClose(); if (then) setTimeout(then, 30); });
  };
  const side = mine ? { right: W - rect.x - rect.w } : { left: rect.x };
  return (
    <Portal>
      <View style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.72)', opacity: a }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} />
        </Animated.View>
        <Animated.View style={[st.bar, side, { top: top, opacity: a, transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }]}>
          {QUICK.map((e, i) => {
            const on = (m.reactions?.[e] || []).includes(S.me?.id);
            return (
              <Animated.View key={e} style={{ transform: [{ scale: pops[i] }] }}>
                <Pressable onPress={() => close(() => onReact(e))} style={({ pressed }) => [st.barBtn, on && st.barOn, pressed && { transform: [{ scale: 1.25 }] }]}>
                  <Emoji e={e} size={30} />
                </Pressable>
              </Animated.View>
            );
          })}
          <Animated.View style={{ transform: [{ scale: pops[QUICK.length] }] }}>
            <Pressable onPress={() => close(onMore)} style={[st.barBtn, st.barPlus]}><Icon name="add" size={22} color={C.muted} /></Pressable>
          </Animated.View>
        </Animated.View>
        <Animated.View style={{ position: 'absolute', top: rect.y, left: rect.x, width: rect.w, transform: [{ translateX: a.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }) }, { translateY: a.interpolate({ inputRange: [0, 1], outputRange: [0, dy] }) }, { scale: a.interpolate({ inputRange: [0, 1], outputRange: [1, fit < 1 ? fit : 1.03] }) }] }}>
          <Bubble m={m} c={c} mine={mine} first={first} last={last} list={list} lifted />
        </Animated.View>
        <Animated.View style={[st.menu, side, { top: ty + bh + 10, opacity: a, transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }]}>
          {actions.map((x, i) => (
            <Pressable key={x.label} onPress={() => close(x.onPress)} style={({ pressed }) => [st.menuRow, i > 0 && st.menuLine, pressed && { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
              <Text style={[st.menuText, x.danger && { color: C.red }]}>{x.label}</Text>
              <Icon name={x.icon} size={19} color={x.danger ? C.red : C.strong} />
            </Pressable>
          ))}
        </Animated.View>
      </View>
    </Portal>
  );
}

/** the attachments, opening in place of the keyboard as in WhatsApp: round coloured buttons that pop in one by one */
function AttachPanel({ open, items, height }) {
  const h = useState(() => new Animated.Value(0))[0];
  const pops = useState(() => Array.from({ length: 8 }, () => new Animated.Value(0)))[0];
  const [shown, setShown] = useState(open);
  useEffect(() => {
    if (open) {
      setShown(true); // eslint-disable-line react-hooks/set-state-in-effect -- (it has to be there to slide in)
      Animated.spring(h, { toValue: 1, useNativeDriver: false, damping: 22, stiffness: 240 }).start();
      pops.forEach((p) => p.setValue(0));
      Animated.stagger(30, pops.map((p) => Animated.spring(p, { toValue: 1, useNativeDriver: true, damping: 26, stiffness: 280 }))).start();
    } else if (shown) {
      Animated.timing(h, { toValue: 0, duration: 180, useNativeDriver: false }).start(() => setShown(false));
    }
  }, [open]);
  if (!shown) return null;
  return (
    <Animated.View style={[st.panel, { height: h.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) }]}>
      <View style={st.panelGrid}>
        {items.map((x, i) => (
          <Animated.View key={x.label} style={[st.panelItem, { opacity: pops[i], transform: [{ scale: pops[i] }] }]}>
            <Pressable onPress={() => { haptic.light(); x.onPress(); }} style={({ pressed }) => [st.panelBtn, pressed && { transform: [{ scale: 0.9 }], backgroundColor: '#3a3c42' }]}>
              {x.icon === 'sticker' ? <StickerIcon size={25} color={x.color} /> : <Icon name={x.icon} size={27} color={x.color} />}
            </Pressable>
            <Text style={st.panelLabel}>{x.label}</Text>
          </Animated.View>
        ))}
      </View>
    </Animated.View>
  );
}

// (a row is only drawn again when it changes: someone typing redrew them all, and the list couldn't keep up while scrolling)
const MessageRow = memo(Message, (a, b) => a.m === b.m && a.older === b.older && a.newer === b.newer && a.c === b.c && a.fresh === b.fresh && a.flash === b.flash && (!b.m.replyTo || a.list === b.list));

/** the title in the system navigation bar: the picture, the name and a line under it (tap: their profile) */
function Header({ c }) {
  useS(); // (drawn again when someone starts or stops typing)
  const other = c.type === 'dm' ? dmOther(c) : null;
  const typing = typingIn(c.id).map((u) => uname(user(u)));
  if (c.serverId && !S.serverBubbles) {
    return (
      <Pressable onPress={() => openPage('channel', c.id)} style={({ pressed }) => [st.dTitle, pressed && { opacity: 0.6 }]}>
        <Icon name="tag" size={23} color={C.muted} />
        <Text style={st.dTitleText} numberOfLines={1}>{c.name}</Text>
        <Icon name="chevron-right" size={22} color={C.muted} />
      </Pressable>
    );
  }
  const sub = typing.length ? `${c.type === 'dm' ? '' : typing.slice(0, 2).join(', ') + ' '}${t('typing…')}` : other ? statusLine(other) : c.type === 'group' ? t('{n} members', { n: c.recipients.length }) : c.topic || '';
  if (IM(c)) {
    return (
      <Pressable onPress={() => (other ? router.push(`/user/${other.id}`) : router.push(`/group/${c.id}`))} style={({ pressed }) => [st.imWho, pressed && { opacity: 0.6 }]}>
        {other ? <Avatar u={other} size={40} frame={false} /> : c.icon ? <Avatar src={c.icon} size={40} /> : (
          <View style={{ flexDirection: 'row' }}>
            {c.recipients.filter((r) => r !== S.me?.id).slice(0, 3).map((r, i) => <View key={r} style={{ marginLeft: i ? -12 : 0, borderRadius: 20, borderWidth: 2, borderColor: C.bg }}><Avatar u={user(r)} size={30} frame={false} /></View>)}
          </View>
        )}
        <View style={st.imName}>
          <Text style={st.imNameText} numberOfLines={1}>{typing.length ? t('typing…') : channelTitle(c)}</Text>
          <Icon name="chevron-right" size={14} color={C.faint} />
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable onPress={() => (other ? router.push(`/user/${other.id}`) : c.serverId ? openPage('channel', c.id) : router.push(`/group/${c.id}`))} style={({ pressed }) => [st.who, pressed && { opacity: 0.6 }]}>
        {other ? <Avatar u={other} size={36} status /> : c.type === 'group' ? <Avatar u={user(c.recipients.find((r) => r !== S.me?.id))} src={c.icon} size={36} /> : <View style={st.hash}><Icon name="tag" size={20} color={C.muted} /></View>}
        <View style={{ flexShrink: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[st.headName, { flexShrink: 1 }]} numberOfLines={1}>{channelTitle(c)}</Text>
            <StreakChip c={c} />
          </View>
          {sub ? <Text style={[st.headSub, typing.length && { color: C.brand }]} numberOfLines={1}>{sub}</Text> : null}
        </View>
    </Pressable>
  );
}

/** NonUnified UI's chat top bar (the Figma kit's): tall, the picture in the middle with the name under it */
function IMBar({ c, onVideo, onMenu }) {
  useS();
  const insets = useSafeAreaInsets();
  const other = c.type === 'dm' ? dmOther(c) : null;
  const typing = typingIn(c.id).length > 0;
  return (
    <View style={[st.imTop, { paddingTop: insets.top, height: insets.top + 72, backgroundColor: imBar(), borderBottomColor: imLine() }]}>
      <Pressable hitSlop={8} onPress={() => router.back()} style={[st.imBack, { top: insets.top + 4 }]}><Icon name="arrow-back-ios-new" size={23} color={IM_TINT} /></Pressable>
      <Pressable onPress={() => (other ? router.push(`/user/${other.id}`) : router.push(`/group/${c.id}`))} style={{ alignItems: 'center' }}>
        {other ? <View style={st.imPicShadow}><Avatar u={other} size={48} frame={false} /></View> : c.icon ? <Avatar src={c.icon} size={48} /> : (
          <View style={{ flexDirection: 'row' }}>
            {c.recipients.filter((r) => r !== S.me?.id).slice(0, 3).map((r, i) => <View key={r} style={{ marginLeft: i ? -14 : 0, borderRadius: 30, borderWidth: 2, borderColor: imBar() }}><Avatar u={user(r)} size={38} frame={false} /></View>)}
          </View>
        )}
        <View style={st.imTopName}>
          <Text style={st.imTopNameText} numberOfLines={1}>{typing ? t('typing…') : channelTitle(c)}</Text>
          <Icon name="chevron-right" size={12} color={IM_GREY} />
        </View>
      </Pressable>
      <Pressable hitSlop={8} onPress={isDM(c) ? onVideo : onMenu} style={[st.imVideo, { top: insets.top + 4 }]}><Icon name={isDM(c) ? 'videocam' : 'info-outline'} size={isDM(c) ? 28 : 25} color={IM_TINT} /></Pressable>
    </View>
  );
}

/** messages still loading: grey rows that pulse, the shape of real messages */
function MessageSkeleton({ count }) {
  const [pulse] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.5, duration: 650, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <Animated.View style={{ opacity: pulse, paddingVertical: 6 }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={st.skRow}>
          <View style={st.skAvatar} />
          <View style={{ flex: 1, gap: 7 }}>
            <View style={[st.skBar, { width: 70 + ((i * 37) % 70) }]} />
            <View style={[st.skBar, { width: `${45 + ((i * 29) % 45)}%` }]} />
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

export default function Chat() {
  const { id } = useLocalSearchParams();
  const s = useS();
  const c = s.channels[id];
  const insets = useSafeAreaInsets();
  const headerH = useHeaderHeight();
  const [text, setText] = useState('');
  const lastSent = useRef({ text: '', at: 0 });
  const [reply, setReply] = useState(null);
  const [editing, setEditing] = useState(null);
  const [hold, setHold] = useState(null);
  const [atts, setAtts] = useState([]); // photos waiting to go with the next message
  const [vid, setVid] = useState(null); // a video waiting to go: { uri, name, size, mime, duration } (server/chatvideo.js)
  const [vidSending, setVidSending] = useState(false);
  const [voicing, setVoicing] = useState(false); // recording a voice message (components/VoiceRecorder.js)
  const [panel, setPanel] = useState(false);
  const [gifs, setGifs] = useState(false);
  const [stickers, setStickers] = useState(false);
  const [inputH, setInputH] = useState(0);
  const [footH, setFootH] = useState(64); // (the glass bar floats over the messages: they scroll under it)
  const [groupMenu, setGroupMenu] = useState(false);
  const [gifting, setGifting] = useState(false);
  const [myGifts, setMyGifts] = useState(null); // (unused gift codes, for Gift)
  useEffect(() => { if (gifting) req('gift:mine', {}).then((r) => setMyGifts((r.gifts || []).filter((g) => !g.claimed && !g.troll))); }, [gifting]);
  const [cmds, setCmds] = useState(null); // (the bots' commands here, once asked for)
  const [emoji, setEmoji] = useState(false); // (the emoji panel is open in place of the keyboard)
  const [reacting, setReacting] = useState(null); // (the message whose full emoji list is open)
  const listRef = useRef(null);
  const [flash, setFlash] = useState(null);
  const dataRef = useRef([]);
  useEffect(() => {
    jumpTo = (id) => {
      const list = dataRef.current;
      const i = list.findIndex((x) => x.id === id || x.group?.some((g) => g.id === id));
      if (i < 0) return;
      listRef.current?.scrollToIndex({ index: i, viewPosition: 0.5, animated: true });
      const key = list[i].key || list[i].id;
      setFlash(key);
      setTimeout(() => setFlash((f) => (f === key ? null : f)), 1600);
    };
    return () => { jumpTo = null; };
  }, []);
  const [far, setFar] = useState(false); // (scrolled far back: "Go to today's messages")
  const [forwarding, setForwarding] = useState(null);
  const input = useRef(null);
  const [kb, setKb] = useState(false);
  const [kbH, setKbH] = useState(0); // (the keyboard's height last time it was up: the sticker / emoji panels take its place at the same size)
  const [loading, setLoading] = useState(!s.messages[id]);
  const [since] = useState(() => Date.now()); // (messages newer than this rise in)
  const lastTyping = useRef(0);
  const sendScale = useState(() => new Animated.Value(0))[0];
  const plusTurn = useState(() => new Animated.Value(0))[0];

  useFocusEffect(useCallback(() => {
    S.viewing = id;
    markRead(id);
    return () => { if (S.viewing === id) S.viewing = null; };
  }, [id]));
  // (also after the connection came back: the messages are dropped then, and an open chat stayed empty)
  const here = !!s.messages[id];
  useEffect(() => {
    if (s.ready && (!here || S.stale.has(id))) {
      if (here) setLoading(false); // eslint-disable-line react-hooks/set-state-in-effect -- (what it has shows at once; refreshed behind)
      loadMessages(id).finally(() => setLoading(false));
    } else if (here || s.ready) setLoading(false);
  }, [id, s.ready, here]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = s.messages[id] || [];
  useEffect(() => { if (S.viewing === id && s.unread[id]) markRead(id); }, [list.length]);
  useEffect(() => {
    const a = Keyboard.addListener(IOS ? 'keyboardWillShow' : 'keyboardDidShow', (e) => { setKb(true); setPanel(false); setEmoji(false); const h = e?.endCoordinates?.height; if (h > 150) setKbH(Math.round(h)); });
    const b = Keyboard.addListener(IOS ? 'keyboardWillHide' : 'keyboardDidHide', () => setKb(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  const has = !!text.trim() || atts.length > 0 || !!vid;
  const botsHere = !!c && (c.serverId || c.type === 'group');
  const slash = botsHere && !editing ? /^\/([\p{L}\p{N}_-]{0,32})$/u.exec(text) : null;
  const atWord = !editing ? /(^|\s)@([\p{L}\p{N}_.]{0,32})$/u.exec(text) : null;
  const typingCmd = botsHere && !editing && text.startsWith('/');
  useEffect(() => {
    if (!typingCmd || cmds) return;
    req('commands:list', { channelId: id }).then((r) => setCmds(r.commands || []));
  }, [typingCmd, id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { Animated.spring(sendScale, { toValue: has ? 1 : 0, ...spring }).start(); }, [has]);
  useEffect(() => { Animated.spring(plusTurn, { toValue: panel ? 1 : 0, ...spring }).start(); }, [panel]);

  const data = useMemo(() => albums(list).reverse(), [list]); // (inverted: the newest first; photos sent together as one)
  useEffect(() => { dataRef.current = data; }, [data]);
  // (the header, kept between redraws: rebuilding it at every letter typed made typing slow on Android)
  const headerOpts = useMemo(() => {
    if (!c) return {};
    const headerCall = (video) => { haptic.light(); startCall(c.id, video); };
    return ({
        headerShown: !IM(c), headerTitle: () => <Header c={c} />, headerTitleAlign: IM(c) ? 'center' : 'left', headerBackButtonDisplayMode: 'minimal',
        headerStyle: { backgroundColor: IM(c) && !IOS ? 'transparent' : C.bg }, headerTintColor: C.strong, headerShadowVisible: !IM(c),
        ...(IM(c) && !IOS ? { headerTransparent: true, headerBackground: () => <LinearGradient pointerEvents="none" colors={[C.bg, C.bg, C.bg + '00']} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} /> } : {}),
        headerRight: () => (IM(c) ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: IOS ? 0 : 6 }}>
            {isDM(c) ? <Pressable hitSlop={6} onPress={() => headerCall(true)} style={st.imRound}><Icon name="videocam" size={21} color={C.strong} /></Pressable> : null}
            <Pressable hitSlop={6} onPress={() => setGroupMenu(true)} style={st.imRound}><Icon name="more-horiz" size={21} color={C.strong} /></Pressable>
          </View>
        ) : isDM(c) ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingRight: IOS ? 0 : 6 }}>
            <HeaderBtn icon="videocam" onPress={() => headerCall(true)} />
            <HeaderBtn icon="call" onPress={() => headerCall(false)} />
            <HeaderBtn icon="more-horiz" onPress={() => setGroupMenu(true)} />
          </View>
        ) : null),
      });
  }, [c, s.nonUnified]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!c) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  const send = async () => {
    const v = text.trim();
    if (!v && !atts.length && !vid) return;
    // (the same text tapped twice before the box cleared, on a slow phone: sent once)
    if (v && lastSent.current.text === v && now() - lastSent.current.at < 2500) return;
    lastSent.current = { text: v, at: now() };
    haptic.light();
    // "/rank @ali": a bot's command, not a message (the web's asCommand)
    const cm = !editing && !atts.length && !vid && botsHere && /^\/([\p{L}\p{N}_-]{1,32})(?:\s+([\s\S]*))?$/u.exec(v);
    const list = cm ? cmds || (await req('commands:list', { channelId: c.id })).commands || [] : [];
    const cmd = cm && list.find((x) => x.name === cm[1].toLowerCase());
    if (cmd) {
      setText('');
      const r = await req('command:run', { channelId: c.id, botId: cmd.bot.id, name: cmd.name, args: cm[2] || '', lang: LANG });
      if (r.error) Alert.alert('UnTidl', t(r.error));
      return;
    }
    setText('');
    req('typing', { channelId: c.id, stop: true });
    if (editing) {
      const m = editing;
      setEditing(null);
      if (v && v !== m.content) { const x = await req('message:edit', { channelId: c.id, id: m.id, content: v }); if (x.error) Alert.alert('UnTidl', x.error); }
      return;
    }
    setReply(null);
    // a video: it goes up first (the message comes in when the server has it), the words with it
    if (vid) {
      const ok = await sendVid(vid, v, reply?.id || null);
      if (!ok) { setText(v); return; }
      if (!atts.length) return;
    }
    const words = vid ? '' : v;
    if (!atts.length) return sendMessage(c.id, words, reply?.id || null);
    const photos = atts;
    setAtts([]);
    // (a message takes four photos: more go as more messages, which the chat shows as one group; words alone come
    // after them, as WhatsApp's caption under an album)
    const many = photos.length > 4;
    for (let i = 0; i < photos.length; i += 4) {
      const first = !many && i === 0 ? words : '';
      const x = await req('message:send', { channelId: c.id, content: first, attachments: photos.slice(i, i + 4).map((a) => ({ url: a.data, name: a.name, w: a.w, h: a.h })), nonce: String(now()) + i, ...(reply && i === 0 ? { replyTo: reply.id } : {}) });
      if (x.error) { Alert.alert('UnTidl', x.error); setAtts(photos.slice(i)); setText(v); return; }
    }
    if (many && words) sendMessage(c.id, words, null);
  };
  /** the video up (one request, its bytes as the body), then the message with it; false: it didn't go (the video stays) */
  const sendVid = async (x, words, replyTo) => {
    setVidSending(true);
    try {
      let body;
      try { body = await (await fetch(x.uri)).blob(); } catch { throw new Error(t('That file is not a video we can read.')); }
      const r = await fetch(`${SERVER}/api/chat/video`, { method: 'POST', headers: { Authorization: `Bearer ${S.token}`, 'Content-Type': x.mime || 'video/mp4' }, body });
      const j = await r.json().catch(() => null);
      if (!j?.videoId) throw new Error(t(j?.error || 'Could not send.'));
      const s2 = await req('message:send', { channelId: c.id, content: words, video: j.videoId, nonce: String(now()) + 'v', ...(replyTo ? { replyTo } : {}) });
      if (s2.error) throw new Error(t(s2.error));
      setVid(null);
      return true;
    } catch (e) {
      Alert.alert('UnTidl', e.message);
      return false;
    } finally { setVidSending(false); }
  };
  const startVoice = () => { setPanel(false); setEmoji(false); setStickers(false); Keyboard.dismiss(); setVoicing(true); };
  const pickVideo = async () => {
    setPanel(false);
    if (!(await askPhotos())) return;
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 1, preferredAssetRepresentationMode: 'compatible' });
    const a = r.assets?.[0];
    if (r.canceled || !a) return;
    if (a.fileSize && a.fileSize > 50 * 1048576) return Alert.alert('UnTidl', t('Videos can be up to 50 MB.'));
    setVid({ uri: a.uri, name: a.fileName || 'video.mp4', size: a.fileSize || 0, mime: a.mimeType || 'video/mp4', duration: (a.duration || 0) / 1000 });
    input.current?.focus();
  };
  const addAssets = (assets) => setAtts((l) => [...l, ...assets.filter((a) => a.base64).map((a) => ({
    uri: a.uri, w: a.width, h: a.height, name: a.fileName || 'photo.jpg',
    data: `data:${a.mimeType && /png|gif|webp/.test(a.mimeType) ? a.mimeType : 'image/jpeg'};base64,${a.base64}`,
  }))].slice(0, 10));
  // the background of a DM or group: everyone in it sees the same one (server: dm:bg)
  const sendBg = async (image) => {
    const r = await req('dm:bg', { channelId: c.id, image });
    if (r.error) Alert.alert('UnTidl', t(r.error));
    else haptic.success();
  };
  const pickBg = async () => {
    if (!(await askPhotos())) return;
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.5, base64: true, preferredAssetRepresentationMode: 'compatible' }); // (a JPEG small enough to send, whatever the phone stored)
    const a = r.assets?.[0];
    if (r.canceled || !a?.base64) return;
    if (a.base64.length > 11e6) return Alert.alert('UnTidl', t('Image is too large.'));
    sendBg(`data:${/gif|png|webp/.test(a.mimeType || '') ? a.mimeType : 'image/jpeg'};base64,${a.base64}`);
  };
  const pickPhotos = async () => {
    setPanel(false);
    if (!(await askPhotos())) return;
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6, base64: true, allowsMultipleSelection: true, selectionLimit: 10 - atts.length, preferredAssetRepresentationMode: 'compatible' });
    if (!r.canceled) { addAssets(r.assets || []); input.current?.focus(); }
  };
  const takePhoto = async () => {
    setPanel(false);
    if (!(await askCamera())) return;
    const r = await ImagePicker.launchCameraAsync({ quality: 0.6, base64: true });
    if (!r.canceled) { addAssets(r.assets || []); input.current?.focus(); }
  };
  const sendExtra = async (extra) => {
    const x = await req('message:send', { channelId: c.id, content: '', nonce: String(Date.now()), ...extra, ...(reply ? { replyTo: reply.id } : {}) });
    setReply(null);
    if (x.error) Alert.alert('UnTidl', x.error);
  };
  const onType = (v) => {
    setText(v);
    if (v && !editing && Date.now() - lastTyping.current > 4000) { lastTyping.current = Date.now(); req('typing', { channelId: c.id }); }
  };
  const call = (video) => { haptic.light(); startCall(c.id, video); };
  const togglePanel = () => {
    haptic.light();
    if (panel) { setPanel(false); input.current?.focus(); return; }
    Keyboard.dismiss();
    setEmoji(false);
    setPanel(true);
  };
  // the smiley: the emoji panel in place of the keyboard, and back
  const toggleEmoji = () => {
    haptic.light();
    if (emoji) { setEmoji(false); input.current?.focus(); return; }
    Keyboard.dismiss();
    setPanel(false);
    setStickers(false);
    setEmoji(true);
  };
  // the sticker button: the stickers in place of the keyboard, as big as it, the message bar staying above them;
  // the button turns into a keyboard one, and it (or tapping the box) goes back to typing
  const toggleStickers = () => {
    haptic.light();
    if (stickers) { setStickers(false); input.current?.focus(); return; }
    Keyboard.dismiss();
    setPanel(false);
    setEmoji(false);
    setStickers(true);
  };
  const panelH = (kbH || 300 + insets.bottom);
  const react = (m, e) => { haptic.select(); req('reaction:toggle', { channelId: c.id, id: m.id, emoji: e }); };
  const startEdit = (m) => { setEditing(m); setReply(null); setText(plain(m.content)); setTimeout(() => input.current?.focus(), 80); };
  const placeholder = editing ? t('Edit message') : c.serverId ? `${t('Message')} #${c.name}` : t('Message');

  /* eslint-disable react-hooks/refs -- (the box is focused when these are pressed, not while drawing) */
  const holdMine = hold?.mine;
  const holdActions = hold ? [
    { label: t('Reply'), icon: 'reply', onPress: () => { setReply(hold.m); setEditing(null); input.current?.focus(); } },
    hold.m.content && { label: t('Forward'), icon: 'forward', onPress: () => setForwarding(hold.m) },
    hold.m.content && { label: t('Copy'), icon: 'content-copy', onPress: () => { Clipboard.setStringAsync(plain(hold.m.content)); haptic.success(); } },
    !holdMine && hold.m.type === 'default' && { label: t('Report'), icon: 'flag', danger: true, onPress: () => openPage('report-message', `${c.id}:${hold.m.id}`) },
    holdMine && hold.m.content && hold.m.type === 'default' && !hold.m.poll && { label: t('Edit'), icon: 'edit', onPress: () => startEdit(hold.m) },
    (holdMine || (c.serverId && can(c.serverId, 'manageMessages'))) && { label: t('Delete'), icon: 'delete', danger: true, onPress: () => Alert.alert(t('Delete message?'), t('This cannot be undone.'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: () => (hold.m.group || [hold.m]).forEach((x) => req('message:delete', { channelId: c.id, id: x.id })) }]) },
  ].filter(Boolean) : [];
  const attachments = [
    { label: t('Photos'), icon: 'photo-library', color: '#3e9bff', onPress: pickPhotos },
    { label: t('Camera'), icon: 'photo-camera', color: '#e8e8ea', onPress: takePhoto },
    { label: t('Video'), icon: 'videocam', color: '#bf5af2', onPress: pickVideo },
    { label: t('Voice message'), icon: 'mic', color: '#ff453a', onPress: () => startVoice() },
    { label: 'GIF', icon: 'gif-box', color: '#30d158', onPress: () => { setPanel(false); setGifs(true); } },
    { label: t('Sticker'), icon: 'sticker', color: '#ffd60a', onPress: () => { setPanel(false); setEmoji(false); setStickers(true); } },
    { label: t('Poll'), icon: 'poll', color: '#ffb340', onPress: () => { setPanel(false); router.push({ pathname: '/poll', params: { cid: c.id } }); } },
    { label: t('Gift'), icon: 'card-giftcard', color: '#ff375f', onPress: () => { setPanel(false); setGifting(true); } },
    { label: t('Commission'), icon: 'palette', color: '#2aa7e8', onPress: () => { setPanel(false); router.push({ pathname: '/artoffer', params: { cid: c.id } }); } },
  ].filter(Boolean);
  /* eslint-enable react-hooks/refs */
  const bar = reply || editing;
  const micBtn = !has && !editing && !voicing ? <Pressable hitSlop={8} onPress={startVoice} style={st.inBtn}><Icon name="mic" size={24} color={C.muted} /></Pressable> : null;
  // what can be picked: people (@), a server's roles and channels (#); `q` is what was typed of it so far
  const low = (v) => String(v || '').toLocaleLowerCase('tr');
  const srv = c.serverId ? s.servers[c.serverId] : null;
  const people = (q, all = false) => ((c.serverId ? srv?.members : c.recipients) || []).filter((x) => all || x !== s.me?.id).map(user)
    .filter((u) => u?.username && !/^(deleted|deactivated)_user/.test(u.username) && (!q || u.username.includes(q) || low(u.displayName).includes(q)))
    .slice(0, 6).map((u) => ({ key: u.id, user: u, title: uname(u), sub: '@' + u.username, put: '@' + u.username }));
  const roles = (q) => (srv?.roles || []).filter((r) => r.name !== '@everyone' && (!q || low(r.name).includes(q))).slice(0, 6)
    .map((r) => ({ key: r.id, dot: r.color || '#99aab5', title: '@' + r.name, sub: t('Role'), put: '@' + r.name }));
  const channels = (q) => (srv?.channels || []).map((x) => s.channels[x]).filter((x) => x && !/\s/.test(x.name) && (!q || low(x.name).includes(q))).slice(0, 6)
    .map((x) => ({ key: x.id, icon: x.type === 'voice' ? 'volume-up' : 'tag', title: x.name, sub: x.type === 'voice' ? t('Voice channel') : t('Text channel'), put: '#' + x.name }));
  // UnTidl's own pages (#omtidl, #destekçi…), in any chat, as on the web
  const appWords = (q) => APP_LINKS.map(([tab, label, words]) => ({ tab, label, word: LANG === 'tr' ? words[0] : words[words.length - 1] }))
    .filter((a) => !q || a.word.includes(q) || low(t(a.label)).includes(q))
    .map((a) => ({ key: 'app-' + a.tab, icon: APP_ICONS[a.tab] || 'star', title: '#' + a.word, sub: t(a.label), put: '#' + a.word }));
  let suggestions = [];
  const cmdArgs = typingCmd && cmds ? /^\/([\p{L}\p{N}_-]{1,32})\s+([\s\S]*)$/u.exec(text) : null;
  const argCmd = cmdArgs && cmds.find((x) => x.name === cmdArgs[1].toLowerCase());
  const hashWord = !editing ? /(^|\s)#([\p{L}\p{N}_-]{0,32})$/u.exec(text) : null;
  if (slash && cmds) {
    const q = slash[1].toLowerCase();
    suggestions = cmds.filter((x) => x.name.startsWith(q)).slice(0, 6).map((x) => ({
      key: x.bot.id + x.name, cmd: x, user: { ...x.bot, status: 'offline' }, title: '/' + x.name, usage: x.usage, sub: x.desc, right: x.bot.name,
    }));
  } else if (argCmd) {
    // after "/command ": the picker for the option being written (a person, a role, a channel), or what it wants
    const words = cmdArgs[2].split(/\s+/);
    const opt = (argCmd.opts || [])[words.length - 1];
    const q = low(words[words.length - 1]).replace(/^[@#]/, '');
    if (opt?.type === 'user') suggestions = people(q, true);
    else if (opt?.type === 'role') suggestions = roles(q);
    else if (opt?.type === 'channel') suggestions = channels(q);
    if (!suggestions.length) suggestions = [{ key: 'hint', hint: true, user: { ...argCmd.bot, status: 'offline' }, title: '/' + argCmd.name, usage: argCmd.usage, sub: argCmd.desc, right: argCmd.bot.name }];
  } else if (hashWord) suggestions = [...channels(low(hashWord[2])), ...appWords(low(hashWord[2]))].slice(0, 8);
  else if (atWord) {
    const q = low(atWord[2]);
    suggestions = [...people(q), ...(srv ? roles(q).slice(0, 3) : [])].slice(0, 7);
  }
  const pickSuggestion = (x) => {
    if (x.hint) return;
    if (x.cmd) setText(`/${x.cmd.name} `);
    else setText((v) => v.replace(/[@#]?[^\s@#]*$/u, `${x.put} `));
    input.current?.focus();
  };

  const pill = !!c.serverId && !S.serverBubbles; // (a server's channel: everything in one pill, as Discord)
  const emojiBtn = <Pressable hitSlop={8} onPress={toggleEmoji} style={st.inBtn}><Icon name={emoji ? 'keyboard' : 'emoji-emotions'} size={pill ? 26 : 23} color={emoji ? C.brand : C.muted} /></Pressable>;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {c.bg ? <Image source={{ uri: url(c.bg) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      {c.bg ? <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.5)' }]} /> : null}
      {IM(c) ? <IMBar c={c} onVideo={() => call(true)} onMenu={() => setGroupMenu(true)} /> : null}
      <Stack.Screen options={headerOpts} />
      {/* a group's menu: add people (native), add bots, edit (name, picture), leave */}
      <Sheet visible={groupMenu} onClose={() => setGroupMenu(false)} title={c.type === 'group' ? channelTitle(c) : ''} actions={[
        c.type === 'group' && { label: t('Add people'), icon: 'person-add', onPress: () => router.push({ pathname: '/groupadd', params: { cid: c.id } }) },
        c.type === 'group' && { label: t('Add bots'), icon: 'smart-toy', onPress: () => openPage('group-bots', c.id) },
        { label: c.type === 'group' ? t('Group details') : t('Mute'), icon: c.type === 'group' ? 'info-outline' : 'notifications-off', onPress: () => router.push(`/group/${c.id}`) },
        { label: t('Chat background'), icon: 'wallpaper', onPress: pickBg },
        c.bg && { label: t('Remove background'), icon: 'hide-image', onPress: () => sendBg(null) },
        c.type === 'group' && { label: t('Leave group'), icon: 'logout', danger: true, onPress: () => openPage('leave-group', c.id) },
      ].filter(Boolean)} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={IM(c) ? (IOS ? insets.top + 72 : 0) : headerH}>
        {loading ? <MessageSkeleton count={9} /> : null}
        <View style={{ flex: 1 }}>
        <FlatList
          ref={listRef}
          inverted
          // (far up in the past: the button back to today's messages shows)
          onScroll={(e) => { const f = e.nativeEvent.contentOffset.y > 1400; setFar((was) => (was === f ? was : f)); }}
          scrollEventThrottle={120}
          scrollEnabled={!hold} // (still while a message is held)
          data={data}
          keyExtractor={(m) => m.key || m.id}
          // (a message far up that isn't drawn yet: roughly there first, then exactly)
          onScrollToIndexFailed={({ index, averageItemLength }) => {
            listRef.current?.scrollToOffset({ offset: index * (averageItemLength || 80), animated: true });
            setTimeout(() => listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true }), 400);
          }}
          initialNumToRender={20}
          maxToRenderPerBatch={25}
          updateCellsBatchingPeriod={30}
          windowSize={11}
          renderItem={({ item, index }) => <MessageRow m={item} older={data[index + 1]} newer={data[index - 1]} c={c} onHold={setHold} onReply={(m) => { haptic.light(); setReply(m); setEditing(null); input.current?.focus(); }} list={list} fresh={item.ts > since} flash={flash === (item.key || item.id)} />}
          onEndReached={() => loadMessages(c.id, true)}
          onEndReachedThreshold={3}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          onScrollBeginDrag={() => { if (panel) setPanel(false); if (emoji) setEmoji(false); if (stickers) setStickers(false); }}
          contentContainerStyle={{ paddingTop: footH + 8, paddingBottom: 10 }}
          ListHeaderComponent={<TypingBubble c={c} />}
          ListFooterComponent={!loading && s.hasMore[id] !== false && data.length ? <MessageSkeleton count={3} /> : !loading && s.hasMore[id] === false && !IM(c) ? (
            <View style={st.start}>
              {c.type === 'dm' ? <Avatar u={dmOther(c)} size={80} /> : null}
              <Text style={st.startTitle}>{channelTitle(c)}</Text>
              <Text style={st.startText}>{c.serverId ? t('Welcome to #{name}', { name: c.name }) : t('Start of your conversation with {name}', { name: channelTitle(c) })}</Text>
            </View>
          ) : null}
        />
        {far ? (
          <Reanimated.View entering={FadeIn.duration(150)} style={[st.jumpWrap, { bottom: footH + 12 }]} pointerEvents="box-none">
            <Pressable onPress={() => { haptic.light(); listRef.current?.scrollToOffset({ offset: 0, animated: true }); }} style={st.jump}>
              <Icon name="arrow-downward" size={18} color="#fff" />
              <Text style={st.jumpText}>{t("Go to today's messages")}</Text>
            </Pressable>
          </Reanimated.View>
        ) : null}
        <View style={st.foot} pointerEvents="box-none" onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); setFootH((was) => (Math.abs(was - h) < 2 ? was : h)); }}>
        {bar ? (
          <Reanimated.View entering={FadeIn.duration(150)} style={st.replyBar}>
            <View style={st.replyLine} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.brand, fontWeight: '700', fontSize: 13.5 }}>{editing ? t('Edit message') : uname(user(reply.authorId))}</Text>
              <Text style={{ color: C.muted, fontSize: 13.5 }} numberOfLines={1}>{plain((editing || reply).content) || '📷'}</Text>
            </View>
            <Pressable hitSlop={10} onPress={() => { if (editing) setText(''); setReply(null); setEditing(null); }}><Icon name="close" size={20} color={C.muted} /></Pressable>
          </Reanimated.View>
        ) : null}
        <Suggestions items={suggestions} onPick={pickSuggestion} />
        {voicing ? <VoiceRecorder c={c} replyTo={reply?.id} onClose={() => setVoicing(false)} onSent={() => setReply(null)} /> : null}
        {atts.length || vid ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, backgroundColor: C.bg }} contentContainerStyle={st.atts}>
            {vid ? (
              <Reanimated.View entering={FadeIn.duration(180)}>
                <View style={[st.att, st.attVid]}>
                  {vidSending ? <ActivityIndicator color="#fff" /> : <Icon name="videocam" size={26} color="#fff" />}
                  <Text style={st.attVidText}>{vidSending ? t('Sending video…') : vid.duration ? `${Math.floor(vid.duration / 60)}:${String(Math.round(vid.duration % 60)).padStart(2, '0')}` : t('Video')}</Text>
                </View>
                {vidSending ? null : <Pressable hitSlop={8} onPress={() => setVid(null)} style={st.attX}><Icon name="close" size={14} color="#fff" /></Pressable>}
              </Reanimated.View>
            ) : null}
            {atts.map((a, i) => (
              <Reanimated.View key={a.uri + i} entering={FadeIn.duration(180)}>
                <Image source={{ uri: a.uri }} style={st.att} contentFit="cover" />
                <Pressable hitSlop={8} onPress={() => setAtts((l) => l.filter((_, j) => j !== i))} style={st.attX}><Icon name="close" size={14} color="#fff" /></Pressable>
              </Reanimated.View>
            ))}
          </ScrollView>
        ) : null}
        <View style={[st.composer, { paddingBottom: kb || panel || emoji ? 8 : Math.max(insets.bottom, 8) }]}>
          {/* (solid down to the bottom of the screen: a chat's background never shows under the bar while the keyboard moves) */}
          {editing || pill ? null : (
            <Pressable hitSlop={8} onPress={togglePanel} style={st.iconBtn}><Glass radius={20} style={st.glassCircle}>
              <Animated.View style={{ transform: [{ rotate: plusTurn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] }) }] }}>
                <Icon name="add" size={IM(c) ? 24 : 28} color={IM(c) ? '#7c7c80' : C.strong} />
              </Animated.View>
            </Glass></Pressable>
          )}
          <Glass radius={pill ? 26 : 20} style={[st.box, pill && st.boxPill, IM(c) && st.imBox, st.glassBox]}>
            {pill && !editing ? (
              <Pressable hitSlop={8} onPress={togglePanel} style={st.inBtn}>
                <Animated.View style={{ transform: [{ rotate: plusTurn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] }) }] }}><Icon name="add" size={28} color={C.muted} /></Animated.View>
              </Pressable>
            ) : null}
            {pill || IM(c) ? null : emojiBtn}
            <TextInput
              ref={input}
              value={text}
              onChangeText={onType}
              onFocus={() => { setPanel(false); setEmoji(false); setStickers(false); }}
              placeholder={placeholder}
              placeholderTextColor={C.faint}
              multiline
              // (its own height: iPhone doesn't shrink a box back by itself once the text is sent)
              onContentSizeChange={(e) => setInputH(e.nativeEvent.contentSize.height)}
              style={[st.input, { height: text ? Math.min(130, Math.max(38, inputH + (IOS ? 18 : 14))) : 38 }]}
              keyboardAppearance={C.scheme}
              selectionColor={C.brand}
            />
            {pill ? (
              <>
                {editing ? null : <Pressable hitSlop={8} onPress={() => { haptic.light(); Keyboard.dismiss(); setPanel(false); setGifting(true); }} style={st.inBtn}><Icon name="card-giftcard" size={25} color={C.muted} /></Pressable>}
                {emojiBtn}
                {micBtn}
                <Pressable hitSlop={8} disabled={!has} onPress={send} style={st.inBtn}><Icon name={editing ? 'check' : 'send'} size={25} color={has ? C.brand : C.muted} /></Pressable>
              </>
            ) : IM(c) ? (has
              ? <Pressable hitSlop={8} onPress={send} style={st.imSend}><Icon name={editing ? 'check' : 'arrow-upward'} size={20} color="#fff" /></Pressable>
              : <>{micBtn}<Pressable hitSlop={8} onPress={toggleStickers} style={st.inBtn}>{stickers ? <Icon name="keyboard" size={23} color={C.brand} /> : <StickerIcon size={21} color="#abb0bc" />}</Pressable></>)
            : editing ? null : <>{micBtn}<Pressable hitSlop={8} onPress={toggleStickers} style={st.inBtn}>{stickers ? <Icon name="keyboard" size={23} color={C.brand} /> : <StickerIcon size={21} color={C.muted} />}</Pressable></>}
          </Glass>
          {pill || IM(c) ? null : <View style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View style={{ position: 'absolute', opacity: sendScale.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), transform: [{ scale: sendScale.interpolate({ inputRange: [0, 1], outputRange: [1, 0.4] }) }] }} pointerEvents={has ? 'none' : 'auto'}>
              <Pressable hitSlop={8} onPress={takePhoto} style={st.iconBtn}><Glass radius={20} style={st.glassCircle}><Icon name="photo-camera" size={23} color={C.strong} /></Glass></Pressable>
            </Animated.View>
            <Animated.View style={{ position: 'absolute', opacity: sendScale, transform: [{ scale: sendScale }] }} pointerEvents={has ? 'auto' : 'none'}>
              <Pressable onPress={send} style={[st.send, IM(c) && { width: 34, height: 34, borderRadius: 17, backgroundColor: '#0a7cff' }]}><Icon name={editing ? 'check' : IM(c) ? 'arrow-upward' : 'send'} size={IM(c) ? 21 : 19} color={IM(c) ? '#fff' : C.onBrand} /></Pressable>
            </Animated.View>
          </View>}
        </View>
        </View>
        </View>
        <AttachPanel open={panel} items={attachments} height={250 + insets.bottom} />
        <EmojiPicker inline visible={emoji} height={panelH} onPick={(e) => setText((v) => v + e)} />
        {/* (its search box typed in: the keyboard comes up under it, so the panel gets small) */}
        <StickerSheet panel height={kb ? 230 : panelH} visible={stickers} onClose={() => setStickers(false)} officialStickers={s.officialStickers} onPick={(x) => sendExtra({ sticker: x })} />
      </KeyboardAvoidingView>

      {/* (the streak pet sits in the chat, at the top right, not on the glass bar) */}
      {isDM(c) ? <View style={st.pet} pointerEvents="box-none"><Pet c={c} size={34} /></View> : null}
      {hold ? (
        <HoldMenu hold={hold} c={c} list={list} actions={holdActions} onClose={() => setHold(null)}
          onReact={(e) => react(hold.m, e)} onMore={() => setReacting(hold.m)} />
      ) : null}
      {/* Gift: a code you have (sent as its link, which shows as a card), or on Android buying one (the iPhone app sells nothing: App Store rules) */}
      <Sheet visible={gifting} onClose={() => setGifting(false)} header={<Text style={st.sheetTitle}>{t('Send a gift')}</Text>}>
        <View style={{ gap: 6, paddingBottom: 8 }}>
          {!IOS ? (
            <>
              <Pressable onPress={() => { setGifting(false); openPage('gift', c.id); }} style={st.giftOpt}><Icon name="card-giftcard" size={22} color="#ff375f" /><Text style={st.giftOptText}>{t('Buy a gift (a supporter tier)')}</Text></Pressable>
            </>
          ) : null}
          <Text style={st.giftHead}>{t('Your gift codes')}</Text>
          {myGifts === null ? <ActivityIndicator color={C.muted} /> : myGifts.length ? myGifts.map((g) => (
            <Pressable key={g.code} onPress={() => { setGifting(false); sendMessage(c.id, g.link, null); haptic.success(); }} style={st.giftOpt}>
              <Icon name={g.boosts ? 'diamond' : 'card-giftcard'} size={22} color={lookOf(g).color} />
              <Text style={st.giftOptText} numberOfLines={1}>{giftWhat(g)}</Text>
              <Icon name="send" size={18} color={C.muted} />
            </Pressable>
          )) : <Text style={{ color: C.muted, paddingHorizontal: 10 }}>{t('You have no gift codes to send. Get them in Tide.')}</Text>}
        </View>
      </Sheet>
      <GifSheet visible={gifs} onClose={() => setGifs(false)} onPick={(g) => sendExtra({ gif: g })} />
      <EmojiPicker visible={!!reacting} onClose={() => setReacting(null)} onPick={(e) => { const m = reacting; setReacting(null); if (m) react(m, e); }} />
      <Sheet visible={!!forwarding} onClose={() => setForwarding(null)} header={<Text style={st.sheetTitle}>{t('Forward to…')}</Text>}
        actions={forwarding ? sortedDMs().filter((x) => x.id !== c.id).slice(0, 7).map((x) => ({
          label: channelTitle(x), icon: x.type === 'group' ? 'people' : 'person',
          onPress: async () => { const r = await sendMessage(x.id, forwarding.content); if (!r?.error) haptic.success(); },
        })) : []} />
    </View>
  );
}

const st = StyleSheet.create({
  jumpWrap: { position: 'absolute', left: 0, right: 0, bottom: 12, alignItems: 'center' },
  jump: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 16, borderRadius: 19, backgroundColor: C.brand, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 5 },
  jumpText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  skRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  skAvatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.08)' },
  skBar: { height: 11, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.08)' },
  dRow: { flexDirection: 'row', gap: 12, paddingLeft: 14, paddingRight: 14, paddingVertical: 2 },
  dReply: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingLeft: 72, paddingRight: 14, marginBottom: 5 },
  dSpine: { position: 'absolute', left: 36, top: 10, width: 30, bottom: -4, borderLeftWidth: 2, borderTopWidth: 2, borderTopLeftRadius: 9, borderColor: 'rgba(255,255,255,0.28)' },
  dReplyText: { flex: 1, color: C.muted, fontSize: 14.5, lineHeight: 20 },
  dTitle: { flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: 260 },
  dTitleText: { color: C.strong, fontSize: 18, fontWeight: '700', flexShrink: 1 },
  dMention: { backgroundColor: 'rgba(250,166,26,0.1)', borderLeftWidth: 3, borderLeftColor: '#faa61a', paddingLeft: 11 },
  dPic: { width: 46 },
  dHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 1 },
  dName: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
  dTime: { color: C.muted, fontSize: 13 },
  dText: { color: C.text, fontSize: 17, lineHeight: 24 },
  dEdited: { color: C.faint, fontSize: 11.5 },
  flatLifted: { padding: 10, borderRadius: 14, backgroundColor: C.bg2 },
  giftOpt: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 10, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)' },
  giftOptText: { flex: 1, color: C.strong, fontSize: 15.5, fontWeight: '600' },
  giftHead: { color: C.muted, fontSize: 12.5, fontWeight: '700', textTransform: 'uppercase', marginTop: 8, marginLeft: 6 },
  pet: { position: 'absolute', top: 6, right: 6, zIndex: 5 },
  sugg: { marginHorizontal: 8, marginBottom: 6, borderRadius: 16, backgroundColor: C.bg2, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  suggRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 12, minHeight: 52 },
  suggIc: { width: 30, height: 30, borderRadius: 15, backgroundColor: C.bg1, alignItems: 'center', justifyContent: 'center' },
  suggLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  suggName: { color: C.strong, fontSize: 15.5, fontWeight: '700' },
  suggUsage: { color: C.muted, fontSize: 13, fontWeight: '400' },
  suggSub: { color: C.muted, fontSize: 13 },
  suggRight: { color: C.faint, fontSize: 12.5, maxWidth: 110 },
  more: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  moreText: { color: '#fff', fontSize: 28, fontWeight: '700' },
  who: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4, paddingHorizontal: 4, borderRadius: 10, maxWidth: 230 },
  headName: { color: C.strong, fontSize: 16.5, fontWeight: '700' },
  headSub: { color: C.muted, fontSize: 12.5 },
  hash: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.bg1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, paddingHorizontal: 10 },
  bubble: { paddingHorizontal: 11, paddingTop: 6, paddingBottom: 7, borderRadius: 18, minWidth: 60 },
  // (NonUnified UI's chats)
  imState: { color: '#909093', fontSize: 11, fontWeight: '500', marginTop: 4, marginRight: 2 },
  imWhen: { alignSelf: 'center', textAlign: 'center', color: '#909093', fontSize: 10, lineHeight: 12.5, marginTop: 18, marginBottom: 12 },
  imBubble: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, minWidth: 0, maxWidth: 274 },
  imText: { fontSize: 15, lineHeight: 18.75 },
  imPlus: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.scheme === 'light' ? '#e9e9eb' : '#2c2c2e', marginBottom: 1 },
  imSend: { width: 28, height: 28, borderRadius: 14, backgroundColor: IM_BLUE, alignItems: 'center', justifyContent: 'center', margin: 3 },
  imCount: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 6 },
  imCountText: { color: IM_TINT, fontSize: 12, fontWeight: '600' },
  imPicShadow: { borderRadius: 30, shadowColor: '#a6a6a6', shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 4 },
  imTop: { borderBottomWidth: 0.5, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 6, zIndex: 2 },
  imBack: { position: 'absolute', left: 6, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  imVideo: { position: 'absolute', right: 12, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  imTopName: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  imTopNameText: { color: C.scheme === 'light' ? '#000' : C.strong, fontSize: 10, lineHeight: 15, maxWidth: 220 },
  imWho: { alignItems: 'center', gap: 2 },
  imName: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: -6, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 13, backgroundColor: C.scheme === 'light' ? 'rgba(255,255,255,0.92)' : 'rgba(58,58,62,0.92)', shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  imNameText: { color: C.strong, fontSize: 13.5, fontWeight: '700', maxWidth: 170 },
  imRound: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.scheme === 'light' ? 'rgba(255,255,255,0.92)' : 'rgba(58,58,62,0.92)', alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  imBox: { backgroundColor: C.scheme === 'light' ? '#fff' : C.bg, borderWidth: 1, borderColor: C.scheme === 'light' ? '#c5c5c7' : 'rgba(255,255,255,0.2)', borderRadius: 18, minHeight: 36, paddingLeft: 12, alignItems: 'center' },
  mine: { backgroundColor: MINE },
  theirs: { backgroundColor: THEIRS },
  mention: { borderWidth: 1.5, borderColor: C.yellow },
  bName: { color: C.brand, fontSize: 12.5, fontWeight: '700', flexShrink: 1 },
  bNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginLeft: 12, marginBottom: 2 },
  botTag: { paddingHorizontal: 4, height: 15, borderRadius: 4, backgroundColor: '#5865f2', justifyContent: 'center' },
  botTagText: { color: '#fff', fontSize: 9.5, fontWeight: '800' },
  pill: { alignSelf: 'center', marginTop: 14, marginBottom: 4, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 10, backgroundColor: C.bg2 },
  pillText: { color: C.muted, fontSize: 12.5, fontWeight: '600' },
  text: { color: C.strong, fontSize: 16.5, lineHeight: 22 },
  spacer: { fontSize: 11, lineHeight: 22 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  metaIn: { position: 'absolute', right: 9, bottom: 5 },
  metaUnder: { marginTop: 2, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.35)' },
  metaFloat: { position: 'absolute', right: 6, bottom: 6, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.38)' },
  metaPhoto: {},
  metaText: { fontSize: 11, fontWeight: '500' },
  tagLine: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 },
  tagLineText: { color: C.muted, fontSize: 13, fontWeight: '600' },
  flash: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(167, 139, 250, 0.18)', borderRadius: 8 },
  quote: { minWidth: 190, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 8, borderLeftWidth: 3.5, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.22)', paddingLeft: 8, paddingRight: 5, paddingVertical: 5, marginBottom: 5, marginTop: 1, overflow: 'hidden' },
  quoteFlat: { backgroundColor: C.bg1, alignSelf: 'stretch', maxWidth: 320, marginBottom: 2 },
  quotePic: { width: 38, height: 38, borderRadius: 6, backgroundColor: C.bg2 },
  quoteName: { fontSize: 13, fontWeight: '700' },
  quoteText: { color: 'rgba(255,255,255,0.72)', fontSize: 13.5 },
  reacts: { flexDirection: 'row', flexWrap: 'wrap', gap: 3, marginTop: -6, marginHorizontal: 8, zIndex: 2 },
  tapbacks: { position: 'absolute', top: -18, flexDirection: 'row', zIndex: 3 },
  tapback: { minWidth: 32, height: 30, paddingHorizontal: 6, borderRadius: 15, borderWidth: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  tapN: { color: C.strong, fontSize: 11, fontWeight: '700' },
  reactsFlat: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 7, marginBottom: 2 },
  reactFlat: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, height: 34, borderRadius: 10, backgroundColor: C.bg1, borderWidth: 1, borderColor: 'transparent' },
  react: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, height: 24, borderRadius: 12, backgroundColor: C.bg2, borderWidth: 2, borderColor: C.bg },
  reactN: { color: C.muted, fontSize: 12.5, fontWeight: '700' },
  typing: { flexDirection: 'row', gap: 5, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 13, minWidth: 0 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#b5b9c0' },
  poll: { marginTop: 4, padding: 10, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.2)', gap: 6, width: 260 },
  pollQ: { color: C.strong, fontSize: 15.5, fontWeight: '700', marginBottom: 2 },
  pollOpt: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' },
  pollFill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.06)' },
  pollText: { flex: 1, color: C.text, fontSize: 14.5 },
  pollN: { color: C.muted, fontSize: 13, fontWeight: '700' },
  pollFoot: { color: C.muted, fontSize: 12.5, marginTop: 2 },
  start: { alignItems: 'center', paddingVertical: 28, paddingHorizontal: 24, gap: 6 },
  startTitle: { color: C.strong, fontSize: 22, fontWeight: '800', marginTop: 8 },
  startText: { color: C.muted, fontSize: 14, textAlign: 'center' },
  replyBar: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 10, marginTop: 6, paddingRight: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: C.bg1, overflow: 'hidden' },
  replyLine: { width: 4, alignSelf: 'stretch', backgroundColor: C.brand, marginRight: 2 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, paddingHorizontal: 8, paddingTop: 7 },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  glassCircle: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  glassBox: { backgroundColor: 'transparent', borderWidth: 0 },
  iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  boxPill: { borderRadius: 26, minHeight: 52, alignItems: 'center', paddingLeft: 6, paddingRight: 8, marginHorizontal: 4, gap: 2 },
  box: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', minHeight: 40, borderRadius: 20, backgroundColor: C.bg1, paddingLeft: 14, paddingRight: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.08)' },
  input: { flex: 1, minHeight: 38, maxHeight: 130, color: C.strong, fontSize: 16.5, paddingTop: IOS ? 9 : 7, paddingBottom: IOS ? 9 : 7 },
  inBtn: { width: 34, height: 38, alignItems: 'center', justifyContent: 'center' },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  swipeIc: { position: 'absolute', left: 8, top: 0, bottom: 0, justifyContent: 'center' },
  swipeCircle: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  atts: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingTop: 10 },
  att: { width: 72, height: 72, borderRadius: 12, backgroundColor: C.bg1 },
  attVid: { backgroundColor: '#2a1f3a', alignItems: 'center', justifyContent: 'center', gap: 3 },
  attVidText: { color: '#fff', fontSize: 10.5, fontWeight: '700', textAlign: 'center', paddingHorizontal: 3 },
  attX: { position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.75)', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: C.bg },
  panel: { backgroundColor: C.bg2, borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: 'hidden' },
  panelGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, paddingTop: 22, rowGap: 20 },
  panelItem: { width: '25%', alignItems: 'center', gap: 8 },
  panelBtn: { width: 62, height: 62, borderRadius: 31, backgroundColor: C.bg1, alignItems: 'center', justifyContent: 'center' },
  panelLabel: { color: C.text, fontSize: 13, fontWeight: '500' },
  bar: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 2, height: 52, paddingHorizontal: 6, borderRadius: 26, backgroundColor: C.bg2 },
  barBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  barOn: { backgroundColor: 'rgba(255,255,255,0.14)' },
  barPlus: { backgroundColor: 'rgba(255,255,255,0.08)', width: 36, height: 36, marginLeft: 2 },
  menu: { position: 'absolute', width: 230, borderRadius: 14, backgroundColor: C.bg2, paddingVertical: 4, overflow: 'hidden' },
  menuRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 46, paddingHorizontal: 16 },
  menuLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.1)' },
  menuText: { color: C.strong, fontSize: 16 },
  sheetTitle: { color: C.muted, fontSize: 13, fontWeight: '700', textAlign: 'center', marginBottom: 6 },
});
