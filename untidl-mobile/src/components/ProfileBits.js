// The parts of a profile, as the web app's (public/js/profile.js): the moving effect (Tide Pro), badges, the profile tag,
// likes from friends, social links, games and films as covers, songs (tap to hear them), friends and servers in common.
import { useEffect, useState } from 'react';
import { Animated, Easing, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Text } from './Txt';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useVideoPlayer } from 'expo-video';
import { solo, useStopWhenAway } from '../lib/playing';
import { LinearGradient } from 'expo-linear-gradient';
import { C, url } from '../lib/config';
import { S, changed, req, user } from '../lib/data';
import { uname } from '../lib/format';
import { Avatar, Icon, haptic } from './ui';
import { Emoji } from './MessageText';
import { t } from '../lib/i18n';

const pic = (src) => (/^https?:/.test(src || '') ? src : url(src));
const hue = (name) => [...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 360;

// each effect: how its bits look ([colour, size, square?]) and where they go (up, down, or twinkling in place)
const FX = {
  sparkle: { to: 'stay', bits: [['#fff', 3], ['#ffe796', 4]] },
  stars: { to: 'stay', bits: [['#fff', 2.5], ['#c8d2ff', 3]], under: ['rgba(40,30,110,0.35)', 'transparent'] },
  snow: { to: 'down', bits: [['#fff', 5], ['rgba(255,255,255,0.6)', 3]] },
  rain: { to: 'down', fast: true, bits: [['rgba(170,200,255,0.6)', 2, 'line']] },
  confetti: { to: 'down', bits: [['#ff5f6d', 6, 'box'], ['#ffc371', 6, 'box'], ['#4cc9ff', 6, 'box'], ['#5cff9d', 6, 'box'], ['#c86bff', 6, 'box']] },
  sakura: { to: 'down', bits: [['#ffb7d0', 8, 'box']] },
  hearts: { to: 'up', text: '❤', bits: [['#ff6b9a', 13]] },
  embers: { to: 'up', bits: [['#ffaa3c', 4], ['#ff5a28', 3]], under: ['transparent', 'rgba(255,80,20,0.18)'] },
  bubbles: { to: 'up', bits: [['rgba(160,230,255,0.55)', 12, 'ring'], ['rgba(200,240,255,0.45)', 7, 'ring']] },
  fireflies: { to: 'stay', bits: [['#e8ff8a', 4], ['#b187fa', 3]], under: ['rgba(20,50,20,0.25)', 'transparent'] },
  fog: { to: 'stay', bits: [['rgba(225,232,240,0.34)', 70], ['rgba(225,232,240,0.26)', 110]], under: ['transparent', 'rgba(205,216,228,0.4)'] },
  lightning: { to: 'stay', fast: true, text: '⚡', bits: [['#ffe14d', 22]] },
  galaxy: { to: 'stay', bits: [['#fff', 2.5], ['#d7b8ff', 3]], under: ['rgba(90,30,160,0.35)', 'rgba(200,50,140,0.18)'] },
  autumn: { to: 'down', bits: [['#e8732a', 8, 'box'], ['#c9432b', 8, 'box'], ['#e0a52a', 7, 'box']] },
  matrix: { to: 'down', fast: true, text: '1', bits: [['#4dff88', 12], ['#1fbf5a', 11]] },
  runes: { to: 'stay', text: 'ᚱ', bits: [['#a9c8ff', 16], ['#d5b8ff', 14]] },
  waves: { to: 'up', bits: [['rgba(120,210,255,0.5)', 10, 'ring']], under: ['transparent', 'rgba(30,120,200,0.3)'] },
  bats: { to: 'up', text: '🦇', bits: [['#fff', 14]] },
  sunbeams: { to: 'stay', bits: [['rgba(255,230,160,0.18)', 40]], under: ['rgba(255,210,120,0.2)', 'transparent'] },
};

function Bit({ fx, i, w, h }) {
  const [v] = useState(() => new Animated.Value(0));
  const [seed] = useState(() => ({ x: ((i * 37) % 100) / 100, y: ((i * 61) % 100) / 100 }));
  useEffect(() => {
    const go = Animated.loop(Animated.timing(v, { toValue: 1, duration: ((fx.fast ? 1300 : 5200) + (i % 5) * 700) * Math.max(1, h / 460), delay: (i % 7) * 260, easing: Easing.linear, useNativeDriver: true }));
    go.start();
    return () => go.stop();
  }, [v, fx, i, h]);
  const [color, size, kind] = fx.bits[i % fx.bits.length];
  const x = seed.x * w;
  const style = fx.to === 'stay'
    ? { top: seed.y * h, opacity: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 0] }), transform: [{ scale: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.5, 1, 0.5] }) }] }
    : { top: 0, opacity: v.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 1, 1, 0] }), transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: fx.to === 'down' ? [-10, h] : [h, -10] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', kind === 'box' ? '300deg' : '0deg'] }) }] };
  if (fx.text) return <Animated.Text style={[{ position: 'absolute', left: x, color, fontSize: size }, style]}>{fx.text}</Animated.Text>;
  const shape = kind === 'line' ? { width: 1.5, height: 14 } : kind === 'box' ? { width: size, height: size * 0.6 } : kind === 'ring' ? { width: size, height: size, borderRadius: size, borderWidth: 1, borderColor: color } : { width: size, height: size, borderRadius: size };
  return <Animated.View style={[{ position: 'absolute', left: x }, shape, kind !== 'ring' && { backgroundColor: color }, style]} />;
}

