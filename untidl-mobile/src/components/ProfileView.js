// A profile, native: banner, picture (with its frame), the name as its owner styled it, their colours and moving effect,
// badges, tag, likes, bio, followers / following, Message / Follow / Add Friend, member since, socials, games, films,
// songs, what you have in common, and the clips in a grid (tapping one plays them full screen). Someone's profile is
// app/user/[id].js; your own is the Sen tab, with your things (friends, awards, …) as shortcuts under it.
import { useEffect, useState } from 'react';
import FtAvatar from './FtAvatar';
import { Dimensions, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { useRefresh } from '../lib/refresh';
import { Text, TextInput } from './Txt';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, IOS, LANG, url } from '../lib/config';
import { req, useS, user, setRel } from '../lib/data';
import { uname, statusLine } from '../lib/format';
import { Avatar, Icon, Sheet, haptic } from './ui';
import MessageText from './MessageText';
import { Marks, Name } from './Name';
import { Badges, Covers, Mutuals, ProfileFx, Section, Socials, Songs, Tag, Votes } from './ProfileBits';
import { short } from './ClipItem';
import ProfileSections from './ProfileSections';
import { openDM, openPage, playClips } from '../lib/nav';
import { t } from '../lib/i18n';

const W = Dimensions.get('window').width;
const SCREEN_H = Dimensions.get('window').height;

/** a profile button: two share the row; with only an icon it is a small square (Add Friend) */
function Btn({ label, icon, onPress, primary, disabled }) {
  return (
    <Pressable disabled={disabled} onPress={() => { haptic.light(); onPress(); }} style={({ pressed }) => [st.btn, label ? { flex: 1 } : st.btnSquare, primary && st.btnPrimary, disabled && { opacity: 0.6 }, pressed && { transform: [{ scale: 0.97 }] }]}>
      {icon && !label ? <Icon name={icon} size={20} color={primary ? C.onBrand : C.strong} /> : null}
      {label ? <Text style={[st.btnText, primary && { color: C.onBrand }]} numberOfLines={1}>{label}</Text> : null}
    </Pressable>
  );
}

// your shortcuts: [icon, label, what it opens, colour]
const MINE = [
  ['people', 'Friends', 'friends', '#34c759'], ['card-giftcard', 'Awards', 'awards', '#ff9500'], ['emoji-events', 'Competitions', 'contests', '#e0a800'],
  ['favorite', 'Tide', 'sub', '#ff2d55'], ['dashboard', 'UnTidl Studio', 'clips-studio', '#ff375f'],
  ['person-add', 'Invite Friends', 'invites', '#8b5cf6'], ['campaign', 'Announcements', 'news', '#007aff'],
];

/** `menu`/`setMenu`: the ⋯ sheet's state, kept by the screen (its button is in the navigation bar) */
/** "FriendTidl": their FriendTidl avatar, like the UnReads link; opens FriendTidl */
function FtChip({ u }) {
  return (
    <Pressable onPress={() => { haptic.light(); router.push('/capp/friends'); }} style={({ pressed }) => [st.ftChip, pressed && { transform: [{ scale: 0.96 }] }]}>
      <FtAvatar a={u.ft} size={26} radius={8} />
      <Text style={st.ftChipText}>FriendTidl</Text>
    </Pressable>
  );
}

