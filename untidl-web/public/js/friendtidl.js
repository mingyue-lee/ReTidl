// FriendTidl on the website and the PC app (Sosyal → FriendTidl), the same as the phone app's (mobile/src/app/capp/
// friends.js, ftedit.js, components/FtMatch.js; server/friendtidl.js): your real date of birth if the account has none,
// the tutorial, your card (avatar + bio + lines), then the cards to swipe: drag (or ← →, or the buttons) right to be
// friends, left to skip. Both right: "Found Friend!". On a PC the editor is two columns (the avatar beside its choices);
// on a phone it is laid out as in the app.
import { S } from './state.js';
import { req } from './net.js';
import { $, $$, esc, toast } from './util.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { modal } from './ui.js';
import { ACC_C, BG, BROWS, CHEEKS, CLOTH_C, DEFAULT, EYES, EYE_C, GLASSES, HAIRS, HAIR_C, HATS, HEADS, MOUTHS, SHIRTS, SKIN, avatarUri, randomAvatar } from './ftavatar.js';

const FIELD_NAMES = { gender: 'Gender', playing: 'Currently Playing', song: 'Favourite Song', movie: 'Favourite Movie', game: 'Favourite Game', show: 'Favourite Show', fandom: 'Fandoms', hobby: 'Hobbies' };
const FIELD_ICONS = { gender: 'person', playing: 'gamepad', song: 'music', movie: 'playCircle', game: 'gamepad', show: 'video', fandom: 'sparkle', hobby: 'star', custom: 'bookmark' };
const GENDERS = [['female', 'Girl / Woman'], ['male', 'Boy / Man'], ['nonbinary', 'Non-binary'], ['other', 'Other']];
const fieldValue = (f) => (f.k === 'gender' ? t((GENDERS.find(([k]) => k === f.v) || [, f.v])[1]) : f.v);
const TABS = [
  ['Face', [['skin', SKIN, 'Skin']], [['head', HEADS, 'Face shape', 'head'], ['cheeks', CHEEKS, 'Cheeks', 'head']], 'person'],
  ['Eyes', [['eyeC', EYE_C, 'Eye colour']], [['eyes', EYES, 'Eyes', 'head'], ['brows', BROWS, 'Eyebrows', 'head']], 'eye'],
  ['Mouth', [], [['mouth', MOUTHS, 'Expression', 'head']], 'emoji'],
  ['Hair', [['hairC', HAIR_C, 'Hair colour']], [['hair', HAIRS, 'Hairstyle', null]], 'sparkle'],
  ['Glasses', [['glassC', ACC_C, 'Glasses colour']], [['glasses', GLASSES, 'Glasses', 'head']], 'eye'],
  ['Hats', [['hatC', ACC_C, 'Colour']], [['hat', HATS, 'Hats and more', null]], 'crown'],
  ['Clothes', [['shirtC', CLOTH_C, 'Colour']], [['shirt', SHIRTS, 'Top', null]], 'person'],
  ['Background', [['bg', BG, 'Background']], [], 'image'],
];
const img = (a, { crop, noBg, cls = '' } = {}) => `<img class="ft-av ${cls}" src="${avatarUri(a, { crop, noBg })}" alt="" draggable="false">`;

let me = null;      // ft:me
let cards = null;   // the cards to swipe
let body = null;    // where it is drawn
let edit = null;    // the editor's state, while it is open
let keys = null;    // (← → on a PC)

/** Sosyal → FriendTidl */
export async function drawFriendTidl(el) {
  body = el;
  edit = null;
  el.innerHTML = `<div class="ft"><div class="ft-load">${t('Loading…')}</div></div>`;
  const r = await req('ft:me');
  if (r.error) { el.innerHTML = `<div class="ft"><p class="ft-lead">${esc(t(r.error))}</p></div>`; return; }
  me = r;
  cards = null;
  draw();
}
const alive = () => body?.isConnected;