function Aurora({ w, h }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const go = Animated.loop(Animated.sequence([Animated.timing(v, { toValue: 1, duration: 7000, useNativeDriver: true }), Animated.timing(v, { toValue: 0, duration: 7000, useNativeDriver: true })]));
    go.start();
    return () => go.stop();
  }, [v]);
  return (
    <Animated.View style={{ position: 'absolute', top: 0, left: -w, width: w * 3, height: h, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-w * 0.6, w * 0.6] }) }] }}>
      <LinearGradient start={{ x: 0, y: 0.3 }} end={{ x: 1, y: 0.7 }} colors={['transparent', 'rgba(120,255,200,0.2)', 'rgba(120,170,255,0.22)', 'rgba(220,130,255,0.18)', 'transparent']} style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

/** the moving effect over a profile */
export function ProfileFx({ effect, w, h }) {
  if (effect === 'aurora') return <View pointerEvents="none" style={[st.fx, { height: h }]}><Aurora w={w} h={h} /></View>;
  if (effect === 'neon') return <View pointerEvents="none" style={[st.fx, { height: h, borderWidth: 2, borderColor: 'rgba(255,80,200,0.75)' }]} />;
  const fx = FX[effect];
  if (!fx) return null;
  return (
    <View pointerEvents="none" style={[st.fx, { height: h }]}>
      {fx.under ? <LinearGradient colors={fx.under} style={StyleSheet.absoluteFill} /> : null}
      {Array.from({ length: fx.fast ? 22 : 16 }, (_, i) => <Bit key={i} fx={fx} i={i} w={w} h={h} />)}
    </View>
  );
}

const BADGES = {
  verified: ['Verified', 'verified', '#4ea4ff'], sup1: ['Tide Basic', 'favorite', '#cd7f32'], sup2: ['Tide Plus', 'favorite', '#c0c7d1'], sup3: ['Tide Pro', 'workspace-premium', '#ffd24a'],
  founder: ['ReTidl Founder', 'workspace-premium', '#f0b232'], mod: ['ReTidl Moderator', 'shield', '#8b5cf6'], modmonth: ['Best Mod of the Month', 'star', '#ffb300'],
  ambassador: ['ReTidl Ambassador', 'campaign', '#f0883e'], invited: ['Joined via an Ambassador Code', 'badge', '#4ea4ff'], early: ['Early Supporter', 'auto-awesome', '#a78bfa'],
  owner: ['Server Owner', 'diamond', '#f47fff'], guide: ['Guide', 'explore', '#2bc4b6'], pride: ['Prideful', 'looks', '#ff6bd6'], nominated: ["ReTidl's Pick", 'star', '#ff9f1a'],
  donor: ['Donated to ReTidl', 'favorite', '#4cc9ff'], social: ['Social Butterfly', 'people', '#3ba55c'], gamer: ['Collector', 'sports-esports', '#00a8fc'],
};

/** the badges; tapping one says what it is */
export function Badges({ u }) {
  const list = (u.badges || []).filter((b) => BADGES[b]);
  if (!list.length) return null;
  return (
    <View style={st.badges}>
      {list.map((b) => {
        const [label, icon, color] = BADGES[b];
        return <Pressable key={b} hitSlop={4} onPress={() => { haptic.light(); Alert.alert(t(label)); }} style={st.badge}><Icon name={icon} size={18} color={color} /></Pressable>;
      })}
    </View>
  );
}

