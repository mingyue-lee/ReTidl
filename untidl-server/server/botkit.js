// The built-in bots: AutoMod (key "mee7", its old name), PBot, Turtle-bot, Dinasour and Tiketçi. They run inside ReTidl (no socket of their own) and
// are made of the same building blocks ("modules"): levels, welcome, moderation, automod, reaction roles, custom
// commands, logs, starboard, suggestions, tickets… Each bot has its own set of modules, commands and defaults
// (CATALOG below), a dashboard per server (Server Settings → Bots → the bot), and its own data per server.
//   D.botcfg[serverId][botKey]  = { moduleKey: { on, ...settings } }      (what the dashboard edits)
//   D.botdata[serverId][botKey] = { xp, cases, notes, reminders, giveaways, suggestions, afk, credits, birthdays, stars, tt, ... }
// Every bot speaks the server's chosen language (Utility → Language, Turkish unless changed): what a bot writes is given
// in English and Turkish (x.t('English', 'Türkçe', vars)); Chinese, Japanese, Korean, Spanish and Russian come from
// botlang/, looked up by the English text. Commands run from the message box ("/rank"), see bots.js. Things that happen in the
// server (a message, someone joining, a reaction) come in through the on* functions, called from index.js.
const crypto = require('crypto');
const LANG = require('./botlang');

// ---------------------------------------------------------------- the bots
const CATALOG = {
  mee7: {
    username: 'automod', displayName: 'AutoMod', color: '#4f8cff', prefix: '!', avatar: 'mee7',
    description: 'Levels and XP, rank cards and a leaderboard, welcome cards, moderation, automod, reaction roles, custom commands, timers, birthdays, giveaways and embeds.',
    modules: ['utility', 'levels', 'welcome', 'autorole', 'moderation', 'automod', 'reactionroles', 'custom', 'timers', 'birthdays', 'giveaways', 'embeds', 'logs'],
    commands: ['help', 'ping', 'rank', 'profile', 'levels', 'givexp', 'removexp', 'resetxp', 'warn', 'infractions', 'clearwarns', 'kick', 'ban', 'tempban', 'unban', 'mute', 'unmute', 'clear', 'slowmode', 'birthday', 'birthdays', 'giveaway', 'avatar', 'userinfo', 'serverinfo', 'say', 'poll'],
    rename: { purge: 'clear', warnings: 'infractions', leaderboard: 'levels', timeout: 'mute', levelprofile: 'profile' },
  },
  pbot: {
    username: 'pbot', displayName: 'PBot', color: '#7b5cff', prefix: '#', avatar: 'pbot',
    description: 'Welcome and goodbye images, an auto-responder, embeds, text and voice levels, auto roles, logs, colors, self-assignable roles, anti-raid, VIP protection, a starboard, automod, support tickets, credits and reputation.',
    modules: ['utility', 'welcome', 'custom', 'embeds', 'levels', 'autorole', 'logs', 'colors', 'reactionroles', 'antiraid', 'vip', 'starboard', 'automod', 'tickets', 'social', 'moderation'],
    commands: ['help', 'ping', 'avatar', 'user', 'server', 'roll', 'rank', 'top', 'profile', 'daily', 'credits', 'rep', 'color', 'colors', 'invite', 'ban', 'unban', 'kick', 'mute', 'unmute', 'warn', 'warnings', 'clear', 'lock', 'unlock', 'slowmode', 'role', 'ticket', 'close', 'add', 'say'],
    rename: { userinfo: 'user', serverinfo: 'server', leaderboard: 'top', purge: 'clear', timeout: 'mute' },
  },
  turtle: {
    username: 'turtlebot', displayName: 'Turtle-bot', color: '#2fbf71', prefix: '!', avatar: 'turtle',
    description: 'Reaction roles (unique, verify, reverse, binding, temporary), automod, logs, tags, embeds, a starboard, suggestions, welcome messages, auto roles, reminders, polls and moderation with cases.',
    modules: ['utility', 'reactionroles', 'automod', 'logs', 'custom', 'embeds', 'starboard', 'suggestions', 'welcome', 'autorole', 'reminders', 'moderation'],
    commands: ['help', 'ping', 'tag', 'tags', 'suggest', 'approve', 'deny', 'consider', 'remind', 'poll', 'choose', 'avatar', 'userinfo', 'serverinfo', 'roleinfo', 'warn', 'kick', 'ban', 'tempban', 'unban', 'mute', 'unmute', 'purge', 'case', 'reason', 'modlogs', 'slowmode', 'lock', 'unlock', 'role', 'say'],
    rename: { timeout: 'mute' },
  },
  dino: {
    username: 'dinasour', displayName: 'Dinasour', color: '#3aa6c4', prefix: '?', avatar: 'dino',
    description: 'Moderation with mod logs and notes, automod with automatic punishments, auto roles, joinable ranks, announcements, timers, reminders, custom commands, AFK, auto-delete, a starboard, action logs, new-account blocking and giveaways.',
    modules: ['utility', 'moderation', 'automod', 'autorole', 'ranks', 'welcome', 'timers', 'reminders', 'custom', 'afk', 'autodelete', 'starboard', 'logs', 'antiraid', 'giveaways'],
    commands: ['help', 'ping', 'warn', 'warnings', 'delwarn', 'mute', 'unmute', 'kick', 'ban', 'tempban', 'softban', 'unban', 'purge', 'lock', 'unlock', 'slowmode', 'role', 'note', 'notes', 'modlogs', 'rank', 'ranks', 'remindme', 'afk', 'giveaway', 'avatar', 'whois', 'serverinfo', 'membercount', 'roll', 'flip', 'randomcolor', '8ball', 'say'],
    rename: { userinfo: 'whois', timeout: 'mute', joinrank: 'rank', remind: 'remindme' },
  },
  tiketci: {
    username: 'tiketci', displayName: 'Tiketçi', color: '#f0b232', prefix: '$', avatar: 'tiketci',
    description: 'Support tickets: panels with buttons, ticket types, questions before opening, claiming, close confirmation, reopening, close requests, closing inactive tickets and transcripts you can open on the web.',
    modules: ['utility', 'tickettool'],
    commands: ['help', 'ping', 'say', 'new', 'close', 'closerequest', 'add', 'remove', 'rename', 'claim', 'unclaim', 'transcript', 'tickets'],
    rename: {},
  },
  dc: {
    username: 'dogrulukcesaret', displayName: 'Doğruluk Cesaret', color: '#7048e8', prefix: '!', avatar: 'dc',
    description: 'Truth or dare? /truth, /dare or /dc gives you a question, and buttons keep the game going. Lots of questions that are fine for everyone, and servers can add their own.',
    modules: ['utility', 'truthordare'],
    commands: ['help', 'ping', 'dogruluk', 'cesaret', 'dc', 'truth', 'dare'],
    rename: {},
  },
};

// ---------------------------------------------------------------- dashboard: modules and their settings
// field types: toggle text textarea number channel channels role roles select color emoji list (fields: [...])
const F = (key, type, label, extra = {}) => ({ key, type, label, ...extra });
const ACTIONS = [['none', 'Only delete the message'], ['warn', 'Delete and warn'], ['timeout', 'Delete and time out'], ['kick', 'Delete and kick'], ['ban', 'Delete and ban']];
const STYLES = [['primary', 'Blue'], ['secondary', 'Grey'], ['success', 'Green'], ['danger', 'Red']];
const MODULES = {
  utility: { name: 'Utility', icon: 'help', desc: 'Help, info and fun commands: avatar, user and server info, dice, polls…', fields: [F('lang', 'select', 'Language', { options: LANG.LANGS.map((l) => [l, LANG.NAMES[l]]) }), F('cmdChannels', 'channels', 'Channels where commands work (empty: all of them; moderators can use them anywhere)')] },
  levels: {
    name: 'Levels', icon: 'star', desc: 'Members earn XP by chatting and level up. Rank cards, a leaderboard and role rewards.',
    fields: [
      F('announce', 'select', 'Level-up announcement', { options: [['current', 'In the channel where they leveled up'], ['channel', 'In a specific channel'], ['dm', 'In a direct message'], ['off', 'Off']] }),
      F('channel', 'channel', 'Announcement channel', { show: ['announce', 'channel'] }),
      F('message', 'textarea', 'Level-up message', { hint: '{user} {user.name} {level} {server}' }),
      F('rate', 'select', 'XP rate', { options: [['0.25', 'x0.25'], ['0.5', 'x0.5'], ['1', 'x1'], ['1.5', 'x1.5'], ['2', 'x2'], ['3', 'x3']] }),
      F('voice', 'toggle', 'XP for time spent in voice channels', { only: ['pbot'] }),
      F('rewards', 'list', 'Role rewards', { add: 'Add a reward', fields: [F('level', 'number', 'Level', { min: 1, max: 500 }), F('role', 'role', 'Role')] }),
      F('stack', 'toggle', 'Keep the rewards of earlier levels'),
      F('noRoles', 'roles', "Roles that don't earn XP"),
      F('noChannels', 'channels', 'Channels where nobody earns XP'),
    ],
  },
  welcome: {
    name: 'Welcome & Goodbye', icon: 'personAdd', desc: 'Greet new members (with a welcome card) and say goodbye when they leave.',
    fields: [
      F('channel', 'channel', 'Welcome channel'),
      F('message', 'textarea', 'Welcome message', { hint: '{user} {user.name} {server} {count}' }),
      F('card', 'toggle', 'Send a welcome card'),
      F('cardTitle', 'text', 'Card title', { show: ['card', true] }),
      F('cardText', 'text', 'Card text', { show: ['card', true] }),
      F('cardColor', 'color', 'Card color', { show: ['card', true] }),
      F('dm', 'toggle', 'Also send a direct message'),
      F('dmMessage', 'textarea', 'Direct message', { show: ['dm', true] }),
      F('leave', 'toggle', 'Goodbye message'),
      F('leaveChannel', 'channel', 'Goodbye channel', { show: ['leave', true] }),
      F('leaveMessage', 'textarea', 'Goodbye message', { show: ['leave', true] }),
      F('ban', 'toggle', 'Announce bans', { only: ['dino'] }),
      F('banMessage', 'textarea', 'Ban message', { show: ['ban', true], only: ['dino'] }),
    ],
  },
  autorole: { name: 'Auto Roles', icon: 'shield', desc: 'Give roles to new members automatically.', fields: [F('roles', 'roles', 'Roles to give'), F('delay', 'number', 'Wait (minutes) before giving them', { min: 0, max: 1440, only: ['dino', 'turtle'] })] },
  moderation: {
    name: 'Moderation', icon: 'gavel', desc: 'Warn, mute, kick, ban, purge, lock… with cases, a mod log and automatic punishments.',
    fields: [
      F('logChannel', 'channel', 'Mod log channel'),
      F('dmUser', 'toggle', 'Tell members by DM when they are punished'),
      F('punish', 'list', 'Automatic punishments', { add: 'Add a punishment', fields: [F('warns', 'number', 'After this many warnings', { min: 1, max: 50 }), F('action', 'select', 'Do', { options: [['timeout', 'Time out'], ['kick', 'Kick'], ['ban', 'Ban']] }), F('minutes', 'number', 'Minutes (time out)', { min: 1, max: 40320 })] }),
    ],
  },
  automod: {
    name: 'Auto Moderation', icon: 'shield', desc: 'Delete bad words, links, invites, spam, caps and mass mentions automatically.',
    fields: [
      F('badwordsOn', 'toggle', 'Bad words'), F('badwords', 'textarea', 'Banned words (comma separated)', { show: ['badwordsOn', true] }),
      F('linksOn', 'toggle', 'Links'), F('linkAllow', 'textarea', 'Allowed sites (comma separated)', { show: ['linksOn', true] }),
      F('invitesOn', 'toggle', 'Server invites'),
      F('capsOn', 'toggle', 'Too many capital letters'), F('capsPercent', 'number', 'More than this % in capitals', { min: 50, max: 100, show: ['capsOn', true] }),
      F('mentionsOn', 'toggle', 'Mass mentions'), F('mentionsMax', 'number', 'Most mentions in one message', { min: 2, max: 50, show: ['mentionsOn', true] }),
      F('emojisOn', 'toggle', 'Emoji spam'), F('emojisMax', 'number', 'Most emoji in one message', { min: 3, max: 100, show: ['emojisOn', true] }),
      F('spamOn', 'toggle', 'Fast messages (spam)'), F('spamCount', 'number', 'Messages', { min: 3, max: 30, show: ['spamOn', true] }), F('spamSeconds', 'number', 'In this many seconds', { min: 2, max: 60, show: ['spamOn', true] }),
      F('dupOn', 'toggle', 'Repeated messages'), F('dupCount', 'number', 'Same message this many times', { min: 2, max: 20, show: ['dupOn', true] }),
      F('linesOn', 'toggle', 'Too many lines'), F('linesMax', 'number', 'Most lines', { min: 5, max: 100, show: ['linesOn', true] }),
      F('action', 'select', 'What happens', { options: ACTIONS }),
      F('minutes', 'number', 'Time out minutes', { min: 1, max: 40320, show: ['action', 'timeout'] }),
      F('ignoreRoles', 'roles', 'Ignored roles'), F('ignoreChannels', 'channels', 'Ignored channels'),
      F('logChannel', 'channel', 'Log channel'),
    ],
  },
  reactionroles: {
    name: 'Reaction Roles', icon: 'emoji', desc: 'Members pick roles by reacting to a message (or with buttons).',
    fields: [F('menus', 'list', 'Role menus', {
      add: 'Add a role menu',
      fields: [
        F('channel', 'channel', 'Channel'), F('title', 'text', 'Title'), F('description', 'textarea', 'Text'), F('color', 'color', 'Color'),
        F('style', 'select', 'Style', { options: [['reactions', 'Reactions'], ['buttons', 'Buttons']] }),
        F('mode', 'select', 'Mode', { options: [['normal', 'Normal: add and remove'], ['unique', 'Unique: only one role from this menu'], ['verify', 'Verify: can only be added'], ['drop', 'Drop: can only be removed'], ['reversed', 'Reversed: reacting removes the role'], ['binding', 'Binding: one pick, forever'], ['temp', 'Temporary: removed after a while']] }),
        F('minutes', 'number', 'Minutes (temporary)', { min: 1, max: 40320, show: ['mode', 'temp'] }),
        F('pairs', 'list', 'Roles', { add: 'Add a role', fields: [F('emoji', 'emoji', 'Emoji'), F('role', 'role', 'Role'), F('label', 'text', 'Label (buttons)')] }),
      ],
    })],
    note: 'Saving posts the menu (or updates it) in its channel.',
  },
  custom: {
    name: 'Custom Commands', icon: 'chat', desc: 'Your own commands and automatic replies, with variables.',
    fields: [
      F('prefix', 'text', 'Prefix', { max: 3 }),
      F('commands', 'list', 'Commands', {
        add: 'Add a command',
        fields: [
          F('trigger', 'text', 'Trigger'),
          F('mode', 'select', 'Works when', { options: [['command', 'The prefix + trigger is written'], ['exact', 'The message is exactly the trigger'], ['contains', 'The message contains the trigger'], ['startswith', 'The message starts with the trigger']] }),
          F('response', 'textarea', 'Reply', { hint: '{user} {user.name} {server} {channel} {args} {random:a|b|c}' }),
          F('dm', 'toggle', 'Reply by direct message'), F('deleteTrigger', 'toggle', "Delete the member's message"),
          F('addRoles', 'roles', 'Give roles'), F('removeRoles', 'roles', 'Take roles'),
        ],
      }),
    ],
  },
  timers: { name: 'Timers', icon: 'clock', desc: 'Send a message again and again, every few minutes.', fields: [F('list', 'list', 'Timers', { add: 'Add a timer', fields: [F('channel', 'channel', 'Channel'), F('message', 'textarea', 'Message'), F('minutes', 'number', 'Every (minutes)', { min: 5, max: 10080 })] })] },
  birthdays: { name: 'Birthdays', icon: 'gift', desc: 'Members save their birthday (/birthday 21-03); the bot wishes them a happy birthday.', fields: [F('channel', 'channel', 'Birthday channel'), F('message', 'textarea', 'Message', { hint: '{user} {user.name}' }), F('role', 'role', 'Birthday role (for the day)')] },
  giveaways: { name: 'Giveaways', icon: 'gift', desc: '/giveaway start 1d 1 Nitro… — members join with a button, winners are picked at the end.', fields: [] },
  embeds: {
    name: 'Embed Messages', icon: 'layers', desc: 'Rich messages with a title, color, picture and footer, sent by the bot.',
    fields: [F('list', 'list', 'Embeds', { add: 'Add an embed', fields: [F('channel', 'channel', 'Channel'), F('content', 'text', 'Text above'), F('title', 'text', 'Title'), F('description', 'textarea', 'Description'), F('color', 'color', 'Color'), F('image', 'text', 'Image link'), F('thumbnail', 'text', 'Small image link'), F('footer', 'text', 'Footer')] })],
    note: 'Saving sends the embeds (or updates the ones already sent).',
  },
  logs: { name: 'Logs', icon: 'history', desc: 'Everything that happens in the server, written in a log channel.', fields: [F('channel', 'channel', 'Log channel'), F('msgDelete', 'toggle', 'Deleted messages'), F('msgEdit', 'toggle', 'Edited messages'), F('joins', 'toggle', 'Members joining'), F('leaves', 'toggle', 'Members leaving'), F('bans', 'toggle', 'Bans and unbans'), F('roles', 'toggle', 'Role changes'), F('channels', 'toggle', 'Channels made or deleted'), F('mod', 'toggle', 'Timeouts and kicks')] },
  starboard: { name: 'Starboard', icon: 'star', desc: 'Messages that get enough stars are pinned to a starboard channel.', fields: [F('channel', 'channel', 'Starboard channel'), F('emoji', 'emoji', 'Emoji'), F('threshold', 'number', 'Stars needed', { min: 1, max: 100 }), F('self', 'toggle', 'Count your own star')] },
  suggestions: { name: 'Suggestions', icon: 'comment', desc: '/suggest posts an idea members vote on; moderators /approve or /deny it.', fields: [F('channel', 'channel', 'Suggestions channel'), F('logChannel', 'channel', 'Approved / denied ideas go to')] },
  reminders: { name: 'Reminders', icon: 'bell', desc: '/remind 2h drink water — the bot reminds you.', fields: [F('dm', 'toggle', 'Remind by direct message')] },
  afk: { name: 'AFK', icon: 'clock', desc: "/afk sleeping — when someone mentions you, the bot says you're away.", fields: [] },
  autodelete: { name: 'Auto Delete', icon: 'trash', desc: 'Delete messages in a channel after a while.', fields: [F('list', 'list', 'Channels', { add: 'Add a channel', fields: [F('channel', 'channel', 'Channel'), F('seconds', 'number', 'After (seconds)', { min: 5, max: 604800 }), F('keepMods', 'toggle', "Keep moderators' messages")] })] },
  antiraid: {
    name: 'Anti-Raid', icon: 'shield', desc: 'Stops raids: lots of people joining at once, and brand-new accounts.',
    fields: [
      F('joins', 'number', 'Raid: this many joins', { min: 3, max: 100 }), F('seconds', 'number', 'Within (seconds)', { min: 5, max: 600 }),
      F('action', 'select', 'Then, newcomers for 10 minutes are', { options: [['alert', 'Only reported'], ['timeout', 'Timed out'], ['kick', 'Kicked'], ['ban', 'Banned']] }),
      F('minAge', 'number', 'Accounts younger than (days)', { min: 0, max: 365 }), F('ageAction', 'select', 'Are', { options: [['off', 'Let in'], ['kick', 'Kicked'], ['ban', 'Banned']] }),
      F('alertChannel', 'channel', 'Report to channel'),
    ],
  },
  vip: { name: 'VIP Protection', icon: 'crown', desc: 'A moderator who kicks or bans too many people in an hour loses their roles.', fields: [F('max', 'number', 'Most kicks + bans per hour', { min: 1, max: 100 }), F('logChannel', 'channel', 'Report to channel')] },
  colors: { name: 'Colors', icon: 'sparkle', desc: 'Members pick a name color with /color 3.', fields: [F('roles', 'roles', 'Color roles (in order)')] },
  ranks: { name: 'Joinable Ranks', icon: 'shield', desc: 'Roles members can join and leave with /rank.', fields: [F('roles', 'roles', 'Joinable roles')] },
  tickets: {
    name: 'Tickets', icon: 'ticket', desc: 'A button that opens a private channel between a member and the staff.',
    fields: [F('panelChannel', 'channel', 'Panel channel'), F('title', 'text', 'Panel title'), F('description', 'textarea', 'Panel text'), F('button', 'text', 'Button text'), F('supportRoles', 'roles', 'Staff roles'), F('welcome', 'textarea', 'First message in a ticket', { hint: '{user}' }), F('logChannel', 'channel', 'Transcripts go to')],
    note: 'Saving sends the panel in its channel.',
  },
  social: { name: 'Credits & Reputation', icon: 'gem', desc: '/daily credits, /credits to send them, /rep, and /profile cards.', fields: [] },
  truthordare: {
    name: 'Truth or Dare', icon: 'sparkle', desc: '/dogruluk, /cesaret and /dc give a question; buttons keep the game going. Add your own questions too.',
    fields: [
      F('builtin', 'toggle', "Use ReTidl's questions (safe for everyone)"),
      F('truths', 'textarea', 'Your own truth questions (one per line)'),
      F('dares', 'textarea', 'Your own dares (one per line)'),
    ],
  },
  // (Bot Builder bots only: /say on its own, without the rest of the general commands)
  say: { name: 'Say', icon: 'chat', desc: '/say — the bot writes your message, here or in another channel (needs Manage Messages).', fields: [], builderOnly: true },
  tickettool: {
    name: 'Ticket Panels', icon: 'ticket', desc: 'Panels with buttons that open private ticket channels: ticket types, questions, claiming, transcripts.',
    fields: [
      F('panels', 'list', 'Panels', {
        add: 'Add a panel',
        fields: [
          F('channel', 'channel', 'Channel'), F('title', 'text', 'Title'), F('description', 'textarea', 'Text'), F('color', 'color', 'Color'),
          F('buttons', 'list', 'Ticket types (buttons)', {
            add: 'Add a ticket type',
            fields: [
              F('label', 'text', 'Button text', { max: 80 }), F('emoji', 'emoji', 'Emoji'), F('style', 'select', 'Button color', { options: STYLES }),
              F('category', 'text', 'Category for its tickets'), F('name', 'text', 'Channel name', { hint: '{number} {username} {type}' }),
              F('supportRoles', 'roles', 'Staff roles for this type'),
              F('welcome', 'textarea', 'First message', { hint: '{user} {type} {server}' }),
              F('questions', 'textarea', 'Questions before opening (one per line, at most 5)'),
            ],
          }),
        ],
      }),
      F('supportRoles', 'roles', 'Staff roles (every ticket)'),
      F('logChannel', 'channel', 'Logs and transcripts go to'),
      F('maxOpen', 'number', 'Open tickets per member', { min: 1, max: 10 }),
      F('claim', 'toggle', 'Staff can claim tickets'),
      F('confirm', 'toggle', 'Ask before closing'),
      F('ping', 'toggle', 'Mention the staff roles in new tickets'),
      F('autoTranscript', 'toggle', 'Save a transcript when a ticket is closed'),
      F('dmTranscript', 'toggle', 'Send the transcript to the member too'),
      F('autoClose', 'number', 'Close tickets with no messages after (hours, 0 = never)', { min: 0, max: 720 }),
    ],
    note: 'Saving sends the panels (or updates them) in their channels.',
  },
};