/** "Win 3 Dalga": how far you are */
function rewardHTML() {
  const r = me?.reward;
  if (!r || r.got || me.tooYoung || me.banned) return '';
  const pct = Math.round(((r.card ? 1 : 0) + r.have) / (r.goal + 1) * 100);
  return `<div class="ft-reward">${icon('wave', 18)}<span>${esc(r.card ? t('Win {n} Dalga: find {goal} friends on FriendTidl ({have}/{goal})', r) : t('Win {n} Dalga: make your FriendTidl card and find {goal} friends', r))}</span><i><b style="width:${pct}%"></b></i></div>`;
}
function head() {
  return rewardHTML() + `<div class="ft-head"><h1 class="ft-logo">Friend<span>Tidl</span></h1><div class="ft-head-r">${me?.groupName ? `<span class="ft-group">${esc(me.groupName)}</span>` : ''}${me?.profile ? `<button type="button" class="ft-likes-btn ${me.waiting ? 'on' : ''}" data-ft="likes" aria-label="${esc(t('Wants to be your friend'))}">${icon('heart', 24)}${me.waiting ? `<span class="badge">${me.waiting > 99 ? '99+' : me.waiting}</span>` : ''}</button>` : ''}${me?.profile ? `<button type="button" class="ft-me" data-ft="edit" aria-label="${esc(t('Your FriendTidl card'))}">${img(me.profile.avatar)}</button>` : ''}</div></div>`;
}
function draw() {
  if (!alive()) return;
  if (keys) { document.removeEventListener('keydown', keys); keys = null; }
  if (edit) return drawEditor();
  let inner;
  if (me.tooYoung) inner = center('', t('FriendTidl is for 13 and over'), '');
  else if (me.banned) inner = center(`<div class="ft-big" style="background:#ff5470">${icon('block', 44)}</div>`, t("You can't use FriendTidl right now"), t('People reported your card. If you think this is a mistake, open a ticket.'));
  else if (me.needBirth) return drawBirth();
  else if (!me.tutorial) return drawTutorial(0);
  else if (!me.profile) inner = center(img(randomAvatar(), { cls: 'ft-face' }), t('Make your card'), t("Your first name, your avatar and a little about yourself. That's what others see."), `<button type="button" class="ft-cta" data-ft="edit">${t('Make my card')}</button><button type="button" class="ft-skip" data-ft="skip">${t('Skip for now')}</button>`);
  else return drawDeck();
  body.innerHTML = `<div class="ft">${head()}${inner}</div>`;
  body.onclick = onClick;
}
const center = (art, title, text, extra = '') => `<div class="ft-center">${art}<h2>${title}</h2>${text ? `<p class="ft-lead">${text}</p>` : ''}${extra}</div>`;

// ----------------------------------------------------------------- the date of birth
function drawBirth() {
  body.innerHTML = `<div class="ft">${head()}<form class="ft-center" data-birth>
    <div class="ft-big" style="background:#ffd23f;color:#1b1530">${icon('gift', 44)}</div>
    <h2>${t('Add your real date of birth')}</h2>
    <p class="ft-lead">${t('FriendTidl only shows you people your own age: 13–15, 16–17 or 18+. Use your REAL date of birth, so you meet people your age.')}</p>
    <input class="input ft-date" type="date" name="birth" required max="${new Date().toISOString().slice(0, 10)}">
    <button class="ft-cta">${t('Continue')}</button><button type="button" class="ft-skip" data-ft="skip">${t('Skip for now')}</button>
    <p class="ft-fine">${t('Only you and ReTidl staff can see it. If you made a mistake, staff can fix it: open a ticket.')}</p>
  </form></div>`;
  body.onclick = onClick;
  $('[data-birth]', body).onsubmit = (e) => {
    e.preventDefault();
    const v = e.target.birth.value;
    if (!v) return toast(t('Please enter your date of birth.'), 'error');
    const shown = new Date(v + 'T00:00:00Z').toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    modal({
      title: t('Is this your real date of birth?'), submit: t("Yes, it's right"), cancel: t('Change it'),
      body: `<p>${esc(t("{date}. You can't change it yourself later: it decides who you meet.", { date: shown }))}</p>`,
      onSubmit: async () => { const r = await req('ft:birth', { birth: v }); if (r.error) return { error: t(r.error) }; me = r; draw(); },
    });
  };
}