export const Tag = ({ u }) => (u.tag?.text ? (
  <View style={st.tag}>
    {u.tag.emoji ? <Emoji e={u.tag.emoji} size={13} /> : null}
    <Text style={st.tagText}>{u.tag.text}</Text>
  </View>
) : null);

/** likes on the profile (friends can like or dislike it) and all the likes on their clips */
export function Votes({ id }) {
  const [x, setX] = useState(null);
  useEffect(() => { req('profile:likes', { userId: id }).then((r) => !r.error && setX(r)); }, [id]);
  if (!x) return null;
  const vote = async (v) => {
    haptic.light();
    const r = await req('profile:vote', { userId: id, vote: x.myVote === v ? 0 : v });
    if (r.error) Alert.alert('ReTidl', t(r.error)); else setX(r);
  };
  return (
    <View style={st.votes}>
      {x.canVote ? <Pressable onPress={() => vote(1)} hitSlop={8}><Icon name="thumb-up" size={18} color={x.myVote === 1 ? C.green : C.muted} /></Pressable> : null}
      <Text style={st.voteN}>{x.likes == null ? t('Likes Hidden') : x.likes === 1 ? t('1 like') : t('{n} likes', { n: x.likes })}</Text>
      {x.canVote ? <Pressable onPress={() => vote(-1)} hitSlop={8}><Icon name="thumb-down" size={18} color={x.myVote === -1 ? C.red : C.muted} /></Pressable> : null}
      {x.clipLikes ? <View style={st.clipLikes}><Icon name="favorite" size={14} color="#fe2c55" /><Text style={st.voteN}>{t('{n} clip likes', { n: x.clipLikes })}</Text></View> : null}
    </View>
  );
}

const SITES = [
  ['youtube', 'YouTube', '#ff0033', (h) => `https://www.youtube.com/${h}`], ['tiktok', 'TikTok', '#fe2c55', (h) => `https://www.tiktok.com/@${h}`],
  ['instagram', 'Instagram', '#d6249f', (h) => `https://www.instagram.com/${h}/`], ['github', 'GitHub', '#6e7681', (h) => `https://github.com/${h}`], ['x', 'X', '#000', (h) => `https://x.com/${h}`],
];
const SAFE = /^[A-Za-z0-9_.@/-]+$/;

export const Section = ({ title, children }) => <View style={st.section}><Text style={st.sectionTitle}>{title}</Text>{children}</View>;

export function Socials({ u }) {
  const list = SITES.filter(([k]) => typeof u.socials?.[k] === 'string' && SAFE.test(u.socials[k]));
  if (!list.length) return null;
  return (
    <Section title={t('Social Profiles')}>
      <View style={st.chips}>
        {list.map(([k, name, color, link]) => (
          <Pressable key={k} onPress={() => { haptic.light(); Linking.openURL(link(u.socials[k])).catch(() => {}); }} style={({ pressed }) => [st.chip, pressed && { opacity: 0.7 }]}>
            <View style={[st.chipDot, { backgroundColor: color }]}><Text style={st.chipLetter}>{name[0]}</Text></View>
            <Text style={st.chipText}>{name}</Text>
            <Icon name="open-in-new" size={13} color={C.muted} />
          </Pressable>
        ))}
      </View>
    </Section>
  );
}

