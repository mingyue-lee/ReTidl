// "Migrate server from Discord": copies a Discord server's structure into a new ReTidl server.
//
// How it works
//   1. In ReTidl the user picks "Migrate from Discord"; we give them a Discord link that adds our bot to a
//      server they choose (Discord only lets people with the right permissions there do that).
//   2. Discord sends them back to /discord/callback with a one-time code. Exchanging that code (with our
//      client secret) tells us for certain which Discord server they authorized: nobody can point us at
//      someone else's server.
//   3. The bot reads the server (name, icon, roles, categories, channels, channel rules) and we build the same
//      thing on ReTidl, owned by that user. Messages, members, emoji and bans are NOT copied.
//   4. If the user asked for it: the bot posts the "we moved" message (in the user's language, Turkish or
//      English) with the ReTidl invite link in every text channel and turns
//      off writing in every text channel on Discord. Then the bot leaves the Discord server.
//
// Configure in accord.config.json (Discord Developer Portal -> your application):
//   { "discord": { "clientId": "...", "clientSecret": "...", "botToken": "..." } }
// and add  https://untidl.com/discord/callback  under OAuth2 -> Redirects there.
// Without these the feature is off ("not set up yet").
const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'accord.config.json'), 'utf8')).discord || {}; } catch {}
const CLIENT_ID = process.env.DISCORD_CLIENT_ID || cfg.clientId || '';
const CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || cfg.clientSecret || '';
const BOT_TOKEN = process.env.DISCORD_BOT_TOKEN || cfg.botToken || '';
const API = (process.env.DISCORD_API || 'https://discord.com/api/v10').replace(/\/$/, ''); // (tests point this at a fake Discord)
const CDN = (process.env.DISCORD_CDN || 'https://cdn.discordapp.com').replace(/\/$/, '');
const AUTHORIZE = process.env.DISCORD_AUTHORIZE || 'https://discord.com/oauth2/authorize';
const SITE = (process.env.PUBLIC_URL || cfg.publicUrl || SITE_URL).replace(/\/$/, '');
const REDIRECT = SITE + '/discord/callback';
const enabled = () => !!(CLIENT_ID && CLIENT_SECRET && BOT_TOKEN);

// Discord permission bits (https://discord.com/developers/docs/topics/permissions)
const P = {
  CREATE_INSTANT_INVITE: 1n << 0n, KICK_MEMBERS: 1n << 1n, BAN_MEMBERS: 1n << 2n, ADMINISTRATOR: 1n << 3n,
  MANAGE_CHANNELS: 1n << 4n, MANAGE_GUILD: 1n << 5n, ADD_REACTIONS: 1n << 6n, VIEW_CHANNEL: 1n << 10n,
  SEND_MESSAGES: 1n << 11n, MANAGE_MESSAGES: 1n << 13n, ATTACH_FILES: 1n << 15n, CONNECT: 1n << 20n,
  MANAGE_ROLES: 1n << 28n, CREATE_PUBLIC_THREADS: 1n << 35n, CREATE_PRIVATE_THREADS: 1n << 36n,
  SEND_MESSAGES_IN_THREADS: 1n << 38n, MODERATE_MEMBERS: 1n << 40n,
};
// Discord permission -> ReTidl server permission
const SERVER_PERMS = [
  [P.ADMINISTRATOR, 'administrator'], [P.MANAGE_GUILD, 'manageServer'], [P.MANAGE_CHANNELS, 'manageChannels'],
  [P.MANAGE_ROLES, 'manageRoles'], [P.MANAGE_MESSAGES, 'manageMessages'], [P.KICK_MEMBERS, 'kickMembers'],
  [P.MODERATE_MEMBERS, 'muteMembers'], [P.BAN_MEMBERS, 'banMembers'], [P.CREATE_INSTANT_INVITE, 'createInvite'],
  [P.SEND_MESSAGES, 'sendMessages'], [P.ATTACH_FILES, 'attachFiles'], [P.ADD_REACTIONS, 'addReactions'], [P.CONNECT, 'connectVoice'],
];
// ... and the ones a channel rule can change
const CHANNEL_PERMS = [
  [P.VIEW_CHANNEL, 'viewChannel'], [P.SEND_MESSAGES, 'sendMessages'], [P.ATTACH_FILES, 'attachFiles'],
  [P.ADD_REACTIONS, 'addReactions'], [P.CONNECT, 'connectVoice'],
];
const big = (v) => { try { return BigInt(v || 0); } catch { return 0n; } };
const mapPerms = (bits, table) => table.filter(([bit]) => (big(bits) & bit) === bit).map(([, name]) => name);
const WRITE_BITS = P.SEND_MESSAGES | P.SEND_MESSAGES_IN_THREADS | P.CREATE_PUBLIC_THREADS | P.CREATE_PRIVATE_THREADS;

