// Sosyal's FriendTidl tab: find friends by swiping (server/friendtidl.js). In order, as needed:
// 1. no date of birth on the account: add your REAL one (once; it decides who you meet: only your age group);
// 2. the tutorial (friends only, how swiping works, your age group);
// 3. no card yet: make one (app/ftedit.js);
// 4. the cards: drag right (or ✓) to want them as a friend, left (or ✕) to skip. Someone who swiped right on you comes
//    up second; both right: "Found Friend!" (components/FtMatch.js) and you're friends.
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeInDown, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Alert } from '../../lib/alert';
import { Text, TextInput } from '../../components/Txt';
import { Icon, haptic } from '../../components/ui';
import FtAvatar from '../../components/FtAvatar';
import { C } from '../../lib/config';
import { S, changed, onEvent, req, useS } from '../../lib/data';
import { uname } from '../../lib/format';
import { BG, randomAvatar } from '../../lib/ftavatar';
import { FIELD_ICONS, FIELD_NAMES, fieldValue } from '../../lib/ftfields';
import { t } from '../../lib/i18n';

const GREEN = '#3ecf8e', RED = '#ff5470';

/** "Skip for now": out of FriendTidl's setup, back to Sosyal's Home (it waits where it stopped) */
function Skip() {
  return (
    <Pressable onPress={() => { haptic.light(); router.navigate('/capp'); }} hitSlop={8} style={({ pressed }) => [st.skip, pressed && { opacity: 0.6 }]}>
      <Text style={st.skipText}>{t('Skip for now')}</Text>
    </Pressable>
  );
}

