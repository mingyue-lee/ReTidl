// Text chat view: header, message list, composer, member list / DM profile panel.
import { S, user, uname, channelTitle, isDMish, markRead, voiceMembers, dmOther, previewOf, emit, nameAttrs, nameHTML, tickHTML, botTag, kingdomMark } from './state.js';
import { memberBadgesHTML } from './boosts.js';
import { botBitsHTML, interactionHTML, ephemeralHTML, onBotClick, commandsFor, asCommand, pickCommand, commandRowHTML, openGroupBots, loadCommands } from './bots.js';
import { req } from './net.js';
import { avatarUrl, $, $$, h, esc, avatar, fmtTime, shortTime, sameDay, dayLabel, readImage, pickFile, toast, haptic, sfx, prefs, copy, lsSet, lsGet, isImageFile, setHTML, STATUS_LABEL } from './util.js';
import { icon } from './icons.js';
import { voiceHTML, playVoice, openOnce, record, upload as uploadVoiceNote, barsHTML, markBars, mmss } from './voicenote.js';
import { previewSlots, fillPreviews } from './linkpreview.js';
import { md, isJumbo, findLinks, isImageUrl, inviteCodes, clipIds, storyIds, giftCodes, banCards, mentionsMe, customTokens, plainEmoji, myEmojis, emo, roleTokens, appLinkWords } from './markdown.js';
import { fillBanEmbeds } from './banfire.js';
import { fillStoryEmbeds } from './stories.js';
import { stickerPicker, stickerHTML } from './stickers.js';
// (the gift card comes from subs.js, which is only loaded when it is first needed: until then gifts wait a moment)
let giftCard = null, fillGifts = null;
import('./subs.js').then((x) => { giftCard = x.giftCardHTML; fillGifts = x.fillGiftEmbeds; x.fillGiftEmbeds(); });
import { fillClipEmbeds, phoneWebUI } from './clips.js';
import { streakChip, petHTML, openStreak } from './streak.js';
import { menu, emojiPicker, modal, confirmModal, popout, closePopout } from './ui.js';
import { navigate, refresh, renderRail, renderSidebar, updateTitle, dmIcon } from './app.js';
import { userMenu, showProfile, startCall, friendAction } from './actions.js';
import { openGroupPicker, openInvite, openChannelModal, promptInvite } from './modals.js';
import { renderCallArea } from './voiceui.js';
import { profilePanelHTML, openFullProfile, verifiedMark, supMark, loadLikes } from './profile.js';
import { activityLine } from './activity.js';
import { t, LOCALE, CAPS, LANG } from './i18n.js';
import { gifPicker, gifMessageHTML, gifSrc } from './gifs.js';
import { attachAutocomplete, replaceShortcodes, emojiImg, emojiUrl } from './emoji.js';
import { isMobile, toggleDrawer, BACK_BTN } from './mobile.js';
import { rtc } from './rtc.js';
import { can, canIn, roleColor, rolesOf, hoisted, timeoutUntil } from './perms.js';
import { pollHTML, onPollClick, openPollCreator } from './poll.js';
import { startMessageReport, toggleReportSelection, isSelectable, showReportBar } from './report.js';
import { view as trView, translateOne, toggleAuto, isAuto as trAuto, available as trAvailable, autoTranslate, serverOn as trServerOn, deviceOn as trDeviceOn } from './translate.js';
import { searchBoxHTML, bindSearchBox, activeSearch, searchPanelHTML, bindSearchPanel, searchPanelClick, clearSearch, jumpToMessage } from './search.js';

let attachments = [];
let video = null; // { file, url, name, size }: a video waiting to be sent (server/chatvideo.js)
const VIDEO_MB = 50;
let lastTypingSent = 0;
let editDraft = '';
const fresh = new Map(); // message id -> time its enter animation started
let bumpKey = null;
const deleting = new Set();
function markFresh(id, since = Date.now()) {
  fresh.set(id, since);
  setTimeout(() => fresh.delete(id), 700 - (Date.now() - since));
}
// class + negative delay so a re-render mid-animation continues it instead of restarting/cutting it
function freshAttr(id) {
  const t = fresh.get(id);
  return t ? ` msg-new" style="animation-delay:-${Date.now() - t}ms` : '';
}
const inviteCache = new Map();
const GROUP_MS = 7 * 60 * 1000;

// ---------------------------------------------------------------- view

// What is typed in each channel's message box, with where the cursor is: the box is drawn again in many cases (a
// reconnect after an update or a network blip, a mute ending, …) and used to come back empty, or with the text but
// the cursor at the start. It also keeps an unfinished message when you go to another channel and back.
const drafts = new Map(); // channelId -> { value, start, end, focused }
let attachmentsCh = null;
function rememberDraft(input, cid) {
  if (!input || !cid) return;
  if (!input.value) { drafts.delete(cid); return; }
  drafts.set(cid, { value: input.value, start: input.selectionStart, end: input.selectionEnd, focused: document.activeElement === input });
}

export function renderChat(main, c) {
  if (attachmentsCh !== c.id) { attachments = []; if (video) URL.revokeObjectURL(video.url); video = null; } // (photos waiting to be sent stay when the same chat is drawn again)
  attachmentsCh = c.id;
  if (S.reportSel && S.reportSel.channelId !== c.id) S.reportSel = null;
  const blocked = c.type === 'dm' && S.rels[dmOther(c).id] === 'blocked';
  const gone = c.type === 'dm' && (dmOther(c).deactivated || dmOther(c).deleted);
  const muted = S.me.mute && S.me.mute.until > Date.now();
  const srv = S.servers[c.serverId];
  const timedOutUntil = srv ? timeoutUntil(srv) : 0;
  const noSend = srv && !canIn(c, 'sendMessages');
  const photoOnly = noSend && canIn(c, 'attachFiles'); // (no text, but pictures, GIFs and stickers are allowed)
  clearTimeout(renderChat.unlock);
  if (timedOutUntil) renderChat.unlock = setTimeout(() => { if (S.view.channel === c.id) import('./app.js').then((a) => a.refresh?.()); }, timedOutUntil - Date.now() + 500);
  const noFiles = srv && !canIn(c, 'attachFiles');
  const note = (text) => `<div class="composer-blocked">${icon('lock', 18)} ${text}</div>`;
  const placeholder = c.type === 'text' ? `Message #${c.name}` : `Message ${c.type === 'dm' ? '@' : ''}${channelTitle(c)}`;
  main.innerHTML = `
    <header class="chat-header" id="chat-header"></header>
    <div class="chat-body">
      <section class="chat-col" id="chat-col">
        <div id="call-area"></div>
        <div class="messages" id="messages"><div class="messages-inner" id="messages-inner"></div></div>
        <form class="composer" id="composer">
          <div id="composer-top"></div>
          ${blocked
            ? `<div class="composer-blocked">You cannot send messages to a user you have blocked. <button type="button" class="btn btn-grey btn-sm" data-act="unblock">Unblock</button></div>`
            : gone ? note(t("This account is deactivated or deleted, so it can't receive messages."))
            : muted ? note(t('You are muted until {date}.', { date: new Date(S.me.mute.until).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }) }))
            : srv?.onboardPending ? `<div class="composer-blocked">${icon('shield', 18)} ${esc(t('Finish this server\'s onboarding to talk here.'))} <button type="button" class="btn btn-brand btn-sm" data-act="onboard">${esc(t('Continue'))}</button></div>`
            : timedOutUntil ? note(t('You are timed out in this server until {date}.', { date: new Date(timedOutUntil).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }) }))
            : noSend && !photoOnly ? note(t('You do not have permission to send messages in this channel.'))
            : `<div class="composer-box">
            ${noFiles ? '<span class="composer-pad"></span>' : `<button type="button" class="composer-btn" data-act="attach" data-tip="Upload an image">${icon('addCircle', 24)}</button>`}
            <textarea id="composer-input" rows="1" placeholder="${esc(photoOnly ? t('You can only send photos, GIFs and stickers here.') : placeholder)}" maxlength="4000" spellcheck="true" ${photoOnly ? 'readonly class="photo-only"' : ''}></textarea>
            ${noFiles ? '' : `<button type="button" class="composer-btn gif-btn" data-act="gif" data-tip="Send a GIF" data-keep-popout><span>GIF</span></button>`}
            ${S.me.sub?.beta && !S.me.noWave ? `<button type="button" class="composer-btn" data-act="gift" data-tip="${esc(t('Send a gift'))}">${icon('gift', 24)}</button>` : ''}
            ${srv && !canIn(c, 'sendStickers') ? '' : `<button type="button" class="composer-btn" data-act="sticker" data-tip="${esc(t('Send a sticker'))}" data-keep-popout>${icon('sticker', 24)}</button>`}
            ${photoOnly || phoneWebUI() || S.me.noWave ? '' : `<button type="button" class="composer-btn" data-act="commission" data-tip="${esc(t('Send a commission'))}">${icon('palette', 24)}</button>`}
            ${photoOnly ? '' : `<button type="button" class="composer-btn" data-act="poll" data-tip="Create a poll">${icon('poll', 24)}</button>
            <button type="button" class="composer-btn" data-act="emoji" data-tip="Select emoji" data-keep-popout>${icon('emoji', 24)}</button>`}
            ${noFiles || photoOnly ? '' : `<button type="button" class="composer-btn mic-btn" data-act="voice" data-tip="${esc(t('Voice message'))}" aria-label="${esc(t('Voice message'))}">${icon('mic', 24)}</button>`}
            <button type="button" class="composer-btn send-btn" data-act="send" data-tip="Send Message" aria-label="Send Message">${icon('send', 20)}</button>
          </div>`}
          <div class="typing" id="typing"></div>
          ${srv && c.slowmode ? `<div class="slow-note"><span data-tip="${esc(t('Slow mode is on: one message every {time}.', { time: slowText(c.slowmode) }))}">${icon('clock', 14)} ${t('Slow mode')}: ${slowText(c.slowmode)}</span></div>` : ''}
        </form>
      </section>
      <div class="drawer-backdrop" data-act="close-drawer"></div>
      <aside class="side-panel" id="side-panel"></aside>
    </div>`;

  renderHeader();
  renderSide();
  renderCallArea();
  renderComposerTop();
  renderTyping();
  bindChat(c);
  // what was being typed here comes back, with the cursor where it was
  const draft = drafts.get(c.id);
  const input = $('#composer-input');
  if (draft && input && !input.readOnly) {
    input.value = draft.value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.setSelectionRange(draft.start, draft.end);
  }
  if (input) {
    const keep = () => rememberDraft(input, c.id);
    for (const ev of ['input', 'keyup', 'mouseup', 'select', 'focus', 'blur']) input.addEventListener(ev, keep);
  }
  const box = $('#messages');
  box._stick = true;
  if (S.messages[c.id]) renderMessages({ scroll: 'bottom' });
  else {
    setHTML($('#messages-inner'), skeleton());
    loadMessages(c.id);
  }
  if (!isMobile() || draft?.focused) {
    $('#composer-input')?.focus({ preventScroll: true }); // on phones this would pop the keyboard every time (unless typing was going on)
    if (draft && input) input.setSelectionRange(draft.start, draft.end); // (focus can move the cursor)
  }
  if (S.reportSel) showReportBar();
}

export function refreshChat() {
  if (!$('#chat-header')) return;
  renderHeader();
  renderSide();
  renderCallArea();
  renderMessages();
}

function skeleton(n = 8) {
  return Array.from({ length: n }, (_, i) => `<div class="msg msg-head skeleton"><div class="avatar" style="--s:40px"><div class="sk-circle"></div></div><h3><span class="sk-bar" style="width:${60 + ((i * 37) % 80)}px"></span></h3><div class="msg-content"><span class="sk-bar" style="width:${120 + ((i * 97) % 260)}px"></span></div></div>`).join('');
}

async function loadMessages(cid, before, ahead = false) {
  if (S.loading[cid]) return;
  S.loading[cid] = true;
  const w0 = S.win?.[cid]; // (the window as it was when asked: jumping to today's messages meanwhile makes a new one)
  const r = await req('messages:fetch', { channelId: cid, before });
  S.loading[cid] = false;
  if (r.error) return ahead ? undefined : toast(r.error, 'error');
  const list = S.messages[cid] || [];
  // (the first loaded may have changed meanwhile, e.g. fetched ahead and then asked again: never twice)
  const have = new Set(list.map((m) => m.id));
  const got = before ? r.messages.filter((m) => !have.has(m.id)) : r.messages;
  S.messages[cid] = before ? [...got, ...list] : [...got, ...list.filter((m) => m.pending)];
  S.hasMore[cid] = r.hasMore;
  // (older ones came in above: fetched ahead, the drawn window stays where it is, only its place in the list moves;
  // otherwise it moves up onto them and the newest drawn ones drop off)
  const w = before && S.win?.[cid];
  // (a window made since, e.g. by "Go to today's messages", keeps showing the same messages: it doesn't move up)
  if (w) w.start = Math.max(0, w.start + got.length - (ahead || w !== w0 ? 0 : WIN_STEP));
  if (S.view.channel === cid) renderMessages({ scroll: before ? 'keep-top' : 'bottom' });
}

// ---------------------------------------------------------------- header

