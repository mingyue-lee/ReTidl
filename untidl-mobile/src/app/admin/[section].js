// One page of the native Admin Panel (app/admin/index.js lists them): the same pages, filters and buttons as the
// website's (public/js/admin.js, awards.js, announcements.js, admintest.js), on the same server events.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { BUILD } from '../../components/ForceUpdate';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { S, req, setToken, useS } from '../../lib/data';
import { C } from '../../lib/config';
import { t } from '../../lib/i18n';
import { uname } from '../../lib/format';
import { PERM_LABEL, STAFF_PERMS, day, flags, logText, run, sections, staffCan, statusColor, statusText, targetText, ticketTitle, when } from '../../lib/admin';
import { Avatar, Icon, haptic } from '../../components/ui';
import FtAvatar from '../../components/FtAvatar';
import { Text } from '../../components/Txt';
import { Btn, Btns, Card, Check, Empty, Field, Flags, Grid, H, Hint, Loading, Page, Pill, Tabs, Toggle, UserRow, ask, confirm, reasonField, toast } from '../../components/AdminKit';
import { banUser, deleteMessages } from '../../components/AdminActions';
import { ServerIcon, Subject, phasePill } from '../../components/AdminBits';

const openUser = (id) => staffCan('users') && router.push(`/admin/user/${id}`);
const openServer = (id) => router.push(`/admin/server/${id}`);
const openTicket = (id) => router.push(`/admin/ticket/${id}`);

