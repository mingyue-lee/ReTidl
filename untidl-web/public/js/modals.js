import { plainEmoji } from './markdown.js';
import { S, persistView, user, uname, channelTitle, friendsList, serverChannels, sortedDMs, isDMish, nameHTML, tickHTML } from './state.js';
import { req } from './net.js';
import { $, $$, h, esc, avatar, readImage, pickFile, toast, copy, initials } from './util.js';
import { icon } from './icons.js';
import { modal, popout, closePopout, confirmModal, emojiPicker } from './ui.js';
import { replaceShortcodes } from './emoji.js';
import { navigate, dmIcon } from './app.js';
import { openDM } from './actions.js';
import { t, LANG } from './i18n.js';

const inviteUrl = (code) => `${location.origin}/invite/${code}`;

// ---------------------------------------------------------------- servers

export function openAddServer() {
  const m = modal({
    title: 'Create Your Server',
    desc: 'Your server is where you and your friends hang out. Make yours and start talking.',
    cls: 'modal-center',
    footer: false,
    body: `
      <button type="button" class="option-card" data-opt="create">${icon('addCircle', 40, 'opt-icon')}<span>Create My Own</span>${icon('chevronRight', 24)}</button>
      <button type="button" class="option-card" data-opt="discord">${icon('download', 40, 'opt-icon')}<span>${t('Migrate server from Discord')}</span>${icon('chevronRight', 24)}</button>
      <div class="modal-alt"><h3>Have an invite already?</h3><button type="button" class="btn btn-grey btn-block" data-opt="join">Join a Server</button>
        <button type="button" class="btn btn-grey btn-block qr-scan-btn" data-opt="scan">${icon('qr', 16)} ${t('Scan a QR Code')}</button></div>`,
  });
  m.el.onclick = (e) => {
    const opt = e.target.closest('[data-opt]')?.dataset.opt;
    if (!opt) return;
    m.close();
    if (opt === 'scan') return scanInvite();
    if (opt === 'discord') return openDiscordMigrate();
    opt === 'create' ? openCreateServer() : openJoinServer();
  };
}

// Copies a Discord server's channels, categories and roles into a new ReTidl server (server/discord.js).
// The Discord part happens in the browser: the user adds our bot to their server there, and we get told when it's done.
function openDiscordMigrate() {
  const li = (ic, text) => `<li>${icon(ic, 18)}<span>${text}</span></li>`;
  modal({
    title: 'Migrate server from Discord',
    desc: t('Bring your Discord server over: ReTidl builds the same server here for you.'),
    cls: 'modal-center discord-migrate',
    back: 'Back',
    onBack: openAddServer,
    submit: 'Continue on Discord',
    cancel: null,
    body: `
      <ul class="dm-list">
        ${li('check', t('Copied: server name and icon, categories, channels, roles and channel rules.'))}
        ${li('close', t('Not copied: messages, members, emoji and bans. Your friends join with the invite link.'))}
      </ul>
      <label class="check-row"><input type="checkbox" name="lock" checked><span>${t('Post "This server has migrated to ReTidl" with the invite link on Discord, and turn off writing in every channel there')}</span></label>
      <div class="field-hint">${t('Discord opens in your browser. Pick your server and allow the ReTidl bot; it needs the Administrator permission to read every channel, and it leaves your server when it is done.')}</div>`,
    onSubmit: async (f) => {
      const r = await req('discord:start', { lock: f.lock.checked, lang: LANG });
      if (r.error) return r;
      window.open(r.url, '_blank', 'noopener');
      toast(t('Finish on Discord in your browser. Your new server appears here when it is done.'));
    },
  });
}