/** a DM's or group's background (server: dm:bg), dimmed so the messages stay readable */
function showChatBg(c) {
  const box = $('#messages');
  if (box) box.style.background = c.bg ? `linear-gradient(rgba(0, 0, 0, .5), rgba(0, 0, 0, .5)), center / cover no-repeat url("${c.bg}")` : '';
}
function chatBgMenu(c) {
  const send = async (image) => {
    const r = await req('dm:bg', { channelId: c.id, image });
    if (r.error) return toast(t(r.error), 'error');
    toast(t(image ? 'Everyone in this chat sees the new background.' : 'Background removed.'));
  };
  const pick = async () => {
    const [file] = await pickFile('image/*', false);
    if (!file) return;
    try { send((await readImage(file, 1920, { quality: 0.8 })).url); } catch { toast(t('Invalid image.'), 'error'); }
  };
  if (!c.bg) return pick();
  const m = modal({
    title: t('Chat background'), footer: false,
    body: `<div class="report-ask"><button type="button" class="btn btn-grey" data-bg="new">${t('Change')}</button><button type="button" class="btn btn-grey" data-bg="off">${t('Remove')}</button></div>`,
    onOpen: (f) => f.addEventListener('click', (e) => {
      const b = e.target.closest('[data-bg]');
      if (!b) return;
      m.close();
      if (b.dataset.bg === 'new') pick(); else send(null);
    }),
  });
}

// end-to-end encryption (e2ee.js): on in a DM or group when this device has the key and everyone in it has one
const e2eOn = (c) => isDMish(c) && S.e2ee?.state === 'ready' && (c.recipients || []).every((id) => id === S.me.id || S.users[id]?.e2ee);
const e2eBtn = (c) => `<button class="hdr-btn hdr-e2e ${e2eOn(c) ? 'on' : ''}" data-act="e2e" data-tip="${esc(t(e2eOn(c) ? 'End-to-end encrypted' : 'Not encrypted yet'))}" data-tip-pos="bottom">${icon('lock', 22)}</button>`;
// live translate (translate.js): auto-translate this chat
const trBtn = (c) => (trAvailable(c) ? `<button class="hdr-btn ${trAuto(c.id) ? 'on' : ''}" data-act="autotr" data-tip="${esc(t(trAuto(c.id) ? 'Auto-translate is on' : 'Auto-translate this chat'))}" data-tip-pos="bottom">${icon('translate', 24)}</button>` : '');

export function renderHeader() {
  const el = $('#chat-header');
  const c = S.channels[S.view.channel];
  if (!el || !c) return;
  showChatBg(c);
  const btn = (act, ic, tip, on = false) => `<button class="hdr-btn ${on ? 'on' : ''}" data-act="${act}" data-tip="${tip}" data-tip-pos="bottom">${icon(ic, 24)}</button>`;
  // (while the search box is being written in, it stays as it is: drawing the header again would take the focus away)
  const typing = document.activeElement?.id === 'hs-input' && el.contains(document.activeElement) ? $('.hdr-search', el) : null;
  if (document.body.classList.contains('app-shell')) return appHeader(el, c, btn);
  if (c.type === 'text') {
    el.innerHTML = `<div class="hdr-left">${icon('hash', 24, 'hdr-icon')}<h1>${esc(c.name)}</h1>${c.topic ? `<div class="hdr-divider"></div><div class="hdr-topic" data-act="topic">${emo(esc(c.topic))}</div>` : ''}</div>
      <div class="hdr-right">${trBtn(c)}${btn('invite', 'personAdd', 'Invite People')}${btn('members', 'friends', S.showMembers ? 'Hide Member List' : 'Show Member List', S.showMembers)}</div>`;
  } else if (c.type === 'dm') {
    const o = dmOther(c);
    el.innerHTML = `<div class="hdr-left">${avatar(o, 24, { status: true })}<h1 class="clickable" data-act="profile">${nameHTML(o)}</h1><button class="hdr-streak" data-act="streak" data-tip="${t('Streak & Pet')}" data-tip-pos="bottom">${petHTML(c, 26)}${streakChip(c, { always: true })}</button></div>
      <div class="hdr-right">${e2eBtn(c)}${trBtn(c)}${btn('call', 'phone', 'Start Voice Call')}${btn('video', 'video', 'Start Video Call')}${btn('chatbg', 'image', t('Chat background'))}${btn('add-group', 'personAdd', 'Add Friends to DM')}${btn('members', 'person', S.showMembers ? 'Hide User Profile' : 'Show User Profile', S.showMembers)}</div>`;
  } else {
    el.innerHTML = `<div class="hdr-left"><span class="clickable" data-act="rename">${dmIcon(c, 24)}</span><h1 class="clickable" data-act="rename" data-tip="Edit Group" data-tip-pos="bottom">${esc(channelTitle(c))}</h1></div>
      <div class="hdr-right">${e2eBtn(c)}${trBtn(c)}${btn('call', 'phone', 'Start Voice Call')}${btn('video', 'video', 'Start Video Call')}${btn('chatbg', 'image', t('Chat background'))}${btn('add-group', 'personAdd', 'Add Friends to DM')}${btn('add-bot', 'bot', 'Add a bot')}${btn('members', 'friends', S.showMembers ? 'Hide Member List' : 'Show Member List', S.showMembers)}</div>`;
  }
  $('.hdr-left', el)?.insertAdjacentHTML('afterbegin', BACK_BTN);
  $('.hdr-right', el)?.insertAdjacentHTML('afterbegin', searchBoxHTML(c));
  if (typing) $('.hdr-search', el)?.replaceWith(typing);
  else bindSearchBox(c);
}

/**
 * The phone app's chat header, as in other messaging apps: back, the picture with the name and a line under it
 * (tap it: their profile, or the group / channel), and only the buttons a phone needs on the right.
 */
function appHeader(el, c, btn) {
  const who = (pic, name, sub, act) => `<button type="button" class="ah-who" data-act="${act}">${pic}<span class="ah-names"><span class="ah-name">${name}</span>${sub ? `<span class="ah-sub">${sub}</span>` : ''}</span></button>`;
  if (c.type === 'dm') {
    const o = dmOther(c);
    const st = o.status === 'invisible' ? 'offline' : o.status || 'offline';
    const sub = voiceMembers(c.id).length ? t('In a call') : `${emo(esc(o.statusEmoji || ''))} ${emo(esc(o.customStatus || ''))}`.trim() || esc(t(STATUS_LABEL[st]));
    el.innerHTML = `<div class="hdr-left">${BACK_BTN}${who(avatar(o, 36, { status: true }), nameHTML(o), sub, 'profile')}</div>
      <div class="hdr-right"><button class="hdr-streak" data-act="streak" aria-label="${esc(t('Streak & Pet'))}">${petHTML(c, 24)}${streakChip(c, { always: true })}</button>${btn('call', 'phone', 'Start Voice Call')}${btn('video', 'video', 'Start Video Call')}</div>`;
  } else if (c.type === 'text') {
    el.innerHTML = `<div class="hdr-left">${BACK_BTN}${who(`<span class="ah-hash">${icon('hash', 22)}</span>`, esc(c.name), c.topic ? emo(esc(c.topic)) : '', c.topic ? 'topic' : 'none')}</div>
      <div class="hdr-right">${trBtn(c)}${btn('members', 'friends', 'Member List', S.showMembers)}</div>`;
  } else {
    el.innerHTML = `<div class="hdr-left">${BACK_BTN}${who(dmIcon(c, 36), esc(channelTitle(c)), esc(t('{n} Members', { n: c.recipients.length })), 'rename')}</div>
      <div class="hdr-right">${btn('call', 'phone', 'Start Voice Call')}${btn('video', 'video', 'Start Video Call')}${btn('chatbg', 'image', t('Chat background'))}${btn('members', 'friends', 'Member List', S.showMembers)}</div>`;
  }
  if (c.type === 'dm') $('.hdr-right', el).insertAdjacentHTML('beforeend', btn('chatbg', 'image', t('Chat background')));
}

/** The phone app's + in the composer: a sheet with what else can be sent (the bar only keeps the text box and emoji) */
function composerSheet(form, plus) {
  const has = (act) => $(`.composer-box [data-act="${act}"]`, form);
  const rows = [
    ['photo', 'image', 'Photo'],
    has('gif') && ['gif', null, 'GIF'],
    has('sticker') && ['sticker', 'sticker', 'Sticker'],
    has('poll') && ['poll', 'poll', 'Poll'],
    has('commission') && ['commission', 'palette', 'Commission'],
    has('gift') && window.accordMobile?.platform !== 'ios' && ['gift', 'gift', 'Send a gift'], // (the iPhone app sells nothing: subs.js)
  ].filter(Boolean);
  const el = h(`<div class="cs-sheet">${rows.map(([k, ic, label]) => `<button type="button" class="cs-row" data-pick="${k}"><span class="cs-ic cs-${k}">${ic ? icon(ic, 22) : '<b>GIF</b>'}</span><span>${esc(t(label))}</span></button>`).join('')}</div>`);
  const p = popout(plus, el, { side: 'top', cls: 'cs-pop' });
  el.onclick = async (e) => {
    const k = e.target.closest('[data-pick]')?.dataset.pick;
    if (!k) return;
    haptic('light');
    if (k === 'photo') { closePopout(); return addFiles(await pickFile('image/*,video/*', true)); }
    closePopout();
    setTimeout(() => has(k)?.click(), 60); // (the picker opens as its own sheet: the same button, kept out of sight)
  };
  return p;
}

// ---------------------------------------------------------------- side panel

export function renderSide() {
  const el = $('#side-panel');
  const c = S.channels[S.view.channel];
  if (!el || !c) return;
  // a message search: its results take the panel
  if (activeSearch(c)) {
    el.hidden = false;
    el.className = 'side-panel search-panel';
    if (setHTML(el, searchPanelHTML(c))) bindSearchPanel(el, c);
    return;
  }
  // on phones the panel is a slide-in drawer, so always render it
  const visible = S.showMembers || isMobile();
  el.hidden = !visible;
  if (!visible) return;
  if (c.type === 'dm') {
    el.className = 'side-panel dm-profile';
    setHTML(el, profilePanelHTML(dmOther(c).id));
    loadLikes(el, dmOther(c).id);
    return;
  }
  el.className = 'side-panel members';
  let ids, ownerId;
  if (c.type === 'group') {
    ids = c.recipients;
    ownerId = c.ownerId;
  } else {
    const s = S.servers[c.serverId];
    ids = s.members;
    ownerId = s.ownerId;
  }
  const users = ids.map(user).sort((a, b) => COLLATOR.compare(uname(a), uname(b)));
  const on = users.filter((u) => u.status !== 'offline');
  const off = users.filter((u) => u.status === 'offline');
  const item = (u) => `<div class="member ${u.status === 'offline' ? 'offline' : ''}" data-user="${u.id}">
      ${avatar(u, 32, { status: true, speak: true })}
      <div class="member-text"><div class="member-name" ${!u.nameStyle?.colors && c.serverId && roleColor(S.servers[c.serverId], u.id) ? `style="color:${roleColor(S.servers[c.serverId], u.id)}"` : ''}><span class="nm"${nameAttrs(u)}>${esc(uname(u))}${tickHTML(u)}</span>${c.serverId ? memberBadgesHTML(S.servers[c.serverId], u.id) : ''}${u.id === ownerId ? `<span class="crown" data-tip="${c.type === 'group' ? 'Group Owner' : 'Server Owner'}">${icon('crown', 14)}</span>` : ''}${supMark(u, 14)}</div>
      ${u.customStatus || u.statusEmoji || S.voice[u.id] || u.activity ? `<div class="member-sub">${S.voice[u.id] && voiceHere(u.id, c) ? `${icon('speaker', 12)} ${t('In voice')}` : u.customStatus || u.statusEmoji ? `${emo(esc(u.statusEmoji || ''))} ${emo(esc(u.customStatus || ''))}` : activityLine(u)}</div>` : ''}</div>
    </div>`;
  // online members under their highest role that is listed apart (in the server's role order), like Discord; the
  // rest under Online, and everyone offline under Offline
  const s = c.serverId && S.servers[c.serverId];
  const groups = [];
  if (s) {
    const byRole = new Map();
    for (const u of on) { const r = rolesOf(s, u.id).find(hoisted); if (r) (byRole.get(r.id) || byRole.set(r.id, []).get(r.id)).push(u); }
    for (const r of s.roles) if (byRole.has(r.id)) groups.push([r.name, byRole.get(r.id)]);
    const rest = on.filter((u) => !rolesOf(s, u.id).some(hoisted));
    if (rest.length) groups.push([t('Online'), rest]);
  } else if (on.length) groups.push([t('Online'), on]);
  setHTML(el, c.type === 'group'
    ? `<h3 class="members-h">Members — ${users.length}</h3>${users.map(item).join('')}`
    : `${groups.map(([name, list]) => `<h3 class="members-h" data-nt>${esc(name)} — ${list.length}</h3>${list.map(item).join('')}`).join('')}${off.length ? `<h3 class="members-h">Offline — ${off.length}</h3>${off.slice(0, allOffline.has(c.serverId) ? off.length : OFFLINE_SHOWN).map(item).join('')}${off.length > OFFLINE_SHOWN && !allOffline.has(c.serverId) ? `<button class="btn btn-grey btn-sm members-more" data-members-more="${c.serverId}">${t('Show all ({n})', { n: off.length })}</button>` : ''}` : ''}`);
}
// A big server (the official one has hundreds of people) used to draw every offline member, each with a picture, on
// every update: only the first ones are drawn until "Show all" is pressed (per server, until the app is reloaded).
const OFFLINE_SHOWN = 60;
const allOffline = new Set();
const COLLATOR = new Intl.Collator();
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-members-more]');
  if (!b) return;
  allOffline.add(b.dataset.membersMore);
  renderSide();
});
function voiceHere(uid, c) {
  const vc = S.channels[S.voice[uid]?.channelId];
  return vc && (vc.serverId === c.serverId || vc.id === c.id);
}

// ---------------------------------------------------------------- messages