/** loads with `load` when the page shows (and again on pull) */
function useLoad(load) {
  const [r, setR] = useState(null);
  const go = useCallback(async () => { const x = await load(); setR(x || {}); return x; }, [load]);
  useFocusEffect(useCallback(() => { go(); }, [go]));
  return [r, go, setR];
}
/** a search box that loads as you type (a short wait between letters) */
function useSearch(ev, key) {
  const [q, setQ] = useState('');
  const [list, setList] = useState(null);
  const tm = useRef(null);
  const load = useCallback(async (v = q) => { const r = await req(ev, { q: v }); setList(r.error ? [] : r[key] || []); return r; }, [ev, key, q]);
  useEffect(() => { clearTimeout(tm.current); tm.current = setTimeout(() => load(q), 250); return () => clearTimeout(tm.current); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  return [q, setQ, list, load];
}

export default function AdminSection() {
  const { section } = useLocalSearchParams();
  const P = PAGES[section];
  const title = sections()?.find((x) => x[0] === section)?.[1] || 'Admin Panel';
  if (!P) return <Page title={t('Admin Panel')}><Empty icon="lock" text="You don't have permission to do that." /></Page>;
  return <P title={t(title)} />;
}

// ---------------------------------------------------------------- Overview
// Force app update: Android builds older than a build number get the "Update ReTidl" screen (components/ForceUpdate.js).
// "Require this phone's build": after installing the newest APK here, everyone on an older one must update.
function ForceUpdateRow() {
  const [build, setBuild] = useState(null);
  const [webBuild, setWebBuild] = useState(0);
  useEffect(() => { req('admin:forceUpdate', {}).then((r) => { if (!r.error) { setBuild(r.build); setWebBuild(r.webBuild || 0); } }); }, []);
  // (only the APK from untidl.com must update; Google Play's builds keep working)
  const setWeb = async (b) => {
    if (b && !(await confirm(t('Force the website APK to update?'), t('Android apps installed from untidl.com that are older than build {b} can only show the Update ReTidl screen until they install the newest APK. Google Play apps are not affected. Make sure the newest APK is on the server first.', { b }), 'Force update'))) return;
    const r = await req('admin:forceUpdate', { webBuild: b });
    if (r.error) return toast(t(r.error), true);
    setWebBuild(r.webBuild || 0);
    toast(r.webBuild ? t('Website APKs older than {b} must update now', { b: r.webBuild }) : t('Force update is off'));
  };
  const set = async (b) => {
    if (b && !(await confirm(t('Force everyone to update?'), t('Android apps older than build {b} can only show the Update ReTidl screen until they install the newest APK. Make sure the newest APK is on the server first.', { b }), 'Force update'))) return;
    const r = await req('admin:forceUpdate', { build: b });
    if (r.error) return toast(t(r.error), true);
    setBuild(r.build);
    toast(r.build ? t('Builds older than {b} must update now', { b: r.build }) : t('Force update is off'));
  };
  return (
    <Card style={{ gap: 8, padding: 14 }}>
      <Text style={{ color: C.strong, fontSize: 16, fontWeight: '800' }}>{t('Force app update')}</Text>
      <Text style={{ color: C.muted, fontSize: 13.5, lineHeight: 19 }}>{build ? t('Android builds older than {b} must update.', { b: build }) : t('Off: old Android builds keep working.')} {t('This phone: build {b}', { b: BUILD || '?' })}</Text>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {BUILD ? <Pressable onPress={() => set(BUILD)} style={({ pressed }) => [{ backgroundColor: C.brand, borderRadius: 12, paddingHorizontal: 14, height: 40, justifyContent: 'center' }, pressed && { opacity: 0.8 }]}><Text style={{ color: C.onBrand, fontWeight: '800' }}>{t("Require this phone's build")}</Text></Pressable> : null}
        {build ? <Pressable onPress={() => set(0)} style={({ pressed }) => [{ backgroundColor: C.bg2, borderRadius: 12, paddingHorizontal: 14, height: 40, justifyContent: 'center' }, pressed && { opacity: 0.8 }]}><Text style={{ color: C.strong, fontWeight: '800' }}>{t('Turn off')}</Text></Pressable> : null}
      </View>
      <Text style={{ color: C.strong, fontSize: 15, fontWeight: '800', marginTop: 6 }}>{t('Website APK only')}</Text>
      <Text style={{ color: C.muted, fontSize: 13.5, lineHeight: 19 }}>{webBuild ? t('APKs from untidl.com older than build {b} must update. Google Play apps keep working.', { b: webBuild }) : t('Off: old APKs from untidl.com keep working.')}</Text>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {BUILD ? <Pressable onPress={() => setWeb(BUILD)} style={({ pressed }) => [{ backgroundColor: C.brand, borderRadius: 12, paddingHorizontal: 14, height: 40, justifyContent: 'center' }, pressed && { opacity: 0.8 }]}><Text style={{ color: C.onBrand, fontWeight: '800' }}>{t('Require build {b} (website APK)', { b: BUILD })}</Text></Pressable> : null}
        {webBuild ? <Pressable onPress={() => setWeb(0)} style={({ pressed }) => [{ backgroundColor: C.bg2, borderRadius: 12, paddingHorizontal: 14, height: 40, justifyContent: 'center' }, pressed && { opacity: 0.8 }]}><Text style={{ color: C.strong, fontWeight: '800' }}>{t('Turn off')}</Text></Pressable> : null}
      </View>
    </Card>
  );
}

function Dashboard({ title }) {
  const s = useS();
  const [lives, setLives] = useState(null);
  const [r, load] = useLoad(useCallback(async () => {
    if (S.me?.founder) req('lives:promo').then((p) => !p.error && setLives(!!p.open));
    return req('admin:stats');
  }, []));
  const stat = (icon, n, label, to) => (
    <Card key={label} style={st.stat} onPress={to ? () => router.push(`/admin/${to}`) : undefined}>
      <Icon name={icon} size={22} color={C.brand} /><Text style={st.statN}>{n ?? '–'}</Text><Text style={st.statL}>{t(label)}</Text>
    </Card>
  );
  const b = r?.backup;
  return (
    <Page title={title} onRefresh={load}>
      {s.me?.founder ? (
        <>
          <Toggle label={t('Christmas mode')} desc={t('For everyone: the logo with the Santa hat everywhere and Christmas bell sounds (calls ring with Jingle Bells).')} value={s.christmas}
            onChange={async (on) => { const x = await req('season:christmas', { on }); if (x.error) return toast(t(x.error), true); toast(t(on ? 'Christmas mode is on for everyone' : 'Christmas mode is off')); }} />
          {Platform.OS === 'android' ? <ForceUpdateRow /> : null}
          <Toggle label={t('Lives open for everyone')} desc={t('Off: everyone sees "Coming with the Christmas Update" and only you and staff can test lives. They open by themselves on Christmas Day; turning this on opens them now and pays everyone who asked to be reminded.')} value={lives}
            onChange={async (on) => {
              if (on && !(await confirm(t('Open lives for everyone?'), t('Everyone can go live and watch from now on, and everyone who asked to be reminded is told and gets their Dalga.'), 'Open lives'))) return;
              const x = await req('lives:open', { on });
              if (x.error) return toast(t(x.error), true);
              setLives(on);
              toast(t(on ? 'Lives are open!' : 'Lives are closed again (Coming with the Christmas Update).'));
            }} />
        </>
      ) : null}
      {!r ? <Loading /> : (
        <View style={st.stats}>
          {stat('person', r.users, 'Accounts', staffCan('users') && 'users')}{stat('wifi', r.online, 'Online now')}
          {stat('explore', r.servers, 'Servers', staffCan('servers') && 'servers')}{stat('confirmation-number', r.openTickets, 'Open tickets', staffCan('tickets') && 'tickets')}
          {stat('gavel', r.banned, 'Banned accounts', staffCan('ban') && 'banned')}
        </View>
      )}
      <Hint>{t('Everything you do here is recorded in the Audit Log.')}</Hint>
      {b ? <Hint style={{ color: b.off || (b.last && !b.last.ok) ? '#ff6b6b' : C.muted }}>{b.off ? t('Automatic backups are turned off.') : !b.last ? t('The first backup is made a minute after the server starts.') : b.last.ok ? t('Last backup: {date}', { date: when(b.last.at) }) : t('The last backup FAILED ({date}): {error}', { date: when(b.last.at), error: b.last.error || '' })}</Hint> : null}
    </Page>
  );
}

// ---------------------------------------------------------------- Admins
function Admins({ title }) {
  const [add, setAdd] = useState('');
  const [open, setOpen] = useState(null);
  const [r, load, setR] = useLoad(useCallback(() => req('admin:staff:list'), []));
  const setPerms = async (x, list) => {
    const y = await run('admin:staff:perms', { userId: x.user.id, perms: list });
    if (y) setR((o) => ({ ...o, staff: o.staff.map((z) => (z.user.id === x.user.id ? { ...z, perms: y.perms } : z)) }));
  };
  return (
    <Page title={r?.staff ? `${title} — ${r.staff.length}` : title} onRefresh={load}>
      <Hint>{t('The ReTidl team: what each person may do, and how active they have been.')}</Hint>
      {r?.canEdit ? (
        <Card>
          <Field value={add} onChangeText={setAdd} placeholder={t('Username')} autoCapitalize="none" autoCorrect={false} />
          <Btn kind="brand" icon="add" label={t('Add admin')} onPress={async () => { if (add.trim() && (await run('admin:staff', { username: add.trim(), staff: true }, 'Added to staff'))) { setAdd(''); load(); } }} />
          <Hint>{t('A new admin starts with no permissions: tick what they may do.')}</Hint>
        </Card>
      ) : null}
      {!r ? <Loading /> : r.error ? <Hint>{t(r.error)}</Hint> : r.staff.map((x) => (
        <Card key={x.user.id}>
          <UserRow u={x.user} sub={`@${x.user.username} · ${t(x.founder ? 'Founder' : 'Admin')}`} onPress={() => openUser(x.user.id)} />
          <Hint>{x.online ? `${t('Online')} · ` : ''}{t('{n} actions in the last 30 days', { n: x.actions30 })}{x.lastAction ? ` · ${t('last: {date}', { date: when(x.lastAction.at) })}` : ''}</Hint>
          <View style={st.chips}>{x.founder ? <Pill text={t('Everything')} color={C.brand} /> : x.perms.length ? x.perms.map((p) => <Pill key={p} text={t(PERM_LABEL[p] || p)} />) : <Hint>{t('No permissions yet.')}</Hint>}</View>
          {r.canEdit && !x.founder ? (
            <>
              <Btn icon="edit" label={t('Change permissions')} onPress={() => setOpen(open === x.user.id ? null : x.user.id)} />
              {open === x.user.id ? (
                <>
                  {STAFF_PERMS.map(([k, label, desc]) => <Check key={k} on={x.perms.includes(k)} label={t(label)} sub={t(desc)} onPress={() => setPerms(x, x.perms.includes(k) ? x.perms.filter((p) => p !== k) : [...x.perms, k])} />)}
                  <Btn kind="redline" label={t('Remove from staff')} onPress={async () => {
                    if (!(await confirm(t('Remove from staff'), t('{name} loses every staff permission and leaves the Admin Panel.', { name: uname(x.user) }), 'Remove', true))) return;
                    if (await run('admin:staff', { userId: x.user.id, staff: false })) load();
                  }} />
                </>
              ) : null}
            </>
          ) : null}
        </Card>
      ))}
    </Page>
  );
}

// ---------------------------------------------------------------- Tickets
function Tickets({ title }) {
  const [status, setStatus] = useState('open');
  const [kind, setKind] = useState('');
  const [r, load] = useLoad(useCallback(() => req('admin:tickets', { status, kind }), [status, kind]));
  return (
    <Page title={title} onRefresh={load}>
      <Tabs value={status} onChange={setStatus} options={[['open', t('Open')], ['resolved', t('Resolved')], ['closed', t('Closed')], ['all', t('All')]]} />
      <Tabs value={kind} onChange={setKind} options={[['', t('All types')], ['report', t('Reports')], ['support', t('Support')]]} />
      {!r ? <Loading /> : r.error ? <Hint>{t(r.error)}</Hint> : r.tickets.length ? r.tickets.map((x) => (
        <Card key={x.id} onPress={() => openTicket(x.id)} style={x.unread ? { borderLeftWidth: 3, borderLeftColor: C.brand } : null}>
          <View style={st.rowBetween}><Icon name={x.kind === 'report' ? 'flag' : 'confirmation-number'} size={18} color={C.muted} /><Text style={st.bold} numberOfLines={2}>{ticketTitle(x)}</Text><Pill text={statusText(x.status)} color={statusColor(x.status)} /></View>
          <Hint>#{x.number} · {when(x.updatedAt)} · {t('by')} {x.reporter ? x.reporter.username : x.guest ? x.guest.email : '?'}{x.targetInfo ? ` · ${targetText(x.targetInfo)}` : ''}</Hint>
        </Card>
      )) : <Empty icon="confirmation-number" text="No tickets here." />}
    </Page>
  );
}

// ---------------------------------------------------------------- Users / Servers (search)
function Users({ title }) {
  const [q, setQ, list, load] = useSearch('admin:users', 'users');
  return (
    <Page title={title} onRefresh={() => load()}>
      <Field value={q} onChangeText={setQ} placeholder={t('Search by username, name, email or ID')} autoCapitalize="none" autoCorrect={false} />
      {!list ? <Loading /> : list.length ? list.map((u) => (
        <Card key={u.id} onPress={() => openUser(u.id)}><UserRow u={u} sub={`@${u.username}${u.email ? ' · ' + u.email : ''}`} /><Flags list={flags(u)} /></Card>
      )) : <Empty icon="person" text="No users found." />}
    </Page>
  );
}
function Servers({ title }) {
  const [q, setQ, list, load] = useSearch('admin:servers', 'servers');
  return (
    <Page title={title} onRefresh={() => load()}>
      <Field value={q} onChangeText={setQ} placeholder={t('Search by server name or ID')} autoCapitalize="none" autoCorrect={false} />
      {!list ? <Loading /> : list.length ? list.map((s) => (
        <Card key={s.id} onPress={() => openServer(s.id)}>
          <View style={st.rowBetween}><ServerIcon s={s} /><View style={{ flex: 1 }}><Text style={st.bold}>{s.name}</Text><Hint>{t('{n} Members', { n: s.memberCount })} · {t('Owner')}: {s.owner?.username || '?'}</Hint></View><Icon name="chevron-right" size={20} color={C.faint} /></View>
        </Card>
      )) : <Empty icon="explore" text="No servers found." />}
    </Page>
  );
}

// ---------------------------------------------------------------- Closed Accounts
const GONE_KINDS = { deactivated: 'Deactivated', delete_request: 'Asked to delete', reactivated: 'Came back', deleted: 'Deleted' };
function Gone({ title }) {
  const [kind, setKind] = useState('');
  const [r, load] = useLoad(useCallback(() => req('admin:gone'), []));
  const rows = (r?.rows || []).filter((x) => !kind || x.kind === kind);
  return (
    <Page title={title} onRefresh={load}>
      <Hint>{t('Who deactivated their account, asked for it to be deleted, came back, or was deleted. Newest first.')}</Hint>
      <Tabs value={kind} onChange={setKind} options={[['', t('All')], ...Object.entries(GONE_KINDS).map(([k, l]) => [k, t(l)])]} />
      {!r ? <Loading /> : rows.length ? rows.map((x) => (
        <Card key={x.id + x.kind + x.at} onPress={() => openUser(x.id)}>
          <UserRow u={{ id: x.id, avatar: x.avatar, avatarColor: x.avatarColor, displayName: x.name, username: x.username }}
            sub={[t(GONE_KINDS[x.kind]), x.at ? when(x.at) : t('a while ago'), x.kind === 'delete_request' && x.now === 'delete_request' && x.deleteAt ? t('deleted on {date}', { date: day(x.deleteAt) }) : '', x.byName ? t('by {name}', { name: x.byName }) : '', x.reason || '',
              x.now === x.kind || x.now === 'gone' ? '' : t('now: {state}', { state: t(x.now === 'active' ? 'Active' : GONE_KINDS[x.now]) })].filter(Boolean).join(' · ') + `\n@${x.username}`} />
        </Card>
      )) : <Empty icon="person" text="Nobody yet." />}
    </Page>
  );
}

// ---------------------------------------------------------------- Messages (by ID)
function Messages({ title }) {
  const [id, setId] = useState('');
  const [m, setM] = useState(null);
  const [err, setErr] = useState('');
  const find = async () => {
    if (!id.trim()) return;
    const r = await req('admin:message', { messageId: id.trim() });
    if (r.error) { setM(null); setErr(t(r.error)); } else { setErr(''); setM(r.message); }
  };
  return (
    <Page title={title}>
      <Hint>{t('Look up a message by its ID (right-click a message → Copy Message ID, or from a report).')}</Hint>
      <Field value={id} onChangeText={setId} placeholder={t('Message ID')} keyboardType="number-pad" onSubmitEditing={find} returnKeyType="search" />
      <Btn kind="brand" icon="search" label={t('Find')} onPress={find} />
      {err ? <Hint>{err}</Hint> : null}
      {m ? (
        <Card>
          <Hint>{m.channel.serverId ? `${m.channel.serverName || ''} › #${m.channel.name || ''}` : t('Direct message')}</Hint>
          <UserRow u={m.author} sub={when(m.ts)} />
          {m.content ? <Text style={st.body} selectable>{m.content}</Text> : null}
          {(m.attachments || []).map((a) => <Image key={a.url} source={{ uri: a.url }} style={st.img} contentFit="contain" />)}
          <Btns>
            {staffCan('deleteMessages') ? <Btn kind="redline" icon="delete" label={t('Delete Message')} onPress={async () => { if (await deleteMessages(m.channel.id, [m.id])) find(); }} /> : null}
            {staffCan('users') ? <Btn icon="person" label={t('View Author')} onPress={() => openUser(m.authorId)} /> : null}
          </Btns>
        </Card>
      ) : null}
    </Page>
  );
}

// ---------------------------------------------------------------- Awards (list; one award: app/admin/award/[id].js)
function Awards({ title }) {
  const [r, load] = useLoad(useCallback(() => req('awards:admin:list'), []));
  return (
    <Page title={title} onRefresh={load}>
      <Btn kind="brand" icon="add" label={t('New Award')} onPress={() => router.push('/admin/award/new')} />
      <Hint>{t('Create events people can join from Friends → Awards. Everyone who meets the rule gets the prize, or is entered into a random draw.')}</Hint>
      {!r ? <Loading /> : r.error ? <Hint>{t(r.error)}</Hint> : r.awards.length ? r.awards.map((a) => (
        <Card key={a.id} onPress={() => router.push(`/admin/award/${a.id}`)}>
          <View style={st.rowBetween}>
            {a.image ? <Image source={{ uri: a.image }} style={st.thumb} /> : <Icon name="card-giftcard" size={22} color={C.muted} />}
            <View style={{ flex: 1 }}><Text style={st.bold}>{a.title}</Text><Hint>{a.prize} · {a.mode === 'lottery' ? t('Random draw') : t('Everyone who qualifies')} · {t('{n} joined', { n: a.entrants })} · {t('{n} winners', { n: a.winners })}</Hint></View>
            {phasePill(a.phase)}
          </View>
        </Card>
      )) : <Empty icon="card-giftcard" text="No awards yet." />}
    </Page>
  );
}

// ---------------------------------------------------------------- Announcements
async function pickImage() {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, base64: true, preferredAssetRepresentationMode: 'compatible' });
  const a = r.canceled ? null : r.assets?.[0];
  return a?.base64 ? `data:${a.mimeType || 'image/jpeg'};base64,${a.base64}` : null;
}
function Announcements({ title }) {
  const [r, load] = useLoad(useCallback(() => req('announcements:list'), []));
  const edit = async (a) => {
    let image;
    const v = await ask({
      title: t(a ? 'Edit Announcement' : 'New Announcement'), submit: a ? 'Save' : 'Publish',
      fields: [
        { k: 'title', type: 'text', label: 'Title', value: a?.title || '', required: true, max: 150 },
        { k: 'body', type: 'area', label: 'Message', value: a?.body || '', hint: 'You can use **bold**, *italic* and links.', max: 5000 },
        { k: 'photo', type: 'check', label: a?.image ? 'Change the photo' : 'Add a photo' },
        { k: 'pinned', type: 'check', label: 'Pin to the top', value: !!a?.pinned },
      ],
    });
    if (!v) return;
    if (v.photo) { image = await pickImage(); if (!image) image = undefined; }
    const x = await run('announcements:save', { id: a?.id, title: v.title, body: v.body, pinned: v.pinned, ...(image !== undefined ? { image } : {}) }, a ? 'Saved' : 'Announcement published');
    if (x) load();
  };
  return (
    <Page title={title} onRefresh={load}>
      <Btn kind="brand" icon="add" label={t('New Announcement')} onPress={() => edit(null)} />
      <Hint>{t('Everyone sees these on the Announcements page, with a badge until they open it.')}</Hint>
      {!r ? <Loading /> : (r.announcements || []).length ? r.announcements.map((a) => (
        <Card key={a.id}>
          <View style={st.rowBetween}>{a.image ? <Image source={{ uri: a.image }} style={st.thumb} /> : <Icon name="campaign" size={22} color={C.muted} />}<View style={{ flex: 1 }}><Text style={st.bold}>{a.title}</Text><Hint>{when(a.at)}{a.pinned ? ' · ' + t('Pinned') : ''}</Hint></View></View>
          <Btns><Btn icon="edit" label={t('Edit')} onPress={() => edit(a)} /><Btn kind="redline" label={t('Delete')} onPress={async () => { if ((await confirm(t('Delete Announcement'), t('Delete this announcement for everyone?'), 'Delete', true)) && (await run('announcements:delete', { id: a.id }))) load(); }} /></Btns>
        </Card>
      )) : <Empty icon="campaign" text="No announcements yet." />}
    </Page>
  );
}