/** games, or films and series: a row of covers */
export function Covers({ title, list }) {
  if (!list?.length) return null;
  return (
    <Section title={`${title} — ${list.length}`}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {list.map((g, i) => (
          <Pressable key={i} onPress={() => Alert.alert(g.year ? `${g.name} (${g.year})` : g.name)} style={st.cover}>
            {g.icon ? <Image source={{ uri: pic(g.icon) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <View style={[st.coverNone, { backgroundColor: `hsl(${hue(g.name)}, 45%, 32%)` }]}><Text style={st.coverName} numberOfLines={4}>{g.name}</Text></View>}
          </Pressable>
        ))}
      </ScrollView>
    </Section>
  );
}

/** their songs: tap one to hear its preview, again to stop */
export function Songs({ list }) {
  const player = useVideoPlayer(null, (p) => { p.loop = true; });
  const [on, setOn] = useState(null);
  useStopWhenAway(player, () => setOn(null));
  const play = async (g) => {
    haptic.light();
    if (on === g.id) { player.pause(); setOn(null); return; }
    setOn(g.id);
    await player.replaceAsync(url(`/musicpreview/${g.id}.mp3`));
    solo(player);
    player.play();
  };
  if (!list?.length) return null;
  return (
    <Section title={t('Songs I Love')}>
      {list.map((g, i) => (
        <Pressable key={g.id || i} disabled={!g.id} onPress={() => play(g)} style={({ pressed }) => [st.song, pressed && { opacity: 0.7 }]}>
          <View style={st.songArt}>{g.icon ? <Image source={{ uri: pic(g.icon) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Icon name="music-note" size={20} color={C.muted} />}</View>
          <View style={{ flex: 1 }}>
            <Text style={st.songName} numberOfLines={1}>{g.name}</Text>
            {g.artist ? <Text style={st.songBy} numberOfLines={1}>{g.artist}</Text> : null}
          </View>
          {g.id ? <Icon name={on === g.id ? 'pause' : 'play-arrow'} size={22} color={C.strong} /> : null}
        </Pressable>
      ))}
    </Section>
  );
}

/** friends and servers you have in common */
export function Mutuals({ id }) {
  const [ids, setIds] = useState([]);
  useEffect(() => { req('profile:mutual', { userId: id }).then((r) => setIds(r.ids || [])); }, [id]);
  const servers = Object.values(S.servers).filter((x) => (x.members || []).some((m) => (m.id || m) === id));
  const go = (sid) => { haptic.light(); S.goServer = sid; changed(); router.navigate('/servers'); }; // eslint-disable-line react-hooks/immutability -- (when tapped)
  return (
    <>
      {ids.length ? (
        <Section title={`${t('Mutual Friends')} — ${ids.length}`}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            {ids.map(user).filter(Boolean).map((f) => (
              <Pressable key={f.id} onPress={() => router.push(`/user/${f.id}`)} style={st.friend}>
                <Avatar u={f} size={48} frame={false} />
                <Text style={st.friendName} numberOfLines={1}>{uname(f)}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </Section>
      ) : null}
      {servers.length ? (
        <Section title={`${t('Mutual Servers')} — ${servers.length}`}>
          {servers.map((x) => (
            <Pressable key={x.id} onPress={() => go(x.id)} style={({ pressed }) => [st.song, pressed && { opacity: 0.7 }]}>
              <View style={st.srv}>{x.icon ? <Image source={{ uri: pic(x.icon) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Text style={st.srvText}>{x.name.slice(0, 2)}</Text>}</View>
              <Text style={[st.songName, { flex: 1 }]} numberOfLines={1}>{x.name}</Text>
              <Icon name="chevron-right" size={18} color={C.faint} />
            </Pressable>
          ))}
        </Section>
      ) : null}
    </>
  );
}

const st = StyleSheet.create({
  fx: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden', zIndex: 5 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4, marginTop: 6, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.25)' },
  badge: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, height: 21, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.12)' },
  tagText: { color: C.strong, fontSize: 12, fontWeight: '700' },
  votes: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 10 },
  voteN: { color: C.muted, fontSize: 13, fontWeight: '600' },
  clipLikes: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 6 },
  section: { marginTop: 12, marginHorizontal: 12, padding: 12, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.22)' },
  sectionTitle: { color: C.muted, fontSize: 12.5, fontWeight: '700', textTransform: 'uppercase', marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 36, paddingHorizontal: 9, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.08)' },
  chipDot: { width: 22, height: 22, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  chipLetter: { color: '#fff', fontSize: 12, fontWeight: '800' },
  chipText: { color: C.strong, fontSize: 13.5, fontWeight: '600' },
  cover: { width: 84, height: 118, borderRadius: 8, overflow: 'hidden', backgroundColor: C.bg1 },
  coverNone: { flex: 1, padding: 6, alignItems: 'center', justifyContent: 'center' },
  coverName: { color: '#fff', fontSize: 12, fontWeight: '700', textAlign: 'center' },
  song: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  songArt: { width: 42, height: 42, borderRadius: 8, overflow: 'hidden', backgroundColor: C.bg1, alignItems: 'center', justifyContent: 'center' },
  songName: { color: C.strong, fontSize: 15, fontWeight: '600' },
  songBy: { color: C.muted, fontSize: 13 },
  friend: { width: 62, alignItems: 'center', gap: 4 },
  friendName: { color: C.text, fontSize: 12 },
  srv: { width: 38, height: 38, borderRadius: 12, overflow: 'hidden', backgroundColor: C.bg1, alignItems: 'center', justifyContent: 'center' },
  srvText: { color: C.strong, fontWeight: '800', fontSize: 13 },
});