function welcomeHTML(c) {
  if (c.type === 'text') {
    return `<div class="welcome"><div class="welcome-icon">${icon('hash', 44)}</div><h1>${t('Welcome to #{name}!', { name: esc(c.name) })}</h1><p>${t('This is the start of the #{name} channel.', { name: esc(c.name) })}${c.topic ? ' ' + emo(esc(c.topic)) : ''}</p>
      ${can(S.servers[c.serverId], 'manageChannels') ? `<button class="btn-link" data-act="edit-channel">${icon('edit', 16)} Edit Channel</button>` : ''}</div>`;
  }
  if (c.type === 'dm') {
    const o = dmOther(c);
    const rel = S.rels[o.id];
    return `<div class="welcome">${avatar(o, 80)}<h1>${nameHTML(o)}</h1><div class="welcome-username">${esc(o.username)}</div>
      <p>${t('This is the beginning of your direct message history with {name}.', { name: `<b>${esc(uname(o))}${tickHTML(o)}</b>` })}</p>
      ${e2eWelcome(c)}
      <div class="welcome-actions">
        ${rel === 'friend' ? `<button class="btn btn-grey btn-sm" data-act="unfriend">Remove Friend</button>` : rel === 'outgoing' ? `<button class="btn btn-brand btn-sm" disabled>Friend Request Sent</button>` : rel === 'incoming' ? `<button class="btn btn-brand btn-sm" data-act="accept">Accept</button>` : rel === 'blocked' ? '' : `<button class="btn btn-brand btn-sm" data-act="addfriend">Add Friend</button>`}
        ${rel === 'blocked' ? `<button class="btn btn-grey btn-sm" data-act="unblock">Unblock</button>` : `<button class="btn btn-grey btn-sm" data-act="block">Block</button>`}
      </div></div>`;
  }
  return `<div class="welcome">${dmIcon(c, 80)}<h1>${esc(channelTitle(c))}</h1><p>${t('Welcome to the beginning of the {name} group.', { name: `<b>${esc(channelTitle(c))}</b>` })}</p>${e2eWelcome(c)}</div>`;
}
const e2eWelcome = (c) => `<button type="button" class="e2-welcome ${e2eOn(c) ? 'on' : ''}" data-act="e2e">${icon('lock', 14)} ${esc(t(e2eOn(c) ? 'Messages here are end-to-end encrypted. Only the people in this chat can read them.' : 'Messages here are not end-to-end encrypted yet. Tap to see why.'))}</button>`;

// Only a window of a chat's messages is drawn (WIN of them): reading far back would otherwise put thousands of
// messages, pictures and embeds on the page. Scrolling near the top or the bottom of what's drawn moves the window
// (older ones from the server once the start is reached); at the bottom it is the newest WIN.
const WIN = 150;
const WIN_STEP = 50; // (50 come in on one side as 50 drop off the other)
function windowOf(c, list, scroll, box) {
  S.win ||= {};
  let w = S.win[c.id];
  const tail = Math.max(0, list.length - WIN);
  // (-1 when there is none: null >= 0 is true, which put every chat back at its oldest loaded messages after a jump)
  const jump = S.jumpTo ? list.findIndex((m) => m.id === S.jumpTo) : -1;
  if (jump >= 0) w = { start: jump - Math.floor(WIN / 3) }; // (the message jumped to, with some before it)
  else if (!w || scroll === 'bottom' || (box._stick && w.atEnd)) w = { start: tail };
  w.start = Math.max(0, Math.min(w.start, tail));
  w.atEnd = w.start >= tail;
  S.win[c.id] = w;
  return w;
}
/** the first message at least partly on screen, and where it is (to keep it in place when the window moves) */
function anchorOf(box, inner) {
  const top = box.getBoundingClientRect().top;
  for (const n of inner.children) {
    if (n._key?.startsWith('m:') && n.getBoundingClientRect().bottom > top) return { key: n._key, y: n.getBoundingClientRect().top };
  }
  return null;
}
function restoreAnchor(box, inner, a) {
  const n = a && [...inner.children].find((x) => x._key === a.key);
  if (n) box.scrollTop += n.getBoundingClientRect().top - a.y;
}
/** move the drawn window up (-) or down (+) */
function shiftWindow(c, by) {
  const box = $('#messages');
  const w = S.win?.[c.id];
  if (!w || !box || box._shifting) return;
  const next = Math.max(0, w.start + by);
  if (next === w.start) return;
  w.start = next;
  box._shifting = true;
  renderMessages({ scroll: 'keep-top' });
  // (a frame wouldn't come in a hidden tab: it would stay stuck. Then a look at where things are: with nobody scrolling
  // any more no scroll event comes, and "Loading newer messages" stayed on the screen for good)
  setTimeout(() => { box._shifting = false; box._edges?.(); }, 60);
}

export function renderMessages({ scroll } = {}) {
  const c = S.channels[S.view.channel];
  const box = $('#messages');
  const inner = $('#messages-inner');
  if (!c || !box || !S.messages[c.id]) return;
  const prevTop = box.scrollTop;
  const stick = box._stick;
  const anchor = scroll === 'keep-top' ? anchorOf(box, inner) : null;

  // (the message being edited is drawn again too: keep where the cursor was in it)
  const oldEdit = S.editing && $(`.msg[data-mid="${S.editing}"] .edit-input`, inner);
  const caret = oldEdit ? { start: oldEdit.selectionStart, end: oldEdit.selectionEnd, dir: oldEdit.selectionDirection, focused: document.activeElement === oldEdit } : null;

  const all = S.messages[c.id];
  const w = windowOf(c, all, scroll, box);
  const list = all.slice(w.start, w.start + WIN);
  autoTranslate(c, list); // (auto-translate on in this chat: what is shown and not in my language, translate.js)
  // the chat as parts, each with a key (a message, a day line, the "Read" line…): only the parts that changed are
  // drawn again, so scrolling back through hundreds of old messages doesn't redraw all of them on every new message
  const older = w.start > 0 || S.hasMore[c.id];
  // (more above or below: a few skeleton messages where they will come, instead of a line of text)
  const parts = [['top:' + c.id + ':' + older, older ? `<div class="load-more sk-more" aria-label="${esc(t('Loading older messages…'))}">${skeleton(3)}</div>` : welcomeHTML(c)]];
  let prev = w.start > 0 ? all[w.start - 1] : null; // (for grouping the first one with the message before it)
  const receipt = readReceipt(c, all);
  for (const m of list) {
    if (!prev || !sameDay(prev.ts, m.ts) || m === list[0]) parts.push(['day:' + new Date(m.ts).toDateString(), `<div class="day-divider"><span>${dayLabel(m.ts)}</span></div>`]);
    const grouped = prev && prev.authorId === m.authorId && m.ts - prev.ts < GROUP_MS && sameDay(prev.ts, m.ts) && !m.replyTo && !m.interaction && m.type === 'default' && prev.type === 'default';
    parts.push(['m:' + m.id, msgHTML(m, grouped, c)]);
    if (receipt && receipt.id === m.id) parts.push(['read', receipt.html]);
    prev = m;
  }
  if (!w.atEnd) parts.push(['bottom:more', `<div class="load-more sk-more" aria-label="${esc(t('Loading newer messages…'))}">${skeleton(3)}</div>`]);
  // (nothing in the chat changed, e.g. only someone's status: leave it as it is, scroll and all)
  if (!drawParts(inner, parts) && scroll !== 'bottom' && scroll !== 'keep-top') return;

  if (scroll === 'keep-top') { if (anchor) restoreAnchor(box, inner, anchor); }
  else if (scroll === 'bottom' || (stick && w.atEnd)) box.scrollTop = box.scrollHeight;
  else box.scrollTop = prevTop;

  if (S.editing) {
    const ta = $(`.msg[data-mid="${S.editing}"] .edit-input`, inner);
    if (ta) {
      ta.value = editDraft;
      autosize(ta);
      if (caret ? caret.focused : document.activeElement?.id !== 'composer-input') ta.focus({ preventScroll: true });
      // where the cursor was before the redraw; the end of the text when editing has just started
      if (caret) ta.setSelectionRange(caret.start, caret.end, caret.dir);
      else ta.setSelectionRange(ta.value.length, ta.value.length);
    }
  }
  fetchReplyRefs(c.id);
  // more to draw below or above and nobody scrolling (already at the end of what's drawn, or it came in while
  // still): look again, or "Loading newer messages" would stay there for good
  if (!w.atEnd) {
    clearTimeout(box._recheck);
    box._recheck = setTimeout(() => {
      const w2 = S.win?.[c.id];
      if (box.isConnected && !box._shifting && !box._jumping && w2 && !w2.atEnd && box.scrollHeight - box.scrollTop - box.clientHeight < 40) shiftWindow(c, WIN_STEP);
    }, 150);
  }
  // the cards (invites, clips, stories) are filled in a moment later and change height: if the chat was at the
  // bottom it must still be at the bottom afterwards
  const toBottom = scroll === 'bottom' || (stick && scroll !== 'keep-top');
  Promise.all([fillInvites(), fillClipEmbeds(), fillStoryEmbeds(), fillGifts?.(), fillBanEmbeds(), fillPreviews(), fillReadCards(), import('./art.js').then((a) => Promise.all([a.fillCommissionCards(), a.fillArtCards()]))]).then(() => {
    if (toBottom && box.isConnected && !S.jumpTo) { box.scrollTop = box.scrollHeight; box._stick = true; }
  });
  emit('speaking');
}

/** put `parts` ([key, html], each one element) into `box`, keeping the elements whose html didn't change; true if
 *  anything changed */
function drawParts(box, parts) {
  const old = new Map();
  for (const n of [...box.children]) { if (n._key && !old.has(n._key)) old.set(n._key, n); else n.remove(); }
  const want = new Set(parts.map((x) => x[0]));
  let changed = false;
  for (const [k, n] of old) if (!want.has(k)) { n.remove(); old.delete(k); changed = true; }
  const make = (key, html) => {
    const t = document.createElement('template');
    t.innerHTML = html;
    let n = t.content.childElementCount === 1 && !t.content.childNodes[1] ? t.content.firstElementChild : null;
    if (!n) { n = document.createElement('div'); n.style.display = 'contents'; n.append(t.content); }
    n._key = key;
    n._html = html;
    return n;
  };
  let cur = box.firstElementChild;
  for (const [key, html] of parts) {
    let n = old.get(key);
    if (n && n._html !== html) {
      const fresh = make(key, html);
      if (n === cur) cur = fresh;
      n.replaceWith(fresh);
      n = fresh;
      changed = true;
    }
    if (!n) { n = make(key, html); changed = true; }
    if (n === cur) cur = cur.nextElementSibling;
    else { box.insertBefore(n, cur); changed = true; }
  }
  box._html = null; // (so a skeleton drawn with setHTML later is not mistaken for the same thing)
  return changed;
}

// "Read" under your newest message that the other person (or people, in a group) has seen. DMs and group DMs only.
function readReceipt(c, list) {
  if (!isDMish(c)) return null;
  const reads = S.reads?.[c.id] || {};
  const others = c.recipients.filter((r) => r !== S.me.id);
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    if (m.authorId !== S.me.id || m.pending || m.failed || (m.type !== 'default' && m.type !== 'profile_like')) continue;
    const seen = others.filter((r) => reads[r] && reads[r] >= m.id);
    if (!seen.length) continue; // an older message of mine may have been read
    const text = c.type === 'dm' ? t('Read') : t('Read by {names}', { names: seen.map((r) => esc(uname(user(r)))).join(', ') });
    return { id: m.id, html: `<div class="read-receipt">${icon('check', 14)}<span>${text}</span></div>` };
  }
  return null;
}

/** The send button only shows when there's something to send (text or pictures). */
function syncSendButton() {
  const input = $('#composer-input');
  $('#composer')?.classList.toggle('has-text', !!input && (!!input.value.trim() || attachments.length > 0 || !!video));
}

