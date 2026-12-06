// Bot Builder (Settings → Developer Portal → a bot → Bot Builder): a bot made of blocks instead of code, run by
// ReTidl itself, like BotGhost. For Tide Pro supporters: while the owner has Tide Pro (or is staff) the bot is online and
// works; without it, it is paused and kept as it was.
//   users[id].bot.hosted = { on, lang: 'tr' | 'en', status, modules: [module keys of botkit.js],
//     commands: [{ id, name, desc, perm, cooldown, options: [{ name, type, required }], actions: [action] }],
//     events:   [{ id, on, match, text, channel, emoji, messageId, every, at, actions }] }
//   on: 'message' | 'join' | 'leave' | 'reactionAdd' | 'reactionRemove' | 'timer' (every N minutes, or daily at HH:MM)
//   action = { type, ...its fields (ACTIONS) }; reply/send can carry buttons, each with its own actions, and a form
//   block shows a form whose answers ({form.1}…) its own actions use.
//   D.botvars[botId][serverId] = { s: { name: value }, u: { userId: { name: value } } }   the bot's variables
// Modules (levels, moderation, tickets…) are the built-in bots' ones (botkit.js setHosted), set up per server from
// Server Settings → Bots → Dashboard. Channels and roles in blocks are written by name ("genel", "Üye"), so one bot
// works in every server it's in. The bot acts with its own role: it can only give roles below it, and only kick, ban
// or time out people below it (and for a command, only people below the person who used it).
const dns = require('dns');
const net = require('net');
const http = require('http');
const https = require('https');

const ACTIONS = {
  reply: ['text', 'title', 'color', 'image', 'ephemeral', 'deleteAfter', 'buttons'],
  send: ['channel', 'text', 'title', 'color', 'image', 'deleteAfter', 'buttons'],
  dm: ['who', 'text', 'title', 'color', 'image'],
  // (every message block can also carry: footer, thumbnail, author, embed fields — see EMBED_EXTRA)
  poll: ['question', 'answers', 'hours'],
  form: ['title', 'fields', 'actions', 'answerBy', 'text', 'buttonLabel', 'etitle', 'color', 'image'],
  addRole: ['who', 'role'],
  removeRole: ['who', 'role'],
  timeout: ['who', 'minutes', 'reason'],
  kick: ['who', 'reason'],
  ban: ['who', 'reason'],
  purge: ['count'],
  lock: ['channel'],
  unlock: ['channel'],
  slowmode: ['channel', 'seconds'],
  createChannel: ['name', 'private', 'role', 'topic'],
  react: ['emoji'],
  delete: [],
  setVar: ['scope', 'who', 'name', 'op', 'value'],
  http: ['method', 'url', 'body'],
  runCommand: ['command'],
  wait: ['seconds'],
  ifRole: ['who', 'role', 'not', 'else'],
  ifChannel: ['channel', 'not', 'else'],
  ifPerm: ['who', 'perm', 'not', 'else'],
  ifCompare: ['left', 'op', 'right', 'else'],
  ifChance: ['percent', 'else'],
  // if / else with blocks on both sides, loops, stopping
  if: ['cond', 'left', 'op', 'right', 'who', 'role', 'perm', 'channel', 'percent', 'not', 'yes', 'no'],
  repeat: ['count', 'actions'],
  stop: ['text'],
  // messages
  editReply: ['text', 'title', 'color', 'image'],
  typing: [],
  // members
  toggleRole: ['who', 'role'],
  untimeout: ['who'],
  unban: ['userId'],
  voiceKick: ['who'],
  // roles
  createRole: ['name', 'color', 'mentionable'],
  editRole: ['role', 'name', 'color'],
  deleteRole: ['role'],
  // channels
  renameChannel: ['channel', 'name'],
  setTopic: ['channel', 'text'],
  deleteChannel: ['channel'],
  createInvite: [],
  // the bot itself
  setStatus: ['text'],
};
const OPTION_TYPES = ['user', 'channel', 'role', 'number', 'word', 'text'];
const PERMS = ['', 'manageMessages', 'kickMembers', 'banMembers', 'muteMembers', 'manageRoles', 'manageChannels', 'manageServer', 'administrator'];
const EVENTS = ['message', 'join', 'leave', 'reactionAdd', 'reactionRemove', 'timer', 'messageEdit', 'messageDelete', 'memberBan', 'memberUnban', 'memberKick', 'memberTimeout', 'roleAdd', 'roleRemove', 'channelCreate', 'channelDelete', 'voiceJoin', 'voiceLeave', 'botAdded'];
const CONDS = ['compare', 'role', 'perm', 'channel', 'chance'];
const OPS = ['==', '!=', '>', '<', '>=', '<=', 'contains', 'not contains'];
const STYLES = ['primary', 'secondary', 'success', 'danger', 'link'];
const MAX = { commands: 50, events: 50, actions: 25, options: 5, buttons: 5, fields: 5, depth: 4 };