// ---------------------------------------------------------------- Ambassador Codes
function Codes({ title }) {
  const [q, setQ] = useState('');
  const [r, load] = useLoad(useCallback(() => req('codes:list', { mine: false }), []));
  const groups = {};
  for (const c of r?.codes || []) (groups[c.ownerId || '-'] ||= { name: c.ownerName || t('Nobody'), codes: [] }).codes.push(c);
  const ordered = Object.values(groups).map((g) => ({ ...g, users: g.codes.reduce((s, c) => s + c.users, 0) })).sort((a, b) => b.users - a.users);
  const ql = q.trim().toLocaleLowerCase('tr');
  const hit = (g, c) => !ql || g.name.toLocaleLowerCase('tr').includes(ql) || `${c.code} ${c.note || ''}`.toLocaleLowerCase('tr').includes(ql);
  const create = async () => {
    const v = await ask({
      title: t('New Ambassador Code'), submit: 'Create',
      fields: [
        { k: 'code', type: 'text', label: 'Code (leave empty for a random one)', placeholder: 'e.g. 10B-ELIF', caps: 'characters', max: 24 },
        { k: 'note', type: 'text', label: 'Note (who is it for?)', placeholder: t('e.g. 10-B class, given to Elif'), max: 100 },
        { k: 'maxUses', type: 'number', label: 'Use limit (optional)', placeholder: t('Unlimited'), hint: 'Leave empty so anyone with the code can sign up, as many people as you like.' },
        { k: 'owner', type: 'text', label: 'Ambassador (optional)', placeholder: t('Username'), caps: 'none', hint: 'Give the code to an ambassador: people who sign up with it will show they joined via their code. Leave empty to keep it yourself.' },
      ],
    });
    if (!v) return;
    const x = await run('codes:create', { code: v.code, note: v.note, maxUses: v.maxUses ? +v.maxUses : 0, owner: v.owner || '' });
    if (x) { toast(t('Code {code} created', { code: x.code.code })); load(); }
  };
  const members = (c) => ask({ title: t('Code {code}', { code: c.code }), submit: 'Close', fields: [{ type: 'note', text: `${t('Elçi')}: ${c.ownerName || t('Nobody')}${c.note ? ' · ' + c.note : ''} · ${t('{n} accounts', { n: c.users })}\n\n${(c.members || []).map((u) => `@${u.username}${u.createdAt ? ' · ' + day(u.createdAt) : ''}`).join('\n') || t('Nobody has signed up with this code yet.')}` }] });
  return (
    <Page title={title} onRefresh={load}>
      <Btn kind="brand" icon="add" label={t('New Code')} onPress={create} />
      <Hint>{t('People can sign up with one of these codes instead of an email. They get the Ambassador badge. Use one code for everyone (unlimited) or separate codes per class to see where people come from.')}</Hint>
      {r?.codes ? <Grid items={[[t('Codes'), String(r.codes.length)], [t('Elçiler'), String(ordered.length)], [t('Accounts that joined with a code'), String(r.codes.reduce((s, c) => s + c.users, 0)), true]]} /> : null}
      <Field value={q} onChangeText={setQ} placeholder={t('Search a code, note or elçi…')} autoCapitalize="none" />
      {!r ? <Loading /> : ordered.map((g) => {
        const list = g.codes.filter((c) => hit(g, c));
        if (!list.length) return null;
        return (
          <View key={g.name} style={{ gap: 8 }}>
            <H>{g.name} <Text style={st.hintInline}>{t('{n} codes', { n: g.codes.length })} · {t('{n} accounts', { n: g.users })}</Text></H>
            {list.map((c) => (
              <Card key={c.code} onPress={() => members(c)}>
                <Text style={st.code}>{c.code}</Text>
                <Hint>{c.disabled ? `${t('Disabled')} · ` : ''}{c.note ? c.note + ' · ' : ''}{c.maxUses ? t('{used} of {max} used', { used: c.uses, max: c.maxUses }) : t('{used} used · unlimited', { used: c.uses })} · {t('{n} accounts', { n: c.users })}</Hint>
                <Btns>
                  <Btn icon="content-copy" label={t('Copy')} onPress={() => { Clipboard.setStringAsync(c.code); toast(t('Copied')); }} />
                  <Btn kind="redline" label={t('Delete')} onPress={async () => { if ((await confirm(t('Delete Code'), t('Nobody will be able to sign up with {code} anymore. Existing accounts keep their badge.', { code: c.code }), 'Delete', true)) && (await run('codes:delete', { code: c.code }))) load(); }} />
                </Btns>
              </Card>
            ))}
          </View>
        );
      })}
      {r?.codes && !r.codes.length ? <Empty icon="badge" text="No codes yet." /> : null}
    </Page>
  );
}