function msgHTML(m, grouped, c) {
  const u = user(m.authorId);
  const time = fmtTime(m.ts);
  if (m.type !== 'default') {
    let text = '', ic = 'arrowIn', cls = 'green';
    const who = `<span class="msg-author" data-user="${u.id}">${nameHTML(u)}</span>`;
    if (m.type === 'join') text = t('{who} joined the server.', { who });
    else if (m.type === 'boost') { ic = 'gem'; cls = 'boost'; text = m.level ? t('{who} boosted the server! It reached level {n}.', { who, n: m.level }) : t('{who} boosted the server!', { who }); }
    else if (m.type === 'profile_like') {
      ic = 'thumbUp';
      const other = c.recipients?.find((r) => r !== m.authorId);
      text = m.authorId === S.me.id
        ? t("You liked {name}'s profile.", { name: `<span class="msg-author" data-user="${esc(other)}">${esc(uname(user(other)))}${tickHTML(user(other))}</span>` })
        : t('{who} liked your profile.', { who });
    }
    else if (m.type === 'call') {
      ic = 'phone';
      if (m.endedAt) {
        const dur = callDuration(m.endedAt - m.ts);
        const missed = m.authorId !== S.me.id && !(m.participants || []).includes(S.me.id);
        if (missed) { cls = 'red'; text = t('You missed a call from {who} that lasted {dur}.', { who, dur }); }
        else text = t('{who} started a call that lasted {dur}.', { who, dur });
      } else {
        const active = S.calls[c.id] && voiceMembers(c.id).length;
        text = `${t('{who} started a call.', { who })}${active && rtc.channelId !== c.id ? ` <a class="join-call" data-act="join-call">${t('Join the call')}</a>` : ''}`;
      }
    } else if (m.type === 'group_add') text = t('{who} added {other} to the group.', { who, other: `<span class="msg-author" data-user="${esc(m.content)}">${esc(uname(user(m.content)))}${tickHTML(user(m.content))}</span>` });
    else if (m.type === 'group_leave') { ic = 'arrowOut'; cls = 'red'; text = t('{who} left the group.', { who }); }
    else if (m.type === 'group_remove') { ic = 'arrowOut'; cls = 'red'; text = t('{who} removed {other} from the group.', { who, other: `<span class="msg-author" data-user="${esc(m.content)}">${esc(uname(user(m.content)))}${tickHTML(user(m.content))}</span>` }); }
    // stories, streaks and the pet tell the other person what happened
    else if (m.type === 'story_mention') {
      ic = 'at';
      const other = c.recipients?.find((r) => r !== m.authorId);
      text = `${m.authorId === S.me.id ? t('You mentioned {name} in your story.', { name: `<span class="msg-author" data-user="${esc(other)}">${esc(uname(user(other)))}${tickHTML(user(other))}</span>` }) : t('{who} mentioned you in their story.', { who })} <a class="join-call" data-act="open-story" data-story-id="${esc(m.content)}">${t('See the story')}</a>`;
    }
    else if (m.type === 'ft_match') { ic = 'friends'; text = t('You found each other on FriendTidl! Say hi.'); }
    else if (m.type === 'bio_mention') {
      ic = 'at';
      const other = c.recipients?.find((r) => r !== m.authorId);
      text = `${m.authorId === S.me.id ? t('You tagged {name} in your bio.', { name: `<span class="msg-author" data-user="${esc(other)}">${esc(uname(user(other)))}${tickHTML(user(other))}</span>` }) : t('{who} tagged you in their bio.', { who })}`;
    }
    else if (m.type === 'pet_name') { ic = 'edit'; text = m.content ? t("{who} named the pet {name}.", { who, name: `<b data-nt>${esc(m.content)}</b>` }) : t("{who} removed the pet's name.", { who }); }
    else if (m.type === 'dalga_gift') { ic = 'wave'; text = t('{who} sent {n}.', { who, n: `<span class="wv">${esc(m.content)}${icon('wave', 14)}</span>` }); }
    else if (m.type === 'bg_change') { ic = 'image'; text = t(m.content ? '{who} removed the bg photo.' : '{who} changed the bg photo.', { who }); }
    else if (m.type === 'pet_look') { ic = 'edit'; text = `${t('{who} changed how the pet looks.', { who })} <a class="join-call" data-act="streak">${t('See the pet')}</a>`; }
    else if (m.type === 'streak') { ic = 'star'; text = `${t('Your streak reached {n} days!', { n: `<b>${esc(m.content)}</b>` })}${['3', '7', '14', '30', '100'].includes(m.content) ? ' ' + t('The pet has grown.') : ''}`; }
    else if (m.type === 'streak_freeze') { ic = 'star'; text = t('{who} used a streak freeze. Your {n}-day streak is back.', { who, n: `<b>${esc(m.content)}</b>` }); }
    else if (m.type === 'streak_lost') {
      ic = 'clock'; cls = 'red';
      const open = c.streak?.lost && c.streak.lost.until > Date.now() && +c.streak.lost.count === +m.content;
      text = `${t('You lost your {n}-day streak with them.', { n: `<b>${esc(m.content)}</b>` })}${open ? ` <a class="join-call" data-act="use-freeze">${t('Use your streak freeze')}</a> <small class="sys-hint">${t('(either of you, within 24 hours)')}</small>` : ''}`;
    }
    else if (m.type === 'sub_gift') {
      ic = 'gift';
      const other = c.recipients?.find((r) => r !== m.authorId);
      text = m.authorId === S.me.id ? t('You gifted {name} one month of {tier}.', { tier: `<b>${['', 'Tide Basic', 'Tide Plus', 'Tide Pro'][+m.content] || 'Tide Basic'}</b>`, name: `<span class="msg-author" data-user="${esc(other)}">${esc(uname(user(other)))}${tickHTML(user(other))}</span>` }) : t('{who} gifted you one month of {tier}!', { who, tier: `<b>${['', 'Tide Basic', 'Tide Plus', 'Tide Pro'][+m.content] || 'Tide Basic'}</b>` });
    }
    else if (m.type === 'streak_end') { ic = 'clock'; cls = 'red'; text = t('The {n}-day streak ended. A new one has started.', { n: `<b>${esc(m.content)}</b>` }); }
    return `<div class="msg system${freshAttr(m.id)}" data-mid="${m.id}"><span class="sys-icon ${cls}">${icon(ic, 16)}</span><div class="sys-text">${text} <time>${time}</time></div></div>`;
  }

  const mine = m.authorId === S.me.id;
  const mentioned = mentionsMe(m) || (m.replyTo && findMsg(c.id, m.replyTo)?.authorId === S.me.id && !mine);
  const editing = S.editing === m.id;
  let reply = '';
  if (m.replyTo) {
    // the message being answered may be further back than what is loaded: then it is asked for (see fetchReplyRefs)
    const r = findMsg(c.id, m.replyTo) || replyRefs.get(m.replyTo);
    if (r === undefined) missingRefs.add(m.replyTo);
    reply = r === undefined ? `<div class="msg-reply"><span class="msg-reply-text"><i>…</i></span></div>` : r
      ? `<div class="msg-reply" data-jump="${r.id}">${avatar(user(r.authorId), 16)}<span class="msg-reply-name" data-user="${r.authorId}">${nameHTML(user(r.authorId))}</span><span class="msg-reply-text">${r.content ? esc(plainEmoji(r.content).slice(0, 200)) : r.e2e ? `${icon('lock', 12)} <i>${t('Encrypted message')}</i>` : r.poll ? `${icon('poll', 14)} ${esc(r.poll.question.slice(0, 200))}` : `<i>${t(r.sticker ? 'Sticker' : r.gif ? 'GIF' : 'Click to see attachment')}</i>`}</span></div>`
      : `<div class="msg-reply"><span class="msg-reply-text"><i>${t('Original message was deleted')}</i></span></div>`;
  }
  // a shared clip, tutorial or story shows as its card, not as a link
  const shown = (m.content || '').replace(/https?:\/\/\S+\/(?:clip|tutorial|story)\/\d{6,24}\b\/?/g, '').replace(/https?:\/\/\S+\/gift\/[A-Z0-9]{4}(?:-[A-Z0-9]{4}){3}(?![A-Z0-9-])\/?/g, '').trim();
  // (a clip someone tagged you in: server/index.js tagDM)
  const tagLine = m.tag === 'clip' ? `<div class="msg-tagline">${icon('at', 14)} ${m.authorId === S.me.id ? t('You tagged them in a clip') : t('Tagged you in a clip')}</div>`
    : m.tag === 'commission' ? `<div class="msg-tagline">${icon('palette', 14)} ${m.authorId === S.me.id ? t('You bought their commission') : t('Bought your commission')}</div>` : '';
  const tv = editing ? null : trView(m, shown); // (live translate: translate.js)
  const content = tagLine + (editing
    ? `<div class="edit-box"><textarea class="edit-input" rows="1"></textarea><div class="edit-hint">${t('escape to {cancel} • enter to {save}', { cancel: `<a data-act="edit-cancel">${t('cancel')}</a>`, save: `<a data-act="edit-save">${t('save')}</a>` })}</div></div>`
    : shown
      ? `<div class="msg-content ${isJumbo(shown) ? 'jumbo' : ''}">${md(tv?.text ?? shown)}${m.edited ? `<span class="edited" data-tip="${esc(fmtTime(m.edited))}">(edited)</span>` : ''}</div>${tv?.meta || ''}`
      : m.e2eLocked
        ? `<button type="button" class="msg-content e2-locked" data-act="e2e-open">${icon('lock', 14)} ${esc(t(m.e2eLocked === 'pin' ? 'Encrypted message. Enter your chat PIN to read it.' : m.e2eLocked === 'nokey' ? 'Encrypted message. Turn on encryption to read it.' : 'This encrypted message was sent to an older key and can no longer be opened.'))}</button>`
        : '');

  // a reply to a story shows which story it answers (the small card opens it while it is still up)
  const storyRef = m.storyId ? `<div class="story-reply"><small>${icon('reply', 14)} ${t(m.authorId === S.me.id ? 'You replied to their story' : 'Replied to your story')}</small><div class="clip-embed story-embed mini" data-story-id="${esc(m.storyId)}"></div></div>` : '';
  const gifHtml = (m.gif ? gifMessageHTML(m.gif) : '') + (m.sticker ? stickerHTML(m.sticker) : '') + (m.gift && giftCard ? giftCard(m, uname(user(m.gift.claimedBy || ''))) : '');
  const atts = gifHtml + videoHTML(m) + voiceHTML(m) + (m.attachments || []).map((a, i) => {
    const scale = Math.min(1, 400 / (a.w || 400), 300 / (a.h || 300));
    const w = Math.round((a.w || 400) * scale), hh = Math.round((a.h || 300) * scale);
    return `<a class="attachment" data-img="${i}"><img src="${esc(a.url)}" width="${w}" height="${hh}" alt="${esc(a.name)}" loading="lazy"></a>`;
  }).join('');
  const links = findLinks(m.content);
  const embeds = links.filter(isImageUrl).slice(0, 4).map((u) => `<a class="attachment" data-src="${esc(u)}"><img class="embed-img" src="${esc(u)}" alt="" loading="lazy"></a>`).join('')
    + [...new Set(inviteCodes(m.content))].slice(0, 3).map((code) => `<div class="invite-embed" data-invite="${esc(code)}"></div>`).join('')
    + [...new Set(clipIds(m.content))].slice(0, 3).map((id) => `<div class="clip-embed" data-clip-id="${esc(id)}"></div>`).join('')
    + [...new Set(storyIds(m.content))].slice(0, 3).map((id) => `<div class="clip-embed story-embed" data-story-id="${esc(id)}"></div>`).join('')
    + [...new Set(giftCodes(m.content))].slice(0, 3).map((code) => `<div class="gift-embed" data-gift-code="${esc(code)}"></div>`).join('')
    + [...new Set(banCards(m.content))].slice(0, 3).map((id) => `<div class="ban-embed" data-ban-card="${esc(id)}"></div>`).join('')
    + [...new Set(readLinks(m.content))].slice(0, 3).map((id) => `<div class="ur-chat-card" data-read-card="${esc(id)}"></div>`).join('')
    + [...new Set([...(m.content || '').matchAll(/\/commission\/([a-z0-9]{6,24})\b/g)].map((x) => x[1]))].slice(0, 2).map((id) => `<div class="art-chat-card" data-commission="${esc(id)}"></div>`).join('')
    + [...new Set([...(m.content || '').matchAll(/untidl\.com\/art\/([a-z0-9]{6,24})\b/g)].map((x) => x[1]))].slice(0, 3).map((id) => `<div class="art-piece-card" data-art-piece="${esc(id)}"></div>`).join('')
    + (m.pending || m.bot ? '' : previewSlots(m.content, 2));

  const reactions = Object.entries(m.reactions || {});
  const reacts = reactions.length
    ? `<div class="reactions">${reactions.map(([e, ids]) => `<button class="reaction ${ids.includes(S.me.id) ? 'me' : ''} ${bumpKey === m.id + '|' + e ? 'bump' : ''}" data-react="${esc(e)}" data-tip="${esc(ids.map((id) => uname(user(id))).join(', '))} reacted with ${esc(plainEmoji(e))}"><span class="r-emoji">${emo(esc(e))}</span><span class="r-count">${ids.length}</span></button>`).join('')}<button class="reaction add" data-act="react" data-keep-popout>${icon('emoji', 16)}</button></div>`
    : '';

  const canDelete = mine || can(S.servers[c.serverId], 'manageMessages');
  const actions = m.pending || m.ephemeral ? '' : `<div class="msg-actions">
      <button data-act="react" data-tip="Add Reaction" data-keep-popout>${icon('emoji', 20)}</button>
      <button data-act="reply" data-tip="Reply">${icon('reply', 20)}</button>
      ${canTranslate(m) ? `<button data-act="translate" data-tip="${esc(t('Translate'))}">${icon('translate', 20)}</button>` : ''}
      ${mine && !m.gif && !m.poll ? `<button data-act="edit" data-tip="Edit">${icon('edit', 20)}</button>` : ''}
      ${canDelete ? `<button data-act="delete" data-tip="Delete" class="danger">${icon('trash', 20)}</button>` : ''}
      <button data-act="more" data-tip="More">${icon('more', 20)}</button>
    </div>`;

  const isReplyTarget = S.reply?.messageId === m.id;
  const head = grouped
    ? `<span class="msg-hover-time">${shortTime(m.ts)}</span>`
    : `<div class="msg-avatar" data-user="${u.id}">${avatar(u, 40)}</div><h3 class="msg-header"><span class="msg-author" data-user="${u.id}" ${!u.nameStyle?.colors && c.serverId && roleColor(S.servers[c.serverId], u.id) ? `style="color:${roleColor(S.servers[c.serverId], u.id)}"` : ''}${nameAttrs(u)}>${esc(uname(u))}</span>${verifiedMark(u, 16)}${kingdomMark(u)}${botTag(u)}${c.serverId ? memberBadgesHTML(S.servers[c.serverId], u.id) : ''}<time data-tip="${esc(new Date(+m.ts).toLocaleString(LOCALE))}">${time}</time></h3>`;
  const selecting = S.reportSel?.channelId === c.id;
  const selCls = selecting ? ` selecting ${isSelectable(m) ? 'selectable' : ''} ${S.reportSel.ids.has(m.id) ? 'selected' : ''}` : '';
  const check = selecting && isSelectable(m) ? `<span class="msg-check">${S.reportSel.ids.has(m.id) ? icon('check', 14) : ''}</span>` : '';
  return `<div class="msg ${grouped ? '' : 'msg-head'} ${m.ephemeral ? 'ephemeral' : ''} ${mentioned ? 'mentioned' : ''} ${m.pending ? 'pending' : ''} ${m.failed ? 'failed' : ''} ${isReplyTarget ? 'replying' : ''} ${editing ? 'editing' : ''}${selCls}${freshAttr(m.id)}" data-mid="${m.id}">
    ${check}${interactionHTML(m)}${reply}${head}${storyRef}${content}${m.poll ? pollHTML(m, c) : ''}${atts || embeds ? `<div class="msg-accessories">${atts}${embeds}</div>` : ''}${m.embed || m.card || m.components?.length ? `<div class="msg-bot">${botBitsHTML(m)}</div>` : ''}${m.ephemeral ? ephemeralHTML() : ''}${reacts}${actions}
  </div>`;
}

