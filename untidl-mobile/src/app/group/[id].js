// A group chat's page (or a DM's), native, like the details page of a chat in other messaging apps: the group's
// picture and name ("Change name and image": the photo library, cropped square), buttons to add people and to mute,
// what is muted (messages and calls, each on its own: server chat:mute), the people in it (the owner can take
// someone out), and Leave group. Opened by tapping the chat's title.
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Alert } from '../../lib/alert';
import { Text, TextInput } from '../../components/Txt';
import { Avatar, Icon, Sheet, haptic } from '../../components/ui';
import { C } from '../../lib/config';
import { S, req, useS, user } from '../../lib/data';
import { channelTitle, uname } from '../../lib/format';
import { askPhotos } from '../../lib/photos';
import { t } from '../../lib/i18n';

const LENGTHS = [[60, 'For 1 hour'], [480, 'For 8 hours'], [10080, 'For 1 week'], [-1, 'Until I turn it back on']];
/** "Muted for 3 hours" / "Muted" / "Off" */
function muteText(v) {
  if (!v) return t('Off');
  if (v === -1) return t('Muted');
  const m = Math.max(1, Math.round((v - Date.now()) / 60e3));
  return m < 60 ? t('Muted for {n} min', { n: m }) : m < 1440 ? t('Muted for {n} h', { n: Math.round(m / 60) }) : t('Muted for {n} days', { n: Math.round(m / 1440) });
}

