// DM streaks and their pet, as on the web (public/js/streak.js; the rules are server/streaks.js): the "🔥 12" next
// to a DM, and the pet (an egg that hatches and grows with the streak, its hat on top, asleep when the streak ended).
// Tapping the pet opens its page in the web app (name, look).
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Txt';
import { S, user } from '../lib/data';
import { uname } from '../lib/format';
import { Emoji } from './MessageText';
import { haptic } from './ui';
import { openPage } from '../lib/nav';
import { t } from '../lib/i18n';

const dayKey = (ts = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(ts));
const KINDS = { cat: '🐱', dog: '🐶', fox: '🦊', bunny: '🐰', panda: '🐼', frog: '🐸', penguin: '🐧', dragon: '🐲', unicorn: '🦄', hamster: '🐹', bear: '🐻', tiger: '🐯' };
const HATS = { crown: '👑', tophat: '🎩', cap: '🧢', bow: '🎀', glasses: '🕶️', party: '🥳', gem: '💎', headphones: '🎧', grad: '🎓', halo: '😇', rainbow: '🌈', fire: '🔥' };
const STAGES = [[0, '🥚', 0.8], [3, '🐣', 0.9], [7, null, 0.85], [14, null, 1], [30, null, 1.1], [100, null, 1.2]];

/** where a DM's streak stands today */
export function streakOf(c) {
  const s = c?.streak;
  const today = dayKey(), yesterday = dayKey(Date.now() - 86400e3);
  const alive = !!s && (s.day === today || s.day === yesterday);
  const other = c?.recipients?.find((id) => id !== S.me?.id);
  return {
    count: alive ? s.count : 0, done: !!s && s.day === today, mine: s?.sent?.[S.me?.id] === today, theirs: s?.sent?.[other] === today,
    atRisk: alive && s.day === yesterday, lost: !!s && !alive && (s.best || 0) > 0, other,
  };
}

/** the "🔥 12" next to a DM (nothing while there is no streak); orange while today is still open */
export function StreakChip({ c }) {
  if (c?.type !== 'dm') return null;
  const st = streakOf(c);
  if (!st.count) return null;
  return (
    <View style={[s.chip, st.atRisk && { backgroundColor: 'rgba(255,149,0,0.18)' }]}>
      <Emoji e={st.atRisk ? '⏳' : '🔥'} size={13} />
      <Text style={[s.chipN, st.atRisk && { color: '#ff9f0a' }]}>{st.count}</Text>
    </View>
  );
}

/** the pet: it breathes (a slow little bob), and naps when the streak ended */
export function Pet({ c, size = 30 }) {
  const st = streakOf(c);
  const bob = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(bob, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(bob, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, []);
  if (c?.type !== 'dm' || (!st.count && !st.lost && !c.pet)) return null;
  const pet = c.pet || {};
  const [, early, scale] = [...STAGES].reverse().find(([from]) => st.count >= from);
  const hat = !early && HATS[pet.hat];
  const tip = st.done ? t('You both wrote today. See you tomorrow!') : st.atRisk ? (st.mine ? t('Waiting for {name} to write today.', { name: uname(user(st.other)) }) : t('Write to each other today to keep the streak.')) : '';
  return (
    // (a big target around the small pet: in the navigation bar it was hard to hit)
    <Pressable onPress={() => { haptic.light(); openPage('streak', c.id); }} accessibilityRole="button" accessibilityLabel={tip || t('Streak')} hitSlop={12} style={({ pressed }) => [{ width: size + 16, height: size + 16, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.6, transform: [{ scale: 0.9 }] }]}>
      <Animated.View pointerEvents="none" style={[s.pet, { width: size, height: size, borderRadius: size / 2, backgroundColor: (pet.color || '#8b5cf6') + '40', opacity: st.lost ? 0.6 : 1, transform: [{ translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, st.lost ? 0 : -1.5] }) }, { scale: bob.interpolate({ inputRange: [0, 1], outputRange: [1, st.lost ? 1 : 1.04] }) }] }]}>
        <View style={{ transform: [{ scale }] }}><Emoji e={early || KINDS[pet.kind] || '🐱'} size={size * 0.7} /></View>
        {hat ? <View style={[s.hat, { top: -size * 0.32 }]}><Emoji e={hat} size={size * 0.45} /></View> : null}
        {st.lost ? <View style={s.zzz}><Emoji e="💤" size={size * 0.38} /></View> : null}
      </Animated.View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 6, height: 20, borderRadius: 10, backgroundColor: 'rgba(255,90,40,0.16)' },
  chipN: { color: '#ff7a45', fontSize: 12, fontWeight: '800' },
  pet: { alignItems: 'center', justifyContent: 'center' },
  hat: { position: 'absolute', alignSelf: 'center' },
  zzz: { position: 'absolute', right: -4, top: -4 },
});