function callDuration(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return t('a few seconds');
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? t('a minute') : t('{n} minutes', { n: m });
  const h = Math.floor(m / 60);
  return t(h > 1 ? '{h} hours' : '{h} hour', { h }) + (m % 60 ? ' ' + t('{n} minutes', { n: m % 60 }) : '');
}

const findMsg = (cid, id) => S.messages[cid]?.find((m) => m.id === id);

// Swipe a message to the right to answer it (touch screens). The message follows the finger a little and a reply
// arrow shows; letting go past the half-way mark starts the reply. Up-and-down movement is left to scrolling.
document.addEventListener('touchstart', (e) => {
  const msg = e.target.closest?.('#messages .msg:not(.system)');
  if (!msg || e.touches.length !== 1 || e.target.closest('input, textarea, .msg-actions, video, .clip-photos')) return;
  const x0 = e.touches[0].clientX, y0 = e.touches[0].clientY;
  if (x0 <= 28) return; // (the very left edge of the screen is the "back" swipe: mobile.js)
  let dx = 0, on = false, dead = false;
  const move = (ev) => {
    if (dead) return;
    dx = ev.touches[0].clientX - x0;
    const dy = ev.touches[0].clientY - y0;
    if (!on) {
      if (Math.abs(dy) > 12 || dx < -8) { dead = true; return; }      // scrolling, or the wrong way
      if (dx > 14 && Math.abs(dx) > Math.abs(dy) * 1.6) { on = true; msg.classList.add('swiping'); }
    }
    if (on) {
      const d = Math.min(90, Math.max(0, dx));
      msg.style.transform = `translateX(${d}px)`;
      if (msg.classList.contains('swipe-ready') !== d >= 60) { msg.classList.toggle('swipe-ready', d >= 60); if (d >= 60) haptic('select'); }
    }
  };
  const end = () => {
    document.removeEventListener('touchmove', move);
    document.removeEventListener('touchend', end);
    document.removeEventListener('touchcancel', end);
    if (!on) return;
    const ready = msg.classList.contains('swipe-ready');
    msg.classList.remove('swiping', 'swipe-ready');
    msg.style.transform = '';
    const cid = S.view.channel;
    if (ready && msg.dataset.mid && findMsg(cid, msg.dataset.mid) && $('#composer-input')) {
      S.reply = { channelId: cid, messageId: msg.dataset.mid };
      renderComposerTop();
      renderMessages();
      $('#composer-input')?.focus();
    }
  };
  document.addEventListener('touchmove', move, { passive: true });
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', end);
}, { passive: true });
// Replies to messages that are not loaded: id -> a small copy of that message (null = it really was deleted).
const replyRefs = new Map();
const missingRefs = new Set(); // ids met while drawing that still have to be asked for
let refsBusy = false;
async function fetchReplyRefs(cid) {
  if (refsBusy || !missingRefs.size) return;
  refsBusy = true;
  const ids = [...missingRefs].slice(0, 50);
  ids.forEach((id) => missingRefs.delete(id));
  const r = await req('messages:peek', { channelId: cid, ids });
  refsBusy = false;
  if (r.error) return;
  for (const u of r.users || []) if (!S.users[u.id]) S.users[u.id] = u;
  for (const id of ids) replyRefs.set(id, null);
  for (const m of r.messages) replyRefs.set(m.id, m);
  if (replyRefs.size > 2000) for (const k of [...replyRefs.keys()].slice(0, 500)) replyRefs.delete(k);
  if (S.view.channel === cid) renderMessages();
}