// ----------------------------------------------------------------- the tutorial
const SLIDES = [
  ['faces', 'Welcome to FriendTidl', 'Find new friends who like the same games, songs and shows as you. Make your card and find 5 friends here: you win 3 Dalga!'],
  ['block', 'Friends only. No dating.', 'FriendTidl is not for dating. No flirting, no dating words, no asking for photos or other apps. Anyone who does is reported and taken out.'],
  ['swipe', 'Swipe to choose', "Swipe right (or tap ✓) to be friends, left (or ✕) to skip. When you both swipe right: Found Friend! You're added as friends."],
  ['shield', 'Only people your age', 'You only see people in your age group ({group}). Be kind, and report anyone who makes you feel uncomfortable.'],
];
function drawTutorial(i) {
  const [art, title, text] = SLIDES[i];
  const faces = [randomAvatar(), randomAvatar(), randomAvatar()];
  const pic = art === 'faces' ? `<div class="ft-faces">${faces.map((f, k) => img(f, { cls: k === 1 ? 'mid' : '' })).join('')}</div>`
    : art === 'swipe' ? `<div class="ft-faces ft-tilt">${img(faces[0])}${img(faces[1])}</div>`
      : `<div class="ft-big" style="background:${art === 'block' ? '#ff5470' : '#2bb3c0'}">${icon(art, 44)}</div>`;
  const last = i === SLIDES.length - 1;
  body.innerHTML = `<div class="ft">${head()}<div class="ft-center ft-pop">${pic}<h2>${t(title)}</h2><p class="ft-lead">${esc(t(text, { group: me.groupName || '' }))}</p>
    <div class="ft-dots">${SLIDES.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
    <button type="button" class="ft-cta" data-next>${last ? t("I understand, let's try") : t('Next')}</button><button type="button" class="ft-skip" data-ft="skip">${t('Skip for now')}</button></div></div>`;
  body.onclick = onClick;
  $('[data-next]', body).onclick = async () => {
    if (!last) return drawTutorial(i + 1);
    return drawPractice(false);
  };
}
/** after the slides: a practice card to swipe (drag, ← →, or the buttons), with a hand showing how */
function drawPractice(skipped) {
  const c = { id: 'practice', name: t('Practice'), user: { username: 'untidl' }, avatar: randomAvatar(), bio: t('This is a practice card. Swipe it right, like you would for someone you want as a friend.'), fields: [{ k: 'playing', v: 'FriendTidl' }] };
  cards = [c];
  body.innerHTML = `<div class="ft">${head()}<p class="ft-lead ft-try">${skipped ? t('That was a skip. Try swiping it to the right!') : t('Try it: swipe this card to the right.')}</p><div class="ft-deck">${cardHTML(c, 'top')}<span class="ft-hand">${icon('swap', 44)}</span></div>
    <div class="ft-buttons"><button type="button" class="ft-round no" data-swipe="l">${icon('close', 32)}</button><button type="button" class="ft-round yes" data-swipe="r">${icon('check', 36)}</button></div><div class="ft-center" style="flex:0;padding:0"><button type="button" class="ft-skip" data-ft="skip">${t('Skip for now')}</button></div></div>`;
  practicing = true;
  body.onclick = onClick;
  drag($('.ft-card.top', body));
}
let practicing = false;
async function practiceDone(dir) {
  practicing = false;
  cards = null;
  if (dir === 'l') return drawPractice(true);
  body.innerHTML = `<div class="ft">${head()}<div class="ft-center ft-pop"><div class="ft-big" style="background:#3ecf8e">${icon('check', 50)}</div><h2>${t("Nice, that's it!")}</h2><p class="ft-lead">${esc(t('If they swipe right on you too, you both see "Found Friend!" and you\'re friends. They never see who skipped them.'))}</p><button type="button" class="ft-cta" data-done>${t('Make my card')}</button><button type="button" class="ft-skip" data-ft="skip">${t('Skip for now')}</button></div></div>`;
  body.onclick = onClick;
  $('[data-done]', body).onclick = async () => {
    const r = await req('ft:tutorial');
    if (!r.error) me = r;
    if (!me.profile) return openEditor();
    draw();
  };
}

