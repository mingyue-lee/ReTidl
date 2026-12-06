// OmTidl (the rail icon under Clips): voice calls with random strangers, like OmeTV (server/omtidl.js). Laid out like
// OmeTV: you and the stranger side by side on top; big Start / Stop / Country / Add friend buttons and the chat under
// them. Start → searching → a call; Next finds someone new, Stop ends it. The stranger is only "Stranger" (S.anon)
// unless both press Add friend. Esc = Next (when not typing).
import { S } from './state.js';
import { req, socket } from './net.js';
import { $, esc, toast, avatar } from './util.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { rtc } from './rtc.js';
import { updateSpeaking } from './voiceui.js';
import { confirmModal } from './ui.js';
import { emojiImg } from './emoji.js';

const om = {
  state: 'idle', // idle | searching | talking
  channelId: null, partnerId: null, partner: null,
  chat: [], // [{ me, text } | { sys }]
  online: 0, asked: false, wanted: false, revealed: null,
  country: null, // (yours, from the server; older servers don't say: then Türkiye)
};
let page = null;
let auto = false; // (searching again by itself after a call ends, until Stop)
// "Country": everyone, or only people from your country (kept on this device)
let only = false;
// "Room": everyone, or only the members of a boost level 2 server you are in (cycles through them)
let room = null;
const rooms = () => Object.values(S.servers || {}).filter((x) => x.boost?.perks?.omRooms && x.members?.includes(S.me.id));
try { only = localStorage.getItem('om.only') === '1'; } catch {}

const sys = (text) => { om.chat.push({ sys: text }); drawChat(); };
const flag = (cc) => (/^[A-Z]{2}$/.test(cc || '') ? emojiImg(String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))), 'emoji om-flag') : '');
const myCountry = () => om.country || 'TR';

// ---------------------------------------------------------------- talking to the server
function bind() {
  if (bind.done || !socket) return;
  bind.done = true;
  socket.on('om:match', async (d) => {
    om.state = 'talking';
    om.channelId = d.channelId;
    om.partnerId = d.partnerId;
    om.partner = d.partner;
    om.asked = om.wanted = false;
    om.revealed = null;
    S.anon ||= {};
    S.anon[d.partnerId] = { id: d.partnerId, username: 'yabanci', displayName: t('Stranger'), avatar: null, avatarColor: '#8b5cf6', badges: [] };
    S.channels[d.channelId] = { id: d.channelId, type: 'om', recipients: [S.me.id, d.partnerId] };
    om.chat = [{ sys: t('You are talking to a stranger. Say hi!') }];
    draw();
    const ok = await rtc.join(d.channelId);
    if (!ok) { await req('om:stop'); om.state = 'idle'; draw(); }
  });
  socket.on('om:ended', (d) => {
    const was = om.channelId;
    cleanCall(was);
    if (d.reason === 'next' && auto) { om.chat = [{ sys: t('The stranger skipped. Finding someone new…') }]; search(); }
    else { om.state = auto ? 'searching' : 'idle'; if (auto) search(); else draw(); }
  });
  socket.on('om:text', (d) => { om.chat.push({ me: false, text: d.text }); drawChat(); });
  socket.on('om:count', (d) => { om.online = d.online; drawCount(); });
  socket.on('om:friend-asked', () => { om.asked = true; sys(t('The stranger wants to be friends. Press Add friend to accept.')); drawTiles(); });
  socket.on('om:revealed', (d) => { om.revealed = d.user; if (om.partnerId) delete S.anon?.[om.partnerId]; S.users[d.user.id] = { ...(S.users[d.user.id] || {}), ...d.user }; sys(t('You are friends now! This is {name}.', { name: d.user.displayName || d.user.username })); draw(); });
  socket.on('om:banned', () => { auto = false; cleanCall(om.channelId); om.state = 'idle'; toast(t('You cannot use OmTidl for a while because people reported you.'), 'error'); draw(); });
}
function cleanCall(cid) {
  if (cid && rtc.channelId === cid) rtc.leave();
  if (om.partnerId) delete S.anon?.[om.partnerId];
  if (cid) delete S.channels[cid];
  om.channelId = om.partnerId = om.partner = null;
}
async function search() {
  om.state = 'searching';
  draw();
  if (room && !rooms().some((x) => x.id === room)) room = null;
  const r = await req('om:start', { only, ...(room ? { serverId: room } : {}) });
  if (r.error) { auto = false; om.state = 'idle'; toast(t(r.error, { days: 3 }), 'error'); return draw(); }
  om.online = r.online || om.online;
  drawCount();
}
async function next() {
  auto = true;
  cleanCall(om.channelId);
  om.chat = [];
  search();
}
async function stopAll() {
  auto = false;
  cleanCall(om.channelId);
  om.state = 'idle';
  om.chat = [];
  await req('om:stop');
  draw();
}

