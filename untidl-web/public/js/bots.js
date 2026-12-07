// Bots in the app (server: bots.js, botkit.js):
// - what bots write: embeds, cards (rank, welcome, profile), buttons, "X used /command", messages only you can see
// - slash commands in the message box (the list comes from commands:list)
// - Server Settings → Bots: the bots in the server, adding ReTidl's own bots (AutoMod, PBot, Turtle-bot, Dinasour) or
//   people's bots, and each built-in bot's dashboard (its modules and their settings)
// - Settings → Developer Portal: making your own bots (name, picture, token) and how to program them
import { S, user, uname, nameHTML } from './state.js';
import { req } from './net.js';
import { $, esc, avatar, toast, pickFile, readImage, copy, fmtTime } from './util.js';
import { icon } from './icons.js';
import { md } from './markdown.js';
import { t, LOCALE, LANG } from './i18n.js';
import { modal, confirmModal, menuAt, emojiPicker } from './ui.js';
import { can } from './perms.js';

// ---------------------------------------------------------------- in chat

const pct = (a, b) => Math.max(0, Math.min(100, Math.round((a / Math.max(1, b)) * 100)));
const fmt = (n) => Number(n || 0).toLocaleString(LOCALE);
const cardAvatar = (u, size) => avatar({ ...u, status: 'offline' }, size, { frame: false });