// ---------------------------------------------------------------- Supporters
const SOURCE = { stripe: 'Bought', test: 'Test buy screen', staff: 'Given by staff', code: 'Gift code', chatgift: 'Gift in a chat', paidgift: 'Bought for them', invites: 'Invites', unknown: 'Unknown' };
const TIER_COLOR = [null, '#cd7f32', '#c0c7d1', '#ffd24a'];
const sourceText = (s) => [t(SOURCE[s.kind] || SOURCE.unknown), s.code || '', s.from ? `@${s.from.username}` : '', s.kind === 'code' || s.kind === 'chatgift' ? t(s.paid ? 'paid' : 'free') : '', s.guess ? '(?)' : ''].filter(Boolean).join(' · ');
function Supporters({ title }) {
  const [f, setF] = useState('all');
  const [open, setOpen] = useState(null);
  const [r, load] = useLoad(useCallback(() => req('admin:subs:list'), []));
  const counts = {};
  for (const x of r?.list || []) counts[x.source.kind] = (counts[x.source.kind] || 0) + 1;
  const rows = (r?.list || []).filter((x) => f === 'all' || x.source.kind === f || String(x.tier) === f);
  return (
    <Page title={r?.list ? `${title} — ${r.list.length}` : title} onRefresh={load}>
      <Hint>{t('Everyone who has a supporter tier right now, and where they got it. Click a row to see what was added and when.')}</Hint>
      {r?.tiers ? <Tabs value={f} onChange={setF} options={[['all', t('All')], ...[1, 2, 3].map((n) => [String(n), r.tiers[n]]), ...Object.keys(SOURCE).filter((k) => counts[k]).map((k) => [k, `${t(SOURCE[k])} · ${counts[k]}`])]} /> : null}
      {!r ? <Loading /> : r.error ? <Hint>{t(r.error)}</Hint> : rows.length ? rows.map((x) => (
        <Card key={x.user.id} onPress={() => setOpen(open === x.user.id ? null : x.user.id)} style={{ borderLeftWidth: 3, borderLeftColor: TIER_COLOR[x.tier] }}>
          <UserRow u={x.user} sub={`@${x.user.username} · ${r.tiers[x.tier]}`} />
          <Hint>{sourceText(x.source)} · {t(x.renews ? 'renews {date}' : 'ends {date}', { date: day(x.until) })}</Hint>
          {open === x.user.id ? (
            <>
              <Hint>{t('Supporter since {date}', { date: day(x.since || x.until) })}{x.paid ? ` · ${t('paid through Stripe')}` : ''}{x.credit ? ` · ${t('{n} days of gift credit waiting', { n: x.credit })}` : ''}</Hint>
              {x.log.length ? x.log.map((l, i) => <Hint key={i}>{day(l.at)} · {r.tiers[l.tier] || ''} +{l.days} {t('days')} · {sourceText(l)}{l.credit ? ` · ${t('saved as gift credit')}` : ''}</Hint>) : <Hint>{t('No history: this tier was given before history was kept.')}</Hint>}
              <Btn icon="person" label={t('Open account')} onPress={() => openUser(x.user.id)} />
            </>
          ) : null}
        </Card>
      )) : <Empty icon="favorite" text="Nobody here." />}
    </Page>
  );
}

// ---------------------------------------------------------------- Banned Users
function Banned({ title }) {
  const [kind, setKind] = useState('');
  const [q, setQ, , ] = useState('');
  const [r, load] = useLoad(useCallback(() => req('admin:banned', { q }), [q]));
  const rows = (r?.users || []).filter((u) => !kind || (kind === 'perm' ? !u.ban.until : !!u.ban.until));
  return (
    <Page title={title} onRefresh={load}>
      <Hint>{t('Every account that is banned right now, newest ban first: why, until when, and who banned them.')}</Hint>
      <Field value={q} onChangeText={setQ} placeholder={t('Search by username, name or reason')} autoCapitalize="none" />
      <Tabs value={kind} onChange={setKind} options={[['', t('All')], ['perm', t('Permanent')], ['temp', t('Temporary')]]} />
      {r?.total != null ? <Hint>{t('{n} banned accounts', { n: r.total })}</Hint> : null}
      {!r ? <Loading /> : rows.length ? rows.map((u) => (
        <Card key={u.id}>
          <UserRow u={u} sub={`@${u.username}`} onPress={() => openUser(u.id)} right={<Pill text={u.ban.until ? t('until {date}', { date: day(u.ban.until) }) : t('Permanent')} color={C.red} />} />
          <Text style={st.body}><Text style={st.bold}>{t('Reason')}: </Text>{u.ban.reason || t('No reason given')}</Text>
          <Hint>{[u.bannedAt ? t('Banned {date}', { date: when(u.bannedAt) }) : '', u.bannedBy ? t('by {name}', { name: u.bannedBy.displayName || u.bannedBy.username }) : '', u.banDetail || ''].filter(Boolean).join(' · ')}</Hint>
          <Btn label={t('Unban')} onPress={async () => { if ((await confirm(t('Unban'), t('Lift the ban of @{name}? Their network and device blocks are lifted too.', { name: u.username }), 'Unban')) && (await run('admin:ban', { userId: u.id, days: -1 }, 'Ban lifted'))) load(); }} />
        </Card>
      )) : <Empty icon="shield" text="Nobody is banned." />}
    </Page>
  );
}

// ---------------------------------------------------------------- Banned Networks
function Networks({ title }) {
  const [r, load] = useLoad(useCallback(() => req('admin:ipbans'), []));
  const perUser = {};
  for (const x of r?.list || []) if (x.user) perUser[x.user.id] = (perUser[x.user.id] || 0) + 1;
  const lift = async (data) => {
    if (!(await confirm(t('Unban network'), t('Anyone on this network can use ReTidl again (the account itself stays banned until you lift that).'), 'Unban'))) return;
    const x = await run('admin:ipbans:remove', data);
    if (x) { toast(t('{n} network(s) unbanned.', { n: x.removed })); load(); }
  };
  return (
    <Page title={r?.list ? `${title} — ${r.list.length}` : title} onRefresh={load}>
      <Hint>{t('Networks blocked together with a ban, so the person cannot simply make a new account. Lifting one lets anyone on that network in again.')}</Hint>
      {!r ? <Loading /> : r.error ? <Hint>{t(r.error)}</Hint> : r.list.length ? r.list.map((x) => (
        <Card key={x.key}>
          {x.user ? <UserRow u={x.user} sub={`@${x.user.username}`} onPress={() => openUser(x.user.id)} /> : <Hint>{t('Unknown account')}</Hint>}
          <Text style={st.code}>{x.code}</Text>
          <Hint>{t('Blocked {date}', { date: day(x.at) })}{x.by ? ` · ${t('by {name}', { name: uname(x.by) })}` : ''} · {t('until {date}', { date: day(x.until) })}</Hint>
          {x.reason ? <Text style={st.body}>{x.reason}</Text> : null}
          <Btns>
            <Btn icon="check" label={t('Unban')} onPress={() => lift({ key: x.key })} />
            {x.user && perUser[x.user.id] > 1 ? <Btn label={t('Unban all {n} of this account', { n: perUser[x.user.id] })} onPress={() => lift({ userId: x.user.id })} /> : null}
          </Btns>
        </Card>
      )) : <Empty icon="shield" text="No networks are blocked." />}
    </Page>
  );
}

