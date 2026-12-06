// Admin Panel → a ticket (public/js/admin.js ticketDetail): who sent it, what was reported (with quick actions on it:
// delete the messages, act on the author, the reported account or server), blue tick and ambassador requests,
// shared DMs, the conversation, a reply as ReTidl Staff, and resolve / close / reopen.
import { useCallback, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { req } from '../../../lib/data';
import { C, url } from '../../../lib/config';
import { Alert } from '../../../lib/alert';
import { t } from '../../../lib/i18n';
import { uname } from '../../../lib/format';
import { categoryLabel, flags, run, staffCan, statusColor, statusText, ticketTitle, when } from '../../../lib/admin';
import { Icon } from '../../../components/ui';
import { Text } from '../../../components/Txt';
import { Btn, Btns, Card, Field, Flags, Grid, H, Hint, Loading, Page, Pill, UserRow, toast } from '../../../components/AdminKit';
import { UserActions, deleteMessages, deleteServer } from '../../../components/AdminActions';
import { Target, Thread } from '../../../components/AdminBits';

export default function AdminTicket() {
  const { id } = useLocalSearchParams();
  const [r, setR] = useState(null);
  const [reply, setReply] = useState('');
  const [dms, setDms] = useState(null);
  const load = useCallback(async () => setR(await req('admin:ticket', { id })), [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (!r) return <Page title={t('Tickets')}><Loading /></Page>;
  if (r.error) return <Page title={t('Tickets')}><Hint>{t(r.error)}</Hint></Page>;
  const tk = r.ticket, x = tk.target;
  const openUser = (uid) => staffCan('users') && router.push(`/admin/user/${uid}`);
  let quick = null;
  if (x?.type === 'messages') {
    const liveIds = x.messages.filter((m, i) => tk.live?.[i]).map((m) => m.id);
    const authors = [...new Map(x.messages.map((m) => [m.authorId, m.author])).values()].filter(Boolean);
    quick = (
      <>
        {!staffCan('deleteMessages') ? null : liveIds.length
          ? <Btn kind="redline" icon="delete" label={liveIds.length === 1 ? t('Delete reported message') : t('Delete {n} reported messages', { n: liveIds.length })} onPress={async () => { if (await deleteMessages(x.channelId, liveIds)) load(); }} />
          : <Hint>{t('The reported messages are already deleted.')}</Hint>}
        {authors.map((a) => <Card key={a.id}><UserRow u={a} sub={t('Author')} onPress={() => openUser(a.id)} /><UserActions u={{ ...a, founder: false }} after={load} /></Card>)}
      </>
    );
  } else if (x?.type === 'user') {
    const lu = tk.liveUser;
    const preset = { avatar: ['avatar'], name: ['name'], banner: ['banner'], bio: ['bio'], profile: ['avatar', 'name', 'banner', 'bio', 'status'] }[x.field] || [];
    const pc = tk.livePiece;
    const piece = !x.artPieceId ? null : pc ? (
      <Card>
        <Text style={{ color: C.strong, fontWeight: '800' }}>{t('Reported art')}{pc.hidden ? ` · ${t('Hidden by reports')}` : ''}</Text>
        <Image source={{ uri: url(pc.photo) }} style={{ width: '100%', height: 240, borderRadius: 10, backgroundColor: C.bg2, marginVertical: 8 }} contentFit="contain" />
        {pc.caption ? <Text style={{ color: C.text, marginBottom: 8 }}>{pc.caption}</Text> : null}
        {staffCan('ban') || staffCan('deleteMessages') ? <Btn kind="redline" icon="delete" label={t('Delete this art')} onPress={() => Alert.alert(t('Delete this art?'), t('It is removed for everyone.'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: async () => { if (await run('art:delete', { id: pc.id }, 'Art deleted')) load(); } }])} /> : null}
      </Card>
    ) : <Hint>{t('The reported art is already deleted.')}</Hint>;
    const ip = tk.liveIrl;
    const irl = !x.irlId ? null : ip ? (
      <Card>
        <Text style={{ color: C.strong, fontWeight: '800' }}>{t('Reported IRL post')}{ip.hidden ? ` · ${t('Hidden by reports')}` : ''}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 8 }}>
          {ip.photos.map((u, i) => <Image key={u + i} source={{ uri: url(u) }} style={{ width: 110, height: 138, borderRadius: 10, backgroundColor: C.bg2 }} contentFit="cover" />)}
        </ScrollView>
        {ip.caption ? <Text style={{ color: C.text, marginBottom: 8 }}>{ip.caption}</Text> : null}
        {staffCan('ban') || staffCan('deleteMessages') ? <Btn kind="redline" icon="delete" label={t('Delete IRL post')} onPress={() => Alert.alert(t('Delete IRL post'), t('This removes the post for everyone. It cannot be undone.'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: async () => { if (await run('irl:delete', { id: ip.id }, 'IRL post deleted')) load(); } }])} /> : null}
      </Card>
    ) : <Hint>{t('The reported IRL post is already deleted.')}</Hint>;
    quick = <>{piece}{irl}{lu ? <Card><UserRow u={lu} sub={`${t('Reported user')} · ${t('now')}`} onPress={() => openUser(lu.id)} /><Flags list={flags(lu)} /><UserActions u={lu} after={load} preset={preset} /></Card> : null}</>;
  } else if (x?.type === 'server') {
    const ls = tk.liveServer;
    quick = ls ? (
      <>
        <Card>
          <UserRow u={{ id: ls.id, displayName: ls.name, avatar: ls.icon }} sub={t('{n} Members', { n: ls.memberCount })} onPress={staffCan('servers') ? () => router.push(`/admin/server/${ls.id}`) : undefined} />
          {staffCan('deleteServer') ? <Btn kind="redline" icon="delete" label={t('Delete Server')} onPress={async () => { if (await deleteServer(ls.id, ls.name)) load(); }} /> : null}
        </Card>
        {ls.owner ? <Card><UserRow u={ls.owner} sub={t('Server Owner')} onPress={() => openUser(ls.owner.id)} /><UserActions u={{ ...ls.owner, founder: false }} after={load} /></Card> : null}
      </>
    ) : <Hint>{t('This server no longer exists.')}</Hint>;
  }
  const status = async (s) => { if (await run('admin:ticket:status', { id, status: s })) load(); };
  return (
    <Page title={`#${tk.number}`} onRefresh={load}>
      <View style={st.row}><Text style={[st.title, { flex: 1 }]}>{ticketTitle(tk)}</Text><Pill text={statusText(tk.status)} color={statusColor(tk.status)} /></View>
      <Hint>#{tk.number} · {t('Opened {date}', { date: when(tk.createdAt) })} · {categoryLabel(tk)}</Hint>
      <H>{t('Reported by')}</H>
      {tk.reporterRow ? <UserRow u={tk.reporterRow} sub={`@${tk.reporterRow.username}${tk.reporterRow.email ? ' · ' + tk.reporterRow.email : ''}`} onPress={() => openUser(tk.reporterRow.id)} /> : null}
      {tk.guest ? <Grid items={[[t('Sent from the website, without an account'), `${tk.guest.email} · ${t('Replies are emailed to them.')}`, true], tk.guest.username && [t('Username'), '@' + tk.guest.username], tk.guest.school && [t('School'), tk.guest.school], tk.guest.className && [t('Class'), tk.guest.className]]} /> : null}
      {tk.category === 'verification' && tk.candidate ? (
        <>
          <H>{t('Blue tick request')}</H>
          <Card><UserRow u={tk.candidate} sub={`@${tk.candidate.username}`} onPress={() => openUser(tk.candidate.id)} />
            {tk.candidate.verified ? <Hint>{t('Already verified.')}</Hint> : staffCan('verify') ? <Btn kind="brand" icon="verified" label={t('Give the blue tick')} onPress={async () => { if (await run('admin:verify', { userId: tk.candidate.id, verified: true }, 'Account verified')) load(); }} /> : null}</Card>
        </>
      ) : null}
      {tk.category === 'ambassador' ? (
        <>
          <H>{t('Ambassador request')}</H>
          {tk.candidate ? <Card><UserRow u={tk.candidate} sub={`@${tk.candidate.username}`} onPress={() => openUser(tk.candidate.id)} />
            {tk.candidate.ambassador ? <Hint>{t('Already an ambassador.')}</Hint> : staffCan('ambassadors') ? <Btn kind="brand" icon="campaign" label={t('Make ambassador')} onPress={async () => { if (await run('admin:ambassador', { userId: tk.candidate.id, on: true }, 'Now an ambassador')) load(); }} /> : null}</Card>
            : <Hint>{t('No ReTidl account with that username.')}</Hint>}
        </>
      ) : null}
      {x ? <><H>{t('Reported content')}</H><Target x={x} live={tk.live} /><H>{t('Actions')}</H>{quick}</> : null}
      {tk.dmShare ? (
        <>
          <H>{t('Shared DMs')}</H>
          <Btn icon="chat" label={t('Open {n} shared messages', { n: tk.dmShare.count })} onPress={async () => { const d = await req('admin:ticket:dms', { id }); if (d.error) return toast(t(d.error), true); setDms(d.messages); }} />
          <Hint>{t('Only you can open these. Opening them is written in the audit log.')}</Hint>
        </>
      ) : null}
      <H>{t('Conversation')}</H>
      <Thread tk={tk} />
      <Field value={reply} onChangeText={setReply} placeholder={t('Reply to the user as ReTidl Staff…')} multiline maxLength={2000} style={{ minHeight: 80, textAlignVertical: 'top' }} />
      <Btns>
        <Btn kind="brand" icon="send" label={t('Send Reply')} onPress={async () => { if (reply.trim() && (await run('admin:ticket:reply', { id, text: reply }, tk.guest ? 'Reply sent by email' : 'Reply sent'))) { setReply(''); load(); } }} />
        {tk.status !== 'resolved' ? <Btn kind="green" label={t('Mark Resolved')} onPress={() => status('resolved')} /> : null}
        {tk.status !== 'closed' ? <Btn label={t('Close')} onPress={() => status('closed')} /> : null}
        {tk.status !== 'open' ? <Btn label={t('Reopen')} onPress={() => status('open')} /> : null}
      </Btns>
      {dms ? <SharedDMs list={dms} onClose={() => setDms(null)} /> : null}
    </Page>
  );
}

