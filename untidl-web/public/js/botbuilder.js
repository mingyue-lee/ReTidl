// Bot Builder (Settings → Developer Portal → a bot → Bot Builder; server: botbuilder.js): make a bot with blocks
// instead of code, like BotGhost. ReTidl runs it, for Tide Pro supporters. Tabs:
// - Commands: slash commands (name, options, who may use it, cooldown) and their blocks
// - Events: someone joins / leaves / writes / reacts, or a timer; and their blocks
// - Modules: the built-in bots' ready-made features (levels, moderation, tickets…), set up per server in its Dashboard
// - Settings: run it, its language, the status under its name
// Blocks run from top to bottom. Buttons (on a reply) and forms have blocks of their own, so lists nest: each list is
// found by its path from the command or event ("actions.2.buttons.0.actions"). Nothing is saved until "Save Changes".
import { req } from './net.js';
import { esc, avatar, toast } from './util.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { confirmModal, menuAt } from './ui.js';

// modules that don't act in a chat channel (or have their own channel settings): no "works in" (server/botkit.js NO_SCOPE)
const SCOPELESS = ['utility', 'welcome', 'autorole', 'antiraid', 'logs', 'birthdays', 'timers'];

// the blocks: [icon, name, what it does, fields]
const BLOCKS = {
  reply: ['reply', 'Reply', 'Answers in the same channel', ['text', 'look', 'buttons', 'ephemeral', 'deleteAfter']],
  send: ['send', 'Send a message', 'Posts in a channel you choose', ['channel', 'text', 'look', 'buttons', 'deleteAfter']],
  dm: ['mail', 'Send a DM', 'A direct message to someone', ['who', 'text', 'look']],
  poll: ['poll', 'Poll', 'Posts a poll people vote on', ['question', 'answers', 'hours']],
  form: ['edit', 'Show a form', 'Asks questions in a window; the blocks inside run with the answers', ['answerBy', 'title', 'fields', 'inner']],
  react: ['emoji', 'React', 'Adds a reaction to the message', ['emoji']],
  delete: ['trash', 'Delete the message', 'Deletes the message that started it', []],
  addRole: ['shield', 'Give a role', 'Gives someone a role', ['who', 'role']],
  removeRole: ['shield', 'Take a role', 'Takes a role from someone', ['who', 'role']],
  timeout: ['clock', 'Time out', 'Mutes someone for a while', ['who', 'minutes', 'reason']],
  kick: ['logout', 'Kick', 'Removes someone from the server', ['who', 'reason']],
  ban: ['gavel', 'Ban', 'Bans someone from the server', ['who', 'reason']],
  purge: ['trash', 'Delete messages', 'Deletes the last messages in the channel', ['count']],
  lock: ['lock', 'Lock a channel', 'Nobody can write there any more', ['channelOpt']],
  unlock: ['lock', 'Unlock a channel', 'Everyone can write there again', ['channelOpt']],
  slowmode: ['hourglass', 'Slow mode', 'One message every few seconds (0: off)', ['channelOpt', 'slowSeconds']],
  createChannel: ['hash', 'Make a channel', 'A new text channel (private ones for tickets); the next blocks write there', ['name', 'private', 'topic']],
  setVar: ['layers', 'Change a variable', 'Saves a value: coins, points, counts…', ['scope', 'varName', 'op', 'value']],
  http: ['link', 'Web request', 'Gets (or sends) data from a website; use it as {res.…}', ['method', 'url', 'body']],
  runCommand: ['forward', 'Run a command', 'Runs the blocks of another of your commands', ['command']],
  wait: ['hourglass', 'Wait', 'Waits a few seconds before the next block', ['seconds']],
  ifCompare: ['swap', 'Only if…', 'Compares two values (a variable, an option, a number…)', ['left', 'op', 'right', 'else']],
  ifRole: ['lock', 'Only if they have a role', "Stops here unless they have (or don't have) a role", ['who', 'role', 'not', 'else']],
  ifPerm: ['lock', 'Only if they have a permission', "Stops here unless they have (or don't have) a permission", ['who', 'perm', 'not', 'else']],
  ifChannel: ['hash', 'Only in a channel', "Stops here unless it is (or isn't) in a channel", ['channel', 'not', 'else']],
  ifChance: ['sparkle', 'Only by chance', 'Goes on only some of the time (a percentage)', ['percent', 'else']],
  if: ['swap', 'If / else', 'Does one thing or another, depending on a condition', ['cond', 'condFields', 'yes', 'no']],
  repeat: ['history', 'Repeat', 'Runs the blocks inside a few times ({loop} is the round)', ['repeatCount', 'inner']],
  stop: ['block', 'Stop', 'Stops here, optionally telling them why', ['stopText']],
  editReply: ['edit', 'Edit the reply', 'Changes the last message this sent', ['text', 'look']],
  typing: ['keyboard', 'Show typing', 'Shows "… is typing" for a moment', []],
  toggleRole: ['shield', 'Toggle a role', 'Gives the role, or takes it if they have it', ['who', 'role']],
  untimeout: ['clock', 'Remove a timeout', 'Lets someone talk again', ['who']],
  unban: ['gavel', 'Unban', 'Lifts a ban (an ID or a username)', ['userId']],
  voiceKick: ['headsetOff', 'Disconnect from voice', 'Takes someone out of a voice channel', ['who']],
  createRole: ['shield', 'Make a role', "A new role, right under the bot's own ({role} is its name)", ['roleName', 'roleColor', 'mentionable']],
  editRole: ['shield', 'Change a role', 'Renames or recolors a role', ['role', 'newName', 'roleColor']],
  deleteRole: ['trash', 'Delete a role', 'Deletes a role from the server', ['role']],
  renameChannel: ['edit', 'Rename a channel', 'Gives a channel a new name', ['channelOpt', 'newName']],
  setTopic: ['hash', 'Change the topic', "Changes a channel's topic", ['channelOpt', 'topicText']],
  deleteChannel: ['trash', 'Delete a channel', 'Deletes a channel (empty: this one), like closing a ticket', ['channelOpt']],
  createInvite: ['link', 'Make an invite', 'An invite link to this server, as {invite}', []],
  setStatus: ['sparkle', "Change the bot's status", "The text under the bot's name", ['statusText']],
};
const GROUPS = [
  ['Messages', ['reply', 'send', 'dm', 'editReply', 'poll', 'form', 'react', 'delete', 'typing']],
  ['Members', ['addRole', 'removeRole', 'toggleRole', 'timeout', 'untimeout', 'kick', 'ban', 'unban', 'voiceKick', 'purge']],
  ['Roles', ['createRole', 'editRole', 'deleteRole']],
  ['Channels', ['createChannel', 'renameChannel', 'setTopic', 'lock', 'unlock', 'slowmode', 'deleteChannel', 'createInvite']],
  ['Data', ['setVar', 'http', 'runCommand', 'setStatus']],
  ['Logic', ['if', 'repeat', 'ifCompare', 'ifRole', 'ifPerm', 'ifChannel', 'ifChance', 'wait', 'stop']],
];
const CONDS = [['compare', 'Compare two values'], ['role', 'They have a role'], ['perm', 'They have a permission'], ['channel', "It's in a channel"], ['chance', 'By chance']];
const OPTION_TYPES = [['user', 'Member'], ['channel', 'Channel'], ['role', 'Role'], ['number', 'Number'], ['word', 'Word'], ['text', 'Text (the rest)']];
const PERMS = [['', 'Everyone'], ['manageMessages', 'Manage Messages'], ['kickMembers', 'Kick Members'], ['banMembers', 'Ban Members'], ['muteMembers', 'Time Out Members'], ['manageRoles', 'Manage Roles'], ['manageChannels', 'Manage Channels'], ['manageServer', 'Manage Server'], ['administrator', 'Administrator']];
// [key, icon, name, group]
const TRIGGERS = [
  ['message', 'chat', 'Someone writes a message', 'Messages'], ['messageEdit', 'edit', 'A message is edited', 'Messages'], ['messageDelete', 'trash', 'A message is deleted', 'Messages'],
  ['reactionAdd', 'emoji', 'Someone adds a reaction', 'Messages'], ['reactionRemove', 'emoji', 'Someone removes a reaction', 'Messages'],
  ['join', 'personAdd', 'Someone joins the server', 'Members'], ['leave', 'logout', 'Someone leaves the server', 'Members'],
  ['roleAdd', 'shield', 'Someone gets a role', 'Members'], ['roleRemove', 'shield', 'Someone loses a role', 'Members'],
  ['memberBan', 'gavel', 'Someone is banned', 'Moderation'], ['memberUnban', 'gavel', 'Someone is unbanned', 'Moderation'], ['memberKick', 'logout', 'Someone is kicked', 'Moderation'], ['memberTimeout', 'clock', 'Someone is timed out', 'Moderation'],
  ['voiceJoin', 'speaker', 'Someone joins a voice channel', 'Voice & channels'], ['voiceLeave', 'speaker', 'Someone leaves a voice channel', 'Voice & channels'],
  ['channelCreate', 'hash', 'A channel is made', 'Voice & channels'], ['channelDelete', 'hash', 'A channel is deleted', 'Voice & channels'],
  ['timer', 'clock', 'On a timer', 'Other'], ['botAdded', 'sparkle', 'The bot is added to a server', 'Other'],
];
const MATCH = [['contains', 'contains'], ['starts', 'starts with'], ['ends', 'ends with'], ['exact', 'is exactly'], ['mention', 'mentions the bot'], ['attachment', 'has a picture or file'], ['any', 'anything (every message)']];
const NO_TEXT = ['any', 'mention', 'attachment'];
const OPS = [['==', 'is'], ['!=', 'is not'], ['>', 'is more than'], ['<', 'is less than'], ['>=', 'is at least'], ['<=', 'is at most'], ['contains', 'contains'], ['not contains', "doesn't contain"]];
const STYLES = [['primary', 'Blue'], ['secondary', 'Grey'], ['success', 'Green'], ['danger', 'Red'], ['link', 'Link']];
const VARS = ['{user}', '{user.name}', '{server}', '{count}', '{channel}', '{date}', '{time}', '{random:a|b|c}', '{rand:1-100}', '{var.name}', '{uvar.name}', '{top.name}'];
const uid = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const get = (obj, path) => (path ? path.split('.').reduce((o, k) => o?.[k], obj) : obj);