// ---------------------------------------------------------------- Ban Evasion
const EV_KIND = { device: 'Banned device', network: 'Banned network', email: 'Banned email', vpn: 'VPN / proxy', tor: 'Tor', fingerprint: 'Same fingerprint', neighbourhood: 'Same neighbourhood', script: 'Script (no app)' };
const EV_ACTION = { signup: 'sign-up', login: 'login', connect: 'connecting', code: 'code' };
function Evasion({ title }) {
  const [tab, setTab] = useState('suspicious');
  const [r, load, setR] = useLoad(useCallback(() => req('admin:evasion'), []));
  const rows = (r?.log || []).filter((e) => (tab === 'suspicious' ? !e.blocked && !e.dismissed : tab === 'blocked' ? e.blocked : true));
  const set = async (k, on) => { if (await run('admin:evasion:settings', { [k]: on }, 'Changes saved')) setR((o) => ({ ...o, settings: { ...o.settings, [k]: on } })); };
  const who = (u) => (u ? <UserRow u={u} sub={`@${u.username}`} onPress={() => openUser(u.id)} right={u.banned ? <Pill text={t('Banned')} color={C.red} /> : null} /> : <Hint>{t('someone without an account')}</Hint>);
  return (
    <Page title={title} onRefresh={load}>
      <Hint>{t('Every ban also blocks the networks, devices and email of the account. Here is who tried to get back in, and who looks like a banned account.')}</Hint>
      {!r ? <Loading /> : r.error ? <Hint>{t(r.error)}</Hint> : (
        <>
          <Grid items={[[t('blocked devices'), String(r.counts.devices)], [t('blocked networks'), String(r.counts.networks)], [t('blocked emails'), String(r.counts.emails)], [t('known VPN and server ranges'), (r.lists.vpn + r.lists.hosting + r.lists.tor).toLocaleString()]]} />
          <Toggle label={t('Watch for VPNs, proxies and Tor')} desc={t('People can use ReTidl on a VPN, but at most 3 new accounts a day come from one VPN network, none through Tor. Banned devices, networks and emails are stopped whether or not they use a VPN.')} value={r.settings.blockVpn} disabled={!r.canSettings} onChange={(on) => set('blockVpn', on)} />
          <Toggle label={t('Strict: block every VPN')} desc={t('Nobody on a VPN, proxy or Tor can sign up, log in or use ReTidl (staff and the accounts below excepted). Many people in Turkey keep a VPN on, so this turns real people away: only for a raid.')} value={r.settings.strictVpn} disabled={!r.canSettings} onChange={(on) => set('strictVpn', on)} />
          <Toggle label={t('Block servers and hosting networks')} desc={t('Connections from data centers (cloud servers, hosting companies): almost always a VPN or a bot.')} value={r.settings.blockHosting} disabled={!r.canSettings} onChange={(on) => set('blockHosting', on)} />
          <Hint>{t('Lists updated {date}', { date: r.lists.at ? when(r.lists.at) : '—' })}</Hint>
          {r.canSettings ? <Btn icon="refresh" label={t('Update now')} onPress={async () => { toast(t('Updating…')); await run('admin:evasion:refresh', {}, 'Lists updated'); load(); }} /> : null}
          {r.vpnOk.length ? <Hint>{t('Allowed to use a VPN')}: {r.vpnOk.map((u) => '@' + u.username).join(', ')}</Hint> : null}
          <Tabs value={tab} onChange={setTab} options={[['suspicious', t('Suspicious')], ['blocked', t('Blocked attempts')], ['all', t('All')]]} />
          {rows.length ? rows.map((e) => (
            <Card key={e.id} style={{ borderLeftWidth: 3, borderLeftColor: e.blocked ? C.red : '#ff9f0a' }}>
              <Text style={st.bold}>{t(EV_KIND[e.kind] || e.kind)}</Text>
              {who(e.user)}
              {e.banned ? <><Hint>{t('looks like')}</Hint>{who(e.banned)}</> : null}
              <Hint>{t(EV_ACTION[e.action] || e.action || '')} · {when(e.at)}{e.count > 1 ? ` · ${e.count}×` : ''}</Hint>
              {!e.blocked && !e.dismissed && e.user && !e.user.banned ? (
                <Btns>
                  <Btn kind="red" label={t('Ban')} onPress={async () => { if (await banUser(e.user.id, e.user.username)) load(); }} />
                  <Btn label={t('Not them')} onPress={async () => { await run('admin:evasion:dismiss', { id: +e.id }); load(); }} />
                </Btns>
              ) : null}
            </Card>
          )) : <Empty text="Nothing here." />}
        </>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------- Raid
function Raid({ title }) {
  const [v, setV] = useState({ name: '', domain: '', hours: '', same: '' });
  const [users, setUsers] = useState(null);
  const [picked, setPicked] = useState([]);
  const [reason, setReason] = useState(t('Raid'));
  const find = async () => {
    const r = await req('admin:raid:find', { name: v.name.trim(), domain: v.domain.trim(), hours: +v.hours || 0, sameName: v.same.trim().replace(/^@/, '') });
    if (r.error) return toast(t(r.error), true);
    setUsers(r.users);
    setPicked(r.users.filter((u) => !u.banned).map((u) => u.id));
  };
  const open = (users || []).filter((u) => !u.banned);
  const field = (k, label, ph, extra) => <View><Hint>{t(label)}</Hint><Field value={v[k]} onChangeText={(x) => setV((o) => ({ ...o, [k]: x }))} placeholder={ph} autoCapitalize="none" autoCorrect={false} {...extra} /></View>;
  return (
    <Page title={title}>
      <Hint>{t('Many accounts attacking at once (often made days earlier and waiting): find them by what they share and ban them all together. Their networks, devices and email are blocked and their messages deleted.')}</Hint>
      {field('name', 'Name contains', '694p')}
      {field('domain', 'Email provider', 'maxxspace.com')}
      {field('hours', 'Joined in the last … hours', '24', { keyboardType: 'number-pad' })}
      {field('same', 'Same network or device as @', 'username')}
      <Btn kind="brand" icon="search" label={t('Find')} onPress={find} />
      {users ? (
        <>
          <H>{t('{n} account(s) found', { n: users.length })}{open.length ? ` · ${t('{n} not banned', { n: open.length })}` : ''}</H>
          {open.length ? <Check on={picked.length === open.length} label={t('Select all')} onPress={() => setPicked(picked.length === open.length ? [] : open.map((u) => u.id))} /> : null}
          {users.length ? users.map((u) => (
            <Card key={u.id}>
              <View style={st.rowBetween}>
                {u.banned ? <Pill text={t('Banned')} color={C.red} /> : <Pressable onPress={() => { haptic.select(); setPicked((p) => (p.includes(u.id) ? p.filter((x) => x !== u.id) : [...p, u.id])); }}><Icon name={picked.includes(u.id) ? 'check-box' : 'check-box-outline-blank'} size={22} color={picked.includes(u.id) ? C.brand : C.muted} /></Pressable>}
                <Avatar u={u} size={28} frame={false} />
                <View style={{ flex: 1 }}><Text style={st.bold}>{u.displayName || u.username}</Text><Hint>@{u.username} · {u.emailDomain || '—'} · {t('joined {date}', { date: when(u.createdAt) })} · {t('{n} messages', { n: u.messages })}</Hint></View>
              </View>
            </Card>
          )) : <Empty text="Nothing found." />}
          {open.length ? (
            <>
              <Field value={reason} onChangeText={setReason} placeholder={t('Reason (e.g. Raid: mass spam)')} />
              <Btn kind="red" icon="gavel" label={t('Ban selected')} onPress={async () => {
                if (!picked.length) return toast(t('Pick the accounts to ban.'), true);
                if (!(await confirm(t('Ban {n} accounts', { n: picked.length }), t('They are banned for good, their networks, devices and email are blocked and their messages deleted. Are you sure?'), 'Ban', true))) return;
                const x = await run('admin:raid:ban', { ids: picked, reason });
                if (x) { toast(t('{n} accounts banned · {m} messages deleted', { n: x.banned, m: x.messages })); find(); }
              }} />
            </>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}

// ---------------------------------------------------------------- FriendTidl Names
function FtNames({ title }) {
  const [reasons, setReasons] = useState({});
  const [gone, setGone] = useState({});
  const [r, load] = useLoad(useCallback(() => req('admin:ftnames'), []));
  const decide = async (n, ok) => { if (await run('admin:ftname', { userId: n.userId, ok, reason: reasons[n.userId] || '' }, ok ? 'Approved' : 'They were asked for their real name')) setGone((g) => ({ ...g, [n.userId]: true })); };
  const list = (r?.names || []).filter((n) => !gone[n.userId]);
  return (
    <Page title={title} onRefresh={load}>
      <Hint>{t('First names on FriendTidl cards that ReTidl does not know yet. A real first name: Approve (the same name is then accepted for everyone). Not a real first name (a nickname, a joke, letters): Refuse, and they are asked for their real one. The card is hidden until it is approved.')}</Hint>
      {!r ? <Loading /> : r.error ? <Hint>{t(r.error)}</Hint> : list.length ? list.map((n) => (
        <Card key={n.userId}>
          <UserRow u={n.user} sub={n.age != null ? t('{n} years old', { n: n.age }) : ''} onPress={() => openUser(n.userId)} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <FtAvatar a={n.avatar} size={64} />
            <View style={{ flex: 1 }}><Hint>{t('First name')}</Hint><Text style={[st.bold, { fontSize: 20 }]}>{n.name}</Text>{n.bio ? <Text style={st.body} numberOfLines={3}>{n.bio}</Text> : null}</View>
          </View>
          <Field value={reasons[n.userId] || ''} onChangeText={(x) => setReasons((o) => ({ ...o, [n.userId]: x }))} placeholder={t('Why not (they see this)')} maxLength={200} />
          <Btns><Btn kind="brand" icon="check" label={t('Approve')} onPress={() => decide(n, true)} /><Btn kind="redline" label={t('Refuse')} onPress={() => decide(n, false)} /></Btns>
        </Card>
      )) : <Hint>{t('Nothing to check.')}</Hint>}
    </Page>
  );
}

// ---------------------------------------------------------------- Age Checks
function AgeChecks({ title }) {
  const [reasons, setReasons] = useState({});
  const [r, load] = useLoad(useCallback(() => req('agecheck:list'), []));
  const pending = (r?.checks || []).filter((c) => c.status === 'pending'), done = (r?.checks || []).filter((c) => c.status !== 'pending');
  const decide = async (c, ok) => { if (await run('agecheck:decide', { id: c.id, ok, reason: reasons[c.id] || '' }, ok ? 'Account opened again' : 'They were told why')) load(); };
  return (
    <Page title={title} onRefresh={load}>
      <Hint>{t('Accounts marked as under 13 are locked until they prove they are 13 or older. Check that the date of birth matches the ID and that the face matches their pictures. The photo is deleted as soon as you answer.')}</Hint>
      {!r ? <Loading /> : r.error ? <Hint>{t(r.error)}</Hint> : (
        <>
          <H>{t('Waiting')} ({pending.length})</H>
          {pending.length ? pending.map((c) => (
            <Card key={c.id}>
              <UserRow u={c.user} sub={when(c.at)} onPress={c.user ? () => openUser(c.user.id) : undefined} />
              {c.photo ? <Image source={{ uri: c.photo }} style={st.photo} contentFit="contain" /> : <Hint>{t('No photo')}</Hint>}
              <Text style={st.body}>{t('Date of birth')}: <Text style={st.bold}>{c.birth}</Text> ({t('{n} years old', { n: c.age })})</Text>
              {c.note ? <Text style={st.body}>{t('They wrote')}: {c.note}</Text> : null}
              <Field value={reasons[c.id] || ''} onChangeText={(x) => setReasons((o) => ({ ...o, [c.id]: x }))} placeholder={t('Why not (they see this)')} maxLength={200} />
              <Btns><Btn kind="brand" icon="check" label={t('Open the account')} onPress={() => decide(c, true)} /><Btn kind="redline" label={t('Not accepted')} onPress={() => decide(c, false)} /></Btns>
            </Card>
          )) : <Hint>{t('Nothing to check.')}</Hint>}
          <H>{t('Locked accounts')} ({r.locked.length})</H>
          {r.locked.length ? r.locked.map((u) => <UserRow key={u.id} u={u} sub={`@${u.username}`} onPress={() => openUser(u.id)} size={28} />) : <Hint>{t('None.')}</Hint>}
          <H>{t('Answered')}</H>
          {done.length ? done.map((c) => (
            <Card key={c.id}>
              <UserRow u={c.user} right={<Pill text={t(c.status === 'approved' ? 'Opened' : 'Not accepted')} color={c.status === 'approved' ? '#30d158' : C.red} />} />
              <Hint>{[c.birth, when(c.decidedAt || c.at), c.by ? '@' + (c.by.username || '') : '', c.reason || ''].filter(Boolean).join(' · ')}</Hint>
            </Card>
          )) : <Hint>{t('None yet.')}</Hint>}
        </>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------- Live Reports
const LIVE_MODES = [['auto', 'Automatic', 'Two reports (or one from a moderator) turn the live off and lock it. Moderators can still check.'], ['both', 'Automatic + moderators', 'Same as automatic, and every report also waits here for a moderator.'], ['mods', 'Moderators decide', 'Reports only hide the live for whoever reported it. Nothing is turned off until a moderator does it here.']];
const LIVE_STATUS = { open: 'Waiting', locked: 'Locked', stopped: 'Turned off', dismissed: 'Dismissed' };
function Live({ title }) {
  const [tab, setTab] = useState('open');
  const [days, setDays] = useState({});
  const [r, load] = useLoad(useCallback(() => req('admin:live'), []));
  const waiting = (r?.reports || []).filter((x) => x.status === 'open').length;
  const rows = (r?.reports || []).filter((x) => (tab === 'open' ? x.status === 'open' : true));
  const act = async (x, action) => {
    let reason = '';
    if (action === 'lock') { const v = await ask({ title: t('Lock live'), submit: 'Continue', danger: true, fields: [reasonField('Reason')] }); if (!v) return; reason = v.reason; }
    if (await run('admin:live:act', { id: x.id, action, days: +days[x.id] || 0, reason }, action === 'dismiss' ? 'Dismissed' : action === 'stop' ? 'Turned off' : 'Locked')) load();
  };
  return (
    <Page title={title} onRefresh={load}>
      <Hint>{t('Cameras and screen shares reported in calls. Whoever reports a live stops seeing it at once.')}</Hint>
      {!r ? <Loading /> : r.error ? <Hint>{t(r.error)}</Hint> : (
        <>
          <H>{t('When a live is reported')}</H>
          {LIVE_MODES.map(([k, l, d]) => <Check key={k} on={r.mode === k} label={t(l)} sub={t(d)} onPress={async () => { if (r.mode !== k && (await run('admin:live:mode', { mode: k }, 'Changes saved'))) load(); }} />)}
          <Tabs value={tab} onChange={setTab} options={[['open', `${t('Waiting')}${waiting ? ` (${waiting})` : ''}`], ['all', t('All reports')], ['locked', `${t('Locked accounts')}${r.locked.length ? ` (${r.locked.length})` : ''}`]]} />
          {tab === 'locked' ? (r.locked.length ? r.locked.map((x) => (
            <Card key={x.user.id}>
              <UserRow u={x.user} sub={`${t('until {date}', { date: when(x.until) })} · ${t('{n} strike(s)', { n: x.strikes })}`} onPress={() => openUser(x.user.id)} />
              <Btns>
                <Btn kind="brand" label={t('Unlock')} onPress={async () => { if (await run('admin:live:unlock', { userId: x.user.id, forgive: false }, 'Unlocked')) load(); }} />
                <Btn label={t('Unlock and forgive')} onPress={async () => { if (await run('admin:live:unlock', { userId: x.user.id, forgive: true }, 'Unlocked')) load(); }} />
              </Btns>
            </Card>
          )) : <Hint>{t('Nobody is locked.')}</Hint>) : rows.length ? rows.map((x) => (
            <Card key={x.id} style={{ borderLeftWidth: 3, borderLeftColor: x.status === 'open' ? '#ff9f0a' : x.status === 'dismissed' ? C.bg2 : C.red }}>
              <Text style={st.bold}>{t(x.kind === 'screen' ? 'Screen share' : 'Camera')}{x.live ? '  · LIVE' : ''}</Text>
              {x.user ? <UserRow u={x.user} sub={[x.server?.name, x.channel ? (x.channel.dm ? t('Direct call') : '#' + x.channel.name) : ''].filter(Boolean).join(' · ')} onPress={() => openUser(x.user.id)} /> : null}
              <Hint>{t('{n} report(s)', { n: x.reporters.length })}: {x.reporters.map((u) => '@' + u.username).join(', ')} · {when(x.at)} · {t(LIVE_STATUS[x.status] || x.status)}{x.by ? ` · @${x.by.username}` : ''}{x.days ? ` · ${t('{n} day(s)', { n: x.days })}` : ''}</Hint>
              {x.status === 'open' ? (
                <>
                  <Tabs value={days[x.id] || ''} onChange={(d) => setDays((o) => ({ ...o, [x.id]: d }))} options={[['', t('Lock: next step')], ['1', t('1 day')], ['7', t('7 days')], ['30', t('30 days')], ['365', t('1 year')]]} />
                  <Btns>
                    {x.live ? <Btn label={t('Turn off now')} onPress={() => act(x, 'stop')} /> : null}
                    <Btn kind="red" label={t('Turn off and lock')} onPress={() => act(x, 'lock')} />
                    <Btn label={t('Dismiss')} onPress={() => act(x, 'dismiss')} />
                  </Btns>
                </>
              ) : null}
            </Card>
          )) : <Hint>{t(tab === 'open' ? 'No reports waiting.' : 'No reports yet.')}</Hint>}
        </>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------- Best Mod of the Month
function ModMonth({ title }) {
  const [r, load] = useLoad(useCallback(() => req('admin:modmonth'), []));
  const month = (m, long = true) => new Date(m + '-01T12:00:00').toLocaleDateString(undefined, { month: long ? 'long' : 'short', year: 'numeric' });
  const pick = async (x) => {
    const v = await ask({ title: t('Best Mod of the Month'), desc: t('{name} wears the Best Mod of the Month badge until the month ends, and gets a notification.', { name: uname(x.user) }), submit: 'Pick', fields: [{ k: 'note', type: 'text', label: 'Why (optional, they see it)', placeholder: t('Handled the most reports this month'), max: 200 }] });
    if (v && (await run('admin:modmonth:set', { userId: x.user.id, note: v.note }, 'Picked.'))) load();
  };
  return (
    <Page title={r?.month ? `${title} — ${month(r.month)}` : title} onRefresh={load}>
      <Hint>{t("Pick one moderator each month: they wear a gold badge on their profile until the month ends. It can't go to last month's Best Mod.")}</Hint>
      {!r ? <Loading /> : r.error ? <Hint>{t(r.error)}</Hint> : (
        <>
          <Card style={{ borderWidth: 1, borderColor: '#ffcc0066' }}>
            {r.current ? <UserRow u={r.current.user} sub={`${t("This month's Best Mod")}${r.current.note ? ' · ' + r.current.note : ''}`} /> : <Hint>{t('Nobody has been picked for this month yet.')}</Hint>}
          </Card>
          <H>{t('The team')}</H>
          <Hint>{t('Moderation actions in the last 30 days (bans, warnings, reviews, tickets…).')}</Hint>
          {r.staff.length ? r.staff.map((x) => (
            <Card key={x.user.id}>
              <UserRow u={x.user} sub={`${t('{n} actions', { n: x.actions })}${x.wins ? ` · ${t('Best Mod {n}×', { n: x.wins })}` : ''}`}
                right={x.lastMonth ? <Pill text={t("Last month's")} /> : r.current?.user?.id === x.user.id ? <Pill text={t('This month')} color="#ffcc00" /> : <Btn kind="brand" label={t('Pick')} onPress={() => pick(x)} />} />
            </Card>
          )) : <Empty icon="shield" text="No moderators yet." />}
          {r.history.length ? <><H>{t('Earlier')}</H>{r.history.map((h) => <UserRow key={h.month} u={h.user} size={26} sub={`${month(h.month, false)}${h.note ? ' · ' + h.note : ''}`} />)}</> : null}
        </>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------- Alt Accounts (the founder)
function Alts({ title }) {
  const [name, setName] = useState('');
  const [made, setMade] = useState(null);
  const [r, load] = useLoad(useCallback(() => req('admin:alts'), []));
  const use = async (token) => {
    if (!(await confirm(t('Switch to it'), t('This phone logs in to the alt account. To come back to your own account, log out and log in again.'), 'Switch to it'))) return;
    await setToken(token);
    router.dismissAll?.();
  };
  return (
    <Page title={title} onRefresh={load}>
      <Hint>{t('Make a test account with a random password and email and switch to it right away. Your own account stays in the account switcher, so you can switch back any time. Only you can see this page.')}</Hint>
      <Field value={name} onChangeText={setName} placeholder={t('Username (empty: random)')} autoCapitalize="none" autoCorrect={false} maxLength={32} />
      <Btn kind="brand" icon="add" label={t('Make alt account')} onPress={async () => { const x = await run('admin:alt:create', { username: name.trim() }); if (x) { setMade(x); setName(''); load(); } }} />
      {made ? (
        <Card>
          <Text style={st.bold}>{t('Made @{name}', { name: made.user.username })}</Text>
          <Text style={st.body} selectable>{t('Email')}: {made.user.email}{'\n'}{t('Password')}: {made.password}</Text>
          <Hint>{t('The password is shown only now: copy it if you want to log in somewhere else.')}</Hint>
          <Btns><Btn icon="content-copy" label={t('Copy password')} onPress={() => { Clipboard.setStringAsync(made.password); toast(t('Copied')); }} /><Btn kind="brand" label={t('Switch to it')} onPress={() => use(made.token)} /></Btns>
        </Card>
      ) : null}
      <H>{t('Your alt accounts')}</H>
      {!r ? <Loading /> : (r.alts || []).length ? r.alts.map((a) => (
        <Card key={a.id}>
          <UserRow u={a} sub={`@${a.username}${a.banned ? ` · ${t('Banned')}` : ''}${a.refused ? ` · ${t('Refused')}` : ''}`} />
          <Btns>
            <Btn label={t('Rename')} onPress={async () => {
              const v = await ask({ title: t('New username'), submit: 'Save', fields: [{ k: 'name', type: 'text', value: a.username, caps: 'none', max: 32 }] });
              if (v?.name && v.name !== a.username && (await run('admin:alt:rename', { userId: a.id, username: v.name }, 'Username changed'))) load();
            }} />
            <Btn kind="brand" label={t('Log in')} onPress={async () => { const x = await run('admin:alt:login', { userId: a.id }); if (x) use(x.token); }} />
          </Btns>
        </Card>
      )) : <Hint>{t('No alt accounts yet.')}</Hint>}
    </Page>
  );
}

// ---------------------------------------------------------------- Log in as a Bot (the founder)
function BotLogin({ title }) {
  const [id, setId] = useState('');
  const go = async () => {
    const v = id.trim();
    if (!v) return;
    const x = await run('admin:bot:login', { botId: v });
    if (!x) return;
    if (!(await confirm(t('Switch to it'), t('This phone logs in to the bot. To come back to your own account, log out and log in again.'), 'Switch to it'))) return;
    await setToken(x.token);
    router.dismissAll?.();
  };
  return (
    <Page title={title}>
      <Hint>{t('Use the app as one of the bots: write in DMs and channels it is in, react, and so on. It still cannot join or make servers by itself. Your own account stays in the account switcher, so you can switch back any time. Only you can see this, and it is written in the audit log.')}</Hint>
      <Field value={id} onChangeText={setId} placeholder={t('Bot ID or @username')} autoCapitalize="none" autoCorrect={false} maxLength={40} />
      <Btn kind="brand" icon="smart-toy" label={t('Log in as the bot')} onPress={go} />
    </Page>
  );
}

// ---------------------------------------------------------------- Audit Log
function Log({ title }) {
  const s = useS();
  const can = !!s.me?.canClearLogs;
  const [r, load, setR] = useLoad(useCallback(() => req('admin:log'), []));
  return (
    <Page title={title} onRefresh={load}>
      <Hint>{t('Every staff action, newest first.')}{can ? ' ' + t('Only you can remove entries.') : ''}</Hint>
      {can && r?.log?.length ? <Btn kind="redline" icon="delete" label={t('Clear All Logs')} onPress={async () => {
        if (!(await confirm(t('Clear All Logs'), t('This permanently removes every entry in the audit log. This cannot be undone.'), 'Clear All', true))) return;
        const x = await run('admin:log:delete', { all: true });
        if (x) { toast(t('{n} entries removed', { n: x.removed })); load(); }
      }} /> : null}
      {!r ? <Loading /> : r.error ? <Hint>{t(r.error)}</Hint> : r.log.length ? r.log.map((l) => (
        <Card key={l.id}>
          <Text style={st.body}>{logText(l)}</Text>
          {l.reason ? <Text style={[st.body, { color: C.muted }]}>{l.reason}</Text> : null}
          <View style={st.rowBetween}><Hint style={{ flex: 1 }}>{when(l.at)}</Hint>{can ? <Pressable hitSlop={10} onPress={async () => { if (await run('admin:log:delete', { ids: [l.id] })) setR((o) => ({ ...o, log: o.log.filter((x) => x.id !== l.id) })); }}><Icon name="delete" size={18} color={C.muted} /></Pressable> : null}</View>
        </Card>
      )) : <Empty icon="history" text="Nothing yet." />}
    </Page>
  );
}

// ---------------------------------------------------------------- Admin Test (the founder: questions and results; admins who passed: results)
const ACTIONS = [['ban', 'Ban'], ['mute', 'Mute'], ['delete', 'Delete the message'], ['warn', 'Warn'], ['none', 'Do nothing'], ['reset', 'Reset the profile']];
const blankQ = () => ({ prompt: 'What do you do?', show: 'message', subject: { name: '', username: '', avatar: '', text: '', bio: '' }, options: ACTIONS.map(([id, label]) => ({ id, label, why: '' })), correct: 'none' });
function AdminTests({ title }) {
  const founder = !!S.me?.founder;
  const [tab, setTab] = useState('results');
  const [qs, setQs] = useState(null);
  const [on, setOn] = useState(false);
  const [perTry, setPerTry] = useState('20');
  const [openQ, setOpenQ] = useState(null);
  const [now] = useState(() => Date.now()); // (when the page opened: for "can try again")
  const [r, load] = useLoad(useCallback(async () => {
    const x = await req(founder ? 'admintest:admin' : 'admintest:results');
    if (!x.error) { setQs((x.questions || []).map((q) => JSON.parse(JSON.stringify(q)))); setOn(!!x.on); setPerTry(String(x.perTry ?? 20)); }
    return x;
  }, [founder]));
  const edit = !!r?.canEdit;
  const setQ = (i, f) => setQs((l) => l.map((q, j) => (j === i ? f(JSON.parse(JSON.stringify(q))) : q)));
  const save = async () => {
    const x = await run('admintest:save', { on, questions: qs, perTry: Math.max(1, Math.round(+perTry) || 20) }, on ? 'Saved. Admins who haven’t passed will see the test at their next login.' : 'Saved. The test is off.');
    if (x) setQs(x.questions);
  };
  const result = (x) => (
    <Card key={x.id} style={{ borderLeftWidth: 3, borderLeftColor: x.passed ? '#30d158' : C.red }}>
      <UserRow u={x.user} sub={`${x.pct}% · ${x.passed ? t('Passed') : t('Failed')} · ${when(x.at)}${!x.passed && x.restoredAt ? ' · ' + t('Admin given back') : ''}`} onPress={() => setOpenQ(openQ === x.id ? null : x.id)} />
      {edit && !x.passed && !x.staffNow && !x.restoredAt ? (
        <>
          {x.retry ? <Hint>{x.retry.never ? t('Can’t try again') : x.retry.at && x.retry.at > now ? t('Can try again {when}', { when: when(x.retry.at) }) : t('Can try again now')}</Hint> : null}
          <Btns>
            <Btn kind="brand" label={t('Give admin back')} onPress={async () => { if ((await confirm(t('Give admin back'), t('@{name} gets their admin permissions and ReTidl TR roles back, as they were before the test, and counts as passed.', { name: x.user?.username || '' }), 'Give back')) && (await run('admintest:restore', { resultId: x.id }, 'Admin given back'))) load(); }} />
            {x.retry && (x.retry.never || (x.retry.at && x.retry.at > now)) ? <Btn label={t('Let them try again now')} onPress={async () => { if (await run('admintest:retry', { userId: x.userId, never: false, now: true }, 'They can try again now. It opens for them right away.')) load(); }} /> : null}
            {x.retry && !x.retry.never ? <Btn kind="redline" label={t('Never let them try again')} onPress={async () => { if ((await confirm(t('Never let them try again'), t('They won’t see the admin test again, so they can only get admin back if you give it.'), 'Yes', true)) && (await run('admintest:retry', { userId: x.userId, never: true }, 'They can’t try again.'))) load(); }} /> : null}
          </Btns>
        </>
      ) : null}
      {openQ === x.id ? x.answers.map((a, k) => (
        <View key={k} style={{ gap: 6, marginTop: 6 }}>
          <Text style={[st.bold, { color: a.ok ? '#30d158' : '#ff6b6b' }]}>{k + 1}. {a.prompt}</Text>
          <Subject q={a} />
          <Text style={st.body}>{t('They chose')}: <Text style={st.bold}>{t(a.chosen)}</Text>{a.chosenWhy ? ` — ${a.chosenWhy}` : ''}</Text>
          {a.ok ? null : <Text style={st.body}>{t('Right answer')}: <Text style={st.bold}>{t(a.right)}</Text>{a.rightWhy ? ` — ${a.rightWhy}` : ''}</Text>}
        </View>
      )) : null}
    </Card>
  );
  return (
    <Page title={title} onRefresh={load}>
      <Hint>{edit ? t('Every admin answers these before they can use their admin tools; it opens at each login until they pass. Below 85% their admin permissions are removed, and you can see their answers here and give admin back. Admins who passed can see the results, but not the questions or this button.') : t('How everyone did in the admin test, and what they answered. Only the founder can change the questions or give admin back.')}</Hint>
      {!r ? <Loading /> : r.error ? <Hint>{t(r.error)}</Hint> : (
        <>
          {edit ? <Tabs value={tab} onChange={setTab} options={[['results', `${t('Results')} (${r.results.length})`], ['questions', `${t('Questions')} (${qs?.length || 0})`]]} /> : null}
          {edit && tab === 'questions' ? (
            <>
              <Toggle label={t('The test is on: admins must pass it')} value={on} onChange={setOn} />
              {r.perTry != null ? <View><Hint>{t('Questions in each try')} — {t('drawn at random from all {n}; someone who fails can try again after 24 hours, with other questions', { n: qs.length })}</Hint><Field value={perTry} onChangeText={setPerTry} keyboardType="number-pad" /></View> : null}
              {qs.map((q, i) => (
                <Card key={i}>
                  <View style={st.rowBetween}>
                    <Text style={[st.bold, { flex: 1 }]} numberOfLines={openQ === `q${i}` ? undefined : 1}>{t('Question {n}', { n: i + 1 })}: {q.subject?.text || q.subject?.bio || q.prompt}</Text>
                    <Btn label={openQ === `q${i}` ? t('Close') : t('Edit')} onPress={() => setOpenQ(openQ === `q${i}` ? null : `q${i}`)} />
                  </View>
                  {openQ === `q${i}` ? (
                    <>
                      <Tabs value={q.show === 'profile' ? 'profile' : 'message'} onChange={(v) => setQ(i, (x) => { x.show = v; return x; })} options={[['message', t('A message')], ['profile', t('A profile')]]} />
                      {[['name', 'Name', 40], ['username', 'Username', 33], ['avatar', 'Profile picture link (optional)', 300]].map(([f, l, max]) => <View key={f}><Hint>{t(l)}</Hint><Field value={q.subject[f]} onChangeText={(v) => setQ(i, (x) => { x.subject[f] = v; return x; })} maxLength={max} autoCapitalize="none" /></View>)}
                      <View><Hint>{t(q.show === 'profile' ? 'Bio' : 'Message')}</Hint><Field multiline value={q.show === 'profile' ? q.subject.bio : q.subject.text} onChangeText={(v) => setQ(i, (x) => { x.subject[x.show === 'profile' ? 'bio' : 'text'] = v; return x; })} style={{ minHeight: 70 }} /></View>
                      <View><Hint>{t('Question')}</Hint><Field value={q.prompt} onChangeText={(v) => setQ(i, (x) => { x.prompt = v; return x; })} maxLength={300} /></View>
                      <Hint>{t('Preview')}</Hint><Subject q={q} />
                      <Hint>{t('The five answers (shown in a random order): tick the right one, and say why each is right or wrong')}</Hint>
                      {ACTIONS.map(([key, label]) => {
                        const o = q.options.find((x) => x.id === key) || { why: '' };
                        return (
                          <View key={key} style={{ gap: 4 }}>
                            <Check on={q.correct === key} label={t(label)} onPress={() => setQ(i, (x) => { x.correct = key; return x; })} />
                            <Field value={o.why} placeholder={t('Why is this right or wrong?')} maxLength={400} onChangeText={(v) => setQ(i, (x) => { x.options = ACTIONS.map(([id, l]) => ({ id, label: l, why: id === key ? v : x.options.find((y) => y.id === id)?.why || '' })); return x; })} />
                          </View>
                        );
                      })}
                      <Btns>
                        {i ? <Btn icon="arrow-upward" label="" onPress={() => setQs((l) => { const c = [...l]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; return c; })} /> : null}
                        <Btn kind="redline" label={t('Delete')} onPress={() => { setQs((l) => l.filter((_, j) => j !== i)); setOpenQ(null); }} />
                      </Btns>
                    </>
                  ) : null}
                </Card>
              ))}
              {!qs.length ? <Hint>{t('No questions yet.')}</Hint> : null}
              <Btns>
                <Btn icon="add" label={t('Question')} onPress={() => { setQs((l) => [...l, blankQ()]); setOpenQ(`q${qs.length}`); }} />
                <Btn icon="content-copy" label={t('Copy all questions')} onPress={() => { Clipboard.setStringAsync(JSON.stringify(r.questions || [], null, 2)); toast(t('Copied')); }} />
                <Btn label={t('Everyone takes it again')} onPress={async () => { if ((await confirm(t('Everyone takes it again'), t('Every admin who passed will have to take the test again, and their admin tools are paused until they pass.'), 'Yes')) && (await run('admintest:retake', {}, 'Done.'))) load(); }} />
              </Btns>
              <Btn kind="brand" small={false} label={t('Save')} onPress={save} />
            </>
          ) : (
            <>
              {r.waiting?.length ? <><H>{t('Still to take it')}</H>{r.waiting.filter(Boolean).map((u) => <UserRow key={u.id} u={u} size={26} sub={`@${u.username}`} />)}</> : null}
              <H>{t('Results')}</H>
              {r.results.length ? r.results.map(result) : <Hint>{t('Nobody has taken it yet.')}</Hint>}
            </>
          )}
        </>
      )}
    </Page>
  );
}

const PAGES = { dashboard: Dashboard, admins: Admins, tickets: Tickets, users: Users, gone: Gone, servers: Servers, messages: Messages, awards: Awards, announcements: Announcements, codes: Codes, supporters: Supporters, banned: Banned, networks: Networks, evasion: Evasion, raid: Raid, agechecks: AgeChecks, ftnames: FtNames, live: Live, modmonth: ModMonth, alts: Alts, botlogin: BotLogin, admintests: AdminTests, log: Log };

const st = StyleSheet.create({
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { width: '48%', alignItems: 'flex-start', gap: 2 },
  statN: { color: C.strong, fontSize: 24, fontWeight: '800' },
  statL: { color: C.muted, fontSize: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bold: { color: C.strong, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  body: { color: C.strong, fontSize: 14.5, lineHeight: 20 },
  hintInline: { color: C.muted, fontSize: 12.5, fontWeight: '500' },
  code: { color: C.strong, fontSize: 15, fontWeight: '800', fontFamily: 'Menlo', letterSpacing: 0.5 },
  thumb: { width: 40, height: 40, borderRadius: 10 },
  img: { width: '100%', height: 220, borderRadius: 12, backgroundColor: C.bg },
  photo: { width: '100%', height: 300, borderRadius: 12, backgroundColor: C.bg },
  atBox: { backgroundColor: C.bg, borderRadius: 12, overflow: 'hidden' },
  atBanner: { height: 50, backgroundColor: C.brand, opacity: 0.6 },
  atAv: { width: 40, height: 40, borderRadius: 20 },
});
