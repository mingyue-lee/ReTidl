// Admin Panel → an award (public/js/awards.js detail + editor): `new` makes one. Its details, publish / start / end
// / unpublish, draw winners, message them, re-draw one, delete; the editor: title, prize, photo, who gets it, the
// rule, the times, how to claim, the fine print.
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { req } from '../../../lib/data';
import { C } from '../../../lib/config';
import { t } from '../../../lib/i18n';
import { run, when } from '../../../lib/admin';
import { Text } from '../../../components/Txt';
import { Btn, Btns, Card, Check, Field, Grid, H, Hint, Loading, Page, Tabs, UserRow, ask, confirm, toast } from '../../../components/AdminKit';
import { phasePill } from '../../../components/AdminBits';

const RULES = [['friend_days', 'Message a friend on N days'], ['active_days', 'Send a message on N days'], ['messages', 'Send N messages'], ['friends', 'Have N friends']];
const FINE = 'No purchase necessary. Free to join. ReTidl staff who run the awards cannot take part. Not affiliated with or endorsed by Riot Games.';
export function ruleText(r) {
  const n = r.goal;
  if (r.type === 'friend_days') return r.streak ? t('Message a friend {n} days in a row', { n }) : t('Message a friend on {n} different days', { n });
  if (r.type === 'active_days') return r.streak ? t('Send a message {n} days in a row', { n }) : t('Send messages on {n} different days', { n });
  if (r.type === 'messages') return t('Send {n} messages', { n });
  if (r.type === 'friends') return t('Have {n} friends', { n });
  return '';
}
const modeText = (a) => (a.mode === 'lottery'
  ? (a.winnersCount === 1 ? t('Everyone who does this enters a random draw for the prize') : t('Everyone who does this enters a random draw for {n} prizes', { n: a.winnersCount }))
  : t('Everyone who does this gets the prize'));
// (times are typed as 2026-12-24 18:00, in the phone's time zone)
const pad = (x) => String(x).padStart(2, '0');
const toText = (ts) => { if (!ts) return ''; const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fromText = (s) => { const m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(String(s).trim()); return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)).getTime() : null; };