// ----------------------------------------------------------------- 1. the date of birth
function Birth({ onDone }) {
  const [d, setD] = useState(''), [m, setM] = useState(''), [y, setY] = useState('');
  const [busy, setBusy] = useState(false);
  const mRef = useRef(null), yRef = useRef(null);
  const go = () => {
    const day = parseInt(d, 10), mon = parseInt(m, 10), yr = parseInt(y, 10);
    if (!day || !mon || !yr || day > 31 || mon > 12 || yr < 1900) return Alert.alert('FriendTidl', t('Please enter your date of birth.'));
    const iso = `${yr}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const shown = new Date(Date.UTC(yr, mon - 1, day)).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    Alert.alert(t('Is this your real date of birth?'), t('{date}. You can\'t change it yourself later: it decides who you meet.', { date: shown }), [
      { text: t('Change it'), style: 'cancel' },
      { text: t('Yes, it\'s right'), onPress: async () => { setBusy(true); const r = await req('ft:birth', { birth: iso }); setBusy(false); if (r.error) return Alert.alert('FriendTidl', t(r.error)); onDone(r); } },
    ]);
  };
  const box = (v, set, ph, len, next, ref) => (
    <TextInput ref={ref} value={v} onChangeText={(x) => { const c = x.replace(/\D/g, '').slice(0, len); set(c); if (c.length === len) next?.current?.focus(); }} placeholder={ph} placeholderTextColor={C.faint} keyboardType="number-pad" maxLength={len} style={[st.dateBox, len === 4 && { flex: 1.6 }]} keyboardAppearance={C.scheme} textAlign="center" />
  );
  return (
    <ScrollView contentContainerStyle={st.center} keyboardShouldPersistTaps="handled">
      <View style={[st.bigIcon, { backgroundColor: '#ffd23f' }]}><Icon name="cake" size={44} color="#1b1530" /></View>
      <Text style={st.bigTitle}>{t('Add your real date of birth')}</Text>
      <Text style={st.lead}>{t('FriendTidl only shows you people your own age: 13–15, 16–17 or 18+. Use your REAL date of birth, so you meet people your age.')}</Text>
      <View style={st.dateRow}>{box(d, setD, t('DD'), 2, mRef)}{box(m, setM, t('MM'), 2, yRef, mRef)}{box(y, setY, t('YYYY'), 4, null, yRef)}</View>
      <Pressable onPress={go} disabled={busy} style={({ pressed }) => [st.cta, (pressed || busy) && { opacity: 0.8 }]}>{busy ? <ActivityIndicator color="#1b1530" /> : <Text style={st.ctaText}>{t('Continue')}</Text>}</Pressable>
      <Skip />
      <Text style={st.fine}>{t('Only you and ReTidl staff can see it. If you made a mistake, staff can fix it: open a ticket.')}</Text>
    </ScrollView>
  );
}

// ----------------------------------------------------------------- 2. the tutorial
/** after the slides: a practice card to swipe, with a hand showing how; right: what happens next; left: try again */
function Practice({ onDone }) {
  const [face] = useState(randomAvatar);
  const [n, setN] = useState(0); // (a new card each try)
  const [got, setGot] = useState(null); // 'r' | 'l'
  const hand = useSharedValue(0);
  useEffect(() => { hand.value = withRepeat(withSequence(withTiming(0, { duration: 400 }), withTiming(1, { duration: 900 }), withTiming(1, { duration: 300 })), -1); }, [hand]); // eslint-disable-line react-hooks/immutability -- (Reanimated)
  const handSt = useAnimatedStyle(() => ({ opacity: interpolate(hand.value, [0, 0.15, 0.85, 1], [0, 1, 1, 0]), transform: [{ translateX: interpolate(hand.value, [0, 1], [-40, 90]) }, { rotate: `${interpolate(hand.value, [0, 1], [-8, 12])}deg` }] }));
  const card = { id: 'practice', name: t('Practice'), user: { username: 'untidl' }, avatar: face, bio: t('This is a practice card. Swipe it right, like you would for someone you want as a friend.'), fields: [{ k: 'playing', v: 'FriendTidl' }] };
  if (got === 'r') {
    return (
      <View style={st.center}>
        <Animated.View entering={FadeInDown.springify().damping(14)} style={{ alignItems: 'center', gap: 14 }}>
          <View style={[st.bigIcon, { backgroundColor: GREEN }]}><Icon name="check" size={50} color="#fff" /></View>
          <Text style={st.bigTitle}>{t('Nice, that\'s it!')}</Text>
          <Text style={st.lead}>{t('If they swipe right on you too, you both see "Found Friend!" and you\'re friends. They never see who skipped them.')}</Text>
        </Animated.View>
        <Pressable onPress={() => { haptic.light(); onDone(); }} style={({ pressed }) => [st.cta, pressed && { opacity: 0.85 }]}><Text style={st.ctaText}>{t('Make my card')}</Text></Pressable>
        <Skip />
      </View>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <Text style={[st.lead, { marginHorizontal: 24, marginBottom: 8 }]}>{got === 'l' ? t('That was a skip. Try swiping it to the right!') : t('Try it: swipe this card to the right.')}</Text>
      <Deck>{(box) => (
        <>
        <Card key={n} box={box} card={card} top onSwipe={(_, dir) => { if (dir === 'l') { setGot('l'); setN((x) => x + 1); } else { haptic.success(); setGot('r'); } }} onReport={() => {}} />
        <Animated.View pointerEvents="none" style={[st.hand, handSt]}><Icon name="touch-app" size={56} color="#fff" /></Animated.View>
      </>
      )}</Deck>
      <View style={{ height: 120, alignItems: 'center', justifyContent: 'center' }}><Skip /></View>
    </View>
  );
}

function Tutorial({ group, onDone }) {
  const [i, setI] = useState(0);
  const [practice, setPractice] = useState(false);
  const [faces] = useState(() => [randomAvatar(), randomAvatar(), randomAvatar()]);
  const slides = [
    { icon: 'diversity-3', color: '#7b5cff', title: 'Welcome to FriendTidl', text: 'Find new friends who like the same games, songs and shows as you. Make your card and find 5 friends here: you win 3 Dalga!' },
    { icon: 'block', color: RED, title: 'Friends only. No dating.', text: 'FriendTidl is not for dating. No flirting, no dating words, no asking for photos or other apps. Anyone who does is reported and taken out.' },
    { icon: 'swipe', color: GREEN, title: 'Swipe to choose', text: 'Swipe right (or tap ✓) to be friends, left (or ✕) to skip. When you both swipe right: Found Friend! You\'re added as friends.' },
    { icon: 'verified-user', color: '#2bb3c0', title: 'Only people your age', text: 'You only see people in your age group ({group}). Be kind, and report anyone who makes you feel uncomfortable.' },
  ];
  const s = slides[i];
  const last = i === slides.length - 1;
  if (practice) return <Practice onDone={onDone} />;
  return (
    <View style={st.center}>
      <Animated.View key={i} entering={FadeInDown.springify().damping(16)} style={{ alignItems: 'center', gap: 16 }}>
        <View style={st.tutArt}>
          {i === 2 ? (
            <>
              <FtAvatar a={faces[0]} size={110} style={{ transform: [{ rotate: '-10deg' }, { translateX: 30 }] }} />
              <FtAvatar a={faces[1]} size={110} style={{ transform: [{ rotate: '10deg' }, { translateX: -30 }] }} />
            </>
          ) : i === 0 ? faces.map((f, k) => <FtAvatar key={k} a={f} size={k === 1 ? 120 : 90} style={{ marginHorizontal: -10, zIndex: k === 1 ? 2 : 1 }} />)
            : <View style={[st.bigIcon, { backgroundColor: s.color }]}><Icon name={s.icon} size={46} color="#fff" /></View>}
        </View>
        <Text style={st.bigTitle}>{t(s.title)}</Text>
        <Text style={st.lead}>{t(s.text, { group: group || '' })}</Text>
      </Animated.View>
      <View style={st.dots}>{slides.map((_, k) => <View key={k} style={[st.dot, k === i && st.dotOn]} />)}</View>
      <Pressable onPress={() => { haptic.light(); if (last) setPractice(true); else setI(i + 1); }} style={({ pressed }) => [st.cta, pressed && { opacity: 0.85 }]}>
        <Text style={st.ctaText}>{last ? t('I understand, let\'s try') : t('Next')}</Text>
      </Pressable>
      <Skip />
    </View>
  );
}

/** "Win 3 Dalga": make your card, find 5 friends here (how far you are) */
function RewardPill({ r }) {
  return (
    <View style={st.reward}>
      <Icon name="waves" size={18} color="#58c7ff" />
      <Text style={st.rewardText} numberOfLines={2}>{r.card ? t('Win {n} Dalga: find {goal} friends on FriendTidl ({have}/{goal})', r) : t('Win {n} Dalga: make your FriendTidl card and find {goal} friends', r)}</Text>
      <View style={st.rewardBar}><View style={[st.rewardFill, { width: `${Math.round(((r.card ? 1 : 0) + r.have) / (r.goal + 1) * 100)}%` }]} /></View>
    </View>
  );
}

/** someone, drawn at random (once) */
function SomeFace() {
  const [a] = useState(randomAvatar);
  return <FtAvatar a={a} size={140} />;
}

// ----------------------------------------------------------------- 4. a card
/** the place for the cards: measured, and the cards are given its exact size */
function Deck({ children }) {
  const [box, setBox] = useState(null);
  return (
    <View style={st.deck} onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setBox((b) => (b && b.width === width && b.height === height ? b : { width, height })); }}>
      {box ? children(box) : null}
    </View>
  );
}

function Card({ card, top, second, onSwipe, onReport, ref, box }) {
  const { width } = useWindowDimensions();
  const x = useSharedValue(0), y = useSharedValue(0);
  const lift = useSharedValue(top ? 1 : 0);
  useEffect(() => { lift.value = withSpring(top ? 1 : 0, { damping: 16 }); }, [top, lift]);
  const done = (dir) => onSwipe(card, dir);
  /* eslint-disable react-hooks/immutability -- (Reanimated's shared values are changed by setting .value) */
  const fling = (dir) => {
    haptic.medium();
    x.value = withTiming(dir === 'r' ? width * 1.4 : -width * 1.4, { duration: 260 }, (ok) => { if (ok) runOnJS(done)(dir); });
    y.value = withTiming(-30, { duration: 260 });
  };
  useImperativeHandle(ref, () => ({ fling }));
  const pan = Gesture.Pan().enabled(top).onUpdate((e) => { x.value = e.translationX; y.value = e.translationY * 0.35; }).onEnd((e) => {
    if (e.translationX > 110 || e.velocityX > 900) { x.value = withTiming(width * 1.4, { duration: 220 }, (ok) => { if (ok) runOnJS(done)('r'); }); }
    else if (e.translationX < -110 || e.velocityX < -900) { x.value = withTiming(-width * 1.4, { duration: 220 }, (ok) => { if (ok) runOnJS(done)('l'); }); }
    else { x.value = withSpring(0, { damping: 15 }); y.value = withSpring(0, { damping: 15 }); }
  });
  /* eslint-enable react-hooks/immutability */
  const cardSt = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value + (1 - lift.value) * 14 }, { rotate: `${x.value / 22}deg` }, { scale: 0.94 + lift.value * 0.06 }],
  }));
  const yes = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [20, 110], [0, 1], 'clamp') }));
  const no = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [-110, -20], [1, 0], 'clamp') }));
  const u = card.user || {};
  if (!top && !second) return null;
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[st.card, { width: box.width, height: box.height }, cardSt, { zIndex: top ? 2 : 1 }]}>
        <View style={[st.cardTop, { height: Math.round(box.height * 0.5), backgroundColor: BG[card.avatar?.bg] || BG[0] }]}>
          <FtAvatar a={card.avatar} size={Math.min(Math.round(box.height * 0.5), box.width)} radius={0} />
          {card.likedYou ? <View style={st.likedYou}><Icon name="favorite" size={14} color="#fff" /><Text style={st.likedYouText}>{t('Wants to be your friend')}</Text></View> : null}
          <Pressable onPress={() => onReport(card)} hitSlop={10} style={st.flag}><Icon name="flag" size={18} color="#fff" /></Pressable>
          <Animated.View style={[st.stamp, st.stampYes, yes]}><Text style={[st.stampText, { color: GREEN }]}>{t('FRIEND')}</Text></Animated.View>
          <Animated.View style={[st.stamp, st.stampNo, no]}><Text style={[st.stampText, { color: RED }]}>{t('SKIP')}</Text></Animated.View>
        </View>
        <View style={st.cardBody}>
          <Text style={st.name} numberOfLines={1}>{card.name || uname(u)}</Text>
          <Text style={st.handle} numberOfLines={1}>@{u.username}</Text>
          {card.bio ? <Text style={st.bio} numberOfLines={4}>{card.bio}</Text> : null}
          <View style={{ gap: 6, marginTop: 4 }}>
            {(card.fields || []).slice(0, 5).map((f, i) => (
              <View key={i} style={st.field}>
                <Icon name={FIELD_ICONS[f.k] || 'label'} size={16} color={C.brand} />
                <Text style={st.fieldText} numberOfLines={1}><Text style={st.fieldLabel}>{f.k === 'custom' ? f.label : t(FIELD_NAMES[f.k])}: </Text>{fieldValue(f, t)}</Text>
              </View>
            ))}
          </View>
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

export default function FriendTidl() {
  const insets = useSafeAreaInsets();
  const s = useS();
  const me = s.ftMine;
  const [cards, setCards] = useState(null);
  const topRef = useRef(null);
  const loading = useRef(false);

  const loadMe = useCallback(async () => { const r = await req('ft:me'); if (!r.error) { S.ftMine = r; changed(); } }, []);
  const more = useCallback(async (have = []) => {
    if (loading.current) return;
    loading.current = true;
    const r = await req('ft:deck', { exclude: have.map((c) => c.id) });
    loading.current = false;
    if (r.cards) setCards((l) => { const now = l || []; return [...now, ...r.cards.filter((c) => !now.some((x) => x.id === c.id))]; });
  }, []);
  useFocusEffect(useCallback(() => { loadMe(); }, [loadMe]));
  const ready = !!me?.profile && me.tutorial && !me.needBirth && !me.banned && !me.tooYoung;
  useEffect(() => { if (ready && cards === null) more([]); }, [ready, cards, more]); // eslint-disable-line react-hooks/set-state-in-effect -- (the first cards, once it's ready)
  // someone swiped right on you: second in your cards (the one you're looking at stays)
  // someone new made a card: into your cards at once (after the ones already there), or the first one if it was empty
  useEffect(() => onEvent('ft:new', (c) => setCards((l) => (!l ? l : l.some((x) => x.id === c.id) ? l : [...l, c]))), []);
  // (nobody left: look again now and then)
  useEffect(() => {
    if (!ready || !cards || cards.length) return;
    const tm = setInterval(() => more([]), 45000);
    return () => clearInterval(tm);
  }, [ready, cards, more]);
  useEffect(() => onEvent('ft:liked', (c) => setCards((l) => (!l || l.some((x) => x.id === c.id) ? l : [...l.slice(0, 1), c, ...l.slice(1)]))), []);

  const swiped = (card, dir) => {
    setCards((l) => {
      const next = (l || []).filter((c) => c.id !== card.id);
      if (next.length < 4) setTimeout(() => more(next), 0);
      return next;
    });
    req('ft:swipe', { userId: card.id, dir }).then((r) => { if (r.error) Alert.alert('FriendTidl', t(r.error)); });
  };
  const report = (card) => {
    const send = async (category, why) => {
      await req('ft:report', { userId: card.id });
      req('report:create', { type: 'user', userId: card.id, field: 'friendtidl', category, details: `FriendTidl: ${why}` });
      setCards((l) => (l || []).filter((c) => c.id !== card.id));
      Alert.alert('FriendTidl', t('Thanks. You won\'t see them again, and ReTidl staff will look at it.'));
    };
    Alert.alert(t('Report {name}', { name: uname(card.user) }), t('What\'s wrong?'), [
      { text: t('Dating or flirting'), onPress: () => send('inappropriate', 'dating') },
      { text: t('Rude or mean'), onPress: () => send('harassment', 'rude') },
      { text: t('Lying about their age'), onPress: () => send('other', 'age') },
      { text: t('Something else'), onPress: () => send('other', 'other') },
      { text: t('Cancel'), style: 'cancel' },
    ]);
  };

  let body;
  if (!me) body = <ActivityIndicator style={{ marginTop: 120 }} color={C.muted} />;
  else if (me.tooYoung) body = <View style={st.center}><Text style={st.bigTitle}>{t('FriendTidl is for 13 and over')}</Text></View>;
  else if (me.banned) body = <View style={st.center}><View style={[st.bigIcon, { backgroundColor: RED }]}><Icon name="block" size={44} color="#fff" /></View><Text style={st.bigTitle}>{t('You can\'t use FriendTidl right now')}</Text><Text style={st.lead}>{t('People reported your card. If you think this is a mistake, open a ticket.')}</Text></View>;
  else if (me.needBirth) body = <Birth onDone={(r) => { S.ftMine = r; changed(); }} />;
  else if (!me.tutorial) body = <Tutorial group={me.groupName} onDone={async () => { const r = await req('ft:tutorial'); if (!r.error) { S.ftMine = r; changed(); } if (!r.profile) router.push('/ftedit'); }} />;
  else if (!me.profile) {
    body = (
      <View style={st.center}>
        <SomeFace />
        <Text style={st.bigTitle}>{t('Make your card')}</Text>
        <Text style={st.lead}>{t('Your first name, your avatar and a little about yourself. That\'s what others see.')}</Text>
        <Pressable onPress={() => router.push('/ftedit')} style={({ pressed }) => [st.cta, pressed && { opacity: 0.85 }]}><Text style={st.ctaText}>{t('Make my card')}</Text></Pressable>
        <Skip />
      </View>
    );
  } else if (cards === null) body = <ActivityIndicator style={{ marginTop: 120 }} color={C.muted} />;
  else if (!cards.length) {
    body = (
      <View style={st.center}>
        <View style={[st.bigIcon, { backgroundColor: '#7b5cff' }]}><Icon name="hourglass-empty" size={44} color="#fff" /></View>
        <Text style={st.bigTitle}>{t('No one new right now')}</Text>
        <Text style={st.lead}>{t('You\'ve seen everyone in your age group for now. Check back later: new people join every day.')}</Text>
        <Pressable onPress={() => { setCards(null); }} style={({ pressed }) => [st.cta, pressed && { opacity: 0.85 }]}><Text style={st.ctaText}>{t('Look again')}</Text></Pressable>
      </View>
    );
  } else {
    const ns = me.profile.nameStatus;
    body = (
      <View style={{ flex: 1 }}>
        {ns === 'review' || ns === 'rejected' ? (
          <Pressable onPress={() => ns === 'rejected' && router.push('/ftedit')} style={[st.nameNote, ns === 'rejected' && { backgroundColor: 'rgba(255,84,112,0.16)', borderColor: RED }]}>
            <Icon name={ns === 'rejected' ? 'error-outline' : 'hourglass-top'} size={18} color={ns === 'rejected' ? RED : '#ffd23f'} />
            <Text style={st.nameNoteText}>{ns === 'rejected' ? `${t('Your first name wasn\'t accepted. Tap to write your real first name.')}${me.profile.nameReason ? ` (${me.profile.nameReason})` : ''}` : t('ReTidl is checking your first name. Others see your card once it\'s approved.')}</Text>
          </Pressable>
        ) : null}
        <Deck>{(box) => cards.slice(0, 2).reverse().map((c) => <Card key={c.id} box={box} card={c} top={c.id === cards[0].id} second={c.id === cards[1]?.id} onSwipe={swiped} onReport={report} ref={c.id === cards[0].id ? topRef : undefined} />)}</Deck>
        <View style={[st.buttons, { paddingBottom: Math.max(insets.bottom, 12) + 60 }]}>
          <Pressable onPress={() => topRef.current?.fling('l')} style={({ pressed }) => [st.round, { borderColor: RED }, pressed && { transform: [{ scale: 0.9 }] }]}><Icon name="close" size={34} color={RED} /></Pressable>
          <Pressable onPress={() => topRef.current?.fling('r')} style={({ pressed }) => [st.round, st.roundBig, { borderColor: GREEN }, pressed && { transform: [{ scale: 0.9 }] }]}><Icon name="check" size={40} color={GREEN} /></Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={[st.head, { paddingTop: insets.top + 6 }]}>
        <Text style={st.logo}>Friend<Text style={{ color: C.brand }}>Tidl</Text></Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {me?.groupName ? <View style={st.group}><Text style={st.groupText}>{me.groupName}</Text></View> : null}
          {me?.profile ? (
            <Pressable onPress={() => { haptic.light(); router.push('/ftlikes'); }} hitSlop={8} accessibilityLabel={t('Wants to be your friend')}>
              <Icon name={me.waiting ? 'favorite' : 'favorite-border'} size={28} color={me.waiting ? RED : C.strong} />
              {me.waiting ? <View style={st.likeBadge}><Text style={st.likeBadgeText}>{me.waiting > 99 ? '99+' : me.waiting}</Text></View> : null}
            </Pressable>
          ) : null}
          {me?.profile ? <Pressable onPress={() => router.push('/ftedit')} hitSlop={8}><FtAvatar a={me.profile.avatar} size={36} radius={12} /></Pressable> : null}
        </View>
      </View>
      {me && !me.tooYoung && !me.banned && me.reward && !me.reward.got ? <RewardPill r={me.reward} /> : null}
      <Animated.View entering={FadeIn} style={{ flex: 1 }}>{body}</Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 8 },
  logo: { color: C.strong, fontSize: 27, fontWeight: '900', letterSpacing: -0.5 },
  reward: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 14, marginBottom: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: 'rgba(88,199,255,0.12)', borderWidth: 1, borderColor: 'rgba(88,199,255,0.35)' },
  rewardText: { flex: 1, color: C.strong, fontSize: 13, fontWeight: '700' },
  rewardBar: { width: 56, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' },
  rewardFill: { height: 6, borderRadius: 3, backgroundColor: '#58c7ff' },
  likeBadge: { position: 'absolute', top: -4, right: -8, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: RED, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  likeBadgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  group: { paddingHorizontal: 10, height: 26, borderRadius: 13, backgroundColor: C.bg2, justifyContent: 'center' },
  groupText: { color: C.muted, fontWeight: '800', fontSize: 12.5 },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 16 },
  bigIcon: { width: 92, height: 92, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  bigTitle: { color: C.strong, fontSize: 25, fontWeight: '900', textAlign: 'center' },
  lead: { color: C.muted, fontSize: 15.5, lineHeight: 22, textAlign: 'center' },
  fine: { color: C.faint, fontSize: 12.5, textAlign: 'center' },
  cta: { alignSelf: 'stretch', height: 54, borderRadius: 27, backgroundColor: '#ffd23f', alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  ctaText: { color: '#1b1530', fontSize: 17, fontWeight: '900' },
  skip: { paddingVertical: 8, paddingHorizontal: 16 },
  skipText: { color: C.muted, fontSize: 15, fontWeight: '700' },
  dateRow: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
  dateBox: { flex: 1, height: 56, borderRadius: 14, backgroundColor: C.bg1, color: C.strong, fontSize: 22, fontWeight: '800' },
  tutArt: { height: 140, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 6, marginTop: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.bg2 },
  dotOn: { width: 22, backgroundColor: C.brand },
  deck: { flex: 1, marginHorizontal: 14, marginTop: 4 },
  nameNote: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 14, marginBottom: 8, padding: 10, borderRadius: 14, backgroundColor: 'rgba(255,210,63,0.12)', borderWidth: 1, borderColor: 'rgba(255,210,63,0.4)' },
  nameNoteText: { flex: 1, color: C.strong, fontSize: 13.5, fontWeight: '600' },
  hand: { position: 'absolute', top: '40%', left: '35%', textShadowColor: 'rgba(0,0,0,0.5)', shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 8 },
  card: { position: 'absolute', left: 0, top: 0, borderRadius: 28, backgroundColor: C.bg1, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.08)' },
  cardTop: { alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' },
  likedYou: { position: 'absolute', top: 14, left: 14, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#ff5470', paddingHorizontal: 10, height: 28, borderRadius: 14 },
  likedYouText: { color: '#fff', fontWeight: '800', fontSize: 12.5 },
  flag: { position: 'absolute', top: 12, right: 12, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' },
  stamp: { position: 'absolute', top: 60, paddingHorizontal: 14, paddingVertical: 6, borderWidth: 4, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.25)' },
  stampYes: { left: 22, borderColor: GREEN, transform: [{ rotate: '-14deg' }] },
  stampNo: { right: 22, borderColor: RED, transform: [{ rotate: '14deg' }] },
  stampText: { fontSize: 30, fontWeight: '900', letterSpacing: 1 },
  cardBody: { flex: 1, padding: 18, gap: 4 },
  name: { color: C.strong, fontSize: 26, fontWeight: '900' },
  handle: { color: C.muted, fontSize: 14, marginTop: -2 },
  bio: { color: C.text, fontSize: 15.5, lineHeight: 21, marginTop: 6 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fieldText: { flex: 1, color: C.strong, fontSize: 14.5 },
  fieldLabel: { color: C.muted, fontWeight: '800' },
  buttons: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 34, paddingTop: 14 },
  round: { width: 64, height: 64, borderRadius: 32, borderWidth: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg1 },
  roundBig: { width: 76, height: 76, borderRadius: 38 },
});
