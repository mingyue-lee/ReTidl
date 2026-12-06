// What a chat says about itself instead of a message, as the web app (public/js/chat.js msgHTML): a call (who started
// it, how long it lasted, or that you missed it, with "Join the call" while it is on), someone joining the server,
// being added to or leaving a group, the streak and its pet, a story or bio mention, a gift. A small coloured icon
// and a line in the middle of the chat; names open the profile.
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Txt';
import Reanimated, { FadeIn } from 'react-native-reanimated';
import { router } from 'expo-router';
import { C } from '../lib/config';
import { S, req, showCall, user } from '../lib/data';
import { clock, uname } from '../lib/format';
import { sendWeb } from '../lib/web';
import { startCall } from '../lib/call';
import { openPage } from '../lib/nav';
import { Icon, haptic } from './ui';
import { t } from '../lib/i18n';
import { Alert } from '../lib/alert';

const stillOpen = (lost) => !!lost && lost.until > Date.now(); // (a lost streak's 24 hours to save it)

const TIER = ['', 'Tide Basic', 'Tide Plus', 'Tide Pro'];
/** how long a call lasted, in words */
function lasted(ms) {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return t('{n} seconds', { n: s });
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? t('a minute') : t('{n} minutes', { n: m });
  const h = Math.floor(m / 60), r = m % 60;
  return r ? t('{h} h {m} min', { h, m: r }) : h === 1 ? t('an hour') : t('{n} hours', { n: h });
}

/** fills "{who}" and "{other}" in a sentence with tappable names (and {n}, {dur}, {name}, {tier} with plain text) */
function Line({ text, vars, style }) {
  const parts = text.split(/(\{\w+\})/);
  return (
    <Text style={style}>
      {parts.map((p, i) => {
        const k = /^\{(\w+)\}$/.exec(p)?.[1];
        if (!k) return p;
        const v = vars[k];
        if (v && typeof v === 'object') return <Text key={i} style={st.name} onPress={() => router.push(`/user/${v.id}`)}>{uname(v)}</Text>;
        return <Text key={i} style={st.bold}>{String(v ?? '')}</Text>;
      })}
    </Text>
  );
}

export const isSystem = (m) => !!m?.type && m.type !== 'default';

/**
 * A call in a DM or group, as Instagram shows it: a bubble on the side of who started it, a round phone icon (red
 * when you missed it), "Voice call" / "Missed call" / "No answer" / "Call in progress", how long it lasted or when,
 * and Call back (or Join while it is on).
 */
function CallBubble({ m, c, mine }) {
  const others = (m.participants || []).filter((id) => id !== m.authorId);
  const on = !m.endedAt;
  const live = on && S.calls?.[c.id] && Object.values(S.voice || {}).some((v) => v?.channelId === c.id);
  const missed = !on && !mine && !(m.participants || []).includes(S.me?.id);
  const noAnswer = !on && mine && !others.length;
  const title = on ? t('Call in progress') : missed ? t('Missed call') : noAnswer ? t('No answer') : t('Voice call');
  const sub = on ? clock(m.ts) : missed || noAnswer ? clock(m.ts) : `${lasted(m.endedAt - m.ts)} · ${clock(m.ts)}`;
  const red = missed;
  const call = () => { haptic.light(); startCall(c.id); };
  const inThis = S.call?.channelId === c.id;
  return (
    <Reanimated.View entering={FadeIn.duration(220)} style={[st.callRow, mine ? { alignSelf: 'flex-end' } : { alignSelf: 'flex-start' }]}>
      <View style={[st.call, red && st.callMissed]}>
        <View style={[st.callIc, red ? { backgroundColor: C.red } : on ? { backgroundColor: C.green } : null]}>
          <Icon name={red ? 'phone-missed' : on ? 'call' : mine ? 'call-made' : 'call-received'} size={20} color="#fff" />
        </View>
        <View style={{ flexShrink: 1 }}>
          <Text style={[st.callTitle, red && { color: C.red }]}>{title}</Text>
          <Text style={st.callSub}>{sub}</Text>
        </View>
      </View>
      {inThis ? null : live ? (
        <Pressable onPress={call} style={({ pressed }) => [st.callBtn, { backgroundColor: C.green }, pressed && { opacity: 0.8 }]}><Text style={[st.callBtnText, { color: '#fff' }]}>{t('Join')}</Text></Pressable>
      ) : !on ? (
        <Pressable onPress={call} style={({ pressed }) => [st.callBtn, pressed && { opacity: 0.8 }]}><Text style={st.callBtnText}>{t('Call back')}</Text></Pressable>
      ) : null}
    </Reanimated.View>
  );
}

