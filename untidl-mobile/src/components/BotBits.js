// What bots write besides words, as the web app draws it (public/js/bots.js): embeds (a coloured edge, author, title,
// text, fields, a picture, a footer), cards (rank, welcome, profile), buttons (component:click; a link button opens
// the link), "Ali used /rank" over a command's answer, and "Only you can see this" under an answer meant for one.
import { useState } from 'react';
import { Dimensions, Linking, Pressable, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Text } from './Txt';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { C, LANG, url } from '../lib/config';
import { req, user } from '../lib/data';
import { clock, uname } from '../lib/format';
import { Avatar, Icon, haptic } from './ui';
import MessageText, { Emoji } from './MessageText';
import { t } from '../lib/i18n';

/** an embed's colour, faint, behind it (as its edge is the colour itself) */
const tint = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c + '1f' : 'rgba(0,0,0,0.22)');
const pic = (src) => (/^https?:/.test(src || '') ? src : url(src));
const fmt = (n) => Number(n || 0).toLocaleString(LANG === 'tr' ? 'tr-TR' : 'en-US');
const pct = (a, b) => `${Math.max(0, Math.min(100, Math.round((a / Math.max(1, b)) * 100)))}%`;
// (a fixed width: inside a bubble that fits its words, the text would otherwise be squeezed to one letter a line)
const WIDTH = Math.min(310, Dimensions.get('window').width * 0.74);
const BTN = { primary: '#5865f2', success: '#248046', danger: '#da373c', secondary: 'rgba(255,255,255,0.12)', link: 'rgba(255,255,255,0.12)' };

function Embed({ e }) {
  const fields = e.fields || [];
  return (
    <View style={[st.embed, { borderLeftColor: e.color || '#5865f2', backgroundColor: tint(e.color) }]}>
      <View style={{ flex: 1, gap: 5 }}>
        {e.author?.name ? (
          <View style={st.author}>
            {e.author.icon ? <Image source={{ uri: pic(e.author.icon) }} style={st.authorPic} /> : null}
            <Text style={st.authorName} numberOfLines={1}>{e.author.name}</Text>
          </View>
        ) : null}
        {e.title ? <MessageText text={e.title} style={[st.title, e.url && { color: '#5aa2ff' }]} /> : null}
        {e.description ? <MessageText text={e.description} style={st.desc} /> : null}
        {fields.length ? (
          <View style={st.fields}>
            {fields.map((f, i) => (
              <View key={i} style={f.inline ? st.inline : st.full}>
                <MessageText text={f.name || ''} style={st.fname} />
                <MessageText text={f.value || ''} style={st.fval} />
              </View>
            ))}
          </View>
        ) : null}
        {e.image ? <Image source={{ uri: pic(e.image) }} style={st.image} contentFit="cover" /> : null}
        {e.footer || e.ts ? <Text style={st.footer}>{[e.footer, e.ts && clock(e.ts)].filter(Boolean).join(' • ')}</Text> : null}
      </View>
      {e.thumbnail ? <Image source={{ uri: pic(e.thumbnail) }} style={st.thumb} contentFit="cover" /> : null}
    </View>
  );
}

const Bar = ({ a, b, color }) => <View style={st.bar}><View style={[st.barFill, { width: pct(a, b), backgroundColor: color }]} /></View>;