/** the DMs shared in a report, laid out as a chat, from its latest message */
function SharedDMs({ list, onClose }) {
  const insets = useSafeAreaInsets();
  const day = (ts) => new Date(ts).toLocaleDateString(undefined, { dateStyle: 'long' });
  const clock = (ts) => new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const names = [...new Map(list.map((m) => [m.authorId, m.author])).values()].map((u) => uname(u || {})).join(' · ');
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: 12 }}>
        <View style={[st.row, { paddingHorizontal: 16, paddingBottom: 10 }]}><Text style={[st.title, { flex: 1 }]} numberOfLines={1}>{names}</Text><Pressable hitSlop={10} onPress={onClose}><Icon name="close" size={24} color={C.strong} /></Pressable></View>
        <ScrollView ref={(r) => r && setTimeout(() => r.scrollToEnd({ animated: false }), 50)} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 20, gap: 4 }}>
          {list.map((m, i) => {
            const prev = list[i - 1];
            const newDay = !prev || day(prev.ts) !== day(m.ts);
            const head = newDay || prev.authorId !== m.authorId || m.ts - prev.ts > 5 * 60e3;
            return (
              <View key={m.id || i}>
                {newDay ? <Text style={st.day}>{day(m.ts)}</Text> : null}
                {head ? <UserRow u={m.author} sub={clock(m.ts)} size={30} /> : null}
                {m.content ? <Text style={[st.body, { marginLeft: 40 }]} selectable>{m.content}</Text> : null}
                {[...(m.attachments || []).map((a) => a.url), ...(m.gif ? [m.gif.url] : [])].map((u) => <Image key={u} source={{ uri: u }} style={st.img} contentFit="contain" />)}
              </View>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { color: C.strong, fontSize: 19, fontWeight: '800' },
  body: { color: C.strong, fontSize: 14.5, lineHeight: 20 },
  day: { color: C.muted, fontSize: 12, fontWeight: '700', textAlign: 'center', marginVertical: 10 },
  img: { width: '80%', height: 200, borderRadius: 12, marginLeft: 40, marginTop: 4, backgroundColor: C.bg1 },
});