function openCreateServer() {
  let icon64 = null;
  modal({
    title: 'Customize Your Server',
    desc: "Give your new server a personality with a name and an icon. You can always change it later.",
    cls: 'modal-center',
    back: 'Back',
    onBack: openAddServer,
    submit: 'Create',
    cancel: null,
    body: `
      <div class="upload-circle" data-act="icon"><div class="upload-inner">${icon('image', 24)}<span>UPLOAD</span></div><span class="upload-plus">${icon('plus', 16)}</span></div>
      <label class="field-label">Server Name</label>
      <input class="input" name="name" maxlength="100" required value="${esc(uname(S.me))}'s server">
      <div class="field-hint">By creating a server, you agree to be excellent to each other.</div>`,
    onOpen: (f) => {
      $('[data-act=icon]', f).onclick = async () => {
        const [file] = await pickFile('image/*', false, { aspect: 1, title: 'Crop Server Icon' });
        if (!file) return;
        icon64 = (await readImage(file, 256, { square: true })).url;
        $('[data-act=icon]', f).innerHTML = `<img src="${icon64}">`;
      };
    },
    onSubmit: async (f) => {
      const r = await req('server:create', { name: f.name.value, icon: icon64 });
      if (r.error) return r;
      navigate(r.serverId, r.channelId);
    },
  });
}

export function openJoinServer(code = '') {
  modal({
    title: 'Join a Server',
    desc: 'Enter an invite below to join an existing server',
    cls: 'modal-center',
    submit: 'Join Server',
    back: 'Back',
    onBack: openAddServer,
    cancel: null,
    body: `
      <label class="field-label">Invite Link <span class="req">*</span></label>
      <input class="input" name="code" required value="${esc(code)}" placeholder="${esc(inviteUrl('hTKzmak'))}">
      <button type="button" class="btn btn-grey btn-sm qr-scan-btn" data-scan>${icon('qr', 16)} ${t('Scan a QR Code')}</button>
      <h4 class="field-label mt">Invites should look like</h4>
      <div class="field-hint">hTKzmak<br>${esc(inviteUrl('hTKzmak'))}</div>`,
    onOpen: (f, api) => {
      f.querySelector('[data-scan]').onclick = () => {
        api.close();
        scanInvite();
      };
    },
    onSubmit: async (f) => {
      const r = await req('server:join', { code: f.code.value });
      if (r.error) return joinRefused(r, f.code.value);
      navigate(r.serverId, r.channelId);
    },
  });
}

export async function promptInvite(code) {
  const r = await req('invite:resolve', { code });
  if (r.error) return toast('That invite is invalid or has expired.', 'error');
  if (r.member) return navigate(r.server.id);
  const s = r.server;
  modal({
    cls: 'modal-center invite-accept',
    submit: 'Accept Invite',
    cancel: null,
    body: `<div class="ia-icon">${s.icon ? `<img src="${esc(s.icon)}">` : esc(initials(s.name))}</div>
      <p class="ia-sub">You've been invited to join</p><h2>${esc(s.name)}</h2>
      <div class="ie-sub center"><span class="dot green"></span>${s.onlineCount} Online <span class="dot"></span>${s.memberCount} Members</div>`,
    onSubmit: async () => {
      const j = await req('server:join', { code });
      if (j.error) return joinRefused(j, code);
      navigate(j.serverId, j.channelId);
    },
  });
}

/**
 * The server said no. If the reason is a ban that can be appealed, or a whitelist, the join box gives way to a
 * box for writing to the people who run the server (moderators for an appeal, managers for a whitelist message).
 * Anything else stays as an error in the join box.
 */
function joinRefused(r, code) {
  const appeal = r.appeal === 'open';
  if (!appeal && r.request !== 'open') return r;
  setTimeout(() => modal({
    title: appeal ? 'Appeal Your Ban' : 'Message the Server',
    desc: esc(t(r.error)) + ' ' + esc(t(appeal
      ? 'You can ask the moderators to look at your ban again. You get one appeal, so explain yourself well.'
      : 'You can leave one message for the people who run this server. They see your username and can add you to the whitelist. They cannot reply here.')),
    submit: appeal ? 'Send Appeal' : 'Send Message',
    body: `<textarea class="input" name="text" rows="5" maxlength="${appeal ? 1000 : 500}" required placeholder="${esc(t(appeal ? 'What happened, and why should the ban be lifted?' : 'Who are you, and who invited you?'))}"></textarea>`,
    onSubmit: async (f) => {
      const x = await req(appeal ? 'server:appeal' : 'server:request', { code, text: f.text.value });
      if (x.error) return x;
      toast(appeal ? 'Your appeal was sent to the moderators.' : 'Your message was sent to the server.');
    },
  }), 140);
}