// ----------------------------------------------------------------- your card
function openEditor() {
  const p = me.profile;
  edit = { name: p?.name || '', a: p ? { ...p.avatar } : randomAvatar(), bio: p?.bio || '', fields: p?.fields?.length ? p.fields.map((f) => ({ ...f })) : [{ k: 'playing', v: '' }, { k: 'song', v: '' }, { k: 'movie', v: '' }], on: p ? p.on : true, tab: 0, part: 'avatar', dirty: false };
  draw();
}
function editorOptions() {
  const e = edit;
  const [, colours, grids] = TABS[e.tab];
  return colours.map(([k, list, title]) => `<h3>${t(title)}</h3><div class="ft-swatches">${list.map((c, i) => `<button type="button" class="ft-sw ${e.a[k] === i ? 'on' : ''}" data-set="${k}" data-v="${i}" style="--c:${c}" aria-label="${esc(t(title))} ${i + 1}">${e.a[k] === i ? icon('check', 18) : ''}</button>`).join('')}</div>`).join('')
    + grids.map(([k, names, title, crop]) => `<h3>${t(title)}</h3><div class="ft-grid">${names.map((n, i) => `<button type="button" class="ft-choice ${e.a[k] === i ? 'on' : ''}" data-set="${k}" data-v="${i}" title="${esc(t(n))}">${img({ ...e.a, [k]: i }, { crop: crop || undefined, noBg: true })}${e.a[k] === i ? `<span class="ft-tick">${icon('check', 14)}</span>` : ''}</button>`).join('')}</div>`).join('');
}
function aboutHTML() {
  const e = edit;
  const free = [...Object.keys(FIELD_NAMES).filter((k) => !e.fields.some((f) => f.k === k)), 'custom'];
  return `<div class="ft-about">
    <h3>${t('First name')}</h3>
    <input class="input ft-name" data-name maxlength="20" autocomplete="given-name" value="${esc(e.name)}" placeholder="${esc(t('Your first name'))}">
    <div class="ft-count">${t('Shown big on your card. Only your first name.')}</div>
    <h3>${t('About you')}</h3>
    <textarea class="input" data-bio maxlength="200" rows="4" placeholder="${esc(t('What are you into? What are you looking for in a friend?'))}">${esc(e.bio)}</textarea>
    <div class="ft-count" data-count>${e.bio.length}/200</div>
    <h3>${t('About me in a few lines')}</h3>
    ${e.fields.map((f, i) => `<div class="ft-field" data-i="${i}"><span class="ft-fic">${icon(FIELD_ICONS[f.k] || 'bookmark', 18)}</span><div>
      ${f.k === 'custom' ? `<input class="ft-flabel" data-label maxlength="24" value="${esc(f.label || '')}" placeholder="${esc(t('Title (like "Pet")'))}">` : `<small>${t(FIELD_NAMES[f.k])}</small>`}
      ${f.k === 'gender' ? `<div class="ft-genders">${GENDERS.map(([k, l]) => `<button type="button" class="${f.v === k ? 'on' : ''}" data-gender="${k}">${t(l)}</button>`).join('')}</div>` : `<input data-value maxlength="60" value="${esc(f.v)}" placeholder="${esc(t('Write it here'))}">`}</div>
      <button type="button" class="ft-x" data-del="${i}" aria-label="${esc(t('Remove'))}">${icon('close', 16)}</button></div>`).join('')}
    ${e.fields.length < 8 ? `<div class="ft-adds">${free.map((k) => `<button type="button" data-add="${k}">${icon('plus', 14)} ${k === 'custom' ? t('Your own') : t(FIELD_NAMES[k])}</button>`).join('')}</div>` : ''}
    <label class="toggle-row"><div><div class="tr-label">${t('Show me in FriendTidl')}</div><div class="tr-desc">${t('Off: nobody new sees your card. Your friends stay your friends.')}</div></div><input type="checkbox" data-on ${e.on ? 'checked' : ''}><span class="switch"></span></label>
    <p class="ft-fine">${icon('shield', 14)} ${t("FriendTidl is only for friends. No dating, phone numbers or other apps' usernames: they can't be saved, and people who try get reported.")}</p>
  </div>`;
}
function drawEditor() {
  const e = edit;
  body.innerHTML = `<div class="ft ft-editing">
    <div class="ft-ehead"><button type="button" class="ft-iconbtn" data-ft="close" aria-label="${esc(t('Close'))}">${icon('close', 24)}</button><h2>${t('Your FriendTidl card')}</h2><button type="button" class="ft-save" data-ft="save">${t('Save')}</button></div>
    <div class="ft-seg">${[['avatar', 'Avatar'], ['about', 'About you']].map(([k, l]) => `<button type="button" class="${e.part === k ? 'on' : ''}" data-part="${k}">${t(l)}</button>`).join('')}</div>
    <div class="ft-editor ${e.part === 'about' ? 'about' : ''}">
      <div class="ft-prev" style="background:${BG[e.a.bg]}">${img(e.a, { cls: 'ft-prev-img' })}<button type="button" class="ft-dice" data-ft="dice">${icon('sparkle', 16)} ${t('Surprise me')}</button></div>
      <div class="ft-panel">
        ${e.part === 'avatar' ? `<div class="ft-tabs">${TABS.map(([n, , , ic], i) => `<button type="button" class="${e.tab === i ? 'on' : ''}" data-tab="${i}">${icon(ic, 22)}<span>${t(n)}</span></button>`).join('')}</div><div class="ft-opts">${editorOptions()}</div>` : aboutHTML()}
      </div>
    </div></div>`;
  body.onclick = onClick;
  body.oninput = (ev) => {
    if (ev.target.matches('[data-name]')) { const v = ev.target.value.replace(/[^\p{L}' -]/gu, '').slice(0, 20); if (v !== ev.target.value) ev.target.value = v; e.name = v; e.dirty = true; }
    if (ev.target.matches('[data-bio]')) { e.bio = ev.target.value.slice(0, 200); $('[data-count]', body).textContent = `${e.bio.length}/200`; e.dirty = true; }
    const row = ev.target.closest('.ft-field');
    if (row) { const f = e.fields[+row.dataset.i]; if (ev.target.matches('[data-value]')) f.v = ev.target.value; if (ev.target.matches('[data-label]')) f.label = ev.target.value; e.dirty = true; }
  };
  body.onchange = (ev) => { if (ev.target.matches('[data-on]')) { e.on = ev.target.checked; e.dirty = true; } };
}
function repaintAvatar() {
  const e = edit;
  const prev = $('.ft-prev', body);
  if (!prev) return;
  prev.style.background = BG[e.a.bg];
  const im = $('.ft-prev-img', prev);
  im.src = avatarUri(e.a);
  im.classList.remove('bump'); void im.offsetWidth; im.classList.add('bump');
  const opts = $('.ft-opts', body);
  if (opts) { const top = opts.scrollTop; opts.innerHTML = editorOptions(); opts.scrollTop = top; }
}
async function save() {
  const e = edit;
  if (!e.name.trim()) { e.part = 'about'; drawEditor(); $('[data-name]', body)?.focus(); return toast(t('Write your first name.'), 'error'); }
  const r = await req('ft:save', { name: e.name.trim(), avatar: e.a, bio: e.bio, fields: e.fields.filter((f) => f.v.trim()), on: e.on });
  if (r.error) return toast(t(r.error), 'error');
  me = r;
  edit = null;
  toast(t('Changes saved'));
  draw();
}

// ----------------------------------------------------------------- the cards
function cardHTML(c, pos) {
  const u = c.user || {};
  return `<div class="ft-card ${pos}" data-card="${esc(c.id)}">
    <div class="ft-card-top" style="background:${BG[c.avatar?.bg] || BG[0]}">${img(c.avatar)}
      ${c.likedYou ? `<span class="ft-liked">${icon('heart', 14)} ${t('Wants to be your friend')}</span>` : ''}
      <button type="button" class="ft-flag" data-report="${esc(c.id)}" aria-label="${esc(t('Report'))}">${icon('flag', 16)}</button>
      <b class="ft-stamp yes">${t('FRIEND')}</b><b class="ft-stamp no">${t('SKIP')}</b></div>
    <div class="ft-card-body"><h2 data-nt>${esc(c.name || u.displayName || u.username || '')}</h2><small data-nt>@${esc(u.username || '')}</small>
      ${c.bio ? `<p data-nt>${esc(c.bio)}</p>` : ''}
      <ul>${(c.fields || []).slice(0, 5).map((f) => `<li>${icon(FIELD_ICONS[f.k] || 'bookmark', 16)}<span data-nt><b>${esc(f.k === 'custom' ? f.label : t(FIELD_NAMES[f.k]))}:</b> ${esc(fieldValue(f))}</span></li>`).join('')}</ul></div>
  </div>`;
}
async function drawDeck() {
  if (cards === null) {
    body.innerHTML = `<div class="ft">${head()}<div class="ft-load">${t('Loading…')}</div></div>`;
    const r = await req('ft:deck', { exclude: [] });
    if (!alive()) return;
    cards = r.cards || [];
  }
  if (!cards.length) {
    // (nobody left: look again in a while, while this is still showing)
    setTimeout(async () => { if (!alive() || edit || !cards || cards.length) return; const r = await req('ft:deck', { exclude: [] }); if (alive() && !edit && cards && !cards.length && r.cards?.length) { cards = r.cards; drawDeck(); } }, 45000);
    body.innerHTML = `<div class="ft">${head()}${center(`<div class="ft-big" style="background:#7b5cff">${icon('hourglass', 44)}</div>`, t('No one new right now'), t("You've seen everyone in your age group for now. Check back later: new people join every day."), `<button type="button" class="ft-cta" data-ft="again">${t('Look again')}</button>`)}</div>`;
    body.onclick = onClick;
    return;
  }
  const ns = me.profile?.nameStatus;
  const note = ns === 'review' ? `<div class="ft-namenote">${icon('hourglass', 16)} ${t("ReTidl is checking your first name. Others see your card once it's approved.")}</div>`
    : ns === 'rejected' ? `<button type="button" class="ft-namenote bad" data-ft="edit">${icon('warning', 16)} ${t("Your first name wasn't accepted. Tap to write your real first name.")}${me.profile.nameReason ? ` (${esc(me.profile.nameReason)})` : ''}</button>` : '';
  body.innerHTML = `<div class="ft">${head()}${note}<div class="ft-deck">${cards[1] ? cardHTML(cards[1], 'under') : ''}${cardHTML(cards[0], 'top')}</div>
    <div class="ft-buttons"><button type="button" class="ft-round no" data-swipe="l" aria-label="${esc(t('SKIP'))}">${icon('close', 32)}</button><button type="button" class="ft-round yes" data-swipe="r" aria-label="${esc(t('FRIEND'))}">${icon('check', 36)}</button></div></div>`;
  body.onclick = onClick;
  drag($('.ft-card.top', body));
  keys = (ev) => { if (!alive() || edit || ev.target.closest('input, textarea')) return; if (ev.key === 'ArrowRight') fling('r'); if (ev.key === 'ArrowLeft') fling('l'); };
  document.addEventListener('keydown', keys);
}
/** the top card follows the finger / mouse; let go far enough to one side and it goes */
function drag(el) {
  if (!el) return;
  let x0 = 0, y0 = 0, dx = 0, dy = 0, on = false;
  const move = (x, y) => { el.style.transform = `translate(${x}px, ${y * 0.35}px) rotate(${x / 22}deg)`; el.style.setProperty('--yes', Math.max(0, Math.min(1, (x - 20) / 90))); el.style.setProperty('--no', Math.max(0, Math.min(1, (-x - 20) / 90))); };
  el.onpointerdown = (e) => { if (e.target.closest('button')) return; on = true; x0 = e.clientX; y0 = e.clientY; dx = dy = 0; el.setPointerCapture(e.pointerId); el.style.transition = 'none'; };
  el.onpointermove = (e) => { if (!on) return; dx = e.clientX - x0; dy = e.clientY - y0; move(dx, dy); };
  el.onpointerup = el.onpointercancel = () => {
    if (!on) return;
    on = false;
    el.style.transition = '';
    if (dx > 110) return fling('r');
    if (dx < -110) return fling('l');
    el.style.transform = ''; el.style.setProperty('--yes', 0); el.style.setProperty('--no', 0);
  };
}
function fling(dir) {
  const el = $('.ft-card.top', body);
  if (!el || el.dataset.gone) return;
  el.dataset.gone = '1';
  const c = cards[0];
  el.style.transition = 'transform .28s ease-in, opacity .28s';
  el.style.setProperty(dir === 'r' ? '--yes' : '--no', 1);
  el.style.transform = `translate(${dir === 'r' ? 140 : -140}vw, -30px) rotate(${dir === 'r' ? 30 : -30}deg)`;
  $('.ft-card.under', body)?.classList.add('rise');
  if (practicing) return setTimeout(() => practiceDone(dir), 280);
  req('ft:swipe', { userId: c.id, dir }).then((r) => { if (r.error) toast(t(r.error), 'error'); });
  setTimeout(async () => {
    cards = cards.filter((x) => x.id !== c.id);
    if (cards.length < 4) { const r = await req('ft:deck', { exclude: cards.map((x) => x.id) }); for (const n of r.cards || []) if (!cards.some((x) => x.id === n.id)) cards.push(n); }
    if (alive() && !edit) drawDeck();
  }, 280);
}
function report(id) {
  if (practicing) return;
  const c = cards.find((x) => x.id === id);
  if (!c) return;
  const reasons = [['inappropriate', 'dating', 'Dating or flirting'], ['harassment', 'rude', 'Rude or mean'], ['other', 'age', 'Lying about their age'], ['other', 'other', 'Something else']];
  const m = modal({
    title: t('Report {name}', { name: c.user?.displayName || c.user?.username || '' }), desc: t("What's wrong?"), footer: false,
    body: `<div class="ft-reasons">${reasons.map(([cat, why, l], i) => `<button type="button" class="btn btn-grey" data-r="${i}">${t(l)}</button>`).join('')}</div>`,
    onOpen: (el) => { el.querySelector('.ft-reasons').onclick = async (ev) => {
      const b = ev.target.closest('[data-r]');
      if (!b) return;
      const [cat, why] = reasons[+b.dataset.r];
      await req('ft:report', { userId: c.id });
      req('report:create', { type: 'user', userId: c.id, field: 'friendtidl', category: cat, details: `FriendTidl: ${why}` });
      m?.close?.();
      cards = cards.filter((x) => x.id !== c.id);
      toast(t("Thanks. You won't see them again, and ReTidl staff will look at it."));
      drawDeck();
    }; },
  });
}

async function onClick(ev) {
  const a = ev.target.closest('[data-ft]')?.dataset.ft;
  if (a === 'edit') return openEditor();
  if (a === 'likes') return drawLikes();
  if (a === 'deck') { cards = null; return draw(); }
  if (a === 'pro') return import('./app.js').then((m) => m.openSubTab());
  const lk = ev.target.closest('[data-like]');
  if (lk) return likeOpen(lk.dataset.like);
  const la = ev.target.closest('[data-answer]');
  if (la) return likeAnswer(la.dataset.id, la.dataset.answer);
  if (a === 'skip') { practicing = false; cards = null; return import('./clips.js').then((c) => c.openClipsHome()); }
  if (a === 'again') { cards = null; return draw(); }
  if (a === 'close') {
    if (edit?.dirty && !(await new Promise((res) => modal({ title: t('Leave without saving?'), desc: t('Your changes will be lost.'), submit: t('Leave'), danger: true, onSubmit: () => res(true), onClose: () => res(false) })))) return;
    edit = null; return draw();
  }
  if (a === 'save') return save();
  if (a === 'dice' && edit) { edit.a = randomAvatar(); edit.dirty = true; return repaintAvatar(); }
  if (edit) {
    const s = ev.target.closest('[data-set]');
    if (s) { edit.a[s.dataset.set] = +s.dataset.v; edit.dirty = true; return repaintAvatar(); }
    const tb = ev.target.closest('[data-tab]');
    if (tb) { edit.tab = +tb.dataset.tab; return drawEditor(); }
    const pt = ev.target.closest('[data-part]');
    if (pt) { edit.part = pt.dataset.part; return drawEditor(); }
    const gd = ev.target.closest('[data-gender]');
    if (gd) { edit.fields[+gd.closest('.ft-field').dataset.i].v = gd.dataset.gender; edit.dirty = true; return drawEditor(); }
    const del = ev.target.closest('[data-del]');
    if (del) { edit.fields.splice(+del.dataset.del, 1); edit.dirty = true; return drawEditor(); }
    const add = ev.target.closest('[data-add]');
    if (add) { const k = add.dataset.add; edit.fields.push(k === 'custom' ? { k, label: '', v: '' } : { k, v: '' }); edit.dirty = true; drawEditor(); $$('.ft-field [data-value]', body).at(-1)?.focus(); return; }
    return;
  }
  const sw = ev.target.closest('[data-swipe]');
  if (sw) return fling(sw.dataset.swipe);
  const rp = ev.target.closest('[data-report]');
  if (rp) return report(rp.dataset.report);
}

// ----------------------------------------------------------------- who swiped right on you
let likes = null;
async function drawLikes() {
  body.innerHTML = `<div class="ft">${head()}<div class="ft-load">${t('Loading…')}</div></div>`;
  // (a server that doesn't know this yet never answers: an error after 10 s instead of loading forever)
  const r = await Promise.race([req('ft:likes'), new Promise((ok) => setTimeout(() => ok({ error: "Couldn't load this. Try again in a moment." }), 10000))]);
  if (!alive()) return;
  if (r.error || !Array.isArray(r.people)) {
    body.innerHTML = `<div class="ft">${head()}${center('', t(r.error || "Couldn't load this. Try again in a moment."), '', `<button type="button" class="ft-cta" data-ft="likes">${t('Try again')}</button><button type="button" class="ft-skip" data-ft="deck">${t('Back')}</button>`)}</div>`;
    body.onclick = onClick;
    return;
  }
  likes = r;
  const tile = (c) => `<button type="button" class="ft-tile" data-like="${esc(c.id)}" style="background:${BG[c.avatar?.bg] || BG[0]}">${img(c.avatar)}<span><b data-nt>${esc(c.name || c.user?.username || '')}</b>${icon('heart', 16)}</span></button>`;
  const lockedTile = (a) => `<button type="button" class="ft-tile locked" data-ft="pro" style="background:${BG[a.bg]}">${img(a)}<em>${icon('lock', 24)}</em><span><i></i></span></button>`;
  body.innerHTML = `<div class="ft">${head()}<div class="ft-likes">
    <div class="ft-likes-top"><button type="button" class="ft-iconbtn" data-ft="deck" aria-label="${esc(t('Back'))}">${icon('arrowOut', 22)}</button><h2>${t('Wants to be your friend')}</h2></div>
    <p class="ft-lead">${r.total ? esc(t('{n} people swiped right on you. Swipe right on them too to be friends.', { n: r.total })) : t('Nobody is waiting right now. When someone swipes right on you, they show up here.')}</p>
    <div class="ft-tiles">${r.people.map(tile).join('')}${r.lockedAvatars.map(lockedTile).join('')}</div>
    ${r.locked ? `<button type="button" class="ft-pro" data-ft="pro">${icon('crown', 24)}<span><b>${esc(t('{n} more want to be your friend', { n: r.locked }))}</b><small>${t('See everyone who swiped right on you with Tide Pro.')}</small></span>${icon('chevronRight', 20)}</button>` : ''}
  </div></div>`;
  body.onclick = onClick;
}
function likeOpen(id) {
  const c = likes?.people.find((x) => x.id === id);
  if (!c) return;
  const m = modal({
    cls: 'ft-like-modal', footer: false,
    body: `<div class="ft-card static">${cardHTML(c, 'top').replace(/^<div class="ft-card top"[^>]*>/, '').replace(/<\/div>$/, '')}</div>
      <div class="ft-buttons"><button type="button" class="ft-round no" data-answer="l" data-id="${esc(c.id)}">${icon('close', 30)}</button><button type="button" class="ft-round yes" data-answer="r" data-id="${esc(c.id)}">${icon('check', 34)}</button></div>`,
    onOpen: (f) => f.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-answer]');
      if (!b) return;
      m.close?.();
      await likeAnswer(b.dataset.id, b.dataset.answer);
    }),
  });
}
async function likeAnswer(id, dir) {
  const r = await req('ft:swipe', { userId: id, dir });
  if (r.error) toast(t(r.error), 'error');
  const x = await req('ft:me');
  if (!x.error) me = x;
  if (alive()) drawLikes();
}