// ---- a link to a read of UnReads (untidl.com/reads/<id>): its card, as UnReads draws it; a click opens it there
const READ_LINK = /(?:untidl\.com|localhost:\d+)\/(?:reads\/|#unreads\/)(\d{6,})/g;
function readLinks(text) { return [...String(text || '').matchAll(READ_LINK)].map((m) => m[1]); }
const readCards = new Map(); // id -> answer (a minute)
async function fillReadCards() {
  for (const el of $$('.ur-chat-card:not(.filled)')) {
    el.classList.add('filled');
    const id = el.dataset.readCard;
    let r = readCards.get(id);
    if (!r) {
      r = await Promise.race([req('reads:card', { id }), new Promise((ok) => setTimeout(() => ok({ gone: true }), 8000))]);
      readCards.set(id, r);
      setTimeout(() => readCards.delete(id), 60000);
    }
    if (r.error || r.gone || !r.post) { el.remove(); continue; }
    const p = r.post;
    const num = (n) => (n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : String(n || 0));
    const ago = (ts) => { const s = (Date.now() - ts) / 1000; return s < 3600 ? t('{n}m', { n: Math.max(1, Math.floor(s / 60)) }) : s < 86400 ? t('{n}h', { n: Math.floor(s / 3600) }) : s < 7 * 86400 ? t('{n}d', { n: Math.floor(s / 86400) }) : dayLabel(ts); };
    const head = (x, small) => `<div class="urc-head ${small ? 'small' : ''}"><b data-nt>${esc(x.user.displayName || x.user.username)}</b>${tickHTML(x.user)}<span class="urc-handle" data-nt>@${esc(x.user.username)}</span>${x.tag && !small ? `<span class="urc-tag">› ${esc(x.tag)}</span>` : ''}<span class="urc-time">· ${ago(x.at)}</span></div>`;
    const pics = (list) => (list?.length ? `<div class="urc-pics n${Math.min(list.length, 4)}">${list.slice(0, 4).map((src) => `<img src="${esc(src)}" alt="" loading="lazy">`).join('')}</div>` : '');
    // (a reply: the read it answers, small, above it, with the line of the conversation down to the reply)
    const par = r.parent;
    const parentHTML = par ? (par.gone ? `<div class="urc-parent gone">${esc(t('Replying to a read that is no longer here'))}</div>`
      : `<div class="urc-row urc-parent"><div class="urc-side">${avatar(par.user, 26, { still: true })}<span class="urc-line"></span></div><div class="urc-main">${head(par, true)}${par.text ? `<div class="urc-text two" data-nt>${esc(par.text)}</div>` : par.images?.length ? `<div class="urc-text two">${icon('image', 14)} ${esc(t('Picture'))}</div>` : ''}</div></div>`) : '';
    const quote = p.quote && !p.quote.gone && !p.quote.more ? `<div class="urc-quote">${head(p.quote, true)}${p.quote.text ? `<div class="urc-text two" data-nt>${esc(p.quote.text)}</div>` : ''}</div>` : '';
    el.innerHTML = `<div class="urc-top"><span class="urc-logo">${icon('chat', 13)} UnReads</span>${par && !par.gone ? `<span class="urc-replying">${icon('reply', 13)} ${esc(t('Replying to @{name}', { name: par.user.username }))}</span>` : ''}</div>
      ${parentHTML}
      <div class="urc-row urc-body"><div class="urc-side">${avatar(p.user, 36, { still: true })}</div><div class="urc-main">
        ${head(p)}
        ${p.text ? `<div class="urc-text" data-nt>${esc(p.text)}</div>` : ''}
        ${pics(p.images)}${quote}
        <div class="urc-counts"><span>${icon('heart', 15)} ${num(p.likes)}</span><span>${icon('chat', 15)} ${num(p.replies)}</span>${p.reposts ? `<span>${icon('repost', 15)} ${num(p.reposts)}</span>` : ''}<span class="urc-open">${esc(t('Open in UnReads'))} ${icon('chevronRight', 14)}</span></div>
      </div></div>`;
    el.onclick = (e) => { e.preventDefault(); e.stopPropagation(); import('./unreads.js').then((m) => m.openUnreads({ post: p.id })); };
  }
}

async function fillInvites() {
  for (const el of $$('.invite-embed:not(.filled)')) {
    el.classList.add('filled');
    const code = el.dataset.invite;
    let r = inviteCache.get(code);
    if (!r) {
      r = await req('invite:resolve', { code });
      inviteCache.set(code, r);
      setTimeout(() => inviteCache.delete(code), 60000);
    }
    const joined = r.server && S.servers[r.server.id];
    el.innerHTML = r.error
      ? `<h5>You received an invite, but...</h5><div class="ie-row"><div class="ie-icon bad">${icon('close', 28)}</div><div><div class="ie-name bad">${t('Invalid Invite')}</div><div class="ie-sub">Try sending a new invite!</div></div></div>`
      : `<h5>You've been invited to join a server</h5><div class="ie-row"><div class="ie-icon">${r.server.icon ? `<img src="${esc(r.server.icon)}">` : esc(r.server.name.slice(0, 2))}</div>
        <div class="ie-info"><div class="ie-name">${esc(r.server.name)}</div><div class="ie-sub"><span class="dot green"></span>${r.server.onlineCount} Online <span class="dot"></span>${r.server.memberCount} Members</div></div>
        <button class="btn ${joined ? 'btn-grey' : 'btn-green'} btn-sm" data-act="invite-join" data-code="${esc(code)}">${joined ? 'Joined' : 'Join'}</button></div>`;
  }
}

// ---------------------------------------------------------------- composer

function renderComposerTop() {
  const el = $('#composer-top');
  if (vrec) setTimeout(drawVoice, 0);
  if (!el) return;
  let html = '';
  if (attachments.length || video) {
    html += `<div class="attach-tray">${attachments.map((a, i) => `<div class="attach-item"><img src="${esc(a.url)}"><div class="attach-name">${esc(a.name)}</div><button type="button" data-rm="${i}" data-tip="Remove Attachment">${icon('trash', 18)}</button></div>`).join('')}`
      + (video ? `<div class="attach-item attach-video"><video src="${esc(video.url)}" muted playsinline preload="metadata"></video><span class="attach-play">▶</span><div class="attach-name">${esc(video.name)} · ${(video.size / 1048576).toFixed(1)} MB</div><button type="button" data-rm-video data-tip="Remove Attachment">${icon('trash', 18)}</button></div>` : '')
      + '</div>';
  }
  if (S.reply && S.reply.channelId === S.view.channel) {
    const m = findMsg(S.reply.channelId, S.reply.messageId);
    if (m) html += `<div class="reply-bar">Replying to <b>${nameHTML(user(m.authorId))}</b><button type="button" data-act="cancel-reply">${icon('close', 16)}</button></div>`;
  }
  const ec = S.channels[S.view.channel];
  if (isDMish(ec) && !e2eOn(ec)) {
    const st = S.e2ee?.state;
    const missing = (ec.recipients || []).filter((id) => id !== S.me.id && !S.users[id]?.e2ee && !S.users[id]?.bot).map((id) => uname(user(id)));
    if (st === 'none' || st === 'locked') html += `<div class="e2-bar">${icon('lock', 14)} <span>${esc(t(st === 'none' ? 'Turn on end-to-end encryption so only this chat can read your messages.' : 'Enter your chat PIN to send and read encrypted messages here.'))}</span><button type="button" class="btn btn-brand btn-xs" data-act="e2e-open">${esc(t(st === 'none' ? 'Turn on' : 'Unlock'))}</button></div>`;
    else if (missing.length) html += `<div class="e2-bar off">${icon('lock', 14)} <span>${esc(t('Not encrypted yet: {names} has not turned on encryption.', { names: missing.slice(0, 3).join(', ') }))}</span></div>`;
  }
  el.innerHTML = html;
  $('#composer')?.classList.toggle('has-top', !!html);
  syncSendButton();
}

function autosize(ta) {
  ta.style.height = 'auto';
  ta.style.height = Math.min(ta.scrollHeight, 50 * 10) + 'px';
}

async function addFiles(files) {
  const vid = files.find((f) => /^video\//.test(f.type) || /\.(mp4|mov|webm|m4v|mkv|3gp)$/i.test(f.name));
  if (vid) {
    if (vid.size > VIDEO_MB * 1048576) toast(t('Videos can be up to {n} MB.', { n: VIDEO_MB }), 'error');
    else { if (video) URL.revokeObjectURL(video.url); video = { file: vid, url: URL.createObjectURL(vid), name: vid.name || 'video.mp4', size: vid.size }; }
  }
  // (a boosted server takes bigger images: sharper, and GIFs up to its level's size stay moving)
  const up = S.servers[S.channels[S.view.channel]?.serverId]?.boost?.perks?.uploadMB || 4;
  for (const f of files.filter(isImageFile).slice(0, 4 - attachments.length)) {
    try {
      attachments.push(await readImage(f, up >= 15 ? 2560 : 1600, { keepGifUnder: Math.max(2.5e6, up * 1024 * 1024 * 0.95) }));
    } catch {
      toast(`Could not read ${f.name}`, 'error');
    }
  }
  renderComposerTop();
}

async function send(c, gif = null) {
  const input = $('#composer-input');
  // the server's custom emoji first: one you picked wins over a normal emoji with the same name
  const text = gif ? '' : roleTokens(replaceShortcodes(customTokens(input.value.trim(), c)), c);
  if (!text && !attachments.length && !gif && !video) return;
  if (text.length > 4000) return toast('Your message is too long (4000 max).', 'error');
  const nonce = Date.now().toString(36) + Math.random().toString(36).slice(2);
  const replyTo = S.reply?.channelId === c.id ? S.reply.messageId : null;
  // (just "@2324": not sent — the @ Orbit of Settings → Credits opens instead)
  if (!gif && !attachments.length && text.toLowerCase() === '@2324' && !Object.values(S.users).some((u) => u.username === '2324')) {
    input.value = '';
    drafts.delete(c.id);
    autosize(input);
    syncSendButton();
    import('./settings.js').then((m) => m.openAtOrbit());
    return;
  }
  let cmd = !gif && !attachments.length && !video && asCommand(c, text);
  // ("/dc ege" sent before the bots' commands were loaded: ask for them first, then it's still a command)
  if (!cmd && !gif && !attachments.length && /^\/[\p{L}\p{N}_-]{1,32}(\s|$)/u.test(text) && !commandsFor(c).length) { await loadCommands(c); cmd = asCommand(c, text); }
  if (cmd) {
    input.value = '';
    drafts.delete(c.id);
    autosize(input);
    syncSendButton();
    const r = await req('command:run', { channelId: c.id, ...cmd, lang: LANG });
    if (r.error) toast(t(r.error), 'error');
    return;
  }
  const vid = gif ? null : video;
  const pending = { id: '~' + nonce, nonce, pending: true, authorId: S.me.id, channelId: c.id, content: text, ts: Date.now(), attachments: gif ? [] : attachments.slice(), gif, replyTo, reactions: {}, type: 'default', ...(vid ? { video: { local: vid.url, sending: 0 } } : {}) };
  (S.messages[c.id] ||= []).push(pending);
  markFresh(pending.id);
  const atts = gif ? [] : attachments;
  if (!gif) {
    attachments = [];
    video = null;
    input.value = '';
    drafts.delete(c.id);
  }
  S.reply = null;
  autosize(input);
  renderComposerTop();
  $('#messages')._stick = true;
  renderMessages({ scroll: 'bottom' });
  lastTypingSent = 0;
  syncSendButton();
  haptic('light');
  // (a video goes up first, with its progress on the message; then the message is sent with it)
  let videoId;
  if (vid) {
    const up = await uploadVideo(vid.file, (p) => { pending.video.sending = p; const bar = document.querySelector(`[data-mid="${pending.id}"] .cv-bar i`); if (bar) bar.style.width = Math.round(p * 100) + '%'; });
    if (up.error) { pending.failed = true; toast(t(up.error), 'error'); return renderMessages(); }
    videoId = up.videoId;
  }
  const r = await req('message:send', { channelId: c.id, content: text, attachments: atts, gif, replyTo, nonce, ...(videoId ? { video: videoId } : {}) });
  if (r.error) {
    pending.failed = true;
    toast(r.error, 'error');
    renderMessages();
  }
}

function startEdit(m) {
  S.editing = m.id;
  editDraft = plainEmoji(m.content);
  renderMessages();
}
async function saveEdit(c) {
  const m = findMsg(c.id, S.editing);
  const text = replaceShortcodes(customTokens(editDraft.trim(), c));
  S.editing = null;
  if (m && text !== m.content) {
    if (!text && !m.attachments?.length) {
      renderMessages();
      return deleteMessage(c, m, false);
    }
    m.content = text;
    const r = await req('message:edit', { channelId: c.id, id: m.id, content: roleTokens(customTokens(text, c), c) });
    if (r.error) toast(r.error, 'error');
  }
  renderMessages();
  $('#composer-input')?.focus();
}

async function deleteMessage(c, m, ask = true) {
  if (ask) {
    // preview what's being deleted: text, a GIF or the first image
    const media = m.gif ? `<img src="${esc(gifSrc(m.gif.url))}" alt="GIF">` : m.attachments?.[0] ? `<img src="${esc(m.attachments[0].url)}" alt="">` : '';
    const text = m.content ? `<div class="confirm-text">${md(m.content.slice(0, 300))}</div>` : '';
    const ok = await confirmModal({ title: 'Delete Message', body: `${t('Are you sure you want to delete this message?')}${text || media ? `<div class="confirm-preview">${text}${media}</div>` : ''}`, submit: 'Delete', danger: true });
    if (!ok) return;
  }
  const r = await req('message:delete', { channelId: c.id, id: m.id });
  if (r.error) toast(r.error, 'error');
}

function react(c, m, emoji) {
  bumpKey = m.id + '|' + emoji;
  setTimeout(() => { if (bumpKey === m.id + '|' + emoji) bumpKey = null; }, 500);
  haptic('select');
  req('reaction:toggle', { channelId: c.id, id: m.id, emoji }).then((r) => r.error && toast(r.error, 'error'));
}

/** "45 sn", "5 dk", "2 sa": the wait of a slowed channel */
const slowText = (s) => (s % 3600 === 0 ? t('{n} h', { n: s / 3600 }) : s % 60 === 0 ? t('{n} min', { n: s / 60 }) : t('{n} sec', { n: s }));

export function showImage(url) {
  const el = h(`<div class="layer lightbox"><div class="backdrop dark"></div><div class="lb-inner"><img src="${esc(url)}"><a class="lb-open" href="${esc(url)}" target="_blank" rel="noopener" download="image">Open original</a></div></div>`);
  el.onclick = (e) => { if (!e.target.closest('a')) el.remove(); };
  const esc2 = (e) => { if (e.key === 'Escape') { el.remove(); document.removeEventListener('keydown', esc2, true); e.stopPropagation(); } };
  document.addEventListener('keydown', esc2, true);
  $('#layers').append(el);
}

// ---------------------------------------------------------------- bindings

function bindChat(c) {
  const main = $('#main');
  const box = $('#messages');
  const input = $('#composer-input');

  box._edges = () => {
    const w = S.win?.[c.id];
    const fromBottom = box.scrollHeight - box.scrollTop - box.clientHeight;
    box._stick = fromBottom < 60 && (!w || w.atEnd);
    const down = box.scrollTop >= (box._lastTop ?? 0);
    box._lastTop = box.scrollTop;
    if (box._shifting || box._jumping) return;
    // (well before an end, about a screen and a half: the next ones are there before they are needed)
    const near = Math.max(600, box.clientHeight * 1.5);
    const first = () => S.messages[c.id]?.find((m) => !m.pending);
    // (near both ends, as with a few tall messages: the way it is going decides)
    if (w && !w.atEnd && fromBottom < near && (down || box.scrollTop >= near)) return shiftWindow(c, WIN_STEP);
    if (box.scrollTop < near && (!down || box.scrollTop < 40)) {
      // older ones: from those already loaded, or from the server once the first loaded one is reached
      if (w && w.start > 0) shiftWindow(c, -WIN_STEP);
      else if (S.hasMore[c.id] && !S.loading[c.id] && first()) return loadMessages(c.id, first().id);
    }
    // the next 50 from the server while there are still some to read above: scrolling up never has to wait
    if (w && w.start < WIN_STEP * 2 && S.hasMore[c.id] && !S.loading[c.id] && first()) loadMessages(c.id, first().id, true);
  };
  box.addEventListener('scroll', box._edges);
  box.addEventListener('load', () => { if (box._stick) box.scrollTop = box.scrollHeight; }, true);
  // far back in the past (or reading a window that isn't the newest): a button back to today's messages
  const host = box.parentElement;
  host.classList.add('jt-host');
  host.querySelector('.jump-today')?.remove();
  host.insertAdjacentHTML('beforeend', `<button type="button" class="jump-today" hidden>${icon('chevronDown', 16)} ${esc(t("Go to today's messages"))}</button>`);
  const jt = host.querySelector('.jump-today');
  const showJt = () => {
    const w = S.win?.[c.id];
    jt.hidden = !(box.scrollHeight - box.scrollTop - box.clientHeight > box.clientHeight * 2 || (w && !w.atEnd));
  };
  box.addEventListener('scroll', showJt, { passive: true });
  jt.onclick = () => {
    // (while the newest are drawn in, the swap fires scroll events that look like scrolling up: they must not load
    // older ones again, so the edges are not looked at until it has settled at the bottom)
    clearTimeout(box._jumpT);
    box._jumping = true;
    S.jumpTo = null;
    if (S.win) delete S.win[c.id];
    box._stick = true;
    renderMessages({ scroll: 'bottom' });
    box.scrollTop = box.scrollHeight;
    jt.hidden = true;
    // (pictures and cards still filling in push it up: stay at the bottom a moment)
    for (const ms of [60, 250, 600]) setTimeout(() => { box.scrollTop = box.scrollHeight; }, ms);
    box._jumpT = setTimeout(() => { box._jumping = false; box._lastTop = box.scrollTop; box._stick = true; }, 700);
  };

  $('#chat-header').onclick = async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'members' && isMobile()) {
      renderSide();
      return toggleDrawer();
    }
    if (act === 'members') {
      S.showMembers = !S.showMembers;
      lsSet('accord.showMembers', S.showMembers);
      renderHeader();
      renderSide();
    }
    if (act === 'search-clear') return clearSearch();
    if (act === 'search') {
      if (activeSearch(c)) { if (!document.body.classList.contains('drawer-open')) toggleDrawer(); return; }
      S.search = { scope: isDMish(c) ? c.id : c.serverId, q: '', page: 0, sort: 'new', data: null };
      renderHeader();
      renderSide();
      toggleDrawer(true);
      return setTimeout(() => $('#hs-input')?.focus(), 300);
    }
    if (act === 'chatbg') return chatBgMenu(c);
    if (act === 'autotr') return toggleAuto(c);
    if (act === 'e2e') return import('./e2ee.js').then((m) => m.showChatSecurity(c));
    if (act === 'e2e-open') return import('./e2ee.js').then((m) => (S.e2ee?.state === 'locked' ? m.unlock() : S.e2ee?.state === 'none' ? m.setupPin() : null)).then(() => renderComposerTop());
    if (act === 'call') startCall(c.id);
    if (act === 'video') startCall(c.id, true);
    if (act === 'add-group') openGroupPicker(c.type === 'group' ? c.id : null, e.target.closest('[data-act]'), c.type === 'dm' ? [dmOther(c).id] : []);
    if (act === 'add-bot') openGroupBots(c.id);
    if (act === 'invite') openInvite(c.serverId);
    if (act === 'streak') openStreak(c.id);
    if (act === 'profile') showProfile(dmOther(c).id, e.target, 'bottom');
    if (act === 'topic') modal({ title: `#${c.name}`, body: `<div class="modal-text">${md(c.topic)}</div>`, submit: null, cancel: null });
    if (act === 'rename') import('./actions.js').then((m) => m.editGroup(c.id));
  };

  $('#side-panel').onclick = (e) => {
    if (activeSearch(c)) return searchPanelClick(e, c);
    if (e.target.closest('[data-act="full"]') && c.type === 'dm') return openFullProfile(dmOther(c).id);
    const m = e.target.closest('.member');
    if (m) showProfile(m.dataset.user, m, 'left');
    const g = e.target.closest('[data-guild]');
    if (g) navigate(g.dataset.guild);
  };
  $('#side-panel').oncontextmenu = (e) => {
    const m = e.target.closest('.member');
    if (m) userMenu(e, m.dataset.user, { server: !!c.serverId });
  };

  box.onclick = async (e) => {
    if (S.reportSel?.channelId === c.id) {
      const el = e.target.closest('.msg');
      const sm = el && findMsg(c.id, el.dataset.mid);
      if (sm) toggleReportSelection(sm);
      return;
    }
    // end-to-end encryption: the note at the start of a DM, and a message this device can't open yet
    const ea = e.target.closest('[data-act="e2e"], [data-act="e2e-open"]')?.dataset.act;
    if (ea === 'e2e') return import('./e2ee.js').then((m) => m.showChatSecurity(c));
    if (ea === 'e2e-open') return import('./e2ee.js').then((m) => (S.e2ee?.state === 'locked' ? m.unlock() : S.e2ee?.state === 'none' ? m.setupPin() : null)).then(() => { renderComposerTop(); renderHeader(); renderMessages(); });
    const u = e.target.closest('[data-user]');
    if (u && !e.target.closest('.msg-actions')) return showProfile(u.dataset.user, u, 'right');
    const claim = e.target.closest('[data-claim]');
    if (claim) { claim.disabled = true; return import('./subs.js').then((x) => x.claimGift(claim.dataset.claim)).finally(() => { claim.disabled = false; }); }
    const jump = e.target.closest('[data-jump]');
    if (jump) {
      const target = $(`.msg[data-mid="${jump.dataset.jump}"]`, box);
      if (target) { target.scrollIntoView({ block: 'center', behavior: 'smooth' }); target.classList.add('flash'); setTimeout(() => target.classList.remove('flash'), 1500); }
      else jumpToMessage(c.id, jump.dataset.jump);
      return;
    }
    const sp = e.target.closest('.spoiler');
    if (sp) return sp.classList.add('revealed');
    // a message that is one emoji and nothing else: clicking it starts Emoji Jump with that emoji as the jumper
    const jumbo = e.target.closest('.msg-content.jumbo');
    if (jumbo && e.target.closest('.ej, img.emoji')) {
      const items = jumbo.querySelectorAll('.ej, img.custom-emoji');
      const rest = jumbo.cloneNode(true);
      rest.querySelectorAll('.ej, img, .edited').forEach((n) => n.remove());
      const one = items[0];
      const src = one && (one.tagName === 'IMG' ? one.src : one.querySelector('img')?.src || emojiUrl(one.textContent));
      if (items.length === 1 && !rest.textContent.trim()) return import('./emojijump.js').then((x) => x.emojiJump(src));
    }
    const msgEl = e.target.closest('.msg');
    const m = msgEl && findMsg(c.id, msgEl.dataset.mid);
    if (e.target.closest('[data-comp]')) return onBotClick(e, c, m);
    const jt = e.target.closest('[data-jump-to]');
    if (jt) { const [cid, mid] = jt.dataset.jumpTo.split(':'); return jumpToMessage(cid, mid); }
    if (e.target.closest('[data-act="dismiss-eph"]') && m) { S.messages[c.id] = S.messages[c.id].filter((x) => x !== m); return renderMessages(); }
    const vnEl = e.target.closest('[data-vn]');
    if (vnEl && m?.voice) return vnEl.classList.contains('vn-oncebtn') ? openOnce(c, m, vnEl) : playVoice(c, m, vnEl);
    const att = e.target.closest('.attachment');
    if (att) {
      e.preventDefault();
      return showImage(att.dataset.gif ? gifSrc(att.dataset.gif) : att.dataset.src || m.attachments[+att.dataset.img].url);
    }
    if (m?.poll && e.target.closest('[data-poll]')) return onPollClick(e, c, m);
    const r = e.target.closest('[data-react]');
    if (r && m) return react(c, m, r.dataset.react);
    const actEl = e.target.closest('[data-act]');
    const act = actEl?.dataset.act;
    if (!act) return;
    if (act === 'edit-channel') return openChannelModal(c.id);
    if (act === 'join-call') return startCall(c.id);
    if (act === 'streak') return openStreak(c.id);
    if (act === 'use-freeze') return req('streak:freeze', { channelId: c.id }).then((r) => (r.error ? toast(t(r.error), 'error') : toast(t('Streak saved!'))));
    if (act === 'goto-channel') { const ch = S.channels[actEl.dataset.ch]; return ch ? navigate(ch.serverId, ch.id) : toast(t("You don't have access to that channel."), 'error'); }
    if (act === 'open-story') return import('./stories.js').then((m) => m.openStoryById(actEl.dataset.storyId));
    if (act === 'open-clip') return import('./app.js').then((m) => m.openClipsTab(actEl.dataset.clipId));
    if (act === 'open-tutorial') return import('./app.js').then((m) => m.openTutorials(actEl.dataset.clipId));
    if (act === 'invite-join') {
      const r2 = inviteCache.get(actEl.dataset.code);
      if (r2?.server && S.servers[r2.server.id]) return navigate(r2.server.id);
      return promptInvite(actEl.dataset.code);
    }
    if (act === 'addfriend') return friendAction('add', dmOther(c).id);
    if (act === 'accept') return friendAction('accept', dmOther(c).id);
    if (act === 'unfriend') return friendAction('remove', dmOther(c).id);
    if (act === 'block') return friendAction('block', dmOther(c).id);
    if (act === 'unblock') return friendAction('unblock', dmOther(c).id);
    if (act === 'edit-cancel') { S.editing = null; return renderMessages(); }
    if (act === 'edit-save') return saveEdit(c);
    if (!m) return;
    if (act === 'react') return emojiPicker(actEl, (em) => react(c, m, em), { side: 'left' });
    if (act === 'reply') {
      S.reply = { channelId: c.id, messageId: m.id };
      renderComposerTop();
      renderMessages();
      return input?.focus();
    }
    if (act === 'edit') return startEdit(m);
    if (act === 'delete') return deleteMessage(c, m, !e.shiftKey);
    if (act === 'more') return messageMenu(e, c, m);
    if (act === 'translate' || act === 'tr-toggle') return translateOne(c, m);
  };
  box.oncontextmenu = (e) => {
    if (S.reportSel) return e.preventDefault();
    if (e.target.closest('a[href]') || window.getSelection()?.toString()) return;
    const u = e.target.closest('[data-user]');
    if (u) return userMenu(e, u.dataset.user, { server: !!c.serverId });
    const msgEl = e.target.closest('.msg');
    const m = msgEl && findMsg(c.id, msgEl.dataset.mid);
    if (m && !m.pending) messageMenu(e, c, m);
  };
  box.addEventListener('input', (e) => {
    if (e.target.classList.contains('edit-input')) {
      editDraft = e.target.value;
      autosize(e.target);
    }
  });
  box.addEventListener('keydown', (e) => {
    if (!e.target.classList.contains('edit-input')) return;
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(c); }
    if (e.key === 'Escape') { e.stopPropagation(); S.editing = null; renderMessages(); input?.focus(); }
  });

  const form = $('#composer');
  form.onsubmit = (e) => e.preventDefault();
  form.onclick = async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    const rm = e.target.closest('[data-rm]');
    if (rm) { attachments.splice(+rm.dataset.rm, 1); return renderComposerTop(); }
    if (e.target.closest('[data-rm-video]')) { if (video) URL.revokeObjectURL(video.url); video = null; return renderComposerTop(); }
    if (act === 'send') { send(c); input?.focus(); return; }
    if (act === 'attach') { if (document.body.classList.contains('app-shell')) return composerSheet(form, e.target.closest('[data-act]')); addFiles(await pickFile('image/*,video/*', true)); }
    if (act === 'voice') return startVoice(c);
    if (act === 'gif') gifPicker(e.target.closest('[data-act]'), (g) => send(c, g));
    if (act === 'gift') import('./subs.js').then((x) => x.giftToChat(c));
    if (act === 'sticker') stickerPicker(e.target.closest('[data-act]'), async (st) => { // (a sticker goes out at once, as its own message)
      const replyTo = S.reply?.channelId === c.id ? S.reply.messageId : null;
      S.reply = null;
      renderComposerTop();
      $('#messages')._stick = true;
      const r = await req('message:send', { channelId: c.id, content: '', sticker: st, replyTo, nonce: Date.now().toString(36) + Math.random().toString(36).slice(2) });
      if (r.error) toast(t(r.error), 'error');
    });
    if (act === 'poll') openPollCreator(c);
    if (act === 'commission') import('./art.js').then((a) => a.openOfferEditor(null, null, c.id));
    if (act === 'emoji') emojiPicker(e.target.closest('[data-act]'), (em) => { insertAtCursor(input, em); }, { side: 'top', custom: 'text', stay: true });
    if (act === 'cancel-reply') { S.reply = null; renderComposerTop(); renderMessages(); }
    if (act === 'e2e-open') import('./e2ee.js').then((m) => (S.e2ee?.state === 'locked' ? m.unlock() : S.e2ee?.state === 'none' ? m.setupPin() : null)).then(() => { renderComposerTop(); renderHeader(); renderMessages(); });
    if (act === 'unblock') friendAction('unblock', dmOther(c).id);
    if (act === 'onboard') import('./serveronboard.js').then((m) => m.openOnboarding(c.serverId));
  };
  if (!input) return;
  input.addEventListener('input', () => {
    autosize(input);
    syncSendButton();
    const has = !!input.value.trim();
    if (has && Date.now() - lastTypingSent > 4000) {
      lastTypingSent = Date.now();
      req('typing', { channelId: c.id });
    } else if (!has && lastTypingSent) {
      lastTypingSent = 0;
      req('typing', { channelId: c.id, stop: true });
    }
  });
  syncSendButton();
  // who can be mentioned in this chat: the server's members, or the other people in the DM / group
  const mentionable = (allRoles = false) => { // (allRoles: a command's role option lists every role; it doesn't ping)
    const ids = c.serverId ? S.servers[c.serverId]?.members || [] : c.recipients || [];
    const people = ids.filter((id) => id !== S.me.id).map(user).filter((u) => u && u.username && !/^(deleted|deactivated)_user/.test(u.username))
      .map((u) => ({ username: u.username, name: uname(u), html: avatar(u, 24) }));
    // roles: the ones anyone may tag, or all of them for people allowed to use @everyone
    const s = S.servers[c.serverId];
    const roles = (s?.roles || []).filter((r) => allRoles || r.mentionable || canIn(c, 'mentionEveryone'))
      .map((r) => ({ username: r.name, name: '@' + r.name, html: `<span class="ac-role-dot" style="background:${esc(r.color || '#99aab5')}"></span>`, role: true, roleLabel: t('Role') }));
    return [...roles, ...people];
  };
  // channels that can be pointed to with "#": the ones this person can see in this server (a name with a space
  // in it cannot be written as one word, so voice channels like "Genel Sohbet" are left out)
  // (and ReTidl's own pages, like #destekçi and #davet, in every chat: markdown.js)
  const linkable = () => [...(S.servers[c.serverId]?.channels || []).map((id) => S.channels[id])
    .filter((x) => x && !/\s/.test(x.name))
    .map((x) => ({ name: x.name, type: x.type, html: icon(x.type === 'voice' ? 'speaker' : x.type === 'forum' ? 'forum' : 'hash', 20) })),
  ...appLinkWords().map((a) => ({ name: a.word, html: icon(a.icon, 20), hint: a.label }))];
  const ac = attachAutocomplete(input, form, {
    commands: () => commandsFor(c), commandHTML: commandRowHTML, onCommand: pickCommand,
    emojis: myEmojis,
    people: mentionable, peopleTitle: t(c.serverId ? 'Members' : 'People').toLocaleUpperCase(CAPS),
    channels: linkable, channelsTitle: t('Channels').toLocaleUpperCase(CAPS),
  });
  input.addEventListener('keydown', (e) => {
    if (ac.handleKey(e)) return; // emoji suggestions take arrows/enter/tab/esc while open
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send(c);
    } else if (e.key === 'ArrowUp' && !input.value) {
      const mine = [...(S.messages[c.id] || [])].reverse().find((m) => m.authorId === S.me.id && m.type === 'default' && !m.pending && !m.gif && !m.poll);
      if (mine) { e.preventDefault(); startEdit(mine); }
    } else if (e.key === 'Escape' && S.reply) {
      e.stopPropagation();
      S.reply = null;
      renderComposerTop();
      renderMessages();
    }
  });
  input.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); addFiles(files); }
  });
  const col = $('#chat-col');
  col.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); col.classList.add('dropping'); } });
  col.addEventListener('dragleave', (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('dropping'); });
  col.addEventListener('drop', (e) => { e.preventDefault(); col.classList.remove('dropping'); addFiles([...e.dataTransfer.files]); });
}

