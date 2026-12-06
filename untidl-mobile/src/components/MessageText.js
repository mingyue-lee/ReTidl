// A message's text: emoji as Twemoji pictures and servers' emoji as theirs (as on the web), @mentions and links
// coloured, **bold**, *italic*, `code`. (The web app's markdown is richer; this covers what people write on a phone.)
// A mention (@username, as the message box writes it, or a bot's <@id>) opens that person's profile.
import { Linking, Platform, Pressable, StyleSheet } from 'react-native';
import { Text } from './Txt';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { C, SERVER } from '../lib/config';
import { openPage } from '../lib/nav';
import { t } from '../lib/i18n';
import { S, req } from '../lib/data';
import { EMOJI, twemoji } from '../lib/emoji';
import { emojiUrl } from './ui';

const TOKEN = /(<:[a-z0-9_]{2,32}:[a-f0-9]{40}\.[a-z]+>|<@!?\d+>|<@&\d+>|<#\d+>|https?:\/\/[^\s<]+|@[a-z0-9_.]{2,32}|#[\p{L}\p{N}_-]{1,100}|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/giu;

// "#destekçi", "#davet"…: UnTidl's own pages, as on the web (markdown.js APP_LINKS): [what opens, its name, words]
export const APP_LINKS = [
  ['sub', 'Tide', ['destekçi', 'destekci', 'supporter']], ['invites', 'Invite Friends', ['davet', 'invite']], ['awards', 'Awards', ['ödüller', 'oduller', 'awards']],
  ['contests', 'Competitions', ['yarışmalar', 'yarismalar', 'competitions']], ['news', 'Announcements', ['duyurular', 'announcements']], ['clips', 'Clips', ['klipler', 'clips']],
  ['dalga', 'Dalga', ['dalga', 'waves']], ['store', 'Store', ['mağaza', 'magaza', 'store', 'shop']], ['unreads', 'UnReads', ['unreads', 'unread', 'reads']], ['friendtidl', 'FriendTidl', ['arkadaşbul', 'arkadasbul', 'friendtidl']], ['wrapped', 'Wrapped 2026', ['wrapped', 'yılım']], ['studio', 'UnTidl Studio', ['stüdyo', 'studyo', 'studio']], ['omtidl', 'OmTidl', ['omtidl']], ['tutorials', 'Tutorials', ['eğitimler', 'egitimler', 'tutorials']], ['download', 'Download', ['indir', 'download']],
];
const appLink = (w) => APP_LINKS.find(([, , words]) => words.includes(w.toLowerCase()) || words.includes(w.toLocaleLowerCase('tr-TR')));
export function openAppLink(tab) {
  if (tab === 'sub') return router.navigate('/support');
  if (tab === 'clips') return router.push('/capp');
  if (tab === 'friendtidl') return router.push('/capp/friends');
  if (tab === 'wrapped') return router.push('/wrapped');
  if (tab === 'download') return Linking.openURL(`${SERVER}/download`).catch(() => {});
  openPage(tab);
}

/** a link tapped in a message: UnTidl's own (a gift, a clip, a story) stay in the app; the rest go to the browser */
export function openLink(u) {
  const rd = u.match(/(?:untidl\.com|localhost:\d+)\/(?:reads\/|#unreads\/)(\d{6,})/);
  if (rd) return router.push({ pathname: '/urthread', params: { id: rd[1] } });
  const ours = u.startsWith(SERVER) || /^https?:\/\/(www\.)?untidl\.com\//i.test(u);
  let m;
  if (ours && (m = /\/gift\/([A-Z0-9]{4}(?:-[A-Z0-9]{4}){3})/.exec(u))) return import('./Gifts').then((g) => g.redeemCode(m[1]));
  if (ours && (m = /\/clip\/(\d{6,24})/.exec(u))) return router.push({ pathname: '/clipview', params: { id: m[1] } });
  if (ours && (m = /\/story\/(\d{6,24})/.exec(u))) return req('story:peek', { id: m[1] }).then((r) => (r.user ? router.push({ pathname: '/story', params: { uid: r.user.id } }) : null));
  Linking.openURL(u).catch(() => {});
}

/** the person "@name" means (the web's markdown.js: "@ali." at the end of a sentence is @ali) */
function byName(name) {
  const lower = name.toLowerCase();
  const all = [S.me, ...Object.values(S.users)];
  return all.find((u) => u?.username === lower) || all.find((u) => u?.username === lower.replace(/\.+$/, ''));
}

/** plain words with their emoji as pictures */
function withEmoji(text, size, key) {
  const out = [];
  let last = 0, i = 0;
  for (const m of text.matchAll(EMOJI)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(<Image key={`${key}e${i++}`} source={{ uri: twemoji(m[0]) }} style={{ width: size, height: size }} contentFit="contain" cachePolicy="memory-disk" />);
    last = m.index + m[0].length;
  }
  if (!out.length) return text;
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/**
 * A mention as a real button inside the text (a tap on a part of a text isn't reliable inside a bubble that is
 * also held for its menu): @someone opens their profile, #channel opens the channel.
 */
function Tag({ label, onPress, style, mine }) {
  const f = StyleSheet.flatten(style) || {};
  const size = f.fontSize || 16;
  return (
    <Pressable onPress={onPress} hitSlop={6} style={({ pressed }) => [{ transform: [{ translateY: size * 0.24 }] }, pressed && { opacity: 0.6 }]}>
      <Text style={[{ fontSize: size, lineHeight: f.lineHeight }, st.mention, mine && st.mentionMine]}>{label}</Text>
    </Pressable>
  );
}

export default function MessageText({ text, style, mine, big, numberOfLines, serverId, onHashtag }) {
  const parts = String(text || '').split(TOKEN).filter((x) => x !== '');
  const onlyEmoji = parts.length <= 3 && parts.every((p) => /^<:[a-z0-9_]{2,32}:/.test(p) || !p.replace(EMOJI, '').trim());
  const size = onlyEmoji || big ? 40 : 19;
  return (
    <Text style={style} numberOfLines={numberOfLines}>
      {parts.map((p, i) => {
        let m;
        if ((m = /^<:([a-z0-9_]{2,32}):([a-f0-9]{40}\.[a-z]+)>$/i.exec(p))) return <Image key={i} source={{ uri: emojiUrl(m[2]) }} style={{ width: size, height: size }} contentFit="contain" />;
        if ((m = /^<@!?(\d+)>$/.exec(p))) { const id = m[1]; return <Tag key={i} style={style} mine={mine} onPress={() => router.push(`/user/${id}`)} label={`@${(S.users[id] || (S.me?.id === id ? S.me : null))?.displayName || S.users[id]?.username || '…'}`} />; }
        if ((m = /^@([a-z0-9_.]{2,32})$/i.exec(p))) {
          const lower = m[1].toLowerCase();
          if (lower === 'everyone' || lower === 'here') return <Text key={i} style={[st.mention, mine && st.mentionMine]}>{p}</Text>;
          const u = byName(m[1]);
          if (!u) return <Text key={i}>{p}</Text>;
          const dot = u.username !== lower ? m[1].match(/\.+$/)[0] : ''; // (the full stop after the name stays a full stop)
          return <Text key={i}><Tag style={style} mine={mine} onPress={() => router.push(`/user/${u.id}`)} label={`@${u.displayName || u.username}`} />{dot}</Text>;
        }
        // #channel: a channel of this server by its name (as the web's markdown.js)
        if ((m = /^#([\p{L}\p{N}_-]{1,100})$/u.exec(p))) {
          // (a clip's caption: every #tag goes to its page)
          if (onHashtag) { const tag = m[1]; return <Text key={i} suppressHighlighting={false} style={{ fontWeight: '800', color: '#bfe0ff' }} onPress={() => onHashtag(tag)}>{p}</Text>; }
          const ch = serverId && (S.servers[serverId]?.channels || []).map((id) => S.channels[id]).find((x) => x?.name === m[1]);
          const app = !ch && appLink(m[1]);
          if (app) return <Tag key={i} style={style} mine={mine} onPress={() => openAppLink(app[0])} label={`#${t(app[1])}`} />;
          if (!ch) return <Text key={i}>{p}</Text>;
          return <Tag key={i} style={style} mine={mine} onPress={() => router.push(`/chat/${ch.id}`)} label={`#${ch.name}`} />;
        }
        if (/^<@&\d+>$/.test(p)) return <Text key={i} style={{ color: C.brand, fontWeight: '600' }}>@rol</Text>;
        if ((m = /^<#(\d+)>$/.exec(p))) { const id = m[1]; return <Tag key={i} style={style} mine={mine} onPress={() => router.push(`/chat/${id}`)} label={`#${S.channels[id]?.name || '…'}`} />; }
        if (/^https?:\/\//i.test(p)) return <Text key={i} style={{ color: mine ? '#fff' : '#5aa2ff', textDecorationLine: 'underline' }} onPress={() => openLink(p)}>{p}</Text>;
        if ((m = /^\*\*([^*]+)\*\*$/.exec(p))) return <Text key={i} style={{ fontWeight: '700' }}>{withEmoji(m[1], size, i)}</Text>;
        if ((m = /^\*([^*]+)\*$/.exec(p))) return <Text key={i} style={{ fontStyle: 'italic' }}>{withEmoji(m[1], size, i)}</Text>;
        if ((m = /^`([^`]+)`$/.exec(p))) return <Text key={i} style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', backgroundColor: 'rgba(0,0,0,0.25)' }}>{m[1]}</Text>;
        return <Text key={i}>{withEmoji(p, size, i)}</Text>;
      })}
    </Text>
  );
}

const st = {
  mention: { color: C.brand, fontWeight: '700', backgroundColor: 'rgba(139,92,246,0.16)' },
  mentionMine: { color: '#fff', backgroundColor: 'rgba(255,255,255,0.18)' },
};

/** an emoji on its own (a reaction, the picker): a Twemoji picture, or a server's emoji token's picture */
export function Emoji({ e, size = 22 }) {
  const custom = /^<:[a-z0-9_]{2,32}:([a-f0-9]{40}\.[a-z]+)>$/i.exec(e);
  return <Image source={{ uri: custom ? emojiUrl(custom[1]) : twemoji(e) }} style={{ width: size, height: size }} contentFit="contain" cachePolicy="memory-disk" />;
}