export default function ProfileView({ id, menu, setMenu }) {
  const s = useS();
  const insets = useSafeAreaInsets();
  const [details, setDetails] = useState(null);
  const [info, setInfo] = useState(null);
  const [clips, setClips] = useState(null);
  const [naming, setNaming] = useState(false);
  const [nick, setNick] = useState('');
  const saveNick = async (name) => {
    setNaming(false);
    const r = await req('friendname:set', { userId: id, name });
    if (r.error) Alert.alert('UnTidl', t(r.error)); else haptic.success();
  };
  const u = { ...user(id), ...(details || {}) };
  const self = id === s.me?.id;
  const rel = s.rels[id];

  // (opened before the connection is up, or while it comes back: loads once it is; a failed load is not "nothing")
  const live = s.ready && s.online;
  const load = () => Promise.all([
    req('profile:get', { userId: id }).then((r) => !r.error && setDetails(r.blocked ? { blocked: true } : r.details ? r.details : r.private ? { private: true } : {})),
    req('follow:info', { userId: id }).then((r) => !r.error && setInfo(r)),
    req('clips:of', { userId: id }).then((r) => !r.error && setClips(r.clips || [])),
  ]);
  useEffect(() => { if (live) load(); }, [id, live]); // eslint-disable-line react-hooks/exhaustive-deps
  const [refreshing, onRefresh] = useRefresh(load);

  const message = () => openDM(id);
  const follow = async () => {
    const on = !info?.iFollow;
    setInfo((x) => ({ ...x, iFollow: on, followers: (x?.followers || 0) + (on ? 1 : -1) }));
    const r = await req('follow:set', { userId: id, on });
    if (!r.error) setInfo(r);
  };
  const friend = async () => {
    const r = rel === 'incoming' ? await req('friend:accept', { userId: id }) : await req('friend:request', { username: u.username });
    if (!r.error) { setRel(id, rel === 'incoming' ? 'friend' : 'outgoing'); haptic.success(); }
  };
  const tile = Math.floor((W - 4) / 3); // (rounded down: always three in a row, see capp/explore.js)
  // (their profile colours sit under a dark veil: the words on it are light, also in a light theme)
  const on = u.themeColors ? ON_COLOURS : {};

  return (
    <>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: 40 }} contentInsetAdjustmentBehavior="never" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.muted} />}>
        {/* (their two profile colours, darkened a little so the words stay readable) */}
        {u.themeColors ? <LinearGradient colors={u.themeColors} style={StyleSheet.absoluteFill} /> : null}
        {u.themeColors ? <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.3)' }]} /> : null}
        {s.nonUnified ? (
          // NonUnified UI: a photo app's profile: the picture with the numbers beside it, the name and bio, the buttons
          <View style={[st.ig, { paddingTop: insets.top }]}>
            {/* (the username in the middle of the top row; the screen's back and ⋯ buttons sit on its sides) */}
            <View style={st.igBar}><Text style={st.igHandle} numberOfLines={1}>{u.username}</Text><Marks u={u} size={16} /></View>
            <View style={st.igTop}>
              <View style={st.igPicWrap}>
                <LinearGradient colors={['#feda75', '#fa7e1e', '#d62976', '#962fbf', '#4f5bd5']} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={st.igRing} />
                <View style={st.igPicIn}><Avatar u={u} size={84} frame={false} /></View>
              </View>
              <View style={st.igStats}>
                {[[clips?.length || 0, t('posts')], [info?.followers || 0, t('followers'), 'followers'], [info?.following || 0, t('following'), 'following']].map(([n, label, which]) => (
                  <Pressable key={label} disabled={!which} onPress={() => router.push({ pathname: '/follows', params: { uid: id, which } })} style={st.igStat}>
                    <Text style={st.igN}>{short(n)}</Text>
                    <Text style={st.igL}>{label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10 }}>
              <Text style={st.igName} numberOfLines={1}>{uname(u)}</Text>
              <Marks u={u} size={16} />
            </View>
            {u.pronouns ? <Text style={st.igMuted}>{u.pronouns}</Text> : null}
            {u.about ? <MessageText text={u.about} style={st.igBio} /> : null}
            {u.ft ? <FtChip u={u} /> : null}
            <Text style={st.igMuted} numberOfLines={1}>{statusLine(u)}</Text>
            <View style={st.igBtns}>
              {self ? (
                <>
                  <Pressable onPress={() => openPage('profile-edit')} style={st.igBtn}><Text style={st.igBtnT}>{t('Edit Profile')}</Text></Pressable>
                  <Pressable onPress={() => openPage('status')} style={st.igBtn}><Text style={st.igBtnT}>{t('Status')}</Text></Pressable>
                </>
              ) : (
                <>
                  {info && (info.canFollow !== false || info.iFollow) ? (
                    <Pressable onPress={follow} style={[st.igBtn, !info.iFollow && st.igBlue]}>
                      <Text style={[st.igBtnT, !info.iFollow && { color: '#fff' }]}>{info.iFollow ? t('Following') : t('Follow')}</Text>
                      {info.iFollow ? <Icon name="expand-more" size={18} color={C.strong} /> : null}
                    </Pressable>
                  ) : null}
                  <Pressable onPress={message} style={st.igBtn}><Text style={st.igBtnT}>{t('Message')}</Text></Pressable>
                  {rel !== 'friend' && rel !== 'blocked' ? <Pressable disabled={rel === 'outgoing'} onPress={friend} style={[st.igBtn, st.igSq]}><Icon name={rel === 'outgoing' ? 'schedule' : rel === 'incoming' ? 'how-to-reg' : 'person-add-alt-1'} size={19} color={C.strong} /></Pressable> : null}
                </>
              )}
            </View>
            {details?.blocked ? <View style={st.locked}><Icon name="block" size={18} color={C.muted} /><Text style={{ color: C.muted, flex: 1 }}>{t('You blocked this person. You don’t see their profile, and they don’t see yours.')}</Text></View> : details?.private ? <View style={st.locked}><Icon name="lock" size={18} color={C.muted} /><Text style={{ color: C.muted }}>{t('This profile is private.')}</Text></View> : null}
          </View>
        ) : (
          <>
        <View style={[st.banner, { backgroundColor: u.bannerColor || '#2b2d31' }]}>
          {u.banner ? <Image source={{ uri: url(u.banner) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
        </View>
        <View style={st.head}>
          <View style={st.pic}><Avatar u={u} size={96} status /></View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
            <Name u={u} style={[st.name, on.strong]} big />
            <Marks u={u} size={20} />
          </View>
          <View style={st.subRow}>
            <Text style={[st.user, on.muted]}>@{u.username}{u.pronouns ? `  ·  ${u.pronouns}` : ''}</Text>
            <Tag u={u} />
          </View>
          <Badges u={u} />
          <Text style={[st.status, on.text]} numberOfLines={1}>{statusLine(u)}</Text>

          <Votes id={id} />
          <View style={st.stats}>
            {/* (tapping them: who follows them, who they follow) */}
            <Pressable onPress={() => router.push({ pathname: '/follows', params: { uid: id, which: 'followers' } })} style={({ pressed }) => [st.stat, pressed && { opacity: 0.6 }]}><Text style={[st.statN, on.strong]}>{short(info?.followers || 0)}</Text><Text style={[st.statL, on.muted]}>{t('followers')}</Text></Pressable>
            <Pressable onPress={() => router.push({ pathname: '/follows', params: { uid: id, which: 'following' } })} style={({ pressed }) => [st.stat, pressed && { opacity: 0.6 }]}><Text style={[st.statN, on.strong]}>{short(info?.following || 0)}</Text><Text style={[st.statL, on.muted]}>{t('following')}</Text></Pressable>
            <View style={st.stat}><Text style={[st.statN, on.strong]}>{short((clips || []).reduce((n, c) => n + (c.likes || 0), 0))}</Text><Text style={[st.statL, on.muted]}>{t('likes')}</Text></View>
          </View>

          {self ? (
            <View style={st.btns}><Btn label={t('Edit Profile')} onPress={() => openPage('profile-edit')} /><Btn label={t('Status')} onPress={() => openPage('status')} /></View>
          ) : (
            <View style={st.btns}>
              {info && (info.canFollow !== false || info.iFollow) ? <Btn label={info.iFollow ? t('Following') : t('Follow')} primary={!info.iFollow} onPress={follow} /> : null}
              <Btn label={t('Message')} primary={!!info?.iFollow || info?.canFollow === false} onPress={message} />
              {rel !== 'friend' && rel !== 'blocked' ? <Btn icon={rel === 'outgoing' ? 'schedule' : rel === 'incoming' ? 'how-to-reg' : 'person-add-alt-1'} disabled={rel === 'outgoing'} onPress={friend} /> : null}
            </View>
          )}
          {u.about ? <View style={st.bio}><MessageText text={u.about} style={[st.bioText, on.text]} /></View> : null}
          {u.ft ? <FtChip u={u} /> : null}
          {details?.blocked ? <View style={st.locked}><Icon name="block" size={18} color={C.muted} /><Text style={{ color: C.muted, flex: 1 }}>{t('You blocked this person. You don’t see their profile, and they don’t see yours.')}</Text></View> : details?.private ? <View style={st.locked}><Icon name="lock" size={18} color={C.muted} /><Text style={{ color: C.muted }}>{t('This profile is private.')}</Text></View> : null}
        </View>
          </>
        )}
        {!details?.private && !s.nonUnified ? (
          <>
            {u.createdAt ? <Section title={t('Member Since')}><Text style={st.since}>{new Date(u.createdAt).toLocaleDateString(LANG === 'tr' ? 'tr-TR' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' })}</Text></Section> : null}
            <Socials u={u} />
            <Covers title={t('Game Collection')} list={u.games} />
            <Covers title={t('Films and Series')} list={u.movies} />
            <Songs list={u.music} />
          </>
        ) : null}
        {!self && !s.nonUnified ? <Mutuals id={id} /> : null}

        {self ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.mine}>
            {MINE.filter(([, , to]) => to !== 'sub' || s.me?.sub?.visible).map(([ic, label, to, color]) => (
              <Pressable key={to} onPress={() => { haptic.light(); openPage(to); }} style={({ pressed }) => [st.short, pressed && { transform: [{ scale: 0.94 }] }]}>
                {s.nonUnified ? <View style={st.igHl}><Icon name={ic} size={28} color={C.strong} /></View> : <View style={[st.shortIc, { backgroundColor: color }]}><Icon name={ic} size={24} color="#fff" /></View>}
                <Text style={st.shortText} numberOfLines={1}>{t(label)}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {!details?.private && !details?.blocked ? <ProfileSections id={id} self={self} /> : null}

        {s.nonUnified ? (
          <View style={st.igTabs}><View style={[st.igTab, st.igTabOn]}><Icon name="grid-on" size={26} color={C.strong} /></View><View style={st.igTab}><Icon name="smart-display" size={26} color={C.faint} /></View><View style={st.igTab}><Icon name="assignment-ind" size={26} color={C.faint} /></View></View>
        ) : <View style={st.gridHead}><Icon name="grid-on" size={20} color={C.strong} /><Text style={st.gridTitle}>{t('Clips')}</Text></View>}
        <View style={st.grid}>
          {(clips || []).map((c, i) => (
            <Pressable key={c.id} onPress={() => { haptic.light(); playClips(clips, i); }} style={{ width: tile, height: tile * (s.nonUnified ? 1.33 : 1.4) }}>
              <Image source={{ uri: url(c.thumb) }} style={StyleSheet.absoluteFill} contentFit="cover" />
              {s.nonUnified ? <View style={st.igMark}><Icon name={c.photos?.length > 1 ? 'collections' : c.photos ? 'photo' : 'smart-display'} size={18} color="#fff" /></View>
                : <View style={st.views}><Icon name="favorite-border" size={13} color="#fff" /><Text style={st.viewsN}>{short(c.likes)}</Text></View>}
            </Pressable>
          ))}
        </View>
        {clips && !clips.length ? <Text style={st.none}>{t('No clips yet')}</Text> : null}
        <Pressable onPress={() => openPage('profile', id)} style={st.moreLink}><Text style={{ color: C.muted, fontWeight: '600' }}>{t('More on the profile')}</Text><Icon name="chevron-right" size={20} color={C.muted} /></Pressable>
      </ScrollView>
      {/* (over the whole screen and not scrolling with it: what rises starts at the very bottom) */}
      {u.profileEffect ? <ProfileFx effect={u.profileEffect} w={W} h={SCREEN_H} /> : null}
      <Sheet visible={!!menu} onClose={() => setMenu(false)} actions={self ? [] : [
        { label: t(s.me?.friendNames?.[id] ? 'Change nickname' : 'Set a nickname'), icon: 'edit', onPress: () => { setNick(s.me?.friendNames?.[id] || ''); setNaming(true); } },
        { label: t('More on the profile'), icon: 'person', onPress: () => openPage('profile', id) },
        rel === 'friend' && !IOS && { label: t('Send Dalga'), icon: 'waves', onPress: () => openPage('dalga-send', id) },
        { label: t('Report'), icon: 'flag', danger: true, onPress: () => openPage('report-user', id) },
        rel !== 'blocked' && { label: t('Block'), icon: 'block', danger: true, onPress: () => req('friend:block', { userId: id }).then(() => setRel(id, 'blocked')) },
      ].filter(Boolean)} />
      {/* a nickname: what you call them (only you see it, everywhere in the app; friendname:set) */}
      <Sheet visible={naming} onClose={() => setNaming(false)} title={t('Nickname for {name}', { name: u.displayName || u.username })}>
        <View style={{ gap: 10, paddingBottom: 8 }}>
          <TextInput value={nick} onChangeText={setNick} autoFocus maxLength={32} placeholder={u.displayName || u.username} placeholderTextColor={C.faint} style={st.nickInput} keyboardAppearance={C.scheme} selectionColor={C.brand} />
          <Text style={st.nickHint}>{t('Only you see it, everywhere in UnTidl.')}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {s.me?.friendNames?.[id] ? <Pressable onPress={() => saveNick('')} style={[st.btn, { flex: 1 }]}><Text style={st.btnText}>{t('Remove')}</Text></Pressable> : null}
            <Pressable onPress={() => saveNick(nick.trim())} style={[st.btn, st.btnPrimary, { flex: 1 }]}><Text style={[st.btnText, { color: C.onBrand }]}>{t('Save')}</Text></Pressable>
          </View>
        </View>
      </Sheet>
    </>
  );
}

const ON_COLOURS = { strong: { color: '#fff' }, text: { color: 'rgba(255,255,255,0.9)' }, muted: { color: 'rgba(255,255,255,0.72)' } };

const st = StyleSheet.create({
  // (NonUnified UI: a photo app's profile)
  ig: { paddingHorizontal: 16, paddingTop: 10 },
  igTop: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  igBar: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 50, marginBottom: 6 },
  igHandle: { color: C.strong, fontSize: 18, fontWeight: '800', flexShrink: 1 },
  igPicWrap: { width: 96, height: 96, alignItems: 'center', justifyContent: 'center' },
  igRing: { position: 'absolute', width: 96, height: 96, borderRadius: 48 },
  igPicIn: { width: 90, height: 90, borderRadius: 45, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  igStats: { flex: 1, flexDirection: 'row', justifyContent: 'space-around' },
  igStat: { alignItems: 'center' },
  igN: { color: C.strong, fontSize: 18, fontWeight: '700' },
  igL: { color: C.strong, fontSize: 14 },
  igName: { color: C.strong, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  igMuted: { color: C.muted, fontSize: 14, marginTop: 2 },
  igBio: { color: C.strong, fontSize: 14.5, lineHeight: 20, marginTop: 2 },
  igBtns: { flexDirection: 'row', gap: 6, marginTop: 14, marginBottom: 6 },
  igBtn: { flex: 1, height: 34, borderRadius: 8, backgroundColor: C.bg1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  igBlue: { backgroundColor: '#0095f6' },
  igSq: { flex: 0, width: 38 },
  igBtnT: { color: C.strong, fontWeight: '700', fontSize: 14 },
  igHl: { width: 64, height: 64, borderRadius: 32, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.bg1, alignItems: 'center', justifyContent: 'center' },
  igTabs: { flexDirection: 'row', marginTop: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  igTab: { flex: 1, alignItems: 'center', paddingVertical: 10 },
  igTabOn: { borderBottomWidth: 1.5, borderBottomColor: C.strong },
  igMark: { position: 'absolute', top: 6, right: 6 },
  subRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 2 },
  since: { color: C.strong, fontSize: 15 },
  topBar: { position: 'absolute', left: 12, right: 12, zIndex: 5, flexDirection: 'row', justifyContent: 'space-between' },
  round: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' },
  banner: { height: 170 },
  head: { alignItems: 'center', paddingHorizontal: 16, marginTop: -54 },
  pic: { padding: 5, borderRadius: 60, backgroundColor: C.bg },
  name: { color: C.strong, fontSize: 23, fontWeight: '800' },
  user: { color: C.muted, fontSize: 14.5, marginTop: 2 },
  status: { color: C.text, fontSize: 14, marginTop: 6 },
  stats: { flexDirection: 'row', gap: 34, marginTop: 16 },
  stat: { alignItems: 'center' },
  statN: { color: C.strong, fontSize: 18, fontWeight: '800' },
  statL: { color: C.muted, fontSize: 13 },
  btns: { flexDirection: 'row', gap: 8, marginTop: 16, alignSelf: 'stretch' },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 42, paddingHorizontal: 10, borderRadius: 12, backgroundColor: C.bg1 },
  btnSquare: { width: 42, paddingHorizontal: 0 },
  btnPrimary: { backgroundColor: C.brand },
  btnText: { color: C.strong, fontWeight: '700', fontSize: 15 },
  ftChip: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'center', marginTop: 10, paddingVertical: 5, paddingLeft: 6, paddingRight: 12, borderRadius: 999, backgroundColor: C.bg2 },
  ftChipText: { color: C.strong, fontWeight: '700', fontSize: 13 },
  bio: { alignSelf: 'stretch', marginTop: 16, padding: 14, borderRadius: 14, backgroundColor: C.bg2 },
  bioText: { color: C.text, fontSize: 15, lineHeight: 21 },
  locked: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 16 },
  gridHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 22, paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: C.strong, alignSelf: 'center', paddingHorizontal: 30 },
  gridTitle: { color: C.strong, fontWeight: '700', fontSize: 15 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2, marginTop: 2 },
  views: { position: 'absolute', left: 6, bottom: 5, flexDirection: 'row', alignItems: 'center', gap: 3 },
  viewsN: { color: '#fff', fontSize: 12.5, fontWeight: '700', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 },
  none: { color: C.muted, textAlign: 'center', marginTop: 24 },
  mine: { gap: 14, paddingHorizontal: 16, paddingTop: 20 },
  short: { width: 74, alignItems: 'center', gap: 6 },
  shortIc: { width: 58, height: 58, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  shortText: { color: C.text, fontSize: 12, fontWeight: '600' },
  nickInput: { height: 46, borderRadius: 12, backgroundColor: C.bg1, color: C.strong, fontSize: 16, paddingHorizontal: 14 },
  nickHint: { color: C.muted, fontSize: 13, marginLeft: 4 },
  moreLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 22 },
});