export default function SystemMessage({ m, c }) {
  const who = user(m.authorId);
  const other = user(c.recipients?.find((r) => r !== m.authorId));
  const mine = m.authorId === S.me?.id;
  // (a call in a DM or group: Instagram's call bubble)
  if (m.type === 'call' && !c.serverId) return <CallBubble m={m} c={c} mine={mine} />;
  let ic = 'login', color = C.green, text = '', vars = { who }, link = null;
  if (m.type === 'join') text = '{who} joined the server.';
  else if (m.type === 'boost') { ic = 'rocket-launch'; color = '#ff73fa'; text = m.level ? '{who} boosted the server! It reached level {n}.' : '{who} boosted the server!'; vars.n = m.level; }
  else if (m.type === 'call') {
    ic = 'call';
    if (m.endedAt) {
      const missed = !mine && !(m.participants || []).includes(S.me?.id);
      vars.dur = lasted(m.endedAt - m.ts);
      if (missed) { color = C.red; text = 'You missed a call from {who} that lasted {dur}.'; }
      else text = '{who} started a call that lasted {dur}.';
    } else {
      text = '{who} started a call.';
      const on = S.calls?.[c.id] && Object.values(S.voice || {}).some((v) => v?.channelId === c.id);
      if (on && S.call?.channelId !== c.id) link = { label: 'Join the call', go: () => startCall(c.id) };
    }
  } else if (m.type === 'group_add') { text = '{who} added {other} to the group.'; vars.other = user(m.content); }
  else if (m.type === 'group_leave') { ic = 'logout'; color = C.red; text = '{who} left the group.'; }
  else if (m.type === 'group_remove') { ic = 'logout'; color = C.red; text = '{who} removed {other} from the group.'; vars.other = user(m.content); }
  else if (m.type === 'profile_like') { ic = 'thumb-up'; if (mine) { text = "You liked {other}'s profile."; vars.other = other; } else text = '{who} liked your profile.'; }
  else if (m.type === 'story_mention') {
    ic = 'alternate-email';
    if (mine) { text = 'You mentioned {other} in your story.'; vars.other = other; } else text = '{who} mentioned you in their story.';
    if (m.content) link = { label: 'See the story', go: () => req('story:peek', { id: m.content }).then((r) => r.user && router.push({ pathname: '/story', params: { uid: r.user.id } })) };
  } else if (m.type === 'ft_match') { ic = 'handshake'; color = '#7b5cff'; text = 'You found each other on FriendTidl! Say hi.'; }
  else if (m.type === 'bio_mention') { ic = 'alternate-email'; if (mine) { text = 'You tagged {other} in your bio.'; vars.other = other; } else text = '{who} tagged you in their bio.'; }
  else if (m.type === 'pet_name') { ic = 'edit'; text = m.content ? '{who} named the pet {name}.' : "{who} removed the pet's name."; vars.name = m.content; }
  else if (m.type === 'dalga_gift') { ic = 'waves'; color = '#58c7ff'; text = '{who} sent {n}.'; vars.n = `${m.content} 🌊`; }
  else if (m.type === 'bg_change') { ic = 'wallpaper'; text = m.content ? '{who} removed the bg photo.' : '{who} changed the bg photo.'; }
  else if (m.type === 'pet_look') { ic = 'edit'; text = '{who} changed how the pet looks.'; link = { label: 'See the pet', go: () => openPage('streak', c.id) }; }
  else if (m.type === 'streak') { ic = 'star'; color = '#ff9f0a'; text = 'Your streak reached {n} days!'; vars.n = m.content; }
  else if (m.type === 'streak_freeze') { ic = 'star'; color = '#64d2ff'; text = '{who} used a streak freeze. Your {n}-day streak is back.'; vars.n = m.content; }
  else if (m.type === 'streak_lost') {
    ic = 'schedule'; color = C.red; text = 'You lost your {n}-day streak with them.'; vars.n = m.content;
    // (the button only while the 24 hours last; either of the two can use one of their own freezes)
    if (stillOpen(c.streak?.lost) && +c.streak.lost.count === +m.content) link = { label: 'Use your streak freeze', go: () => req('streak:freeze', { channelId: c.id }).then((r) => Alert.alert('ReTidl', t(r.error || 'Streak saved!'))) };
  }
  else if (m.type === 'streak_end') { ic = 'schedule'; color = C.red; text = 'The {n}-day streak ended. A new one has started.'; vars.n = m.content; }
  else if (m.type === 'sub_gift') {
    ic = 'card-giftcard'; color = '#ff73fa'; vars.tier = TIER[+m.content] || 'Tide Basic';
    if (mine) { text = 'You gifted {other} one month of {tier}.'; vars.other = other; } else text = '{who} gifted you one month of {tier}.';
  } else text = m.content || '';
  // (NonUnified UI, DMs and groups: as a messages app writes them, small grey words in the middle, the kit's "focus" line)
  if (S.nonUnified && !c.serverId) {
    return (
      <Reanimated.View entering={FadeIn.duration(260)} style={st.imRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          <Icon name={ic} size={14} color="#909093" />
          <Line text={t(text)} vars={vars} style={st.imText} />
        </View>
        <Text style={st.imTime}>{clock(m.ts)}</Text>
        {link ? <Pressable onPress={link.go} hitSlop={8}><Text style={st.imLink}>{t(link.label)}</Text></Pressable> : null}
      </Reanimated.View>
    );
  }
  return (
    <Reanimated.View entering={FadeIn.duration(260)} style={st.row}>
      <View style={[st.ic, { backgroundColor: color + '26' }]}><Icon name={ic} size={14} color={color} /></View>
      <View style={{ flexShrink: 1 }}>
        <Line text={t(text)} vars={vars} style={st.text} />
        <View style={st.meta}>
          <Text style={st.time}>{clock(m.ts)}</Text>
          {link ? <Pressable onPress={link.go} hitSlop={8}><Text style={st.link}>{t(link.label)}</Text></Pressable> : null}
        </View>
      </View>
    </Reanimated.View>
  );
}

const st = StyleSheet.create({
  imRow: { alignSelf: 'center', alignItems: 'center', gap: 5, maxWidth: '86%', marginVertical: 12 },
  imText: { color: '#909093', fontSize: 12, lineHeight: 15, textAlign: 'center' },
  imTime: { color: '#909093', fontSize: 10 },
  imLink: { color: '#3478f6', fontSize: 12, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'center', maxWidth: '88%', marginVertical: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14, backgroundColor: C.bg2 },
  ic: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  text: { color: C.text, fontSize: 13.5, lineHeight: 18 },
  name: { color: C.strong, fontWeight: '700' },
  bold: { color: C.strong, fontWeight: '700' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  time: { color: C.faint, fontSize: 11.5 },
  link: { color: C.brand, fontSize: 12.5, fontWeight: '800' },
  callRow: { marginVertical: 6, marginHorizontal: 12, gap: 6, maxWidth: '78%' },
  call: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingLeft: 12, paddingRight: 18, borderRadius: 22, backgroundColor: C.bg2, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.08)' },
  callMissed: { backgroundColor: 'rgba(237,66,69,0.1)', borderColor: 'rgba(237,66,69,0.25)' },
  callIc: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  callTitle: { color: C.strong, fontSize: 15.5, fontWeight: '700' },
  callSub: { color: C.muted, fontSize: 13, marginTop: 1 },
  callBtn: { alignSelf: 'stretch', height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  callBtnText: { color: C.strong, fontSize: 14.5, fontWeight: '700' },
});
