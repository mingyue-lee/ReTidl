// DM streaks and the streak pet (the rules are in server/streaks.js).
// Everything shown here is worked out from channel.streak and channel.pet, which arrive with the channel.
import { S, user, uname } from './state.js';
import { req } from './net.js';
import { $, esc, toast } from './util.js';
import { modal } from './ui.js';
import { t } from './i18n.js';
import { emojiImg, emojiPic } from './emoji.js';

const dayKey = (ts = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(ts));

export const PET_KINDS = [['cat', '🐱'], ['dog', '🐶'], ['fox', '🦊'], ['bunny', '🐰'], ['panda', '🐼'], ['frog', '🐸'], ['penguin', '🐧'], ['dragon', '🐲'], ['unicorn', '🦄'], ['hamster', '🐹'], ['bear', '🐻'], ['tiger', '🐯']];
const HATS = [['', ''], ['crown', '👑'], ['tophat', '🎩'], ['cap', '🧢'], ['bow', '🎀'], ['glasses', '🕶️'], ['party', '🥳']];
// accessories only someone on the Tide Pro tier can put on (both people of the DM see them)
const GOLD_HATS = [['gem', '💎'], ['headphones', '🎧'], ['grad', '🎓'], ['halo', '😇'], ['rainbow', '🌈'], ['fire', '🔥']];
const ALL_HATS = [...HATS, ...GOLD_HATS];
const COLORS = ['#8b5cf6', '#5865f2', '#eb459e', '#f0b232', '#ed4245', '#1abc9c', '#9b59b6', '#3498db', '#e67e22', '#95a5a6'];
// the pet grows with the streak: [from day, name, picture when it is not the animal yet, size]
const STAGES = [[0, 'Egg', '🥚', 0.8], [3, 'Hatchling', '🐣', 0.9], [7, 'Young', null, 0.85], [14, 'Grown', null, 1], [30, 'Champion', null, 1.1], [100, 'Legend', null, 1.2]];

/** where a DM's streak stands today */
export function streakOf(c) {
  const s = c?.streak;
  const today = dayKey(), yesterday = dayKey(Date.now() - 86400e3);
  const alive = !!s && (s.day === today || s.day === yesterday);
  const other = c?.recipients?.find((id) => id !== S.me.id);
  return {
    count: alive ? s.count : 0,
    best: s?.best || 0,
    done: !!s && s.day === today,                 // both wrote today
    mine: s?.sent?.[S.me.id] === today,           // I wrote today
    theirs: s?.sent?.[other] === today,
    atRisk: alive && s.day === yesterday,         // alive, but today is still open
    lost: !!s && !alive && (s.best || 0) > 0,
    other,
  };
}
const stageOf = (count) => [...STAGES].reverse().find(([from]) => count >= from);

/** the pet as a picture: the animal (or egg), its hat on top, on a coloured circle */
export function petHTML(c, size = 32) {
  const st = streakOf(c);
  const pet = c?.pet || {};
  const [, , early, scale] = stageOf(st.count);
  const animal = PET_KINDS.find(([k]) => k === pet.kind)?.[1] || '🐱';
  const hat = ALL_HATS.find(([k]) => k === pet.hat)?.[1] || '';
  return `<span class="pet ${st.lost ? 'asleep' : ''}" style="--pet:${esc(pet.color || '#8b5cf6')};width:${size}px;height:${size}px">
    <span class="pet-body" style="transform:scale(${scale})">${emojiPic(early || animal)}</span>${hat && !early ? `<span class="pet-hat">${emojiPic(hat)}</span>` : ''}${st.lost ? '<span class="pet-zzz">💤</span>' : ''}</span>`;
}

/** the little "🔥 12" next to a DM (nothing while there is no streak) */
export function streakChip(c, { always = false } = {}) {
  if (c?.type !== 'dm') return '';
  const st = streakOf(c);
  if (!st.count && !always) return '';
  return `<span class="streak-chip ${st.done ? 'done' : st.atRisk ? 'risk' : ''}" data-act="streak" data-tip="${esc(streakLine(st))}" data-tip-pos="bottom">${emojiImg('🔥')}<b>${st.count}</b></span>`;
}