const DEFAULTS = {
  utility: { on: true, lang: 'tr', cmdChannels: [] },
  levels: { on: true, announce: 'current', channel: '', message: '', rate: '1', voice: false, rewards: [], stack: true, noRoles: [], noChannels: [] },
  welcome: { on: false, channel: '', message: '', card: true, cardTitle: '', cardText: '', cardColor: '#5865f2', dm: false, dmMessage: '', leave: false, leaveChannel: '', leaveMessage: '', ban: false, banMessage: '' },
  autorole: { on: false, roles: [], delay: 0 },
  moderation: { on: true, logChannel: '', dmUser: true, punish: [] },
  automod: { on: false, badwordsOn: false, badwords: '', linksOn: false, linkAllow: 'youtube.com, youtu.be, tenor.com', invitesOn: true, capsOn: false, capsPercent: 70, mentionsOn: true, mentionsMax: 5, emojisOn: false, emojisMax: 15, spamOn: true, spamCount: 5, spamSeconds: 5, dupOn: false, dupCount: 3, linesOn: false, linesMax: 20, action: 'none', minutes: 10, ignoreRoles: [], ignoreChannels: [], logChannel: '' },
  reactionroles: { on: true, menus: [] },
  custom: { on: true, prefix: '!', commands: [] },
  timers: { on: false, list: [] },
  birthdays: { on: false, channel: '', message: '', role: '' },
  giveaways: { on: true },
  say: { on: true },
  truthordare: { on: true, builtin: true, truths: '', dares: '' },
  embeds: { on: true, list: [] },
  logs: { on: false, channel: '', msgDelete: true, msgEdit: true, joins: true, leaves: true, bans: true, roles: true, channels: true, mod: true },
  starboard: { on: false, channel: '', emoji: '⭐', threshold: 3, self: false },
  suggestions: { on: true, channel: '', logChannel: '' },
  reminders: { on: true, dm: false },
  afk: { on: true },
  autodelete: { on: false, list: [] },
  antiraid: { on: false, joins: 10, seconds: 10, action: 'alert', minAge: 0, ageAction: 'off', alertChannel: '' },
  vip: { on: false, max: 5, logChannel: '' },
  colors: { on: false, roles: [] },
  ranks: { on: false, roles: [] },
  tickets: { on: false, panelChannel: '', title: '', description: '', button: '', supportRoles: [], welcome: '', logChannel: '' },
  social: { on: true },
  tickettool: { on: true, panels: [], supportRoles: [], logChannel: '', maxOpen: 1, claim: true, confirm: true, ping: true, autoTranscript: true, dmTranscript: true, autoClose: 0 },
};
// Which channels a module works in (its dashboard: "Only works in…" and "Never works in…"): every module that reacts to
// messages or has commands. Modules that don't act in a chat channel (welcome, roles on joining, anti-raid, logs,
// birthdays, timers) have their own channel settings instead.
const NO_SCOPE = ['utility', 'welcome', 'autorole', 'antiraid', 'logs', 'birthdays', 'timers'];
for (const [k, m] of Object.entries(MODULES)) {
  if (NO_SCOPE.includes(k)) continue;
  m.fields = [...(m.fields || []), F('onlyIn', 'channels', 'Only works in these channels (empty: in every channel)'), F('notIn', 'channels', 'Never works in these channels')];
  if (DEFAULTS[k]) Object.assign(DEFAULTS[k], { onlyIn: [], notIn: [] });
}
// texts the dashboard starts with, in each language (switching the language swaps the ones nobody changed)
const TEXTS = {
  'levels.message': ['GG {user}, you just advanced to level {level}!', 'Tebrikler {user}, {level}. seviyeye ulaştın!'],
  'welcome.message': ['Hey {user}, welcome to **{server}**!', 'Selam {user}, **{server}** sunucusuna hoş geldin!'],
  'welcome.cardTitle': ['WELCOME', 'HOŞ GELDİN'],
  'welcome.cardText': ['Member #{count}', '{count}. üye'],
  'welcome.leaveMessage': ['**{user.name}** just left the server.', '**{user.name}** sunucudan ayrıldı.'],
  'welcome.banMessage': ['**{user.name}** was banned.', '**{user.name}** yasaklandı.'],
  'birthdays.message': ['Happy birthday {user}! 🎂', 'Doğum günün kutlu olsun {user}! 🎂'],
  'tickets.title': ['Support', 'Destek'],
  'tickets.description': ['Click the button to open a ticket. Our staff will be with you soon.', 'Talep açmak için butona tıkla. Ekibimiz kısa sürede seninle ilgilenecek.'],
  'tickets.button': ['Open a ticket', 'Talep aç'],
  'tickets.welcome': ['Hi {user}! Tell us what you need; staff will answer here.', 'Merhaba {user}! Neye ihtiyacın olduğunu yaz; ekip burada cevap verecek.'],
};