export async function botBuilder(page, botId, back) {
  page.innerHTML = `<div class="field-hint">${esc(t('Loading…'))}</div>`;
  const r = await req('dev:builder', { id: botId });
  if (!page.isConnected) return;
  if (r.error) { page.innerHTML = `<p>${esc(t(r.error))}</p>`; return; }
  const fresh = () => ({ status: '', modules: [], ...JSON.parse(JSON.stringify(r.hosted)) });
  let h = fresh();
  let tab = 'commands';
  let sel = h.commands[0]?.id || null;
  let dirty = false;
  let lastField = null; // (the text box a variable chip goes into)
  const isList = () => tab === 'commands' || tab === 'events';
  const list = () => h[tab];
  const cur = () => (isList() ? list().find((x) => x.id === sel) || null : null);
  const isCmd = () => tab === 'commands';
  const changed = () => { if (!dirty) { dirty = true; drawBar(); } };

  const draw = () => {
    const b = r.bot;
    const state = !h.on ? ['off', 'Off'] : r.canHost ? ['on', 'Running'] : ['paused', 'Paused (needs Tide Pro)'];
    page.innerHTML = `<div class="bbx">
      <button class="btn-link bd-back" data-act="back">${icon('chevronRight', 14)} ${esc(t('Developer Portal'))}</button>
      <div class="bb-head">${avatar(b, 56, { frame: false })}<div class="bb-title"><h2 data-nt>${esc(b.displayName)}</h2><span class="bb-state ${state[0]}">${esc(t(state[1]))}</span>${h.status ? `<small class="bb-status" data-nt>${esc(h.status)}</small>` : ''}</div>
        <label class="bb-run"><span>${esc(t('Run this bot'))}</span><input type="checkbox" data-run ${h.on ? 'checked' : ''}><span class="switch"></span></label></div>
      ${r.canHost ? '' : `<div class="bb-lock">${icon('gem', 22)}<div><b>${esc(t('The Bot Builder is for Tide Pro supporters'))}</b><span>${esc(t('ReTidl runs your bot for you, all day, with no code and no server of your own. You can look around and plan your bot; to save and run it, you need Tide Pro.'))}</span></div><button class="btn btn-brand btn-sm" data-act="efsane">${esc(t('Get Tide Pro'))}</button></div>`}
      <div class="bb-tabs">
        <button class="${tab === 'commands' ? 'on' : ''}" data-tab="commands">${icon('chat', 16)} ${esc(t('Commands'))} <span>${h.commands.length}</span></button>
        <button class="${tab === 'events' ? 'on' : ''}" data-tab="events">${icon('bell', 16)} ${esc(t('Events'))} <span>${h.events.length}</span></button>
        <button class="${tab === 'modules' ? 'on' : ''}" data-tab="modules">${icon('dashboard', 16)} ${esc(t('Modules'))} <span>${h.modules.length}</span></button>
        <button class="${tab === 'settings' ? 'on' : ''}" data-tab="settings">${icon('settings', 16)} ${esc(t('Settings'))}</button>
      </div>
      ${isList() ? `<div class="bb-main">
        <div class="bb-list">${listHTML()}</div>
        <div class="bb-edit">${editHTML()}</div>
      </div>` : tab === 'modules' ? modulesHTML() : settingsHTML()}
      <datalist id="bb-channels">${r.channels.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <datalist id="bb-roles">${r.roles.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <div class="bb-bar" data-bar></div>
    </div>`;
    drawBar();
  };
  const drawBar = () => {
    const bar = page.querySelector('[data-bar]');
    if (!bar) return;
    bar.classList.toggle('show', dirty);
    bar.innerHTML = `<span>${esc(t('You have unsaved changes.'))}</span><button class="btn-link" data-act="undo">${esc(t('Reset'))}</button><button class="btn btn-brand btn-sm" data-act="save" ${r.canHost ? '' : 'disabled'}>${esc(t('Save Changes'))}</button>`;
  };
  const listHTML = () => list().map(itemHTML).join('') + `<button class="bb-new" data-act="new">${icon('plus', 16)} ${esc(t(isCmd() ? 'New command' : 'New event'))}</button>`;
  const editHTML = () => (cur() ? (isCmd() ? commandHTML(cur()) : eventHTML(cur())) : emptyHTML());
  const itemHTML = (x) => (isCmd()
    ? `<button class="bb-item ${x.id === sel ? 'on' : ''}" data-sel="${esc(x.id)}"><span><b>/${esc(x.name || t('new'))}</b><small>${esc(x.desc || t('{n} blocks', { n: x.actions.length }))}</small></span></button>`
    : `<button class="bb-item ${x.id === sel ? 'on' : ''}" data-sel="${esc(x.id)}">${icon(TRIGGERS.find((g) => g[0] === x.on)?.[1] || 'bell', 16)}<span><b>${esc(eventName(x))}</b><small>${esc(t('{n} blocks', { n: x.actions.length }))}</small></span></button>`);
  const eventName = (e) => ({
    join: () => t('Someone joins'), leave: () => t('Someone leaves'),
    reactionAdd: () => `${t('Reaction')} ${e.emoji || ''} +`, reactionRemove: () => `${t('Reaction')} ${e.emoji || ''} −`,
    timer: () => (e.at ? t('Every day at {t}', { t: e.at }) : t('Every {n} minutes', { n: e.every || 60 })),
    message: () => (e.match === 'any' ? t('Every message') : e.match === 'mention' ? t('Bot mentioned') : e.match === 'attachment' ? t('Picture or file') : e.text ? `“${e.text}”` : t('A message')),
    roleAdd: () => (e.role ? t('Gets @{r}', { r: e.role }) : t('Someone gets a role')), roleRemove: () => (e.role ? t('Loses @{r}', { r: e.role }) : t('Someone loses a role')),
  }[e.on] || (() => t(TRIGGERS.find((g) => g[0] === e.on)?.[2] || e.on)))();
  const emptyHTML = () => `<div class="bb-empty">${icon(isCmd() ? 'chat' : 'bell', 40)}<p>${esc(t(isCmd()
    ? 'Commands are what people write with / in the message box, like /hello or /rules. Make one, then add blocks: what the bot does when it is used.'
    : 'Events run by themselves: when someone joins, leaves, or writes something. Make one, then add blocks: what the bot does then.'))}</p><button class="btn btn-brand btn-sm" data-act="new">${icon('plus', 14)} ${esc(t(isCmd() ? 'New command' : 'New event'))}</button></div>`;

  // ---------------- modules and settings
  // where a module works, in a few words: "Every channel", "Only in #genel, #sohbet", "Not in #duyurular"
  const names = (v) => String(v || '').split(',').map((x) => x.trim().replace(/^#/, '')).filter(Boolean);
  const scopeSum = (key) => {
    const only = names(h.scope?.[key]?.only), not = names(h.scope?.[key]?.not);
    const list = (a) => a.slice(0, 3).map((x) => '#' + x).join(', ') + (a.length > 3 ? '…' : '');
    if (only.length) return t('Only in {c}', { c: list(only) }) + (not.length ? ' · ' + t('not in {c}', { c: list(not) }) : '');
    if (not.length) return t('Every channel but {c}', { c: list(not) });
    return t('Works in every channel');
  };
  const modulesHTML = () => `<p class="field-hint">${esc(t("Ready-made features from ReTidl's own bots. Switch on the ones you want: your bot gets their commands and features. Set each one up per server in Server Settings → Bots → your bot → Dashboard."))}</p>
    <div class="bb-mods">${r.modules.map((m) => `<div class="bb-mod-cell ${h.modules.includes(m.key) ? 'on' : ''}" data-cell="${esc(m.key)}"><label class="bb-mod ${h.modules.includes(m.key) ? 'on' : ''}"><span class="bb-ic">${icon(m.icon || 'settings', 18)}</span><span class="bb-mt"><b>${esc(m.key === 'utility' ? t('General commands') : t(m.name))}</b><small>${esc(m.key === 'utility' ? t('help, ping, avatar, user and server info, dice, polls, 8ball…') : t(m.desc))}</small></span><input type="checkbox" data-mod="${esc(m.key)}" ${h.modules.includes(m.key) ? 'checked' : ''}><span class="switch"></span></label>${SCOPELESS.includes(m.key) ? '' : `
      <button type="button" class="bb-scope-chip" data-scope-open="${esc(m.key)}">${icon('hash', 14)}<span data-scope-sum="${esc(m.key)}">${esc(scopeSum(m.key))}</span>${icon('chevronDown', 14)}</button>
      <div class="bb-scope">${icon('hash', 14)}<div>
        <label>${esc(t('Only works in'))}<input class="input" data-scope="${esc(m.key)}.only" value="${esc(h.scope?.[m.key]?.only || '')}" placeholder="${esc(t('every channel (or: genel, sohbet)'))}" maxlength="400" spellcheck="false"></label>
        <label>${esc(t('Never works in'))}<input class="input" data-scope="${esc(m.key)}.not" value="${esc(h.scope?.[m.key]?.not || '')}" placeholder="${esc(t('none (or: duyurular)'))}" maxlength="400" spellcheck="false"></label>
      </div></div>`}</div>`).join('')}</div>
    <p class="field-hint">${icon('hash', 12)} ${esc(t('Channels are written by name, separated by commas, so they work in every server the bot is in. Server admins can also choose channels in Server Settings → Bots → Dashboard.'))}</p>`;
  const settingsHTML = () => `<div class="bb-sec">
      <label class="toggle-row"><div><div class="tr-label">${esc(t('Run this bot'))}</div><div class="tr-desc">${esc(t('Off: it stays in its servers but does nothing and shows as offline.'))}</div></div><input type="checkbox" data-run ${h.on ? 'checked' : ''}><span class="switch"></span></label>
      <label class="field-label">${esc(t('Status under its name'))}</label><input class="input" data-set="status" value="${esc(h.status)}" maxlength="128" placeholder="${esc(t('Playing… / Type /help'))}">
      <label class="field-label">${esc(t("Bot's language"))}</label><select class="input" data-set="lang"><option value="tr" ${h.lang !== 'en' ? 'selected' : ''}>Türkçe</option><option value="en" ${h.lang === 'en' ? 'selected' : ''}>English</option></select>
      <p class="field-hint">${esc(t('For what the bot itself says, like "wait 5 more seconds" or "missing member".'))}</p>
    </div>
    <h3 class="bb-h">${esc(t('Variables'))}</h3>
    <div class="bb-help">${[
      ['{user} {user.name} {user.id}', 'Who started it'], ['{clicker}', 'Who pressed a button (in a button, {user} is still the person who used the command)'], ['{option.name}', 'What they wrote in an option (add .id for its ID)'], ['{server} {count} {channel}', 'The server, its member count, the channel'],
      ['{message} {emoji}', 'The message (message events) / the reaction (reaction events)'], ['{date} {time}', 'Today, now (Istanbul)'], ['{random:a|b|c} {rand:1-100}', 'A random pick / number'],
      ['{var.name}', "A server variable (Change a variable → server)"], ['{uvar.name} {uvar.name:option}', "A member's variable: theirs, or the member in an option"], ['{uvar.name:clicker}', 'The variable of whoever pressed the button or answered the form'], ['{top.name}', 'The 10 members with the most of a variable'],
      ['{all.name}', 'Every member who has a variable, with its value'], ['{pairs.name}', 'Members whose variable points at each other, like married couples (each pair once)'],
      ['{uvar.name.mention}', 'A variable holding a member ID, shown as @name'],
      ['{uvar.name~other}', "A variable of the member whose ID is in another variable of theirs (like the proposer's spouse)"],
      ['{where.name:user}', 'The members whose variable holds this person (user, clicker, or an option), like their children'],
      ['{where2.name:user}', 'One step further: whose variable holds one of those, like grandchildren (under each child)'],
      ['{siblings.name:user}', 'The members whose variable holds the same person as this one\'s, like brothers and sisters (same parent)'],
      ['{where.name:user.count}', 'How many there are (also {where2.….count})'],
      ['{form.1} {form.2}…', 'The answers of a form'], ['{res.status} {res.body} {res.json.a.b}', 'The answer of a web request'],
    ].map(([k, v]) => `<div><code>${esc(k)}</code><span>${esc(t(v))}</span></div>`).join('')}</div>`;

  // ---------------- a command
  const commandHTML = (c) => `
    <div class="bb-sec"><div class="bb-row2">
      <div><label class="field-label">${esc(t('Command'))}</label><div class="bb-slash"><span>/</span><input class="input" data-f="name" value="${esc(c.name)}" maxlength="32" placeholder="${esc(t('hello'))}"></div></div>
      <div><label class="field-label">${esc(t('Description'))}</label><input class="input" data-f="desc" value="${esc(c.desc)}" maxlength="100" placeholder="${esc(t('Shown in the / list'))}"></div>
    </div>
    <label class="field-label">${esc(t('Options'))}</label>
    <p class="field-hint">${esc(t('What people fill in after the command, like a member to greet. Use them in texts as {option.name}.'))}</p>
    <div class="bb-opts">${c.options.map((o, i) => `<div class="bb-opt">
      <input class="input" data-opt="${i}" data-k="name" value="${esc(o.name)}" maxlength="32" placeholder="${esc(t('name'))}">
      <select class="input" data-opt="${i}" data-k="type">${OPTION_TYPES.map(([k, l]) => `<option value="${k}" ${o.type === k ? 'selected' : ''}>${esc(t(l))}</option>`).join('')}</select>
      <label class="bb-check"><input type="checkbox" data-opt="${i}" data-k="required" ${o.required ? 'checked' : ''}> ${esc(t('Required'))}</label>
      <button class="bb-x" data-act="opt-rm" data-i="${i}" aria-label="${esc(t('Remove'))}">${icon('close', 14)}</button></div>`).join('')}
      ${c.options.length < 5 ? `<button class="btn btn-grey btn-sm" data-act="opt-add">${icon('plus', 14)} ${esc(t('Add an option'))}</button>` : ''}</div>
    <div class="bb-row2">
      <div><label class="field-label">${esc(t('Who can use it'))}</label><select class="input" data-f="perm">${PERMS.map(([k, l]) => `<option value="${k}" ${c.perm === k ? 'selected' : ''}>${esc(k ? t('People with {p}', { p: t(l) }) : t(l))}</option>`).join('')}</select></div>
      <div><label class="field-label">${esc(t('Cooldown (seconds per person)'))}</label><input class="input" type="number" min="0" max="86400" data-f="cooldown" value="${c.cooldown || 0}"></div>
    </div></div>
    ${flowHTML(c, 'actions', 0, t('When someone uses /{name}', { name: c.name || '…' }))}
    <button class="btn-link danger-text bb-del" data-act="del">${icon('trash', 14)} ${esc(t('Delete this command'))}</button>`;

  // ---------------- an event
  const eventHTML = (e) => `
    <div class="bb-sec">
      <label class="field-label">${esc(t('When'))}</label>
      <div class="bb-trig-groups">${[...new Set(TRIGGERS.map((g) => g[3]))].map((g) => `<div class="bb-trig-group"><small>${esc(t(g))}</small><div class="bb-triggers">${TRIGGERS.filter((x) => x[3] === g).map(([k, ic, l]) => `<button class="${e.on === k ? 'on' : ''}" data-trigger="${k}">${icon(ic, 16)} ${esc(t(l))}</button>`).join('')}</div></div>`).join('')}</div>
      ${e.on === 'message' ? `<div class="bb-row2">
        <div><label class="field-label">${esc(t('The message…'))}</label><select class="input" data-f="match">${MATCH.map(([k, l]) => `<option value="${k}" ${e.match === k ? 'selected' : ''}>${esc(t(l))}</option>`).join('')}</select></div>
        ${NO_TEXT.includes(e.match) ? '<div></div>' : `<div><label class="field-label">${esc(t('Text'))}</label><input class="input" data-f="text" value="${esc(e.text)}" maxlength="100" placeholder="${esc(t('hello'))}"></div>`}
      </div>` : ''}
      ${e.on === 'roleAdd' || e.on === 'roleRemove' ? `<label class="field-label">${esc(t('Only this role (empty: any role)'))}</label><input class="input" data-f="role" list="bb-roles" value="${esc(e.role || '')}" maxlength="100" placeholder="@">` : ''}
      ${e.on === 'voiceJoin' || e.on === 'voiceLeave' ? `<label class="field-label">${esc(t('Only this voice channel (empty: any)'))}</label><input class="input" data-f="channel" value="${esc(e.channel)}" maxlength="100" placeholder="${esc(t('voice channel name'))}">` : ''}
      ${e.on.startsWith('reaction') ? `<div class="bb-row2">
        <div><label class="field-label">${esc(t('Emoji (empty: any)'))}</label><input class="input bb-emoji" data-f="emoji" value="${esc(e.emoji)}" maxlength="64" placeholder="⭐"></div>
        <div><label class="field-label">${esc(t('Only on this message (ID, optional)'))}</label><input class="input" data-f="messageId" value="${esc(e.messageId)}" maxlength="24" placeholder="1792…"></div>
      </div>` : ''}
      ${e.on === 'timer' ? `<div class="bb-row2">
        <div><label class="field-label">${esc(t('How often'))}</label><select class="input" data-f="timerMode"><option value="every" ${e.at ? '' : 'selected'}>${esc(t('Every few minutes'))}</option><option value="daily" ${e.at ? 'selected' : ''}>${esc(t('Every day at a time'))}</option></select></div>
        ${e.at ? `<div><label class="field-label">${esc(t('At (Istanbul time)'))}</label><input class="input" type="time" data-f="at" value="${esc(e.at)}"></div>` : `<div><label class="field-label">${esc(t('Every (minutes, at least 5)'))}</label><input class="input" type="number" min="5" max="10080" data-f="every" value="${e.every || 60}"></div>`}
      </div>` : ''}
      ${['message', 'reactionAdd', 'reactionRemove', 'timer', 'messageEdit', 'messageDelete'].includes(e.on) ? `<label class="field-label">${esc(t(e.on === 'timer' ? 'In this channel (in every server the bot is in)' : 'Only in this channel (empty: every channel)'))}</label><input class="input" data-f="channel" list="bb-channels" value="${esc(e.channel)}" maxlength="100" placeholder="#">` : ''}
    </div>
    ${flowHTML(e, 'actions', 0, t('Then'))}
    <button class="btn-link danger-text bb-del" data-act="del">${icon('trash', 14)} ${esc(t('Delete this event'))}</button>`;

  // ---------------- blocks (a list at a path; buttons and forms have lists of their own)
  const inButton = (path) => path.includes('.buttons.');
  // (is this list inside a block of this type: a form's answers, a loop's rounds)
  const inside = (path, type) => { const segs = path.split('.'); return segs.some((s, i) => (s === 'actions' || s === 'yes' || s === 'no') && i > 0 && get(cur(), segs.slice(0, i).join('.'))?.type === type); };
  const inForm = (path) => inside(path, 'form');
  const hasMsg = (path) => inButton(path) || (!isCmd() && ['message', 'reactionAdd', 'reactionRemove', 'messageEdit'].includes(cur().on));
  const EVENT_VARS = {
    messageEdit: ['{message}', '{before}'], messageDelete: ['{before}'], memberBan: ['{mod}', '{reason}'], memberUnban: ['{mod}'], memberKick: ['{mod}'], memberTimeout: ['{mod}', '{minutes}'],
    roleAdd: ['{role}', '{mod}'], roleRemove: ['{role}', '{mod}'], voiceJoin: ['{before}'], voiceLeave: ['{before}'], channelDelete: ['{before}'], message: ['{message}', '{args}'],
  };
  const optMembers = (x) => (isCmd() ? x.options.filter((o) => o.type === 'user' && o.name).map((o) => [`opt:${o.name}`, t('The member in “{o}”', { o: o.name })]) : []);
  // (inside a button: the one who clicks, the one who started it, or a member from the command's options)
  const whoChoices = (x, path) => inButton(path) ? [['user', isCmd() ? t('The person who used the command') : t('The person who did it')], ['clicker', t('The person who clicked')], ...optMembers(x)]
    : [['user', isCmd() ? t('The person who used it') : t('The person who did it')], ...optMembers(x)];
  const varsFor = (x, path) => [...VARS, ...(isCmd() ? x.options.filter((o) => o.name).map((o) => `{option.${o.name}}`) : []), ...(inButton(path) || inForm(path) ? ['{clicker}'] : []),
    ...(isCmd() ? ['{args}'] : []), ...(inForm(path) ? ['{form.1}', '{form.2}', '{form.3}'] : []), ...(inside(path, 'repeat') ? ['{loop}'] : []),
    ...(!isCmd() ? EVENT_VARS[x.on] || [] : []), ...(!isCmd() && x.on?.startsWith('reaction') ? ['{emoji}'] : []), '{invite}', '{user.created}', '{bot}', '{res.json.…}'];
  const flowHTML = (x, path, depth, title) => {
    const items = get(x, path) || [];
    return `<div class="bb-flow ${depth ? 'inner' : ''}">
      ${title ? `<div class="bb-flow-head"><b>${esc(title)}</b><div class="bb-vars">${varsFor(x, path).map((v) => `<button class="bb-var" data-var="${esc(v)}">${esc(v)}</button>`).join('')}</div></div>` : ''}
      ${items.map((a, i) => blockHTML(x, a, path, i, depth)).join('<div class="bb-link"></div>')}
      ${items.length < 25 ? `${items.length ? '<div class="bb-link"></div>' : ''}<button class="bb-add" data-act="add" data-list="${esc(path)}" data-depth="${depth}">${icon('plus', 16)} ${esc(t('Add a block'))}</button>` : ''}
    </div>`;
  };
  const blockHTML = (x, a, path, i, depth) => {
    const [ic, name, , fields] = BLOCKS[a.type] || ['help', a.type, '', []];
    const me = `${path}.${i}`;
    const f = (k) => `data-a="${esc(me)}" data-k="${k}"`;
    // (who: also "a member by ID or @name", often from a variable like {uvar.spouse})
    const whoSel = () => sel('who', [...whoChoices(x, path), ['id', t('A member by ID or @name…')]], a.who) + (a.who === 'id' ? `<input class="input" ${f('whoId')} value="${esc(a.whoId || '')}" maxlength="100" placeholder="${esc(t('like {uvar.spouse} or {option.who.id}'))}">` : '');
    const sel = (k, opts, v) => `<select class="input" ${f(k)}>${opts.map(([val, l]) => `<option value="${esc(val)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const body = fields.map((k) => {
      switch (k) {
        case 'text': return `<textarea class="input" rows="2" ${f('text')} maxlength="2000" placeholder="${esc(t('Message…'))}">${esc(a.text || '')}</textarea>`;
        case 'look': return `<details class="bb-look" ${a.title || a.image || a.footer || a.efields || a.author || a.thumbnail ? 'open' : ''}><summary>${esc(t('As an embed (title, color, picture, fields…)'))}</summary><div class="bb-row2">
            <input class="input" ${f('title')} value="${esc(a.title || '')}" maxlength="256" placeholder="${esc(t('Title'))}">
            <div class="bb-color"><input type="color" ${f('color')} value="${esc(a.color || '#5865f2')}"><input class="input" ${f('image')} value="${esc(a.image || '')}" placeholder="${esc(t('Picture link (https://…)'))}"></div>
            <input class="input" ${f('author')} value="${esc(a.author || '')}" maxlength="100" placeholder="${esc(t('Author line (top)'))}">
            <input class="input" ${f('thumbnail')} value="${esc(a.thumbnail || '')}" placeholder="${esc(t('Small picture on the right (https://…)'))}">
            <input class="input" ${f('footer')} value="${esc(a.footer || '')}" maxlength="256" placeholder="${esc(t('Footer (bottom)'))}"><span></span></div>
            <textarea class="input bb-code" rows="2" ${f('efields')} maxlength="2000" placeholder="${esc(t('Fields, one per line: Name | Value (add | inline to put them side by side)'))}">${esc(a.efields || '')}</textarea></details>`;
        case 'cond': return sel('cond', CONDS.map(([k, l]) => [k, t(l)]), a.cond || 'compare');
        case 'condFields': {
          const c = a.cond || 'compare';
          if (c === 'compare') return `<div class="bb-row3">${[`<input class="input" ${f('left')} value="${esc(a.left || '')}" maxlength="300" placeholder="${esc(t('like {uvar.coins}'))}">`, sel('op', OPS.map(([k, l]) => [k, t(l)]), a.op || '=='), `<input class="input" ${f('right')} value="${esc(a.right || '')}" maxlength="300" placeholder="${esc(t('like 100'))}">`].join('')}</div>`;
          if (c === 'role') return `<div class="bb-row2">${whoSel()}<input class="input" ${f('role')} list="bb-roles" value="${esc(a.role || '')}" maxlength="100" placeholder="${esc(t('@role name'))}"></div><label class="bb-check"><input type="checkbox" ${f('not')} ${a.not ? 'checked' : ''}> ${esc(t('The other way round'))}</label>`;
          if (c === 'perm') return `<div class="bb-row2">${whoSel()}${sel('perm', PERMS.filter(([k]) => k).map(([k, l]) => [k, t(l)]), a.perm || 'manageMessages')}</div><label class="bb-check"><input type="checkbox" ${f('not')} ${a.not ? 'checked' : ''}> ${esc(t('The other way round'))}</label>`;
          if (c === 'channel') return `<input class="input" ${f('channel')} list="bb-channels" value="${esc(a.channel || '')}" maxlength="100" placeholder="${esc(t('#channel name'))}"><label class="bb-check"><input type="checkbox" ${f('not')} ${a.not ? 'checked' : ''}> ${esc(t('The other way round'))}</label>`;
          return `<label class="bb-inline">${esc(t('Yes'))} <input class="input" type="number" min="0" max="100" ${f('percent')} value="${a.percent ?? 50}"> ${esc(t('% of the time'))}</label>`;
        }
        case 'yes': return flowHTML(x, `${me}.yes`, depth + 1, t('If yes'));
        case 'no': return flowHTML(x, `${me}.no`, depth + 1, t('Otherwise'));
        case 'repeatCount': return `<label class="bb-inline">${esc(t('Times'))} <input class="input" type="number" min="1" max="10" ${f('count')} value="${a.count || 3}"> ${esc(t('(at most 10)'))}</label>`;
        case 'stopText': return `<input class="input" ${f('text')} value="${esc(a.text || '')}" maxlength="500" placeholder="${esc(t('Tell them why (optional)'))}">`;
        case 'statusText': return `<input class="input" ${f('text')} value="${esc(a.text || '')}" maxlength="128" placeholder="${esc(t('like Watching {count} members'))}">`;
        case 'topicText': return `<input class="input" ${f('text')} value="${esc(a.text || '')}" maxlength="1024" placeholder="${esc(t('New topic'))}">`;
        case 'newName': return `<input class="input" ${f('name')} value="${esc(a.name || '')}" maxlength="100" placeholder="${esc(t('New name (empty: keep it)'))}">`;
        case 'roleColor': return `<label class="bb-inline">${esc(t('Color'))} <input type="color" ${f('color')} value="${esc(a.color || '#99aab5')}"></label>`;
        case 'mentionable': return `<label class="bb-check"><input type="checkbox" ${f('mentionable')} ${a.mentionable ? 'checked' : ''}> ${esc(t('Allow anyone to @mention this role'))}</label>`;
        case 'userId': return `<input class="input" ${f('userId')} value="${esc(a.userId || '')}" maxlength="100" placeholder="${esc(t('ID or username, like {option.who}'))}">`;
        case 'private': return `<label class="bb-check"><input type="checkbox" ${f('private')} ${a.private ? 'checked' : ''}> ${esc(t('Private: only they, the bot and a role can see it (for tickets)'))}</label>${a.private ? `<input class="input" ${f('role')} list="bb-roles" value="${esc(a.role || '')}" maxlength="100" placeholder="${esc(t('@role that can see it too (optional)'))}">` : ''}`;
        case 'topic': return `<input class="input" ${f('topic')} value="${esc(a.topic || '')}" maxlength="300" placeholder="${esc(t('Topic (optional)'))}">`;
        case 'ephemeral': return `<label class="bb-check"><input type="checkbox" ${f('ephemeral')} ${a.ephemeral ? 'checked' : ''}> ${esc(t('Only they can see it'))}</label>`;
        case 'deleteAfter': return `<label class="bb-inline">${esc(t('Delete it after'))} <input class="input" type="number" min="0" max="3600" ${f('deleteAfter')} value="${a.deleteAfter || 0}"> ${esc(t('seconds (0: never)'))}</label>`;
        case 'buttons': return depth < 2 ? buttonsHTML(x, a, me, depth) : '';
        case 'channel': return `<input class="input" ${f('channel')} list="bb-channels" value="${esc(a.channel || '')}" maxlength="100" placeholder="${esc(t('#channel name'))}">`;
        case 'channelOpt': return `<input class="input" data-a="${esc(me)}" data-k="channel" list="bb-channels" value="${esc(a.channel || '')}" maxlength="100" placeholder="${esc(t('#channel (empty: this channel)'))}">`;
        case 'role': return `<input class="input" ${f('role')} list="bb-roles" value="${esc(a.role || '')}" maxlength="100" placeholder="${esc(t('@role name'))}">`;
        case 'who': return whoSel();
        case 'minutes': return `<label class="bb-inline">${esc(t('For'))} <input class="input" type="number" min="1" max="40320" ${f('minutes')} value="${a.minutes || 10}"> ${esc(t('minutes'))}</label>`;
        case 'seconds': return `<label class="bb-inline">${esc(t('Wait'))} <input class="input" type="number" min="1" max="30" ${f('seconds')} value="${a.seconds || 3}"> ${esc(t('seconds'))}</label>`;
        case 'slowSeconds': return `<label class="bb-inline">${esc(t('One message every'))} <input class="input" type="number" min="0" max="21600" data-a="${esc(me)}" data-k="seconds" value="${a.seconds ?? 10}"> ${esc(t('seconds'))}</label>`;
        case 'count': return `<label class="bb-inline">${esc(t('The last'))} <input class="input" type="number" min="1" max="100" ${f('count')} value="${a.count || 10}"> ${esc(t('messages'))}</label>`;
        case 'reason': return `<input class="input" ${f('reason')} value="${esc(a.reason || '')}" maxlength="200" placeholder="${esc(t('Reason (optional)'))}">`;
        case 'emoji': return `<input class="input bb-emoji" ${f('emoji')} value="${esc(a.emoji || '')}" maxlength="64" placeholder="👍">`;
        case 'not': return `<label class="bb-check"><input type="checkbox" ${f('not')} ${a.not ? 'checked' : ''}> ${esc(t('The other way round'))}</label>`;
        case 'else': return `<input class="input" ${f('else')} value="${esc(a.else || '')}" maxlength="500" placeholder="${esc(t('Otherwise, tell them… (optional)'))}">`;
        case 'question': return `<input class="input" ${f('question')} value="${esc(a.question || '')}" maxlength="256" placeholder="${esc(t('Question'))}">`;
        case 'answers': return `<textarea class="input" rows="3" ${f('answers')} maxlength="600" placeholder="${esc(t('One answer per line (2 to 10)'))}">${esc(a.answers || '')}</textarea>`;
        case 'hours': return `<label class="bb-inline">${esc(t('Open for'))} ${sel('hours', [[1, '1'], [4, '4'], [8, '8'], [24, '24'], [72, '72'], [168, '168']], a.hours || 24)} ${esc(t('hours'))}</label>`;
        case 'title': return `<input class="input" ${f('title')} value="${esc(a.title || '')}" maxlength="256" placeholder="${esc(t('Form title'))}">`;
        case 'answerBy': {
          const by = a.answerBy || 'self';
          const opts = [['self', t('The person who did it (opens at once)')], ['all', t('Anyone (with a button)')], ...(inButton(path) || !isCmd() ? [['user', isCmd() ? t('The person who used the command (with a button)') : t('The person who did it (with a button)')]] : []), ...optMembers(x).map(([v, l]) => [v, `${l} ${t('(with a button)')}`])];
          return `<label class="bb-inline bb-clickby">${esc(t('Who can answer'))} ${sel('answerBy', opts, by)}</label>`
            + (by === 'self' ? '' : `<input class="input" ${f('text')} value="${esc(a.text || '')}" maxlength="2000" placeholder="${esc(t('Message with the button (empty: "@name, press the button to fill in the form.")'))}"><input class="input" ${f('buttonLabel')} value="${esc(a.buttonLabel || '')}" maxlength="80" placeholder="${esc(t('Button text (empty: Fill in the form)'))}">`
            // (the message with the button can be an embed, like a reply; its title is not the form's title)
            + `<details class="bb-look" ${a.etitle || a.image || a.footer || a.efields || a.author || a.thumbnail ? 'open' : ''}><summary>${esc(t('As an embed (title, color, picture, fields…)'))}</summary><div class="bb-row2">
              <input class="input" ${f('etitle')} value="${esc(a.etitle || '')}" maxlength="256" placeholder="${esc(t('Title'))}">
              <div class="bb-color"><input type="color" ${f('color')} value="${esc(a.color || '#5865f2')}"><input class="input" ${f('image')} value="${esc(a.image || '')}" placeholder="${esc(t('Picture link (https://…)'))}"></div>
              <input class="input" ${f('author')} value="${esc(a.author || '')}" maxlength="100" placeholder="${esc(t('Author line (top)'))}">
              <input class="input" ${f('thumbnail')} value="${esc(a.thumbnail || '')}" placeholder="${esc(t('Small picture on the right (https://…)'))}">
              <input class="input" ${f('footer')} value="${esc(a.footer || '')}" maxlength="256" placeholder="${esc(t('Footer (bottom)'))}"><span></span></div>
              <textarea class="input bb-code" rows="2" ${f('efields')} maxlength="2000" placeholder="${esc(t('Fields, one per line: Name | Value (add | inline to put them side by side)'))}">${esc(a.efields || '')}</textarea></details>`);
        }
        case 'fields': return `<div class="bb-fields">${(a.fields || []).map((q, qi) => `<div class="bb-opt bb-q"><input class="input" data-q="${esc(me)}" data-qi="${qi}" data-k="label" value="${esc(q.label)}" maxlength="100" placeholder="${esc(t('Question {n}', { n: qi + 1 }))}"><label class="bb-check"><input type="checkbox" data-q="${esc(me)}" data-qi="${qi}" data-k="long" ${q.long ? 'checked' : ''}> ${esc(t('Long answer'))}</label><button class="bb-x" data-act="q-rm" data-at="${esc(me)}" data-i="${qi}">${icon('close', 14)}</button>
          <div class="bb-qvar"><span>${esc(t('Save the answer in'))}</span><input class="input" data-q="${esc(me)}" data-qi="${qi}" data-k="var" value="${esc(q.var || '')}" maxlength="32" placeholder="${esc(t('variable (optional), like age'))}"><select class="input" data-q="${esc(me)}" data-qi="${qi}" data-k="scope"><option value="user" ${q.scope !== 'server' ? 'selected' : ''}>${esc(t("the answerer's ({uvar.…})"))}</option><option value="server" ${q.scope === 'server' ? 'selected' : ''}>${esc(t("the server's ({var.…})"))}</option></select></div></div>`).join('')}
          ${(a.fields || []).length < 5 ? `<button class="btn btn-grey btn-sm" data-act="q-add" data-at="${esc(me)}">${icon('plus', 14)} ${esc(t('Add a question'))}</button>` : ''}</div>`;
        case 'inner': return flowHTML(x, `${me}.actions`, depth + 1, t(a.type === 'repeat' ? 'Each time' : 'When they send it'));
        case 'roleName': return `<input class="input" ${f('name')} value="${esc(a.name || '')}" maxlength="100" placeholder="${esc(t('role name, like VIP-{user.name}'))}">`;
        case 'name': return `<input class="input" ${f('name')} value="${esc(a.name || '')}" maxlength="100" placeholder="${esc(t('channel name, like ticket-{user.name}'))}">`;
        case 'scope': return sel('scope', [['user', t('For a member')], ['server', t('For the whole server')]], a.scope || 'user') + (a.scope === 'server' ? '' : whoSel());
        case 'varName': return `<input class="input" ${f('name')} value="${esc(a.name || '')}" maxlength="32" placeholder="${esc(t('variable name, like coins'))}">`;
        case 'op': return a.type === 'setVar' ? sel('op', [['set', t('Set it to')], ['add', t('Add')], ['sub', t('Take away')], ['mul', t('Multiply by')], ['div', t('Divide by')], ['del', t('Delete it')]], a.op || 'set') : sel('op', OPS.map(([k, l]) => [k, t(l)]), a.op || '==');
        case 'value': return `<input class="input" ${f('value')} value="${esc(a.value || '')}" maxlength="300" placeholder="${esc(t('value, like 100 or {option.amount}'))}">`;
        case 'left': return `<input class="input" ${f('left')} value="${esc(a.left || '')}" maxlength="300" placeholder="${esc(t('like {uvar.coins}'))}">`;
        case 'right': return `<input class="input" ${f('right')} value="${esc(a.right || '')}" maxlength="300" placeholder="${esc(t('like 100'))}">`;
        case 'percent': return `<label class="bb-inline">${esc(t('Goes on'))} <input class="input" type="number" min="0" max="100" ${f('percent')} value="${a.percent ?? 50}"> ${esc(t('% of the time'))}</label>`;
        case 'perm': return sel('perm', PERMS.filter(([k]) => k).map(([k, l]) => [k, t(l)]), a.perm || 'manageMessages');
        case 'method': return sel('method', [['GET', 'GET'], ['POST', 'POST']], a.method || 'GET');
        case 'url': return `<input class="input" ${f('url')} value="${esc(a.url || '')}" maxlength="900" placeholder="https://api.example.com/…">`;
        case 'body': return a.method === 'POST' ? `<textarea class="input bb-code" rows="2" ${f('body')} maxlength="2000" placeholder='{"user": "{user.name}"}'>${esc(a.body || '')}</textarea>` : '';
        case 'command': return sel('command', [['', t('Pick a command')], ...h.commands.filter((c) => c.id !== cur()?.id).map((c) => [c.name, '/' + c.name])], a.command || '');
      }
      return '';
    }).join('');
    const warn = ['react', 'delete'].includes(a.type) && !hasMsg(path) ? `<p class="bb-warn">${icon('warning', 14)} ${esc(t('This only works for message events and buttons.'))}</p>`
      : a.type === 'form' && (a.answerBy || 'self') === 'self' && !(isCmd() || inButton(path)) ? `<p class="bb-warn">${icon('warning', 14)} ${esc(t('Here a form can only open with a button: pick who can answer.'))}</p>`
      // ({form.3} with one question stays empty)
      : a.type === 'form' && [...JSON.stringify(a.actions || []).matchAll(/\{form\.(\d)\}/g)].some(([, i]) => Number(i) > (a.fields || []).length) ? `<p class="bb-warn">${icon('warning', 14)} ${esc(t('This form has {n} question(s): only {form.1}…{form.{n}} have an answer.').replaceAll('{n}', (a.fields || []).length))}</p>` : '';
    const n = (get(x, path) || []).length;
    return `<div class="bb-block t-${a.type}">
      <div class="bb-block-head"><span class="bb-ic">${icon(ic, 16)}</span><b>${esc(t(name))}</b><span class="grow"></span>
        <button class="bb-x bb-up" data-act="up" data-at="${esc(me)}" ${i ? '' : 'disabled'} aria-label="${esc(t('Move up'))}">${icon('chevronDown', 14)}</button>
        <button class="bb-x" data-act="down" data-at="${esc(me)}" ${i < n - 1 ? '' : 'disabled'} aria-label="${esc(t('Move down'))}">${icon('chevronDown', 14)}</button>
        <button class="bb-x" data-act="rm" data-at="${esc(me)}" aria-label="${esc(t('Remove'))}">${icon('close', 14)}</button></div>
      ${body ? `<div class="bb-block-body">${body}</div>` : ''}${warn}</div>`;
  };
  const buttonsHTML = (x, a, me, depth) => `<div class="bb-btns">
    ${(a.buttons || []).map((b, bi) => {
      const bp = `${me}.buttons.${bi}`;
      const bf = (k) => `data-b="${esc(bp)}" data-k="${k}"`;
      return `<div class="bb-btn s-${esc(b.style)}">
        <div class="bb-btn-row"><span class="bb-btn-prev">${b.emoji ? esc(b.emoji) + ' ' : ''}${esc(b.label || t('Button'))}</span>
          <input class="input bb-emoji" ${bf('emoji')} value="${esc(b.emoji || '')}" maxlength="64" placeholder="🙂">
          <input class="input" ${bf('label')} value="${esc(b.label || '')}" maxlength="80" placeholder="${esc(t('Button text'))}">
          <select class="input" ${bf('style')}>${STYLES.map(([k, l]) => `<option value="${k}" ${b.style === k ? 'selected' : ''}>${esc(t(l))}</option>`).join('')}</select>
          <button class="bb-x" data-act="btn-rm" data-at="${esc(me)}" data-i="${bi}" aria-label="${esc(t('Remove'))}">${icon('close', 14)}</button></div>
        ${b.style === 'link' ? `<input class="input" ${bf('url')} value="${esc(b.url || '')}" maxlength="600" placeholder="https://…">`
          : `<label class="bb-inline bb-clickby">${esc(t('Who can click it'))} <select class="input" ${bf('clickBy')}>${[['all', t('Everyone')], ['user', isCmd() ? t('The person who used the command') : t('The person who did it')], ...optMembers(x)].map(([v, l]) => `<option value="${esc(v)}" ${(b.clickBy || (b.onlyUser ? 'user' : 'all')) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>${flowHTML(x, `${bp}.actions`, depth + 1, t('When someone clicks it'))}`}
      </div>`;
    }).join('')}
    ${(a.buttons || []).length < 5 ? `<button class="btn btn-grey btn-sm" data-act="btn-add" data-at="${esc(me)}">${icon('plus', 14)} ${esc(t('Add a button'))}</button>` : ''}
  </div>`;
  const redrawEdit = () => {
    const sc = page.closest('.settings-content'), y = sc?.scrollTop;
    const el = page.querySelector('.bb-edit');
    if (el) el.innerHTML = editHTML();
    const l = page.querySelector('.bb-list');
    if (l) l.innerHTML = listHTML();
    if (y != null) sc.scrollTop = y;
  };
  const redrawList = () => { const l = page.querySelector('.bb-list'); if (l) l.innerHTML = listHTML(); };
  const blank = (k, path = '') => ({ type: k, who: 'user', ...{ timeout: { minutes: 10 }, wait: { seconds: 3 }, slowmode: { seconds: 10 }, purge: { count: 10 }, poll: { hours: 24 }, form: { answerBy: isCmd() || inButton(path) ? 'self' : 'all', fields: [{ label: '', long: false, var: '', scope: 'user' }], actions: [] }, setVar: { scope: 'user', op: 'add', value: '1' }, ifCompare: { op: '>=' }, ifChance: { percent: 50 }, ifPerm: { perm: 'manageMessages' }, http: { method: 'GET' }, if: { cond: 'compare', op: '==', yes: [], no: [] }, repeat: { count: 3, actions: [] }, createRole: { color: '#99aab5' }, editRole: { color: '' } }[k] });

  draw();
  page.onclick = async (e) => {
    const el = (s) => e.target.closest(s);
    // (a module's channels: open or close its two boxes)
    const so = el('[data-scope-open]');
    if (so) { const cell = so.closest('.bb-mod-cell'); cell.classList.toggle('scope-open'); if (cell.classList.contains('scope-open')) cell.querySelector('[data-scope]')?.focus(); return; }
    const btn = el('[data-act]');
    const act = btn?.dataset.act;
    if (act === 'back') {
      if (dirty && !(await confirmModal({ title: t('Leave without saving?'), body: t('Your changes to the bot are not saved.'), submit: t('Leave'), danger: true }))) return;
      page.oninput = page.onchange = page.onfocusin = null;
      return back();
    }
    if (act === 'efsane') { (await import('./settings.js')).openSettings('sub'); return; }
    const tb = el('[data-tab]');
    if (tb) { tab = tb.dataset.tab; sel = isList() ? list()[0]?.id || null : null; return draw(); }
    const it = el('[data-sel]');
    if (it) { sel = it.dataset.sel; return redrawEdit(); }
    const v = el('[data-var]');
    if (v) {
      const box = lastField?.isConnected ? lastField : page.querySelector('.bb-edit textarea');
      if (!box) return;
      const s = box.selectionStart ?? box.value.length;
      box.value = box.value.slice(0, s) + v.dataset.var + box.value.slice(box.selectionEnd ?? s);
      box.focus();
      box.selectionStart = box.selectionEnd = s + v.dataset.var.length;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    const tr = el('[data-trigger]');
    if (tr) { cur().on = tr.dataset.trigger; changed(); return redrawEdit(); }
    if (act === 'new') {
      if (list().length >= 50) return toast(t('At most 50.'), 'error');
      const x = isCmd()
        ? { id: uid(), name: `komut${h.commands.length + 1}`, desc: '', perm: '', cooldown: 0, options: [], actions: [{ type: 'reply', text: '' }] }
        : { id: uid(), on: 'message', match: 'contains', text: '', channel: '', emoji: '', messageId: '', every: 60, at: '', actions: [{ type: 'reply', text: '' }] };
      list().push(x);
      sel = x.id;
      changed();
      return draw();
    }
    if (act === 'del') {
      if (!(await confirmModal({ title: t(isCmd() ? 'Delete this command' : 'Delete this event'), body: t('Its blocks are deleted too.'), submit: t('Delete'), danger: true }))) return;
      h[tab] = list().filter((x) => x.id !== sel);
      sel = list()[0]?.id || null;
      changed();
      return draw();
    }
    if (act === 'undo') { h = fresh(); dirty = false; if (isList()) sel = list().find((y) => y.id === sel)?.id || list()[0]?.id || null; return draw(); }
    if (act === 'save') {
      btn.disabled = true;
      const res = await req('dev:builder:save', { id: botId, hosted: h });
      btn.disabled = false;
      if (res.error) return toast(t(res.error), 'error');
      r.hosted = res.hosted; r.bot = res.bot;
      h = fresh();
      if (isList() && !list().some((y) => y.id === sel)) sel = list()[0]?.id || null;
      dirty = false;
      toast(t('Saved.'));
      return draw();
    }
    const x = cur();
    if (!x) return;
    const at = btn?.dataset.at;
    if (act === 'opt-add') { x.options.push({ name: '', type: 'user', required: true }); changed(); return redrawEdit(); }
    if (act === 'opt-rm') { x.options.splice(+btn.dataset.i, 1); changed(); return redrawEdit(); }
    if (act === 'add') {
      const path = btn.dataset.list;
      const items = [];
      for (const [g, keys] of GROUPS) {
        const ok = keys.filter((k) => !(['react', 'delete'].includes(k) && !hasMsg(path)) && !(k === 'form' && inForm(path)) && !(k === 'runCommand' && !h.commands.length));
        if (!ok.length) continue;
        if (items.length) items.push('sep');
        items.push({ html: `<div class="bb-menu-h">${esc(t(g))}</div>` });
        for (const k of ok) items.push({ label: t(BLOCKS[k][1]), icon: BLOCKS[k][0], hint: t(BLOCKS[k][2]), action: () => { (get(x, path) || []).push(blank(k, path)); changed(); redrawEdit(); } });
      }
      return menuAt(btn, items, { align: 'above' });
    }
    if (act === 'up' || act === 'down' || act === 'rm') {
      const parts = at.split('.'), i = +parts.pop(), arr = get(x, parts.join('.'));
      if (act === 'rm') arr.splice(i, 1);
      else { const j = act === 'up' ? i - 1 : i + 1; [arr[i], arr[j]] = [arr[j], arr[i]]; }
      changed();
      return redrawEdit();
    }
    if (act === 'btn-add') { const a = get(x, at); (a.buttons ||= []).push({ id: uid(), label: '', emoji: '', style: 'primary', clickBy: 'all', actions: [] }); changed(); return redrawEdit(); }
    if (act === 'btn-rm') { get(x, at).buttons.splice(+btn.dataset.i, 1); changed(); return redrawEdit(); }
    if (act === 'q-add') { (get(x, at).fields ||= []).push({ label: '', long: false }); changed(); return redrawEdit(); }
    if (act === 'q-rm') { get(x, at).fields.splice(+btn.dataset.i, 1); changed(); return redrawEdit(); }
  };
  // typing: kept in the draft (the list on the left follows the name)
  const put = (e) => {
    const n = e.target;
    if (n.matches('[data-run]')) { if (e.type === 'change') { h.on = n.checked; changed(); draw(); } return; }
    if (n.dataset.set) { h[n.dataset.set] = n.value; return changed(); }
    if (n.dataset.scope) {
      const [m, k] = n.dataset.scope.split('.');
      ((h.scope ||= {})[m] ||= {})[k] = n.value;
      const sum = page.querySelector(`[data-scope-sum="${m}"]`);
      if (sum) sum.textContent = scopeSum(m);
      return changed();
    }
    if (n.dataset.mod) {
      if (e.type !== 'change') return;
      h.modules = n.checked ? [...new Set([...h.modules, n.dataset.mod])] : h.modules.filter((m) => m !== n.dataset.mod);
      n.closest('.bb-mod')?.classList.toggle('on', n.checked);
      n.closest('.bb-mod-cell')?.classList.toggle('on', n.checked);
      return changed();
    }
    const x = cur();
    if (!x) return;
    const val = n.type === 'checkbox' ? n.checked : n.type === 'number' ? Number(n.value) : n.value;
    const relist = e.type === 'change' && n.tagName === 'SELECT'; // (selects change what's shown)
    if (n.dataset.f) {
      const k = n.dataset.f;
      if (k === 'timerMode') { x.at = val === 'daily' ? x.at || '09:00' : ''; changed(); return redrawEdit(); }
      x[k] = k === 'name' ? String(val).toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '') : val;
      if (k === 'name' && n.value !== x.name) n.value = x.name;
      changed();
      redrawList();
      if (relist) redrawEdit();
      return;
    }
    if (n.dataset.opt != null) {
      const o = x.options[+n.dataset.opt];
      o[n.dataset.k] = n.dataset.k === 'name' ? String(val).toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '') : val;
      if (n.dataset.k === 'name' && n.value !== o.name) n.value = o.name;
      changed();
      if (e.type === 'change') redrawEdit(); // (the "who" lists and the {option.x} chips follow)
      return;
    }
    const target = n.dataset.a ? get(x, n.dataset.a) : n.dataset.b ? get(x, n.dataset.b) : n.dataset.q ? get(x, n.dataset.q)?.fields?.[+n.dataset.qi] : null;
    if (!target) return;
    target[n.dataset.k] = val;
    changed();
    if (n.dataset.b && n.dataset.k !== 'style') { const p = n.closest('.bb-btn')?.querySelector('.bb-btn-prev'); if (p) p.textContent = `${target.emoji ? target.emoji + ' ' : ''}${target.label || t('Button')}`; }
    if (relist || (n.dataset.b && n.dataset.k === 'style' && e.type === 'change')) redrawEdit();
  };
  page.oninput = put;
  page.onchange = put;
  page.onfocusin = (e) => { if (e.target.matches('.bb-edit textarea, .bb-edit input[data-k]:not([type=number]):not([type=checkbox])')) lastField = e.target; };
}