module.exports = function botbuilder({ D, store, str, R, api, deliver, kit }) {
  D.botvars ||= {};
  D.botforms ||= {}; // token -> a form waiting behind a "Fill in the form" button (a week)
  const fold = (x) => String(x || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/^[#@]/, '').trim();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const user = (id) => D.users[id];
  const at = (id) => `@${user(id)?.username || 'unknown'}`;
  const newId = () => store.id();

  /** may this bot run now: built with the builder, switched on, and its owner has Tide Pro (or is staff) */
  // (s: in a boost level 3 server the bot runs there too, whoever made it: server/boosts.js hostedBot)
  const live = (u, s = null) => !!(u?.bot?.hosted?.on && !u.deleted && u.bot.owner && (api.tierOf(u.bot.owner) >= 3 || api.isStaff(u.bot.owner) || (s && api.boostLevel?.(s) >= 3)));

  // ---------------------------------------------------------------- saving (what the editor sends, checked)
  const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '');
  const img = (v) => (/^https:\/\/\S{1,600}$/.test(v || '') ? v : '');
  const varName = (v) => fold(v).replace(/[^a-z0-9_]/g, '').slice(0, 32);
  const num = (v, a, b, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };
  function cleanAction(a, optNames, depth) {
    const type = Object.hasOwn(ACTIONS, a?.type) ? a.type : null;
    if (!type) return null;
    const out = { type };
    // (the extra embed parts of a message block)
    if (ACTIONS[type].includes('who')) out.whoId = str(String(a.whoId ?? ''), 100);
    if (['reply', 'send', 'dm', 'editReply', 'form'].includes(type)) {
      out.footer = str(String(a.footer ?? ''), 256);
      out.thumbnail = img(a.thumbnail);
      out.author = str(String(a.author ?? ''), 100);
      out.efields = str(String(a.efields ?? ''), 2000);
    }
    for (const k of ACTIONS[type]) {
      const v = a[k];
      if (k === 'cond') { out.cond = CONDS.includes(v) ? v : 'compare'; continue; }
      if (k === 'yes' || k === 'no') { out[k] = depth < MAX.depth ? cleanActions(v, optNames, depth + 1) : []; continue; }
      if (k === 'private' || k === 'mentionable') { out[k] = !!v; continue; }
      if (k === 'userId') { out.userId = str(String(v ?? ''), 100); continue; }
      if (k === 'topic') { out.topic = str(String(v ?? ''), 300); continue; }
      if (k === 'text' && type === 'stop') { out.text = str(String(v ?? ''), 500); continue; }
      if (k === 'count') { out.count = type === 'repeat' ? num(v, 1, 10, 3) : num(v, 1, 100, 10); continue; }
      if (k === 'name' && ['createRole', 'editRole', 'renameChannel', 'createChannel'].includes(type)) { out.name = str(String(v ?? ''), 100); continue; }
      if (k === 'channel' && ['renameChannel', 'setTopic', 'deleteChannel'].includes(type)) { out.channel = str(String(v ?? ''), 100).replace(/^#/, ''); continue; }
      if (['text', 'body'].includes(k)) out[k] = str(String(v ?? ''), 2000);
      else if (['title', 'question', 'etitle'].includes(k)) out[k] = str(String(v ?? ''), 256);
      else if (k === 'answers') out.answers = str(String(v ?? ''), 600);
      else if (k === 'color') out.color = hex(v);
      else if (k === 'image') out.image = img(v);
      else if (k === 'ephemeral' || k === 'not') out[k] = !!v;
      else if (['channel', 'role', 'command', 'name'].includes(k)) out[k] = str(String(v ?? ''), 100).replace(/^[#@/]/, '');
      else if (k === 'who') out.who = v === 'user' || v === 'starter' || v === 'clicker' || v === 'id' || (typeof v === 'string' && v.startsWith('opt:') && optNames.includes(v.slice(4))) ? v : 'user';
      else if (k === 'reason') out.reason = str(String(v ?? ''), 200);
      else if (k === 'else') out.else = str(String(v ?? ''), 500);
      else if (k === 'minutes') out.minutes = num(v, 1, 40320, 10);
      else if (k === 'seconds') out.seconds = type === 'slowmode' ? num(v, 0, 21600, 10) : num(v, 1, 30, 1);
      else if (k === 'deleteAfter') out.deleteAfter = num(v, 0, 3600, 0);
      else if (k === 'hours') out.hours = [1, 4, 8, 24, 72, 168].includes(Number(v)) ? Number(v) : 24;
      else if (k === 'count') out.count = num(v, 1, 100, 10);
      else if (k === 'percent') out.percent = num(v, 0, 100, 50);
      else if (k === 'emoji') out.emoji = str(String(v ?? ''), 64);
      else if (k === 'perm') out.perm = PERMS.includes(v) && v ? v : 'manageMessages';
      else if (k === 'scope') out.scope = v === 'server' ? 'server' : 'user';
      else if (k === 'op') out.op = type === 'setVar' ? (['set', 'add', 'sub', 'mul', 'div', 'del'].includes(v) ? v : 'set') : OPS.includes(v) ? v : '==';
      else if (k === 'value' || k === 'left' || k === 'right') out[k] = str(String(v ?? ''), 300);
      else if (k === 'method') out.method = v === 'POST' ? 'POST' : 'GET';
      else if (k === 'url') out.url = /^https?:\/\/\S{1,900}$/.test(v || '') ? v : '';
      // (a question's answer can be kept in a variable: the one who answered it, or the server's)
      else if (k === 'fields') out.fields = (Array.isArray(v) ? v : []).slice(0, MAX.fields).map((f) => ({ label: str(String(f?.label ?? ''), 100), long: !!f?.long, var: varName(f?.var || ''), scope: f?.scope === 'server' ? 'server' : 'user' })).filter((f) => f.label);
      else if (k === 'answerBy') out.answerBy = v === 'all' || v === 'user' || (typeof v === 'string' && v.startsWith('opt:') && optNames.includes(v.slice(4))) ? v : 'self';
      else if (k === 'buttonLabel') out.buttonLabel = str(String(v ?? ''), 80);
      else if (k === 'actions') out.actions = depth < MAX.depth ? cleanActions(v, optNames, depth + 1) : [];
      else if (k === 'buttons') {
        out.buttons = depth < MAX.depth ? (Array.isArray(v) ? v : []).slice(0, MAX.buttons).map((b) => {
          const style = STYLES.includes(b?.style) ? b.style : 'primary';
          const btn = { id: /^[a-z0-9]{6,40}$/i.test(b?.id || '') ? b.id : newId(), label: str(String(b?.label ?? ''), 80), emoji: str(String(b?.emoji ?? ''), 64), style };
          if (style === 'link') btn.url = /^https?:\/\/\S{1,600}$/.test(b?.url || '') ? b.url : '';
          else {
            // who may click it: anyone, the person it started with, or the member chosen in one of the command's options
            const by = b?.clickBy || (b?.onlyUser ? 'user' : 'all');
            btn.clickBy = by === 'user' || (by.startsWith('opt:') && optNames.includes(by.slice(4))) ? by : 'all';
            btn.actions = cleanActions(b?.actions, optNames, depth + 1);
          }
          return btn;
        }).filter((b) => (b.label || b.emoji) && (b.style !== 'link' || b.url)) : [];
      }
    }
    return out;
  }
  const cleanActions = (list, optNames, depth = 0) => (Array.isArray(list) ? list : []).slice(0, MAX.actions).map((a) => cleanAction(a, optNames, depth)).filter(Boolean);
  function clean(h, fail) {
    const names = new Set();
    const commands = (Array.isArray(h?.commands) ? h.commands : []).slice(0, MAX.commands).map((c) => {
      const name = String(c?.name || '').toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 32);
      if (!name) fail('Every command needs a name (letters, numbers, - and _).');
      if (names.has(name)) fail('Two commands have the same name.');
      names.add(name);
      const seen = new Set();
      const options = (Array.isArray(c.options) ? c.options : []).slice(0, MAX.options).map((o) => ({
        name: String(o?.name || '').toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 32),
        type: OPTION_TYPES.includes(o?.type) ? o.type : 'text',
        required: !!o?.required,
      })).filter((o) => o.name && !seen.has(o.name) && seen.add(o.name));
      // (a text option takes the rest of the line: it can only be the last one)
      const ti = options.findIndex((o) => o.type === 'text');
      if (ti >= 0 && ti < options.length - 1) fail('A "Text (the rest)" option has to be the last one.');
      return {
        id: str(String(c.id || ''), 40) || newId(), name, desc: str(String(c.desc || ''), 100), perm: PERMS.includes(c.perm) ? c.perm : '',
        cooldown: num(c.cooldown, 0, 86400, 0), options, actions: cleanActions(c.actions, options.map((o) => o.name)),
      };
    });
    const events = (Array.isArray(h?.events) ? h.events : []).slice(0, MAX.events).map((e) => ({
      id: str(String(e?.id || ''), 40) || newId(),
      on: EVENTS.includes(e?.on) ? e.on : 'message',
      match: ['contains', 'exact', 'starts', 'ends', 'any', 'mention', 'attachment'].includes(e?.match) ? e.match : 'contains',
      role: str(String(e?.role ?? ''), 100).replace(/^@/, ''),
      text: str(String(e?.text ?? ''), 100), channel: str(String(e?.channel ?? ''), 100).replace(/^#/, ''),
      emoji: str(String(e?.emoji ?? ''), 64), messageId: /^\d{6,24}$/.test(e?.messageId || '') ? e.messageId : '',
      every: num(e?.every, 5, 10080, 60), at: /^([01]\d|2[0-3]):[0-5]\d$/.test(e?.at || '') ? e.at : '',
      actions: cleanActions(e?.actions, []),
    }));
    const modules = [...new Set((Array.isArray(h?.modules) ? h.modules : []).filter((m) => kit.MODULES[m]))];
    // where each module works, by channel name: { levels: { only: 'genel, sohbet', not: 'duyurular' } }
    const chNames = (v) => str(String(v ?? ''), 400).split(',').map((x) => x.trim().replace(/^#/, '')).filter(Boolean).slice(0, 25).join(', ');
    const scope = {};
    for (const m of modules) { const x = h?.scope?.[m]; if (x && (chNames(x.only) || chNames(x.not))) scope[m] = { only: chNames(x.only), not: chNames(x.not) }; }
    return { on: !!h?.on, lang: h?.lang === 'en' ? 'en' : 'tr', status: str(String(h?.status ?? ''), 128), modules, scope, commands, events };
  }

  // ---------------------------------------------------------------- variables
  const varsOf = (botId, sid) => ((D.botvars[botId] ||= {})[sid] ||= { s: {}, u: {} });
  const getVar = (x, scope, name, who) => { const v = varsOf(x.bot.id, x.s.id); return (scope === 'server' ? v.s[name] : v.u[who]?.[name]) ?? ''; };
  function setVar(x, scope, name, value, who) {
    const v = varsOf(x.bot.id, x.s.id);
    if (scope === 'server') { if (Object.keys(v.s).length >= 200 && !(name in v.s)) return; v.s[name] = value; }
    else { if (!who) return; const u = (v.u[who] ||= {}); if (Object.keys(u).length >= 50 && !(name in u)) return; u[name] = value; }
    store.save();
  }
  /** "{top.coins}": the 10 members with the most of a variable */
  const top = (x, name) => Object.entries(varsOf(x.bot.id, x.s.id).u).map(([id, o]) => [id, Number(o[name]) || 0]).filter(([id, n]) => n && x.s.members.includes(id))
    .sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, n], i) => `${i + 1}. ${at(id)} — ${n}`).join('\n');
  /** a value as people read it: a member's ID becomes @name */
  const asShown = (v) => { const s = String(v ?? ''); return /^\d{6,24}$/.test(s) && user(s) ? at(s) : s; };
  /** "{all.job}": every member who has the variable, with its value (at most 50) */
  const all = (x, name) => Object.entries(varsOf(x.bot.id, x.s.id).u).filter(([id, o]) => o[name] !== undefined && o[name] !== '' && x.s.members.includes(id))
    .slice(0, 50).map(([id, o], i) => `${i + 1}. ${at(id)} — ${asShown(o[name])}`).join('\n');
  /** "{where.parent:user}": the members whose variable (any of several: "parent,parent2") holds this person's ID —
   *  user (who used it), clicker, or an option's member — like someone's children */
  const whereTarget = (x, who) => (who === 'clicker' ? x.uid : who === 'user' ? (x.button && x.starter ? x.starter : x.uid) : x.opts[who]?.type === 'user' ? x.opts[who].value : null);
  const pointingAt = (x, names, target) => Object.entries(varsOf(x.bot.id, x.s.id).u).filter(([id, o]) => id !== target && x.s.members.includes(id) && names.some((n) => String(o[n] ?? '') === target)).map(([id]) => id);
  // (".count" at the end: how many, like "Çocuklar ({where.parent:user.count})")
  function where(x, names, who, count) {
    const target = whereTarget(x, who);
    const list = target ? pointingAt(x, names, target) : [];
    return count ? String(list.length) : list.slice(0, 50).map(at).join(', ');
  }
  /** "{where2.parent:user}": one step further — the children's children — under each child:
   *  "**@child** (2)" and "└ @a, @b" */
  function where2(x, names, who, count) {
    const target = whereTarget(x, who);
    if (!target) return count ? '0' : '';
    const lines = [];
    let n = 0;
    for (const kid of pointingAt(x, names, target)) {
      const theirs = pointingAt(x, names, kid).filter((id) => id !== target);
      n += theirs.length;
      if (theirs.length) lines.push(`**${at(kid)}** (${theirs.length})\n└ ${theirs.slice(0, 25).map(at).join(', ')}`);
    }
    if (count) return String(n);
    // (a thin line between the children, so whose is whose is easy to see)
    return lines.slice(0, 20).join('\n┈┈┈┈┈┈┈┈┈┈┈┈\n');
  }
  /** "{siblings.parent,parent2:user}": the members who share one of this person's parents (those variables) */
  function siblings(x, names, who, count) {
    const target = whereTarget(x, who);
    const mine = target ? varsOf(x.bot.id, x.s.id).u[target] || {} : {};
    const parents = new Set(names.map((n) => String(mine[n] ?? '')).filter((v) => /^\d{6,24}$/.test(v)));
    const list = [...new Set([...parents].flatMap((p) => pointingAt(x, names, p)))].filter((id) => id !== target);
    return count ? String(list.length) : list.slice(0, 50).map(at).join(', ');
  }
  /** "{pairs.spouse}": members whose variable points at each other (an ID or a mention), each pair once */
  function pairs(x, name) {
    const u = varsOf(x.bot.id, x.s.id).u, seen = new Set(), out = [];
    const idOf = (v) => { const s = String(v ?? '').trim().replace(/^<@!?|>$/g, '').replace(/^@/, ''); return /^\d{6,24}$/.test(s) ? s : Object.values(D.users).find((y) => y.username === s.toLowerCase())?.id; };
    for (const [a, o] of Object.entries(u)) {
      const b = idOf(o[name]);
      if (!b || seen.has(a) || idOf(u[b]?.[name]) !== a || !x.s.members.includes(a)) continue;
      seen.add(a); seen.add(b);
      out.push(`${out.length + 1}. ${at(a)} ❤️ ${at(b)}`);
    }
    return out.slice(0, 50).join('\n');
  }

  // ---------------------------------------------------------------- running
  const findRole = (s, name) => s.roles.find((r) => fold(r.name) === fold(name));
  // (in a group DM — bots.js placeOf — the group is the only channel, whatever channel a block names)
  const findChan = (s, name) => (s.group ? D.channels[s.group] : s.channels.map((x) => D.channels[x]).find((c) => c && (c.type === 'text' || c.type === 'forum') && fold(c.name) === fold(name)));
  const firstText = (s) => (s.group ? D.channels[s.group] : s.channels.map((x) => D.channels[x]).find((c) => c?.type === 'text'));
  const T = (x) => (en, tr, v = {}) => (x.lang === 'en' ? en : tr).replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
  const shown = (o) => (o == null ? '' : o.type === 'user' ? at(o.value) : o.type === 'channel' ? `#${D.channels[o.value]?.name || ''}` : o.type === 'role' ? `@${o.s.roles.find((r) => r.id === o.value)?.name || ''}` : String(o.value));
  const jsonAt = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[/^\d+$/.test(k) ? Number(k) : k]), obj);
  /** {user} {user.name} {server} {count} {channel} {message} {date} {option.x} {var.x} {uvar.x} {uvar.x:option}
   *  {top.x} {form.1} {res.status} {res.body} {res.json.a.b} {emoji} {random:a|b} {rand:1-100} in a text someone wrote */
  function fill(x, tpl) {
    // ({user} is the same person everywhere in a command, inside its buttons too: the one who used it; who pressed
    // the button is {clicker})
    const u = user(x.button && x.starter ? x.starter : x.uid);
    const map = {
      clicker: x.button ? at(x.uid) : '', 'clicker.name': x.button ? user(x.uid)?.displayName || user(x.uid)?.username || '' : '', 'clicker.id': x.button ? x.uid : '',
      user: u ? at(u.id) : '', 'user.name': u ? u.displayName || u.username : '', 'user.username': u?.username || '', 'user.id': u?.id || '', 'user.avatar': u?.avatar || '',
      server: x.s.name, 'server.id': x.s.id, count: String(x.s.members.length), channel: x.c?.name ? `#${x.c.name}` : '', 'channel.id': x.c?.id || '',
      message: x.msg?.content || '', 'message.id': x.msg?.id || '', emoji: x.emoji || '', 'res.status': String(x.res?.status ?? ''), 'res.body': String(x.res?.body ?? '').slice(0, 1500),
      date: new Date().toLocaleDateString(x.lang === 'en' ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' }),
      time: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }),
      starter: x.starter ? at(x.starter) : '', 'starter.name': x.starter ? user(x.starter)?.displayName || user(x.starter)?.username || '' : '', 'starter.id': x.starter || '',
      'user.created': u ? new Date(u.createdAt).toLocaleDateString(x.lang === 'en' ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' }) : '',
      mod: x.mod ? at(x.mod) : '', 'mod.name': x.mod ? user(x.mod)?.displayName || user(x.mod)?.username || '' : '', 'mod.id': x.mod || '',
      role: x.role || '', reason: x.reason || '', before: x.before || '', minutes: x.minutes != null ? String(x.minutes) : '', args: x.args || '',
      loop: x.loop != null ? String(x.loop) : '', invite: x.invite || '', bot: x.bot.displayName || x.bot.username, 'bot.id': x.bot.id,
      'server.owner': at(x.s.ownerId), 'channel.name': x.c?.name || '', 'channel.topic': x.c?.topic || '', 'message.author': x.msg ? at(x.msg.authorId) : '',
    };
    return String(tpl || '')
      .replace(/\{random:([^}]*)\}/g, (_, o) => { const l = o.split('|'); return l[Math.floor(Math.random() * l.length)]; })
      .replace(/\{rand:(-?\d+)-(-?\d+)\}/g, (_, a, b) => { const lo = Math.min(+a, +b), hi = Math.max(+a, +b); return String(lo + Math.floor(Math.random() * (hi - lo + 1))); })
      .replace(/\{option\.([\p{L}\p{N}_-]+)\.id\}/gu, (_, k) => String(x.opts[k]?.value ?? ''))
      .replace(/\{option\.([\p{L}\p{N}_-]+)\}/gu, (_, k) => shown(x.opts[k]))
      // {uvar.spouse~proposal}: a variable of the member whose ID is in another of this person's variables
      .replace(/\{uvar\.([a-z0-9_]+)~([a-z0-9_]+)(\.mention)?\}/g, (_, k, via, m) => {
        const me = x.button && x.starter ? x.starter : x.uid;
        const other = String(getVar(x, 'user', via, me) || '');
        return /^\d{6,24}$/.test(other) ? (m ? asShown : String)(getVar(x, 'user', k, other)) : '';
      })
      // (.mention: a variable holding a member's ID, shown as @name)
      .replace(/\{var\.([a-z0-9_]+)(\.mention)?\}/g, (_, k, m) => (m ? asShown : String)(getVar(x, 'server', k)))
      .replace(/\{uvar\.([a-z0-9_]+)(?::([\p{L}\p{N}_-]+))?(\.mention)?\}/gu, (_, k, o, m) => (m ? asShown : String)(getVar(x, 'user', k, o === 'clicker' ? x.uid : o === 'user' || !o ? (x.button && x.starter ? x.starter : x.uid) : x.opts[o]?.type === 'user' ? x.opts[o].value : null)))
      .replace(/\{top\.([a-z0-9_]+)\}/g, (_, k) => top(x, k) || '—')
      .replace(/\{all\.([a-z0-9_]+)\}/g, (_, k) => all(x, k) || '—')
      .replace(/\{pairs\.([a-z0-9_]+)\}/g, (_, k) => pairs(x, k) || '—')
      .replace(/\{where\.([a-z0-9_,]+):([\p{L}\p{N}_-]+)(\.count)?\}/gu, (_, names, who, n) => where(x, names.split(','), who, !!n) || '—')
      .replace(/\{where2\.([a-z0-9_,]+):([\p{L}\p{N}_-]+)(\.count)?\}/gu, (_, names, who, n) => where2(x, names.split(','), who, !!n) || '—')
      .replace(/\{siblings\.([a-z0-9_,]+):([\p{L}\p{N}_-]+)(\.count)?\}/gu, (_, names, who, n) => siblings(x, names.split(','), who, !!n) || '—')
      .replace(/\{form\.(\d)\}/g, (_, i) => x.form?.[Number(i) - 1] ?? '')
      .replace(/\{res\.json\.([^}\s]+)\}/g, (_, p) => { const v = jsonAt(x.res?.json, p); return v == null ? '' : typeof v === 'object' ? JSON.stringify(v).slice(0, 1000) : String(v); })
      .replace(/\{([a-z.]+)\}/g, (all, k) => (k in map ? map[k] : all));
  }
  // (with a title or a picture it's an embed: the text goes inside it, in the block's color)
  const message = (x, a) => {
    const text = fill(x, a.text);
    const isEmbed = a.title || a.image || a.footer || a.thumbnail || a.author || a.efields;
    // (embed fields: one per line, "Name | Value", and "| inline" at the end to sit side by side)
    const fields = String(a.efields || '').split(/\r?\n/).map((l) => l.split('|').map((p) => p.trim())).filter((p) => p[0] || p[1]).slice(0, 25)
      .map(([name, value, inl]) => ({ name: fill(x, name || '-'), value: fill(x, value || '-').trim() || '—', inline: /^(inline|yan)$/i.test(inl || '') }));
    const out = !isEmbed ? { content: text } : { embed: { color: a.color || '#5865f2', title: fill(x, a.title), description: text, image: a.image || undefined, thumbnail: a.thumbnail || undefined, footer: fill(x, a.footer) || undefined, author: a.author ? { name: fill(x, a.author) } : undefined, fields } };
    if (a.buttons?.length) out.components = a.buttons.map((b) => (b.style === 'link' ? { url: b.url, label: fill(x, b.label), emoji: b.emoji, style: 'link' } : { id: `bb:${b.id}:${clicker(x, b) || ''}`, label: fill(x, b.label), emoji: b.emoji, style: b.style }));
    return out;
  };
  // (who may click a button: '' = anyone)
  const clicker = (x, b) => (b.clickBy === 'user' || b.onlyUser ? x.uid : b.clickBy?.startsWith('opt:') ? (x.opts[b.clickBy.slice(4)]?.type === 'user' ? x.opts[b.clickBy.slice(4)].value : '-') : '');
  const posted = (x, m, a) => {
    // a message with buttons remembers who started it and the command's options, for when someone clicks
    if (m && !m.ephemeral && a.buttons?.some((b) => b.style !== 'link')) {
      m.bb = { by: x.starter || x.uid || null, opts: Object.fromEntries(Object.entries(x.opts || {}).filter(([, o]) => o).map(([k, o]) => [k, { type: o.type, value: o.value }])) };
      store.save(m.channelId);
    } if (m && a.deleteAfter && !m.ephemeral) setTimeout(() => { const c = D.channels[m.channelId]; if (c) api.removeMessages(c, [m.id]); }, a.deleteAfter * 1000).unref?.(); return m; };
  // (who: the person who used it / clicked / an option's member / 'id': a member written as an ID or @name, often from a
  // variable, like {uvar.spouse})
  const whoOf = (x, who, idTpl) => (who === 'id' ? memberFrom(x, idTpl) : who === 'clicker' ? x.uid : who === 'starter' || (who === 'user' && x.button) ? x.starter || x.uid : who && who.startsWith('opt:') ? (x.opts[who.slice(4)]?.type === 'user' ? x.opts[who.slice(4)].value : null) : x.uid);
  function memberFrom(x, tpl) {
    const v = fill(x, tpl || '').trim().replace(/^<@!?|>$/g, '').replace(/^@/, '');
    if (/^\d{6,24}$/.test(v)) return user(v) ? v : null;
    const name = v.toLowerCase();
    return x.s.members.find((id) => user(id)?.username === name) || Object.values(D.users).find((u) => u.username === name)?.id || null;
  }
  /** can the bot (and, for a command, the person who used it) do this to that member */
  function canTouch(x, target, perm) {
    const t = T(x);
    if (!target || !x.s.members.includes(target)) return t('That member is not in the server.', 'Bu üye sunucuda değil.');
    if (target === x.s.ownerId || target === x.bot.id) return t("I can't do that to them.", 'Bunu ona yapamam.');
    if (!R.has(x.s, x.bot.id, perm)) return t("My role doesn't have the permission for that.", 'Rolümün bunun için izni yok.');
    if (!R.outranks(x.s, x.bot.id, target)) return t('My role is not high enough. Move my role above theirs.', 'Rolüm yeterince yüksek değil. Rolümü onunkinin üstüne taşı.');
    if (x.command && target !== x.uid && x.uid !== x.s.ownerId && !R.outranks(x.s, x.uid, target)) return t('You can only do that to members below your highest role.', 'Bunu yalnızca en yüksek rolünün altındaki üyelere yapabilirsin.');
    return null;
  }
  function setRoles(s, uid, ids) {
    const before = [...(s.memberRoles[uid] || [])];
    s.memberRoles[uid] = [...new Set(ids)].filter((r) => s.roles.some((x) => x.id === r));
    if (!s.memberRoles[uid].length) delete s.memberRoles[uid];
    store.save();
    api.emitServer(s);
    kit.onRoles?.(s, uid, before, s.memberRoles[uid] || [], null);
    setTimeout(() => onRoles(s, uid, before, s.memberRoles[uid] || [], null), 0); // (its own events too: "someone got a role")
  }
  const compare = (l, op, r) => {
    const a = Number(l), b = Number(r), nums = l !== '' && r !== '' && Number.isFinite(a) && Number.isFinite(b);
    const A = fold(l), B = fold(r);
    switch (op) {
      case '==': return nums ? a === b : A === B;
      case '!=': return nums ? a !== b : A !== B;
      case '>': return nums && a > b;
      case '<': return nums && a < b;
      case '>=': return nums && a >= b;
      case '<=': return nums && a <= b;
      case 'contains': return A.includes(B);
      case 'not contains': return !A.includes(B);
    }
    return false;
  };

  // ---------------------------------------------------------------- web requests ("http" block): only to the public
  // internet (never to this server or a private network, whatever the name points to), 5 s, 100 KB
  const privateIp = (ip) => {
    if (net.isIPv4(ip)) {
      const [a, b] = ip.split('.').map(Number);
      return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19));
    }
    const v = ip.toLowerCase();
    if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
    return v === '::' || v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || /^ff/.test(v);
  };
  const safeLookup = (host, opts, cb) => dns.lookup(host, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err);
    const ok = list.filter((x) => !privateIp(x.address));
    if (!ok.length || ok.length !== list.length) return cb(new Error('blocked address'));
    if (opts?.all) return cb(null, ok);
    cb(null, ok[0].address, ok[0].family);
  });
  const httpUse = new Map(); // botId -> [times]   (20 a minute)
  function request(botId, method, url, body) {
    return new Promise((ok) => {
      const list = (httpUse.get(botId) || []).filter((t) => Date.now() - t < 60e3);
      if (list.length >= 20) return ok({ status: 0, body: 'rate limited' });
      list.push(Date.now()); httpUse.set(botId, list);
      let u;
      try { u = new URL(url); } catch { return ok({ status: 0, body: 'bad url' }); }
      if (!['http:', 'https:'].includes(u.protocol) || (u.port && !['80', '443'].includes(u.port)) || (net.isIP(u.hostname.replace(/^\[|\]$/g, '')) && privateIp(u.hostname.replace(/^\[|\]$/g, '')))) return ok({ status: 0, body: 'blocked' });
      const lib = u.protocol === 'https:' ? https : http;
      const rq = lib.request(u, { method, timeout: 5000, lookup: safeLookup, headers: { 'user-agent': 'ReTidl-BotBuilder/1.0', accept: 'application/json, text/plain, */*', ...(body ? { 'content-type': 'application/json' } : {}) } }, (res) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (d) => { data += d; if (data.length > 100e3) { data = data.slice(0, 100e3); res.destroy(); } });
        res.on('close', () => { let json; try { json = JSON.parse(data); } catch {} ok({ status: res.statusCode, body: data, json }); });
      });
      rq.on('timeout', () => rq.destroy(new Error('timeout')));
      rq.on('error', (e) => ok({ status: 0, body: String(e.message || e) }));
      if (body && method === 'POST') rq.write(body);
      rq.end();
    });
  }

  const forms = new Map(); // token -> { x, actions, at }   (a form waiting for its answers, 15 minutes)
  /** one block; false = stop here */
  async function step(x, a) {
    const t = T(x);
    // (a reply or a message that is just a slash command, like "/kimevlendi": the bot runs it)
    if ((a.type === 'reply' || a.type === 'send') && !a.title && !a.image && !a.buttons?.length) {
      const text = fill(x, a.text).trim();
      const c = a.type === 'send' ? findChan(x.s, fill(x, a.channel)) : x.c || firstText(x.s);
      if (text.startsWith('/') && c && api.onBotSay?.(x.bot.id, c.id, text, x.button && x.starter ? x.starter : x.uid)) { x.did = true; return true; }
    }
    const problem = (msg) => { if (x.command || x.button) deliver(x.c, x.bot.id, x.uid, null, { ephemeral: true, content: '⚠️ ' + msg }); return false; };
    const chanArg = (name) => (name ? findChan(x.s, fill(x, name)) : x.c);
    switch (a.type) {
      case 'reply': {
        const c = x.c || firstText(x.s);
        if (!c) return true;
        const m = deliver(c, x.bot.id, x.uid, x.command && !x.replied ? x.command : null, { ...message(x, a), ephemeral: a.ephemeral && x.uid && (x.command || x.msg || x.button) ? true : undefined, replyTo: x.msg && !x.command && !x.button ? x.msg.id : undefined });
        posted(x, m, a);
        if (m && !m.ephemeral) x.last = m;
        x.replied = true;
        return true;
      }
      case 'send': {
        const c = findChan(x.s, fill(x, a.channel));
        if (!c) return problem(t('There is no #{c} channel.', '#{c} diye bir kanal yok.', { c: a.channel }));
        const m = posted(x, deliver(c, x.bot.id, x.uid, null, message(x, a)), a);
        if (m) { x.last = m; x.did = true; }
        return true;
      }
      case 'dm': {
        const to = whoOf(x, a.who, a.whoId);
        if (to && !user(to)?.bot) api.dmNote(x.bot.id, to, message(x, { ...a, buttons: [] }));
        return true;
      }
      case 'poll': {
        const c = x.c || firstText(x.s);
        if (!c) return true;
        try {
          const poll = api.makePoll({ question: fill(x, a.question), options: fill(x, a.answers).split(/\n|\|/).map((o) => o.trim()).filter(Boolean).slice(0, 10), hours: a.hours });
          deliver(c, x.bot.id, x.uid, x.command && !x.replied ? x.command : null, { poll });
          x.replied = true;
        } catch (e) { return problem(e.message); }
        return true;
      }
      case 'form': {
        if (x.form) return true;
        const by = a.answerBy || 'self';
        if (by === 'self') {
          // the person who did it: the form opens for them at once (after a command or a button only)
          if (!x.uid || !(x.command || x.button)) return true;
          const token = newId();
          forms.set(token, { x: { ...x }, actions: a.actions, fields: a.fields, at: Date.now() });
          api.toUsers([x.uid], 'bot:form', { id: `bb:${token}`, botId: x.bot.id, channelId: x.c.id, title: fill(x, a.title), fields: a.fields.map((f) => ({ label: f.label, long: f.long })) });
          x.replied = true;
          return false;
        }
        // someone else (or anyone): a message with a button that opens the form; kept for a week, restarts too
        const c = x.c || firstText(x.s);
        if (!c) return true;
        const only = by === 'all' ? '' : by === 'user' ? (x.button && x.starter ? x.starter : x.uid) || '' : x.opts[by.slice(4)]?.type === 'user' ? x.opts[by.slice(4)].value : '-';
        const token = newId();
        D.botforms[token] = {
          botId: x.bot.id, sid: x.s.id, cid: c.id, uid: x.uid || null, starter: x.button && x.starter ? x.starter : x.uid || null, only, at: Date.now(),
          title: fill(x, a.title), fields: a.fields, actions: a.actions, opts: Object.fromEntries(Object.entries(x.opts || {}).filter(([, o]) => o).map(([k, o]) => [k, { type: o.type, value: o.value }])),
        };
        store.save();
        // (the message can be an embed too, like a reply: its own title, colour, picture, fields…)
        const text = a.text || ((only && only !== '-' ? `${at(only)}, ` : '') + t('press the button to fill in the form.', 'formu doldurmak için butona bas.'));
        const look = message(x, { text, title: a.etitle, color: a.color, image: a.image, footer: a.footer, thumbnail: a.thumbnail, author: a.author, efields: a.efields });
        const fm = deliver(c, x.bot.id, x.uid, x.command && !x.replied ? x.command : null, { ...look, components: [{ id: `bbf:${token}:${only}`, label: fill(x, a.buttonLabel) || t('Fill in the form', 'Formu doldur'), emoji: '📝', style: 'primary' }] });
        // (remembered so a one-person form's message goes away once it's answered)
        if (fm && !fm.ephemeral) { D.botforms[token].mid = fm.id; store.save(); }
        x.replied = true;
        x.did = true;
        return false;
      }
      case 'addRole': case 'removeRole': {
        const target = whoOf(x, a.who, a.whoId), r = findRole(x.s, fill(x, a.role));
        if (!r) return problem(t('There is no @{r} role.', '@{r} diye bir rol yok.', { r: a.role }));
        if (!target || !x.s.members.includes(target)) return problem(t('That member is not in the server.', 'Bu üye sunucuda değil.'));
        if (!R.has(x.s, x.bot.id, 'manageRoles') || r.managed || R.roleRank(x.s, r.id) >= R.rank(x.s, x.bot.id)) return problem(t("I can't give @{r}: my role must be above it and have Manage Roles.", '@{r} rolünü veremem: rolüm onun üstünde olmalı ve Rolleri Yönet izni olmalı.', { r: r.name }));
        const has = (x.s.memberRoles[target] || []).includes(r.id);
        if (a.type === 'addRole' && !has) setRoles(x.s, target, [...(x.s.memberRoles[target] || []), r.id]);
        if (a.type === 'removeRole' && has) setRoles(x.s, target, (x.s.memberRoles[target] || []).filter((y) => y !== r.id));
        return true;
      }
      case 'kick': case 'ban': case 'timeout': {
        const target = whoOf(x, a.who, a.whoId);
        const no = canTouch(x, target, { kick: 'kickMembers', ban: 'banMembers', timeout: 'muteMembers' }[a.type]);
        if (no) return problem(no);
        const reason = fill(x, a.reason) || t('By {b}', '{b} tarafından', { b: x.bot.displayName || x.bot.username });
        if (a.type === 'kick') api.removeMember(x.s, target, 'kick');
        if (a.type === 'ban') { x.s.bans[target] = { reason, by: x.bot.id, at: Date.now(), until: null }; api.removeMember(x.s, target, 'ban'); kit.onBan?.(x.s, target, x.bot.id, reason); }
        if (a.type === 'timeout') { x.s.mutes[target] = { reason, by: x.bot.id, at: Date.now(), until: Date.now() + a.minutes * 60e3 }; store.save(); api.emitServer(x.s); }
        api.safetyLog?.(x.bot.id, 'bot_' + a.type, 'user', target, reason);
        return true;
      }
      case 'purge': {
        if (!x.c) return true;
        if (!R.has(x.s, x.bot.id, 'manageMessages')) return problem(t("My role doesn't have the permission for that.", 'Rolümün bunun için izni yok.'));
        api.removeMessages(x.c, (D.messages[x.c.id] || []).slice(-a.count).map((m) => m.id));
        return true;
      }
      case 'lock': case 'unlock': case 'slowmode': {
        const c = chanArg(a.channel);
        if (!c) return problem(t('There is no #{c} channel.', '#{c} diye bir kanal yok.', { c: a.channel }));
        if (!R.has(x.s, x.bot.id, 'manageChannels')) return problem(t("My role doesn't have the permission for that.", 'Rolümün bunun için izni yok.'));
        if (a.type === 'slowmode') { if (a.seconds) c.slowmode = a.seconds; else delete c.slowmode; store.save(); api.emitChannel(c); return true; }
        c.overrides ||= {};
        const ev = (c.overrides.everyone ||= { allow: [], deny: [] });
        ev.deny = ev.deny.filter((p) => p !== 'sendMessages');
        ev.allow = ev.allow.filter((p) => p !== 'sendMessages');
        if (a.type === 'lock') ev.deny.push('sendMessages');
        store.save();
        api.emitServer(x.s);
        return true;
      }
      case 'createChannel': {
        if (!R.has(x.s, x.bot.id, 'manageChannels')) return problem(t("My role doesn't have the permission for that.", 'Rolümün bunun için izni yok.'));
        if (x.s.channels.length >= 200) return problem(t('This server has too many channels.', 'Bu sunucuda çok fazla kanal var.'));
        // private: only the person it's for, the bot, and (optionally) a role can see it, like a ticket
        let overrides;
        if (a.private) {
          const r = a.role && findRole(x.s, fill(x, a.role));
          const see = ['viewChannel', 'sendMessages', 'attachFiles', 'addReactions'];
          overrides = { everyone: { allow: [], deny: ['viewChannel'] }, ['u:' + x.bot.id]: { allow: see, deny: [] }, ...(x.uid ? { ['u:' + x.uid]: { allow: see, deny: [] } } : {}), ...(r ? { [r.id]: { allow: see, deny: [] } } : {}) };
        }
        const c = api.createChannel(x.s, { name: fill(x, a.name) || 'kanal', overrides });
        if (a.topic) { c.topic = fill(x, a.topic).slice(0, 1024); store.save(); api.emitChannel(c); }
        x.c = c; // (the next blocks write there)
        return true;
      }
      case 'react': {
        const m = x.msg;
        const e = fill(x, a.emoji);
        if (!m || !e || !x.c) return true;
        m.reactions ||= {};
        const list = (m.reactions[e] ||= []);
        if (!list.includes(x.bot.id) && Object.keys(m.reactions).length <= 20) { list.push(x.bot.id); api.updateMessage(x.c, m); }
        return true;
      }
      case 'delete': {
        // (its own messages it can always delete)
        if (x.msg && x.c && (x.msg.authorId === x.bot.id || R.has(x.s, x.bot.id, 'manageMessages'))) api.removeMessages(x.c, [x.msg.id]);
        return true;
      }
      case 'setVar': {
        const name = varName(a.name);
        if (!name) return true;
        const who = a.scope === 'user' ? whoOf(x, a.who, a.whoId) : null;
        const cur = getVar(x, a.scope, name, who);
        const val = fill(x, a.value), n = Number(cur) || 0, by = Number(val) || 0;
        if (a.op === 'del') {
          const v = varsOf(x.bot.id, x.s.id);
          if (a.scope === 'server') delete v.s[name]; else if (who) delete v.u[who]?.[name];
          store.save();
          return true;
        }
        const next = a.op === 'set' ? val : a.op === 'add' ? n + by : a.op === 'sub' ? n - by : a.op === 'mul' ? n * by : by ? Math.round((n / by) * 100) / 100 : n;
        setVar(x, a.scope, name, String(next).slice(0, 500), who);
        return true;
      }
      case 'http': {
        const url = fill(x, a.url);
        x.res = await request(x.bot.id, a.method, url, a.method === 'POST' ? fill(x, a.body) : '');
        return true;
      }
      case 'runCommand': {
        const cmd = x.bot.bot.hosted.commands.find((c) => c.name === String(a.command || '').toLowerCase().replace(/^\//, ''));
        if (!cmd || (x.depth || 0) >= 3) return true;
        x.depth = (x.depth || 0) + 1;
        const go = await steps(x, cmd.actions);
        x.depth--;
        return go;
      }
      case 'wait': await sleep(a.seconds * 1000); return x.s.group ? !!D.channels[x.s.group]?.recipients.includes(x.bot.id) : !!D.servers[x.s.id];
      case 'if': {
        const go = check(x, a) ? a.yes : a.no;
        return steps(x, go);
      }
      case 'repeat': {
        for (let i = 1; i <= a.count; i++) {
          x.loop = i;
          if ((await steps(x, a.actions)) === false) return false;
        }
        x.loop = null;
        return true;
      }
      case 'stop': {
        if (a.text) await step(x, { type: 'reply', text: a.text, ephemeral: true });
        return false;
      }
      case 'editReply': {
        const m = x.last, c = m && D.channels[m.channelId];
        if (!m || !c) return true;
        const next = message(x, a);
        m.content = next.content || '';
        if (next.embed) m.embed = next.embed; else delete m.embed;
        m.edited = Date.now();
        api.updateMessage(c, m);
        return true;
      }
      case 'typing': {
        if (x.c) api.toUsers(x.s.members.filter((id) => id !== x.bot.id), 'typing', { channelId: x.c.id, userId: x.bot.id });
        return true;
      }
      case 'toggleRole': {
        const target = whoOf(x, a.who, a.whoId), r = findRole(x.s, fill(x, a.role));
        const has = !!(r && target && (x.s.memberRoles[target] || []).includes(r.id));
        return step(x, { ...a, type: has ? 'removeRole' : 'addRole' });
      }
      case 'untimeout': {
        const target = whoOf(x, a.who, a.whoId);
        const no = canTouch(x, target, 'muteMembers');
        if (no) return problem(no);
        if (x.s.mutes?.[target]) { delete x.s.mutes[target]; store.save(); api.emitServer(x.s); }
        return true;
      }
      case 'unban': {
        const raw = fill(x, a.userId).trim().replace(/^@/, '');
        const id = /^\d{6,24}$/.test(raw) ? raw : Object.values(D.users).find((u) => u.username === raw.toLowerCase())?.id;
        if (!id || !x.s.bans?.[id]) return problem(t('That person is not banned here.', 'Bu kişi burada yasaklı değil.'));
        if (!R.has(x.s, x.bot.id, 'banMembers')) return problem(t("My role doesn't have the permission for that.", 'Rolümün bunun için izni yok.'));
        if (x.command && x.uid !== x.s.ownerId && !R.has(x.s, x.uid, 'banMembers')) return problem(t("🚫 You don't have permission to use this.", '🚫 Bunu kullanma iznin yok.'));
        delete x.s.bans[id];
        store.save();
        api.emitServer(x.s);
        kit.onUnban?.(x.s, id, x.bot.id);
        onUnban(x.s, id, x.bot.id);
        return true;
      }
      case 'voiceKick': {
        const target = whoOf(x, a.who, a.whoId);
        const no = canTouch(x, target, 'muteMembers');
        if (no) return problem(no);
        const v = api.voice?.get(target);
        if (v && D.channels[v.channelId]?.serverId === x.s.id) api.leaveVoice?.(target);
        return true;
      }
      case 'createRole': case 'editRole': case 'deleteRole': {
        if (!R.has(x.s, x.bot.id, 'manageRoles')) return problem(t("My role doesn't have the permission for that.", 'Rolümün bunun için izni yok.'));
        const mine = x.s.roles.findIndex((r) => r.managed === x.bot.id);
        if (a.type === 'createRole') {
          if (x.s.roles.length >= 50) return problem(t('This server has too many roles.', 'Bu sunucuda çok fazla rol var.'));
          const r = { id: newId(), name: fill(x, a.name).slice(0, 50) || 'new role', color: a.color || null, perms: [], ...(a.mentionable ? { mentionable: true } : {}) };
          x.s.roles.splice(mine >= 0 ? mine + 1 : x.s.roles.length, 0, r); // (right under the bot's own role, so it can give it)
          x.role = r.name;
        } else {
          const r = findRole(x.s, fill(x, a.role));
          if (!r) return problem(t('There is no @{r} role.', '@{r} diye bir rol yok.', { r: a.role }));
          if (r.managed || R.roleRank(x.s, r.id) >= R.rank(x.s, x.bot.id)) return problem(t("I can't change @{r}: my role must be above it.", '@{r} rolünü değiştiremem: rolüm onun üstünde olmalı.', { r: r.name }));
          if (a.type === 'deleteRole') {
            x.s.roles = x.s.roles.filter((y) => y.id !== r.id);
            for (const m of Object.keys(x.s.memberRoles)) x.s.memberRoles[m] = x.s.memberRoles[m].filter((id) => id !== r.id);
          } else {
            if (a.name) r.name = fill(x, a.name).slice(0, 50) || r.name;
            if (a.color) r.color = a.color;
          }
        }
        store.save();
        api.emitServer(x.s);
        return true;
      }
      case 'renameChannel': case 'setTopic': case 'deleteChannel': {
        const c = chanArg(a.channel);
        if (!c) return problem(t('There is no #{c} channel.', '#{c} diye bir kanal yok.', { c: a.channel }));
        if (!R.has(x.s, x.bot.id, 'manageChannels')) return problem(t("My role doesn't have the permission for that.", 'Rolümün bunun için izni yok.'));
        if (a.type === 'deleteChannel') {
          if (x.s.channels.filter((id) => D.channels[id]?.type === 'text').length <= 1 && c.type === 'text') return problem(t("I can't delete the last text channel.", 'Son yazı kanalını silemem.'));
          api.deleteChannel(c);
          if (x.c?.id === c.id) x.c = null;
          return x.c ? true : false; // (the blocks after it had nowhere to write)
        }
        if (a.type === 'renameChannel') c.name = api.channelName(fill(x, a.name) || c.name, c.type);
        if (a.type === 'setTopic') c.topic = fill(x, a.text).slice(0, 1024);
        store.save();
        api.emitChannel(c);
        return true;
      }
      case 'createInvite': {
        x.invite = api.inviteUrl(x.s.id, x.bot.id);
        return true;
      }
      case 'setStatus': {
        x.bot.customStatus = fill(x, a.text).slice(0, 128);
        x.bot.bot.hosted.status = x.bot.customStatus;
        store.save();
        api.broadcastUser(x.bot.id);
        return true;
      }
      case 'ifRole': case 'ifChannel': case 'ifPerm': case 'ifCompare': case 'ifChance': {
        const yes = check(x, { ...a, cond: { ifRole: 'role', ifChannel: 'channel', ifPerm: 'perm', ifCompare: 'compare', ifChance: 'chance' }[a.type] });
        if (yes) return true;
        if (a.else) await step(x, { type: 'reply', text: a.else, ephemeral: true });
        return false;
      }
    }
    return true;
  }
  /** a condition ("Only if…" blocks and if / else): is it true right now */
  function check(x, a) {
    let yes = false;
    if (a.cond === 'role') { const target = whoOf(x, a.who, a.whoId), r = findRole(x.s, fill(x, a.role)); yes = !!(r && target && (x.s.memberRoles[target] || []).includes(r.id)); }
    if (a.cond === 'channel') yes = !!(x.c && fold(x.c.name) === fold(fill(x, a.channel)));
    if (a.cond === 'perm') { const target = whoOf(x, a.who, a.whoId); yes = !!(target && R.has(x.s, target, a.perm)); }
    if (a.cond === 'compare') yes = compare(fill(x, a.left), a.op, fill(x, a.right));
    if (a.cond === 'chance') yes = Math.random() * 100 < a.percent;
    return a.not && a.cond !== 'compare' && a.cond !== 'chance' ? !yes : yes;
  }
  async function steps(x, actions) {
    for (const a of actions || []) {
      try { if ((await step(x, a)) === false) return false; } catch (e) { console.error('[botbuilder]', x.bot.id, a.type, e); return false; }
    }
    return true;
  }
  // (a bot can't run away: at most 30 runs per server every 10 seconds)
  const runs = new Map();
  async function run(x, actions) {
    const k = x.s.id + ':' + x.bot.id;
    const list = (runs.get(k) || []).filter((t) => Date.now() - t < 10e3);
    if (list.length >= 30) return;
    list.push(Date.now());
    runs.set(k, list);
    x.lang = x.bot.bot.hosted.lang || 'tr';
    await steps(x, actions);
    // (a command or button that did nothing visible still answers, so it doesn't look broken)
    if ((x.command || x.button) && !x.replied && !x.did && x.uid) deliver(x.c, x.bot.id, x.uid, x.command || null, { ephemeral: true, content: '✅' });
  }

  // ---------------------------------------------------------------- what the app and the rest of the server use
  const used = new Map(); // botId:command:uid -> time (cooldowns)
  const has = (bot, name) => !!bot.bot.hosted?.commands.some((c) => c.name === name);
  /** someone used /name of a builder bot ("parse" turns the text into the options' values) */
  function command(c, s, bot, uid, name, text, parse, via) {
    const h = bot.bot.hosted, x0 = { s, c, bot, uid, lang: h.lang || 'tr', command: name, args: text };
    const t = T(x0);
    const cmd = h.commands.find((y) => y.name === name);
    if (!cmd) return deliver(c, bot.id, uid, name, { ephemeral: true, content: t('`/{n}` is not one of my commands.', '`/{n}` benim komutlarımdan biri değil.', { n: name }) });
    if (cmd.perm && (!R.has(s, uid, cmd.perm) || (via !== undefined && !(via && R.has(s, via, cmd.perm))))) return deliver(c, bot.id, uid, name, { ephemeral: true, content: t("🚫 You don't have permission to use this.", '🚫 Bunu kullanma iznin yok.') });
    const key = `${bot.id}:${name}:${uid}`;
    if (cmd.cooldown && Date.now() - (used.get(key) || 0) < cmd.cooldown * 1000) {
      const left = Math.ceil((cmd.cooldown * 1000 - (Date.now() - used.get(key))) / 1000);
      return deliver(c, bot.id, uid, name, { ephemeral: true, content: left > 120 ? t('⏳ Try again in {n} minutes.', '⏳ {n} dakika sonra tekrar dene.', { n: Math.ceil(left / 60) }) : t('⏳ Wait {n} more seconds.', '⏳ {n} saniye daha bekle.', { n: left }) });
    }
    const p = parse(s, cmd.options, text);
    if (p.error) return deliver(c, bot.id, uid, name, { ephemeral: true, content: t('Missing **{o}**. Usage: `/{n} {u}`', '**{o}** eksik. Kullanım: `/{n} {u}`', { o: p.error.name, n: name, u: usage(cmd.options) }) });
    used.set(key, Date.now());
    const opts = Object.fromEntries(cmd.options.map((o, i) => [o.name, p.values[i] == null ? null : { type: o.type, value: p.values[i], s }]));
    run({ ...x0, opts }, cmd.actions);
    return null;
  }
  const usage = (opts) => opts.map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`)).join(' ');
  /** the slash commands of a builder bot, for the "/" list */
  const commandsOf = (u) => u.bot.hosted.commands.map((c) => ({ name: c.name, desc: c.desc || '', usage: usage(c.options), opts: c.options.map((o) => ({ type: o.type, required: o.required })) }));
  const botsIn = (s) => (s?.members || []).map(user).filter((u) => u?.bot && !u.bot.builtin && live(u, s));
  function onMessage(s, c, m) {
    if (!s || m.type !== 'default' || user(m.authorId)?.bot) return;
    const text = fold(m.content);
    for (const bot of botsIn(s)) {
      for (const e of bot.bot.hosted.events) {
        if (e.on !== 'message' || (e.channel && !s.group && fold(c.name) !== fold(e.channel))) continue;
        const want = fold(e.text);
        const hit = e.match === 'any'
          || (e.match === 'mention' && text.includes('@' + bot.username))
          || (e.match === 'attachment' && (m.attachments?.length || m.gif))
          || (want && (e.match === 'exact' ? text === want : e.match === 'starts' ? text.startsWith(want) : e.match === 'ends' ? text.endsWith(want) : e.match === 'contains' && text.includes(want)));
        if (hit) run({ s, c, bot, uid: m.authorId, msg: m, args: m.content, opts: {} }, e.actions);
      }
    }
  }
  /** the other events: who it's about (uid), and what else the blocks can use ({mod} {role} {reason} {before}…) */
  function fire(s, kind, x, filter = () => true) {
    if (!s || (x.uid && user(x.uid)?.bot && kind !== 'botAdded')) return;
    for (const bot of botsIn(s)) {
      for (const e of bot.bot.hosted.events) {
        if (e.on !== kind || !filter(e, bot)) continue;
        if (e.channel && x.c && fold(x.c.name) !== fold(e.channel)) continue;
        if (e.role && x.role && fold(x.role) !== fold(e.role)) continue;
        run({ s, bot, opts: {}, ...x }, e.actions);
      }
    }
  }
  const onEdit = (s, c, m, before) => { if (m.type === 'default' && before !== m.content) fire(s, 'messageEdit', { c, uid: m.authorId, msg: m, before }); };
  const onDelete = (s, c, msgs) => { for (const m of msgs.slice(0, 10)) if (m.type === 'default' && !user(m.authorId)?.bot) fire(s, 'messageDelete', { c, uid: m.authorId, before: m.content || '' }); };
  const onBan = (s, uid, by, reason) => fire(s, 'memberBan', { c: null, uid, mod: by, reason });
  const onUnban = (s, uid, by) => fire(s, 'memberUnban', { c: null, uid, mod: by });
  const onKick = (s, uid, by) => fire(s, 'memberKick', { c: null, uid, mod: by });
  const onTimeout = (s, uid, by, minutes) => fire(s, 'memberTimeout', { c: null, uid, mod: by, minutes });
  function onRoles(s, uid, before, after, by) {
    for (const id of after.filter((r) => !before.includes(r))) fire(s, 'roleAdd', { c: null, uid, mod: by, role: s.roles.find((r) => r.id === id)?.name || '' });
    for (const id of before.filter((r) => !after.includes(r))) fire(s, 'roleRemove', { c: null, uid, mod: by, role: s.roles.find((r) => r.id === id)?.name || '' });
  }
  const onChannel = (s, c, what) => fire(s, what === 'create' ? 'channelCreate' : 'channelDelete', { c: what === 'create' ? c : null, uid: null, before: c.name });
  const onVoice = (s, uid, c, joined) => fire(s, joined ? 'voiceJoin' : 'voiceLeave', { c: null, uid, before: c.name }, (e) => !e.channel || fold(e.channel) === fold(c.name));
  const onBotAdded = (s, bot, by) => { if (live(bot, s)) for (const e of bot.bot.hosted.events) if (e.on === 'botAdded') run({ s, c: null, bot, uid: by, opts: {} }, e.actions); };
  function onMember(s, uid, kind) {
    if (user(uid)?.bot) return;
    for (const bot of botsIn(s)) for (const e of bot.bot.hosted.events) if (e.on === kind) run({ s, c: null, bot, uid, opts: {} }, e.actions);
  }
  function onReaction(s, c, m, emoji, uid, added) {
    if (!s || user(uid)?.bot) return;
    for (const bot of botsIn(s)) {
      for (const e of bot.bot.hosted.events) {
        if (e.on !== (added ? 'reactionAdd' : 'reactionRemove')) continue;
        if ((e.emoji && e.emoji !== emoji) || (e.channel && fold(c.name) !== fold(e.channel)) || (e.messageId && e.messageId !== m.id)) continue;
        run({ s, c, bot, uid, msg: m, emoji, opts: {} }, e.actions);
      }
    }
  }
  /** a button on a builder bot's message: "bb:<button id>:<only this person, or nothing>" */
  function findButton(list, id) {
    for (const a of list || []) {
      for (const b of a.buttons || []) { if (b.id === id) return b; const deeper = findButton(b.actions, id); if (deeper) return deeper; }
      // (inside a form, a loop, or either side of an if / else)
      const inner = findButton(a.actions, id) || findButton(a.yes, id) || findButton(a.no, id);
      if (inner) return inner;
    }
    return null;
  }
  function onButton(s, c, m, uid, bot, compId) {
    // a "Fill in the form" button: the form opens for whoever may answer it
    if (compId.startsWith('bbf:')) {
      const [, token, only] = compId.split(':');
      const f = D.botforms[token];
      const t = T({ lang: bot.bot.hosted.lang || 'tr' });
      if (!f || f.botId !== bot.id) return deliver(c, bot.id, uid, null, { ephemeral: true, content: t('This form is closed.', 'Bu form kapandı.') });
      if (only && only !== uid) return deliver(c, bot.id, uid, null, { ephemeral: true, content: t('This form is not for you.', 'Bu form senin için değil.') });
      if (f.answered?.includes(uid)) return deliver(c, bot.id, uid, null, { ephemeral: true, content: t('You already filled in this form.', 'Bu formu zaten doldurdun.') });
      api.toUsers([uid], 'bot:form', { id: `bb:${token}`, botId: bot.id, channelId: c.id, title: f.title, fields: f.fields.map((x) => ({ label: x.label, long: x.long })) });
      return null;
    }
    const [, id, only] = compId.split(':');
    const h = bot.bot.hosted;
    const b = [...h.commands, ...h.events].map((y) => findButton(y.actions, id)).find(Boolean);
    const ctx = m.bb || {};
    const x = { s, c, bot, uid, msg: m, opts: Object.fromEntries(Object.entries(ctx.opts || {}).map(([k, o]) => [k, { ...o, s }])), starter: ctx.by || null, button: true, lang: h.lang || 'tr' };
    if (!b) return deliver(c, bot.id, uid, null, { ephemeral: true, content: T(x)('This button does not do anything any more.', 'Bu buton artık bir şey yapmıyor.') });
    if (only && only !== uid) return deliver(c, bot.id, uid, null, { ephemeral: true, content: T(x)('This button is not for you.', 'Bu buton senin için değil.') });
    run(x, b.actions);
    return null;
  }
  /** the answers to a form: kept in their variables if the questions say so, then the blocks inside it run */
  function keepAnswers(x, fields, answers, who) {
    (fields || []).forEach((f, i) => { if (f.var) setVar(x, f.scope === 'server' ? 'server' : 'user', f.var, answers[i] ?? '', who); });
  }
  function onForm(s, bot, uid, formId, values) {
    const token = formId.slice(3);
    const answers = values.map((v) => str(String(v ?? ''), 1000));
    // a form that opened for the person who did it
    const f = forms.get(token);
    if (f) {
      if (f.x.uid !== uid || f.x.bot.id !== bot.id || Date.now() - f.at > 15 * 60e3) return { ephemeral: true, content: '⌛' };
      forms.delete(token);
      keepAnswers(f.x, f.fields, answers, uid);
      run({ ...f.x, form: answers, replied: false, command: null, button: true }, f.actions);
      return null;
    }
    // a form behind a "Fill in the form" button: {user} is still who started it, {clicker} who answered
    const g = D.botforms[token];
    if (!g || g.botId !== bot.id || g.sid !== s.id || (g.only && g.only !== uid) || g.answered?.includes(uid)) return { ephemeral: true, content: '⌛' };
    const c = D.channels[g.cid];
    if (!c) return { ephemeral: true, content: '⌛' };
    const x = { s, c, bot, uid, starter: g.starter || uid, button: true, opts: Object.fromEntries(Object.entries(g.opts || {}).map(([k, o]) => [k, { ...o, s }])), form: answers, lang: bot.bot.hosted.lang || 'tr' };
    // (one person: done; anyone: each person once)
    if (g.only) { delete D.botforms[token]; if (g.mid) api.removeMessages(c, [g.mid]); } else (g.answered ||= []).push(uid);
    store.save();
    keepAnswers(x, g.fields, answers, uid);
    run(x, g.actions);
    return null;
  }
  setInterval(() => {
    for (const [k, f] of forms) if (Date.now() - f.at > 15 * 60e3) forms.delete(k);
    for (const [k, f] of Object.entries(D.botforms)) if (Date.now() - f.at > 7 * 86400e3) delete D.botforms[k];
  }, 60e3).unref?.();
  // timed events: every N minutes, or every day at HH:MM (Istanbul time), in the channel they name, in every server
  const lastTimer = new Map(); // botId:eventId:serverId -> time | day
  setInterval(() => {
    const now = Date.now();
    const hm = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });
    const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
    for (const bot of Object.values(D.users)) {
      if (!bot?.bot?.hosted?.events?.some((e) => e.on === 'timer') || !live(bot)) continue;
      for (const s of Object.values(D.servers)) {
        if (!s.members.includes(bot.id)) continue;
        for (const e of bot.bot.hosted.events) {
          if (e.on !== 'timer') continue;
          const k = `${bot.id}:${e.id}:${s.id}`;
          if (e.at) {
            if (hm !== e.at || lastTimer.get(k) === day) continue;
            lastTimer.set(k, day);
          } else {
            // (the first time it is seen, after a restart or a save, the clock starts: no burst of messages)
            if (!lastTimer.has(k)) { lastTimer.set(k, now); continue; }
            if (now - lastTimer.get(k) < e.every * 60e3) continue;
            lastTimer.set(k, now);
          }
          const c = e.channel ? findChan(s, e.channel) : firstText(s);
          if (c) run({ s, c, bot, uid: null, opts: {} }, e.actions);
        }
      }
    }
  }, 30e3).unref?.();

  return { live, clean, has, command, commandsOf, onMessage, onJoin: (s, uid) => onMember(s, uid, 'join'), onLeave: (s, uid) => onMember(s, uid, 'leave'), onReaction, onButton, onForm, onEdit, onDelete, onBan, onUnban, onKick, onTimeout, onRoles, onChannel, onVoice, onBotAdded, ACTIONS, OPTION_TYPES, PERMS };
};