function Card({ c }) {
  const u = c.user || {};
  const color = c.color || '#5865f2';
  const name = u.displayName || u.username || '';
  if (c.kind === 'rank') {
    return (
      <View style={[st.card, { borderColor: color }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar u={{ ...u, status: 'offline' }} size={56} frame={false} />
          <View style={{ flex: 1 }}>
            <Text style={st.cardName} numberOfLines={1}>{name}</Text>
            <Text style={st.cardSmall}>@{u.username}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={st.cardSmall}>{t('RANK')} <Text style={st.cardBig}>#{fmt(c.rank)}</Text></Text>
            <Text style={[st.cardSmall, { color }]}>{t('LEVEL')} <Text style={[st.cardBig, { color }]}>{fmt(c.level)}</Text></Text>
          </View>
        </View>
        <View style={st.xpRow}><Text style={st.cardSmall}>{fmt(c.xp)} / {fmt(c.need)} XP</Text><Text style={st.cardSmall}>{t('{n} messages', { n: fmt(c.msgs) })}</Text></View>
        <Bar a={c.xp} b={c.need} color={color} />
        {/* (AutoMod's /profile: how many warnings it gave them here) */}
        {c.warnings != null ? <Text style={[st.cardSmall, c.warnings ? { color: '#faa61a' } : null]}>⚠️ {t('Warnings: {n}', { n: fmt(c.warnings) })}</Text> : null}
      </View>
    );
  }
  if (c.kind === 'welcome') {
    return (
      <View style={[st.card, { borderColor: color, alignItems: 'center', gap: 6 }]}>
        <Avatar u={{ ...u, status: 'offline' }} size={72} frame={false} />
        <Text style={[st.cardBig, { color, letterSpacing: 1 }]}>{c.title}</Text>
        <Text style={st.cardName}>{name}</Text>
        {c.text ? <Text style={st.cardSmall}>{c.text}</Text> : null}
      </View>
    );
  }
  if (c.kind === 'profile') {
    return (
      <View style={[st.card, { borderColor: color, gap: 8 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar u={{ ...u, status: 'offline' }} size={56} frame={false} />
          <View style={{ flex: 1 }}><Text style={st.cardName} numberOfLines={1}>{name}</Text><Text style={st.cardSmall}>@{u.username}</Text></View>
        </View>
        {c.about ? <Text style={st.desc} numberOfLines={3}>{c.about.slice(0, 140)}</Text> : null}
        <View style={st.stats}>
          {[['LEVEL', fmt(c.level)], ['RANK', `#${fmt(c.rank)}`], ['CREDITS', `💳 ${fmt(c.credits)}`], ['REP', `🎖️ ${fmt(c.rep)}`]].map(([k, v]) => (
            <View key={k} style={{ alignItems: 'center' }}><Text style={st.cardSmall}>{t(k)}</Text><Text style={st.cardBig}>{v}</Text></View>
          ))}
        </View>
        <Bar a={c.xp} b={c.need} color={color} />
      </View>
    );
  }
  return null;
}

function Buttons({ m, list }) {
  const [busy, setBusy] = useState(null);
  const press = async (b) => {
    haptic.light();
    if (b.url) return Linking.openURL(b.url).catch(() => {});
    setBusy(b.id);
    const r = await req('component:click', { channelId: m.channelId, messageId: m.id, id: b.id, lang: LANG });
    setBusy(null);
    if (r.error) Alert.alert('ReTidl', t(r.error));
  };
  return (
    <View style={st.buttons}>
      {list.map((b, i) => (
        <Pressable key={b.id || b.url || i} disabled={b.disabled || busy === b.id} onPress={() => press(b)}
          style={({ pressed }) => [st.btn, { backgroundColor: BTN[b.style] || BTN.secondary }, (b.disabled || busy === b.id) && { opacity: 0.5 }, pressed && { transform: [{ scale: 0.96 }] }]}>
          {b.emoji ? <Emoji e={b.emoji} size={17} /> : null}
          <Text style={st.btnText} numberOfLines={1}>{b.label}</Text>
          {b.url ? <Icon name="open-in-new" size={14} color="#fff" /> : null}
        </Pressable>
      ))}
    </View>
  );
}

/** the embed, card and buttons of a bot's message */
export default function BotBits({ m }) {
  if (!m.embed && !m.card && !m.components?.length) return null;
  return (
    <View style={{ gap: 6, marginTop: m.content ? 6 : 0, width: WIDTH }}>
      {m.card ? <Card c={m.card} /> : null}
      {m.embed ? <Embed e={m.embed} /> : null}
      {m.components?.length ? <Buttons m={m} list={m.components} /> : null}
    </View>
  );
}

/** "Ali used /rank", over a bot's answer to a command */
export function Used({ m }) {
  if (!m.interaction?.name) return null;
  const u = user(m.interaction.userId);
  return (
    <Pressable onPress={() => router.push(`/user/${u.id}`)} style={st.used}>
      <Avatar u={u} size={16} frame={false} />
      <Text style={st.usedText} numberOfLines={1}><Text style={{ fontWeight: '700', color: C.text }}>{uname(u)}</Text> {t('used')} <Text style={{ color: C.brand, fontWeight: '700' }}>/{m.interaction.name}</Text></Text>
    </Pressable>
  );
}

export const OnlyYou = () => (
  <View style={st.used}><Icon name="visibility" size={13} color={C.muted} /><Text style={st.usedText}>{t('Only you can see this')}</Text></View>
);

const st = StyleSheet.create({
  embed: { flexDirection: 'row', gap: 10, padding: 11, borderRadius: 10, borderLeftWidth: 4, backgroundColor: 'rgba(0,0,0,0.22)', width: '100%' },
  author: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  authorPic: { width: 20, height: 20, borderRadius: 10 },
  authorName: { color: C.strong, fontSize: 13, fontWeight: '700', flexShrink: 1 },
  title: { color: C.strong, fontSize: 15.5, fontWeight: '800' },
  desc: { color: C.text, fontSize: 14.5, lineHeight: 20 },
  fields: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 8 },
  inline: { minWidth: 90, flexGrow: 1, flexBasis: '28%' },
  full: { width: '100%' },
  fname: { color: C.strong, fontSize: 13.5, fontWeight: '800' },
  fval: { color: C.text, fontSize: 14, lineHeight: 19 },
  image: { width: '100%', height: 170, borderRadius: 8, marginTop: 4 },
  thumb: { width: 64, height: 64, borderRadius: 8 },
  footer: { color: C.muted, fontSize: 12 },
  card: { padding: 12, borderRadius: 14, borderWidth: 1.5, backgroundColor: 'rgba(0,0,0,0.25)', width: '100%', gap: 8 },
  cardName: { color: C.strong, fontSize: 17, fontWeight: '800' },
  cardSmall: { color: C.muted, fontSize: 12.5, fontWeight: '600' },
  cardBig: { color: C.strong, fontSize: 18, fontWeight: '800' },
  xpRow: { flexDirection: 'row', justifyContent: 'space-between' },
  bar: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  stats: { flexDirection: 'row', justifyContent: 'space-between' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 10, maxWidth: 280 },
  btnText: { color: '#fff', fontSize: 14.5, fontWeight: '700', flexShrink: 1 },
  used: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4, maxWidth: 280 },
  usedText: { color: C.muted, fontSize: 12.5, flexShrink: 1 },
});
