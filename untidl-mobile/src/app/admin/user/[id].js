// Admin Panel → an account (public/js/admin.js userDetail): who they are, the moderation buttons, their supporter
// tier, badges, staff permissions, camera rules, what they own, linked accounts, servers, reports, notices, history.
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { S, req } from '../../../lib/data';
import { C } from '../../../lib/config';
import { t } from '../../../lib/i18n';
import { uname } from '../../../lib/format';
import { STAFF_PERMS, day, flags, logText, run, staffCan, statusColor, statusText, ticketTitle, when } from '../../../lib/admin';
import { Avatar } from '../../../components/ui';
import { Text } from '../../../components/Txt';
import { Btn, Btns, Card, Check, Field, Flags, Grid, H, Hint, Loading, Page, Pill, Tabs, Toggle, UserRow, ask, confirm, reasonField, toast } from '../../../components/AdminKit';
import { UserActions } from '../../../components/AdminActions';
import { ServerIcon } from '../../../components/AdminBits';

const TIERS = [[0, 'None'], [1, 'Tide Basic'], [2, 'Tide Plus'], [3, 'Tide Pro']];
const NOTICE = { warning: 'Warning', mute: 'Mute', video_lock: 'Live access taken away', reset: 'Profile reset', server_removed: 'Server removed' };
const KIND = { frame: 'Frame', effect: 'Profile Effect', banner: 'Banner', bundle: 'Bundle' };