// ---------------------------------------------------------------- the page
function draw() {
  if (!page?.isConnected) return;
  const talking = om.state === 'talking';
  page.innerHTML = `<div class="om">
    <div class="om-top">
      <div class="om-panel om-me">
        <div class="om-online"><i></i><span data-om-count-text>${esc(countText())}</span></div>
        ${avatar(S.me, 120, { speak: true, frame: false })}
        <b>${esc(S.me.displayName || S.me.username)}</b>
        <small>${esc(t('You'))}</small>
      </div>
      <div class="om-panel om-them">${strangerHTML()}</div>
    </div>
    <div class="om-bottom">
      <div class="om-tiles" data-om-tiles></div>
      <div class="om-chat">
        <div class="om-msgs" data-om-msgs></div>
        <form class="om-input" data-om-form><input class="input" maxlength="300" placeholder="${esc(t(talking ? 'Write a message' : 'Start a call to chat'))}" ${talking ? '' : 'disabled'}><button class="om-send" ${talking ? '' : 'disabled'} aria-label="${esc(t('Send'))}">${icon('send', 18)}</button></form>
      </div>
    </div>
  </div>`;
  drawTiles();
  drawChat();
  updateSpeaking();
}
function strangerHTML() {
  if (om.state === 'idle') return `<span class="om-q big">?</span><span class="om-hint">${esc(t('Press Start to talk to someone random'))}</span>`;
  if (om.state === 'searching') return `<span class="om-spin"></span><span class="om-hint">${esc(t('Finding someone…'))}</span>`;
  const u = om.revealed;
  const pic = u ? avatar(u, 120, { speak: true, frame: false }) : `<span class="om-q big" data-speak="${esc(om.partnerId)}">?</span>`;
  return `<button class="om-report" data-om="report" data-tip="${esc(t('Report'))}" aria-label="${esc(t('Report'))}">${icon('flag', 18)}</button>
    ${pic}
    <b>${esc(u ? u.displayName || u.username : t('Stranger'))} ${flag(om.partner?.country)}</b>
    <small>${esc(t(u ? 'Friends' : 'Anonymous'))}</small>`;
}
const countText = () => (om.online ? t('{n} people online', { n: om.online.toLocaleString() }) : t('OmTidl'));
function drawCount() {
  const h = document.querySelector('[data-om-count-hdr]');
  if (h) h.textContent = om.online ? t('{n} people in OmTidl', { n: om.online }) : '';
  const w = page && $('[data-om-count-text]', page);
  if (w) w.textContent = countText();
}
function drawTiles() {
  const el = page && $('[data-om-tiles]', page);
  if (!el) return;
  const st = om.state;
  el.innerHTML = `
    <button class="om-tile go" data-om="${st === 'idle' ? 'start' : 'next'}" ${st === 'searching' ? 'disabled' : ''} ${st === 'talking' ? 'data-tip="Esc"' : ''}>${icon(st === 'talking' ? 'skipNext' : 'play', 28)}<span>${esc(t(st === 'talking' ? 'Next' : 'Start'))}</span></button>
    <button class="om-tile stop" data-om="stop" ${st === 'idle' ? 'disabled' : ''} data-tip="Esc Esc">${icon('close', 28)}<span>${esc(t('Stop'))}</span></button>
    ${rooms().length ? `<button class="om-tile" data-om="room" ${st === 'idle' ? '' : 'disabled'}><span class="om-tile-big">${icon(room ? 'gem' : 'friends', 26)}</span><span data-nt>${esc(room ? S.servers[room]?.name || '' : t('Everyone'))}</span></button>` : ''}
    <button class="om-tile" data-om="country" ${st === 'idle' ? '' : 'disabled'}><span class="om-tile-big">${only ? flag(myCountry()) : emojiImg('🌍', 'emoji om-flag')}</span><span>${esc(t(only ? 'Only my country' : 'Everyone'))}</span></button>
    <button class="om-tile ${om.wanted ? 'on' : ''} ${om.asked && !om.wanted ? 'asked' : ''}" data-om="friend" ${st !== 'talking' || om.revealed ? 'disabled' : ''}>${icon(om.revealed ? 'check' : 'personAdd', 28)}<span>${esc(t(om.revealed ? 'Friends' : om.wanted ? 'Waiting for them…' : 'Add friend'))}</span></button>`;
}
function drawChat() {
  const el = page && $('[data-om-msgs]', page);
  if (!el) return;
  const msgs = om.chat.length ? om.chat
    : [{ sys: t('By pressing Start you agree to the rules: be kind (insults, sexual talk and hate get you banned), and don\'t share where you live, your school, your number or other accounts. Something wrong? Press the flag to report: the call ends and the moderators are told.') },
      { sys: t("You can leave any time with Stop or Next, but you can't mute yourself: talking is the point, otherwise it's just a chat room.") }];
  el.innerHTML = msgs.map((m) => (m.sys ? `<div class="om-sys">${esc(m.sys)}</div>` : `<div class="om-msg ${m.me ? 'me' : ''}"><b>${esc(m.me ? t('You') : om.revealed ? om.revealed.displayName || om.revealed.username : t('Stranger'))}:</b> <span data-nt>${esc(m.text)}</span></div>`)).join('');
  el.scrollTop = el.scrollHeight;
}