export async function openInvite(serverId) {
  const s = S.servers[serverId];
  if (!s) return;
  const r = await req('server:invite', { serverId });
  if (r.error) return toast(r.error, 'error');
  const url = inviteUrl(r.code);
  const friends = friendsList().filter((u) => !s.members.includes(u.id));
  const sent = new Set();
  const m = modal({
    title: `Invite friends to ${s.name}`,
    cls: 'invite-modal',
    footer: false,
    body: `
      ${friends.length ? `<input class="input search" placeholder="Search for friends" data-q>
      <div class="invite-list">${friends.map((u) => `<div class="invite-row" data-user="${u.id}" data-name="${esc(uname(u).toLowerCase())}${tickHTML(u).toLowerCase()} ${esc(u.username)}">${avatar(u, 32)}<span data-nt>${esc(uname(u))}${tickHTML(u)}</span><small data-nt>${esc(u.username)}</small><button type="button" class="btn btn-green-outline btn-sm" data-invite="${u.id}">Invite</button></div>`).join('')}</div>` : ''}
      <label class="field-label">Or, send a server invite link to a friend</label>
      <div class="copy-box"><input class="input" readonly value="${esc(url)}"><button type="button" class="btn btn-brand btn-sm" data-copy>Copy</button><button type="button" class="btn btn-grey btn-sm" data-qr data-tip="${t('QR Code')}">${icon('qr', 16)}</button></div>
      <div class="field-hint">Invite links never expire.</div>`,
  });
  m.el.oninput = (e) => {
    if (!e.target.matches('[data-q]')) return;
    const q = e.target.value.toLowerCase();
    $$('.invite-row', m.el).forEach((r) => (r.hidden = !r.dataset.name.includes(q)));
  };
  m.el.onclick = async (e) => {
    if (e.target.closest('[data-qr]')) return import('./qr.js').then((q) => q.showInviteQR(url, t('Scan to join {name}', { name: s.name })));
    if (e.target.closest('[data-copy]')) {
      copy(url);
      const b = e.target.closest('[data-copy]');
      b.textContent = 'Copied';
      b.classList.add('btn-green');
      setTimeout(() => { b.textContent = 'Copy'; b.classList.remove('btn-green'); }, 1500);
    }
    const inv = e.target.closest('[data-invite]');
    if (inv && !sent.has(inv.dataset.invite)) {
      sent.add(inv.dataset.invite);
      inv.textContent = 'Sent';
      inv.disabled = true;
      const d = await req('dm:open', { userId: inv.dataset.invite });
      if (!d.error) req('message:send', { channelId: d.channelId, content: url, nonce: String(Math.random()) });
    }
  };
}

export function openServerSettings(serverId, section) {
  return import('./serversettings.js').then((m) => m.openServerSettings(serverId, section));
}