function streakLine(st) {
  const name = uname(user(st.other) || {});
  if (st.done) return t('You both wrote today. See you tomorrow!');
  if (st.atRisk) return st.mine ? t('Waiting for {name} to write today.', { name }) : st.theirs ? t('{name} wrote today. Your turn!', { name }) : t('Write to each other today to keep the streak.');
  if (st.lost) return t('The streak ended. Write to each other today to start a new one.');
  return st.mine ? t('Waiting for {name}. When you have both written, day 1 starts.', { name }) : t('Write to each other on the same day to start a streak.');
}

/** the streak and pet card for a DM, with the form to change the pet */
export function openStreak(channelId) {
  const c = S.channels[channelId];
  if (c?.type !== 'dm') return;
  const st = streakOf(c);
  const pet = { kind: 'cat', name: '', color: '#8b5cf6', hat: '', ...(c.pet || {}) };
  const [, stageName] = stageOf(st.count);
  const next = STAGES.find(([from]) => from > st.count);
  const other = uname(user(st.other) || {});
  const pick = (name, list, cur, cls) => `<div class="pet-pick ${cls}">${list.map(([k, em]) => `<button type="button" class="${k === cur ? 'on' : ''}" data-pick="${name}" data-v="${k}" aria-label="${esc(k || 'none')}">${em ? emojiImg(em) : '✕'}</button>`).join('')}</div>`;
  const m = modal({
    title: 'Streak & Pet',
    cls: 'streak-modal',
    submit: 'Save',
    body: `<div class="streak-top">
        <div class="streak-pet" data-preview>${petHTML({ ...c, pet }, 96)}</div>
        <div class="streak-num">${emojiImg('🔥')}<b>${st.count}</b><span>${t(st.count === 1 ? 'day' : 'days')}</span></div>
        <div class="streak-name" data-nt>${esc(pet.name || t('Unnamed pet'))} · ${t(stageName)}</div>
        <p class="field-hint">${esc(streakLine(st))}</p>
        <p class="field-hint">${next ? t('{n} more day(s) and it grows.', { n: next[0] - st.count }) : t('It is fully grown.')} ${st.best ? t('Longest streak: {n}.', { n: st.best }) : ''}</p>
      </div>
      <div class="settings-divider"></div>
      <p class="field-hint">${t('This pet belongs to you and {name}. Either of you can change it, and you both see the same one.', { name: `<b data-nt>${esc(other)}</b>` })}</p>
      <label class="field-label">${t('Name')}</label>
      <input class="input" name="name" maxlength="20" autocomplete="off" value="${esc(pet.name)}" placeholder="${esc(t('Give it a name'))}">
      <label class="field-label">${t('Animal')}</label>${pick('kind', PET_KINDS, pet.kind, '')}
      <label class="field-label">${t('Accessory')}</label>${pick('hat', S.me?.sub?.tier === 3 ? ALL_HATS : [...HATS, ...GOLD_HATS.filter(([k]) => k === pet.hat)], pet.hat, 'small')}
      ${S.me?.sub?.tier === 3 ? '' : `<p class="field-hint">${t('Tide Pro members have six more accessories.')}</p>`}
      <label class="field-label">${t('Colour')}</label><div class="pet-pick small">${COLORS.map((col) => `<button type="button" class="pet-col ${col === pet.color ? 'on' : ''}" data-pick="color" data-v="${col}" style="background:${col}" aria-label="${col}"></button>`).join('')}</div>
      ${st.count < 7 ? `<p class="field-hint">${t('The animal you pick hatches on day 7. Until then it is an egg.')}</p>` : ''}`,
    onSubmit: async (f) => {
      const r = await req('pet:set', { channelId, kind: pet.kind, hat: pet.hat, color: pet.color, name: f.name.value });
      if (r.error) return r;
      toast(t('Pet saved'));
    },
  });
  m.el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    pet[b.dataset.pick] = b.dataset.v;
    b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    // show the chosen animal in the preview even while the real pet is still an egg
    $('[data-preview]', m.el).innerHTML = petHTML({ ...c, pet, streak: { ...(c.streak || {}), count: Math.max(7, st.count), day: dayKey() } }, 96);
  });
}