module.exports = function botkit(api) {
  const { D, store, R, str, pub } = api;
  D.botcfg ||= {};
  D.botdata ||= {};

  // ---------------------------------------------------------------- config, data, language
  // ReTidl's own bots, and Bot Builder bots that switched modules on ("h:<botId>", added by setHosted; they run only
  // while hooks.live says the bot may run: its owner has Tide Pro)
  const BUILTIN = Object.keys(CATALOG);
  const hooks = { live: () => false };
  const keyOf = (botId) => Object.keys(CATALOG).find((k) => idOf(k) === botId) || null;
  const idOf = (key) => (key.startsWith('h:') ? key.slice(2) : D.builtinBots?.[key]);
  const inServer = (s, key) => !!idOf(key) && s.members.includes(idOf(key)) && (!key.startsWith('h:') || hooks.live(idOf(key)));
  function cfgOf(sid, key) {
    const all = ((D.botcfg[sid] ||= {})[key] ||= {});
    for (const m of CATALOG[key].modules) {
      all[m] = { ...JSON.parse(JSON.stringify(DEFAULTS[m])), ...(all[m] || {}) };
      if (m === 'custom' && !all[m].prefixSet) { all[m].prefix = CATALOG[key].prefix; all[m].prefixSet = true; }
    }
    // the starting texts in the bot's language (texts saved before languages existed were English: swapped once)
    if (!all._langInit) { all._langInit = true; swapTexts(all, LANG.norm(all.utility.lang)); }
    return all;
  }
  function swapTexts(all, lang) {
    for (const [path, pair] of Object.entries(TEXTS)) {
      const [mod, k] = path.split('.');
      if (!all[mod]) continue;
      if (!all[mod][k] || LANG.allForms(...pair).includes(all[mod][k])) all[mod][k] = LANG.pick(lang, pair[0], pair[1]);
    }
  }
  const langOf = (sid, key) => LANG.norm(cfgOf(sid, key).utility.lang);
  const sub = (s, v = {}) => String(s).replace(/\{(\w+)\}/g, (a, k) => (k in v ? v[k] : a));
  /** what a bot says, in its language: T('Hi {name}', 'Selam {name}', { name }) */
  const tOf = (lang) => (en, tr, v) => sub(LANG.pick(lang, en, tr), v);
  const tFor = (s, key) => tOf(langOf(s.id, key));
  const on = (sid, key, mod) => CATALOG[key].modules.includes(mod) && cfgOf(sid, key)[mod].on;
  const dataOf = (sid, key) => ((D.botdata[sid] ||= {})[key] ||= {});
  const botsWith = (s, mod) => Object.keys(CATALOG).filter((k) => inServer(s, k) && on(s.id, k, mod));

  // ---------------------------------------------------------------- small helpers
  const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const user = (id) => D.users[id];
  const nameOf = (id) => { const u = user(id); return u ? u.displayName || u.username : '?'; };
  const at = (id) => `@${user(id)?.username || 'unknown'}`;
  const chan = (id) => D.channels[id];
  const textChan = (s, id) => { const c = chan(id); return c && c.serverId === s.id && (c.type === 'text' || c.type === 'forum') ? c : null; };
  const role = (s, id) => s.roles.find((r) => r.id === id);
  const color = (hex, dflt = '#5865f2') => (/^#[0-9a-f]{6}$/i.test(hex || '') ? hex : dflt);
  const date = (t, lang) => new Date(t).toLocaleDateString(LANG.LOCALE[lang] || 'tr-TR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Istanbul' });
  function ago(t, lang) {
    const T = tOf(lang), d = Math.floor((Date.now() - t) / 86400e3);
    if (d < 1) return T('today', 'bugün');
    if (d === 1) return T('yesterday', 'dün');
    if (d < 60) return T('{n} days ago', '{n} gün önce', { n: d });
    if (d < 730) return T('{n} months ago', '{n} ay önce', { n: Math.floor(d / 30) });
    return T('{n} years ago', '{n} yıl önce', { n: Math.floor(d / 365) });
  }
  /** "10m", "2h30m", "1d", "1w" (and Turkish: 10dk, 2sa, 1g, 1hf, 30sn) → ms (null when it isn't a duration) */
  const UNITS = { s: 1e3, sn: 1e3, m: 60e3, dk: 60e3, h: 3600e3, sa: 3600e3, d: 86400e3, g: 86400e3, w: 604800e3, hf: 604800e3, mo: 2592e6, ay: 2592e6 };
  function duration(v) {
    const t = String(v || '').toLowerCase();
    if (!/^(\d+(mo|ay|sn|dk|sa|hf|s|m|h|d|g|w))+$/.test(t)) return null;
    let ms = 0;
    for (const [, n, u] of t.matchAll(/(\d+)(mo|ay|sn|dk|sa|hf|s|m|h|d|g|w)/g)) ms += Number(n) * UNITS[u];
    return ms || null;
  }
  function human(ms, lang) {
    const parts = [];
    for (const [u, en, tr] of [[86400e3, 'day', 'gün'], [3600e3, 'hour', 'saat'], [60e3, 'minute', 'dakika'], [1e3, 'second', 'saniye']]) {
      const n = Math.floor(ms / u);
      if (n) { parts.push(LANG.unit(lang, en, n) || `${n} ${lang === 'en' ? en + (n > 1 ? 's' : '') : tr}`); ms -= n * u; }
      if (parts.length === 2) break;
    }
    return parts.join(' ') || tOf(lang)('0 seconds', '0 saniye');
  }
  /** {user} {user.name} {server} {count} {level} {channel} {args} {random:a|b} in a template someone wrote */
  function fill(tpl, v = {}) {
    const u = v.uid && user(v.uid);
    const map = {
      user: u ? at(u.id) : '', 'user.name': u ? u.displayName || u.username : '', 'user.username': u?.username || '', 'user.id': u?.id || '', 'user.mention': u ? at(u.id) : '',
      server: v.s?.name || '', 'server.name': v.s?.name || '', count: String(v.s?.members.length || ''), 'server.members': String(v.s?.members.length || ''), channel: v.c ? `#${v.c.name}` : '',
      level: v.level ?? '', xp: v.xp ?? '', args: v.args || '', date: date(Date.now(), 'tr'), type: v.type || '', number: v.number || '', username: u?.username || '',
    };
    const args = String(v.args || '').split(/\s+/);
    return String(tpl || '').replace(/\{random:([^}]*)\}/g, (_, o) => { const opts = o.split('|'); return opts[rand(0, opts.length - 1)]; })
      .replace(/\{args\.(\d)\}/g, (_, i) => args[Number(i) - 1] || '')
      .replace(/\{([a-z.]+)\}/g, (all, k) => (k in map ? map[k] : all));
  }
  const embed = (o) => ({ color: o.color || '#5865f2', ...o });
  const post = (key, channelId, msg) => (chan(channelId) ? api.addMessage(channelId, { authorId: idOf(key), ...msg }) : null);
  const dm = (key, to, msg) => { if (!user(to)?.bot) api.dmNote(idOf(key), to, msg); };
  const notice = (key, channelId, content, ms = 6000) => { const m = post(key, channelId, { content }); if (m) setTimeout(() => api.removeMessages(chan(channelId), [m.id]), ms).unref?.(); };
  const can = (s, uid, perm) => R.has(s, uid, perm);
  const isMod = (s, uid) => can(s, uid, 'manageMessages') || can(s, uid, 'administrator');
  /** the bot's commands only work in some channels (Utility → command channels): null when this one is fine, else
   *  the channels where they do (moderators and the owner can use them anywhere) */
  function cmdChannelsFor(s, key, c, uid) {
    const list = (cfgOf(s.id, key).utility?.cmdChannels || []).filter((id) => chan(id)?.serverId === s.id);
    if (!list.length || list.includes(c.id) || s.ownerId === uid || isMod(s, uid)) return null;
    return list;
  }
  /** may a module work in this channel? (its "Only works in" / "Never works in" settings) */
  const nameList = (v) => String(v || '').split(',').map((x) => x.trim().replace(/^#/, '').toLowerCase()).filter(Boolean);
  /** a Bot Builder bot's own "works in" for a module, by channel name (set in the builder, for every server) */
  function hostedScope(key, mod, c) {
    const x = CATALOG[key]?.hosted && CATALOG[key].scope?.[mod];
    if (!x || !c) return true;
    const nm = String(c.name || '').toLowerCase();
    const only = nameList(x.only);
    return !nameList(x.not).includes(nm) && (!only.length || only.includes(nm));
  }
  function inScope(s, key, mod, c) {
    if (!hostedScope(key, mod, c)) return false;
    const m = cfgOf(s.id, key)[mod];
    if (!m || NO_SCOPE.includes(mod) || !c) return true;
    const mine = (list) => (list || []).filter((id) => chan(id)?.serverId === s.id);
    const only = mine(m.onlyIn);
    return !mine(m.notIn).includes(c.id) && (!only.length || only.includes(c.id));
  }
  /** a module's command in a channel where it doesn't work: null when it does, else the channels where it does
   *  ([] = none listed, only "never here"). Moderators and the owner can use it anywhere, as with command channels */
  function moduleScopeFor(s, key, mod, c, uid) {
    if (!mod || inScope(s, key, mod, c) || s.ownerId === uid || isMod(s, uid)) return null;
    const hosted = CATALOG[key]?.hosted && nameList(CATALOG[key].scope?.[mod]?.only);
    if (hosted?.length) return s.channels.filter((id) => hosted.includes(String(chan(id)?.name || '').toLowerCase()));
    return (cfgOf(s.id, key)[mod]?.onlyIn || []).filter((id) => chan(id)?.serverId === s.id);
  }
  const userCard = (id) => { const u = pub(id); return u && { id: u.id, username: u.username, displayName: u.displayName, avatar: u.avatar, avatarColor: u.avatarColor }; };
  const PERM_TR = { manageServer: 'Sunucuyu Yönet', manageRoles: 'Rolleri Yönet', manageMessages: 'Mesajları Yönet', kickMembers: 'Üyeleri At', muteMembers: 'Üyelere Zaman Aşımı Uygula', banMembers: 'Üyeleri Yasakla', manageChannels: 'Kanalları Yönet', administrator: 'Yönetici', createInvite: 'Davet Oluştur', sendMessages: 'Mesaj Gönder', attachFiles: 'Dosya Ekle', addReactions: 'Tepki Ekle', connectVoice: 'Sese Bağlan', mentionEveryone: "@everyone'dan Bahset", voiceMute: 'Seste Sustur' };
  const permEn = (p) => p.replace(/([A-Z])/g, ' $1').replace(/^./, (x) => x.toUpperCase());
  const permName = (p, lang) => (lang === 'tr' ? PERM_TR[p] || p : LANG.pick(lang, permEn(p), permEn(p)));
  const CASE_TR = { warn: 'UYARI', timeout: 'ZAMAN AŞIMI', kick: 'ATMA', ban: 'YASAK', tempban: 'GEÇİCİ YASAK', softban: 'YUMUŞAK YASAK', unban: 'YASAK KALDIRMA', untimeout: 'ZAMAN AŞIMI BİTTİ', note: 'NOT', purge: 'TEMİZLEME' };
  const caseName = (type, lang) => (lang === 'tr' ? CASE_TR[type] || type.toUpperCase() : LANG.pick(lang, type.toUpperCase(), type.toUpperCase()));
  const eph = (content) => ({ ephemeral: true, content });

  // ---------------------------------------------------------------- levels
  const need = (l) => 5 * l * l + 50 * l + 100;
  function levelOf(total) { let l = 0; while (total >= need(l)) { total -= need(l); l++; } return { level: l, into: total, need: need(l) }; }
  const xpOf = (sid, key, uid) => (dataOf(sid, key).xp ||= {})[uid] ||= { xp: 0, msgs: 0, last: 0 };
  function rankOf(sid, key, uid) {
    const list = Object.entries(dataOf(sid, key).xp || {}).filter(([id]) => D.servers[sid]?.members.includes(id)).sort((a, b) => b[1].xp - a[1].xp);
    return list.findIndex(([id]) => id === uid) + 1 || list.length + 1;
  }
  function addXp(s, key, uid, amount, c) {
    const x = xpOf(s.id, key, uid);
    const before = levelOf(x.xp).level;
    x.xp = Math.max(0, x.xp + amount);
    const after = levelOf(x.xp).level;
    if (after !== before) { giveRewards(s, key, uid, after); if (after > before) levelUp(s, key, uid, after, c); }
    store.touch();
  }
  function levelUp(s, key, uid, level, c) {
    const cfg = cfgOf(s.id, key).levels;
    const text = fill(cfg.message, { uid, s, level });
    if (cfg.announce === 'off') return;
    if (cfg.announce === 'dm') return dm(key, uid, { content: `${text}\n— ${s.name}` });
    const ch = cfg.announce === 'channel' ? textChan(s, cfg.channel) : c;
    if (ch) post(key, ch.id, { content: text });
  }
  function giveRewards(s, key, uid, level) {
    const cfg = cfgOf(s.id, key).levels;
    const rewards = (cfg.rewards || []).filter((r) => role(s, r.role)).sort((a, b) => a.level - b.level);
    if (!rewards.length) return;
    const earned = rewards.filter((r) => r.level <= level);
    const keep = cfg.stack ? earned.map((r) => r.role) : earned.slice(-1).map((r) => r.role);
    const mine = new Set(s.memberRoles[uid] || []);
    let changed = false;
    for (const r of rewards.map((x) => x.role)) {
      const want = keep.includes(r);
      if (want !== mine.has(r) && botCanRole(s, key, r)) { want ? mine.add(r) : mine.delete(r); changed = true; }
    }
    if (changed) setRoles(s, uid, [...mine]);
  }
  function onMessageLevels(s, key, c, m) {
    const cfg = cfgOf(s.id, key).levels;
    if ((cfg.noChannels || []).includes(c.id) || (s.memberRoles[m.authorId] || []).some((r) => (cfg.noRoles || []).includes(r))) return;
    const x = xpOf(s.id, key, m.authorId);
    x.msgs++;
    if (Date.now() - x.last < 60e3) return;
    x.last = Date.now();
    addXp(s, key, m.authorId, Math.round(rand(15, 25) * Number(cfg.rate || 1)), c);
  }
  const rankCard = (s, key, uid) => {
    const x = xpOf(s.id, key, uid), lv = levelOf(x.xp);
    return { card: { kind: 'rank', user: userCard(uid), level: lv.level, rank: rankOf(s.id, key, uid), xp: lv.into, need: lv.need, total: x.xp, msgs: x.msgs, color: CATALOG[key].color } };
  };

  // ---------------------------------------------------------------- roles (as the bot)
  const botCanRole = (s, key, roleId) => R.roleRank(s, roleId) < R.rank(s, idOf(key)) && !role(s, roleId)?.managed;
  function setRoles(s, uid, ids) {
    const before = [...(s.memberRoles[uid] || [])];
    s.memberRoles[uid] = [...new Set(ids)].filter((id) => role(s, id));
    if (!s.memberRoles[uid].length) delete s.memberRoles[uid];
    store.save();
    api.emitServer(s);
    onRoles(s, uid, before, s.memberRoles[uid] || [], null);
  }
  const addRole = (s, uid, roleId) => setRoles(s, uid, [...(s.memberRoles[uid] || []), roleId]);
  const removeRole = (s, uid, roleId) => setRoles(s, uid, (s.memberRoles[uid] || []).filter((r) => r !== roleId));
  const hasRole = (s, uid, roleId) => (s.memberRoles[uid] || []).includes(roleId);

  // ---------------------------------------------------------------- moderation (cases)
  function addCase(s, key, type, target, mod, reason, extra = {}) {
    const d = dataOf(s.id, key), lang = langOf(s.id, key), T = tOf(lang);
    d.cases ||= [];
    d.caseNo = (d.caseNo || 0) + 1;
    const cs = { n: d.caseNo, type, user: target, mod, reason: reason || '', at: Date.now(), ...extra };
    d.cases.push(cs);
    if (d.cases.length > 5000) d.cases.splice(0, d.cases.length - 5000);
    store.save();
    const log = textChan(s, cfgOf(s.id, key).moderation?.logChannel);
    const colors = { warn: '#faa61a', timeout: '#faa61a', kick: '#e67e22', ban: '#ed4245', tempban: '#ed4245', softban: '#ed4245', unban: '#3ba55c', untimeout: '#3ba55c', note: '#5865f2', purge: '#5865f2' };
    if (log) post(key, log.id, { embed: embed({ color: colors[type] || '#5865f2', title: T('Case {n} | {type}', 'Vaka {n} | {type}', { n: cs.n, type: caseName(type, lang) }), fields: [{ name: T('User', 'Kullanıcı'), value: `${at(target)} (${nameOf(target)})`, inline: true }, { name: T('Moderator', 'Moderatör'), value: at(mod), inline: true }, ...(extra.duration ? [{ name: T('Length', 'Süre'), value: human(extra.duration, lang), inline: true }] : []), { name: T('Reason', 'Sebep'), value: cs.reason || T('No reason given', 'Sebep belirtilmedi') }], footer: `ID: ${target}`, ts: cs.at }) });
    return cs;
  }
  function tellUser(s, key, uid, what, reason, ms) {
    if (!cfgOf(s.id, key).moderation?.dmUser) return;
    const lang = langOf(s.id, key), T = tOf(lang);
    const words = { warned: ['warned', 'uyarıldın'], 'timed out': ['timed out', 'zaman aşımına alındın'], kicked: ['kicked', 'atıldın'], banned: ['banned', 'yasaklandın'] }[what];
    dm(key, uid, { embed: embed({ color: '#ed4245', description: T('You were **{what}** in **{server}**{len}.{why}', '**{server}** sunucusunda **{what}**{len}.{why}', { what: LANG.pick(lang, words[0], words[1]), server: s.name, len: ms ? T(' for {t}', ' ({t})', { t: human(ms, lang) }) : '', why: reason ? T('\nReason: {r}', '\nSebep: {r}', { r: reason }) : '' }) }) });
  }
  const modCheck = (x, target) => {
    const { s, key, uid, t: T } = x;
    if (target === uid) return T("You can't do that to yourself.", 'Bunu kendine yapamazsın.');
    if (target === s.ownerId) return T("You can't do that to the server owner.", 'Bunu sunucu sahibine yapamazsın.');
    if (!s.members.includes(target)) return null;
    if (!R.outranks(s, uid, target)) return T('You can only do that to members below your highest role.', 'Bunu yalnızca en yüksek rolünün altındaki üyelere yapabilirsin.');
    if (!R.outranks(s, idOf(key), target)) return T('My role is not high enough. Move the {bot} role above theirs.', 'Rolüm yeterince yüksek değil. {bot} rolünü onun rolünün üstüne taşı.', { bot: CATALOG[key].displayName });
    return null;
  };
  function timeout(s, key, target, mod, ms, reason) {
    s.mutes[target] = { reason: reason || '', by: mod, at: Date.now(), until: Date.now() + ms };
    store.save();
    api.emitServer(s);
    if (ms < 2e9) setTimeout(() => D.servers[s.id] && api.emitServer(s), ms + 1000).unref?.();
  }
  function ban(s, target, mod, reason, ms) {
    s.bans[target] = { reason: reason || '', by: mod, at: Date.now(), until: ms ? Date.now() + ms : null };
    if (s.members.includes(target)) api.removeMember(s, target, 'ban');
    else store.save();
    onBan(s, target, mod, reason);
  }
  function warn(s, key, target, mod, reason) {
    const cs = addCase(s, key, 'warn', target, mod, reason);
    tellUser(s, key, target, 'warned', reason);
    const n = (dataOf(s.id, key).cases || []).filter((x) => x.type === 'warn' && x.user === target && !x.removed).length;
    const p = (cfgOf(s.id, key).moderation?.punish || []).filter((x) => Number(x.warns) === n).pop();
    if (p && s.members.includes(target) && R.outranks(s, idOf(key), target)) {
      const why = tFor(s, key)('Reached {n} warnings', '{n} uyarıya ulaştı', { n });
      if (p.action === 'timeout') { const ms = (Number(p.minutes) || 10) * 60e3; timeout(s, key, target, idOf(key), ms, why); addCase(s, key, 'timeout', target, idOf(key), why, { duration: ms }); }
      if (p.action === 'kick') { addCase(s, key, 'kick', target, idOf(key), why); api.removeMember(s, target, 'kick'); }
      if (p.action === 'ban') { addCase(s, key, 'ban', target, idOf(key), why); ban(s, target, idOf(key), why); }
    }
    return { cs, n };
  }

  // ---------------------------------------------------------------- the commands
  // option types: user role channel number duration word text (rest of the line); "?" = optional
  // desc: [English, Türkçe]; x = { s, c, uid, key, t, lang }
  const why = (x, r) => (r ? x.t(' Reason: {r}', ' Sebep: {r}', { r }) : '');
  const CMD = {
    help: { desc: ['Everything I can do', 'Yapabildiğim her şey'], run: (x) => {
      const list = commandsOf(x.key, x.s).map((c) => `\`/${c.name}${c.usage ? ' ' + c.usage : ''}\` — ${c.desc}`);
      let text = '';
      for (const l of list) { if ((text + l).length > 3900) break; text += l + '\n'; }
      return { ephemeral: true, embed: embed({ color: CATALOG[x.key].color, title: x.t('{bot} commands', '{bot} komutları', { bot: CATALOG[x.key].displayName }), description: text, footer: x.t('Settings: Server Settings → Bots → {bot}', 'Ayarlar: Sunucu Ayarları → Botlar → {bot}', { bot: CATALOG[x.key].displayName }) }) };
    } },
    ping: { desc: ['Is the bot awake?', 'Bot uyanık mı?'], run: () => ({ content: `🏓 Pong! ${rand(18, 45)}ms` }) },
    avatar: { desc: ["Someone's profile picture", 'Birinin profil resmi'], opts: 'user?', run: (x, [u]) => { const p = pub(u || x.uid); return { embed: embed({ title: x.t("{name}'s avatar", '{name} avatarı', { name: p.displayName || p.username }), image: p.avatar || '/avatars/default-0.png' }) }; } },
    userinfo: { desc: ['About a member', 'Bir üye hakkında'], opts: 'user?', run: (x, [u]) => {
      const id = u || x.uid, p = user(id), roles = R.rolesOf(x.s, id);
      return { embed: embed({ color: R.colorOf?.(x.s, id) || '#5865f2', author: { name: p.username, icon: p.avatar || '' }, thumbnail: p.avatar || '', description: at(id), fields: [{ name: x.t('Account made', 'Hesap açılışı'), value: `${date(p.createdAt, x.lang)} (${ago(p.createdAt, x.lang)})`, inline: true }, { name: x.t('Roles', 'Roller'), value: roles.map((r) => `<@&${r.id}>`).join(' ') || x.t('None', 'Yok') }, ...(x.s.ownerId === id ? [{ name: x.t('Server owner', 'Sunucu sahibi'), value: '👑', inline: true }] : [])], footer: `ID: ${id}` }) };
    } },
    serverinfo: { desc: ['About this server', 'Bu sunucu hakkında'], run: (x) => {
      const s = x.s, chans = s.channels.map(chan).filter(Boolean);
      return { embed: embed({ title: s.name, thumbnail: s.icon || '', fields: [{ name: x.t('Owner', 'Sahip'), value: at(s.ownerId), inline: true }, { name: x.t('Members', 'Üyeler'), value: String(s.members.length), inline: true }, { name: x.t('Online', 'Çevrimiçi'), value: String(s.members.filter((m) => api.presence(m) !== 'offline').length), inline: true }, { name: x.t('Channels', 'Kanallar'), value: x.t('{a} text · {b} voice', '{a} yazı · {b} ses', { a: chans.filter((c) => c.type !== 'voice').length, b: chans.filter((c) => c.type === 'voice').length }), inline: true }, { name: x.t('Roles', 'Roller'), value: String(s.roles.length), inline: true }, { name: x.t('Made', 'Kuruluş'), value: date(s.createdAt, x.lang), inline: true }], footer: `ID: ${s.id}` }) };
    } },
    roleinfo: { desc: ['About a role', 'Bir rol hakkında'], opts: 'role', run: (x, [r]) => { const ro = role(x.s, r); return { embed: embed({ color: color(ro.color), title: ro.name, fields: [{ name: x.t('Members', 'Üyeler'), value: String(Object.values(x.s.memberRoles).filter((l) => l.includes(r)).length), inline: true }, { name: x.t('Color', 'Renk'), value: ro.color || x.t('none', 'yok'), inline: true }, { name: x.t('Can be mentioned', 'Etiketlenebilir'), value: ro.mentionable ? x.t('Yes', 'Evet') : x.t('No', 'Hayır'), inline: true }, { name: x.t('Permissions', 'İzinler'), value: ro.perms.map((p) => permName(p, x.lang)).join(', ') || x.t('None', 'Yok') }], footer: `ID: ${r}` }) }; } },
    membercount: { desc: ['How many members', 'Kaç üye var'], run: (x) => ({ embed: embed({ title: x.t('Members', 'Üyeler'), description: x.t('**{a}** members · **{b}** online', '**{a}** üye · **{b}** çevrimiçi', { a: x.s.members.length, b: x.s.members.filter((m) => api.presence(m) !== 'offline').length }) }) }) },
    roll: { desc: ['Roll a die', 'Zar at'], opts: 'number?', run: (x, [n]) => ({ content: x.t('🎲 {u} rolled **{n}**', '🎲 {u} zar attı: **{n}**', { u: at(x.uid), n: rand(1, Math.max(2, Math.min(1e6, n || 6))) }) }) },
    flip: { desc: ['Heads or tails', 'Yazı tura'], run: (x) => ({ content: `🪙 **${Math.random() < 0.5 ? x.t('Heads', 'Tura') : x.t('Tails', 'Yazı')}**` }) },
    choose: { desc: ['Pick one: a | b | c', 'Birini seç: a | b | c'], opts: 'text', run: (x, [t]) => { const o = t.split(/\s*[|,]\s*/).filter(Boolean); return { content: o.length > 1 ? x.t('🤔 I choose **{c}**', '🤔 Seçimim: **{c}**', { c: o[rand(0, o.length - 1)] }) : x.t('Give me a few choices: `a | b | c`', 'Birkaç seçenek yaz: `a | b | c`') }; } },
    '8ball': { desc: ['Ask the magic 8-ball', 'Sihirli 8 topuna sor'], opts: 'text', run: (x, [q]) => {
      const en = ['It is certain.', 'Without a doubt.', 'Yes.', 'Most likely.', 'Ask again later.', 'Better not tell you now.', 'Cannot predict now.', "Don't count on it.", 'My reply is no.', 'Very doubtful.'];
      const tr = ['Kesinlikle.', 'Hiç şüphesiz.', 'Evet.', 'Büyük ihtimalle.', 'Sonra tekrar sor.', 'Şimdi söylemesem daha iyi.', 'Şu an tahmin edemiyorum.', 'Pek güvenme.', 'Cevabım hayır.', 'Çok şüpheli.'];
      const i = rand(0, 9);
      return { content: `🎱 *${q}*\n**${LANG.pick(x.lang, en[i], tr[i])}**` };
    } },
    randomcolor: { desc: ['A random color', 'Rastgele bir renk'], run: () => { const c = '#' + rand(0, 0xffffff).toString(16).padStart(6, '0'); return { embed: embed({ color: c, title: c.toUpperCase(), description: '■■■■■■■■' }) }; } },
    invite: { desc: ['An invite link to this server', 'Bu sunucunun davet bağlantısı'], run: (x) => ({ content: x.t('🔗 Invite your friends: {url}', '🔗 Arkadaşlarını davet et: {url}', { url: api.inviteUrl(x.s.id, x.uid) }) }) },
    say: { desc: ['Make the bot say something', 'Bota bir şey söylet'], perm: 'manageMessages', opts: 'channel? text', run: (x, [c, t]) => { if (!api.onBotSay?.(idOf(x.key), c || x.c.id, t, x.uid)) post(x.key, c || x.c.id, { content: t }); return eph(x.t('Sent.', 'Gönderildi.')); } },
    poll: { desc: ['A poll: question | answer | answer', 'Anket: soru | cevap | cevap'], opts: 'text', run: (x, [t]) => {
      const [q, ...a] = t.split('|').map((v) => v.trim()).filter(Boolean);
      if (!q || a.length < 2) return eph(x.t('Write it like this: `/poll Pizza or burger? | Pizza | Burger`', 'Şöyle yaz: `/poll Pizza mı hamburger mi? | Pizza | Hamburger`'));
      try { return { poll: api.makePoll({ question: q, options: a.slice(0, 10), hours: 24 }) }; } catch (e) { return eph(e.message); }
    } },

    // levels
    rank: { desc: ['Your level and XP card', 'Seviye ve XP kartın'], opts: 'user?', mod: 'levels', run: (x, [u]) => rankCard(x.s, x.key, u || x.uid) },
    // AutoMod's /profile (CATALOG.mee7 rename): the rank card, with "Warnings: n" (how many this bot gave them here),
    // for everyone to see
    levelprofile: { desc: ['Your profile: level, XP, place on the leaderboard and warnings', 'Profilin: seviye, XP, sıralamadaki yerin ve uyarıların'], opts: 'user?', mod: 'levels', run: (x, [u]) => {
      const who = u || x.uid;
      const r = rankCard(x.s, x.key, who);
      r.card.warnings = (dataOf(x.s.id, x.key).cases || []).filter((c) => c.type === 'warn' && c.user === who && !c.removed).length;
      r.card.profile = true;
      return r;
    } },
    leaderboard: { desc: ['The most active members', 'En aktif üyeler'], opts: 'number?', mod: 'levels', run: (x, [page]) => {
      const list = Object.entries(dataOf(x.s.id, x.key).xp || {}).filter(([id]) => x.s.members.includes(id) && !user(id)?.bot).sort((a, b) => b[1].xp - a[1].xp);
      const p = Math.max(1, page || 1), rows = list.slice((p - 1) * 10, p * 10);
      const medal = (i) => ['🥇', '🥈', '🥉'][i] || `**#${i + 1}**`;
      return { embed: embed({ color: CATALOG[x.key].color, title: x.t('🏆 {s} leaderboard', '🏆 {s} liderlik tablosu', { s: x.s.name }), description: rows.map(([id, v], i) => x.t('{m} {u} — level **{l}** · {xp} XP', '{m} {u} — seviye **{l}** · {xp} XP', { m: medal((p - 1) * 10 + i), u: at(id), l: levelOf(v.xp).level, xp: v.xp.toLocaleString('tr-TR') })).join('\n') || x.t('Nobody has XP yet. Start chatting!', "Henüz kimsenin XP'si yok. Sohbete başlayın!"), footer: x.t('Page {a} of {b}', 'Sayfa {a} / {b}', { a: p, b: Math.max(1, Math.ceil(list.length / 10)) }) }) };
    } },
    givexp: { desc: ['Give a member XP', 'Bir üyeye XP ver'], perm: 'manageServer', opts: 'user number', mod: 'levels', run: (x, [u, n]) => { addXp(x.s, x.key, u, Math.min(1e7, n), x.c); return { content: x.t('✅ Gave {u} **{n}** XP.', '✅ {u} kişisine **{n}** XP verildi.', { u: at(u), n }) }; } },
    removexp: { desc: ["Take a member's XP", "Bir üyenin XP'sini al"], perm: 'manageServer', opts: 'user number', mod: 'levels', run: (x, [u, n]) => { addXp(x.s, x.key, u, -Math.min(1e7, n), x.c); return { content: x.t('✅ Took **{n}** XP from {u}.', '✅ {u} kişisinden **{n}** XP alındı.', { u: at(u), n }) }; } },
    resetxp: { desc: ["Reset a member's XP", "Bir üyenin XP'sini sıfırla"], perm: 'manageServer', opts: 'user', mod: 'levels', run: (x, [u]) => { delete (dataOf(x.s.id, x.key).xp || {})[u]; store.save(); giveRewards(x.s, x.key, u, 0); return { content: x.t("✅ {u}'s XP was reset.", "✅ {u} kişisinin XP'si sıfırlandı.", { u: at(u) }) }; } },

    // moderation
    warn: { desc: ['Warn a member', 'Bir üyeyi uyar'], perm: 'muteMembers', opts: 'user text?', mod: 'moderation', run: (x, [u, r]) => { const e = modCheck(x, u); if (e) return eph(e); const { cs, n } = warn(x.s, x.key, u, x.uid, r); return { ephemeral: true, content: x.t('⚠️ {u} was warned (case {c}, warning {n}).{r}', '⚠️ {u} uyarıldı (vaka {c}, {n}. uyarı).{r}', { u: at(u), c: cs.n, n, r: why(x, r) }) }; } }, // (only the one who warned sees it; the member is told on their own)
    warnings: { desc: ["A member's warnings", 'Bir üyenin uyarıları'], perm: 'muteMembers', opts: 'user', mod: 'moderation', run: (x, [u]) => {
      const list = (dataOf(x.s.id, x.key).cases || []).filter((c) => c.user === u && c.type === 'warn' && !c.removed);
      return { embed: embed({ color: '#faa61a', title: x.t('{n} warning(s) for {u}', '{u} için {n} uyarı', { n: list.length, u: nameOf(u) }), description: list.slice(-15).map((c) => x.t('**#{n}** — {r} · by {m} · {d}', '**#{n}** — {r} · {m} · {d}', { n: c.n, r: c.reason || x.t('No reason', 'Sebep yok'), m: at(c.mod), d: date(c.at, x.lang) })).join('\n') || x.t('No warnings. 🎉', 'Hiç uyarı yok. 🎉') }) };
    } },
    delwarn: { desc: ['Remove a warning (case number)', 'Bir uyarıyı sil (vaka numarası)'], perm: 'muteMembers', opts: 'number', mod: 'moderation', run: (x, [n]) => { const c = (dataOf(x.s.id, x.key).cases || []).find((v) => v.n === n && v.type === 'warn'); if (!c) return eph(x.t('No warning with that number.', 'Bu numarada bir uyarı yok.')); c.removed = true; store.save(); return { content: x.t('✅ Warning #{n} removed.', '✅ #{n} numaralı uyarı silindi.', { n }) }; } },
    clearwarns: { desc: ["Remove all of a member's warnings", 'Bir üyenin tüm uyarılarını sil'], perm: 'muteMembers', opts: 'user', mod: 'moderation', run: (x, [u]) => { let n = 0; for (const c of dataOf(x.s.id, x.key).cases || []) if (c.user === u && c.type === 'warn' && !c.removed) { c.removed = true; n++; } store.save(); return { content: x.t('✅ Removed {n} warning(s) from {u}.', '✅ {u} kişisinin {n} uyarısı silindi.', { n, u: at(u) }) }; } },
    timeout: { desc: ['Time out a member (they can read, not write)', 'Bir üyeye zaman aşımı uygula (okur, yazamaz)'], perm: 'muteMembers', opts: 'user duration? text?', mod: 'moderation', run: (x, [u, ms, r]) => {
      const e = modCheck(x, u); if (e) return eph(e);
      if (R.has(x.s, u, 'administrator')) return eph(x.t("Administrators can't be timed out.", 'Yöneticilere zaman aşımı uygulanamaz.'));
      ms = Math.min(ms || 10 * 60e3, 28 * 86400e3);
      timeout(x.s, x.key, u, x.uid, ms, r); addCase(x.s, x.key, 'timeout', u, x.uid, r, { duration: ms }); tellUser(x.s, x.key, u, 'timed out', r, ms);
      return { content: x.t('🔇 {u} was timed out for {t}.{r}', '🔇 {u} {t} boyunca zaman aşımına alındı.{r}', { u: at(u), t: human(ms, x.lang), r: why(x, r) }) };
    } },
    unmute: { desc: ["End a member's timeout", 'Bir üyenin zaman aşımını kaldır'], perm: 'muteMembers', opts: 'user text?', mod: 'moderation', run: (x, [u, r]) => { if (!x.s.mutes[u]) return eph(x.t("They aren't timed out.", 'Bu kişi zaman aşımında değil.')); delete x.s.mutes[u]; store.save(); api.emitServer(x.s); addCase(x.s, x.key, 'untimeout', u, x.uid, r); return { content: x.t('🔊 {u} can write again.', '🔊 {u} artık tekrar yazabilir.', { u: at(u) }) }; } },
    kick: { desc: ['Kick a member', 'Bir üyeyi at'], perm: 'kickMembers', opts: 'user text?', mod: 'moderation', run: (x, [u, r]) => { const e = modCheck(x, u); if (e) return eph(e); if (!x.s.members.includes(u)) return eph(x.t("They aren't in the server.", 'Bu kişi sunucuda değil.')); tellUser(x.s, x.key, u, 'kicked', r); addCase(x.s, x.key, 'kick', u, x.uid, r); api.removeMember(x.s, u, 'kick'); onModAction(x.s, x.uid, 'kick'); return { content: x.t('👢 {u} was kicked.{r}', '👢 {u} sunucudan atıldı.{r}', { u: at(u), r: why(x, r) }) }; } },
    ban: { desc: ['Ban a member (optionally for a while: 1d, 7d…)', 'Bir üyeyi yasakla (istersen süreli: 1g, 7g…)'], perm: 'banMembers', opts: 'user duration? text?', mod: 'moderation', run: (x, [u, ms, r]) => { const e = modCheck(x, u); if (e) return eph(e); tellUser(x.s, x.key, u, 'banned', r, ms); addCase(x.s, x.key, ms ? 'tempban' : 'ban', u, x.uid, r, ms ? { duration: ms } : {}); ban(x.s, u, x.uid, r, ms); onModAction(x.s, x.uid, 'ban'); return { content: x.t('🔨 {u} was banned{t}.{r}', '🔨 {u} yasaklandı{t}.{r}', { u: at(u), t: ms ? ` (${human(ms, x.lang)})` : '', r: why(x, r) }) }; } },
    tempban: { desc: ['Ban a member for a while', 'Bir üyeyi bir süreliğine yasakla'], perm: 'banMembers', opts: 'user duration text?', mod: 'moderation', run: (x, a) => CMD.ban.run(x, a) },
    softban: { desc: ['Ban and unban at once (deletes their messages from the last day)', 'Yasakla ve hemen kaldır (son bir günkü mesajlarını siler)'], perm: 'banMembers', opts: 'user text?', mod: 'moderation', run: (x, [u, r]) => {
      const e = modCheck(x, u); if (e) return eph(e);
      const since = Date.now() - 86400e3;
      for (const cid of x.s.channels) { const ids = (D.messages[cid] || []).filter((m) => m.authorId === u && m.ts > since).map((m) => m.id); if (ids.length) api.removeMessages(chan(cid), ids); }
      addCase(x.s, x.key, 'softban', u, x.uid, r); if (x.s.members.includes(u)) api.removeMember(x.s, u, 'kick'); onModAction(x.s, x.uid, 'ban');
      return { content: x.t('🔨 {u} was softbanned (their messages from today are gone).', '🔨 {u} yumuşak yasaklandı (bugünkü mesajları silindi).', { u: at(u) }) };
    } },
    unban: { desc: ['Unban someone (username or ID)', 'Birinin yasağını kaldır (kullanıcı adı ya da ID)'], perm: 'banMembers', opts: 'word text?', mod: 'moderation', run: (x, [w, r]) => {
      const id = Object.keys(x.s.bans).find((k) => k === w || user(k)?.username === w.replace(/^@/, '').toLowerCase());
      if (!id) return eph(x.t("That person isn't banned.", 'Bu kişi yasaklı değil.'));
      delete x.s.bans[id]; store.save(); addCase(x.s, x.key, 'unban', id, x.uid, r); onUnban(x.s, id, x.uid);
      return { content: x.t('✅ {u} was unbanned.', '✅ {u} kişisinin yasağı kaldırıldı.', { u: at(id) }) };
    } },
    purge: { desc: ['Delete the last messages (optionally only from one member)', 'Son mesajları sil (istersen yalnızca bir üyeninkileri)'], perm: 'manageMessages', opts: 'number user?', mod: 'moderation', run: (x, [n, u]) => {
      n = Math.max(1, Math.min(500, n));
      const list = (D.messages[x.c.id] || []).filter((m) => !u || m.authorId === u).slice(-n).map((m) => m.id);
      api.removeMessages(x.c, list);
      addCase(x.s, x.key, 'purge', u || x.uid, x.uid, `${list.length} · #${x.c.name}`);
      return eph(x.t('🧹 Deleted {n} message(s).', '🧹 {n} mesaj silindi.', { n: list.length }));
    } },
    slowmode: { desc: ['Slow mode: 10s, 1m, or 0 to turn it off', 'Yavaş mod: 10sn, 1dk ya da kapatmak için 0'], perm: 'manageChannels', opts: 'word', mod: 'moderation', run: (x, [w]) => {
      const ms = /^(0|off|kapat)$/i.test(w) ? 0 : duration(w);
      if (ms === null) return eph(x.t('Write a time like `10s`, `1m` or `0`.', '`10sn`, `1dk` ya da `0` gibi bir süre yaz.'));
      x.c.slowmode = Math.min(6 * 3600, Math.round(ms / 1000)); if (!x.c.slowmode) delete x.c.slowmode; store.save(); api.emitChannel(x.c);
      return { content: x.c.slowmode ? x.t('🐢 Slow mode: one message every {t}.', '🐢 Yavaş mod: {t} içinde bir mesaj.', { t: human(x.c.slowmode * 1000, x.lang) }) : x.t('🐇 Slow mode is off.', '🐇 Yavaş mod kapatıldı.') };
    } },
    lock: { desc: ['Stop everyone from writing in a channel', 'Herkesin bir kanala yazmasını durdur'], perm: 'manageChannels', opts: 'channel? text?', mod: 'moderation', run: (x, [c, r]) => lock(x, chan(c) || x.c, true, r) },
    unlock: { desc: ['Let everyone write in a channel again', 'Herkes bir kanala tekrar yazabilsin'], perm: 'manageChannels', opts: 'channel?', mod: 'moderation', run: (x, [c]) => lock(x, chan(c) || x.c, false) },
    role: { desc: ['Give or take a role', 'Rol ver ya da al'], perm: 'manageRoles', opts: 'user role', mod: 'moderation', run: (x, [u, r]) => {
      if (R.roleRank(x.s, r) >= R.rank(x.s, x.uid)) return eph(x.t('You can only manage roles below your highest role.', 'Yalnızca en yüksek rolünün altındaki rolleri yönetebilirsin.'));
      if (!botCanRole(x.s, x.key, r)) return eph(x.t('My role is not high enough to manage that role.', 'Rolüm bu rolü yönetecek kadar yüksek değil.'));
      const had = hasRole(x.s, u, r); had ? removeRole(x.s, u, r) : addRole(x.s, u, r);
      return { content: had ? x.t('✅ Took **{r}** from {u}.', '✅ {u} kişisinden **{r}** rolü alındı.', { r: role(x.s, r).name, u: at(u) }) : x.t('✅ Gave **{r}** to {u}.', '✅ {u} kişisine **{r}** rolü verildi.', { r: role(x.s, r).name, u: at(u) }) };
    } },
    note: { desc: ['A private note about a member (only moderators see it)', 'Bir üye hakkında gizli not (yalnızca moderatörler görür)'], perm: 'muteMembers', opts: 'user text', mod: 'moderation', run: (x, [u, t]) => { const d = dataOf(x.s.id, x.key); (d.notes ||= []).push({ user: u, mod: x.uid, text: t, at: Date.now() }); store.save(); return eph(x.t('📝 Note added for {u}.', '📝 {u} için not eklendi.', { u: at(u) })); } },
    notes: { desc: ['The notes about a member', 'Bir üye hakkındaki notlar'], perm: 'muteMembers', opts: 'user', mod: 'moderation', run: (x, [u]) => ({ ephemeral: true, embed: embed({ title: x.t('Notes for {u}', '{u} için notlar', { u: nameOf(u) }), description: (dataOf(x.s.id, x.key).notes || []).filter((n) => n.user === u).slice(-15).map((n) => `• ${n.text} — ${at(n.mod)}, ${date(n.at, x.lang)}`).join('\n') || x.t('No notes.', 'Not yok.') }) }) },
    modlogs: { desc: ["A member's moderation history", 'Bir üyenin moderasyon geçmişi'], perm: 'muteMembers', opts: 'user', mod: 'moderation', run: (x, [u]) => ({ embed: embed({ title: x.t('Mod logs for {u}', '{u} için mod kayıtları', { u: nameOf(u) }), description: (dataOf(x.s.id, x.key).cases || []).filter((c) => c.user === u).slice(-20).map((c) => `**#${c.n}** ${caseName(c.type, x.lang)}${c.removed ? x.t(' (removed)', ' (silindi)') : ''} — ${c.reason || x.t('No reason', 'Sebep yok')} · ${at(c.mod)} · ${date(c.at, x.lang)}`).join('\n') || x.t('Clean record. ✨', 'Sicili temiz. ✨') }) }) },
    case: { desc: ['Look at a case', 'Bir vakaya bak'], perm: 'muteMembers', opts: 'number', mod: 'moderation', run: (x, [n]) => { const c = (dataOf(x.s.id, x.key).cases || []).find((v) => v.n === n); return c ? { embed: embed({ title: x.t('Case {n} | {type}', 'Vaka {n} | {type}', { n: c.n, type: caseName(c.type, x.lang) }), fields: [{ name: x.t('User', 'Kullanıcı'), value: at(c.user), inline: true }, { name: x.t('Moderator', 'Moderatör'), value: at(c.mod), inline: true }, { name: x.t('Reason', 'Sebep'), value: c.reason || x.t('No reason given', 'Sebep belirtilmedi') }], footer: date(c.at, x.lang) }) } : eph(x.t('No case with that number.', 'Bu numarada bir vaka yok.')); } },
    reason: { desc: ["Change a case's reason", 'Bir vakanın sebebini değiştir'], perm: 'muteMembers', opts: 'number text', mod: 'moderation', run: (x, [n, t]) => { const c = (dataOf(x.s.id, x.key).cases || []).find((v) => v.n === n); if (!c) return eph(x.t('No case with that number.', 'Bu numarada bir vaka yok.')); c.reason = t; store.save(); return { content: x.t('✅ Case {n} updated.', '✅ {n} numaralı vaka güncellendi.', { n }) }; } },

    // tags (Turtle-bot): custom commands as tags
    tag: { desc: ['Show a tag, or: create / edit / delete <name> <text>', 'Bir etiketi göster ya da: create / edit / delete <isim> <metin>'], opts: 'text', mod: 'custom', run: (x, [t]) => {
      const cfg = cfgOf(x.s.id, x.key).custom;
      const [w, name, ...rest] = t.split(/\s+/);
      const find = (n) => cfg.commands.find((c) => c.trigger.toLowerCase() === String(n || '').toLowerCase());
      if (/^(create|add|edit|delete|remove|oluştur|ekle|düzenle|sil)$/i.test(w)) {
        if (!isMod(x.s, x.uid)) return eph(x.t('Only moderators can change tags.', 'Etiketleri yalnızca moderatörler değiştirebilir.'));
        if (!name) return eph(x.t('Give the tag a name.', 'Etikete bir isim ver.'));
        const old = find(name);
        if (/^(delete|remove|sil)$/i.test(w)) { if (!old) return eph(x.t('No tag with that name.', 'Bu isimde bir etiket yok.')); cfg.commands.splice(cfg.commands.indexOf(old), 1); store.save(); return { content: x.t('🗑️ Tag **{n}** deleted.', '🗑️ **{n}** etiketi silindi.', { n: name }) }; }
        if (!rest.length) return eph(x.t('Write what the tag says after its name.', 'Etiketin ne diyeceğini isminden sonra yaz.'));
        if (old) old.response = rest.join(' '); else cfg.commands.push({ _id: api.id(), trigger: name.toLowerCase(), mode: 'command', response: rest.join(' '), addRoles: [], removeRoles: [] });
        store.save();
        return { content: x.t('✅ Tag **{n}** saved. Use it with `/tag {n}` or `{p}{n}`.', '✅ **{n}** etiketi kaydedildi. `/tag {n}` ya da `{p}{n}` ile kullan.', { n: name, p: cfg.prefix }) };
      }
      const tg = find(w);
      return tg ? { content: fill(tg.response, { uid: x.uid, s: x.s, c: x.c, args: [name, ...rest].filter(Boolean).join(' ') }) } : eph(x.t('No tag called **{n}**.', '**{n}** adında bir etiket yok.', { n: w }));
    } },
    tags: { desc: ['All tags', 'Tüm etiketler'], mod: 'custom', run: (x) => ({ embed: embed({ title: x.t('Tags', 'Etiketler'), description: cfgOf(x.s.id, x.key).custom.commands.map((c) => `\`${c.trigger}\``).join(', ') || x.t('No tags yet. `/tag create name text`', 'Henüz etiket yok. `/tag create isim metin`') }) }) },

    // suggestions (Turtle-bot)
    suggest: { desc: ['Suggest an idea', 'Bir fikir öner'], opts: 'text', mod: 'suggestions', run: (x, [t]) => {
      const cfg = cfgOf(x.s.id, x.key).suggestions, ch = textChan(x.s, cfg.channel) || x.c, d = dataOf(x.s.id, x.key);
      d.sugNo = (d.sugNo || 0) + 1;
      const g = { n: d.sugNo, uid: x.uid, text: t, status: 'open' };
      const m = post(x.key, ch.id, { embed: sugEmbed(g, x.lang) });
      m.reactions = { '✅': [idOf(x.key)], '❌': [idOf(x.key)] };
      api.updateMessage(ch, m);
      (d.suggestions ||= []).push({ ...g, channelId: ch.id, messageId: m.id });
      store.save();
      return eph(x.t('💡 Your suggestion (#{n}) was posted in #{c}.', '💡 Önerin (#{n}) #{c} kanalında paylaşıldı.', { n: d.sugNo, c: ch.name }));
    } },
    approve: { desc: ['Approve a suggestion', 'Bir öneriyi onayla'], perm: 'manageMessages', opts: 'number text?', mod: 'suggestions', run: (x, [n, r]) => judge(x, n, 'approved', r) },
    deny: { desc: ['Deny a suggestion', 'Bir öneriyi reddet'], perm: 'manageMessages', opts: 'number text?', mod: 'suggestions', run: (x, [n, r]) => judge(x, n, 'denied', r) },
    consider: { desc: ['Mark a suggestion as being considered', 'Bir öneriyi değerlendiriliyor olarak işaretle'], perm: 'manageMessages', opts: 'number text?', mod: 'suggestions', run: (x, [n, r]) => judge(x, n, 'considered', r) },

    // reminders
    remind: { desc: ['Remind me: /remind 2h take a break', 'Bana hatırlat: /remind 2sa mola ver'], opts: 'duration text', mod: 'reminders', run: (x, [ms, t]) => {
      if (ms > 365 * 86400e3) return eph(x.t('At most one year.', 'En fazla bir yıl.'));
      (dataOf(x.s.id, x.key).reminders ||= []).push({ uid: x.uid, channelId: x.c.id, text: t, at: Date.now() + ms, made: Date.now() });
      store.save();
      return { content: x.t('⏰ Okay {u}, in {t}: {w}', '⏰ Tamam {u}, {t} sonra: {w}', { u: at(x.uid), t: human(ms, x.lang), w: t }) };
    } },

    // AFK (Dinasour)
    afk: { desc: ["Say you're away; the bot tells people who mention you", 'Uzakta olduğunu söyle; bot senden bahsedenlere bildirir'], opts: 'text?', mod: 'afk', run: (x, [t]) => { (dataOf(x.s.id, x.key).afk ||= {})[x.uid] = { text: t || 'AFK', at: Date.now() }; store.touch(); return { content: x.t('💤 {u} is now AFK: {t}', '💤 {u} artık AFK: {t}', { u: at(x.uid), t: t || 'AFK' }) }; } },

    // joinable ranks (Dinasour)
    joinrank: { desc: ['Join or leave a rank', 'Bir rütbeye katıl ya da ayrıl'], opts: 'role', mod: 'ranks', run: (x, [r]) => {
      if (!(cfgOf(x.s.id, x.key).ranks.roles || []).includes(r)) return eph(x.t("That rank can't be joined. See `/ranks`.", 'Bu rütbeye katılınamaz. `/ranks` komutuna bak.'));
      if (!botCanRole(x.s, x.key, r)) return eph(x.t('My role is not high enough to give that rank.', 'Rolüm bu rütbeyi verecek kadar yüksek değil.'));
      const had = hasRole(x.s, x.uid, r); had ? removeRole(x.s, x.uid, r) : addRole(x.s, x.uid, r);
      return { content: had ? x.t('👋 You left **{r}**.', '👋 **{r}** rütbesinden ayrıldın.', { r: role(x.s, r).name }) : x.t('✅ You joined **{r}**.', '✅ **{r}** rütbesine katıldın.', { r: role(x.s, r).name }) };
    } },
    ranks: { desc: ['Ranks you can join', 'Katılabileceğin rütbeler'], mod: 'ranks', run: (x) => ({ embed: embed({ title: x.t('Joinable ranks', 'Katılınabilir rütbeler'), description: (cfgOf(x.s.id, x.key).ranks.roles || []).filter((r) => role(x.s, r)).map((r) => x.t('<@&{r}> — {n} members', '<@&{r}> — {n} üye', { r, n: Object.values(x.s.memberRoles).filter((l) => l.includes(r)).length })).join('\n') || x.t('None yet.', 'Henüz yok.') }) }) },

    // colors (PBot)
    color: { desc: ['Pick a name color by number', 'Numarayla isim rengi seç'], opts: 'number', mod: 'colors', run: (x, [n]) => {
      const list = (cfgOf(x.s.id, x.key).colors.roles || []).filter((r) => role(x.s, r));
      const r = list[n - 1];
      if (!r) return eph(x.t('No color with that number. See `/colors`.', 'Bu numarada bir renk yok. `/colors` komutuna bak.'));
      if (!botCanRole(x.s, x.key, r)) return eph(x.t('My role is not high enough to give that color.', 'Rolüm bu rengi verecek kadar yüksek değil.'));
      setRoles(x.s, x.uid, [...(x.s.memberRoles[x.uid] || []).filter((id) => !list.includes(id)), r]);
      return { content: x.t('🎨 Your color is now **{r}**.', '🎨 Rengin artık **{r}**.', { r: role(x.s, r).name }) };
    } },
    colors: { desc: ['The colors you can pick', 'Seçebileceğin renkler'], mod: 'colors', run: (x) => ({ embed: embed({ title: x.t('Colors', 'Renkler'), description: (cfgOf(x.s.id, x.key).colors.roles || []).filter((r) => role(x.s, r)).map((r, i) => `**${i + 1}.** <@&${r}>`).join('\n') || x.t('No colors yet.', 'Henüz renk yok.'), footer: x.t('Pick one with /color <number>', '/color <numara> ile birini seç') }) }) },

    // credits & reputation (PBot)
    daily: { desc: ['Your daily credits', 'Günlük kredin'], mod: 'social', run: (x) => {
      const w = wallet(x.s.id, x.key, x.uid), wait = w.daily + 86400e3 - Date.now();
      if (wait > 0) return eph(x.t('⏳ You can get your daily credits again in {t}.', '⏳ Günlük kredini {t} sonra tekrar alabilirsin.', { t: human(wait, x.lang) }));
      const n = rand(100, 300); w.bal += n; w.daily = Date.now(); store.touch();
      return { content: x.t('💰 {u} got **{n}** credits! You have **{b}** now.', '💰 {u} **{n}** kredi aldı! Artık **{b}** kredin var.', { u: at(x.uid), n, b: w.bal }) };
    } },
    credits: { desc: ['Your credits, or send some: /credits @user 100', 'Kredin ya da gönder: /credits @kullanıcı 100'], opts: 'user? number?', mod: 'social', run: (x, [u, n]) => {
      const me = wallet(x.s.id, x.key, x.uid);
      if (!u || !n) return { content: u ? x.t('💳 {u} has **{b}** credits.', '💳 {u} kişisinin **{b}** kredisi var.', { u: at(u), b: wallet(x.s.id, x.key, u).bal }) : x.t('💳 You have **{b}** credits.', '💳 **{b}** kredin var.', { b: me.bal }) };
      if (u === x.uid || user(u)?.bot) return eph(x.t("You can't send credits there.", 'Oraya kredi gönderemezsin.'));
      if (n > me.bal) return eph(x.t("You don't have that many credits.", 'O kadar kredin yok.'));
      const tax = Math.floor(n * 0.05);
      me.bal -= n; wallet(x.s.id, x.key, u).bal += n - tax; store.touch();
      return { content: x.t('💸 {a} sent **{n}** credits to {b} (5% tax: {t}).', '💸 {a}, {b} kişisine **{n}** kredi gönderdi (%5 vergi: {t}).', { a: at(x.uid), b: at(u), n: n - tax, t: tax }) };
    } },
    rep: { desc: ['Give someone a reputation point', 'Birine itibar puanı ver'], opts: 'user', mod: 'social', run: (x, [u]) => {
      const me = wallet(x.s.id, x.key, x.uid), wait = me.repGiven + 86400e3 - Date.now();
      if (u === x.uid) return eph(x.t("You can't rep yourself.", 'Kendine itibar veremezsin.'));
      if (wait > 0) return eph(x.t('⏳ You can give rep again in {t}.', '⏳ {t} sonra tekrar itibar verebilirsin.', { t: human(wait, x.lang) }));
      me.repGiven = Date.now(); wallet(x.s.id, x.key, u).rep++; store.touch();
      return { content: x.t('🎖️ {a} gave {b} a reputation point!', '🎖️ {a}, {b} kişisine itibar puanı verdi!', { a: at(x.uid), b: at(u) }) };
    } },
    profile: { desc: ['Your profile card', 'Profil kartın'], opts: 'user?', mod: 'social', run: (x, [u]) => {
      const id = u || x.uid, w = wallet(x.s.id, x.key, id), xp = xpOf(x.s.id, x.key, id), lv = levelOf(xp.xp);
      return { card: { kind: 'profile', user: userCard(id), level: lv.level, xp: lv.into, need: lv.need, rank: rankOf(x.s.id, x.key, id), credits: w.bal, rep: w.rep, about: user(id)?.about || '', color: CATALOG[x.key].color } };
    } },

    // birthdays (AutoMod)
    birthday: { desc: ['Save your birthday: /birthday 21-03 (or "clear")', 'Doğum gününü kaydet: /birthday 21-03 (ya da "sil")'], opts: 'word', mod: 'birthdays', run: (x, [w]) => {
      const d = (dataOf(x.s.id, x.key).birthdays ||= {});
      if (/^(clear|remove|sil)$/i.test(w)) { delete d[x.uid]; store.save(); return eph(x.t('Your birthday was removed.', 'Doğum günün silindi.')); }
      const m = /^(\d{1,2})[-./](\d{1,2})$/.exec(w);
      if (!m || +m[1] > 31 || +m[2] > 12 || +m[1] < 1 || +m[2] < 1) return eph(x.t('Write it as day-month, like `21-03`.', 'Gün-ay olarak yaz, örneğin `21-03`.'));
      d[x.uid] = `${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; store.save();
      return { content: x.t("🎂 Saved! {u}'s birthday is {d}.", '🎂 Kaydedildi! {u} doğum günü: {d}.', { u: at(x.uid), d: new Date(2000, +m[2] - 1, +m[1]).toLocaleDateString(LANG.LOCALE[x.lang] || 'tr-TR', { day: 'numeric', month: 'long' }) }) };
    } },
    birthdays: { desc: ['Upcoming birthdays', 'Yaklaşan doğum günleri'], mod: 'birthdays', run: (x) => {
      const today = istanbulMD(), list = Object.entries(dataOf(x.s.id, x.key).birthdays || {}).filter(([id]) => x.s.members.includes(id)).sort((a, b) => ((a[1] < today) - (b[1] < today)) || a[1].localeCompare(b[1]));
      return { embed: embed({ title: x.t('🎂 Upcoming birthdays', '🎂 Yaklaşan doğum günleri'), description: list.slice(0, 15).map(([id, md]) => `**${md.split('-').reverse().join('.')}** — ${at(id)}`).join('\n') || x.t('No birthdays saved. `/birthday 21-03`', 'Kayıtlı doğum günü yok. `/birthday 21-03`') }) };
    } },

    // giveaways
    dogruluk: { desc: ['A truth question (for someone, if you like)', 'Bir doğruluk sorusu (istersen biri için)'], opts: 'user?', mod: 'truthordare', run: (x, [u]) => tod(x, 'truth', u) },
    cesaret: { desc: ['A dare (for someone, if you like)', 'Bir cesaret görevi (istersen biri için)'], opts: 'user?', mod: 'truthordare', run: (x, [u]) => tod(x, 'dare', u) },
    dc: { desc: ['Truth or dare, at random', 'Rastgele doğruluk ya da cesaret'], opts: 'user?', mod: 'truthordare', run: (x, [u]) => tod(x, Math.random() < 0.5 ? 'truth' : 'dare', u) },
    giveaway: { desc: ['start <time> <winners> <prize> · end <id> · reroll <id> · list', 'start <süre> <kazanan> <ödül> · end <no> · reroll <no> · list'], perm: 'manageServer', opts: 'text', mod: 'giveaways', run: (x, [t]) => {
      const [sub0, ...rest] = t.split(/\s+/), d = dataOf(x.s.id, x.key), subc = ({ başlat: 'start', bitir: 'end', yenile: 'reroll', liste: 'list' })[sub0] || sub0;
      d.giveaways ||= [];
      if (subc === 'start') {
        const ms = duration(rest[0]), winners = Math.max(1, Math.min(20, parseInt(rest[1], 10) || 0)), prize = rest.slice(2).join(' ');
        if (!ms || !parseInt(rest[1], 10) || !prize) return eph(x.t('Write it like this: `/giveaway start 1d 1 A cool prize`', 'Şöyle yaz: `/giveaway start 1g 1 Harika bir ödül`'));
        d.gwNo = (d.gwNo || 0) + 1;
        const g = { id: d.gwNo, channelId: x.c.id, prize, winners, endsAt: Date.now() + ms, host: x.uid, entrants: [] };
        const m = post(x.key, x.c.id, { content: x.t('🎉 **GIVEAWAY** 🎉', '🎉 **ÇEKİLİŞ** 🎉'), embed: gwEmbed(g, x.lang), components: [{ id: `gw:${g.id}`, label: x.t('Enter', 'Katıl'), emoji: '🎉', style: 'primary' }] });
        g.messageId = m.id; d.giveaways.push(g); store.save();
        return eph(x.t('Giveaway #{n} started.', '#{n} numaralı çekiliş başladı.', { n: g.id }));
      }
      const g = d.giveaways.find((v) => v.id === parseInt(rest[0], 10));
      if (subc === 'end') { if (!g || g.ended) return eph(x.t('No running giveaway with that number.', 'Bu numarada devam eden çekiliş yok.')); endGiveaway(x.s, x.key, g); return eph(x.t('Ended.', 'Bitirildi.')); }
      if (subc === 'reroll') { if (!g?.ended) return eph(x.t('That giveaway has not ended.', 'Bu çekiliş henüz bitmedi.')); const w = pick(g.entrants, 1); return { content: w.length ? x.t('🎉 New winner: {u}! You won **{p}**!', '🎉 Yeni kazanan: {u}! **{p}** kazandın!', { u: at(w[0]), p: g.prize }) : x.t('Nobody entered.', 'Kimse katılmadı.') }; }
      return { embed: embed({ title: x.t('Giveaways', 'Çekilişler'), description: d.giveaways.filter((v) => !v.ended).map((v) => x.t('**#{n}** {p} — {e} entered, ends in {t}', '**#{n}** {p} — {e} katılımcı, {t} sonra bitiyor', { n: v.id, p: v.prize, e: v.entrants.length, t: human(v.endsAt - Date.now(), x.lang) })).join('\n') || x.t('No running giveaways.', 'Devam eden çekiliş yok.') }) };
    } },

    // tickets: PBot's simple one, and Tiketçi
    ticket: { desc: ['Open a support ticket', 'Destek talebi aç'], mod: 'tickets', run: (x) => openTicket(x.s, x.key, x.uid) },
    close: { desc: ['Close this ticket', 'Bu talebi kapat'], opts: 'text?', run: (x, [r]) => (x.key === 'tiketci' ? ttCloseAsk(x, r) : closeTicket(x.s, x.key, x.c, x.uid)) },
    add: { desc: ['Add someone to this ticket', 'Bu talebe birini ekle'], opts: 'user', run: (x, [u]) => {
      const tk = x.key === 'tiketci' ? ttOf(x.s, x.c) : (dataOf(x.s.id, x.key).tickets || []).find((v) => v.channelId === x.c.id && !v.closed);
      if (!tk) return eph(x.t('This is not a ticket.', 'Burası bir talep değil.'));
      x.c.overrides ||= {}; x.c.overrides['u:' + u] = { allow: ['viewChannel', 'sendMessages', 'attachFiles', 'addReactions'], deny: [] };
      store.save(); api.emitServer(x.s);
      return { content: x.t('➕ {u} was added to the ticket.', '➕ {u} talebe eklendi.', { u: at(u) }) };
    } },
    new: { desc: ['Open a ticket', 'Talep aç'], opts: 'text?', mod: 'tickettool', run: (x, [topic]) => {
      const p = (cfgOf(x.s.id, x.key).tickettool.panels || [])[0];
      return ttOpen(x.s, x.key, x.uid, p, 0, topic ? [[x.t('Topic', 'Konu'), topic]] : []);
    } },
    closerequest: { desc: ['Ask the member if the ticket can be closed', 'Talebin kapatılabileceğini üyeye sor'], opts: 'text?', mod: 'tickettool', run: (x, [r]) => {
      const tk = ttOf(x.s, x.c);
      if (!tk || tk.closed) return eph(x.t('This is not an open ticket.', 'Burası açık bir talep değil.'));
      if (!ttStaff(x.s, x.key, x.uid, tk)) return eph(x.t('Only staff can do that.', 'Bunu yalnızca ekip yapabilir.'));
      post(x.key, x.c.id, { content: at(tk.uid), embed: embed({ color: '#faa61a', title: x.t('Close request', 'Kapatma isteği'), description: x.t('{m} would like to close this ticket.{r}\nPlease accept or deny.', '{m} bu talebi kapatmak istiyor.{r}\nLütfen kabul et ya da reddet.', { m: at(x.uid), r: r ? x.t('\nReason: {r}', '\nSebep: {r}', { r }) : '' }) }), components: [{ id: `tt:cr-yes:${r ? encodeURIComponent(r).slice(0, 60) : ''}`, label: x.t('Accept & close', 'Kabul et ve kapat'), emoji: '✅', style: 'success' }, { id: 'tt:cr-no', label: x.t('Deny & keep open', 'Reddet ve açık tut'), emoji: '❌', style: 'secondary' }] });
      return eph(x.t('Asked.', 'Soruldu.'));
    } },
    remove: { desc: ['Remove someone from this ticket', 'Birini bu talepten çıkar'], opts: 'user', mod: 'tickettool', run: (x, [u]) => {
      const tk = ttOf(x.s, x.c);
      if (!tk) return eph(x.t('This is not a ticket.', 'Burası bir talep değil.'));
      if (!ttStaff(x.s, x.key, x.uid, tk)) return eph(x.t('Only staff can do that.', 'Bunu yalnızca ekip yapabilir.'));
      if (u === tk.uid) return eph(x.t("The person who opened it can't be removed.", 'Talebi açan kişi çıkarılamaz.'));
      if (x.c.overrides?.['u:' + u]) delete x.c.overrides['u:' + u];
      store.save(); api.emitServer(x.s);
      return { content: x.t('➖ {u} was removed from the ticket.', '➖ {u} talepten çıkarıldı.', { u: at(u) }) };
    } },
    rename: { desc: ['Rename this ticket', 'Bu talebin adını değiştir'], opts: 'text', mod: 'tickettool', run: (x, [n]) => {
      const tk = ttOf(x.s, x.c);
      if (!tk) return eph(x.t('This is not a ticket.', 'Burası bir talep değil.'));
      if (!ttStaff(x.s, x.key, x.uid, tk)) return eph(x.t('Only staff can do that.', 'Bunu yalnızca ekip yapabilir.'));
      x.c.name = api.channelName(n, 'text'); tk.name = x.c.name; store.save(); api.emitChannel(x.c);
      return { content: x.t('✏️ Ticket renamed to **#{n}**.', '✏️ Talebin adı **#{n}** oldu.', { n: x.c.name }) };
    } },
    claim: { desc: ['Take this ticket on', 'Bu talebi üstlen'], mod: 'tickettool', run: (x) => ttClaim(x.s, x.key, x.c, x.uid, true) },
    unclaim: { desc: ['Let go of this ticket', 'Bu talebi bırak'], mod: 'tickettool', run: (x) => ttClaim(x.s, x.key, x.c, x.uid, false) },
    transcript: { desc: ['Save a transcript of this ticket', 'Bu talebin dökümünü kaydet'], mod: 'tickettool', run: (x) => {
      const tk = ttOf(x.s, x.c);
      if (!tk) return eph(x.t('This is not a ticket.', 'Burası bir talep değil.'));
      if (!ttStaff(x.s, x.key, x.uid, tk)) return eph(x.t('Only staff can do that.', 'Bunu yalnızca ekip yapabilir.'));
      const url = ttTranscript(x.s, x.key, tk, x.c, x.uid);
      return { embed: embed({ color: CATALOG[x.key].color, title: x.t('📑 Transcript saved', '📑 Döküm kaydedildi'), description: x.t('{n} messages.', '{n} mesaj.', { n: (D.messages[x.c.id] || []).length }) }), components: [{ url, label: x.t('Open transcript', 'Dökümü aç'), style: 'link' }] };
    } },
    tickets: { desc: ['Open tickets (staff)', 'Açık talepler (ekip)'], mod: 'tickettool', run: (x) => {
      const list = (dataOf(x.s.id, x.key).tt?.tickets || []).filter((v) => !v.closed && !v.deleted && chan(v.channelId));
      if (!isMod(x.s, x.uid) && !(cfgOf(x.s.id, x.key).tickettool.supportRoles || []).some((r) => hasRole(x.s, x.uid, r))) return eph(x.t('Only staff can do that.', 'Bunu yalnızca ekip yapabilir.'));
      return { ephemeral: true, embed: embed({ color: CATALOG[x.key].color, title: x.t('{n} open ticket(s)', '{n} açık talep', { n: list.length }), description: list.slice(-25).map((v) => `**#${chan(v.channelId).name}** — ${at(v.uid)}${v.claimedBy ? x.t(' · claimed by {c}', ' · {c} üstlendi', { c: at(v.claimedBy) }) : ''} · ${ago(v.opened, x.lang)}`).join('\n') || x.t('No open tickets. 🎉', 'Açık talep yok. 🎉') }) };
    } },
  };
  // the same command under another bot's name (rank → AutoMod's level card, Dinasour's joinable rank)
  const ALIASES = { truth: 'dogruluk', dare: 'cesaret', infractions: 'warnings', levels: 'leaderboard', top: 'leaderboard', mute: 'timeout', clear: 'purge', user: 'userinfo', server: 'serverinfo', whois: 'userinfo', remindme: 'remind' };
  function commandFor(key, name) {
    const c = CATALOG[key];
    if (!c.commands.includes(name)) return null;
    let k = Object.keys(c.rename || {}).find((orig) => c.rename[orig] === name) || ALIASES[name] || name;
    if (key === 'dino' && name === 'rank') k = 'joinrank';
    const def = CMD[k];
    if (!def) return null;
    const tt = key === 'tiketci' || (key.startsWith('h:') && c.modules.includes('tickettool'));
    const mod = def.mod || (k === 'close' || k === 'add' ? (tt ? 'tickettool' : 'tickets') : undefined);
    return { ...def, key: k, name, mod };
  }
  /** a Bot Builder bot's modules (users[id].bot.hosted.modules): it gets their commands, settings and features, like
   *  ReTidl's own bots (Server Settings → Bots → Dashboard). The general commands (help, ping, avatar, polls…) come with
   *  the "utility" module. */
  function setHosted(u) {
    const key = 'h:' + u.id;
    const mods = [...new Set((u.bot.hosted?.modules || []).filter((m) => MODULES[m] && m !== 'utility'))];
    const general = (u.bot.hosted?.modules || []).includes('utility');
    if (!mods.length && !general) { delete CATALOG[key]; return; }
    const all = ['utility', ...mods];
    const commands = Object.keys(CMD).filter((k) => (CMD[k].mod ? all.includes(CMD[k].mod) : k === 'close' || k === 'add' ? all.includes('tickets') || all.includes('tickettool') : general || (k === 'say' && all.includes('say'))));
    CATALOG[key] = {
      get username() { return u.username; }, get displayName() { return u.displayName || u.username; }, get color() { return u.avatarColor || '#5865f2'; }, get description() { return u.bot.description || ''; },
      prefix: '!', avatar: null, modules: all, commands, rename: {}, hosted: true, get scope() { return u.bot.hosted?.scope || {}; },
    };
  }
  // ---------------------------------------------------------------- Doğruluk Cesaret
  const TOD = require('./truthordare');
  /** a truth or a dare (ReTidl's questions and the server's own), not one of the last 15 asked in this server */
  function tod(x, kind, target) {
    const cfg = cfgOf(x.s.id, x.key).truthordare;
    const own = String((kind === 'truth' ? cfg.truths : cfg.dares) || '').split('\n').map((q) => q.trim()).filter(Boolean);
    const pool = [...(cfg.builtin !== false ? (TOD[x.lang] || TOD.en)[kind] : []), ...own];
    if (!pool.length) return eph(x.t('There are no questions yet: add some in the bot\'s settings.', 'Henüz soru yok: botun ayarlarından ekle.'));
    const d = dataOf(x.s.id, x.key);
    const recent = (d.todRecent ||= []);
    const fresh = pool.filter((q) => !recent.includes(q));
    const q = (fresh.length ? fresh : pool)[Math.floor(Math.random() * (fresh.length || pool.length))];
    recent.push(q);
    if (recent.length > 15) recent.splice(0, recent.length - 15);
    const who = target && target !== x.uid ? target : x.uid;
    const truth = kind === 'truth';
    return {
      content: who !== x.uid ? at(who) : undefined,
      embed: embed({
        color: truth ? '#3ba55c' : '#e5484d',
        // (whose turn it is on its own line, the question on its own: not "@name, question")
        author: { name: x.t('Turn: {n}', 'Sıra: {n}', { n: nameOf(who) }), icon: user(who)?.avatar || '' },
        title: truth ? x.t('🤔 Truth', '🤔 Doğruluk') : x.t('🔥 Dare', '🔥 Cesaret'),
        description: `**${q}**`,
        footer: who !== x.uid ? x.t('Asked by {n}', 'Soran: {n}', { n: nameOf(x.uid) }) : x.t('Next: press a button', 'Sıradaki için bir butona bas'),
      }),
      components: [
        { id: 'dc:t', label: x.t('Truth', 'Doğruluk'), emoji: '🤔', style: 'success' },
        { id: 'dc:c', label: x.t('Dare', 'Cesaret'), emoji: '🔥', style: 'danger' },
        { id: 'dc:r', label: x.t('Random', 'Rastgele'), emoji: '🎲', style: 'primary' },
      ],
    };
  }
  const OPT_TR = { user: 'kullanıcı', role: 'rol', channel: 'kanal', number: 'sayı', duration: 'süre', word: 'kelime', text: 'metin' };
  const usageOf = (opts, lang) => (opts || '').split(/\s+/).filter(Boolean).map((o) => { const n = o.replace('?', ''), w = lang === 'tr' ? OPT_TR[n] || n : LANG.pick(lang, n, n); return o.endsWith('?') ? `[${w}]` : `<${w}>`; }).join(' ');
  /** the commands a built-in bot offers in this server (modules switched off take theirs away), in its language */
  function commandsOf(key, s) {
    const lang = s ? langOf(s.id, key) : 'tr';
    // Doğruluk Cesaret: /dogruluk and /cesaret on Turkish servers, /truth and /dare in every other language (both always work)
    const hide = key === 'dc' ? (lang === 'tr' ? ['truth', 'dare'] : ['dogruluk', 'cesaret']) : [];
    return CATALOG[key].commands.filter((n) => !hide.includes(n)).map((n) => commandFor(key, n)).filter((c) => c && (!c.mod || !s || on(s.id, key, c.mod)))
      .map((c) => ({ name: c.name, desc: LANG.pick(lang, c.desc[0], c.desc[1]), usage: usageOf(c.opts, lang), perm: c.perm || null,
        // (what each option is, so the app can offer members, channels or roles while it's typed)
        opts: String(c.opts || '').split(/\s+/).filter(Boolean).map((o) => ({ type: o.replace('?', ''), required: !o.endsWith('?') })) }));
  }

  function lock(x, c, locked, reason) {
    if (!c || c.serverId !== x.s.id) return eph(x.t('Channel not found.', 'Kanal bulunamadı.'));
    c.overrides ||= {};
    const ev = (c.overrides.everyone ||= { allow: [], deny: [] });
    ev.deny = ev.deny.filter((p) => p !== 'sendMessages');
    ev.allow = ev.allow.filter((p) => p !== 'sendMessages');
    if (locked) ev.deny.push('sendMessages');
    store.save(); api.emitServer(x.s);
    return { content: locked ? x.t('🔒 #{c} is locked.{r}', '🔒 #{c} kilitlendi.{r}', { c: c.name, r: why(x, reason) }) : x.t('🔓 #{c} is unlocked.', '🔓 #{c} kilidi açıldı.', { c: c.name }) };
  }
  const sugColors = { open: '#5865f2', approved: '#3ba55c', denied: '#ed4245', considered: '#faa61a' };
  const SUG = { approved: ['Approved', 'Onaylandı'], denied: ['Denied', 'Reddedildi'], considered: ['Considered', 'Değerlendiriliyor'] };
  const sugEmbed = (g, lang) => { const T = tOf(lang); return embed({ color: sugColors[g.status], author: { name: nameOf(g.uid), icon: user(g.uid)?.avatar || '' }, title: T('Suggestion #{n}', 'Öneri #{n}', { n: g.n }) + (g.status !== 'open' ? ` — ${SUG[g.status][lang === 'en' ? 0 : 1]}` : ''), description: g.text, fields: g.reply ? [{ name: T('Reason from {m}', '{m} açıklaması', { m: nameOf(g.by) }), value: g.reply }] : [], footer: g.status === 'open' ? T('Vote with ✅ or ❌', '✅ ya da ❌ ile oy ver') : '' }); };
  function judge(x, n, status, reply) {
    const g = (dataOf(x.s.id, x.key).suggestions || []).find((v) => v.n === n);
    if (!g) return eph(x.t('No suggestion with that number.', 'Bu numarada bir öneri yok.'));
    Object.assign(g, { status, reply: reply || '', by: x.uid });
    const c = chan(g.channelId), m = c && api.findMessage(c.id, g.messageId);
    if (m) { m.embed = sugEmbed(g, x.lang); api.updateMessage(c, m); }
    const log = textChan(x.s, cfgOf(x.s.id, x.key).suggestions.logChannel);
    if (log && log.id !== g.channelId) post(x.key, log.id, { embed: sugEmbed(g, x.lang) });
    const word = LANG.pick(x.lang, SUG[status][0], SUG[status][1]);
    dm(x.key, g.uid, { content: x.t('Your suggestion #{n} in **{s}**: **{w}**.{r}', '**{s}** sunucusundaki #{n} numaralı önerin: **{w}**.{r}', { n, s: x.s.name, w: word, r: reply ? ` ${reply}` : '' }) });
    store.save();
    return eph(x.t('Suggestion #{n}: {w}.', 'Öneri #{n}: {w}.', { n, w: word }));
  }
  const wallet = (sid, key, uid) => (dataOf(sid, key).credits ||= {})[uid] ||= { bal: 0, daily: 0, rep: 0, repGiven: 0 };
  const istanbulMD = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', month: '2-digit', day: '2-digit' }).format(new Date(t));
  const pick = (list, n) => { const a = [...list]; const out = []; while (a.length && out.length < n) out.push(a.splice(rand(0, a.length - 1), 1)[0]); return out; };
  const gwEmbed = (g, lang) => {
    const T = tOf(lang);
    return embed({ color: g.ended ? '#4f545c' : '#eb459e', title: g.prize, description: g.ended ? (g.won?.length ? T('Winner(s): {w}', 'Kazanan(lar): {w}', { w: g.won.map(at).join(', ') }) : T('Nobody entered.', 'Kimse katılmadı.')) : T('Click 🎉 to enter!\nEnds in **{t}**\nHosted by {h}', 'Katılmak için 🎉 butonuna tıkla!\n**{t}** sonra bitiyor\nDüzenleyen: {h}', { t: human(g.endsAt - Date.now(), lang), h: at(g.host) }), footer: T('{w} winner(s) · {e} entered · #{n}', '{w} kazanan · {e} katılımcı · #{n}', { w: g.winners, e: g.entrants.length, n: g.id }) });
  };
  function endGiveaway(s, key, g) {
    const lang = langOf(s.id, key), T = tOf(lang);
    g.ended = true; g.won = pick(g.entrants, g.winners);
    const c = chan(g.channelId), m = c && api.findMessage(c.id, g.messageId);
    if (m) { m.embed = gwEmbed(g, lang); m.components = []; api.updateMessage(c, m); }
    if (c) post(key, c.id, { content: g.won.length ? T('🎉 Congratulations {w}! You won **{p}**!', '🎉 Tebrikler {w}! **{p}** kazandın!', { w: g.won.map(at).join(', '), p: g.prize }) : T('Nobody entered the giveaway for **{p}**. 😢', '**{p}** çekilişine kimse katılmadı. 😢', { p: g.prize }) });
    store.save();
  }

  // ---------------------------------------------------------------- tickets (PBot's simple version)
  function openTicket(s, key, uid) {
    const cfg = cfgOf(s.id, key).tickets, d = dataOf(s.id, key), T = tFor(s, key);
    d.tickets ||= [];
    const open = d.tickets.find((v) => v.uid === uid && !v.closed && chan(v.channelId));
    if (open) return eph(T('You already have a ticket: #{c}', 'Zaten açık bir talebin var: #{c}', { c: chan(open.channelId).name }));
    d.ticketNo = (d.ticketNo || 0) + 1;
    const overrides = { everyone: { allow: [], deny: ['viewChannel'] }, ['u:' + uid]: { allow: ['viewChannel', 'sendMessages', 'attachFiles', 'addReactions'], deny: [] }, ['u:' + idOf(key)]: { allow: ['viewChannel', 'sendMessages'], deny: [] } };
    for (const r of cfg.supportRoles || []) if (role(s, r)) overrides[r] = { allow: ['viewChannel', 'sendMessages', 'attachFiles', 'addReactions'], deny: [] };
    const panel = chan(cfg.panelChannel);
    const c = api.createChannel(s, { name: `ticket-${String(d.ticketNo).padStart(4, '0')}`, categoryId: panel?.categoryId || null, overrides });
    d.tickets.push({ n: d.ticketNo, uid, channelId: c.id, at: Date.now() });
    store.save();
    post(key, c.id, { content: `${at(uid)}${(cfg.supportRoles || []).filter((r) => role(s, r)).map((r) => ` <@&${r}>`).join('')}`, embed: embed({ color: CATALOG[key].color, title: T('Ticket #{n}', 'Talep #{n}', { n: d.ticketNo }), description: fill(cfg.welcome, { uid, s }) }), components: [{ id: 'tk:close', label: T('Close', 'Kapat'), emoji: '🔒', style: 'danger' }] });
    // (`open`: the app takes them straight into their new ticket)
    return { ...eph(T('🎫 Your ticket is open: #{c}', '🎫 Talebin açıldı: #{c}', { c: c.name })), open: c.id };
  }
  function closeTicket(s, key, c, uid) {
    const T = tFor(s, key);
    const tk = (dataOf(s.id, key).tickets || []).find((v) => v.channelId === c.id && !v.closed);
    if (!tk) return eph(T('This is not a ticket.', 'Burası bir talep değil.'));
    if (tk.uid !== uid && !isMod(s, uid) && !(cfgOf(s.id, key).tickets.supportRoles || []).some((r) => hasRole(s, uid, r))) return eph(T('Only the person who opened it or staff can close it.', 'Yalnızca talebi açan kişi ya da ekip kapatabilir.'));
    tk.closed = Date.now();
    const log = textChan(s, cfgOf(s.id, key).tickets.logChannel);
    if (log) {
      const lines = (D.messages[c.id] || []).filter((m) => m.type === 'default').map((m) => `[${new Date(m.ts).toISOString().slice(0, 16).replace('T', ' ')}] ${user(m.authorId)?.username || '?'}: ${m.content || (m.embed ? '[embed] ' + (m.embed.title || '') : '')}`);
      post(key, log.id, { embed: embed({ color: '#4f545c', title: T('Ticket #{n} closed', 'Talep #{n} kapatıldı', { n: tk.n }), description: T('Opened by {a} · closed by {b}', 'Açan: {a} · kapatan: {b}', { a: at(tk.uid), b: at(uid) }) + `\n\`\`\`\n${lines.join('\n').slice(-3500)}\n\`\`\``, footer: T('{n} messages', '{n} mesaj', { n: lines.length }) }) });
    }
    post(key, c.id, { content: T('🔒 This ticket will be deleted in 5 seconds.', '🔒 Bu talep 5 saniye içinde silinecek.') });
    setTimeout(() => { if (D.channels[c.id]) api.deleteChannel(c); }, 5000).unref?.();
    store.save();
    return null;
  }

  // ---------------------------------------------------------------- Tiketçi (Ticket Tool): panels, ticket types, questions, claim, transcripts
  const ttData = (sid, key) => (dataOf(sid, key).tt ||= { no: 0, tickets: [], transcripts: {} });
  const ttOf = (s, c) => (D.botdata[s.id]?.tiketci?.tt?.tickets || []).find((v) => v.channelId === c.id && !v.deleted) || null;
  const ttRoles = (s, key, tk) => { const cfg = cfgOf(s.id, key).tickettool; const btn = cfg.panels.find((p) => p._id === tk.panelId)?.buttons?.[tk.btn]; return [...new Set([...(cfg.supportRoles || []), ...(btn?.supportRoles || [])])].filter((r) => role(s, r)); };
  const ttStaff = (s, key, uid, tk) => isMod(s, uid) || s.ownerId === uid || ttRoles(s, key, tk).some((r) => hasRole(s, uid, r));
  const questionsOf = (btn) => String(btn?.questions || '').split('\n').map((q) => q.trim()).filter(Boolean).slice(0, 5);
  function categoryFor(s, name) {
    if (!name) return null;
    let cat = s.categories.find((c) => c.name.toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'));
    if (!cat) { cat = { id: api.id(), name: str(name, 100) }; s.categories.push(cat); store.save(); }
    return cat.id;
  }
  const ttButtons = (s, key, tk) => {
    const T = tFor(s, key), cfg = cfgOf(s.id, key).tickettool;
    return [{ id: 'tt:close', label: T('Close', 'Kapat'), emoji: '🔒', style: 'danger' }, ...(cfg.claim ? [tk.claimedBy ? { id: 'tt:unclaim', label: T('Claimed by {u}', '{u} üstlendi', { u: nameOf(tk.claimedBy) }).slice(0, 80), emoji: '🙋', style: 'secondary' } : { id: 'tt:claim', label: T('Claim', 'Üstlen'), emoji: '🙋', style: 'success' }] : [])];
  };
  function ttLog(s, key, title, description, col, extra = {}) {
    const c = textChan(s, cfgOf(s.id, key).tickettool.logChannel);
    if (c) post(key, c.id, { embed: embed({ color: col, title, description, ts: Date.now() }), ...extra });
  }
  function ttOpen(s, key, uid, panel, i, answers = []) {
    const cfg = cfgOf(s.id, key).tickettool, d = ttData(s.id, key), T = tFor(s, key);
    const btn = panel?.buttons?.[i] || {};
    const mine = d.tickets.filter((v) => v.uid === uid && !v.closed && !v.deleted && chan(v.channelId));
    if (mine.length >= (Number(cfg.maxOpen) || 1)) return eph(T('You already have {n} open ticket(s): {list}', 'Zaten {n} açık talebin var: {list}', { n: mine.length, list: mine.map((v) => '#' + chan(v.channelId).name).join(', ') }));
    d.no++;
    const type = btn.label || T('Ticket', 'Talep');
    const name = fill(btn.name || 'ticket-{number}', { uid, type: type.toLowerCase(), number: String(d.no).padStart(4, '0') });
    const tk = { n: d.no, uid, panelId: panel?._id || null, btn: i, opened: Date.now(), lastAt: Date.now(), type };
    const overrides = { everyone: { allow: [], deny: ['viewChannel'] }, ['u:' + uid]: { allow: ['viewChannel', 'sendMessages', 'attachFiles', 'addReactions'], deny: [] }, ['u:' + idOf(key)]: { allow: ['viewChannel', 'sendMessages', 'attachFiles', 'addReactions'], deny: [] } };
    for (const r of ttRoles(s, key, tk)) overrides[r] = { allow: ['viewChannel', 'sendMessages', 'attachFiles', 'addReactions'], deny: [] };
    const c = api.createChannel(s, { name, categoryId: categoryFor(s, btn.category) || chan(panel?.channel)?.categoryId || null, overrides });
    Object.assign(tk, { channelId: c.id, name: c.name });
    d.tickets.push(tk);
    if (d.tickets.length > 2000) d.tickets.splice(0, d.tickets.length - 2000);
    const welcome = btn.welcome ? fill(btn.welcome, { uid, s, type }) : T('Hi {u}! Thanks for opening a **{t}** ticket. Tell us what you need; the staff will answer here soon.\nTo close it, click 🔒 Close.', 'Merhaba {u}! **{t}** talebi açtığın için teşekkürler. Neye ihtiyacın olduğunu yaz; ekip kısa sürede burada cevap verecek.\nKapatmak için 🔒 Kapat butonuna tıkla.', { u: at(uid), t: type });
    const m = post(key, c.id, {
      content: `${at(uid)}${cfg.ping ? ttRoles(s, key, tk).map((r) => ` <@&${r}>`).join('') : ''}`,
      embed: embed({ color: color(panel?.color, CATALOG[key].color), title: `${btn.emoji ? btn.emoji + ' ' : ''}${type} #${String(d.no).padStart(4, '0')}`, description: welcome, fields: answers.map(([q, a]) => ({ name: q, value: a || '—' })), footer: T('Opened by {u}', 'Açan: {u}', { u: nameOf(uid) }), ts: Date.now() }),
      components: ttButtons(s, key, tk),
    });
    tk.firstMsg = m?.id;
    store.save();
    ttLog(s, key, T('Ticket opened', 'Talep açıldı'), T('{u} opened **#{c}** ({t})', '{u} **#{c}** talebini açtı ({t})', { u: at(uid), c: c.name, t: type }), '#3ba55c');
    return { ...eph(T('🎫 Your ticket is open: #{c}', '🎫 Talebin açıldı: #{c}', { c: c.name })), open: c.id };
  }
  function ttClaim(s, key, c, uid, claim) {
    const tk = ttOf(s, c), T = tFor(s, key);
    if (!tk || tk.closed) return eph(T('This is not an open ticket.', 'Burası açık bir talep değil.'));
    if (!cfgOf(s.id, key).tickettool.claim) return eph(T('Claiming is turned off.', 'Üstlenme kapalı.'));
    if (!ttStaff(s, key, uid, tk)) return eph(T('Only staff can do that.', 'Bunu yalnızca ekip yapabilir.'));
    if (claim && tk.claimedBy) return eph(T('{u} already claimed this ticket.', 'Bu talebi {u} zaten üstlendi.', { u: at(tk.claimedBy) }));
    if (!claim && !tk.claimedBy) return eph(T('Nobody has claimed this ticket.', 'Bu talebi kimse üstlenmedi.'));
    if (!claim && tk.claimedBy !== uid && !isMod(s, uid)) return eph(T('Only the person who claimed it can let it go.', 'Talebi yalnızca üstlenen kişi bırakabilir.'));
    tk.claimedBy = claim ? uid : null;
    const m = tk.firstMsg && api.findMessage(c.id, tk.firstMsg);
    if (m) { m.components = ttButtons(s, key, tk); api.updateMessage(c, m); }
    store.save();
    return { content: claim ? T('🙋 {u} will handle your ticket.', '🙋 Talebinle {u} ilgilenecek.', { u: at(uid) }) : T('👐 {u} let go of this ticket.', '👐 {u} bu talebi bıraktı.', { u: at(uid) }) };
  }
  function ttCloseAsk(x, reason) {
    const tk = ttOf(x.s, x.c);
    if (!tk || tk.closed) return eph(x.t('This is not an open ticket.', 'Burası açık bir talep değil.'));
    if (tk.uid !== x.uid && !ttStaff(x.s, x.key, x.uid, tk)) return eph(x.t('Only the person who opened it or staff can close it.', 'Yalnızca talebi açan kişi ya da ekip kapatabilir.'));
    if (!cfgOf(x.s.id, x.key).tickettool.confirm) return ttClose(x.s, x.key, x.c, x.uid, reason);
    post(x.key, x.c.id, { content: x.t('Are you sure you want to close this ticket?', 'Bu talebi kapatmak istediğine emin misin?'), components: [{ id: `tt:close-yes:${reason ? encodeURIComponent(reason).slice(0, 60) : ''}`, label: x.t('Close', 'Kapat'), emoji: '🔒', style: 'danger' }, { id: 'tt:cancel', label: x.t('Cancel', 'Vazgeç'), style: 'secondary' }] });
    return null;
  }
  function ttClose(s, key, c, uid, reason) {
    const tk = ttOf(s, c), cfg = cfgOf(s.id, key).tickettool, T = tFor(s, key);
    if (!tk || tk.closed) return eph(T('This is not an open ticket.', 'Burası açık bir talep değil.'));
    tk.closed = Date.now(); tk.closedBy = uid; tk.reason = reason || '';
    c.overrides ||= {};
    c.overrides['u:' + tk.uid] = { allow: [], deny: ['viewChannel'] };
    c.name = api.channelName(`closed-${String(tk.n).padStart(4, '0')}`, 'text');
    store.save(); api.emitServer(s);
    const r = reason ? T('\nReason: {r}', '\nSebep: {r}', { r: reason }) : '';
    post(key, c.id, { embed: embed({ color: '#faa61a', description: T('🔒 Ticket closed by {u}.{r}', '🔒 Talep {u} tarafından kapatıldı.{r}', { u: at(uid), r }) }) });
    post(key, c.id, { embed: embed({ color: '#4f545c', title: T('Support team ticket controls', 'Ekip talep kontrolleri') }), components: [{ id: 'tt:transcript', label: T('Transcript', 'Döküm'), emoji: '📑', style: 'secondary' }, { id: 'tt:reopen', label: T('Open', 'Yeniden aç'), emoji: '🔓', style: 'secondary' }, { id: 'tt:delete', label: T('Delete', 'Sil'), emoji: '⛔', style: 'danger' }] });
    const url = cfg.autoTranscript ? ttTranscript(s, key, tk, c, uid) : null;
    ttLog(s, key, T('Ticket closed', 'Talep kapatıldı'), T('**#{c}** opened by {a} was closed by {b}.{r}', '{a} tarafından açılan **#{c}** talebini {b} kapattı.{r}', { c: tk.name, a: at(tk.uid), b: at(uid), r }), '#faa61a', url ? { components: [{ url, label: T('Transcript', 'Döküm'), style: 'link' }] } : {});
    if (cfg.dmTranscript && url) dm(key, tk.uid, { embed: embed({ color: CATALOG[key].color, title: T('Your ticket was closed', 'Talebin kapatıldı'), description: T('**{t}** in **{s}** was closed.{r}', '**{s}** sunucusundaki **{t}** talebin kapatıldı.{r}', { t: tk.type, s: s.name, r }) }), components: [{ url, label: T('Transcript', 'Döküm'), style: 'link' }] });
    return null;
  }
  function ttReopen(s, key, c, uid) {
    const tk = ttOf(s, c), T = tFor(s, key);
    if (!tk || !tk.closed) return eph(T('This ticket is not closed.', 'Bu talep kapalı değil.'));
    tk.closed = null; tk.lastAt = Date.now(); tk.warned = false;
    c.overrides ||= {}; c.overrides['u:' + tk.uid] = { allow: ['viewChannel', 'sendMessages', 'attachFiles', 'addReactions'], deny: [] };
    c.name = tk.name; store.save(); api.emitServer(s);
    return { embed: embed({ color: '#3ba55c', description: T('🔓 Ticket opened again by {u}.', '🔓 Talep {u} tarafından yeniden açıldı.', { u: at(uid) }) }) };
  }
  function ttTranscript(s, key, tk, c, uid) {
    const d = ttData(s.id, key);
    const id = api.id(), k = crypto.randomBytes(12).toString('hex');
    const msgs = (D.messages[c.id] || []).slice(-1000).map((m) => ({ n: nameOf(m.authorId), av: user(m.authorId)?.avatar || '', bot: !!user(m.authorId)?.bot, c: m.content || '', e: m.embed ? [m.embed.title, m.embed.description, ...(m.embed.fields || []).map((f) => `${f.name}: ${f.value}`)].filter(Boolean).join('\n') : '', img: (m.attachments || []).map((a) => a.url), ts: m.ts }));
    d.transcripts[id] = { key: k, name: tk.name, type: tk.type, server: s.name, opener: nameOf(tk.uid), closer: nameOf(uid), lang: langOf(s.id, key), at: Date.now(), msgs };
    const ids = Object.keys(d.transcripts);
    if (ids.length > 300) for (const old of ids.slice(0, ids.length - 300)) delete d.transcripts[old];
    store.save();
    return `${api.baseUrl}/transcript/${s.id}/${id}/${k}`;
  }
  /** the transcript page (GET /transcript/:sid/:id/:key), plain HTML (null: no such transcript) */
  function transcriptPage(sid, id, k) {
    const tr = D.botdata[sid]?.tiketci?.tt?.transcripts?.[id];
    if (!tr || typeof k !== 'string' || tr.key !== k) return null;
    const T = tOf(tr.lang), esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
    const safe = (u) => (/^(https?:\/\/|\/)/.test(u) ? esc(u) : '');
    const when = (t) => new Date(t).toLocaleString(LANG.LOCALE[tr.lang] || 'tr-TR', { timeZone: 'Europe/Istanbul' });
    const rows = tr.msgs.map((m) => `<div class="m"><div class="av">${safe(m.av) ? `<img src="${safe(m.av)}" alt="">` : esc((m.n || '?')[0])}</div><div class="b"><div class="h"><b>${esc(m.n)}</b>${m.bot ? '<span class="tag">BOT</span>' : ''}<time>${esc(when(m.ts))}</time></div>${m.c ? `<div class="c">${esc(m.c)}</div>` : ''}${m.e ? `<div class="e">${esc(m.e)}</div>` : ''}${m.img.map((u) => (safe(u) ? `<img class="i" src="${safe(u)}" alt="">` : '')).join('')}</div></div>`).join('');
    return `<!doctype html><html lang="${LANG.norm(tr.lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(T('Transcript', 'Döküm'))} · #${esc(tr.name)}</title>
<style>body{margin:0;background:#0c0a14;color:#dbdee1;font:15px/1.4 system-ui,sans-serif}header{padding:20px 24px;background:#2b2d31;border-bottom:1px solid #111}h1{margin:0 0 6px;font-size:20px;color:#fff}header p{margin:0;color:#949ba4;font-size:13px}main{max-width:900px;margin:0 auto;padding:12px 16px}.m{display:flex;gap:12px;padding:8px 0}.av{width:40px;height:40px;border-radius:50%;background:#5865f2;flex-shrink:0;display:grid;place-items:center;color:#fff;font-weight:700;overflow:hidden}.av img{width:100%;height:100%;object-fit:cover}.b{min-width:0}.h{display:flex;gap:8px;align-items:baseline}.h b{color:#fff}.tag{background:#5865f2;color:#fff;font-size:10px;font-weight:700;padding:0 5px;border-radius:3px}time{color:#949ba4;font-size:12px}.c{white-space:pre-wrap;word-break:break-word}.e{white-space:pre-wrap;border-left:4px solid #f0b232;background:#2b2d31;padding:8px 10px;border-radius:4px;margin-top:4px}.i{max-width:320px;max-height:240px;border-radius:6px;margin-top:4px;display:block}</style></head>
<body><header><h1>#${esc(tr.name)}</h1><p>${esc(tr.server)} · ${esc(tr.type)} · ${esc(T('Opened by {a}, closed by {b}', 'Açan: {a}, kapatan: {b}', { a: tr.opener, b: tr.closer }))} · ${esc(T('{n} messages', '{n} mesaj', { n: tr.msgs.length }))} · ${esc(when(tr.at))}</p></header><main>${rows}</main></body></html>`;
  }
  function ttButton(s, c, m, uid, id, key) {
    const T = tFor(s, key);
    const tk = ttOf(s, c);
    if (id === 'tt:close') return ttCloseAsk({ s, c, uid, key, t: T, lang: langOf(s.id, key) });
    if (id.startsWith('tt:close-yes')) {
      if (!tk || tk.closed) return eph(T('This is not an open ticket.', 'Burası açık bir talep değil.'));
      if (tk.uid !== uid && !ttStaff(s, key, uid, tk)) return eph(T('Only the person who opened it or staff can close it.', 'Yalnızca talebi açan kişi ya da ekip kapatabilir.'));
      api.removeMessages(c, [m.id]);
      return ttClose(s, key, c, uid, decodeURIComponent(id.slice('tt:close-yes:'.length) || ''));
    }
    if (id === 'tt:cancel') { api.removeMessages(c, [m.id]); return null; }
    if (id === 'tt:claim') return ttClaim(s, key, c, uid, true);
    if (id === 'tt:unclaim') return ttClaim(s, key, c, uid, false);
    if (id.startsWith('tt:cr-')) {
      if (!tk || tk.closed) return eph(T('This is not an open ticket.', 'Burası açık bir talep değil.'));
      if (uid !== tk.uid) return eph(T('Only the person who opened the ticket can answer.', 'Yalnızca talebi açan kişi cevap verebilir.'));
      api.removeMessages(c, [m.id]);
      if (id === 'tt:cr-no') return { content: T('❌ {u} wants to keep the ticket open.', '❌ {u} talebin açık kalmasını istiyor.', { u: at(uid) }) };
      return ttClose(s, key, c, uid, decodeURIComponent(id.slice('tt:cr-yes:'.length) || ''));
    }
    // the ones below are for the staff
    if (!tk) return eph(T('This is not a ticket.', 'Burası bir talep değil.'));
    if (!ttStaff(s, key, uid, tk)) return eph(T('Only staff can do that.', 'Bunu yalnızca ekip yapabilir.'));
    if (id === 'tt:transcript') { const url = ttTranscript(s, key, tk, c, uid); return { embed: embed({ color: CATALOG[key].color, title: T('📑 Transcript saved', '📑 Döküm kaydedildi') }), components: [{ url, label: T('Open transcript', 'Dökümü aç'), style: 'link' }] }; }
    if (id === 'tt:reopen') return ttReopen(s, key, c, uid);
    if (id === 'tt:delete') {
      post(key, c.id, { content: T('⛔ This ticket will be deleted in 5 seconds.', '⛔ Bu talep 5 saniye içinde silinecek.') });
      ttLog(s, key, T('Ticket deleted', 'Talep silindi'), T('**#{c}** was deleted by {u}.', '**#{c}** talebini {u} sildi.', { c: tk.name, u: at(uid) }), '#ed4245');
      tk.deleted = Date.now();
      setTimeout(() => { if (D.channels[c.id]) api.deleteChannel(c); }, 5000).unref?.();
      store.save();
      return null;
    }
    return null;
  }

  // ---------------------------------------------------------------- posts made from the dashboard: reaction roles, embeds, ticket panels
  function rrEmbed(menu, s, T) {
    return embed({ color: color(menu.color), title: menu.title || T('Pick your roles', 'Rollerini seç'), description: [menu.description, '', ...(menu.pairs || []).filter((p) => role(s, p.role)).map((p) => `${p.emoji || '•'} — <@&${p.role}>${p.label ? ` ${p.label}` : ''}`)].join('\n').trim() });
  }
  function syncPosts(s, key) {
    const cfg = cfgOf(s.id, key), T = tFor(s, key);
    const upsert = (item, channelId, msg) => {
      const c = textChan(s, channelId);
      if (!c) return;
      const old = item.messageId && item.channelId === c.id && api.findMessage(c.id, item.messageId);
      if (old) { Object.assign(old, msg); api.updateMessage(c, old); return old; }
      if (item.messageId && chan(item.channelId)) api.removeMessages(chan(item.channelId), [item.messageId]);
      const m = post(key, c.id, msg);
      item.messageId = m.id; item.channelId = c.id;
      return m;
    };
    const has = (mod) => CATALOG[key].modules.includes(mod) && cfg[mod].on;
    if (has('reactionroles')) {
      for (const menu of cfg.reactionroles.menus || []) {
        menu._id ||= api.id();
        const pairs = (menu.pairs || []).filter((p) => role(s, p.role));
        const buttons = menu.style === 'buttons';
        const m = upsert(menu, menu.channel, { embed: rrEmbed(menu, s, T), components: buttons ? pairs.map((p, i) => ({ id: `rr:${menu._id}:${i}`, label: p.label || role(s, p.role).name, emoji: p.emoji || '', style: 'secondary' })) : [] });
        if (m && !buttons) { m.reactions = {}; for (const p of pairs) if (p.emoji) m.reactions[p.emoji] = [idOf(key)]; api.updateMessage(chan(m.channelId), m); }
      }
    }
    if (has('embeds')) {
      for (const e of cfg.embeds.list || []) upsert(e, e.channel, { content: e.content || '', embed: embed({ color: color(e.color), title: e.title || '', description: e.description || '', image: /^https?:\/\//.test(e.image || '') ? e.image : '', thumbnail: /^https?:\/\//.test(e.thumbnail || '') ? e.thumbnail : '', footer: e.footer || '' }) });
    }
    if (has('tickets') && cfg.tickets.panelChannel) {
      const t = cfg.tickets;
      upsert(t, t.panelChannel, { embed: embed({ color: CATALOG[key].color, title: t.title || T('Support', 'Destek'), description: t.description || '' }), components: [{ id: 'tk:open', label: t.button || T('Open a ticket', 'Talep aç'), emoji: '🎫', style: 'primary' }] });
    }
    if (has('tickettool')) {
      for (const p of cfg.tickettool.panels || []) {
        p._id ||= api.id();
        if (!(p.buttons || []).length) p.buttons = [{ _id: api.id(), label: T('Open a ticket', 'Talep aç'), emoji: '🎫', style: 'primary', category: '', name: '', supportRoles: [], welcome: '', questions: '' }];
        upsert(p, p.channel, { embed: embed({ color: color(p.color, CATALOG[key].color), title: p.title || T('Support', 'Destek'), description: p.description || T('To open a ticket, click a button below.', 'Talep açmak için aşağıdaki butonlardan birine tıkla.') }), components: p.buttons.slice(0, 15).map((b, i) => ({ id: `tt:open:${p._id}:${i}`, label: b.label || T('Open a ticket', 'Talep aç'), emoji: b.emoji || '🎫', style: b.style || 'primary' })) });
      }
    }
    store.save();
  }
  /** the language changed: the texts nobody changed follow it, and the posted panels are written again */
  function setLang(s, key, lang) { swapTexts(cfgOf(s.id, key), lang); syncPosts(s, key); }

  // ---------------------------------------------------------------- logs
  function log(s, kind, make) {
    for (const key of botsWith(s, 'logs')) {
      const cfg = cfgOf(s.id, key).logs, c = textChan(s, cfg.channel);
      if (c && cfg[kind]) post(key, c.id, { embed: embed({ ts: Date.now(), ...make(tFor(s, key), langOf(s.id, key)) }) });
    }
  }

  // ---------------------------------------------------------------- automod
  const recent = new Map(); // serverId:userId -> [{ at, text }]
  const EMOJI_RX = /\p{Extended_Pictographic}|<:[a-z0-9_]+:[^>]+>/gu;
  // links with or without https:// ("google.com", "www.x.net/a", "discord.gg/abc"); a bare one only with a real
  // ending, so "geldim.sonra" or "1.5" isn't a link
  const TLDS = 'com|net|org|gg|io|me|tr|co|xyz|app|link|ly|tv|ru|de|uk|info|biz|online|site|store|shop|fun|club|live|dev|ai|to|cc|be|us|eu|fr|it|nl|pl|es|ca|in|jp|cn|br|au|tk|ml|ga|cf|gq|top|icu|vip|pro|gl|gd|is|so|sh|lol|win|bet|cam|sex|xxx|porn|onion';
  const LINK_RX = new RegExp(`https?:\\/\\/([^\\s/]+)|(?<![\\p{L}\\p{N}@.-])((?:www\\.)?(?:[a-z0-9-]+\\.)+(?:${TLDS}))(?![\\p{L}\\p{N}-])`, 'giu');
  // Banned words, also when written to slip past: "h.e.l.l.o", "h e l l o", "h-e-llo", "heeelloo", "h3ll0", "HÉLLO".
  // Letters and the word are folded alike (lower case, no accents, ı → i); between the letters of a word of 3+
  // letters up to 3 other characters (dots, spaces, dashes…) may stand; each letter may repeat; common look-alike
  // digits and signs count as the letter. The whole thing must still be a word of its own ("class" isn't "ass").
  const foldWords = (x) => String(x || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
  const LOOKS = { a: 'a4@', e: 'e3€', i: 'i1!|l', o: 'o0', s: 's5$', t: 't7+', g: 'g9', b: 'b8', l: 'l1|i', z: 'z2' };
  const rxEsc = (ch) => ch.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
  const badRxCache = new Map();
  function badWordRx(raw) {
    const w = foldWords(raw).trim();
    if (!w) return null;
    if (badRxCache.has(w)) return badRxCache.get(w);
    const chars = [...w];
    const letters = chars.filter((ch) => /[\p{L}\p{N}]/u.test(ch)).length;
    const gap = letters >= 3 ? '[^\\p{L}\\p{N}]{0,3}' : ''; // (short words like "am" only as they are: "a m" is too common)
    const one = (ch) => (/\s/.test(ch) ? '[^\\p{L}\\p{N}]{1,3}' : `[${[...new Set(LOOKS[ch] || ch)].map(rxEsc).join('')}]+`);
    const body = chars.map(one).join(gap);
    const rx = new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'u');
    if (badRxCache.size > 2000) badRxCache.clear();
    badRxCache.set(w, rx);
    return rx;
  }
  function automod(s, key, c, m) {
    const a = cfgOf(s.id, key).automod, T = tFor(s, key);
    const uid = m.authorId;
    if (isMod(s, uid) || s.ownerId === uid || (a.ignoreChannels || []).includes(c.id) || (s.memberRoles[uid] || []).some((r) => (a.ignoreRoles || []).includes(r))) return false;
    const text = m.content || '';
    const low = text.toLocaleLowerCase('tr-TR');
    let reason = null;
    if (a.badwordsOn) { const folded = foldWords(text); if (String(a.badwords || '').split(',').some((w) => badWordRx(w)?.test(folded))) reason = T('watch your language', 'bu kelime burada yasak'); }
    if (!reason && a.invitesOn && /(\/invite\/|discord\.gg\/|discord\.com\/invite\/)[\w-]+/i.test(text)) reason = T("server invites aren't allowed here", 'burada sunucu davetleri yasak');
    if (!reason && a.linksOn) {
      const allow = String(a.linkAllow || '').split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
      const links = [...text.matchAll(LINK_RX)].map((x) => (x[1] || x[2]).toLowerCase().replace(/^www\./, ''));
      if (links.some((h) => !allow.some((d) => h === d || h.endsWith('.' + d)) && !api.ownHost(h))) reason = T("links aren't allowed here", 'burada bağlantı paylaşmak yasak');
    }
    if (!reason && a.capsOn) { const letters = text.replace(/[^\p{L}]/gu, ''); if (letters.length >= 8 && letters.replace(/[^\p{Lu}]/gu, '').length / letters.length * 100 >= a.capsPercent) reason = T('too many capital letters', 'çok fazla büyük harf kullandın'); }
    if (!reason && a.mentionsOn && (text.match(/@[a-z0-9_.]+|<@&\d+>/gi) || []).length > a.mentionsMax) reason = T('too many mentions', 'çok fazla kişiyi etiketledin');
    if (!reason && a.emojisOn && (text.match(EMOJI_RX) || []).length > a.emojisMax) reason = T('too many emoji', 'çok fazla emoji kullandın');
    if (!reason && a.linesOn && text.split('\n').length > a.linesMax) reason = T('too many lines', 'çok fazla satır yazdın');
    const k = s.id + ':' + uid, list = (recent.get(k) || []).filter((r) => Date.now() - r.at < 60e3);
    list.push({ at: Date.now(), text: low });
    recent.set(k, list);
    if (!reason && a.spamOn && list.filter((r) => Date.now() - r.at < a.spamSeconds * 1000).length > a.spamCount) reason = T("you're sending messages too fast", 'çok hızlı mesaj gönderiyorsun');
    if (!reason && a.dupOn && low && list.filter((r) => r.text === low).length >= a.dupCount) reason = T('stop repeating the same message', 'aynı mesajı tekrarlama');
    if (!reason) return false;
    api.removeMessages(c, [m.id]);
    notice(key, c.id, `${at(uid)}, ${reason}.`);
    const bot = idOf(key), r = T('Automod: {w}', 'Otomatik moderasyon: {w}', { w: reason });
    if (a.action === 'warn') warn(s, key, uid, bot, r);
    if (a.action === 'timeout' && R.outranks(s, bot, uid)) { const ms = (Number(a.minutes) || 10) * 60e3; timeout(s, key, uid, bot, ms, r); addCase(s, key, 'timeout', uid, bot, r, { duration: ms }); }
    if (a.action === 'kick' && R.outranks(s, bot, uid)) { addCase(s, key, 'kick', uid, bot, r); api.removeMember(s, uid, 'kick'); }
    if (a.action === 'ban' && R.outranks(s, bot, uid)) { addCase(s, key, 'ban', uid, bot, r); ban(s, uid, bot, r); }
    const lc = textChan(s, a.logChannel);
    if (lc) post(key, lc.id, { embed: embed({ color: '#ed4245', title: T('Automod', 'Otomatik moderasyon'), description: T('Deleted a message from {u} in #{c}: {w}', '#{c} kanalında {u} kişisinin mesajı silindi: {w}', { u: at(uid), c: c.name, w: reason }), fields: text ? [{ name: T('Message', 'Mesaj'), value: text.slice(0, 1000) }] : [] }) });
    return true;
  }

  // ---------------------------------------------------------------- custom commands / auto responder
  function custom(s, key, c, m) {
    const cfg = cfgOf(s.id, key).custom;
    const text = (m.content || '').trim(), low = text.toLocaleLowerCase('tr-TR');
    for (const cc of cfg.commands || []) {
      const trig = String(cc.trigger || '').toLocaleLowerCase('tr-TR').trim();
      if (!trig || !cc.response) continue;
      let args = null;
      if ((cc.mode === 'command' || !cc.mode) && !cmdChannelsFor(s, key, c, m.authorId)) { const p = (cfg.prefix || CATALOG[key].prefix) + trig; if (low === p || low.startsWith(p + ' ')) args = text.slice(p.length).trim(); }
      else if (cc.mode === 'exact' && low === trig) args = '';
      else if (cc.mode === 'contains' && low.includes(trig)) args = '';
      else if (cc.mode === 'startswith' && low.startsWith(trig)) args = text.slice(trig.length).trim();
      if (args === null) continue;
      const out = fill(cc.response, { uid: m.authorId, s, c, args });
      if (cc.dm) dm(key, m.authorId, { content: out }); else post(key, c.id, { content: out, replyTo: m.id });
      const roles = new Set(s.memberRoles[m.authorId] || []);
      for (const r of cc.addRoles || []) if (botCanRole(s, key, r)) roles.add(r);
      for (const r of cc.removeRoles || []) if (botCanRole(s, key, r)) roles.delete(r);
      if ((cc.addRoles || []).length || (cc.removeRoles || []).length) setRoles(s, m.authorId, [...roles]);
      if (cc.deleteTrigger) api.removeMessages(c, [m.id]);
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- what happens in the server
  function onMessage(s, c, m) {
    if (!s || user(m.authorId)?.bot || m.type !== 'default') return;
    for (const key of Object.keys(CATALOG)) {
      if (!inServer(s, key)) continue;
      if (on(s.id, key, 'automod') && inScope(s, key, 'automod', c) && automod(s, key, c, m)) return; // (deleted: nothing else happens)
    }
    if (inServer(s, 'tiketci')) { const tk = ttOf(s, c); if (tk && !tk.closed) { tk.lastAt = Date.now(); tk.warned = false; } }
    for (const key of Object.keys(CATALOG)) {
      if (!inServer(s, key)) continue;
      const lang = langOf(s.id, key), T = tOf(lang);
      if (on(s.id, key, 'custom') && inScope(s, key, 'custom', c)) custom(s, key, c, m);
      if (on(s.id, key, 'levels') && inScope(s, key, 'levels', c)) onMessageLevels(s, key, c, m);
      if (on(s.id, key, 'afk') && inScope(s, key, 'afk', c)) {
        const afk = dataOf(s.id, key).afk || {};
        if (afk[m.authorId]) { delete afk[m.authorId]; notice(key, c.id, T('👋 Welcome back {u}, I removed your AFK.', '👋 Tekrar hoş geldin {u}, AFK durumunu kaldırdım.', { u: at(m.authorId) }), 8000); }
        for (const [id, a] of Object.entries(afk)) if ((m.content || '').toLowerCase().includes('@' + user(id)?.username)) post(key, c.id, { content: T('💤 **{n}** is AFK: {t} — {a}', '💤 **{n}** AFK: {t} — {a}', { n: nameOf(id), t: a.text, a: ago(a.at, lang) }), replyTo: m.id });
      }
      if (on(s.id, key, 'autodelete') && inScope(s, key, 'autodelete', c)) {
        const rule = (cfgOf(s.id, key).autodelete.list || []).find((r) => r.channel === c.id);
        if (rule && !(rule.keepMods && isMod(s, m.authorId))) setTimeout(() => api.removeMessages(c, [m.id]), Math.max(5, Number(rule.seconds) || 60) * 1000).unref?.();
      }
    }
  }
  const joins = new Map(); // serverId -> [time]
  const raidUntil = new Map();
  function onJoin(s, uid) {
    const u = user(uid);
    if (!u) return;
    for (const key of Object.keys(CATALOG)) {
      if (!inServer(s, key) || u.bot) continue;
      const lang = langOf(s.id, key), T = tOf(lang);
      if (on(s.id, key, 'antiraid')) {
        const a = cfgOf(s.id, key).antiraid, alert = textChan(s, a.alertChannel);
        if (a.minAge && a.ageAction !== 'off' && Date.now() - u.createdAt < a.minAge * 86400e3) {
          const r = T('Anti-raid: account younger than {d} days', 'Baskın koruması: hesap {d} günden yeni', { d: a.minAge });
          addCase(s, key, a.ageAction, uid, idOf(key), r);
          if (a.ageAction === 'ban') ban(s, uid, idOf(key), r); else api.removeMember(s, uid, 'kick');
          if (alert) post(key, alert.id, { content: T('🛡️ {u} was {a}: their account is only {t} old.', '🛡️ {u} {a}: hesabı yalnızca {t} önce açılmış.', { a: a.ageAction === 'ban' ? T('banned', 'yasaklandı') : T('kicked', 'atıldı'), u: at(uid), t: human(Date.now() - u.createdAt, lang) }) });
          return;
        }
        const list = (joins.get(s.id) || []).filter((t) => Date.now() - t < a.seconds * 1000);
        list.push(Date.now()); joins.set(s.id, list);
        if (list.length >= a.joins && !(raidUntil.get(s.id) > Date.now())) {
          raidUntil.set(s.id, Date.now() + 10 * 60e3);
          const what = { alert: T('only reported', 'yalnızca bildirilecek'), timeout: T('timed out', 'zaman aşımına alınacak'), kick: T('kicked', 'atılacak'), ban: T('banned', 'yasaklanacak') }[a.action];
          if (alert) post(key, alert.id, { content: T('🚨 **Raid detected**: {n} people joined in {s} seconds. For 10 minutes new members are {w}.', '🚨 **Baskın algılandı**: {s} saniyede {n} kişi katıldı. 10 dakika boyunca yeni üyeler {w}.', { n: list.length, s: a.seconds, w: what }) });
        }
        if (raidUntil.get(s.id) > Date.now() && a.action !== 'alert') {
          const r = T('Anti-raid: joined during a raid', 'Baskın koruması: baskın sırasında katıldı');
          if (a.action === 'timeout') timeout(s, key, uid, idOf(key), 3600e3, r);
          else if (a.action === 'kick') { api.removeMember(s, uid, 'kick'); return; }
          else if (a.action === 'ban') { ban(s, uid, idOf(key), r); return; }
        }
      }
      if (on(s.id, key, 'welcome')) {
        const w = cfgOf(s.id, key).welcome, c = textChan(s, w.channel);
        if (c) post(key, c.id, { content: fill(w.message, { uid, s }), ...(w.card ? { card: { kind: 'welcome', user: userCard(uid), title: fill(w.cardTitle, { uid, s }), text: fill(w.cardText, { uid, s }), color: color(w.cardColor) } } : {}) });
        if (w.dm && w.dmMessage) dm(key, uid, { content: fill(w.dmMessage, { uid, s }) });
      }
      if (on(s.id, key, 'autorole')) {
        const a = cfgOf(s.id, key).autorole;
        const give = () => { const ss = D.servers[s.id]; if (ss?.members.includes(uid)) setRoles(ss, uid, [...(ss.memberRoles[uid] || []), ...(a.roles || []).filter((r) => role(ss, r) && botCanRole(ss, key, r))]); };
        if ((a.roles || []).length) { if (a.delay > 0) (dataOf(s.id, key).pendingRoles ||= []).push({ uid, at: Date.now() + a.delay * 60e3 }); else give(); }
      }
    }
    log(s, 'joins', (T, lang) => ({ color: '#3ba55c', author: { name: u.username, icon: u.avatar || '' }, title: T('Member joined', 'Üye katıldı'), description: T('{u} · account made {a}', '{u} · hesap {a} açıldı', { u: at(uid), a: ago(u.createdAt, lang) }), footer: T('ID: {id} · {n} members', 'ID: {id} · {n} üye', { id: uid, n: s.members.length }) }));
  }
  function onLeave(s, uid, how) {
    const u = user(uid);
    if (!u) return;
    for (const key of botsWith(s, 'welcome')) {
      const w = cfgOf(s.id, key).welcome, T = tFor(s, key);
      if (how === 'ban' && w.ban && w.banMessage) { const c = textChan(s, w.leaveChannel || w.channel); if (c) post(key, c.id, { content: fill(w.banMessage, { uid, s }) }); continue; }
      if (!w.leave) continue;
      const c = textChan(s, w.leaveChannel || w.channel);
      if (c) post(key, c.id, { content: fill(w.leaveMessage, { uid, s }), ...(CATALOG[key].modules.includes('colors') && w.card ? { card: { kind: 'welcome', user: userCard(uid), title: T('GOODBYE', 'GÖRÜŞÜRÜZ'), text: T('{n} members left', '{n} üye kaldı', { n: s.members.length }), color: '#4f545c' } } : {}) });
    }
    if (how === 'kick') log(s, 'mod', (T) => ({ color: '#e67e22', title: T('Member kicked', 'Üye atıldı'), description: at(uid) }));
    log(s, 'leaves', (T) => ({ color: '#ed4245', author: { name: u.username, icon: u.avatar || '' }, title: T('Member left', 'Üye ayrıldı'), description: at(uid), footer: `ID: ${uid}` }));
  }
  function onBan(s, uid, by, reason) { log(s, 'bans', (T) => ({ color: '#ed4245', title: T('Member banned', 'Üye yasaklandı'), description: T('{u} by {b}', '{u} · yasaklayan: {b}', { u: at(uid), b: at(by) }) + (reason ? T('\nReason: {r}', '\nSebep: {r}', { r: reason }) : '') })); }
  function onUnban(s, uid, by) { log(s, 'bans', (T) => ({ color: '#3ba55c', title: T('Member unbanned', 'Yasak kaldırıldı'), description: T('{u} by {b}', '{u} · kaldıran: {b}', { u: at(uid), b: at(by) }) })); }
  function onRoles(s, uid, before, after, by) {
    const added = after.filter((r) => !before.includes(r)), removed = before.filter((r) => !after.includes(r));
    if (!added.length && !removed.length) return;
    log(s, 'roles', (T) => ({ color: '#5865f2', title: T('Roles changed', 'Roller değişti'), description: `${at(uid)}${by ? T(' by {b}', ' · değiştiren: {b}', { b: at(by) }) : ''}${added.length ? `\n➕ ${added.map((r) => `<@&${r}>`).join(' ')}` : ''}${removed.length ? `\n➖ ${removed.map((r) => `<@&${r}>`).join(' ')}` : ''}` }));
  }
  function onTimeout(s, uid, by, minutes) { log(s, 'mod', (T, lang) => ({ color: '#faa61a', title: minutes ? T('Member timed out', 'Üyeye zaman aşımı uygulandı') : T('Timeout removed', 'Zaman aşımı kaldırıldı'), description: T('{u} by {b}', '{u} · uygulayan: {b}', { u: at(uid), b: at(by) }) + (minutes ? ` (${human(minutes * 60e3, lang)})` : '') })); }
  function onChannel(s, c, what) { log(s, 'channels', (T) => ({ color: what === 'create' ? '#3ba55c' : '#ed4245', title: what === 'create' ? T('Channel made', 'Kanal açıldı') : T('Channel deleted', 'Kanal silindi'), description: `#${c.name}` })); }
  function onEdit(s, c, m, before) {
    if (user(m.authorId)?.bot || before === m.content) return;
    log(s, 'msgEdit', (T) => ({ color: '#faa61a', author: { name: user(m.authorId)?.username || '?', icon: user(m.authorId)?.avatar || '' }, title: T('Message edited in #{c}', '#{c} kanalında mesaj düzenlendi', { c: c.name }), fields: [{ name: T('Before', 'Önce'), value: (before || '—').slice(0, 1000) }, { name: T('After', 'Sonra'), value: (m.content || '—').slice(0, 1000) }], footer: `ID: ${m.id}` }));
  }
  function onDelete(s, c, msgs) {
    for (const m of msgs.slice(0, 10)) {
      if (user(m.authorId)?.bot || m.type !== 'default') continue;
      log(s, 'msgDelete', (T) => ({ color: '#ed4245', author: { name: user(m.authorId)?.username || '?', icon: user(m.authorId)?.avatar || '' }, title: T('Message deleted in #{c}', '#{c} kanalında mesaj silindi', { c: c.name }), description: (m.content || (m.attachments?.length ? T('[picture]', '[resim]') : m.gif ? '[GIF]' : '—')).slice(0, 2000), footer: `ID: ${m.id}` }));
    }
  }
  // VIP protection: a moderator who kicks or bans too many people in an hour loses their roles
  const modActs = new Map();
  function onModAction(s, mod, kind) {
    if (user(mod)?.bot || mod === s.ownerId) return;
    for (const key of botsWith(s, 'vip')) {
      const v = cfgOf(s.id, key).vip, k = s.id + ':' + mod, T = tFor(s, key);
      const list = (modActs.get(k) || []).filter((t) => Date.now() - t < 3600e3);
      list.push(Date.now()); modActs.set(k, list);
      if (list.length <= v.max || !R.outranks(s, idOf(key), mod)) continue;
      const took = (s.memberRoles[mod] || []).filter((r) => botCanRole(s, key, r));
      setRoles(s, mod, (s.memberRoles[mod] || []).filter((r) => !took.includes(r)));
      modActs.delete(k);
      const c = textChan(s, v.logChannel);
      if (c) post(key, c.id, { content: T('🛡️ **VIP protection**: {u} kicked/banned {n} people in an hour, so I took their roles away.', '🛡️ **VIP koruması**: {u} bir saatte {n} kişiyi attı/yasakladı, bu yüzden rollerini aldım.', { u: at(mod), n: list.length }) });
    }
  }
  // reactions: reaction roles and the starboard
  function onReaction(s, c, m, emoji, uid, added) {
    if (user(uid)?.bot) return;
    for (const key of Object.keys(CATALOG)) {
      if (!inServer(s, key)) continue;
      if (on(s.id, key, 'reactionroles')) {
        const menu = (cfgOf(s.id, key).reactionroles.menus || []).find((x) => x.messageId === m.id);
        const pair = menu?.pairs?.find((p) => p.emoji === emoji && role(s, p.role));
        if (pair) reactRole(s, key, menu, pair, uid, added);
      }
      if (on(s.id, key, 'starboard')) star(s, key, c, m);
    }
  }
  function reactRole(s, key, menu, pair, uid, added) {
    if (!botCanRole(s, key, pair.role)) return;
    const r = pair.role, has = hasRole(s, uid, r), mode = menu.mode || 'normal';
    const d = dataOf(s.id, key);
    if (mode === 'binding' && (d.bound ||= {})[menu._id + ':' + uid]) return;
    let want = has;
    if (mode === 'reversed') want = !added;
    else if (mode === 'verify') want = added ? true : has;
    else if (mode === 'drop') want = added ? false : has;
    else want = added;
    if (want === has) return;
    let roles = (s.memberRoles[uid] || []).filter((x) => x !== r);
    if (want) {
      if (mode === 'unique' || mode === 'binding') { const others = menu.pairs.map((p) => p.role).filter((x) => x !== r); roles = roles.filter((x) => !others.includes(x)); }
      roles.push(r);
      if (mode === 'binding') d.bound[menu._id + ':' + uid] = r;
      if (mode === 'temp') (d.tempRoles ||= []).push({ uid, role: r, at: Date.now() + (Number(menu.minutes) || 60) * 60e3 });
    }
    setRoles(s, uid, roles);
  }
  function star(s, key, c, m) {
    const st = cfgOf(s.id, key).starboard, board = textChan(s, st.channel);
    if (!board || c.id === board.id) return;
    const voters = (m.reactions?.[st.emoji || '⭐'] || []).filter((v) => st.self || v !== m.authorId);
    const d = (dataOf(s.id, key).stars ||= {});
    const em = embed({ color: '#ffac33', author: { name: nameOf(m.authorId), icon: user(m.authorId)?.avatar || '' }, description: m.content || '', image: m.attachments?.[0]?.url || m.gif?.url || '', footer: `#${c.name}`, ts: m.ts, jump: { channelId: c.id, id: m.id } });
    const content = `${st.emoji || '⭐'} **${voters.length}** · #${c.name}`;
    const old = d[m.id] && api.findMessage(board.id, d[m.id]);
    if (voters.length >= (Number(st.threshold) || 3)) {
      if (old) { old.content = content; old.embed = em; api.updateMessage(board, old); }
      else { const sm = post(key, board.id, { content, embed: em }); if (sm) { d[m.id] = sm.id; store.save(); } }
    } else if (old) { api.removeMessages(board, [old.id]); delete d[m.id]; store.save(); }
  }

  // ---------------------------------------------------------------- buttons and forms
  function onButton(s, c, m, uid, id) {
    const key = keyOf(m.authorId);
    if (!key) return null;
    const T = tFor(s, key);
    if (id.startsWith('tt:open:')) {
      const [, , panelId, i] = id.split(':');
      const panel = (cfgOf(s.id, key).tickettool.panels || []).find((p) => p._id === panelId);
      if (!panel) return eph(T('That panel is gone.', 'Bu panel artık yok.'));
      const btn = panel.buttons?.[+i];
      const qs = questionsOf(btn);
      if (qs.length) {
        const mine = (ttData(s.id, key).tickets || []).filter((v) => v.uid === uid && !v.closed && !v.deleted && chan(v.channelId));
        if (mine.length >= (Number(cfgOf(s.id, key).tickettool.maxOpen) || 1)) return ttOpen(s, key, uid, panel, +i); // (says it's too many)
        return { form: { id: `tt:${panelId}:${i}`, title: btn.label || T('Open a ticket', 'Talep aç'), submit: T('Open', 'Aç'), fields: qs.map((q) => ({ label: q.slice(0, 100), long: true })) } };
      }
      return ttOpen(s, key, uid, panel, +i);
    }
    if (id.startsWith('tt:')) return ttButton(s, c, m, uid, id, key);
    if (id.startsWith('dc:')) { const k = id.slice(3); return tod({ s, c, uid, key, lang: langOf(s.id, key), t: T }, k === 'r' ? (Math.random() < 0.5 ? 'truth' : 'dare') : k === 't' ? 'truth' : 'dare'); }
    if (id.startsWith('rr:')) {
      const [, menuId, i] = id.split(':');
      const menu = (cfgOf(s.id, key).reactionroles.menus || []).find((x) => x._id === menuId);
      const pair = menu?.pairs?.[+i];
      if (!pair || !role(s, pair.role)) return eph(T('That role is gone.', 'Bu rol artık yok.'));
      if (!botCanRole(s, key, pair.role)) return eph(T('My role is not high enough to give that role.', 'Rolüm bu rolü verecek kadar yüksek değil.'));
      const had = hasRole(s, uid, pair.role);
      reactRole(s, key, menu, pair, uid, !had);
      const now = hasRole(s, uid, pair.role);
      return eph(now === had ? T("That role can't be changed now.", 'Bu rol şu an değiştirilemez.') : now ? T('✅ Added **{r}**.', '✅ **{r}** rolü verildi.', { r: role(s, pair.role).name }) : T('➖ Removed **{r}**.', '➖ **{r}** rolü alındı.', { r: role(s, pair.role).name }));
    }
    if (id.startsWith('gw:')) {
      const g = (dataOf(s.id, key).giveaways || []).find((v) => v.id === +id.slice(3));
      if (!g || g.ended) return eph(T('This giveaway has ended.', 'Bu çekiliş bitti.'));
      const i = g.entrants.indexOf(uid);
      if (i >= 0) g.entrants.splice(i, 1); else g.entrants.push(uid);
      m.embed = gwEmbed(g, langOf(s.id, key)); api.updateMessage(c, m); store.touch();
      return eph(i >= 0 ? T('You left the giveaway.', 'Çekilişten ayrıldın.') : T('🎉 You entered the giveaway! Good luck!', '🎉 Çekilişe katıldın! Bol şans!'));
    }
    if (id === 'tk:open') return openTicket(s, key, uid);
    if (id === 'tk:close') return closeTicket(s, key, c, uid);
    return null;
  }
  /** the answers to a bot's form (Tiketçi's questions before a ticket opens) */
  function onForm(s, botId, uid, formId, values) {
    const key = keyOf(botId);
    if (!key || !formId.startsWith('tt:')) return null;
    const [, panelId, i] = formId.split(':');
    const panel = (cfgOf(s.id, key).tickettool.panels || []).find((p) => p._id === panelId);
    if (!panel) return eph(tFor(s, key)('That panel is gone.', 'Bu panel artık yok.'));
    const qs = questionsOf(panel.buttons?.[+i]);
    return ttOpen(s, key, uid, panel, +i, qs.map((q, n) => [q.slice(0, 250), str(String(values?.[n] ?? ''), 1000)]));
  }

  // ---------------------------------------------------------------- every 15 seconds: timers, reminders, giveaways, temporary roles, birthdays, voice XP, idle tickets
  let lastVoiceXp = 0, lastBirthday = '';
  setInterval(() => {
    const now = Date.now();
    const voiceXp = now - lastVoiceXp >= 60e3;
    if (voiceXp) lastVoiceXp = now;
    const today = istanbulMD(), hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', hour12: false }).format(new Date()));
    const birthdayTime = hour >= 9 && lastBirthday !== today;
    for (const s of Object.values(D.servers)) {
      for (const key of Object.keys(CATALOG)) {
        if (!inServer(s, key) || (!D.botdata[s.id]?.[key] && !D.botcfg[s.id]?.[key])) continue;
        const d = dataOf(s.id, key), lang = langOf(s.id, key), T = tOf(lang);
        if (on(s.id, key, 'timers')) {
          d.timerAt ||= {};
          for (const tm of cfgOf(s.id, key).timers.list || []) {
            tm._id ||= api.id();
            const every = Math.max(5, Number(tm.minutes) || 60) * 60e3;
            if (!d.timerAt[tm._id]) d.timerAt[tm._id] = now;
            if (now - d.timerAt[tm._id] >= every && textChan(s, tm.channel) && tm.message) { d.timerAt[tm._id] = now; post(key, tm.channel, { content: fill(tm.message, { s }) }); }
          }
        }
        for (const r of (d.reminders || []).filter((v) => v.at <= now)) {
          d.reminders.splice(d.reminders.indexOf(r), 1);
          const text = T('⏰ {u}, you asked me to remind you: **{t}** ({a})', '⏰ {u}, bunu hatırlatmamı istemiştin: **{t}** ({a})', { u: at(r.uid), t: r.text, a: ago(r.made, lang) });
          if (cfgOf(s.id, key).reminders?.dm || !chan(r.channelId)) dm(key, r.uid, { content: `${text} — ${s.name}` }); else post(key, r.channelId, { content: text });
          store.save();
        }
        for (const g of (d.giveaways || []).filter((v) => !v.ended && v.endsAt <= now)) endGiveaway(s, key, g);
        for (const t of (d.tempRoles || []).filter((v) => v.at <= now)) { d.tempRoles.splice(d.tempRoles.indexOf(t), 1); if (hasRole(s, t.uid, t.role)) removeRole(s, t.uid, t.role); }
        for (const p of (d.pendingRoles || []).filter((v) => v.at <= now)) {
          d.pendingRoles.splice(d.pendingRoles.indexOf(p), 1);
          const a = cfgOf(s.id, key).autorole;
          if (s.members.includes(p.uid)) setRoles(s, p.uid, [...(s.memberRoles[p.uid] || []), ...(a.roles || []).filter((r) => role(s, r) && botCanRole(s, key, r))]);
        }
        if (voiceXp && on(s.id, key, 'levels') && cfgOf(s.id, key).levels.voice) {
          for (const [uid, v] of api.voice) if (chan(v.channelId)?.serverId === s.id && !v.muted && !v.deafened && !user(uid)?.bot) addXp(s, key, uid, Math.round(rand(5, 10) * Number(cfgOf(s.id, key).levels.rate || 1)), null);
        }
        if (birthdayTime && on(s.id, key, 'birthdays')) {
          const b = cfgOf(s.id, key).birthdays, c = textChan(s, b.channel);
          for (const [uid, md] of Object.entries(d.birthdays || {})) {
            if (!s.members.includes(uid)) continue;
            if (b.role && role(s, b.role) && botCanRole(s, key, b.role)) { if (md === today && !hasRole(s, uid, b.role)) addRole(s, uid, b.role); if (md !== today && hasRole(s, uid, b.role)) removeRole(s, uid, b.role); }
            if (md === today && c) post(key, c.id, { content: fill(b.message, { uid, s }) });
          }
        }
        // Tiketçi: tickets nobody wrote in for a while are closed (with a warning an hour before)
        const hours = key === 'tiketci' && on(s.id, key, 'tickettool') ? Number(cfgOf(s.id, key).tickettool.autoClose) || 0 : 0;
        if (hours) {
          for (const tk of (d.tt?.tickets || []).filter((v) => !v.closed && !v.deleted && chan(v.channelId))) {
            const idle = now - (tk.lastAt || tk.opened);
            if (idle >= hours * 3600e3) ttClose(s, key, chan(tk.channelId), idOf(key), T('No messages for {h} hours', '{h} saattir mesaj yok', { h: hours }));
            else if (hours >= 2 && idle >= (hours - 1) * 3600e3 && !tk.warned) { tk.warned = true; post(key, tk.channelId, { content: T('⏳ {u}, this ticket closes in an hour if nobody writes.', '⏳ {u}, kimse yazmazsa bu talep bir saat sonra kapanacak.', { u: at(tk.uid) }) }); }
          }
        }
      }
    }
    if (birthdayTime) lastBirthday = today;
  }, 15e3).unref();

  return { CATALOG, MODULES, DEFAULTS, BUILTIN, hooks, setHosted, cmdChannelsFor, moduleScopeFor, inScope, keyOf, idOf, cfgOf, dataOf, langOf, tOf, commandFor, commandsOf, usageOf, syncPosts, setLang, transcriptPage, onMessage, onJoin, onLeave, onBan, onUnban, onRoles, onTimeout, onChannel, onEdit, onDelete, onReaction, onButton, onForm, onModAction, duration, permName };
};