export function openCreateChannel(serverId, categoryId = null) {
  const s = S.servers[serverId];
  const cat = s.categories.find((c) => c.id === categoryId);
  modal({
    title: 'Create Channel',
    desc: cat ? `in ${esc(cat.name)}` : '',
    submit: 'Create Channel',
    body: `
      <label class="field-label">Channel Type</label>
      <label class="radio-card"><input type="radio" name="type" value="text" checked>${icon('hash', 24)}<div><b>Text</b><small>Send messages, images, GIFs, emoji, opinions, and puns</small></div><span class="radio"></span></label>
      <label class="radio-card"><input type="radio" name="type" value="voice">${icon('speaker', 24)}<div><b>Voice</b><small>Hang out together with voice, video, and screen share</small></div><span class="radio"></span></label>
      <label class="radio-card"><input type="radio" name="type" value="forum">${icon('forum', 24)}<div><b>${t('Forum')}</b><small>${t('Posts like on Reddit: up and down votes, flairs, and comments in threads')}</small></div><span class="radio"></span></label>
      <label class="toggle-row study-toggle" hidden><div><div class="tr-label">${icon('book', 16)} ${t('Study Mode')}</div><div class="tr-desc">${t('A shared Pomodoro timer for everyone in the room, with optional auto-mute during study time.')}</div></div><input type="checkbox" name="study"><span class="switch"></span></label>
      <label class="toggle-row talk-toggle" hidden><div><div class="tr-label">${icon('mic', 16)} ${t('Talk-only')}</div><div class="tr-desc">${t("Nobody can mute or deafen themselves here, and anyone whose mic picks up nothing for a minute is taken out. Moderators can still mute.")}</div></div><input type="checkbox" name="talk"><span class="switch"></span></label>
      <label class="field-label">Channel Name</label>
      <div class="input-prefix"><span data-prefix>${icon('hash', 16)}</span><input class="input" name="name" maxlength="100" placeholder="new-channel" required>${EMOJI_BTN}</div>
      <label class="field-label">Category</label>
      <select class="input" name="cat"><option value="">No category</option>${s.categories.map((c) => `<option value="${c.id}" ${c.id === categoryId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`,
    onOpen: (f) => {
      f.addEventListener('change', (e) => {
        if (e.target.name === 'type') {
          $('[data-prefix]', f).innerHTML = icon(e.target.value === 'voice' ? 'speaker' : e.target.value === 'forum' ? 'forum' : 'hash', 16);
          $('.study-toggle', f).hidden = e.target.value !== 'voice';
          $('.talk-toggle', f).hidden = e.target.value !== 'voice';
        }
      });
      bindNameEmoji(f);
      f.name.addEventListener('input', () => {
        if (f.type.value === 'text' || f.type.value === 'forum') {
          const p = f.name.selectionStart;
          f.name.value = f.name.value.toLowerCase().replace(/\s/g, '-');
          f.name.selectionStart = f.name.selectionEnd = p;
        }
      });
    },
    onSubmit: async (f) => {
      const r = await req('channel:create', { serverId, name: replaceShortcodes(f.name.value), type: f.type.value, categoryId: f.cat.value || null, study: f.type.value === 'voice' && f.study.checked, talk: f.type.value === 'voice' && f.talk.checked });
      if (r.error) return r;
      // a closed category shows only the open channel: open it, or the other channels in it look deleted
      if (f.cat.value && S.collapsed.delete(f.cat.value)) persistView();
      if (f.type.value !== 'voice') navigate(serverId, r.channelId);
    },
  });
}

export function openCreateCategory(serverId) {
  modal({
    title: 'Create Category',
    submit: 'Create Category',
    body: `<label class="field-label">Category Name</label><input class="input" name="name" maxlength="100" placeholder="New Category" required>`,
    onSubmit: (f) => req('category:create', { serverId, name: f.name.value }),
  });
}

// emoji button in the channel name box (names can have emoji; :shortcodes: are converted on save too)
const EMOJI_BTN = `<button type="button" class="name-emoji" data-name-emoji aria-label="Emoji">${icon('emoji', 20)}</button>`;
function bindNameEmoji(f) {
  f.querySelector('[data-name-emoji]').addEventListener('click', (e) => {
    emojiPicker(e.currentTarget, (em) => {
      const input = f.name;
      const a = input.selectionStart ?? input.value.length;
      const b = input.selectionEnd ?? a;
      input.value = input.value.slice(0, a) + em + input.value.slice(b);
      input.selectionStart = input.selectionEnd = a + em.length;
      input.focus();
    }, { side: 'right', custom: false });
  });
}

export function openChannelModal(channelId) {
  const c = S.channels[channelId];
  if (!c) return;
  // slow mode: a wait that is not one of the ready-made ones shows as "Custom…", in the biggest unit it divides into
  const slowCustom = !!c.slowmode && ![5, 10, 30, 60, 300, 900, 3600].includes(c.slowmode);
  const slowUnit = c.slowmode % 3600 === 0 ? 3600 : c.slowmode % 60 === 0 ? 60 : 1;
  modal({
    title: 'Edit Channel',
    desc: `${c.type === 'text' ? '#' : ''}${esc(c.name)}`,
    submit: 'Save Changes',
    body: `
      <label class="field-label">Channel Name</label>
      <div class="input-prefix"><input class="input" name="name" maxlength="100" value="${esc(c.name)}" required>${EMOJI_BTN}</div>
      ${c.type === 'voice' ? `<label class="toggle-row"><div><div class="tr-label">${icon('book', 16)} ${t('Study Mode')}</div><div class="tr-desc">${t('A shared Pomodoro timer for everyone in the room, with optional auto-mute during study time.')}</div></div><input type="checkbox" name="study" ${c.study ? 'checked' : ''}><span class="switch"></span></label>
      <label class="toggle-row"><div><div class="tr-label">${icon('mic', 16)} ${t('Talk-only')}</div><div class="tr-desc">${t("Nobody can mute or deafen themselves here, and anyone whose mic picks up nothing for a minute is taken out. Moderators can still mute.")}</div></div><input type="checkbox" name="talk" ${c.talk ? 'checked' : ''}><span class="switch"></span></label>` : ''}
      ${c.type === 'voice' ? (() => { const lv2 = !!S.servers[c.serverId]?.boost?.perks?.stage; const need = lv2 ? '' : `<span class="bst-need">${icon('gem', 12)} ${t('Level 2')}</span>`; return `<label class="toggle-row ${lv2 ? '' : 'disabled'}"><div><div class="tr-label">${icon('megaphone', 16)} ${t('Stage')} ${need}</div><div class="tr-desc">${t('Only moderators and the people they invite to speak can talk; everyone else listens.')}</div></div><input type="checkbox" name="stage" ${c.stage ? 'checked' : ''} ${lv2 ? '' : 'disabled'}><span class="switch"></span></label>
      <label class="field-label">${t('User Limit')} ${need}</label><input class="input" name="userLimit" type="number" min="0" max="99" value="${c.userLimit || 0}" ${lv2 ? '' : 'disabled'}><p class="field-hint">${t('0 = no limit. Moderators can always join.')}</p>`; })() : ''}
      ${c.type === 'text' || c.type === 'forum' ? `<label class="field-label">Channel Topic</label><textarea class="input" name="topic" maxlength="1024" rows="3" data-custom-emoji placeholder="Let everyone know how to use this channel!">${esc(plainEmoji(c.topic || ''))}</textarea>` : ''}
      ${c.type === 'text' ? `<label class="field-label">${t('Slow mode')}</label>
      <select class="input" name="slow">${[[0, 'Off'], [5, '5 seconds'], [10, '10 seconds'], [30, '30 seconds'], [60, '1 minute'], [300, '5 minutes'], [900, '15 minutes'], [3600, '1 hour']].map(([v, l]) => `<option value="${v}" ${(c.slowmode || 0) === v ? 'selected' : ''}>${t(l)}</option>`).join('')}<option value="custom" ${slowCustom ? 'selected' : ''}>${t('Custom…')}</option></select>
      <div class="dur-row" data-custom ${slowCustom ? '' : 'hidden'}><input class="input" type="number" name="slowAmount" min="1" max="21600" step="1" value="${slowCustom ? c.slowmode / slowUnit : 45}"><select class="input" name="slowUnit">${[[1, 'seconds'], [60, 'minutes'], [3600, 'hours']].map(([v, l]) => `<option value="${v}" ${slowCustom && slowUnit === v ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></div>
      <p class="field-hint">${t('Each member has to wait this long between two messages in this channel (up to 6 hours). People who can manage messages or channels are not slowed.')}</p>` : ''}
      <button type="button" class="cp-open" data-act="perms">${icon('lock', 18)}<span><b>${t('Permissions')}</b><small>${t('Choose who can see this channel and who can write in it.')}</small></span>${icon('chevronDown', 16, 'rot-l')}</button>
      <div class="danger-zone"><div><b>Delete Channel</b><p>This cannot be undone.</p></div><button type="button" class="btn btn-red-outline btn-sm" data-act="delete">Delete Channel</button></div>
      ${c.categoryId ? `<div class="danger-zone"><div><b>Delete Category</b><p>Channels inside will become uncategorized.</p></div><button type="button" class="btn btn-red-outline btn-sm" data-act="delete-cat">Delete Category</button></div>` : ''}`,
    onOpen: (f, api) => {
      bindNameEmoji(f);
      if (f.slow) f.slow.onchange = () => { f.querySelector('.dur-row[data-custom]').hidden = f.slow.value !== 'custom'; if (f.slow.value === 'custom') f.slowAmount.focus(); };
      f.onclick = async (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'perms') {
          api.close();
          import('./channelperms.js').then((m) => m.openChannelPerms(channelId));
        }
        if (act === 'delete') {
          api.close();
          if (await confirmModal({ title: 'Delete Channel', body: t('Are you sure you want to delete {name}? This cannot be undone.', { name: `<b>${esc(c.name)}</b>` }), submit: 'Delete Channel', danger: true })) {
            const r = await req('channel:delete', { channelId });
            if (r.error) toast(r.error, 'error');
          }
        }
        if (act === 'delete-cat') {
          api.close();
          req('category:delete', { serverId: c.serverId, categoryId: c.categoryId });
        }
      };
    },
    onSubmit: (f) => req('channel:update', { channelId, name: replaceShortcodes(f.name.value), ...(c.type === 'text' || c.type === 'forum' ? { topic: f.topic.value } : {}), ...(f.slow ? { slowmode: f.slow.value === 'custom' ? Math.min(21600, Math.round(Number(f.slowAmount.value) * Number(f.slowUnit.value)) || 0) : +f.slow.value } : {}), ...(c.type === 'voice' ? { study: f.study.checked, talk: f.talk.checked, ...(f.stage && !f.stage.disabled ? { stage: f.stage.checked, userLimit: Number(f.userLimit.value) || 0 } : {}) } : {}) }),
  });
}

// ---------------------------------------------------------------- group DMs

export function openGroupPicker(groupId, anchor, preselect = []) {
  const group = groupId && S.channels[groupId];
  const existing = new Set(group ? group.recipients : []);
  const friends = friendsList().filter((u) => !existing.has(u.id));
  const selected = new Set(preselect);
  const limit = 14 - (group ? group.recipients.length - 1 : 0);
  const el = h(`<div class="group-picker">
    <h3>Select Friends</h3>
    <p class="gp-count"></p>
    <div class="gp-search"><div class="gp-chips"></div><input placeholder="Type the username of a friend" spellcheck="false"></div>
    <div class="gp-list"></div>
    <div class="gp-foot"><button class="btn btn-brand btn-block" data-act="create"></button></div>
  </div>`);
  const input = $('input', el);
  const render = () => {
    const q = input.value.toLowerCase();
    const left = limit - selected.size;
    $('.gp-count', el).textContent = left >= 0 ? `You can add ${left} more friend${left === 1 ? '' : 's'}.` : 'This group has a 15 member limit.';
    $('.gp-chips', el).innerHTML = [...selected].map((id) => `<span class="chip" data-rm="${id}">${esc(uname(user(id)))} ${icon('close', 12)}</span>`).join('');
    const list = friends.filter((u) => !q || u.username.includes(q) || uname(u).toLowerCase().includes(q));
    $('.gp-list', el).innerHTML = friends.length
      ? list.map((u) => `<label class="gp-row"><span class="gp-user">${avatar(u, 32, { status: true })}<span>${nameHTML(u)}</span><small>${esc(u.username)}</small></span><input type="checkbox" data-id="${u.id}" ${selected.has(u.id) ? 'checked' : ''}><span class="checkbox">${icon('check', 14)}</span></label>`).join('') || '<div class="gp-empty">No friends found that are not already in this DM.</div>'
      : `<div class="gp-empty">You don't have any friends to add!<br><button class="btn btn-green btn-sm" data-act="add-friend">Add Friend</button></div>`;
    const btn = $('[data-act=create]', el);
    btn.textContent = group ? 'Add' : selected.size > 1 ? 'Create Group DM' : 'Create DM';
    btn.disabled = selected.size === 0 || left < 0;
  };
  el.addEventListener('change', (e) => {
    const id = e.target.dataset.id;
    if (!id) return;
    e.target.checked ? selected.add(id) : selected.delete(id);
    render();
  });
  input.oninput = render;
  el.onclick = async (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { selected.delete(rm.dataset.rm); render(); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'add-friend') { closePopout(); S.view.friendsTab = 'add'; navigate('@me', null); }
    if (act === 'create') {
      const ids = [...selected];
      closePopout();
      if (group) {
        const r = await req('group:add', { channelId: group.id, userIds: ids });
        if (r.error) toast(r.error, 'error');
      } else if (preselect.length && ids.length > 1) {
        const r = await req('group:create', { userIds: ids });
        if (r.error) return toast(r.error, 'error');
        navigate('@me', r.channelId);
      } else {
        const r = await req('group:create', { userIds: ids });
        if (r.error) return toast(r.error, 'error');
        navigate('@me', r.channelId);
      }
    }
  };
  render();
  popout(anchor || { x: innerWidth / 2 - 220, y: 120 }, el, { side: 'bottom', cls: 'no-pad' });
  input.focus();
}

// ---------------------------------------------------------------- quick switcher (Ctrl+K)

export function openQuickSwitcher() {
  if ($('.quick-switcher')) return;
  const items = [
    ...friendsList().map((u) => ({ kind: 'user', id: u.id, label: uname(u), sub: u.username, html: avatar(u, 20, { status: true }) })),
    ...sortedDMs().filter((c) => c.type === 'group').map((c) => ({ kind: 'channel', id: c.id, label: channelTitle(c), sub: 'Group DM', html: dmIcon(c, 20) })),
    ...Object.values(S.servers).flatMap((s) => serverChannels(s).map((c) => ({ kind: 'channel', id: c.id, label: c.name, sub: s.name, html: icon(c.type === 'voice' ? 'speaker' : 'hash', 18) }))),
    ...Object.values(S.servers).map((s) => ({ kind: 'server', id: s.id, label: s.name, sub: 'Server', html: `<span class="qs-server">${esc(initials(s.name))}</span>` })),
  ];
  let sel = 0;
  let shown = [];
  const m = modal({
    cls: 'quick-switcher',
    footer: false,
    body: `<input class="qs-input" placeholder="Where would you like to go?" spellcheck="false"><div class="qs-list"></div><div class="qs-tip"><b>PROTIP:</b> Start searches with a name, and use ↑↓ to navigate.</div>`,
  });
  const input = $('.qs-input', m.el);
  const list = $('.qs-list', m.el);
  const render = () => {
    const q = input.value.toLowerCase().replace(/^[@#*]/, '');
    shown = items.filter((i) => !q || i.label.toLowerCase().includes(q) || i.sub.toLowerCase().includes(q)).slice(0, 12);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    list.innerHTML = shown.length ? `<h4>${q ? 'Results' : 'Suggestions'}</h4>` + shown.map((i, n) => `<div class="qs-item ${n === sel ? 'sel' : ''}" data-n="${n}">${i.html}<span class="qs-label">${esc(i.label)}</span><span class="qs-sub">${esc(i.sub)}</span></div>`).join('') : '<div class="qs-empty">Can\'t seem to find what you\'re looking for?</div>';
  };
  const go = (i) => {
    if (!i) return;
    m.close();
    if (i.kind === 'user') openDM(i.id);
    else if (i.kind === 'server') navigate(i.id);
    else {
      const c = S.channels[i.id];
      navigate(c.serverId || '@me', c.id);
    }
  };
  input.oninput = () => { sel = 0; render(); };
  input.onkeydown = (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, shown.length - 1); render(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); render(); e.preventDefault(); }
    if (e.key === 'Enter') { e.preventDefault(); go(shown[sel]); }
  };
  list.onclick = (e) => go(shown[+e.target.closest('[data-n]')?.dataset.n]);
  render();
  input.focus();
}

/** Scan an invite QR code with the camera and open the invite. */
export function scanInvite() {
  import('./qr.js').then((q) => q.scanQR((text) => {
    const code = q.inviteFromText(text);
    if (!code) return toast(t('That QR code is not an ReTidl invite.'), 'error');
    promptInvite(code);
  }));
}