function insertAtCursor(input, text) {
  if (!input) return;
  const s = input.selectionStart ?? input.value.length;
  input.value = input.value.slice(0, s) + text + input.value.slice(input.selectionEnd ?? s);
  input.selectionStart = input.selectionEnd = s + text.length;
  input.focus();
  autosize(input);
}

/** can this message be translated here: the server can (not encrypted), or this device can (encrypted) */
const canTranslate = (m) => m.authorId !== S.me.id && (m.type || 'default') === 'default' && !!m.content?.trim() && (m.e2e ? m.e2eOk && trDeviceOn() : trServerOn());

function messageMenu(e, c, m) {
  e.preventDefault();
  const mine = m.authorId === S.me.id;
  const canDelete = mine || can(S.servers[c.serverId], 'manageMessages');
  // the reactions you use most first, then the usual ones; + opens every emoji (custom ones too). On a phone this
  // menu (a long press) is the only way to react, so it used to allow just these six.
  const quick = [...new Set([...(prefs.emojiRecent || []).filter((x) => !x.startsWith('<:')).slice(0, 3), '👍', '❤️', '😂', '😮', '😢', '🔥'])].slice(0, 6);
  const msgEl = e.target.closest?.('.msg') || document.querySelector(`.msg[data-mid="${CSS.escape(m.id)}"]`);
  menu(e.clientX, e.clientY, [
    { html: `<div class="quick-reacts">${quick.map((q) => `<button data-q="${esc(q)}">${emojiImg(q)}</button>`).join('')}<button class="qr-more" data-q-more aria-label="${esc(t('More reactions'))}" data-tip="${esc(t('More reactions'))}">${icon('addCircle', 20)}</button></div>`, bind: (n) => (n.onclick = (ev) => {
      const q = ev.target.closest('[data-q]');
      if (q) { react(c, m, q.dataset.q); n.closest('.ctx-menu').remove(); }
      if (ev.target.closest('[data-q-more]')) { n.closest('.ctx-menu').remove(); emojiPicker(msgEl || document.body, (em) => react(c, m, em), { side: 'top' }); }
    }) },
    'sep',
    m.type === 'default' && { label: 'Reply', icon: 'reply', action: () => { S.reply = { channelId: c.id, messageId: m.id }; renderComposerTop(); renderMessages(); $('#composer-input')?.focus(); } },
    mine && m.type === 'default' && !m.gif && !m.poll && { label: 'Edit Message', icon: 'edit', action: () => startEdit(m) },
    m.content && { label: 'Copy Text', icon: 'copy', action: () => copy(m.content) },
    canTranslate(m) && { label: t('Translate'), icon: 'translate', action: () => translateOne(c, m) },
    { label: 'Mark Unread', action: () => { const list = S.messages[c.id]; const i = list.indexOf(m); S.lastRead[c.id] = i > 0 ? list[i - 1].id : '0'; renderSidebar(); renderRail(); } },
    canDelete && { label: 'Delete Message', danger: true, icon: 'trash', action: () => deleteMessage(c, m) },
    !mine && m.type === 'default' && { label: 'Report Message', danger: true, icon: 'flag', action: () => startMessageReport(c.id, m.id) },
    'sep',
    { label: 'Copy Message ID', icon: 'copy', action: () => copy(m.id) },
  ].filter(Boolean));
}

// ---------------------------------------------------------------- typing & socket events

export function renderTyping() {
  const el = $('#typing');
  const cid = S.view.channel;
  if (!el) return;
  const ids = Object.keys(S.typing[cid] || {});
  if (!ids.length) return (el.innerHTML = '');
  const names = ids.map((id) => `<b>${nameHTML(user(id))}</b>`);
  const text = names.length === 1 ? t('{name} is typing…', { name: names[0] }) : names.length <= 3 ? t('{names} and {last} are typing…', { names: names.slice(0, -1).join(', '), last: names.at(-1) }) : t('Several people are typing…');
  el.innerHTML = `<span class="typing-dots"><i></i><i></i><i></i></span><span>${text}</span>`;
}

export function onTyping({ channelId, userId, stop }) {
  const t = (S.typing[channelId] ||= {});
  clearTimeout(t[userId]);
  if (stop) { // they emptied the text bar
    delete t[userId];
    if (S.view.channel === channelId) renderTyping();
    return;
  }
  t[userId] = setTimeout(() => {
    delete t[userId];
    if (S.view.channel === channelId) renderTyping();
  }, 7000);
  if (S.view.channel === channelId) renderTyping();
}

