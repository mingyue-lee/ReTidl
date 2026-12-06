// Admin Panel → a server (public/js/admin.js serverDetail): delete it, warn its owner, its marks (official, made by
// ReTidl, never in Discover), its special invite link, owner, channels, reports and members.
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { req } from '../../../lib/data';
import { C, SERVER } from '../../../lib/config';
import { t } from '../../../lib/i18n';
import { uname } from '../../../lib/format';
import { run, staffCan, statusColor, statusText, ticketTitle, when } from '../../../lib/admin';
import { Text } from '../../../components/Txt';
import { Btn, Btns, Card, Field, H, Hint, Loading, Page, Pill, Toggle, UserRow, toast } from '../../../components/AdminKit';
import { deleteServer, warnUser } from '../../../components/AdminActions';
import { ServerIcon } from '../../../components/AdminBits';

export default function AdminServer() {
  const { id } = useLocalSearchParams();
  const [r, setR] = useState(null);
  const [vanity, setVanity] = useState('');
  const load = useCallback(async () => { const x = await req('admin:server', { serverId: id }); setR(x); if (!x.error) setVanity(x.server.vanity || ''); }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (!r) return <Page title={t('Servers')}><Loading /></Page>;
  if (r.error) return <Page title={t('Servers')}><Hint>{t(r.error)}</Hint></Page>;
  const s = r.server;
  const mark = async (k, on) => { const x = await req('admin:server:marks', { serverId: id, [k]: on }); if (x.error) return toast(t(x.error), true); toast(t('Changes saved')); load(); };
  const host = SERVER.replace(/^https?:\/\//, '');
  return (
    <Page title={s.name} onRefresh={load}>
      <View style={st.head}><ServerIcon s={s} size={64} /><View style={{ flex: 1 }}><Text style={st.name}>{s.name}</Text><Hint>{t('{n} Members', { n: s.memberCount })} · {t('Created {date}', { date: when(s.createdAt) })}</Hint></View></View>
      <Btns>
        {staffCan('deleteServer') ? <Btn kind="redline" icon="delete" label={t('Delete Server')} onPress={async () => { if (await deleteServer(id, s.name)) router.back(); }} /> : null}
        {staffCan('warn') && s.owner ? <Btn icon="warning" label={t('Warn Owner')} onPress={() => warnUser(s.owner.id, uname(s.owner))} /> : null}
      </Btns>
      <Toggle label={t('Official server')} desc={t('A blue tick next to the server name, everywhere the name is shown.')} value={s.official} onChange={(on) => mark('official', on)} />
      <Toggle label={t('Made by ReTidl')} desc={t('A "Made by ReTidl" badge on the server. For servers ReTidl itself runs.')} value={s.byUntidl} onChange={(on) => mark('byUntidl', on)} />
      <Toggle label={t('Never allow in Discover')} desc={`${t('Takes this server out of Discover and stops its owner from making it public again, until you turn this off.')}${s.public ? ' ' + t('It is public right now.') : ''}`} value={s.noPublic}
        onChange={async (on) => { const x = await req('admin:server:nopublic', { serverId: id, on }); if (x.error) return toast(t(x.error), true); toast(t(x.noPublic ? 'This server can no longer be public.' : 'This server may be made public again.')); load(); }} />
      {staffCan('vanity') ? (
        <Card>
          <Text style={st.bold}>{t('Special invite link')}</Text>
          <Hint>{host}/invite/</Hint>
          <Field value={vanity} onChangeText={(v) => setVanity(v.toLowerCase().replace(/[^a-z0-9-]/g, ''))} placeholder="turnuva" autoCapitalize="none" autoCorrect={false} maxLength={32} />
          <Btns>
            <Btn kind="brand" label={t('Save Link')} onPress={async () => { if (await run('server:vanity', { serverId: id, code: vanity }, 'Changes saved')) load(); }} />
            {s.vanity ? <Btn icon="content-copy" label={t('Copy')} onPress={() => { Clipboard.setStringAsync(`${SERVER}/invite/${s.vanity}`); toast(t('Copied')); }} /> : null}
            {s.vanity ? <Btn kind="redline" label={t('Remove')} onPress={async () => { if (await run('server:vanity', { serverId: id, code: null }, 'Changes saved')) load(); }} /> : null}
          </Btns>
        </Card>
      ) : null}
      <H>{t('Owner')}</H>
      {s.owner ? <UserRow u={s.owner} sub={`@${s.owner.username}`} onPress={staffCan('users') ? () => router.push(`/admin/user/${s.owner.id}`) : undefined} /> : null}
      <H>{t('Channels')} — {s.channels.length}</H>
      <View style={st.chips}>{s.channels.map((c) => <Pill key={c.id} text={`${c.type === 'voice' ? t('Voice') + ':' : '#'} ${c.name}`} />)}</View>
      <H>{t('Reports')} — {s.reports.length}</H>
      {s.reports.length ? s.reports.map((x) => (
        <Card key={x.id} onPress={staffCan('tickets') ? () => router.push(`/admin/ticket/${x.id}`) : undefined}>
          <View style={st.row}><Text style={[st.bold, { flex: 1 }]}>{ticketTitle(x)}</Text><Pill text={statusText(x.status)} color={statusColor(x.status)} /></View>
          <Hint>#{x.number} · {when(x.createdAt)}</Hint>
        </Card>
      )) : <Hint>{t('No reports.')}</Hint>}
      <H>{t('Members')}</H>
      {s.members.map((m) => <UserRow key={m.id} u={m} sub={`@${m.username}`} size={30} onPress={staffCan('users') ? () => router.push(`/admin/user/${m.id}`) : undefined} />)}
    </Page>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { color: C.strong, fontSize: 22, fontWeight: '800' },
  bold: { color: C.strong, fontSize: 15, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
});
