// Bots: accounts that act on their own, like Discord apps.
//   users[id].bot = { owner, builtin, description, public, tokenHash, commands: [...] }
// Two kinds:
// - ReTidl's own (AutoMod, PBot, Turtle-bot, Dinasour): run inside the server (botkit.js), configured per server from
//   Server Settings → Bots.
// - Bots made with the Bot Builder (botbuilder.js): blocks instead of code, run by ReTidl for Tide Pro supporters.
// - Bots people make (Settings → Developer Portal): they get a token and connect to the same Socket.IO server as the
//   app does (auth: { token: 'Bot <token>' }). They see the messages of the servers they are in, can use the same
//   events as people (message:send, reaction:toggle, server:kick…), register slash commands (commands:set) and answer
//   them (interaction → interaction:reply). Their messages can carry an embed and buttons.
// Anyone who can manage a server can add a bot to it; the bot gets its own role (right under the person who added it).
// Anyone in a group DM can add a bot to the group too: there it works like in a tiny server (see placeOf).
const crypto = require('crypto');
const LANG = require('./botlang');

const BOT_EVENTS = new Set(['message:send', 'message:edit', 'message:delete', 'reaction:toggle', 'messages:fetch', 'messages:peek', 'typing', 'server:kick', 'server:ban', 'server:unban', 'server:bans', 'server:timeout',
  'member:roles', 'role:create', 'role:update', 'role:delete', 'channel:create', 'channel:update', 'channel:delete', 'channel:perms', 'commands:set', 'interaction:reply', 'search:messages']);
const OPTION_TYPES = ['user', 'role', 'channel', 'number', 'duration', 'word', 'text'];
const BOT_PERMS = ['manageRoles', 'manageMessages', 'kickMembers', 'muteMembers', 'banMembers', 'manageChannels', 'createInvite', 'sendMessages', 'mentionEveryone', 'attachFiles', 'addReactions'];