// ----------------------------------------------------------------- from the server
/** staff decided about your first name (or something else changed): fresh */
export function onMe(d) { me = d; if (alive() && !edit && cards) drawDeck(); }

/** someone new made a card: into your cards at once */
export function onNew(c) {
  if (!cards || cards.some((x) => x.id === c.id) || practicing) return;
  cards.push(c);
  if (alive() && !edit && cards.length === 1) drawDeck();
}

/** someone swiped right on you: second in your cards */
/** the 5th friend found here: the Dalga */
export function onReward(d) {
  if (me?.reward) me.reward.got = true;
  setTimeout(() => modal({ title: t('You won {n} Dalga!', { n: d.n }), body: `<p>${t('You found 5 friends on FriendTidl. The Dalga is in your balance.')}</p>`, submit: t('Okay') }), 2500);
}

export function onLiked(c) {
  if (me) me.waiting = (me.waiting || 0) + 1;
  if (!cards || cards.some((x) => x.id === c.id)) return;
  cards.splice(1, 0, c);
  if (alive() && !edit && cards.length === 2) drawDeck();
}
/** "Found Friend!" (you're friends now) */
export function showMatch(c) {
  const mine = me?.profile?.avatar;
  const bits = Array.from({ length: 18 }, (_, i) => `<i style="--a:${(360 / 18) * i}deg;--d:${120 + (i % 3) * 40}px;--c:${['#7b5cff', '#3ecf8e', '#ffd23f', '#ff6fb5', '#2bb3c0', '#ff9f1c'][i % 6]}"></i>`).join('');
  const el = document.createElement('div');
  el.className = 'ft-match';
  el.innerHTML = `<div class="ft-match-in">
    <h1>${t('Found Friend!')}</h1><p data-nt>${esc(t('You and {name} are friends now', { name: c.user?.displayName || c.user?.username || '' }))}</p>
    <div class="ft-stage"><span class="ft-ring"></span><span class="ft-ring r2"></span><div class="ft-bits">${bits}</div>
      ${mine ? `<div class="ft-l">${img(mine)}</div>` : ''}<div class="ft-r">${img(c.avatar)}</div><span class="ft-shake">${icon('friends', 28)}</span></div>
    <button type="button" class="ft-cta" data-hi>${t('Say hi')}</button><button type="button" class="ft-ghost" data-close>${t('Keep swiping')}</button></div>`;
  document.body.appendChild(el);
  const close = () => el.remove();
  el.querySelector('[data-close]').onclick = close;
  el.querySelector('[data-hi]').onclick = async () => {
    close();
    const r = await req('dm:open', { userId: c.id });
    if (r.channelId) (await import('./app.js')).navigate('@me', r.channelId);
  };
}
/** "FriendTidl is here": once per account, a few seconds after the app opens (not for someone who has a card) */
export async function friendtidlIntro() {
  const { lsGet, lsSet } = await import('./util.js');
  const key = `accord.ftIntro.${S.me?.id}`;
  if (!S.me || lsGet(key, false) || window.accordMobile?.shell === 'page' || window.accordMobile?.shell === 'native') return;
  const r = await req('ft:me');
  if (r.error || r.profile || r.tooYoung || r.banned) { if (!r.error) lsSet(key, true); return; }
  // (not over another pop-up: wait for it)
  for (let i = 0; i < 40 && document.querySelector('.modal-layer, #tour, .fr-layer, .ob-layer'); i++) await new Promise((ok) => setTimeout(ok, 3000));
  if (document.querySelector('.modal-layer, #tour, .fr-layer, .ob-layer') || lsGet(key, false)) return;
  lsSet(key, true);
  const faces = [randomAvatar(), randomAvatar(), randomAvatar()];
  const m = modal({
    cls: 'ft-intro', footer: false,
    body: `<div class="ft-intro-art"><span class="ft-intro-new">${t('New')}</span>${faces.map((a, i) => `<div class="ft-fan" style="--i:${i};background:${BG[a.bg]}">${img(a)}<i></i><i></i></div>`).join('')}</div>
      <h2>${t('FriendTidl is here')}</h2>
      <p class="ft-intro-sub">${t('Find new friends your age who like the same games, songs and shows as you.')}</p>
      <div class="ft-intro-steps">${[['edit', 'Draw your own avatar and write a little about you.'], ['swap', 'Swipe right to be friends, left to skip.'], ['friends', 'Both swipe right: Found Friend! Only friends, never dating.']].map(([ic, l], i) => `<div style="--i:${i}">${icon(ic, 20)}<span>${t(l)}</span></div>`).join('')}</div>
      <div class="ft-intro-win">${icon('wave', 18)} ${t('Make your card and find 5 friends: you win 3 Dalga!')}</div>
      <p class="ft-intro-where">${t('Find it in Sosyal, the FriendTidl tab.')}</p>
      <div class="ft-intro-btns"><button type="button" class="btn btn-grey" data-later>${t('Later')}</button><button type="button" class="btn ft-intro-go" data-go>${t('Find friends')}</button></div>`,
    onOpen: (f) => f.addEventListener('click', (e) => {
      if (e.target.closest('[data-later]')) m.close?.();
      if (e.target.closest('[data-go]')) { m.close?.(); import('./clips.js').then((c) => c.openFriendTidlTab()); }
    }),
  });
}

// (the deck is gone when you leave the tab)
export function leaveFriendTidl() { if (keys) document.removeEventListener('keydown', keys); keys = null; body = null; }
export { DEFAULT };