export function onMessageEvent(kind, m) {
  const cid = m.channelId;
  const c = S.channels[cid];
  if (!c) return;
  // a bot opened a channel for me (a ticket): straight into it
  if (kind === 'create' && m.ephemeral && m.open) {
    const go = (n = 0) => { const to = S.channels[m.open]; if (to) navigate(to.serverId || '@me', to.id); else if (n < 20) setTimeout(() => go(n + 1), 150); };
    setTimeout(go, 50);
  }
  const list = S.messages[cid];
  const viewing = S.view.channel === cid;

  if (kind === 'create') {
    if (list) {
      const i = m.nonce ? list.findIndex((x) => x.pending && x.nonce === m.nonce) : -1;
      if (i >= 0) {
        if (fresh.has(list[i].id)) markFresh(m.id, fresh.get(list[i].id)); // keep the pending message's animation going
        list[i] = m;
      } else if (!list.some((x) => x.id === m.id)) {
        list.push(m);
        markFresh(m.id);
      }
    }
    c.lastMessageId = m.id;
    if (isDMish(c) && !m.pending) S.previews[cid] = previewOf(m);
    const t = S.typing[cid];
    if (t?.[m.authorId]) { clearTimeout(t[m.authorId]); delete t[m.authorId]; if (viewing) renderTyping(); }
    if (isDMish(c)) S.hiddenDMs.delete(cid);

    if (m.authorId === S.me.id) markRead(cid);
    else if (viewing && document.hasFocus()) markRead(cid);
    else {
      const important = isDMish(c) || mentionsMe(m);
      if (important && (m.type === 'default' || m.type === 'profile_like' || m.type === 'story_mention' || m.type === 'bio_mention')) {
        S.unreadCount[cid] = (S.unreadCount[cid] || 0) + 1;
        notify(c, m);
      }
    }
    refreshLists();
  } else if (kind === 'update') {
    if (list) {
      const i = list.findIndex((x) => x.id === m.id);
      if (i >= 0) list[i] = m;
    }
    if (S.previews[cid]?.id === m.id) S.previews[cid] = previewOf(m);
  } else if (kind === 'delete') {
    const el = viewing && document.querySelector(`.msg[data-mid="${m.id}"]`);
    if (el && !deleting.has(m.id)) {
      deleting.add(m.id);
      // let the message collapse out before re-rendering
      el.style.height = el.offsetHeight + 'px';
      el.classList.add('msg-out');
      setTimeout(() => onMessageEvent('delete', m), 220);
      return;
    }
    if (list) S.messages[cid] = list.filter((x) => x.id !== m.id);
    deleting.delete(m.id);
    if (S.previews[cid]?.id === m.id) { const last = S.messages[cid]?.at(-1); if (last) S.previews[cid] = previewOf(last); else delete S.previews[cid]; refreshLists(); }
    if (S.reply?.messageId === m.id) { S.reply = null; renderComposerTop(); }
    if (S.editing === m.id) S.editing = null;
  }
  if (viewing) renderMessages();
}

function refreshLists() {
  renderRail();
  renderSidebar();
  updateTitle();
}

// Notification icons are shown as-is (square), so cut the avatar into a circle ourselves.
const roundIcons = new Map();
function roundIcon(url) {
  if (!roundIcons.has(url)) {
    roundIcons.set(url, new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const n = 128;
          const cv = document.createElement('canvas');
          cv.width = cv.height = n;
          const g = cv.getContext('2d');
          g.beginPath();
          g.arc(n / 2, n / 2, n / 2, 0, Math.PI * 2);
          g.clip();
          const k = Math.max(n / img.width, n / img.height); // cover
          g.drawImage(img, (n - img.width * k) / 2, (n - img.height * k) / 2, img.width * k, img.height * k);
          resolve(cv.toDataURL('image/png'));
        } catch { resolve(url); }
      };
      img.onerror = () => resolve(url);
      img.src = url;
    }));
  }
  return roundIcons.get(url);
}

async function notify(c, m) {
  if (S.me.status === 'dnd') return;
  { const v = S.me.chatMute?.[c.id]?.messages; if (v === -1 || v > Date.now()) return; } // (this chat's messages are muted)
  sfx('message');
  if (!prefs.notifications || !('Notification' in window) || Notification.permission !== 'granted') return;
  if (document.hasFocus()) return;
  const u = user(m.authorId);
  const title = c.type === 'dm' ? uname(u) : c.type === 'group' ? `${uname(u)} (${channelTitle(c)})` : `${uname(u)} (#${c.name}, ${S.servers[c.serverId]?.name})`;
  try {
    const icon = await roundIcon(new URL(avatarUrl(u), location.origin).href);
    const xmasBadge = document.documentElement.classList.contains('xmas') ? { badge: '/img/xmas-logo-clear-180.png' } : {};
    const n = new Notification(title, { ...xmasBadge, body: m.type === 'bio_mention' ? t('Tagged you in their bio') : m.type === 'story_mention' ? t('Mentioned you in their story') : m.type === 'profile_like' ? t('Liked your profile') : plainEmoji(m.content) || (m.gift ? t('Sent a gift') : '') || (m.sticker ? t('Sent a sticker') : '') || (m.poll ? t('Poll: {q}', { q: m.poll.question }) : t(m.gif ? 'Sent a GIF' : 'Sent an image')), icon, silent: true, tag: c.id });
    n.onclick = () => {
      window.focus();
      window.accordNative?.focus?.();
      navigate(c.serverId || '@me', c.id);
      n.close();
    };
  } catch {}
}

// ---------------------------------------------------------------- videos in chats (server/chatvideo.js)
/** the video goes up as the body of one request; answers { videoId } or { error } */
function uploadVideo(file, onProgress) {
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/chat/video');
    x.setRequestHeader('Authorization', 'Bearer ' + lsGet('accord.token', ''));
    x.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => { let j = null; try { j = JSON.parse(x.responseText); } catch { /* not JSON */ } resolve(j?.videoId ? j : { error: j?.error || 'Could not send.' }); };
    x.onerror = () => resolve({ error: 'Could not send.' });
    x.send(file);
  });
}
/** a message's video: being sent (with how far), being prepared, could not be, or the player */
function videoHTML(m) {
  const v = m.video;
  if (!v) return '';
  if (v.local) return `<div class="chat-video cv-wait"><video src="${esc(v.local)}" muted playsinline preload="metadata"></video><div class="cv-over"><span class="cv-spin"></span><b>${esc(t('Sending video…'))}</b><span class="cv-bar"><i style="width:${Math.round((v.sending || 0) * 100)}%"></i></span></div></div>`;
  const stale = v.processing && Date.now() - m.ts > 30 * 60e3; // (the server restarted while converting it)
  if (v.failed || stale) return `<div class="chat-video cv-failed">🎬 ${esc(t(v.failed || "We couldn't convert that video."))}</div>`;
  if (v.processing) return `<div class="chat-video cv-wait cv-prep"><div class="cv-over"><span class="cv-spin"></span><b>${esc(t('Preparing video…'))}</b></div></div>`;
  const scale = Math.min(1, 400 / (v.w || 400), 320 / (v.h || 320));
  const w = Math.round((v.w || 400) * scale), hh = Math.round((v.h || 320) * scale);
  return `<div class="chat-video"><video src="${esc(v.url)}" poster="${esc(v.poster || '')}" width="${w}" height="${hh}" controls playsinline preload="none"></video></div>`;
}

// ---------------------------------------------------------------- voice messages (voicenote.js, server/voicenotes.js)
// The mic in the composer: recording (a red dot, the time, live bars) → listening to it before sending (play, the
// bars, listen once or not, delete) → send. The bar sits over the composer while it's open.
let vrec = null; // { c, rec, state: 'rec' | 'preview' | 'sending', blob, url, duration, wave, once, audio, live: [] }
function vnBar() {
  if (!vrec || S.view.channel !== vrec.c.id) return null;
  let el = $('#vn-bar');
  if (!el) {
    const box = $('#composer .composer-box');
    if (!box) return null;
    el = h('<div id="vn-bar" class="vn-rec"></div>');
    box.before(el);
    el.addEventListener('click', onVoiceBar);
    el.addEventListener('change', (e) => { if (e.target.matches('[data-vr-once]') && vrec) vrec.once = e.target.checked; });
  }
  return el;
}
function drawVoice() {
  if (!vrec) return;
  const el = vnBar();
  if (!el) return cancelVoice(); // (left this chat)
  if (vrec.state === 'rec') {
    el.className = 'vn-rec recording';
    el.innerHTML = `<span class="vn-dot"></span><span class="vn-timer">${mmss(vrec.sec || 0)}</span><div class="vn-live">${(vrec.live || []).map((v) => `<i style="--h:${Math.max(1, Math.round(v * 9))}"></i>`).join('')}</div>
      <button type="button" class="vn-x" data-vr="cancel" data-tip="${esc(t('Delete'))}">${icon('trash', 20)}</button>
      <button type="button" class="btn btn-brand btn-sm vn-stop" data-vr="stop"><span class="vn-sq"></span>${esc(t('Stop'))}</button>`;
  } else if (vrec.state === 'preview') {
    el.className = 'vn-rec preview';
    el.innerHTML = `<button type="button" class="vn-play" data-vr="play">${icon(vrec.audio && !vrec.audio.paused ? 'pause' : 'play', 22)}</button><div class="vn-wave">${barsHTML(vrec.wave)}</div><span class="vn-time">${mmss(vrec.duration)}</span>
      <label class="vn-oncebox" data-tip="${esc(t('They can listen to it only once.'))}"><input type="checkbox" data-vr-once ${vrec.once ? 'checked' : ''}><b class="vn-one">1</b><span>${esc(t('Listen once'))}</span></label>
      <button type="button" class="vn-x" data-vr="cancel" data-tip="${esc(t('Delete'))}">${icon('trash', 20)}</button>
      <button type="button" class="btn btn-brand btn-sm" data-vr="send">${icon('send', 16)} ${esc(t('Send'))}</button>`;
  } else {
    el.className = 'vn-rec sending';
    el.innerHTML = `<span class="cv-spin vn-spin"></span><span>${esc(t('Sending voice message…'))}</span>`;
  }
}
async function startVoice(c) {
  if (vrec) return;
  vrec = { c, state: 'rec', once: false, live: [], sec: 0 };
  drawVoice();
  try {
    vrec.rec = await record((v, sec) => {
      if (!vrec || vrec.state !== 'rec') return;
      vrec.sec = sec;
      vrec.live.push(v);
      if (vrec.live.length > 60) vrec.live.shift();
      const el = vnBar();
      if (!el) return cancelVoice();
      const timer = el.querySelector('.vn-timer');
      if (timer) timer.textContent = mmss(sec);
      const live = el.querySelector('.vn-live');
      if (live) { live.insertAdjacentHTML('beforeend', `<i style="--h:${Math.max(1, Math.round(v * 9))}"></i>`); while (live.children.length > 60) live.firstChild.remove(); }
    }, () => stopVoice());
  } catch {
    vrec = null;
    $('#vn-bar')?.remove();
    return toast(t('Allow the microphone to record a voice message.'), 'error');
  }
}
async function stopVoice() {
  if (vrec?.state !== 'rec' || !vrec.rec) return;
  const r = await vrec.rec.stop();
  if (!vrec) return;
  if (r.duration < 0.7) { toast(t('That recording is too short.'), 'error'); return cancelVoice(); }
  Object.assign(vrec, { state: 'preview', blob: r.blob, url: URL.createObjectURL(r.blob), duration: Math.min(r.duration, 180), wave: r.wave });
  drawVoice();
}
function cancelVoice() {
  if (!vrec) return;
  vrec.rec?.cancel?.();
  vrec.audio?.pause();
  if (vrec.url) URL.revokeObjectURL(vrec.url);
  vrec = null;
  $('#vn-bar')?.remove();
}
async function onVoiceBar(e) {
  const b = e.target.closest('[data-vr]');
  if (!b || !vrec) return;
  const k = b.dataset.vr;
  if (k === 'cancel') return cancelVoice();
  if (k === 'stop') return stopVoice();
  if (k === 'play') {
    // listening to it before sending (from this computer: nothing has gone anywhere yet)
    if (!vrec.audio) {
      vrec.audio = new Audio(vrec.url);
      vrec.audio.ontimeupdate = () => { const el = $('#vn-bar'); if (el && vrec?.audio) { el.style.setProperty('--p', String(Math.min(1, vrec.audio.currentTime / (vrec.duration || 1)))); markBars(el, vrec.audio.currentTime / (vrec.duration || 1)); const tm = el.querySelector('.vn-time'); if (tm) tm.textContent = mmss(vrec.audio.currentTime); } };
      vrec.audio.onended = () => { const el = $('#vn-bar'); el?.style.setProperty('--p', '0'); drawVoice(); };
    }
    if (vrec.audio.paused) vrec.audio.play(); else vrec.audio.pause();
    return drawVoice();
  }
  if (k === 'send') {
    const v = vrec, c = v.c;
    v.audio?.pause();
    v.state = 'sending';
    drawVoice();
    const up = await uploadVoiceNote(v.blob);
    if (up.error) { toast(t(up.error), 'error'); if (vrec === v) { v.state = 'preview'; drawVoice(); } return; }
    const replyTo = S.reply?.channelId === c.id ? S.reply.messageId : null;
    const r = await req('message:send', { channelId: c.id, content: '', voice: { id: up.voiceId, once: v.once, wave: v.wave }, replyTo, nonce: Date.now().toString(36) + 'v' });
    if (r.error) { toast(t(r.error), 'error'); if (vrec === v) { v.state = 'preview'; drawVoice(); } return; }
    if (replyTo) { S.reply = null; renderComposerTop(); }
    if (vrec === v) cancelVoice();
    if (up.left !== undefined && up.left <= 3) toast(t('{n} voice messages left this week.', { n: up.left }));
  }
}
// (a listen-once message finished: drawn again as "opened")
addEventListener('accord:voice-done', () => renderMessages());