function onClick(e) {
  const b = e.target.closest('[data-om]');
  if (!b || b.disabled) return;
  const a = b.dataset.om;
  if (a === 'start') { auto = true; om.chat = []; return search(); }
  if (a === 'next') return next();
  if (a === 'stop') return stopAll();
  if (a === 'room') {
    const list = [null, ...rooms().map((x) => x.id)];
    room = list[(list.indexOf(room) + 1) % list.length];
    return drawTiles();
  }
  if (a === 'country') {
    only = !only;
    try { localStorage.setItem('om.only', only ? '1' : '0'); } catch {}
    return drawTiles();
  }
  if (a === 'friend') {
    req('om:friend').then((r) => { if (r.error) return toast(t(r.error), 'error'); if (r.waiting) { om.wanted = true; sys(t('Friend request sent. If they press Add friend too, you become friends.')); drawTiles(); } });
    return;
  }
  if (a === 'report') {
    confirmModal({ title: t('Report'), body: t('Report this stranger? The call ends right away and the moderators are told. Only report people who break the rules.'), submit: t('Report'), danger: true }).then(async (ok) => {
      if (!ok) return;
      const cid = om.channelId;
      const r = await req('om:report', { reason: 'OmTidl' });
      if (r.error) return toast(t(r.error), 'error');
      toast(t('Thanks. The moderators were told.'));
      cleanCall(cid);
      om.chat = [];
      if (auto) search(); else { om.state = 'idle'; draw(); }
    });
  }
}
async function onSubmit(e) {
  e.preventDefault();
  const input = e.target.querySelector('input');
  const text = input.value.trim();
  if (!text || om.state !== 'talking') return;
  const r = await req('om:text', { text });
  if (r.error) return toast(t(r.error), 'error');
  om.chat.push({ me: true, text });
  input.value = '';
  drawChat();
}
// Esc: Next; Esc twice quickly: Stop (not while typing in the chat)
let lastEsc = 0;
function onKey(e) {
  if (e.key !== 'Escape' || !page?.isConnected || om.state === 'idle' || e.target.closest?.('input, textarea')) return;
  if (document.querySelector('.modal-layer, .layer:not(.settings-layer) .modal')) return;
  e.preventDefault();
  if (Date.now() - lastEsc < 600) { lastEsc = 0; return stopAll(); }
  lastEsc = Date.now();
  next();
}

// OmTidl was discontinued due to low usage (its buttons are gone, app.js OM_GONE; the server refuses new searches). The
// code stays: set this to false (and OM_GONE in app.js, OM_OFF in server/omtidl.js) to bring it back.
export const OM_GONE = true;

/** the OmTidl page (the rail icon under Clips) */
export function drawOm(body) {
  if (OM_GONE) {
    body.innerHTML = `<div class="om-gone">
      <div class="om-gone-ic">${icon('shuffle', 40)}</div>
      <h2>${t('OmTidl has been discontinued')}</h2>
      <p>${t('Too few people were using OmTidl, so we turned it off to focus on the parts of ReTidl you use most. Thank you to everyone who tried it!')}</p>
      <button type="button" class="btn btn-brand" data-om-home>${t('Back to Home')}</button>
    </div>`;
    body.querySelector('[data-om-home]').onclick = () => import('./app.js').then((a) => a.navigate('@me', null));
    return;
  }
  bind();
  page = body;
  body.onclick = onClick;
  body.onsubmit = onSubmit;
  document.removeEventListener('keydown', onKey);
  document.addEventListener('keydown', onKey);
  clearInterval(drawOm.tick);
  // (when the page is left, a search stops: a call goes on, and the voice panel's "OmTidl" leads back here)
  drawOm.tick = setInterval(() => {
    if (!page?.isConnected) {
      clearInterval(drawOm.tick);
      document.removeEventListener('keydown', onKey);
      if (om.state === 'searching') { auto = false; om.state = 'idle'; req('om:stop'); }
      page = null;
      return;
    }
    if (om.state === 'talking' && !rtc.channelId && !rtc.joining) { cleanCall(om.channelId); om.state = auto ? 'searching' : 'idle'; draw(); }
  }, 500);
  req('om:count').then((r) => { om.online = r.online || 0; if (r.country) om.country = r.country; drawCount(); drawTiles(); });
  draw();
}