export default function GroupPage() {
  const { id } = useLocalSearchParams();
  const s = useS();
  const c = s.channels[id];
  const [muting, setMuting] = useState(null); // 'messages' | 'calls'
  const [options, setOptions] = useState(false);
  const [person, setPerson] = useState(null);
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  if (!c) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  const group = c.type === 'group';
  const other = !group ? user(c.recipients.find((r) => r !== S.me?.id)) : null;
  const mine = s.me?.chatMute?.[c.id] || {};
  const owner = group && c.ownerId === S.me?.id;
  const people = (c.recipients || []).map(user);

  const mute = async (kind, minutes) => {
    haptic.light();
    const r = await req('chat:mute', { channelId: c.id, kind, minutes });
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    // (the server sends 'me' with it, which redraws this page)
  };
  const save = async (data) => {
    setBusy(true);
    const r = await req('group:update', { channelId: c.id, ...data });
    setBusy(false);
    if (r?.error) { Alert.alert('ReTidl', t(r.error)); return false; }
    haptic.success();
    return true;
  };
  const pickPic = async () => {
    if (!(await askPhotos())) return;
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.45, base64: true, preferredAssetRepresentationMode: 'compatible' });
    const a = r.canceled ? null : r.assets?.[0];
    if (!a?.base64) return;
    if (a.base64.length > 3.9e6) return Alert.alert('ReTidl', t('That picture is too big. Try another one.'));
    if (await save({ icon: `data:${a.mimeType && /png|webp/.test(a.mimeType) ? a.mimeType : 'image/jpeg'};base64,${a.base64}` })) setEdit(false);
  };
  const leave = () => Alert.alert(t('Leave group'), t('Are you sure you want to leave this group? You won’t be able to rejoin unless you are re-invited.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Leave group'), style: 'destructive', onPress: async () => { const r = await req('group:leave', { channelId: c.id }); if (r?.error) return Alert.alert('ReTidl', t(r.error)); router.dismissAll?.(); router.replace('/'); } },
  ]);
  const removePerson = (u) => Alert.alert(t('Remove {name}', { name: uname(u) }), t('They leave the group. You can add them back later.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Remove'), style: 'destructive', onPress: async () => { const r = await req('group:remove', { channelId: c.id, userId: u.id }); if (r?.error) Alert.alert('ReTidl', t(r.error)); } },
  ]);
  const action = (icon, label, onPress) => (
    <Pressable onPress={() => { haptic.light(); onPress(); }} style={({ pressed }) => [st.action, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={26} color={C.strong} /><Text style={st.actionText}>{label}</Text>
    </Pressable>
  );
  const row = (icon, label, sub, onPress, danger) => (
    <Pressable onPress={() => { haptic.light(); onPress(); }} style={({ pressed }) => [st.row, pressed && { backgroundColor: 'rgba(255,255,255,0.05)' }]}>
      <Icon name={icon} size={24} color={danger ? C.red : C.strong} />
      <View style={{ flex: 1 }}><Text style={[st.rowText, danger && { color: C.red }]}>{label}</Text>{sub ? <Text style={st.rowSub} numberOfLines={1}>{sub}</Text> : null}</View>
      {danger ? null : <Icon name="chevron-right" size={20} color={C.faint} />}
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ headerShown: true, title: '', headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={st.top}>
          {group ? <Avatar u={people.find((u) => u.id !== S.me?.id)} src={c.icon || undefined} size={104} /> : <Avatar u={other} size={104} />}
          <Text style={st.name} numberOfLines={2}>{group ? channelTitle(c) : uname(other)}</Text>
          {group ? <Pressable onPress={() => { setName(c.name || ''); setEdit(true); }} hitSlop={8}><Text style={st.change}>{t('Change name and image')}</Text></Pressable>
            : <Pressable onPress={() => router.push(`/user/${other.id}`)} hitSlop={8}><Text style={st.change}>{t('View profile')}</Text></Pressable>}
        </View>
        <View style={st.actions}>
          {group ? action('person-add-alt', t('Add'), () => router.push({ pathname: '/groupadd', params: { cid: c.id } })) : action('person', t('Profile'), () => router.push(`/user/${other.id}`))}
          {action(mine.messages || mine.calls ? 'notifications-off' : 'notifications-none', mine.messages || mine.calls ? t('Muted') : t('Mute'), () => setMuting('messages'))}
          {action('more-horiz', t('Options'), () => setOptions(true))}
        </View>
        <Text style={st.h}>{t('Notifications')}</Text>
        {row('chat-bubble-outline', t('Mute messages'), muteText(mine.messages), () => setMuting('messages'))}
        {row('call', t('Mute calls'), muteText(mine.calls), () => setMuting('calls'))}
        {group ? (
          <>
            <Text style={st.h}>{t('People')} · {people.length}</Text>
            {people.map((u) => (
              <Pressable key={u.id} onPress={() => { haptic.light(); setPerson(u); }} style={({ pressed }) => [st.row, pressed && { backgroundColor: 'rgba(255,255,255,0.05)' }]}>
                <Avatar u={u} size={40} status />
                <View style={{ flex: 1 }}><Text style={st.rowText}>{uname(u)}{u.id === S.me?.id ? ` (${t('you')})` : ''}</Text><Text style={st.rowSub}>@{u.username}</Text></View>
                {u.id === c.ownerId ? <Icon name="workspace-premium" size={20} color="#ffcc00" /> : null}
              </Pressable>
            ))}
            {people.length < 15 ? row('group-add', t('Add people'), null, () => router.push({ pathname: '/groupadd', params: { cid: c.id } })) : null}
            <View style={{ height: 12 }} />
            {row('logout', t('Leave group'), null, leave, true)}
          </>
        ) : null}
      </ScrollView>

      {/* how long to mute, for messages or calls */}
      <Sheet visible={!!muting} onClose={() => setMuting(null)} title={muting === 'calls' ? t('Mute calls') : t('Mute messages')}
        actions={[
          ...LENGTHS.map(([m, l]) => ({ label: t(l), icon: 'notifications-off', onPress: () => mute(muting, m) })),
          ...(mine[muting] ? [{ label: t('Unmute'), icon: 'notifications-active', onPress: () => mute(muting, 0) }] : []),
          { label: muting === 'calls' ? t('Mute messages') : t('Mute calls'), icon: muting === 'calls' ? 'chat-bubble-outline' : 'call', onPress: () => setTimeout(() => setMuting(muting === 'calls' ? 'messages' : 'calls'), 50) },
        ]} />
      <Sheet visible={options} onClose={() => setOptions(false)} actions={[
        group && { label: t('Change name and image'), icon: 'edit', onPress: () => { setName(c.name || ''); setEdit(true); } },
        group && { label: t('Add people'), icon: 'person-add-alt', onPress: () => router.push({ pathname: '/groupadd', params: { cid: c.id } }) },
        !group && { label: t('View profile'), icon: 'person', onPress: () => router.push(`/user/${other.id}`) },
        group && { label: t('Leave group'), icon: 'logout', danger: true, onPress: leave },
      ].filter(Boolean)} />
      <Sheet visible={!!person} onClose={() => setPerson(null)} title={person ? uname(person) : ''} actions={person ? [
        { label: t('View profile'), icon: 'person', onPress: () => router.push(`/user/${person.id}`) },
        owner && person.id !== S.me?.id && { label: t('Remove from group'), icon: 'person-remove', danger: true, onPress: () => removePerson(person) },
      ].filter(Boolean) : []} />

      {/* the group's name and picture */}
      <Modal visible={edit} transparent animationType="fade" onRequestClose={() => setEdit(false)}>
        <Pressable style={st.dim} onPress={() => setEdit(false)} />
        <View style={st.editCard}>
          <Text style={st.editTitle}>{t('Change name and image')}</Text>
          <Pressable onPress={pickPic} style={{ alignSelf: 'center' }}>
            <Avatar u={people.find((u) => u.id !== S.me?.id)} src={c.icon || undefined} size={88} />
            <View style={st.camera}><Icon name="photo-camera" size={16} color="#fff" /></View>
          </Pressable>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 18 }}>
            <Pressable onPress={pickPic} hitSlop={8}><Text style={st.change}>{t('Change Picture')}</Text></Pressable>
            {c.icon ? <Pressable onPress={async () => { if (await save({ icon: null })) setEdit(false); }} hitSlop={8}><Text style={[st.change, { color: C.red }]}>{t('Remove Picture')}</Text></Pressable> : null}
          </View>
          <TextInput value={name} onChangeText={setName} placeholder={channelTitle({ ...c, name: null })} placeholderTextColor={C.faint} maxLength={100} style={st.input} keyboardAppearance={C.scheme} selectionColor={C.brand} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable onPress={() => setEdit(false)} style={[st.btn, { backgroundColor: C.bg2 }]}><Text style={st.btnText}>{t('Cancel')}</Text></Pressable>
            <Pressable disabled={busy} onPress={async () => { if (await save({ name: name.trim() })) setEdit(false); }} style={[st.btn, { backgroundColor: C.brand, opacity: busy ? 0.6 : 1 }]}><Text style={[st.btnText, { color: C.onBrand }]}>{t('Save')}</Text></Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  top: { alignItems: 'center', gap: 8, paddingTop: 8, paddingHorizontal: 20 },
  name: { color: C.strong, fontSize: 22, fontWeight: '800', textAlign: 'center', marginTop: 6 },
  change: { color: '#4ea4ff', fontSize: 15, fontWeight: '700' },
  actions: { flexDirection: 'row', justifyContent: 'center', gap: 34, marginTop: 22, marginBottom: 12 },
  action: { alignItems: 'center', gap: 6, minWidth: 64 },
  actionText: { color: C.strong, fontSize: 13 },
  h: { color: C.muted, fontSize: 13, fontWeight: '700', marginTop: 18, marginBottom: 4, paddingHorizontal: 20, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 11 },
  rowText: { color: C.strong, fontSize: 16 },
  rowSub: { color: C.muted, fontSize: 13, marginTop: 1 },
  dim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)' },
  editCard: { position: 'absolute', left: 20, right: 20, top: '22%', borderRadius: 22, backgroundColor: C.bg1, padding: 18, gap: 14 },
  editTitle: { color: C.strong, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  camera: { position: 'absolute', right: 0, bottom: 0, width: 30, height: 30, borderRadius: 15, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.bg1 },
  input: { backgroundColor: C.bg, color: C.strong, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  btn: { flex: 1, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: C.strong, fontWeight: '800', fontSize: 15.5 },
});