export default function AdminUser() {
  const { id } = useLocalSearchParams();
  const [r, setR] = useState(null);
  const [links, setLinks] = useState(null);
  const [cos, setCos] = useState(null);
  const [tier, setTier] = useState(0);
  const [days, setDays] = useState('30');
  const load = useCallback(async () => {
    const x = await req('admin:user', { userId: id });
    setR(x);
    if (x.error) return;
    setTier(x.user.sub?.tier || 0);
    req('admin:links', { userId: id }).then(setLinks);
    if (staffCan('cosmetics') && !x.user.deleted) req('admin:cosmetics', { userId: id }).then((c) => setCos({ ...c, keys: [], dalga: '0', wearing: false, reason: '' }));
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (!r) return <Page title={t('Users')}><Loading /></Page>;
  if (r.error) return <Page title={t('Users')}><Hint>{t(r.error)}</Hint></Page>;
  const u = r.user;
  const me = S.me || {};
  const why = (l) => [l.devs && t('same device'), l.fps && t('similar browser'), l.nets && t('same network')].filter(Boolean).join(' · ');
  const savePerms = async (list) => { const x = await run('admin:staff:perms', { userId: id, perms: list }); if (x) setR((o) => ({ ...o, user: { ...o.user, staffPerms: x.perms } })); };
  const toggle = async (ev, data, ok) => { if (await run(ev, { userId: id, ...data }, ok)) load(); };
  return (
    <Page title={uname(u)} onRefresh={load}>
      <View style={st.head}>
        <Avatar u={u} size={72} frame={false} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={st.name}>{u.displayName || u.username}</Text>
          <Hint>@{u.username} · {u.online ? t('Online') : u.lastSeen ? t('Last seen {date}', { date: when(u.lastSeen) }) : t('Offline')}</Hint>
          <Flags list={flags(u)} />
        </View>
      </View>
      <UserActions u={u} after={load} />

      {staffCan('subs') && !u.deleted ? (
        <Card>
          <Text style={st.bold}>{t('Supporter tier')}: <Text style={st.muted}>{u.sub ? `${TIERS[u.sub.tier][1]} · ${t('until {date}', { date: day(u.sub.until) })}` : t('None')}</Text></Text>
          <Tabs value={tier} onChange={setTier} options={TIERS.map(([v, l]) => [v, v ? l : t(l)])} />
          <View style={st.row}><Field value={days} onChangeText={setDays} keyboardType="number-pad" style={{ width: 90 }} /><Hint>{t('days')}</Hint>
            <Btn kind="brand" label={t('Apply')} onPress={async () => { if (await run('admin:sub', { userId: id, tier, days: +days || 30 }, 'Changes saved')) load(); }} /></View>
        </Card>
      ) : null}

      <Btns>
        {!u.deleted && staffCan('verify') ? (
          <>
            <Btn icon="verified" label={u.verified ? t('Remove verification') : t('Verify account')} onPress={() => toggle('admin:verify', { verified: !u.verified }, u.verified ? 'Verification removed' : 'Account verified')} />
            <Btn icon="explore" label={u.guide ? t('Remove Guide badge') : t('Give Guide badge')} onPress={() => toggle('admin:guide', { guide: !u.guide }, u.guide ? 'Guide badge removed' : 'Guide badge given')} />
            <Btn icon="star" label={u.nominated ? t("Remove \"ReTidl's Pick\"") : t("Give \"ReTidl's Pick\"")} onPress={() => toggle('admin:nominate', { nominated: !u.nominated }, u.nominated ? 'Badge removed' : 'Badge given')} />
          </>
        ) : null}
        {!u.deleted && staffCan('ambassadors') ? <Btn icon="campaign" label={u.ambassador ? t('Remove ambassador') : t('Make ambassador')} onPress={async () => {
          if (u.ambassador && !(await confirm(t('Remove ambassador'), t('Their codes will stop working. Everyone who joined with their codes and has no email will have to add and verify an email before they can use ReTidl again.'), 'Remove', true))) return;
          const x = await run('admin:ambassador', { userId: id, on: !u.ambassador });
          if (x) { toast(u.ambassador ? t('Ambassador role removed · {n} accounts must add an email', { n: x.affected || 0 }) : t('Now an ambassador')); load(); }
        }} /> : null}
        {u.ban && staffCan('ipBan') && !u.founder ? <Btn icon="block" label={u.ipBanUntil ? t('Lift the network block') : t('Block their network too')} onPress={async () => {
          const on = !u.ipBanUntil;
          const x = await run('admin:ipban', { userId: id, on });
          if (x) { toast(!on ? t('Network block lifted') : x.ips ? t('{n} network(s) blocked', { n: x.ips }) : t('No network is known for this account yet, so none was blocked.')); load(); }
        }} /> : null}
        {u.ft && staffCan('ban') && !u.deleted ? <Btn icon="cake" label={t('Change date of birth')} onPress={async () => {
          const v = await ask({ title: t('Change date of birth'), desc: t('Only change it when they proved their real date of birth. It decides their FriendTidl age group.'), submit: 'Save', fields: [{ k: 'birth', label: t('Date of birth'), placeholder: 'YYYY-MM-DD', value: u.ft.birthDate || '' }] });
          if (!v) return;
          const x = await run('admin:ft', { userId: id, birth: String(v.birth || '').trim() }, t('Changes saved'));
          if (x) load();
        }} /> : null}
        {u.ft && staffCan('ban') && !u.deleted ? <Btn icon="block" label={u.ft.ftBanned ? t('Let back into FriendTidl') : t('Keep out of FriendTidl')} onPress={async () => { const x = await run('admin:ft', { userId: id, banned: !u.ft.ftBanned }, t('Changes saved')); if (x) load(); }} /> : null}
        {me.founder && !u.founder && !u.deleted ? <Btn icon="shield" label={u.staff ? t('Remove from staff') : t('Make staff')} onPress={async () => {
          if (!u.staff && !(await confirm(t('Make staff'), t('{name} becomes ReTidl staff with nothing allowed yet. You then tick what they may do on this page.', { name: u.username }), 'Make Staff'))) return;
          toggle('admin:staff', { staff: !u.staff });
        }} /> : null}
      </Btns>

      <Grid items={[
        [t('Email'), u.emailHidden ? t('Hidden') : u.email || '—'],
        [t('User ID'), u.id],
        [t('Joined'), when(u.createdAt)],
        u.ft && [t('Date of birth'), u.ft.birthDate ? `${u.ft.birthDate} (${t('{n} years old', { n: u.ft.age })}${u.ft.estimated ? ` · ${t('estimated by the age check')}` : ''}${u.ft.group ? ` · ${u.ft.group}` : ''})` : '—'],
        u.ft && ['FriendTidl', `${u.ft.ftBanned ? t('Kept out') : u.ft.ftProfile ? t('Has a profile') : t('No profile')}${u.ft.ftReports ? ` · ${t('{n} reports', { n: u.ft.ftReports })}` : ''}`],
        [t('Logged in devices'), String(u.sessions)],
        u.didit && [t('Didit user ID'), u.didit.id || '—'],
        u.didit && [t('Didit status'), `${u.didit.status || '—'}${u.didit.closed ? ` · ${t('Closed (2 failed checks)')}` : ''}${u.didit.check ? ` · ${t('Age check')}: ${u.didit.check}` : ''}`],
        u.didit?.scans?.length && [t('Didit sessions'), u.didit.scans.map((s) => `${s.id} · ${s.status}${s.age != null ? ` (${s.age}${s.how ? `, ${s.how}` : ''})` : ''} · ${when(s.at)}`).join('\n'), true],
        u.child && [t('Parent consent'), u.parentConsentAt ? when(u.parentConsentAt) : '—'],
        u.ambassadorCode && [t('Signed up with code'), u.ambassadorCode],
        u.ban && [t('Ban reason'), u.ban.reason || '—', true],
        u.liveLock && [t('Live access taken away'), t('until {date}', { date: when(u.liveLock.until) }), true],
        u.mute && [t('Mute reason'), u.mute.reason || '—', true],
        u.about && [t('About Me'), u.about, true],
      ]} />
      <Btn icon="content-copy" label={t('Copy ID')} onPress={() => { Clipboard.setStringAsync(u.id); toast(t('Copied')); }} />

      {u.staffPerms ? (
        <>
          <H>{t('What this staff member can do')}</H>
          <Hint>{t('Tick what {name} may do. Everything else is refused, and the pages they cannot use are hidden from them.', { name: u.username })}</Hint>
          <Btns><Btn label={t('Select all')} onPress={() => savePerms(STAFF_PERMS.map(([k]) => k))} /><Btn label={t('Clear all')} onPress={() => savePerms([])} /></Btns>
          {STAFF_PERMS.map(([k, label, desc]) => <Check key={k} on={u.staffPerms.includes(k)} label={t(label)} sub={t(desc)} onPress={() => savePerms(u.staffPerms.includes(k) ? u.staffPerms.filter((p) => p !== k) : [...u.staffPerms, k])} />)}
        </>
      ) : null}

      {staffCan('mute') && !u.staff ? (
        <>
          <H>{t('Camera and screen sharing')}</H>
          <Hint>{t('New accounts can use them after {days} days. Video reported by two people in a call is turned off and locked (1 day, then 7, then 30).', { days: me.videoMinDays ?? 7 })}</Hint>
          <Btns><Btn label={t('Allow now')} onPress={() => toggle('admin:video', { mode: 'allow', days: 7, reason: '' }, 'Changes saved')} /><Btn label={t('Back to normal')} onPress={() => toggle('admin:video', { mode: 'default', days: 7, reason: '' }, 'Changes saved')} /></Btns>
        </>
      ) : null}

      {cos ? (
        <>
          <H>{t('Cosmetics and Dalga')}</H>
          {cos.error ? <Hint>{t(cos.error)}</Hint> : (
            <Card>
              {cos.items.length ? cos.items.map((x) => me.founder
                ? <Check key={x.key} on={cos.keys.includes(x.key)} label={x.name} sub={t(KIND[x.kind] || x.kind)} onPress={() => setCos((o) => ({ ...o, keys: o.keys.includes(x.key) ? o.keys.filter((y) => y !== x.key) : [...o.keys, x.key] }))} />
                : <Hint key={x.key}>{x.name} · {t(KIND[x.kind] || x.kind)}</Hint>) : <Hint>{t('Nothing bought or gifted.')}</Hint>}
              <Text style={st.bold}>{t('Dalga: {n}', { n: (cos.balance / 10).toLocaleString() })}</Text>
              {me.founder ? (
                <>
                  <View style={st.row}><Field value={cos.dalga} onChangeText={(v) => setCos((o) => ({ ...o, dalga: v }))} keyboardType="number-pad" style={{ width: 100 }} /><Hint>{t('to take away')}</Hint></View>
                  <Check on={cos.wearing} label={t('Also take off the frame and effect they wear now')} onPress={() => setCos((o) => ({ ...o, wearing: !o.wearing }))} />
                  <Field value={cos.reason} onChangeText={(v) => setCos((o) => ({ ...o, reason: v }))} placeholder={t('Reason (only staff see it)')} maxLength={300} />
                  <Btns>
                    <Btn kind="red" label={t('Take away selected')} onPress={async () => {
                      const n = +cos.dalga || 0;
                      if (!(await confirm(t('Take away'), t('This cannot be undone. {what}', { what: [cos.keys.length ? t('{n} item(s)', { n: cos.keys.length }) : '', n ? `${n} Dalga` : ''].filter(Boolean).join(', ') }), 'Take away', true))) return;
                      if (await run('admin:cosmetics:remove', { userId: id, keys: cos.keys, dalga: n, wearing: cos.wearing, reason: cos.reason }, 'Changes saved')) load();
                    }} />
                    <Btn label={t('Select all')} onPress={() => setCos((o) => ({ ...o, keys: o.items.map((x) => x.key) }))} />
                  </Btns>
                </>
              ) : <Hint>{t('Only the founder can take these or Dalga away.')}</Hint>}
            </Card>
          )}
        </>
      ) : null}

      <H>{t('Linked accounts')}</H>
      <Hint>{t('Other accounts seen on the same device, network or browser. The same device almost always means the same person.')}</Hint>
      {!links ? <Loading /> : (links.links || []).length ? links.links.map((l) => (
        <UserRow key={l.user.id} u={l.user} sub={why(l)} onPress={() => router.push(`/admin/user/${l.user.id}`)} right={l.banned ? <Pill text={t('Banned')} color={C.red} /> : l.devs ? <Pill text={t('Same device')} color={C.red} /> : null} />
      )) : <Hint>{t('None.')}</Hint>}
      {staffCan('ipBan') && !u.staff && links ? <Toggle label={t('May use a VPN')} desc={t('VPNs, proxies and Tor are blocked for everyone else.')} value={!!links.vpnOk} onChange={async (on) => { if (await run('admin:vpnok', { userId: id, on }, 'Changes saved')) setLinks((o) => ({ ...o, vpnOk: on })); }} /> : null}

      <H>{t('Servers')} — {u.servers.length}</H>
      {u.servers.length ? u.servers.map((s) => (
        <Card key={s.id} onPress={staffCan('servers') ? () => router.push(`/admin/server/${s.id}`) : undefined}>
          <View style={st.row}><ServerIcon s={s} size={30} /><View style={{ flex: 1 }}><Text style={st.bold}>{s.name}</Text><Hint>{t('{n} Members', { n: s.memberCount })}{s.owner ? ' · ' + t('Owner') : ''}</Hint></View></View>
        </Card>
      )) : <Hint>{t('Not in any servers.')}</Hint>}

      <H>{t('Reports about this user')} — {u.reportsAgainst.length}</H>
      {u.reportsAgainst.length ? u.reportsAgainst.map((x) => (
        <Card key={x.id} onPress={staffCan('tickets') ? () => router.push(`/admin/ticket/${x.id}`) : undefined}>
          <View style={st.row}><Text style={[st.bold, { flex: 1 }]}>{ticketTitle(x)}</Text><Pill text={statusText(x.status)} color={statusColor(x.status)} /></View>
          <Hint>#{x.number} · {when(x.createdAt)}</Hint>
        </Card>
      )) : <Hint>{t('No reports.')}</Hint>}

      <H>{t('Notices sent to this user')}</H>
      {u.notices.length ? u.notices.map((n, i) => <Card key={i}><Text style={st.bold}>{t(NOTICE[n.kind] || n.kind)}</Text><Text style={st.body}>{n.reason || '—'}</Text><Hint>{when(n.at)}{n.ack ? ' · ' + t('seen') : ''}</Hint></Card>) : <Hint>{t('None.')}</Hint>}

      <H>{t('Moderation history')}</H>
      {u.history.length ? u.history.map((l, i) => <Card key={l.id || i}><Text style={st.body}>{logText(l)}</Text>{l.reason ? <Hint>{l.reason}</Hint> : null}<Hint>{when(l.at)}</Hint></Card>) : <Hint>{t('None.')}</Hint>}
    </Page>
  );
}
// (kept for a reason asked on its own, as the website's askReason)
export const askReason = (title) => ask({ title, submit: 'Continue', danger: true, fields: [reasonField('Reason')] }).then((v) => (v ? v.reason : null));

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { color: C.strong, fontSize: 22, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bold: { color: C.strong, fontSize: 15, fontWeight: '700' },
  muted: { color: C.muted, fontWeight: '500' },
  body: { color: C.strong, fontSize: 14.5, lineHeight: 20 },
});