function embedHTML(e) {
  const fields = (e.fields || []).map((f) => `<div class="em-field ${f.inline ? 'inline' : ''}"><div class="em-fname">${md(f.name || '')}</div><div class="em-fval">${md(f.value || '')}</div></div>`).join('');
  return `<div class="bot-embed" style="--ec:${esc(e.color || '#5865f2')}">
    <div class="em-main">
      ${e.author?.name ? `<div class="em-author">${e.author.icon ? `<img src="${esc(e.author.icon)}" alt="">` : ''}<span data-nt>${esc(e.author.name)}</span></div>` : ''}
      ${e.title ? `<div class="em-title">${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${md(e.title)}</a>` : md(e.title)}</div>` : ''}
      ${e.description ? `<div class="em-desc">${md(e.description)}</div>` : ''}
      ${fields ? `<div class="em-fields">${fields}</div>` : ''}
      ${e.image ? `<a class="attachment em-image" data-src="${esc(e.image)}"><img src="${esc(e.image)}" alt="" loading="lazy"></a>` : ''}
      ${e.footer || e.ts || e.jump ? `<div class="em-footer">${e.footer ? `<span data-nt>${esc(e.footer)}</span>` : ''}${e.footer && e.ts ? ' • ' : ''}${e.ts ? esc(fmtTime(e.ts)) : ''}${e.jump ? ` <a class="em-jump" data-jump-to="${esc(e.jump.channelId)}:${esc(e.jump.id)}">${esc(t('Jump to message'))}</a>` : ''}</div>` : ''}
    </div>
    ${e.thumbnail ? `<img class="em-thumb" src="${esc(e.thumbnail)}" alt="" loading="lazy">` : ''}
  </div>`;
}

function cardHTML(c) {
  const u = c.user || {};
  const name = esc(u.displayName || u.username || '');
  if (c.kind === 'rank') {
    return `<div class="bot-card rank" style="--cc:${esc(c.color || '#5865f2')}">
      ${cardAvatar(u, 96)}
      <div class="rc-main">
        <div class="rc-top"><div class="rc-name"><b data-nt>${name}</b><small>@${esc(u.username || '')}</small></div>
          <div class="rc-stats"><span>${esc(t('RANK'))}<b>#${fmt(c.rank)}</b></span><span class="lv">${esc(t('LEVEL'))}<b>${fmt(c.level)}</b></span></div></div>
        <div class="rc-xp"><span>${fmt(c.xp)} / ${fmt(c.need)} XP</span><small>${esc(t('{n} messages', { n: fmt(c.msgs) }))}</small></div>
        <div class="rc-bar"><i style="width:${pct(c.xp, c.need)}%"></i></div>
        ${c.warnings != null ? `<div class="rc-warn ${c.warnings ? 'has' : ''}">⚠️ ${esc(t('Warnings: {n}', { n: fmt(c.warnings) }))}</div>` : ''}
      </div></div>`;
  }
  if (c.kind === 'welcome') {
    return `<div class="bot-card welcome" style="--cc:${esc(c.color || '#5865f2')}">
      ${cardAvatar(u, 110)}<div class="wc-title">${esc(c.title || '')}</div><div class="wc-name" data-nt>${name}</div><div class="wc-text" data-nt>${esc(c.text || '')}</div></div>`;
  }
  if (c.kind === 'profile') {
    return `<div class="bot-card profile" style="--cc:${esc(c.color || '#5865f2')}">
      <div class="pc-band"></div>${cardAvatar(u, 84)}
      <div class="pcb-name"><b data-nt>${name}</b><small>@${esc(u.username || '')}</small></div>
      ${c.about ? `<div class="pcb-about" data-nt>${esc(c.about.slice(0, 140))}</div>` : ''}
      <div class="pcb-stats"><span><small>${esc(t('LEVEL'))}</small><b>${fmt(c.level)}</b></span><span><small>${esc(t('RANK'))}</small><b>#${fmt(c.rank)}</b></span><span><small>${esc(t('CREDITS'))}</small><b>💳 ${fmt(c.credits)}</b></span><span><small>${esc(t('REP'))}</small><b>🎖️ ${fmt(c.rep)}</b></span></div>
      <div class="rc-bar"><i style="width:${pct(c.xp, c.need)}%"></i></div></div>`;
  }
  return '';
}

/** embed, card and buttons of a bot's message (chat.js msgHTML) */
export function botBitsHTML(m) {
  let html = '';
  if (m.card) html += cardHTML(m.card);
  if (m.embed) html += embedHTML(m.embed);
  if (m.components?.length) {
    html += `<div class="bot-buttons">${m.components.map((b) => b.url
      ? `<a class="bb ${b.style}" href="${esc(b.url)}" target="_blank" rel="noopener">${b.emoji ? `<span>${esc(b.emoji)}</span>` : ''}${esc(b.label)}${icon('arrowOut', 14)}</a>`
      : `<button class="bb ${esc(b.style)}" data-comp="${esc(b.id)}" ${b.disabled ? 'disabled' : ''}>${b.emoji ? `<span>${esc(b.emoji)}</span>` : ''}${esc(b.label)}</button>`).join('')}</div>`;
  }
  return html;
}
/** "Ali used /rank" over a bot's answer */
export function interactionHTML(m) {
  if (!m.interaction?.name) return '';
  const u = user(m.interaction.userId);
  return `<div class="msg-interaction">${avatar(u, 16)}<span class="mi-name" data-user="${esc(u.id)}">${nameHTML(u)}</span> ${esc(t('used'))} <span class="mi-cmd">/${esc(m.interaction.name)}</span></div>`;
}
export const ephemeralHTML = () => `<div class="msg-eph">${icon('eye', 14)} ${esc(t('Only you can see this'))} · <a data-act="dismiss-eph">${esc(t('Dismiss message'))}</a></div>`;

/** a click inside a bot's message: a button */
export async function onBotClick(e, c, m) {
  const b = e.target.closest('[data-comp]');
  if (!b || !m) return false;
  b.disabled = true;
  const r = await req('component:click', { channelId: c.id, messageId: m.id, id: b.dataset.comp, lang: LANG });
  b.disabled = false;
  if (r.error) toast(t(r.error), 'error');
  return true;
}

/** a bot asks some questions first (Tiketçi before a ticket opens): a pop-up, the answers go back to the bot */
export function openBotForm(f) {
  const bot = user(f.botId);
  modal({
    title: f.title || bot.displayName || bot.username, submit: f.submit || t('Send'),
    body: `<div class="bf-head">${avatar(bot, 24, { frame: false })}<span data-nt>${esc(bot.displayName || bot.username)}</span>${botTag(bot)}</div>${(f.fields || []).map((x, i) => `<label class="field-label">${esc(x.label)}</label>${x.long ? `<textarea class="input" rows="3" name="q${i}" maxlength="1000" required></textarea>` : `<input class="input" name="q${i}" maxlength="300" required>`}`).join('')}`,
    onSubmit: async (form) => {
      const values = (f.fields || []).map((_, i) => form[`q${i}`].value.trim());
      if (values.some((v) => !v)) return { error: t('Answer every question.') };
      const r = await req('form:submit', { channelId: f.channelId, botId: f.botId, formId: f.id, values });
      if (r.error) return { error: t(r.error) };
    },
  });
}

// ---------------------------------------------------------------- slash commands in the message box

const cmdCache = {}; // serverId (a group DM: its channel id) -> { at, list }
/** the commands of the bots in this chat's server or group DM (from the cache; asks again in the background when old) */
export function commandsFor(c) {
  c = S.channels[c?.id] || c; // (the chat box may hold the group from before a bot joined it)
  const key = c?.serverId || (c?.type === 'group' ? c.id : null);
  if (!key) return [];
  const members = c.serverId ? S.servers[c.serverId]?.members : c.recipients;
  if (!members?.some((id) => user(id).bot)) return [];
  const e = cmdCache[key];
  if (!e || Date.now() - e.at > 30e3) {
    cmdCache[key] = { at: Date.now(), list: e?.list || [] };
    req('commands:list', { channelId: c.id }).then((r) => {
      cmdCache[key] = { at: Date.now(), list: r.commands || [] };
      const input = $('#composer-input');
      if (input?.value.startsWith('/') && document.activeElement === input) input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  return cmdCache[key].list;
}
/** the same, asked for now (when someone sends "/…" before the list came) */
export async function loadCommands(c) {
  c = S.channels[c?.id] || c;
  const key = c?.serverId || (c?.type === 'group' ? c.id : null);
  if (!key) return [];
  const r = await req('commands:list', { channelId: c.id });
  cmdCache[key] = { at: Date.now(), list: r.commands || [] };
  return cmdCache[key].list;
}
let picked = {}; // command name -> the bot picked for it in the list (two bots can have the same command)
export const pickCommand = (cmd) => { picked[cmd.name] = cmd.bot.id; };
/** "/rank @ali" → { botId, name, args } when it is a bot's command here */
export function asCommand(c, text) {
  const m = /^\/([\p{L}\p{N}_-]{1,32})(?:\s+([\s\S]*))?$/u.exec(text);
  if (!m) return null;
  const list = commandsFor(c).filter((x) => x.name === m[1].toLowerCase());
  if (!list.length) return null;
  const cmd = list.find((x) => x.bot.id === picked[x.name]) || list[0];
  return { botId: cmd.bot.id, name: cmd.name, args: m[2] || '' };
}
export function commandRowHTML(cmd, sel) {
  return `${avatar({ ...cmd.bot, id: cmd.bot.id, status: 'offline' }, 24, { frame: false })}<span class="ac-cmd"><b>/${esc(cmd.name)}</b>${cmd.usage ? ` <i>${esc(cmd.usage)}</i>` : ''}<small>${esc(cmd.desc || '')}</small></span><small class="ac-bot" data-nt>${esc(cmd.bot.name)}</small>`;
}

// ---------------------------------------------------------------- Server Settings → Bots

const PERM_LABEL = { manageRoles: 'Manage Roles', manageMessages: 'Manage Messages', kickMembers: 'Kick Members', muteMembers: 'Time Out Members', banMembers: 'Ban Members', manageChannels: 'Manage Channels', createInvite: 'Create Invite', sendMessages: 'Send Messages', mentionEveryone: 'Mention @everyone', attachFiles: 'Attach Files', addReactions: 'Add Reactions' };
// the official bots' descriptions are written in English and shown in the app's language
const botDesc = (b) => (b.builtin || b.botVerified ? t(b.description || '') : b.description || '');
const botTag = (b) => `<span class="bot-tag">${b.botVerified || b.builtin ? icon('check', 12) : ''}BOT</span>`;

export async function serverBotsPage(page, serverId, open = null) {
  const s = S.servers[serverId];
  if (open) return dashboard(page, serverId, open);
  page.innerHTML = `<h2>${esc(t('Bots'))}</h2><div class="field-hint">${esc(t('Loading…'))}</div>`;
  const r = await req('bots:server', { serverId });
  if (!page.isConnected) return;
  if (r.error) { page.innerHTML = `<h2>${esc(t('Bots'))}</h2><p>${esc(t(r.error))}</p>`; return; }
  const inServer = [...r.builtin, ...r.others].filter((b) => b.inServer);
  const row = (b) => `<div class="bs-row">${avatar(b, 40, { frame: false })}<div class="bs-who"><b data-nt>${esc(b.displayName || b.username)}</b>${botTag(b)}<small data-nt>${esc(botDesc(b))}</small></div>
    ${b.builtin || b.dashboard ? `<button class="btn btn-brand btn-sm" data-dash="${esc(b.id)}">${icon('settings', 16)} ${esc(t('Dashboard'))}</button>` : `<span class="bs-cmds">${esc(t('{n} commands', { n: b.commands }))}</span>`}
    <button class="btn btn-grey btn-sm" data-rm="${esc(b.id)}" data-name="${esc(b.displayName || b.username)}">${esc(t('Remove'))}</button></div>`;
  const cardOf = (b) => `<div class="bs-card" style="--bc:${esc(b.color || '#5865f2')}"><div class="bs-band"></div>${avatar(b, 64, { frame: false })}
    <div class="bs-name"><b data-nt>${esc(b.displayName || b.username)}</b>${botTag(b)}</div><p data-nt>${esc(botDesc(b) || t('No description.'))}</p>
    <div class="bs-meta">${esc(t('{n} commands', { n: b.commands }))}${b.owner ? ` · ${esc(t('by {name}', { name: uname(b.owner) }))}` : ''}</div>
    ${b.inServer ? `<button class="btn btn-grey btn-sm" disabled>${icon('check', 14)} ${esc(t('Added'))}</button>` : `<button class="btn btn-brand btn-sm" data-add="${esc(b.id)}">${icon('plus', 14)} ${esc(t('Add to Server'))}</button>`}</div>`;
  page.innerHTML = `<h2>${esc(t('Bots'))}</h2>
    <p class="field-hint">${esc(t('Bots can welcome people, give roles, level members up, moderate, run giveaways and much more. They act with their own role, right under yours.'))}</p>
    ${inServer.length ? `<h3>${esc(t('In this server'))}</h3><div class="bs-list">${inServer.map(row).join('')}</div>` : ''}
    <h3>${esc(t("ReTidl's bots"))}</h3><div class="bs-grid">${r.builtin.map(cardOf).join('')}</div>
    ${r.others.filter((b) => !b.inServer).length ? `<h3>${esc(t('Bots made by people'))}</h3><div class="bs-grid">${r.others.filter((b) => !b.inServer).map(cardOf).join('')}</div>` : ''}
    <h3>${esc(t('Add a bot by its ID'))}</h3><div class="row-gap"><input class="input" id="bs-id" placeholder="${esc(t('Bot ID'))}" style="max-width:260px"><button class="btn btn-grey btn-sm" data-add-id>${esc(t('Add'))}</button></div>
    <p class="field-hint">${esc(t('Want to make your own? Settings → Developer Portal.'))}</p>`;
  page.onclick = async (e) => {
    const dash = e.target.closest('[data-dash]');
    if (dash) return dashboard(page, serverId, dash.dataset.dash);
    const add = e.target.closest('[data-add]');
    if (add) return addBot(serverId, add.dataset.add, () => serverBotsPage(page, serverId));
    if (e.target.closest('[data-add-id]')) { const id = $('#bs-id', page).value.trim(); if (id) addBot(serverId, id, () => serverBotsPage(page, serverId)); return; }
    const rm = e.target.closest('[data-rm]');
    if (rm) {
      if (!(await confirmModal({ title: t('Remove {name}', { name: rm.dataset.name }), body: t('{name} leaves the server and its role is deleted. Its settings are kept if you add it again.', { name: `<b>${esc(rm.dataset.name)}</b>` }), submit: t('Remove'), danger: true }))) return;
      const x = await req('bots:remove', { serverId, botId: rm.dataset.rm });
      if (x.error) return toast(t(x.error), 'error');
      toast(t('Removed.'));
      serverBotsPage(page, serverId);
    }
  };
}

/** a group DM's "Add a bot": ReTidl's bots, your own and public ones (they don't get a role here, there are none) */
export async function openGroupBots(channelId) {
  const r = await req('bots:group', { channelId });
  if (r.error) return toast(t(r.error), 'error');
  const c = S.channels[channelId];
  const list = [...r.builtin, ...r.others];
  const row = (b) => `<div class="bs-row">${avatar(b, 40, { frame: false })}<div class="bs-who"><b data-nt>${esc(b.displayName || b.username)}</b>${botTag(b)}<small data-nt>${esc(botDesc(b))}</small></div>
    ${c?.recipients.includes(b.id) ? `<button class="btn btn-grey btn-sm" disabled>${icon('check', 14)} ${esc(t('Added'))}</button>` : `<button type="button" class="btn btn-brand btn-sm" data-gadd="${esc(b.id)}">${icon('plus', 14)} ${esc(t('Add'))}</button>`}</div>`;
  const m = modal({
    title: t('Add a bot to the group'), submit: t('Done'), cancel: '',
    body: `<p class="field-hint">${esc(t('Everyone in the group can use its / commands. It works like in a server, without roles: only the group owner can use commands that need a permission.'))}</p>
      <div class="bs-list gb-list">${list.map(row).join('') || `<p class="field-hint">${esc(t('No bots yet.'))}</p>`}</div>
      <div class="row-gap"><input class="input" id="gb-id" placeholder="${esc(t('Bot ID'))}" style="max-width:260px"><button type="button" class="btn btn-grey btn-sm" data-gadd-id>${esc(t('Add'))}</button></div>`,
    onSubmit: () => {},
  });
  const box = m.el;
  const add = async (botId, b) => {
    const x = await req('group:addBot', { channelId, botId });
    if (x.error) return toast(t(x.error), 'error');
    delete cmdCache[channelId];
    toast(t('Added.'));
    if (b) { b.disabled = true; b.className = 'btn btn-grey btn-sm'; b.innerHTML = `${icon('check', 14)} ${esc(t('Added'))}`; }
  };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-gadd]');
    if (b) return add(b.dataset.gadd, b);
    if (e.target.closest('[data-gadd-id]')) { const id = $('#gb-id', box)?.value.trim(); if (id) add(id); }
  });
}

/** adding a bot: which permissions its role gets */
export async function addBot(serverId, botId, done) {
  const r = await req('bot:info', { botId });
  if (r.error) return toast(t(r.error), 'error');
  const b = r.bot, s = S.servers[serverId];
  const perms = r.perms.filter((p) => can(s, p));
  modal({
    title: t('Add {name} to {server}', { name: b.displayName || b.username, server: s.name }), submit: t('Authorize'),
    body: `<div class="ab-head">${avatar(b, 64, { frame: false })}<div><b data-nt>${esc(b.displayName || b.username)}</b>${botTag(b)}<p class="field-hint" data-nt>${esc(botDesc(b))}</p></div></div>
      <label class="field-label">${esc(t('Its role may'))}</label>
      <div class="ab-perms">${perms.map((p) => `<label class="ab-perm"><input type="checkbox" name="p" value="${p}" checked> ${esc(t(PERM_LABEL[p] || p))}</label>`).join('')}</div>
      <p class="field-hint">${esc(t("Its role is put right under your highest role, so it can moderate the members below you. You can't give it permissions you don't have."))}</p>`,
    onSubmit: async (f) => {
      const x = await req('bots:add', { serverId, botId: b.id, perms: [...f.querySelectorAll('[name=p]:checked')].map((i) => i.value) });
      if (x.error) return { error: t(x.error) };
      toast(t('{name} was added.', { name: b.displayName || b.username }));
      delete cmdCache[serverId];
      done?.();
    },
  });
}

// ---------------------------------------------------------------- a built-in bot's dashboard

async function dashboard(page, serverId, botId) {
  page.innerHTML = `<div class="field-hint">${esc(t('Loading…'))}</div>`;
  const r = await req('bots:dashboard', { serverId, botId });
  if (!page.isConnected) return;
  if (r.error) { page.innerHTML = `<p>${esc(t(r.error))}</p>`; return; }
  const s = S.servers[serverId];
  const b = r.bot;
  let open = null;
  const drafts = {};
  const draft = (k) => (drafts[k] ||= JSON.parse(JSON.stringify(r.config[k] || {})));
  const chans = () => s.channels.map((id) => S.channels[id]).filter((c) => c && (c.type === 'text' || c.type === 'forum'));
  const roles = () => s.roles.filter((x) => !x.managed);
  const cmdsOf = (mod) => r.commands.filter((c) => (r.cmdMods?.[c.name] || null) === mod);

  const draw = () => {
    page.innerHTML = `<button class="btn-link bd-back" data-back>${icon('chevronRight', 14)} ${esc(t('All bots'))}</button>
      <div class="bd-head" style="--bc:${esc(b.color || '#5865f2')}">${avatar(b, 72, { frame: false })}<div><h2 data-nt>${esc(b.displayName)} ${botTag(b)}</h2><p data-nt>${esc(botDesc(b))}</p></div></div>
      <div class="bd-mods">${r.modules.map(modHTML).join('')}</div>
      <h3>${esc(t('Commands'))}</h3>
      <p class="field-hint">${esc(t('Write / in the message box to use them.'))}</p>
      <div class="bd-cmds">${r.commands.map((c) => `<div class="bd-cmd"><b>/${esc(c.name)}</b>${c.usage ? ` <i>${esc(c.usage)}</i>` : ''}<span>${esc(c.desc)}</span>${c.perm ? `<small>${icon('lock', 12)} ${esc(t(PERM_LABEL[c.perm] || c.perm))}</small>` : ''}</div>`).join('')}</div>`;
  };
  // where a module works (its "Only works in" / "Never works in"), shown on its card: open it to change
  const scopeChip = (m, d) => {
    if (!m.fields.some((f) => f.key === 'onlyIn')) return '';
    const nm = (ids) => (ids || []).map((id) => S.channels[id]).filter(Boolean).map((c) => '#' + c.name);
    const only = nm(d.onlyIn), not = nm(d.notIn);
    const list = (a) => a.slice(0, 3).join(', ') + (a.length > 3 ? '…' : '');
    const text = only.length ? t('Only in {c}', { c: list(only) }) + (not.length ? ' · ' + t('not in {c}', { c: list(not) }) : '') : not.length ? t('Every channel but {c}', { c: list(not) }) : t('Works in every channel');
    return `<span class="bd-scope">${icon('hash', 12)}${esc(text)}</span>`;
  };
  const modHTML = (m) => {
    const d = draft(m.key);
    const isOpen = open === m.key;
    const always = m.key === 'utility';
    return `<div class="bd-mod ${isOpen ? 'open' : ''} ${d.on || always ? 'on' : ''}" data-mod="${m.key}">
      <div class="bd-mod-head" data-toggle-open="${m.key}"><span class="bd-ic">${icon(m.icon || 'settings', 22)}</span><div class="bd-mt"><b>${esc(t(m.name))}</b><small>${esc(t(m.desc))}</small>${scopeChip(m, d)}</div>
        ${always ? '' : `<label class="bd-switch" data-stop><input type="checkbox" data-on="${m.key}" ${d.on ? 'checked' : ''}><span class="switch"></span></label>`}
        ${m.fields.length ? `<span class="bd-chev">${icon('chevronDown', 18)}</span>` : ''}</div>
      ${isOpen && m.fields.length ? `<div class="bd-body">${m.note ? `<p class="field-hint">${icon('warning', 14)} ${esc(t(m.note))}</p>` : ''}${fieldsHTML(m.fields, d, m.key)}<div class="ss-save"><button class="btn btn-brand btn-sm" data-save="${m.key}">${esc(t('Save Changes'))}</button></div></div>` : ''}
    </div>`;
  };
  // fields: the path of each value in the draft is written on its input ("rewards.0.role")
  const visible = (f, obj) => !f.show || (f.show[1] === true ? !!obj[f.show[0]] : obj[f.show[0]] === f.show[1]);
  function fieldsHTML(fields, obj, path) {
    return fields.filter((f) => visible(f, obj)).map((f) => fieldHTML(f, obj[f.key], `${path}.${f.key}`)).join('');
  }
  function fieldHTML(f, v, path) {
    const label = `<label class="field-label">${esc(t(f.label))}</label>`;
    const hint = f.hint ? `<p class="field-hint">${esc(t('Variables'))}: <code>${esc(f.hint)}</code></p>` : '';
    const p = `data-path="${esc(path)}"`;
    const opt = (list, cur, none) => `${none ? `<option value="">${esc(t(none))}</option>` : ''}${list.map(([k, l]) => `<option value="${esc(k)}" ${String(cur) === String(k) ? 'selected' : ''}>${esc(l)}</option>`).join('')}`;
    switch (f.type) {
      case 'toggle': return `<label class="toggle-row"><div><div class="tr-label">${esc(t(f.label))}</div></div><input type="checkbox" ${p} ${v ? 'checked' : ''}><span class="switch"></span></label>`;
      case 'text': return `${label}<input class="input" ${p} value="${esc(v ?? '')}" maxlength="${f.max || 300}">${hint}`;
      case 'textarea': return `${label}<textarea class="input" rows="3" ${p} maxlength="2000">${esc(v ?? '')}</textarea>${hint}`;
      case 'number': return `${label}<input class="input bd-num" type="number" ${p} value="${esc(v ?? '')}" min="${f.min ?? ''}" max="${f.max ?? ''}">`;
      case 'color': return `${label}<input class="bd-color" type="color" ${p} value="${esc(v || '#5865f2')}">`;
      case 'emoji': return `${label}<div class="bd-emoji"><input class="input" ${p} value="${esc(v ?? '')}" maxlength="120" placeholder="⭐"><button type="button" class="btn btn-grey btn-sm" data-emoji-for="${esc(path)}" data-keep-popout>${icon('emoji', 18)}</button></div>`;
      case 'select': return `${label}<select class="input" ${p}>${opt(f.options.map(([k, l]) => [k, t(l)]), v)}</select>`;
      case 'channel': return `${label}<select class="input" ${p}>${opt(chans().map((c) => [c.id, '#' + c.name]), v, 'None')}</select>`;
      case 'role': return `${label}<select class="input" ${p}>${opt(roles().map((x) => [x.id, '@' + x.name]), v, 'None')}</select>`;
      case 'channels': case 'roles': {
        const all = f.type === 'roles' ? roles().map((x) => [x.id, '@' + x.name, x.color]) : chans().map((c) => [c.id, '#' + c.name]);
        const cur = Array.isArray(v) ? v : [];
        return `${label}<div class="bd-chips">${cur.map((id) => { const x = all.find((a) => a[0] === id); return x ? `<span class="bd-chip" ${x[2] ? `style="--rc:${esc(x[2])}"` : ''}>${esc(x[1])}<button type="button" data-chip-rm="${esc(path)}" data-id="${esc(id)}">${icon('close', 12)}</button></span>` : ''; }).join('')}
          <select class="input bd-chip-add" data-chip-add="${esc(path)}"><option value="">${esc(t(f.type === 'roles' ? 'Add a role…' : 'Add a channel…'))}</option>${all.filter((a) => !cur.includes(a[0])).map(([id, l]) => `<option value="${esc(id)}">${esc(l)}</option>`).join('')}</select></div>`;
      }
      case 'list': {
        const items = Array.isArray(v) ? v : [];
        return `${label}<div class="bd-list">${items.map((it, i) => `<div class="bd-item"><div class="bd-item-head"><b>${esc(t(f.label))} ${i + 1}</b><button type="button" class="btn-link danger-text" data-list-rm="${esc(path)}" data-i="${i}">${esc(t('Remove'))}</button></div>${fieldsHTML(f.fields, it, `${path}.${i}`)}</div>`).join('')}
          <button type="button" class="btn btn-grey btn-sm" data-list-add="${esc(path)}">${icon('plus', 14)} ${esc(t(f.add || 'Add'))}</button></div>`;
      }
    }
    return '';
  }
  const fieldAt = (path) => {
    const [mod, ...keys] = path.split('.');
    let fields = r.modules.find((m) => m.key === mod).fields, f = null;
    for (const k of keys) { if (/^\d+$/.test(k)) continue; f = fields.find((x) => x.key === k); fields = f?.fields || []; }
    return f;
  };
  const getAt = (path) => { const [mod, ...keys] = path.split('.'); return keys.reduce((o, k) => o?.[k], draft(mod)); };
  const setAt = (path, val) => { const [mod, ...keys] = path.split('.'); const last = keys.pop(); const o = keys.reduce((x, k) => x[k], draft(mod)); o[last] = val; };
  const redrawMod = (mod) => {
    const el = page.querySelector(`[data-mod="${mod}"]`);
    if (!el) return draw();
    const y = page.closest('.settings-content')?.scrollTop;
    el.outerHTML = modHTML(r.modules.find((m) => m.key === mod));
    if (y != null) page.closest('.settings-content').scrollTop = y;
  };
  const blank = (fields) => Object.fromEntries(fields.map((f) => [f.key, f.type === 'toggle' ? false : f.type === 'list' || f.type === 'roles' || f.type === 'channels' ? [] : f.type === 'number' ? (f.min ?? 0) : f.type === 'select' ? f.options[0][0] : f.type === 'color' ? '#5865f2' : '']));

  draw();
  page.onclick = async (e) => {
    if (e.target.closest('[data-back]')) return serverBotsPage(page, serverId);
    if (e.target.closest('[data-stop]')) return;
    const head = e.target.closest('[data-toggle-open]');
    if (head) { const k = head.dataset.toggleOpen; const prev = open; open = open === k ? null : k; if (prev && prev !== k) redrawMod(prev); return redrawMod(k); }
    const add = e.target.closest('[data-list-add]');
    if (add) { const path = add.dataset.listAdd; const list = getAt(path) || []; if (list.length >= 25) return toast(t('At most 25.'), 'error'); list.push(blank(fieldAt(path).fields)); setAt(path, list); return redrawMod(path.split('.')[0]); }
    const rm = e.target.closest('[data-list-rm]');
    if (rm) { const path = rm.dataset.listRm; getAt(path).splice(+rm.dataset.i, 1); return redrawMod(path.split('.')[0]); }
    const chip = e.target.closest('[data-chip-rm]');
    if (chip) { const path = chip.dataset.chipRm; setAt(path, (getAt(path) || []).filter((x) => x !== chip.dataset.id)); return redrawMod(path.split('.')[0]); }
    const em = e.target.closest('[data-emoji-for]');
    if (em) return emojiPicker(em, (emoji) => { setAt(em.dataset.emojiFor, emoji); redrawMod(em.dataset.emojiFor.split('.')[0]); }, { side: 'left', custom: 'token' });
    const save = e.target.closest('[data-save]');
    if (save) {
      const mod = save.dataset.save;
      save.disabled = true;
      const x = await req('bots:config', { serverId, botId, module: mod, values: draft(mod) });
      save.disabled = false;
      if (x.error) return toast(t(x.error), 'error');
      r.config = x.config; r.commands = x.commands; delete drafts[mod];
      toast(t('Saved.'));
      delete cmdCache[serverId];
      redrawMod(mod);
      if (x.tooHigh?.length) {
        const ok = await confirmModal({
          title: t("{name} can't give these roles", { name: b.displayName }),
          body: t('Its role is below {roles}. A bot can only give roles that are below its own role. Move its role up, right under your highest role?', { roles: x.tooHigh.map((n) => `<b>@${esc(n)}</b>`).join(', ') }),
          submit: t('Move it up'),
        });
        if (ok) { const y = await req('bots:raise', { serverId, botId }); toast(y.error ? t(y.error) : t('Done.'), y.error ? 'error' : 'info'); }
      }
    }
  };
  page.onchange = async (e) => {
    const sw = e.target.closest('[data-on]');
    if (sw) {
      const mod = sw.dataset.on;
      draft(mod).on = sw.checked;
      const x = await req('bots:config', { serverId, botId, module: mod, values: { on: sw.checked } });
      if (x.error) { sw.checked = !sw.checked; return toast(t(x.error), 'error'); }
      r.config[mod] = { ...r.config[mod], on: sw.checked }; r.commands = x.commands;
      delete cmdCache[serverId];
      toast(sw.checked ? t('{name} is on.', { name: t(r.modules.find((m) => m.key === mod).name) }) : t('{name} is off.', { name: t(r.modules.find((m) => m.key === mod).name) }));
      return redrawMod(mod);
    }
    const ca = e.target.closest('[data-chip-add]');
    if (ca && ca.value) { const path = ca.dataset.chipAdd; setAt(path, [...(getAt(path) || []), ca.value]); return redrawMod(path.split('.')[0]); }
    const el = e.target.closest('[data-path]');
    if (!el) return;
    const f = fieldAt(el.dataset.path);
    setAt(el.dataset.path, el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value);
    if (f && (f.type === 'toggle' || f.type === 'select')) redrawMod(el.dataset.path.split('.')[0]); // (some fields show only with this on)
  };
  page.oninput = (e) => {
    const el = e.target.closest('[data-path]');
    if (el && el.type !== 'checkbox' && el.tagName !== 'SELECT') setAt(el.dataset.path, el.type === 'number' ? Number(el.value) : el.value);
  };
}

// ---------------------------------------------------------------- Settings → Developer Portal

export const EXAMPLE = (token) => `// npm install socket.io-client
const { io } = require('socket.io-client');

const bot = io(location.origin, {
  auth: { token: 'Bot ${token || 'YOUR_TOKEN'}' },
  transports: ['websocket'],
});

// call an event and wait for the answer
const call = (ev, data) => new Promise((ok) => bot.emit(ev, data, ok));

bot.on('ready', async ({ me, servers }) => {
  console.log('Logged in as', me.username, 'in', servers.length, 'servers');
  // slash commands: types are user, role, channel, number, duration, word, text
  await call('commands:set', { commands: [
    { name: 'hello', description: 'Say hello', options: [{ name: 'who', type: 'user', required: true }] },
  ] });
});

// someone used one of your commands, or clicked one of your buttons
bot.on('interaction', (i) => {
  if (i.type === 'command' && i.command === 'hello') {
    call('interaction:reply', {
      id: i.id,
      content: 'Hello!',
      embed: { title: 'Hi there', description: 'From ' + i.user.username, color: '#5865f2' },
      components: [{ id: 'wave', label: 'Wave back', emoji: '👋', style: 'primary' }],
    });
  }
  if (i.type === 'button' && i.customId === 'wave') {
    call('interaction:reply', { id: i.id, content: '👋', ephemeral: true });
  }
});

// every message in the servers your bot is in
bot.on('message', (m) => {
  if (m.content === '!ping') call('message:send', { channelId: m.channelId, content: 'Pong!' });
});`;

export const EVENTS = [
  ['ready', 'You are connected: { me, servers, channels, users }'],
  ['message', 'A new message in a channel your bot can see'],
  ['message:update / message:delete', 'A message was edited (or got reactions) / deleted'],
  ['interaction', "{ id, type: 'command' | 'button', command, options, text, customId, user, channelId, serverId }"],
  ['server', 'A server changed (members, roles, channels)'],
];
export const CALLS = [
  ['message:send', '{ channelId, content, embed, components, replyTo }'],
  ['message:edit / message:delete', '{ channelId, id, content, embed, components }'],
  ['reaction:toggle', '{ channelId, id, emoji }'],
  ['messages:fetch', '{ channelId, before }'],
  ['commands:set', '{ commands: [{ name, description, options: [{ name, type, required }] }] }'],
  ['interaction:reply', '{ id, content, embed, components, ephemeral } — within 5 seconds for commands'],
  ['server:kick / server:ban / server:timeout', '{ serverId, userId, reason, minutes }'],
  ['member:roles', '{ serverId, userId, roleIds }'],
];

/** Settings → Developer Portal: it moved to its own website (public/js/devsite.js, ${location.host}/developers) */
export async function devPortal(page) {
  const url = `${location.origin}/developers`;
  page.innerHTML = `<h2>${esc(t('Developer Portal'))}</h2>
    <div class="dv-move">
      <div class="dv-move-ic">${icon('bot', 34)}</div>
      <h3>${esc(t('Migrating to the Website'))}</h3>
      <p>${esc(t('The Developer Portal now has its own website: your bots, the Bot Builder, "Log in with ReTidl" apps and the docs, all on one bigger page. You are logged in there too.'))}</p>
      <a class="btn btn-brand dv-move-go" href="${url}" target="_blank" rel="noopener">${esc(t('Continue on the website'))} ${icon('chevronRight', 16)}</a>
      <small>${location.host}/developers</small>
    </div>`;
  page.querySelector('.dv-move-go').addEventListener('click', (e) => {
    // the desktop app opens it in the browser; the phone app's web view opens it in place
    if (window.accordNative?.openExternal) { e.preventDefault(); window.accordNative.openExternal(url); }
  });
}