module.exports = function bots(api) {
  const { D, store, fail, str, pub, R, toUsers, addMessage, findMessage, canAccess, isDMish, imageData, findByName, TERMS_VERSION } = api;
  const kit = require('./botkit')(api);
  D.builtinBots ||= {};
  const hash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
  const isBot = (id) => !!D.users[id]?.bot;
  // ReTidl's own bots that only make sense in a server (moderation, tickets) can't join a group
  const NOT_IN_GROUPS = ['mee7', 'tiketci'];
  // the bots ReTidl's founder made count as ReTidl's own: listed with them, and anyone can add them (public or not)
  const official = (u) => !!u?.bot && !u.deleted && !u.bot.builtin && !!u.bot.owner && !!api.isFounder?.(u.bot.owner);
  const officialBots = () => Object.values(D.users).filter(official);

  // ---------------------------------------------------------------- group DMs
  // For bots a group DM is a tiny server: the group is its only channel, its owner can do everything, everyone else
  // (bots too) what a new member of a server can, no roles. The same stand-in is kept for each group, so what a bot
  // keeps on it stays (its settings and data are kept under 'g' + the group's id).
  const groups = new Map(); // channelId -> the stand-in server
  function placeOf(c) {
    if (!c) return null;
    if (c.type !== 'group') return isDMish(c) || c.type === 'om' ? null : D.servers[c.serverId] || null;
    let s = groups.get(c.id);
    if (!s) groups.set(c.id, (s = { id: 'g' + c.id, group: c.id, roles: [], memberRoles: {}, bans: {}, mutes: {}, mentionPerm: true, channels: [c.id] }));
    return Object.assign(s, { name: c.name || 'Grup', ownerId: c.ownerId, members: c.recipients, icon: c.icon || null });
  }

  // ---------------------------------------------------------------- accounts
  function freeName(want) {
    let base = String(want || 'bot').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9_.]/g, '').slice(0, 26) || 'bot';
    if (base.length < 2) base += 'bot';
    let name = base, n = 1;
    while (findByName(name)) name = `${base}${++n}`;
    return name;
  }
  function makeBot({ name, displayName, owner, builtin, description, color, avatar }) {
    const id = store.id();
    D.users[id] = {
      id, username: freeName(name), displayName, email: null, avatar: avatar || null, avatarColor: color || '#5865f2', bannerColor: color || null,
      about: description || '', status: 'online', customStatus: '', createdAt: Date.now(), acceptedTermsAt: Date.now(), termsVersion: TERMS_VERSION,
      bot: { owner: owner || null, builtin: builtin || null, description: description || '', public: !!builtin, tokenHash: null, commands: [] },
    };
    store.save();
    return D.users[id];
  }
  // ReTidl's own bots exist from the start (their pictures are in public/img/bots)
  const PICS = { mee7: 'automod.svg', pbot: 'pbot.png', turtle: 'turtle.png', dino: 'dino.png', tiketci: 'tiketci.svg', dc: 'dc.svg' };
  for (const [key, c] of Object.entries(kit.CATALOG)) {
    const u = D.users[D.builtinBots[key]];
    const avatar = `/img/bots/${PICS[key]}`;
    if (!u) D.builtinBots[key] = makeBot({ name: c.username, displayName: c.displayName, builtin: key, description: c.description, color: c.color, avatar }).id;
    else {
      // (renamed bots take their new username when it's free: Mee7 → AutoMod)
      if (u.username !== c.username && !Object.values(D.users).some((x) => x !== u && x.username === c.username)) u.username = c.username;
      Object.assign(u, { displayName: c.displayName, avatar, avatarColor: c.color, bannerColor: c.color, about: c.description, deleted: undefined }, { bot: { ...u.bot, description: c.description, builtin: key, public: true } });
    }
  }
  store.save();

  /** "Bot <id>.<secret>" (or just "<id>.<secret>") → the bot's id, when the token is right */
  function authToken(token) {
    const m = /^(?:Bot\s+)?(\d{6,24})\.([A-Za-z0-9_-]{20,80})$/.exec(String(token || '').trim());
    const u = m && D.users[m[1]];
    if (!u?.bot || u.deleted || u.bot.builtin || !u.bot.tokenHash) return null;
    const a = Buffer.from(hash(m[2])), b = Buffer.from(u.bot.tokenHash);
    return a.length === b.length && crypto.timingSafeEqual(a, b) ? u.id : null;
  }
  function newToken(u) {
    const secret = crypto.randomBytes(30).toString('base64url');
    u.bot.tokenHash = hash(secret);
    store.save();
    api.kickSockets(u.id); // (the old token stops working at once)
    return `${u.id}.${secret}`;
  }

  // ---------------------------------------------------------------- messages from bots: embeds and buttons
  const url = (v) => (typeof v === 'string' && (/^https?:\/\/\S{1,600}$/.test(v) || /^\/(img|media|avatars)\/[\w./-]{1,200}$/.test(v)) ? v : '');
  function cleanEmbed(e) {
    if (!e || typeof e !== 'object') return undefined;
    const colorOf = (c) => (typeof c === 'number' ? '#' + (c & 0xffffff).toString(16).padStart(6, '0') : /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#5865f2');
    const out = {
      color: colorOf(e.color), title: str(e.title, 256), description: str(e.description, 4096), url: url(e.url),
      author: e.author?.name ? { name: str(e.author.name, 256), icon: url(e.author.icon || e.author.icon_url) } : undefined,
      fields: (Array.isArray(e.fields) ? e.fields : []).slice(0, 25).map((f) => ({ name: str(f?.name, 256), value: str(String(f?.value ?? ''), 1024), inline: !!f?.inline })).filter((f) => f.name || f.value),
      thumbnail: url(typeof e.thumbnail === 'object' ? e.thumbnail?.url : e.thumbnail), image: url(typeof e.image === 'object' ? e.image?.url : e.image),
      footer: str(typeof e.footer === 'object' ? e.footer?.text : e.footer, 2048), ts: Number(e.ts || e.timestamp) || undefined,
    };
    return out.title || out.description || out.fields.length || out.image || out.author ? out : undefined;
  }
  const cleanComponents = (list) => (Array.isArray(list) ? list : []).slice(0, 15).map((b) => ({
    id: str(b?.id || b?.custom_id, 100), label: str(b?.label, 80), emoji: str(b?.emoji, 64), url: url(b?.url),
    style: ['primary', 'secondary', 'success', 'danger', 'link'].includes(b?.style) ? b.style : 'secondary', disabled: !!b?.disabled || undefined,
  })).filter((b) => (b.id || b.url) && (b.label || b.emoji));
  /** extra fields a bot's message:send may carry */
  const botExtras = (uid, d) => (isBot(uid) ? { embed: cleanEmbed(d.embed), components: d.components ? cleanComponents(d.components) : undefined } : {});

  // ---------------------------------------------------------------- slash commands
  function cleanCommands(list) {
    return (Array.isArray(list) ? list : []).slice(0, 50).map((c) => ({
      name: String(c?.name || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32), desc: str(c?.description || c?.desc, 100) || 'No description',
      options: (Array.isArray(c?.options) ? c.options : []).slice(0, 10).map((o) => ({ name: String(o?.name || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32), type: OPTION_TYPES.includes(o?.type) ? o.type : 'text', required: !!o?.required, desc: str(o?.description, 100) })).filter((o) => o.name),
    })).filter((c) => c.name);
  }
  const usage = (opts) => opts.map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`)).join(' ');
  /** the slash commands of every bot in this server */
  function commandsIn(s) {
    const out = [];
    for (const id of s.members) {
      const u = D.users[id];
      if (!u?.bot || u.deleted) continue;
      const bot = { id: u.id, name: u.displayName || u.username, avatar: u.avatar, avatarColor: u.avatarColor };
      const mods = !u.bot.builtin && kitKey(u) ? kit.commandsOf(kitKey(u), s).filter((c) => !builder.has(u, c.name)) : [];
      const list = u.bot.builtin ? kit.commandsOf(u.bot.builtin, s) : builder.live(u, s) ? [...builder.commandsOf(u), ...mods] : (u.bot.commands || []).map((c) => ({ name: c.name, desc: c.desc, usage: usage(c.options), opts: c.options.map((o) => ({ type: o.type, required: o.required })) }));
      for (const c of list) out.push({ ...c, bot });
    }
    return out;
  }

  const fold = (x) => String(x || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
  /** a word typed as an option → a user / role / channel id, a number, a duration… (undefined when it doesn't fit) */
  function value(s, type, tok) {
    if (tok == null || tok === '') return undefined;
    if (type === 'user') {
      const m = /^<@!?(\d{6,24})>$/.exec(tok);
      if (m) return D.users[m[1]] ? m[1] : undefined;
      if (/^\d{6,24}$/.test(tok) && D.users[tok]) return tok;
      const n = fold(tok.replace(/^@/, ''));
      const ids = s.members.length ? s.members : [];
      return ids.find((id) => D.users[id]?.username === n) || ids.find((id) => fold(D.users[id]?.displayName) === n);
    }
    if (type === 'role') {
      const m = /^<@&(\d{6,24})>$/.exec(tok);
      const n = fold(tok.replace(/^@/, ''));
      return (m && s.roles.find((r) => r.id === m[1]) || s.roles.find((r) => r.id === tok || fold(r.name) === n))?.id;
    }
    if (type === 'channel') {
      const m = /^<#(\d{6,24})>$/.exec(tok), n = fold(tok.replace(/^#/, ''));
      return s.channels.find((id) => id === (m?.[1] || tok) || fold(D.channels[id]?.name) === n);
    }
    if (type === 'number') { const v = Number(tok.replace(',', '.')); return Number.isFinite(v) ? Math.round(v) : undefined; }
    if (type === 'duration') return kit.duration(tok) ?? undefined;
    return tok;
  }
  /** "user duration? text?" + "@ali 1h too loud" → [userId, 3600000, 'too loud'] */
  function parse(s, opts, text) {
    const list = Array.isArray(opts) ? opts : String(opts || '').split(/\s+/).filter(Boolean).map((o) => ({ name: o.replace('?', ''), type: o.replace('?', ''), required: !o.endsWith('?') }));
    let rest = String(text || '').trim();
    const out = [];
    for (const o of list) {
      if (o.type === 'text') { if (!rest && o.required) return { error: o }; out.push(rest || undefined); rest = ''; continue; }
      // a role or person whose name has spaces: "@Moderatör Ekibi" (the longest name that fits)
      const tok = rest.split(/\s+/)[0] || '';
      let v = value(s, o.type, tok), used = tok;
      if (v === undefined && (o.type === 'role' || o.type === 'user') && rest) {
        const words = rest.split(/\s+/);
        for (let n = Math.min(words.length, 5); n > 1 && v === undefined; n--) { const t = words.slice(0, n).join(' '); v = value(s, o.type, t); if (v !== undefined) used = t; }
      }
      if (v === undefined) { if (o.required) return { error: o, got: tok }; out.push(undefined); continue; }
      out.push(v);
      rest = rest.slice(used.length).trim();
    }
    return { values: out, list };
  }

  // ---------------------------------------------------------------- answering
  const pending = new Map(); // interaction id -> { uid, channelId, botId, name, at, done }
  function deliver(c, botId, uid, name, res) {
    if (!res) return null;
    const base = { authorId: botId, content: str(res.content, 4000), embed: res.embed && (D.users[botId]?.bot?.builtin ? res.embed : cleanEmbed(res.embed)), card: res.card, components: res.components ? (D.users[botId]?.bot?.builtin ? res.components : cleanComponents(res.components)) : undefined, poll: res.poll, interaction: name ? { userId: uid, name } : undefined, replyTo: res.replyTo };
    for (const k of Object.keys(base)) if (base[k] === undefined || base[k] === '') delete base[k];
    if (!base.content && !base.embed && !base.card && !base.poll) return null;
    if (res.ephemeral && D.users[uid]?.bot) {
      const by = sayBy.get(uid);
      if (!by || by.until < Date.now()) return null;
      uid = by.via;
    }
    if (res.ephemeral) {
      // only the person who used the command sees it, and only until they reload
      const m = { id: 'e' + store.id(), channelId: c.id, ts: Date.now(), type: 'default', attachments: [], reactions: {}, ephemeral: true, ...base };
      // (a built-in bot's channel to go to now, e.g. the ticket it just opened for them)
      if (res.open && D.users[botId]?.bot?.builtin && D.channels[res.open]) m.open = res.open;
      toUsers([uid], 'message', m);
      return m;
    }
    return addMessage(c.id, base);
  }
  const ephemeral = (c, botId, uid, name, content) => deliver(c, botId, uid, name, { ephemeral: true, content });
  // (Bot Builder bots ask their questions through api.toUsers: those go to the asking device too, see askOn)
  const bapi = Object.create(api);
  bapi.toUsers = (ids, ev, data) => (ev === 'bot:form' && askOn ? askOn.emit(ev, data) : api.toUsers(ids, ev, data));
  const builder = require('./botbuilder')({ D, store, str, R, api: bapi, deliver, kit });
  // Bot Builder bots with modules run them like ReTidl's own bots (while they may run)
  kit.hooks.live = (id) => builder.live(D.users[id]);
  for (const u of Object.values(D.users)) if (u.bot?.hosted && !u.deleted) kit.setHosted(u);
  /** the botkit.js key of a bot that has built-in features: ReTidl's own, or a Bot Builder bot with modules */
  const kitKey = (u) => u?.bot?.builtin || (u?.bot?.hosted && kit.CATALOG['h:' + u.id] && builder.live(u) ? 'h:' + u.id : null);
  // the device a command or a button was used on: a bot's questions (a form) open there, not on every device of
  // that person (set while the command or button runs, which is all at once)
  let askOn = null;
  function sendResult(c, botId, uid, name, res) {
    if (res?.form && askOn) return void askOn.emit('bot:form', { ...res.form, botId, channelId: c.id });
    if (res?.form) return toUsers([uid], 'bot:form', { ...res.form, botId, channelId: c.id });
    return deliver(c, botId, uid, name, res);
  }


  // A bot made to write a slash command (with /say, or a Bot Builder block: "/kimevlendi") runs it, as that bot, like
  // someone typing it. At most 3 a channel every 10 seconds (bots can't set each other off for ever).
  const botRuns = new Map(); // channelId -> [times]
  const sayBy = new Map(); // botId -> { via, until }   (its "only you can see this" answers go to that person)
  function botSaid(botId, channelId, text, via) {
    const m = /^\/([\p{L}\p{N}_-]{1,32})(?:\s+([\s\S]*))?$/u.exec(String(text || '').trim());
    const c = D.channels[channelId], s = placeOf(c);
    if (!m || !s || !s.members.includes(botId)) return false;
    const name = m[1].toLowerCase();
    const has = (u) => commandsIn({ ...s, members: [u.id] }).some((x) => x.name === name);
    const speaker = D.users[botId];
    const target = has(speaker) ? speaker : s.members.map((id) => D.users[id]).find((u) => u?.bot && !u.deleted && u.id !== botId && has(u));
    if (!target) return false;
    const list = (botRuns.get(c.id) || []).filter((t) => Date.now() - t < 10e3);
    if (list.length >= 3) return true; // (handled: dropped)
    list.push(Date.now());
    botRuns.set(c.id, list);
    if (via) sayBy.set(botId, { via, until: Date.now() + 20e3 });
    try { runCommand(c, s, target, botId, name, str(m[2] || '', 2000), kit.langOf?.(s.id, kitKey(speaker) || 'mee7') || 'tr', via || null); } catch (e) { if (!e.expose) console.error('[bot say]', e); }
    return true;
  }
  api.onBotSay = botSaid;

  /** run a slash command of `bot` for `uid` (a person, or a bot made to by /say: then `via` is the person who used
   *  /say, who needs the command's permission too, and null when no person did, which allows only commands anyone may use) */
  function runCommand(c, s, bot, uid, name, text, lang, via) {
    const botName = bot.displayName || bot.username;
    // a Bot Builder bot's own commands come first; then its modules' commands (like ReTidl's own bots)
    if (builder.live(bot, s) && builder.has(bot, name)) { builder.command(c, s, bot, uid, name, text, parse, via); return; }
    if (kitKey(bot)) {
      const key = kitKey(bot), def = kit.commandFor(key, name), lang = kit.langOf(s.id, key), T = kit.tOf(lang);
      const only = kit.cmdChannelsFor(s, key, c, uid);
      if (only) return void ephemeral(c, bot.id, uid, name, T('My commands only work in {c}.', 'Komutlarım yalnızca şu kanallarda çalışır: {c}.', { c: only.map((id) => '#' + (D.channels[id]?.name || id)).join(', ') }));
      if (!def || (def.mod && !kit.cfgOf(s.id, key)[def.mod]?.on)) return void ephemeral(c, bot.id, uid, name, T('`/{n}` is not a command of mine (or it is switched off). Try `/help`.', '`/{n}` benim komutum değil (ya da kapalı). `/help` yazmayı dene.', { n: name }));
      // (this module is set to work only in some channels, or never in this one)
      const where = def.mod && kit.moduleScopeFor(s, key, def.mod, c, uid);
      if (where) return void ephemeral(c, bot.id, uid, name, where.length
        ? T('`/{n}` only works in {c}.', '`/{n}` yalnızca şu kanallarda çalışır: {c}.', { n: name, c: where.map((id) => '#' + (D.channels[id]?.name || id)).join(', ') })
        : T('`/{n}` doesn\'t work in this channel.', '`/{n}` bu kanalda çalışmıyor.', { n: name }));
      if (def.perm && (!R.has(s, uid, def.perm) || (via !== undefined && !(via && R.has(s, via, def.perm))))) return void ephemeral(c, bot.id, uid, name, T('🚫 You need the **{p}** permission for that.', '🚫 Bunun için **{p}** iznin olmalı.', { p: kit.permName(def.perm, lang) }));
      const p = parse(s, def.opts, text);
      if (p.error) {
        const typeName = kit.usageOf(p.error.type, lang).replace(/[<>]/g, '');
        return void ephemeral(c, bot.id, uid, name, (p.got ? T("I couldn't find **{g}** as a {t}. ", '**{g}** bir {t} olarak bulunamadı. ', { g: p.got.slice(0, 50), t: typeName }) : T('Missing **{n}**. ', '**{n}** eksik. ', { n: typeName })) + T('Usage: `/{c} {u}`', 'Kullanım: `/{c} {u}`', { c: name, u: kit.usageOf(def.opts, lang) }));
      }
      let res;
      try { res = def.run({ s, c, uid, key, botId: bot.id, lang, t: T }, p.values); } catch (e) { if (!e.expose) console.error('[bot]', key, name, e); res = { ephemeral: true, content: e.expose ? e.message : T('Something went wrong.', 'Bir şeyler ters gitti.') }; }
      sendResult(c, bot.id, uid, name, res);
      return;
    }
    // a Bot Builder bot: ReTidl runs it ("not one of my commands")
    if (builder.live(bot, s)) { builder.command(c, s, bot, uid, name, text, parse, via); return; }
    // someone's own bot: it gets an "interaction" and has 5 seconds to answer
    const T = kit.tOf(LANG.norm(lang));
    const cmd = (bot.bot.commands || []).find((x) => x.name === name);
    if (!cmd) return void ephemeral(c, bot.id, uid, name, T("`/{n}` is not one of {b}'s commands.", '`/{n}`, {b} botunun komutlarından biri değil.', { n: name, b: botName }));
    const p = parse(s, cmd.options, text);
    if (p.error) return void ephemeral(c, bot.id, uid, name, T('Missing **{o}**. Usage: `/{n} {u}`', '**{o}** eksik. Kullanım: `/{n} {u}`', { o: p.error.name, n: name, u: usage(cmd.options) }));
    if (!api.isOnline(bot.id)) return void ephemeral(c, bot.id, uid, name, T('{b} is offline right now.', '{b} şu an çevrimdışı.', { b: botName }));
    const id = store.id();
    pending.set(id, { uid, channelId: c.id, botId: bot.id, name, at: Date.now() });
    toUsers([bot.id], 'interaction', { id, type: 'command', serverId: s.id, channelId: c.id, user: pub(uid), command: name, options: Object.fromEntries(cmd.options.map((o, i) => [o.name, p.values[i] ?? null])), text });
    setTimeout(() => { const x = pending.get(id); if (x && !x.done) { pending.delete(id); ephemeral(c, bot.id, uid, name, T("{b} didn't answer in time.", '{b} zamanında cevap vermedi.', { b: botName })); } }, 5000).unref?.();
  }

  function attach(socket, on, uid) {
    const me = () => D.users[uid];
    // ---------------- the message box: commands
    on('commands:list', (d) => {
      const c = D.channels[d.channelId];
      if (!canAccess(uid, c) || !placeOf(c)) return { commands: [] };
      return { commands: commandsIn(placeOf(c)) };
    });
    on('command:run', (d) => {
      const c = D.channels[d.channelId];
      if (!canAccess(uid, c) || !placeOf(c)) fail('Channel not found.');
      const s = placeOf(c);
      const bot = D.users[d.botId];
      if (!bot?.bot || bot.deleted || !s.members.includes(bot.id)) fail('That bot is not in this server.');
      if (R.isTimedOut(s, uid)) fail('You are timed out in this server.');
      if (!R.hasIn(s, uid, c, 'sendMessages')) fail("You don't have permission to send messages in this channel.");
      api.checkSendRate(uid);
      const name = String(d.name || '').toLowerCase();
      const text = str(d.args, 2000);
      askOn = socket;
      try { runCommand(c, s, bot, uid, name, text, d.lang); } finally { askOn = null; }
      return { ok: true };
    });
    // a button on a bot's message
    on('component:click', (d) => {
      const c = D.channels[d.channelId];
      if (!canAccess(uid, c) || !placeOf(c)) fail('Channel not found.');
      const s = placeOf(c);
      const m = findMessage(c.id, d.messageId);
      const bot = m && D.users[m.authorId];
      const btn = m?.components?.find((b) => b.id === d.id);
      if (!bot?.bot || !btn || btn.disabled) fail('That button does not work any more.');
      if (/^bbf?:/.test(btn.id) && builder.live(bot, s)) { askOn = socket; try { builder.onButton(s, c, m, uid, bot, btn.id); } finally { askOn = null; } return { ok: true }; }
      if (kitKey(bot)) {
        askOn = socket;
        try { sendResult(c, bot.id, uid, null, kit.onButton(s, c, m, uid, btn.id)); } finally { askOn = null; }
        return { ok: true };
      }
      if (!api.isOnline(bot.id)) return void ephemeral(c, bot.id, uid, null, kit.tOf(LANG.norm(d.lang))('{b} is offline right now.', '{b} şu an çevrimdışı.', { b: bot.displayName || bot.username }));
      const id = store.id();
      pending.set(id, { uid, channelId: c.id, botId: bot.id, name: null, at: Date.now() });
      toUsers([bot.id], 'interaction', { id, type: 'button', serverId: s.id, channelId: c.id, messageId: m.id, user: pub(uid), customId: btn.id });
      setTimeout(() => { const x = pending.get(id); if (x && !x.done) pending.delete(id); }, 15 * 60e3).unref?.();
      return { ok: true };
    });

    on('form:submit', (d) => {
      const c = D.channels[d.channelId];
      if (!canAccess(uid, c) || !placeOf(c)) fail('Channel not found.');
      const s = placeOf(c);
      const bot = D.users[d.botId];
      if (!bot?.bot || !(kitKey(bot) || builder.live(bot, s)) || !s.members.includes(bot.id)) fail('That bot is not in this server.');
      api.checkSendRate(uid);
      const formId = String(d.formId || '');
      if (formId.startsWith('bb:')) { sendResult(c, bot.id, uid, null, builder.onForm(s, bot, uid, formId, Array.isArray(d.values) ? d.values.slice(0, 5) : [])); return { ok: true }; }
      sendResult(c, bot.id, uid, null, kit.onForm(s, bot.id, uid, String(d.formId || ''), Array.isArray(d.values) ? d.values.slice(0, 5) : []));
      return { ok: true };
    });

    // ---------------- a bot's own connection
    if (me()?.bot) {
      on('commands:set', (d) => {
        me().bot.commands = cleanCommands(d.commands || d);
        store.save();
        return { commands: me().bot.commands };
      });
      on('interaction:reply', (d) => {
        const x = pending.get(String(d.id || ''));
        if (!x || x.botId !== uid) fail('Unknown interaction (they last 15 minutes).');
        x.done = true;
        const c = D.channels[x.channelId];
        if (!c) fail('Channel not found.');
        const m = deliver(c, uid, x.uid, x.name, { content: d.content, embed: d.embed, components: d.components, ephemeral: !!d.ephemeral });
        if (!m) fail('Message is empty.');
        return { message: m };
      });
    }

    // ---------------- Server Settings → Bots
    const manage = (sid) => {
      const s = D.servers[sid];
      if (!s || !s.members.includes(uid)) fail('Server not found.');
      if (!R.has(s, uid, 'manageServer')) fail("You don't have permission to do that.");
      return s;
    };
    const card = (u, s) => ({ ...pub(u), description: u.bot.description || '', builtin: u.bot.builtin || null, dashboard: !!kitKey(u), inServer: !!s?.members.includes(u.id), commands: u.bot.builtin ? kit.commandsOf(u.bot.builtin, null).length : builder.live(u) ? u.bot.hosted.commands.length : (u.bot.commands || []).length, owner: u.bot.owner ? pub(u.bot.owner) : null, color: u.avatarColor });
    on('bots:server', (d) => {
      const s = manage(d.serverId);
      const own = [...kit.BUILTIN.map((k) => D.users[D.builtinBots[k]]).filter(Boolean), ...officialBots()];
      const people = Object.values(D.users).filter((u) => u.bot && !u.bot.builtin && !u.deleted && !official(u) && (u.bot.public || u.bot.owner === uid || s.members.includes(u.id)));
      return { builtin: own.map((u) => card(u, s)), others: people.slice(0, 200).map((u) => card(u, s)) };
    });
    on('bot:info', (d) => {
      const u = D.users[d.botId];
      if (!u?.bot || u.deleted || (!u.bot.public && u.bot.owner !== uid && !official(u))) fail('Bot not found.');
      return { bot: card(u, null), perms: BOT_PERMS };
    });
    on('bots:add', (d) => {
      const s = manage(d.serverId);
      const u = D.users[d.botId];
      if (!u?.bot || u.deleted || (!u.bot.public && u.bot.owner !== uid && !official(u))) fail('Bot not found.');
      if (s.members.includes(u.id)) fail('That bot is already in this server.');
      if (s.members.filter(isBot).length >= 25) fail('A server can have up to 25 bots.');
      // its role: the permissions asked for (only ones the person adding it has), right under that person's highest role
      const perms = (Array.isArray(d.perms) ? d.perms : BOT_PERMS).filter((p) => BOT_PERMS.includes(p) && R.has(s, uid, p));
      const roleObj = { id: store.id(), name: u.displayName || u.username, color: /^#[0-9a-f]{6}$/i.test(u.avatarColor || '') ? u.avatarColor : null, perms, managed: u.id };
      const mine = R.rank(s, uid);
      const at = mine === Infinity ? 0 : Math.max(0, s.roles.length - mine + 1);
      s.roles.splice(at, 0, roleObj);
      s.members.push(u.id);
      s.memberRoles[u.id] = [roleObj.id];
      delete s.bans[u.id];
      store.save();
      api.emitServer(s, [u.id]);
      const sys = api.sysChannel(s, 'join'); // (Server Settings → System Messages: its channel, or off)
      if (sys) addMessage(sys.id, { authorId: u.id, type: 'join' });
      api.safetyLog?.(uid, 'bot_add', 'server', s.id, u.username);
      builder.onBotAdded(s, u, uid);
      return { ok: true, bot: card(u, s) };
    });
    on('bots:remove', (d) => {
      const s = manage(d.serverId);
      const u = D.users[d.botId];
      if (!u?.bot || !s.members.includes(u.id)) fail('That bot is not in this server.');
      s.roles = s.roles.filter((r) => r.managed !== u.id);
      for (const [m, list] of Object.entries(s.memberRoles)) s.memberRoles[m] = list.filter((r) => s.roles.some((x) => x.id === r));
      api.removeMember(s, u.id, 'remove');
      return { ok: true };
    });
    on('bots:dashboard', (d) => {
      const s = manage(d.serverId);
      const key = kit.keyOf(d.botId);
      if (!key || !s.members.includes(d.botId)) fail('That bot is not in this server.');
      const cat = kit.CATALOG[key];
      const strip = (f) => (f.only && !f.only.includes(key) && !key.startsWith('h:') ? null : { ...f, fields: f.fields?.map(strip).filter(Boolean) });
      return {
        bot: card(D.users[d.botId], s), prefix: kit.cfgOf(s.id, key).custom?.prefix || cat.prefix,
        modules: cat.modules.map((m) => ({ key: m, ...kit.MODULES[m], fields: kit.MODULES[m].fields.map(strip).filter(Boolean) })),
        config: kit.cfgOf(s.id, key), commands: kit.commandsOf(key, s),
        stats: { xp: Object.keys(kit.dataOf(s.id, key).xp || {}).length, cases: (kit.dataOf(s.id, key).cases || []).length },
      };
    });
    on('bots:config', (d) => {
      const s = manage(d.serverId);
      const key = kit.keyOf(d.botId);
      if (!key || !s.members.includes(d.botId) || !kit.CATALOG[key].modules.includes(d.module)) fail('Bot not found.');
      const cfg = kit.cfgOf(s.id, key);
      const mod = kit.MODULES[d.module];
      const next = cleanFields(s, mod.fields, d.values || {}, cfg[d.module]);
      if ('on' in (d.values || {})) next.on = !!d.values.on;
      cfg[d.module] = { ...cfg[d.module], ...next };
      if (d.module === 'custom' && next.prefix !== undefined) cfg.custom.prefix = String(next.prefix || kit.CATALOG[key].prefix).slice(0, 3);
      if (d.module === 'utility' && next.lang) kit.setLang(s, key, next.lang);
      store.save();
      try { kit.syncPosts(s, key); } catch (e) { console.error('[bots] sync', e); }
      // roles in these settings that sit above the bot's own role: it can't give them (like on Discord)
      const ids = new Set();
      const walk = (fields, v) => { for (const f of fields) { const x = v?.[f.key]; if (f.type === 'role' && x) ids.add(x); if (f.type === 'roles') (x || []).forEach((r) => ids.add(r)); if (f.type === 'list') (x || []).forEach((it) => walk(f.fields, it)); } };
      walk(mod.fields, cfg[d.module]);
      const high = [...ids].filter((r) => R.roleRank(s, r) >= R.rank(s, d.botId)).map((r) => s.roles.find((x) => x.id === r)?.name).filter(Boolean);
      return { config: kit.cfgOf(s.id, key), commands: kit.commandsOf(key, s), tooHigh: high };
    });
    // move a bot's role up, right under the highest role of the person asking (so it can give the roles below)
    on('bots:raise', (d) => {
      const s = manage(d.serverId);
      if (!R.has(s, uid, 'manageRoles')) fail("You don't have permission to do that.");
      const i = s.roles.findIndex((r) => r.managed === d.botId);
      if (i < 0) fail('That bot has no role here.');
      const [r] = s.roles.splice(i, 1);
      const mine = R.rank(s, uid);
      s.roles.splice(mine === Infinity ? 0 : Math.max(0, s.roles.length - mine + 1), 0, r);
      store.save();
      api.emitServer(s);
      return { ok: true };
    });

    // ---------------- group DMs: anyone in the group can add a bot (the owner can take it out, like anyone)
    const myGroup = (id) => { const c = D.channels[id]; if (!c || c.type !== 'group' || !c.recipients.includes(uid)) fail('Group not found.'); return c; };
    on('bots:group', (d) => {
      const c = myGroup(d.channelId), s = placeOf(c);
      const own = [...kit.BUILTIN.filter((k) => !NOT_IN_GROUPS.includes(k)).map((k) => D.users[D.builtinBots[k]]).filter(Boolean), ...officialBots()];
      const people = Object.values(D.users).filter((u) => u.bot && !u.bot.builtin && !u.deleted && !official(u) && (u.bot.public || u.bot.owner === uid || c.recipients.includes(u.id)));
      return { builtin: own.map((u) => card(u, s)), others: people.slice(0, 200).map((u) => card(u, s)) };
    });
    on('group:addBot', (d) => {
      const c = myGroup(d.channelId);
      const u = D.users[d.botId];
      if (!u?.bot || u.deleted || (!u.bot.public && u.bot.owner !== uid && !official(u))) fail('Bot not found.');
      if (NOT_IN_GROUPS.includes(u.bot.builtin)) fail('This bot only works in servers.');
      if (c.recipients.includes(u.id)) fail('That bot is already in this group.');
      if (c.recipients.length >= 15) fail('Group DMs can have at most 15 members.');
      if (c.recipients.filter(isBot).length >= 5) fail('A group can have up to 5 bots.');
      c.recipients.push(u.id);
      store.save();
      api.emitChannel(c);
      addMessage(c.id, { authorId: uid, type: 'group_add', content: u.id });
      return { ok: true };
    });

    // ---------------- Developer Portal (your own bots)
    const mine = (id) => { const u = D.users[id]; if (!u?.bot || u.deleted || u.bot.owner !== uid) fail('Bot not found.'); return u; };
    const devView = (u) => ({
      ...card(u, null), public: !!u.bot.public, hasToken: !!u.bot.tokenHash, commandList: builder.live(u) ? u.bot.hosted.commands : u.bot.commands || [],
      servers: Object.values(D.servers).filter((s) => s.members.includes(u.id)).length, online: builder.live(u) || api.isOnline(u.id), createdAt: u.createdAt,
      builder: u.bot.hosted ? { on: !!u.bot.hosted.on, live: builder.live(u), commands: u.bot.hosted.commands.length, events: u.bot.hosted.events.length } : null,
    });
    const canHost = () => api.tierOf(uid) >= 3 || api.isStaff(uid) || Object.values(D.servers).some((s) => s.members.includes(uid) && R.has(s, uid, 'manageServer') && api.boostLevel?.(s) >= 3); // (boost level 3: a hosted bot for the server)
    on('dev:list', () => {
      if (me()?.bot) fail('Bots cannot do that.');
      return { bots: Object.values(D.users).filter((u) => u.bot && !u.deleted && u.bot.owner === uid).map(devView) };
    });
    on('dev:create', (d) => {
      if (me()?.bot) fail('Bots cannot do that.');
      const name = str(d.name, 32);
      if (name.length < 2) fail('Give your bot a name (2-32 characters).');
      api.checkName?.(uid, name);
      if (Object.values(D.users).filter((u) => u.bot && !u.deleted && u.bot.owner === uid).length >= 10) fail('You can have up to 10 bots.');
      const u = makeBot({ name, displayName: name, owner: uid, description: '', color: '#5865f2' });
      return { bot: devView(u), token: newToken(u) };
    });
    on('dev:update', (d) => {
      const u = mine(d.id);
      if ('name' in d) { const n = str(d.name, 32); if (n.length < 2) fail('Give your bot a name (2-32 characters).'); api.checkName?.(uid, n); u.displayName = n; }
      if ('description' in d) { u.bot.description = str(d.description, 400); u.about = u.bot.description; }
      if ('public' in d) u.bot.public = !!d.public;
      if ('avatar' in d) u.avatar = d.avatar ? imageData(d.avatar, 2 * 1024 * 1024, uid) : null;
      if ('color' in d && /^#[0-9a-f]{6}$/i.test(d.color || '')) u.avatarColor = d.color;
      store.save();
      api.broadcastUser(u.id);
      return { bot: devView(u) };
    });
    on('dev:token', (d) => ({ token: newToken(mine(d.id)) }));
    // ---------------- Bot Builder (botbuilder.js): what the editor needs, and saving it
    on('dev:builder', (d) => {
      const u = mine(d.id);
      // channel and role names to pick from: the servers the bot is in, and the ones you manage
      const servers = Object.values(D.servers).filter((s) => s.members.includes(u.id) || (s.members.includes(uid) && R.has(s, uid, 'manageServer')));
      const names = (f) => [...new Set(servers.flatMap(f))].slice(0, 300);
      return {
        bot: devView(u), canHost: canHost(), hosted: u.bot.hosted || { on: false, lang: 'tr', commands: [], events: [] },
        channels: names((s) => s.channels.map((x) => D.channels[x]).filter((c) => c && (c.type === 'text' || c.type === 'forum')).map((c) => c.name)),
        roles: names((s) => s.roles.filter((r) => !r.managed).map((r) => r.name)),
        modules: Object.entries(kit.MODULES).map(([key, m]) => ({ key, name: m.name, icon: m.icon, desc: m.desc })),
      };
    });
    on('dev:builder:save', (d) => {
      const u = mine(d.id);
      if (!canHost()) fail('The Bot Builder is for Tide Pro supporters.');
      u.bot.hosted = builder.clean(d.hosted, fail);
      u.customStatus = u.bot.hosted.status; // ("Playing…" under its name)
      kit.setHosted(u);
      store.save();
      api.broadcastUser(u.id);
      return { bot: devView(u), hosted: u.bot.hosted };
    });
    on('dev:delete', (d) => {
      const u = mine(d.id);
      for (const s of Object.values(D.servers)) if (s.members.includes(u.id)) { s.roles = s.roles.filter((r) => r.managed !== u.id); api.removeMember(s, u.id, 'remove'); }
      for (const c of Object.values(D.channels)) if (c.type === 'group' && c.recipients.includes(u.id)) { c.recipients = c.recipients.filter((r) => r !== u.id); api.emitChannel(c); }
      u.deleted = true;
      u.bot.tokenHash = null;
      api.kickSockets(u.id);
      store.save();
      return { ok: true };
    });
  }

  // dashboard values, checked against the module's fields
  function cleanFields(s, fields, v, old = {}) {
    const out = {};
    const isRole = (id) => s.roles.some((r) => r.id === id && !r.managed);
    const isChan = (id) => s.channels.includes(id) && ['text', 'forum'].includes(D.channels[id]?.type);
    for (const f of fields) {
      if (!(f.key in v)) continue;
      const x = v[f.key];
      if (f.type === 'toggle') out[f.key] = !!x;
      else if (f.type === 'text') out[f.key] = str(String(x ?? ''), f.max || 300);
      else if (f.type === 'textarea') out[f.key] = str(String(x ?? ''), 2000);
      else if (f.type === 'emoji') out[f.key] = str(String(x ?? ''), 120);
      else if (f.type === 'number') { const n = Number(x); out[f.key] = Number.isFinite(n) ? Math.max(f.min ?? 0, Math.min(f.max ?? 1e6, Math.round(n))) : (f.min ?? 0); }
      else if (f.type === 'color') out[f.key] = /^#[0-9a-f]{6}$/i.test(x || '') ? x : '#5865f2';
      else if (f.type === 'select') out[f.key] = f.options.some(([k]) => k === String(x)) ? String(x) : f.options[0][0];
      else if (f.type === 'channel') out[f.key] = isChan(x) ? x : '';
      else if (f.type === 'role') out[f.key] = isRole(x) ? x : '';
      else if (f.type === 'channels') out[f.key] = [...new Set((Array.isArray(x) ? x : []).filter(isChan))].slice(0, 50);
      else if (f.type === 'roles') out[f.key] = [...new Set((Array.isArray(x) ? x : []).filter(isRole))].slice(0, 50);
      else if (f.type === 'list') {
        const prev = Array.isArray(old[f.key]) ? old[f.key] : [];
        out[f.key] = (Array.isArray(x) ? x : []).slice(0, 25).map((item) => {
          const was = prev.find((p) => p._id && p._id === item?._id) || {};
          const clean = cleanFields(s, f.fields, item || {}, was);
          // (what the bot keeps about it: which message it posted)
          return { _id: was._id || store.id(), ...(was.messageId ? { messageId: was.messageId, channelId: was.channelId } : {}), ...clean };
        });
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- bots brought over from UnTidl (untidl-import.js)
  /** what a bot is set to (to tell later whether its owner changed it here) */
  const stateOf = (u) => hash(JSON.stringify([u.displayName, u.about || '', u.bot.description || '', u.avatar || null, u.banner || null, u.avatarColor || null,
    u.bannerColor || null, !!u.bot.public, u.bot.commands || [], u.bot.hosted || null]));
  /** a bot someone made in UnTidl's Developer Portal, as their own bot here (made like dev:create does). It has no token
   *  (tokenHash null): the owner makes a new one in the Developer Portal. botId: the one brought over before, to update.
   *  pics: { avatar, banner } already saved here (undefined: keep what it has). A Bot Builder setup is kept as it is: it
   *  only runs while the owner has Tide Pro (botbuilder.js live), so without it the bot waits, paused.
   *  Returns { id, state }, or null when it isn't made (deleted here since, the 10-bot limit, a name only staff may use) */
  function importBot(owner, x, botId, pics = {}) {
    let u = botId ? D.users[botId] : null;
    if (u && (u.deleted || !u.bot || u.bot.owner !== owner)) return null;
    const displayName = str(String(x.display_name || x.username || ''), 32) || 'Bot';
    if (!u) {
      if (Object.values(D.users).filter((o) => o.bot && !o.deleted && o.bot.owner === owner).length >= 10) return null;
      let base = String(x.username || displayName).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9_.]/g, '').slice(0, 26) || 'bot';
      if (base.length < 2) base += 'bot';
      let name = base;
      for (let n = 2; findByName(name); n++) name = `${base}_${n}`;
      try { api.checkName?.(owner, name, displayName); } catch { return null; }
      u = makeBot({ name, displayName, owner, description: '', color: '#5865f2' });
      const at = Number(x.created_at);
      if (at > 0 && at < u.createdAt) u.createdAt = at;
    } else {
      try { api.checkName?.(owner, displayName); } catch { return null; }
    }
    u.displayName = displayName;
    const about = str(String(x.about || ''), 190), description = str(String(x.description || x.about || ''), 400);
    u.about = about || description;
    u.bot.description = description;
    u.bot.public = !!x.public;
    if (/^#[0-9a-f]{6}$/i.test(x.avatar_color || '')) u.avatarColor = x.avatar_color;
    if (/^#[0-9a-f]{6}$/i.test(x.banner_color || '')) u.bannerColor = x.banner_color;
    if (pics.avatar !== undefined) u.avatar = pics.avatar;
    if (pics.banner !== undefined) u.banner = pics.banner;
    u.bot.commands = cleanCommands((Array.isArray(x.commands) ? x.commands : []).map((c) => ({ ...c, options: (Array.isArray(c?.options) ? c.options : []).map((o) => ({ ...o, description: o?.description ?? o?.desc })) })));
    let hosted = null;
    if (x.builder && typeof x.builder === 'object') {
      try { hosted = builder.clean(x.builder, (m) => { throw new Error(m); }); } catch (e) { console.error('[untidl] bot builder', u.id, e.message); }
    }
    if (hosted) { u.bot.hosted = hosted; u.customStatus = hosted.status; }
    else if (u.bot.hosted) { delete u.bot.hosted; u.customStatus = ''; }
    u.bot.tokenHash ??= null;
    kit.setHosted(u);
    store.save();
    api.broadcastUser(u.id);
    return { id: u.id, state: stateOf(u) };
  }

  return {
    kit, authToken, isBot, botExtras, attach, BOT_EVENTS, importBot,
    /** what a bot is set to now (null: gone), for untidl-import.js */
    stateNow: (id) => { const u = D.users[id]; return u?.bot && !u.deleted ? stateOf(u) : null; },
    // index.js tells the built-in bots what happens
    onMessage: (c, m) => { if (c?.type === 'group') builder.onMessage(placeOf(c), c, m); else if (!isDMish(c)) { kit.onMessage(D.servers[c.serverId], c, m); builder.onMessage(D.servers[c.serverId], c, m); } },
    onJoin: (s, uid) => { kit.onJoin(s, uid); builder.onJoin(s, uid); },
    onLeave: (s, uid, how) => { kit.onLeave(s, uid, how); builder.onLeave(s, uid); },
    hostedLive: (id) => builder.live(D.users[id]),
    /** (the server's admin ops, data/.ops.json → builder): put a Bot Builder setup on a bot, checked like a save */
    builderSet(botId, hosted) {
      const u = D.users[botId];
      if (!u?.bot || u.bot.builtin || u.deleted) throw new Error('not a builder bot');
      u.bot.hosted = builder.clean(hosted, (m) => { throw new Error(m); });
      u.customStatus = u.bot.hosted.status;
      kit.setHosted(u);
      store.save();
      api.broadcastUser(u.id);
      return { commands: u.bot.hosted.commands.map((c) => c.name), events: u.bot.hosted.events.length, on: u.bot.hosted.on };
    },
    onReaction: (c, m, emoji, uid, added) => { if (c?.type === 'group') builder.onReaction(placeOf(c), c, m, emoji, uid, added); else if (!isDMish(c)) { kit.onReaction(D.servers[c.serverId], c, m, emoji, uid, added); builder.onReaction(D.servers[c.serverId], c, m, emoji, uid, added); } },
    onEdit: (c, m, before) => { if (c?.type === 'group') builder.onEdit(placeOf(c), c, m, before); else if (!isDMish(c)) { kit.onEdit(D.servers[c.serverId], c, m, before); builder.onEdit(D.servers[c.serverId], c, m, before); } },
    onDelete: (c, msgs) => { if (c?.type === 'group') builder.onDelete(placeOf(c), c, msgs); else if (!isDMish(c) && D.servers[c.serverId]) { kit.onDelete(D.servers[c.serverId], c, msgs); builder.onDelete(D.servers[c.serverId], c, msgs); } },
    onBan: (s, uid, by, reason) => { kit.onBan(s, uid, by, reason); kit.onModAction(s, by, 'ban'); builder.onBan(s, uid, by, reason); },
    onKick: (s, uid, by) => { kit.onModAction(s, by, 'kick'); builder.onKick(s, uid, by); },
    onUnban: (s, uid, by) => { kit.onUnban(s, uid, by); builder.onUnban(s, uid, by); },
    onRoles: (s, uid, before, after, by) => { kit.onRoles(s, uid, before, after, by); builder.onRoles(s, uid, before, after, by); },
    onTimeout: (s, uid, by, minutes) => { kit.onTimeout(s, uid, by, minutes); builder.onTimeout(s, uid, by, minutes); },
    onChannel: (s, c, what) => { kit.onChannel(s, c, what); builder.onChannel(s, c, what); },
    onVoice: (s, uid, c, joined) => builder.onVoice(s, uid, c, joined),
  };
};