export default function AdminAward() {
  const { id } = useLocalSearchParams();
  const [r, setR] = useState(id === 'new' ? { award: null } : null);
  const [editing, setEditing] = useState(id === 'new');
  const load = useCallback(async () => { if (id !== 'new') setR(await req('awards:admin:get', { id })); }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (!r) return <Page title={t('Awards')}><Loading /></Page>;
  if (r.error) return <Page title={t('Awards')}><Hint>{t(r.error)}</Hint></Page>;
  if (editing) return <Editor a={r.award} done={(newId) => { if (id === 'new') router.replace(`/admin/award/${newId}`); else { setEditing(false); load(); } }} />;
  const a = r.award;
  const act = async (ev, data, ok) => { const x = await run(ev, { id, ...data }, ok); if (x) load(); return x; };
  const message = async (userId, name) => {
    const v = await ask({ title: userId ? t('Message {name}', { name }) : t('Message all winners'), desc: t('The winner sees this in a pop-up and on the award card. Use it to send the code or the next steps.'), submit: 'Send', fields: [{ k: 'text', type: 'area', required: true }] });
    if (v) act('awards:admin:message', { userId, text: v.text }, 'Message sent');
  };
  const sorted = [...a.entrants].sort((x, y) => y.progress.value / y.progress.goal - x.progress.value / x.progress.goal);
  return (
    <Page title={a.title} onRefresh={load}>
      {a.image ? <Image source={{ uri: a.image }} style={st.cover} contentFit="cover" /> : null}
      <View style={st.row}><Text style={[st.title, { flex: 1 }]}>{a.title}</Text>{phasePill(a.phase)}</View>
      <Hint>{a.prize} · {ruleText(a.rule)} · {modeText(a)}{a.appOnly ? ' · ' + t('PC app only') : ''}</Hint>
      <Btns>
        <Btn icon="edit" label={t('Edit')} onPress={() => setEditing(true)} />
        {!a.published ? <><Btn kind="brand" label={t('Publish')} onPress={() => act('awards:admin:publish', {}, 'Award published')} /><Btn kind="brand" label={t('Start Now')} onPress={() => act('awards:admin:publish', { now: true }, 'Award started')} /></> : <Btn label={t('Unpublish')} onPress={() => act('awards:admin:publish', { published: false }, 'Award hidden')} />}
        {a.published && a.phase === 'upcoming' ? <Btn kind="brand" label={t('Start Now')} onPress={() => act('awards:admin:publish', { now: true }, 'Award started')} /> : null}
        {a.published && a.phase === 'active' ? <Btn label={t('End Now')} onPress={() => act('awards:admin:end', {}, 'Award ended')} /> : null}
        {a.mode === 'lottery' && a.published ? <Btn kind="green" icon="star" label={a.drawnAt ? t('Draw Again') : t('Draw Winners Now')} onPress={async () => {
          if (!(await confirm(t('Draw Winners Now'), t('Pick winners at random now from everyone who qualifies? They will be told right away.'), 'Draw'))) return;
          const x = await act('awards:admin:draw', {});
          if (x) toast(t('{n} winner(s) drawn', { n: x.picked }));
        }} /> : null}
        <Btn kind="redline" icon="delete" label={t('Delete')} onPress={async () => { if ((await confirm(t('Delete Award'), t('Delete this award for everyone? This cannot be undone.'), 'Delete', true)) && (await run('awards:admin:delete', { id }))) router.back(); }} />
      </Btns>
      <Grid items={[
        [t('Starts'), when(a.startsAt)], [t('Ends'), when(a.endsAt)],
        a.mode === 'lottery' && [t('Draw time'), a.drawInfo ? t('Drawn {date}', { date: when(a.drawInfo.at) }) : when(a.drawAt)],
        [t('Participants'), String(a.entrants.length)], [t('Qualified'), String(a.qualified)], [t('Winners'), `${a.winners.length}${a.mode === 'lottery' ? ' / ' + a.winnersCount : ''}`],
        [t('How to claim (shown only to winners)'), a.claimInfo || '—', true],
      ]} />
      <H>{t('Winners')}</H>
      {a.winners.length ? <Btn icon="mail" label={t('Message all winners')} onPress={() => message(null)} /> : null}
      {a.winners.length ? a.winners.map((w) => (
        <Card key={w.user.id}>
          <UserRow u={w.user} sub={`@${w.user.username} · ${t({ rule: 'Met the rule', draw: 'Random draw', redraw: 'Re-drawn' }[w.how] || w.how)} · ${when(w.at)} · ${w.claimedAt ? t('Claimed') : t('Not claimed yet')}`} />
          {w.note ? <Hint>{w.note}</Hint> : null}
          <Btns>
            <Btn icon="mail" label={t('Message')} onPress={() => message(w.user.id, w.user.displayName || w.user.username)} />
            {a.mode === 'lottery' ? <Btn icon="swap-horiz" label={t('Re-draw')} onPress={async () => { if (await confirm(t('Re-draw'), t('Remove this winner and pick someone else at random? Use this if a winner does not claim their prize.'), 'Re-draw', true)) act('awards:admin:redraw', { userId: w.user.id }, 'New winner drawn'); }} /> : null}
          </Btns>
        </Card>
      )) : <Hint>{t('No winners yet.')}</Hint>}
      <H>{t('People who joined')} — {a.entrants.length}</H>
      {sorted.length ? sorted.map((en) => (
        <UserRow key={en.user.id} u={en.user} size={30} sub={`${t('Joined {date}', { date: when(en.joinedAt) })} · ${en.progress.value}/${en.progress.goal}${en.progress.done ? ' · ' + t('Done') : ''}${en.winner ? ' · ' + t('Winner') : ''}`} />
      )) : <Hint>{t('Nobody has joined yet.')}</Hint>}
    </Page>
  );
}

function Editor({ a, done }) {
  const [now] = useState(() => Date.now());
  const x0 = a || { mode: 'lottery', winnersCount: 1, rule: { type: 'friend_days', goal: 3, streak: false }, startsAt: now, endsAt: now + 7 * 86400e3, drawAt: now + 7 * 86400e3, finePrint: t(FINE) };
  const [f, setF] = useState(() => ({
    title: x0.title || '', prize: x0.prize || '', description: x0.description || '', mode: x0.mode, winnersCount: String(x0.winnersCount || 1),
    ruleType: x0.rule.type, goal: String(x0.rule.goal), streak: !!x0.rule.streak, appOnly: !!x0.appOnly,
    startsAt: toText(x0.startsAt), endsAt: toText(x0.endsAt), drawAt: toText(x0.drawAt || x0.endsAt), claimInfo: x0.claimInfo || '', finePrint: x0.finePrint || '',
  }));
  const [image, setImage] = useState(undefined); // undefined: unchanged, null: removed, data: URL: new
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v }));
  const shown = image === undefined ? x0.image : image;
  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, base64: true, preferredAssetRepresentationMode: 'compatible' });
    const p = r.canceled ? null : r.assets?.[0];
    if (p?.base64) setImage(`data:${p.mimeType || 'image/jpeg'};base64,${p.base64}`);
  };
  const save = async (publish) => {
    const times = { startsAt: fromText(f.startsAt), endsAt: fromText(f.endsAt), drawAt: fromText(f.drawAt) };
    if (!times.startsAt || !times.endsAt) return toast(t('Write the times like 2026-12-24 18:00.'), true);
    const r = await run('awards:admin:save', {
      ...(image !== undefined ? { image } : {}), id: a?.id, title: f.title, prize: f.prize, description: f.description, mode: f.mode, winnersCount: +f.winnersCount || 1,
      rule: { type: f.ruleType, goal: +f.goal || 1, streak: f.streak }, appOnly: f.appOnly, ...times, claimInfo: f.claimInfo, finePrint: f.finePrint,
    });
    if (!r) return;
    if (publish) { if (!(await run('awards:admin:publish', { id: r.award.id }, 'Award published'))) return; } else toast(t('Saved'));
    done(r.award.id);
  };
  const lottery = f.mode === 'lottery';
  const L = (label, k, extra) => <View><Hint>{t(label)}</Hint><Field value={f[k]} onChangeText={set(k)} {...extra} /></View>;
  return (
    <Page title={a ? t('Edit Award') : t('New Award')}>
      {L('Title', 'title', { maxLength: 80, placeholder: t('e.g. October Friends Event') })}
      {L('Prize', 'prize', { maxLength: 120, placeholder: t('e.g. 1000 VP (Türkiye region)') })}
      {L('Description', 'description', { maxLength: 1000, multiline: true, style: { minHeight: 70, textAlignVertical: 'top' } })}
      <Hint>{t('Photo')}</Hint>
      {shown ? <Image source={{ uri: shown }} style={st.cover} contentFit="cover" /> : null}
      <Btns><Btn icon="image" label={shown ? t('Change Photo') : t('Upload Photo')} onPress={pick} />{shown ? <Btn kind="redline" label={t('Remove')} onPress={() => setImage(null)} /> : null}</Btns>
      <H>{t('Who gets the prize?')}</H>
      <Check on={f.mode === 'everyone'} label={t('Everyone who qualifies')} sub={t('Everyone who meets the rule gets the prize, as soon as they meet it.')} onPress={() => set('mode')('everyone')} />
      <Check on={lottery} label={t('Random draw')} sub={t('Everyone who meets the rule gets a chance. Winners are picked at random at the draw time.')} onPress={() => set('mode')('lottery')} />
      {lottery ? L('Number of winners', 'winnersCount', { keyboardType: 'number-pad' }) : null}
      <H>{t('Rule')}</H>
      <Tabs value={f.ruleType} onChange={set('ruleType')} options={RULES.map(([k, l]) => [k, t(l)])} />
      {L('N =', 'goal', { keyboardType: 'number-pad' })}
      {['friend_days', 'active_days'].includes(f.ruleType) ? <Check on={f.streak} label={t('Days must be in a row (a streak)')} onPress={() => set('streak')(!f.streak)} /> : null}
      <Check on={f.appOnly} label={t('Only for people using the ReTidl PC app')} onPress={() => set('appOnly')(!f.appOnly)} />
      <Card><Text style={st.bold}>{ruleText({ type: f.ruleType, goal: +f.goal || 1, streak: f.streak })} — {modeText({ mode: f.mode, winnersCount: +f.winnersCount || 1 })}</Text></Card>
      <Hint>{t('Times: like 2026-12-24 18:00')}</Hint>
      {L('Starts', 'startsAt', { autoCapitalize: 'none' })}
      {L('Ends', 'endsAt', { autoCapitalize: 'none' })}
      {lottery ? L('Draw time', 'drawAt', { autoCapitalize: 'none' }) : null}
      {L('How to claim (shown only to winners)', 'claimInfo', { maxLength: 2000, multiline: true, style: { minHeight: 70, textAlignVertical: 'top' }, placeholder: t('e.g. Send your Riot ID in a ticket (Settings → Reports & Tickets) and we will send the code within 48 hours.') })}
      {L('Fine print (shown to everyone)', 'finePrint', { maxLength: 1000, multiline: true, style: { minHeight: 60, textAlignVertical: 'top' } })}
      <Btns>
        {a?.published ? <Btn kind="brand" label={t('Save Changes')} onPress={() => save(false)} /> : <><Btn label={t('Save as Draft')} onPress={() => save(false)} /><Btn kind="brand" label={t('Save & Publish')} onPress={() => save(true)} /></>}
      </Btns>
    </Page>
  );
}

const st = StyleSheet.create({
  cover: { width: '100%', height: 180, borderRadius: 16, backgroundColor: C.bg1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { color: C.strong, fontSize: 20, fontWeight: '800' },
  bold: { color: C.strong, fontSize: 14.5, fontWeight: '700' },
});