// Discord channel types
const T = { TEXT: 0, VOICE: 2, CATEGORY: 4, NEWS: 5, STAGE: 13, FORUM: 15, MEDIA: 16 };
const KIND = { [T.TEXT]: 'text', [T.NEWS]: 'text', [T.VOICE]: 'voice', [T.STAGE]: 'voice', [T.FORUM]: 'forum', [T.MEDIA]: 'forum' };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- reaching Discord
// Some networks answer "discord.com" with a block page (the ISP's DNS lies) and reset connections to it.
// So: ask a DNS-over-HTTPS resolver for the real address, connect to that address ourselves, and try again
// a few times when the connection is cut. On a normal network the first try simply works.
const https = require('https');
const http = require('http');
const dnsCache = new Map(); // host -> { ips, at }
const FALLBACK_IPS = { 'discord.com': ['162.159.138.232', '162.159.128.233', '162.159.137.232', '162.159.136.232', '162.159.135.232'] };
async function resolveHost(host) {
  const hit = dnsCache.get(host);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.ips;
  for (const doh of ['https://cloudflare-dns.com/dns-query', 'https://dns.google/resolve']) {
    try {
      const r = await fetch(`${doh}?name=${host}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(5000) });
      const ips = ((await r.json()).Answer || []).filter((a) => a.type === 1).map((a) => a.data);
      if (ips.length) { dnsCache.set(host, { ips, at: Date.now() }); return ips; }
    } catch {}
  }
  return FALLBACK_IPS[host] || [];
}
/** fetch()-like, for Discord's hosts: { status, ok, json(), buffer() }. */
async function dfetch(url, { method = 'GET', headers = {}, body, timeout = 15000 } = {}) {
  const u = new URL(url);
  const plain = u.protocol === 'http:'; // (tests: a fake Discord on localhost)
  const ips = plain ? [u.hostname] : await resolveHost(u.hostname);
  let lastErr = new Error('no address for ' + u.hostname);
  for (let attempt = 0; attempt < 8; attempt++) {
    const ip = ips.length ? ips[attempt % ips.length] : u.hostname;
    try {
      return await new Promise((resolve, reject) => {
        const data = body == null ? null : Buffer.from(String(body));
        const req = (plain ? http : https).request({
          host: ip, port: u.port || (plain ? 80 : 443), servername: plain ? undefined : u.hostname, path: u.pathname + u.search, method, timeout,
          headers: { Host: u.host, 'User-Agent': `ReTidl (${SITE_URL}, 1.0)`, ...headers, ...(data ? { 'Content-Length': data.length } : {}) },
        }, (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c)).on('end', () => {
            const buf = Buffer.concat(chunks);
            resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, buffer: () => buf, json: () => { try { return JSON.parse(buf.toString('utf8')); } catch { return null; } } });
          }).on('error', reject);
        });
        req.on('timeout', () => req.destroy(new Error('timeout')));
        req.on('error', reject);
        if (data) req.write(data);
        req.end();
      });
    } catch (e) {
      lastErr = e; // reset / timeout: try the next address
      await wait(300 + attempt * 200);
    }
  }
  throw new Error(`can't reach ${u.hostname}: ${lastErr.code || lastErr.message}`);
}

/** One Discord API call as the bot (waits and retries when Discord says "slow down"). */
async function api(method, url, body) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await dfetch(API + url, {
      method,
      headers: { Authorization: 'Bot ' + BOT_TOKEN, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 429) {
      const j = r.json() || {};
      await wait(Math.min(10000, (Number(j.retry_after) || 1) * 1000 + 100));
      continue;
    }
    if (r.status === 204) return null;
    const j = r.json();
    if (!r.ok) throw new Error(`Discord ${method} ${url}: ${r.status} ${j?.message || ''}`);
    return j;
  }
  throw new Error(`Discord ${method} ${url}: rate limited`);
}

module.exports = function discord({ D, store, fail, str, R, imageData, channelName, emitServer, inviteCode, broadcastUser, toUsers, safety }) {
  const pending = new Map(); // state -> { uid, lock, at }   (15 minutes, one use)
  const started = new Map(); // uid -> [timestamps]            (at most 5 migrations an hour per person)
  const TTL = 15 * 60 * 1000;
  setInterval(() => { const now = Date.now(); for (const [k, v] of pending) if (now - v.at > TTL) pending.delete(k); }, 60000).unref();

  function attach(socket, on, uid) {
    on('discord:available', () => ({ available: enabled() }));
    on('discord:start', (d) => {
      if (!enabled()) fail("Moving a server from Discord isn't set up on ReTidl yet.");
      safety.checkNotMuted(uid);
      const recent = (started.get(uid) || []).filter((t) => Date.now() - t < 3600e3);
      if (recent.length >= 5) fail("You've started a lot of migrations. Try again in an hour.");
      started.set(uid, [...recent, Date.now()]);
      const state = crypto.randomBytes(24).toString('hex');
      pending.set(state, { uid, lock: d.lock !== false, lang: d.lang === 'tr' ? 'tr' : 'en', at: Date.now() });
      const q = new URLSearchParams({
        client_id: CLIENT_ID, scope: 'bot identify', permissions: '8', // Administrator: needed to see private channels and change every channel's rules
        response_type: 'code', redirect_uri: REDIRECT, state,
      });
      return { url: `${AUTHORIZE}?${q}` };
    });
  }

  // ---------------------------------------------------------------- copy Discord -> ReTidl
  async function fetchIcon(guild, uid) {
    if (!guild.icon) return null;
    try {
      const r = await dfetch(`${CDN}/icons/${guild.id}/${guild.icon}.png?size=256`, { timeout: 10000 });
      if (!r.ok) return null;
      const buf = r.buffer();
      return imageData('data:image/png;base64,' + buf.toString('base64'), 400 * 1024, uid);
    } catch {
      return null; // no icon is fine
    }
  }

  async function copyGuild(guildId, uid) {
    const guild = await api('GET', `/guilds/${guildId}`);
    const channels = (await api('GET', `/guilds/${guildId}/channels`)) || [];
    const byPos = (a, b) => (a.position ?? 0) - (b.position ?? 0) || (big(a.id) < big(b.id) ? -1 : 1);

    const s = {
      id: store.id(), name: str(guild.name, 100) || 'Discord server', icon: await fetchIcon(guild, uid), ownerId: uid, members: [uid],
      categories: [], channels: [], createdAt: Date.now(), migratedFrom: { discord: guild.id, at: Date.now() },
    };
    R.ensure(s);

    // roles: highest first; the bot's own and other apps' roles ("managed") are left out
    const roleMap = new Map(); // discord role id -> ReTidl role id ('everyone' for @everyone)
    roleMap.set(guild.id, 'everyone');
    const everyone = (guild.roles || []).find((r) => r.id === guild.id);
    if (everyone) s.everyonePerms = mapPerms(everyone.permissions, SERVER_PERMS).filter((p) => p !== 'administrator');
    const roles = (guild.roles || []).filter((r) => r.id !== guild.id && !r.managed).sort((a, b) => (b.position ?? 0) - (a.position ?? 0)).slice(0, 50);
    for (const r of roles) {
      const role = { id: store.id(), name: str(r.name, 50) || 'role', color: r.color ? '#' + Number(r.color).toString(16).padStart(6, '0') : null, perms: mapPerms(r.permissions, SERVER_PERMS) };
      s.roles.push(role);
      roleMap.set(r.id, role.id);
    }

    // categories, then channels in Discord's order (text before voice inside a category, like Discord shows them)
    const catMap = new Map();
    for (const c of channels.filter((c) => c.type === T.CATEGORY).sort(byPos)) {
      const cat = { id: store.id(), name: str(c.name, 100) || 'Category' };
      s.categories.push(cat);
      catMap.set(c.id, cat.id);
    }
    const skipped = { nsfw: 0, other: 0 };
    const kindRank = (c) => (KIND[c.type] === 'voice' ? 1 : 0);
    const catRank = (c) => (c.parent_id ? 1 + channels.filter((x) => x.type === T.CATEGORY).sort(byPos).findIndex((x) => x.id === c.parent_id) : 0);
    const list = channels.filter((c) => c.type !== T.CATEGORY).sort((a, b) => catRank(a) - catRank(b) || kindRank(a) - kindRank(b) || byPos(a, b));
    let firstText = null;
    for (const c of list) {
      const type = KIND[c.type];
      if (!type) { skipped.other++; continue; }
      if (c.nsfw) { skipped.nsfw++; continue; } // ReTidl doesn't allow NSFW content at all
      let name;
      try { name = channelName(c.name, type); } catch { name = type === 'voice' ? 'Voice' : 'channel'; }
      const ch = { id: store.id(), type, serverId: s.id, name, topic: type === 'voice' ? undefined : str(c.topic, 1024), categoryId: catMap.get(c.parent_id) || null, createdAt: Date.now() };
      if (type !== 'voice') ch.lastMessageId = null;
      // channel rules: only role rules can be copied (members don't exist on ReTidl yet)
      const ov = {};
      for (const o of c.permission_overwrites || []) {
        if (o.type !== 0 && o.type !== 'role') continue;
        const key = roleMap.get(o.id);
        if (!key) continue;
        ov[key] = { allow: mapPerms(o.allow, CHANNEL_PERMS), deny: mapPerms(o.deny, CHANNEL_PERMS) };
      }
      const clean = R.cleanOverrides(s, ov);
      if (Object.keys(clean).length) ch.overrides = clean;
      D.channels[ch.id] = ch;
      s.channels.push(ch.id);
      if (type === 'text' && !firstText) firstText = ch.id;
    }
    if (!s.categories.length && !s.channels.length) {
      // an empty Discord server: give it the usual starting channels
      s.categories.push({ id: store.id(), name: 'Text Channels' }, { id: store.id(), name: 'Voice Channels' });
    }
    if (!firstText) {
      const ch = { id: store.id(), type: 'text', serverId: s.id, name: 'general', topic: '', categoryId: s.categories[0]?.id || null, createdAt: Date.now(), lastMessageId: null };
      D.channels[ch.id] = ch;
      s.channels.unshift(ch.id);
      firstText = ch.id;
    }
    D.servers[s.id] = s;
    store.save();
    emitServer(s);
    broadcastUser(uid);
    return { s, guild, channels, firstText, skipped, stats: { roles: s.roles.length, categories: s.categories.length, channels: s.channels.length } };
  }

  // ---------------------------------------------------------------- on Discord: announce, close writing, leave
  async function announceAndLock(guild, channels, invite, lang) {
    // the announcement goes into every text channel, top to bottom, so nobody misses it
    const content = lang === 'tr'
      ? `Bu sunucu ReTidl'a taşındı. Hemen ReTidl'a geç ve bu linkle sunucuya katıl: ${invite}`
      : `This server has migrated to ReTidl. Switch to ReTidl now and join the server using this link: ${invite}`;
    const texts = channels.filter((c) => c.type === T.TEXT || c.type === T.NEWS).sort((x, y) => (x.position ?? 0) - (y.position ?? 0));
    for (const c of texts) {
      await api('POST', `/channels/${c.id}/messages`, { content, allowed_mentions: { parse: [] } }).catch((e) => console.warn('[discord]', e.message));
      await wait(300);
    }
    // close writing: @everyone can't send any more, and no role rule gives it back
    for (const c of channels.filter((c) => [T.TEXT, T.NEWS, T.FORUM, T.MEDIA, T.VOICE, T.STAGE].includes(c.type))) {
      const rules = (c.permission_overwrites || []).filter((o) => o.type === 0 || o.type === 'role');
      const everyone = rules.find((o) => o.id === guild.id) || { id: guild.id, allow: '0', deny: '0' };
      const todo = [everyone, ...rules.filter((o) => o.id !== guild.id && (big(o.allow) & WRITE_BITS) !== 0n)];
      for (const o of todo) {
        const allow = big(o.allow) & ~WRITE_BITS;
        const deny = o.id === guild.id ? big(o.deny) | WRITE_BITS : big(o.deny);
        await api('PUT', `/channels/${c.id}/permissions/${o.id}`, { type: 0, allow: allow.toString(), deny: deny.toString() }).catch((e) => console.warn('[discord]', e.message));
        await wait(250);
      }
    }
  }

  // ---------------------------------------------------------------- the page Discord sends people back to
  const page = (title, text, ok, lang = 'en') => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${title} · ReTidl</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0c0a14;color:#dbdee1;font:16px/1.5 system-ui,sans-serif}
.box{max-width:440px;margin:24px;padding:32px;border-radius:14px;background:#2b2d31;text-align:center}h1{margin:0 0 10px;font-size:22px;color:#fff}
p{margin:0 0 20px;color:#b5bac1}a{display:inline-block;padding:11px 22px;border-radius:8px;background:#8b5cf6;color:#111;font-weight:700;text-decoration:none}
.ic{font-size:44px;margin-bottom:8px}</style></head><body><div class="box"><div class="ic">${ok ? '✅' : '⚠️'}</div><h1>${title}</h1><p>${text}</p><a href="/app">${lang === 'tr' ? "ReTidl'ı Aç" : 'Open ReTidl'}</a></div></body></html>`;

  function routes(app) {
    app.get('/discord/callback', async (req, res) => {
      res.set('Cache-Control', 'no-store');
      const state = typeof req.query.state === 'string' ? req.query.state : '';
      const job = pending.get(state);
      pending.delete(state); // one use
      if (!job || Date.now() - job.at > TTL) return res.status(400).send(page('This link has expired', 'Start again from ReTidl: Add a Server → Migrate server from Discord.', false));
      const tr = job.lang === 'tr';
      const tell = (data) => toUsers([job.uid], 'discord:done', data);
      if (req.query.error || typeof req.query.code !== 'string') {
        tell({ error: 'cancelled' });
        return res.send(tr
          ? page('Hiçbir şey değiştirilmedi', "Discord'da iptal ettin, bu yüzden hiçbir şeyi kopyalamadık ya da değiştirmedik.", false, 'tr')
          : page('Nothing was changed', "You cancelled on Discord, so we didn't copy or change anything.", false));
      }
      try {
        // which server did they really authorize? Discord tells us when we exchange the code with our secret
        const r = await dfetch(API + '/oauth2/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: 'authorization_code', code: req.query.code, redirect_uri: REDIRECT }).toString(),
        });
        const tok = r.json();
        const guildId = tok?.guild?.id;
        if (!r.ok || !guildId) throw new Error('Discord did not confirm a server (' + r.status + ')');
        if (!D.users[job.uid] || D.users[job.uid].deleted) throw new Error('account gone');

        const { s, guild, channels, firstText, skipped, stats } = await copyGuild(guildId, job.uid);
        const invite = `${SITE}/invite/${inviteCode(s.id, job.uid)}`;
        tell({ serverId: s.id, channelId: firstText, invite, locked: job.lock, skipped, ...stats });
        const gname = String(guild.name).replace(/[<>&"]/g, '');
        res.send(tr
          ? page("Sunucun ReTidl'da", `"${gname}" kopyalandı: ${stats.categories} kategori, ${stats.channels} kanal ve ${stats.roles} rol.${job.lock ? " Duyuru Discord'a gönderiliyor ve oradaki yazma kapatılıyor." : ''} Bu sekmeyi kapatabilirsin.`, true, 'tr')
          : page('Your server is on ReTidl', `"${gname}" was copied: ${stats.categories} categories, ${stats.channels} channels and ${stats.roles} roles.${job.lock ? ' The announcement is being posted on Discord and writing there is being turned off.' : ''} You can close this tab.`, true));

        // slow part (Discord limits how fast we may change channels): after answering the browser
        (async () => {
          try { if (job.lock) await announceAndLock(guild, channels, invite, job.lang); } catch (e) { console.warn('[discord] lock failed:', e.message); }
          await api('DELETE', `/users/@me/guilds/${guildId}`).catch(() => {}); // the bot doesn't stay in their server
        })();
      } catch (e) {
        console.error('[discord] migration failed:', e.message);
        tell({ error: 'failed' });
        res.status(502).send(tr
          ? page('Olmadı', "Sunucuyu Discord'dan okuyamadık. Orada hiçbir şey değiştirilmedi. Lütfen bir dakika sonra tekrar dene.", false, 'tr')
          : page("That didn't work", "We couldn't read the server from Discord. Nothing was changed there. Please try again in a minute.", false));
      }
    });
  }

  /** For checking the setup: asks Discord who the bot is and whether our redirect is registered. */
  async function selfCheck() {
    const me = await api('GET', '/users/@me');
    const app = await api('GET', '/oauth2/applications/@me');
    return { bot: me.username, botId: me.id, clientIdMatches: me.id === String(CLIENT_ID), publicBot: app.bot_public, redirectRegistered: (app.redirect_uris || []).includes(REDIRECT), redirect: REDIRECT };
  }

  return { attach, routes, enabled, selfCheck };
};

// the fetch that gets around hosts whose address does not resolve here (also used for the film database)
module.exports.dfetch = dfetch;
