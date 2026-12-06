// Keeping banned people out: when ReTidl bans an account, everything it was known from is blocked with it.
//   - its networks: every network it used lately (as fingerprints, see ipKey in index.js; addresses are never kept)
//   - its devices: a random device id the app keeps (localStorage + IndexedDB) and a cookie the server sets ("utd"),
//     both stored as keyed hashes. A banned device can't sign up, log in or connect, and an account that shows up
//     on a banned device is banned as ban evasion.
//   - its email: the same address (Gmail dots and +tags don't count) can't make a new account
//   - softer signs (the browser/phone fingerprint, the network's neighbourhood): not blocked, since many people share
//     them, but a new account that matches is listed in Admin Panel → Ban Evasion for a moderator to look at
// VPNs, proxies, Tor and hosting networks (servers) are blocked for everyone except staff and the accounts staff
// allow one by one: otherwise a network block is undone by turning on a VPN. The lists are public and refreshed daily:
// X4BNet lists_vpn (VPN and datacenter ranges) and the Tor Project's exit list.
//   D.devBans / D.fpBans / D.subBans / D.mailBans [key] = { userId, by, at, until }
//   users[id].seen = { nets: { key: time }, devs: {…}, fps: {…}, subs: {…} }   (the newest 40 of each)
//   D.evasion = [{ id, at, kind, action, userId, bannedId, blocked, dismissed }]   (the newest 1000)
const fs = require('fs');
const path = require('path');

const SOURCES = [
  ['vpn', 'https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/vpn/ipv4.txt'],
  ['vpn', 'https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/vpn/ipv6.txt'],
  ['hosting', 'https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/datacenter/ipv4.txt'],
  ['hosting', 'https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/datacenter/ipv6.txt'],
  ['tor', 'https://check.torproject.org/torbulkexitlist'],
];
// Who owns each address (iptoasn.com, free, updated daily): networks owned by hosting, cloud and VPN companies are
// where nearly every VPN runs, so they count as hosting too. Home and mobile internet providers never match.
const ASN_SOURCES = ['https://iptoasn.com/data/ip2asn-v4.tsv.gz', 'https://iptoasn.com/data/ip2asn-v6.tsv.gz'];
const HOSTING_AS = /hosting|host\b|hoster|server|cloud|data ?cent(er|re)|datacamp|colo(cation)?\b|vps|dedicated|vpn|proxy|m247|cdn77|ovh|hetzner|leaseweb|digitalocean|linode|akamai|vultr|choopa|contabo|amazon|aws|google|microsoft|azure|oracle|alibaba|tencent|zenlayer|gthost|clouvider|packethub|hostroyale|xtom|tzulo|performive|quadranet|psychz|sharktech|hostwinds|frantech|buyvm|ionos|scaleway|online s\.?a\.?s|netcup|hostinger|namecheap|godaddy|kamatera|hivelocity|servers\.com|datapacket|creanova|nforce|serverius|worldstream|stark industries|aeza|pq hosting|ucloud|fastly|cdn|hydra communications|tefincom|privatelayer|i3d|g-core|gcore|selectel|timeweb|beget|firstbyte|ihor|ipxo|cyberzone|incapsula|imperva|zscaler|cloudflare|nordvpn|expressvpn|surfshark|mullvad|proton|windscribe|ipvanish|purevpn|cyberghost|hide\.me|privado|astrill|tunnelbear|hotspot shield|pango|anchorfree|psiphon|lantern|ultrasurf/i;
// (never these, whatever their name says: the internet at home or on the phone)
const HOME_AS = /turk ?telekom|ttnet|turkcell|superonline|vodafone|turknet|millenicom|kablonet|d-smart|turksat|netspeed|telekom|telecom|mobile|wireless|broadband|cable|orange|t-mobile|verizon|comcast|at&t|charter|spectrum|deutsche|telefonica|tim\b|\bwind\b|fiber|bouygues|free sas|sfr/i;
// ranges the lists miss: Cloudflare WARP (a free VPN) — more can be added in accord.config.json → network.extraVpn
const EXTRA_VPN = ['104.28.0.0/16', '2606:4700:110::/48'];
const KEEP = 40;
const PERMANENT = 8.64e15;

// ---------------------------------------------------------------- addresses as numbers (IPv4: Number, IPv6: BigInt)
function v4(ip) {
  const p = ip.split('.');
  if (p.length !== 4) return null;
  let n = 0;
  for (const x of p) { const v = Number(x); if (!/^\d{1,3}$/.test(x) || v > 255) return null; n = n * 256 + v; }
  return n;
}
function v6(ip) {
  ip = ip.split('%')[0].toLowerCase();
  if (!ip.includes(':')) return null;
  if (ip.includes('.')) { const i = ip.lastIndexOf(':'); const n = v4(ip.slice(i + 1)); if (n === null) return null; ip = ip.slice(0, i + 1) + ((n >>> 16) & 0xffff).toString(16) + ':' + (n & 0xffff).toString(16); }
  const [a, b] = ip.split('::');
  const head = a ? a.split(':') : [], tail = b !== undefined ? (b ? b.split(':') : []) : [];
  const parts = b !== undefined ? [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail] : head;
  if (parts.length !== 8) return null;
  let n = 0n;
  for (const h of parts) { if (!/^[0-9a-f]{1,4}$/.test(h)) return null; n = (n << 16n) + BigInt(parseInt(h, 16)); }
  return n;
}
/** "1.2.3.0/24" or "2001:db8::/32" or a single address → [family, start, end] */
function range(line) {
  const [addr, bits] = line.trim().split('/');
  if (!addr) return null;
  if (addr.includes(':')) {
    const n = v6(addr); if (n === null) return null;
    const b = bits === undefined ? 128 : Number(bits); if (!(b >= 0 && b <= 128)) return null;
    const host = (1n << BigInt(128 - b)) - 1n;
    return [6, n & ~host, n | host];
  }
  const n = v4(addr); if (n === null) return null;
  const b = bits === undefined ? 32 : Number(bits); if (!(b >= 0 && b <= 32)) return null;
  const size = 2 ** (32 - b), start = Math.floor(n / size) * size;
  return [4, start, start + size - 1];
}
function merge(list) {
  list.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const out = [];
  for (const r of list) { const last = out[out.length - 1]; if (last && r[0] <= last[1] + (typeof r[0] === 'bigint' ? 1n : 1)) { if (r[1] > last[1]) last[1] = r[1]; } else out.push([r[0], r[1]]); }
  return out;
}
const inside = (list, n) => {
  let lo = 0, hi = list.length - 1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (n < list[mid][0]) hi = mid - 1; else if (n > list[mid][1]) lo = mid + 1; else return true; }
  return false;
};

module.exports = function guard({ D, store, dataDir, config = {}, hash, isStaff, isPrivateIp, pub: pubOf, fail, ban, log }) {
  // (staff see banned accounts as they are, not as the Deleted User everyone else sees)
  const pub = (id) => { const x = D.users[id]; return x ? { ...pubOf(id), id: x.id, username: x.username, displayName: x.displayName || null, avatar: x.avatar || null, avatarColor: x.avatarColor } : null; };
  D.devBans ||= {}; D.fpBans ||= {}; D.subBans ||= {}; D.mailBans ||= {}; D.evasion ||= [];
  const settings = () => ({ blockVpn: config.blockVpn !== false, blockHosting: config.blockHosting !== false, ...(D.settings.netguard || {}) });
  const CAP = (config.ipBanMaxDays || 365) * 86400e3;

  // ---------------------------------------------------------------- the VPN / hosting / Tor lists
  const CACHE = path.join(dataDir, 'netlists.json');
  let lists = { vpn: { 4: [], 6: [] }, hosting: { 4: [], 6: [] }, tor: { 4: [], 6: [] }, at: 0 };
  const toJSON = (l) => JSON.stringify(l, (k, v) => (typeof v === 'bigint' ? 'n' + v.toString(16) : v));
  const fromJSON = (s) => JSON.parse(s, (k, v) => (typeof v === 'string' && /^n[0-9a-f]+$/.test(v) ? BigInt('0x' + v.slice(1)) : v));
  try { lists = fromJSON(fs.readFileSync(CACHE, 'utf8')); } catch {}
  async function refresh() {
    const next = { vpn: { 4: [], 6: [] }, hosting: { 4: [], 6: [] }, tor: { 4: [], 6: [] }, at: Date.now() };
    let ok = 0;
    for (const [kind, url] of SOURCES) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
        if (!r.ok) continue;
        for (const line of (await r.text()).split('\n')) { const x = range(line); if (x) next[kind][x[0]].push([x[1], x[2]]); }
        ok++;
      } catch {}
    }
    if (!ok) return console.log('[guard] could not download the VPN lists (keeping the old ones)');
    for (const line of [...EXTRA_VPN, ...(Array.isArray(config.extraVpn) ? config.extraVpn : [])]) { const x = range(String(line)); if (x) next.vpn[x[0]].push([x[1], x[2]]); }
    // networks owned by hosting / cloud / VPN companies (by the owner's name)
    let asnRanges = 0;
    for (const url of ASN_SOURCES) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
        if (!r.ok) continue;
        const text = require('zlib').gunzipSync(Buffer.from(await r.arrayBuffer())).toString('utf8');
        for (const line of text.split('\n')) {
          const [a, b, asn, , name = ''] = line.split('\t');
          if (!asn || asn === '0' || !HOSTING_AS.test(name) || HOME_AS.test(name)) continue;
          const x = range(a), y = range(b);
          if (!x || !y || x[0] !== y[0]) continue;
          next.hosting[x[0]].push([x[1], y[2]]);
          asnRanges++;
        }
        ok++;
      } catch {}
    }
    next.asnRanges = asnRanges;
    for (const k of ['vpn', 'hosting', 'tor']) for (const f of [4, 6]) { if (!next[k][f].length && lists[k]?.[f]?.length) next[k][f] = lists[k][f]; next[k][f] = merge(next[k][f]); }
    lists = next;
    try { fs.writeFileSync(CACHE, toJSON(lists)); } catch {}
    console.log(`[guard] VPN lists: ${lists.vpn[4].length + lists.vpn[6].length} VPN, ${lists.hosting[4].length + lists.hosting[6].length} hosting (${lists.asnRanges || 0} from network owners), ${lists.tor[4].length + lists.tor[6].length} Tor ranges`);
  }
  if (Date.now() - (lists.at || 0) > 20 * 3600e3) setTimeout(refresh, 3000).unref?.();
  setInterval(refresh, 24 * 3600e3).unref();

  /** what kind of network this address is: 'tor' | 'vpn' | 'hosting' | null */
  function netKind(ip) {
    ip = String(ip || '').replace(/^::ffff:/, '').trim();
    if (!ip || isPrivateIp(ip)) return null;
    const f = ip.includes(':') ? 6 : 4, n = f === 6 ? v6(ip) : v4(ip);
    if (n === null) return null;
    for (const k of ['tor', 'vpn', 'hosting']) if (inside(lists[k]?.[f] || [], n)) return k;
    return null;
  }

  // ---------------------------------------------------------------- what a connection is known by
  const cookieOf = (headers) => (/(?:^|;\s*)utd=([a-f0-9]{32})/.exec(headers?.cookie || '') || [])[1] || null;
  /** the keys of a request or connection: devices (app id + cookie), fingerprint, the network's /24 (or /48) */
  function keysOf({ ip, headers, device, fp }) {
    const devs = [device, cookieOf(headers)].filter((d) => /^[a-f0-9]{32}$/.test(d || '')).map((d) => hash('d:' + d));
    ip = String(ip || '').replace(/^::ffff:/, '').trim();
    const sub = ip && !isPrivateIp(ip) ? (ip.includes(':') ? ip.toLowerCase().split(':').slice(0, 3).join(':') : ip.split('.').slice(0, 3).join('.')) : null;
    return { devs: [...new Set(devs)], fp: /^[a-f0-9]{16,64}$/.test(fp || '') ? hash('f:' + fp) : null, sub: sub ? hash('s:' + sub) : null };
  }
  const active = (b) => b && b.until > Date.now();
  for (const u of Object.values(D.users)) if (u.altOf && (u.seen || u.ipk)) { delete u.seen; delete u.ipk; store.touch(); }
  /** keep what an account was seen with (the newest 40 of each) */
  function remember(u, keys, ipk) {
    // (the founder's alt accounts (user.altOf) are never tied to a device, network or browser: they would show as
    // linked to the founder's own account, and banning one would block the founder's device and network)
    if (!u || u.bot || u.altOf) return;
    const seen = (u.seen ||= { nets: {}, devs: {}, fps: {}, subs: {} });
    const put = (m, k) => { if (!k) return; m[k] = Date.now(); const ks = Object.keys(m); if (ks.length > KEEP) for (const old of ks.sort((a, b) => m[a] - m[b]).slice(0, ks.length - KEEP)) delete m[old]; };
    put(seen.nets, ipk); keys.devs.forEach((d) => put(seen.devs, d)); put(seen.fps, keys.fp); put(seen.subs, keys.sub);
    store.touch();
  }
  /** the same inbox: lower case, no "+tag", and for Gmail no dots */
  function mailKey(email) {
    let [name, domain] = String(email || '').toLowerCase().trim().split('@');
    if (!name || !domain) return null;
    name = name.split('+')[0];
    if (domain === 'googlemail.com') domain = 'gmail.com';
    if (domain === 'gmail.com') name = name.replace(/\./g, '');
    return `${name}@${domain}`;
  }

  /**
   * Shut out completely (a plain 403 for every page, file, API call and connection): a blocked network, or a device of
   * an account banned for good. A temporary ban still gets the login screen, which says until when.
   * A device that a staff account uses is never shut out (so a moderator on a shared, blocked network still gets in).
   */
  const staffDevs = { at: 0, set: new Set(), nets: new Set() };
  // the networks (home internet…) ReTidl staff use are never blocked: someone banned who once used a moderator's wifi
  // would lock the moderator out of ReTidl (their banned devices stay blocked)
  const staffNets = () => new Set(Object.values(D.users).filter((u) => isStaff(u.id)).flatMap((u) => [...Object.keys(u.seen?.nets || {}), u.ipk]).filter(Boolean));
  function hardBlocked(ip, ipk, headers) {
    ip = String(ip || '').replace(/^::ffff:/, '').trim();
    if (!ip || isPrivateIp(ip)) return false;
    const dks = [cookieOf(headers), headers?.['x-device']].filter((d) => /^[a-f0-9]{32}$/.test(d || '')).map((d) => hash('d:' + d));
    if (Date.now() - staffDevs.at > 60e3) {
      staffDevs.set = new Set(Object.values(D.users).filter((u) => u.seen && isStaff(u.id)).flatMap((u) => Object.keys(u.seen.devs || {})));
      staffDevs.nets = staffNets();
      staffDevs.at = Date.now();
    }
    if (dks.some((d) => staffDevs.set.has(d))) return false;
    // (what is shown on the blocked page: a device, its own account's reason; a network, nothing about the account)
    const dev = dks.map((d) => D.devBans[d]).find((b) => active(b) && b.until >= PERMANENT - 86400e3);
    if (dev) return { kind: 'device', until: dev.until, reason: D.users[dev.userId]?.banReason || dev.reason || '', ref: 'D-' + String(dev.userId || '').slice(-8) };
    if (ipk && active(D.ipBans[ipk]) && !staffDevs.nets.has(ipk)) return { kind: 'network', until: D.ipBans[ipk].until, ref: 'N-' + ipk.slice(0, 8) };
    return false;
  }

  // ---------------------------------------------------------------- refused (the founder's own ban)
  // The founder alone can make the server refuse an account outright: every network and device it was known from get
  // nothing but what looks like the browser's own "refused to connect" page (ERR_CONNECTION_REFUSED), with no word of
  // ReTidl, a ban or support. It spreads: a refused device on a new network refuses that network too, and the other
  // way round. Staff networks and devices never match (the founder can't lock themself out).
  //   D.refused[userId] = { by, at, nets: [key], devs: [key] }
  D.refused ||= {};
  const refusedNets = new Map(), refusedDevs = new Map();
  const reindex = () => {
    refusedNets.clear(); refusedDevs.clear();
    for (const [id, r] of Object.entries(D.refused)) { (r.nets || []).forEach((k) => refusedNets.set(k, id)); (r.devs || []).forEach((k) => refusedDevs.set(k, id)); }
  };
  reindex();
  function refuseAdd(userId, by, extraNets = []) {
    const u = D.users[userId];
    if (!u || u.altOf) return { nets: 0, devs: 0 }; // (an alt: only the account itself, never the founder's device or network)
    const keepN = staffNets(), keepD = new Set(Object.values(D.users).filter((x) => isStaff(x.id)).flatMap((x) => Object.keys(x.seen?.devs || {})));
    const seen = u.seen || {};
    const nets = [...new Set([...Object.keys(seen.nets || {}), ...extraNets, u.ipk].filter((k) => k && !keepN.has(k)))];
    const devs = [...new Set(Object.keys(seen.devs || {}).filter((k) => !keepD.has(k)))];
    D.refused[userId] = { by, at: Date.now(), nets, devs };
    reindex();
    store.save();
    return { nets: nets.length, devs: devs.length };
  }
  function refuseRemove(userId) {
    if (!D.refused[userId]) return false;
    delete D.refused[userId];
    reindex();
    store.save();
    return true;
  }
  /** the refused account this request comes from (a network or device of it), or false */
  // Emergency off switch (over SSH, which never goes through Cloudflare): a file named "refuse-off" in the data folder
  // stops all refusing at once, checked every 5 seconds; delete it to turn refusing back on.
  const offFile = path.join(dataDir || '.', 'refuse-off');
  let offAt = 0, off = false;
  function refusedReq(ip, ipk, headers) {
    if (!refusedNets.size && !refusedDevs.size) return false;
    if (Date.now() - offAt > 5000) { offAt = Date.now(); off = fs.existsSync(offFile); }
    if (off) return false;
    ip = String(ip || '').replace(/^::ffff:/, '').trim();
    if (!ip || isPrivateIp(ip)) return false;
    const dks = [cookieOf(headers), headers?.['x-device']].filter((d) => /^[a-f0-9]{32}$/.test(d || '')).map((d) => hash('d:' + d));
    if (Date.now() - staffDevs.at > 60e3) {
      staffDevs.set = new Set(Object.values(D.users).filter((u) => u.seen && isStaff(u.id)).flatMap((u) => Object.keys(u.seen.devs || {})));
      staffDevs.nets = staffNets();
      staffDevs.at = Date.now();
    }
    if (dks.some((d) => staffDevs.set.has(d)) || (ipk && staffDevs.nets.has(ipk))) return false;
    const who = (ipk && refusedNets.get(ipk)) || dks.map((d) => refusedDevs.get(d)).find(Boolean);
    if (!who) return false;
    const r = D.refused[who];
    let grew = false;
    if (ipk && !refusedNets.has(ipk)) { r.nets.push(ipk); refusedNets.set(ipk, who); grew = true; }
    for (const d of dks) if (!refusedDevs.has(d)) { r.devs.push(d); refusedDevs.set(d, who); grew = true; }
    if (grew) store.touch();
    return who;
  }

  // ---------------------------------------------------------------- the log of evasion attempts
  function note(kind, action, userId, bannedId, blocked) {
    const last = D.evasion[D.evasion.length - 1];
    const same = D.evasion.slice(-30).find((e) => e.kind === kind && e.action === action && e.userId === userId && e.bannedId === bannedId && Date.now() - e.at < 10 * 60e3);
    if (same) { same.at = Date.now(); same.count = (same.count || 1) + 1; store.touch(); return; }
    D.evasion.push({ id: (last?.id || 0) + 1, at: Date.now(), kind, action, userId: userId || null, bannedId: bannedId || null, blocked: !!blocked });
    if (D.evasion.length > 1000) D.evasion.splice(0, D.evasion.length - 1000);
    store.touch();
  }

  /**
   * May this request / connection go on? Throws (or returns the reason, with `soft`) when it must stop:
   *   ctx = { ip, ipk, headers, device, fp, email, uid, action }   action: signup | login | connect | code | reset
   * An existing account found on a banned device is banned too (ban evasion). Softer matches are only noted.
   */
  // new accounts through one VPN network (in memory): at most VPN_SIGNUPS tries a day
  const vpnSignups = new Map();
  const VPN_SIGNUPS = config.vpnSignupsPerDay || 3;
  setInterval(() => { for (const [k, v] of vpnSignups) if (!v.some((x) => Date.now() - x < 86400e3)) vpnSignups.delete(k); }, 3600e3).unref?.();
  function check(ctx, { soft = false } = {}) {
    const u = ctx.uid && D.users[ctx.uid];
    const keys = keysOf(ctx);
    // (staff are never stopped; their devices are remembered so a blocked network never shuts them out: hardBlocked)
    if (u && isStaff(u.id)) { remember(u, keys, ctx.ipk); if (keys.devs.some((d) => !staffDevs.set.has(d))) staffDevs.at = 0; return null; }
    const stop = (kind, msg, bannedId) => { note(kind, ctx.action, ctx.uid, bannedId, true); if (soft) return { kind, msg }; fail(msg); };
    const s = settings();
    const vpnMsg = "ReTidl can't be used through a VPN, proxy or Tor. Turn it off and try again.";
    const nk = netKind(ctx.ip);
    // Cloudflare marks Tor as country "T1"; and a device whose clock is set to Turkey but connects from another
    // country is almost always on a VPN (people abroad have their phone's time zone change with them)
    const country = String(ctx.headers?.['cf-ipcountry'] || '').toUpperCase();
    const tor = nk === 'tor' || country === 'T1';
    const onVpn = !u?.vpnOk && ((nk && (nk !== 'hosting' ? s.blockVpn : s.blockHosting)) || (s.blockVpn && (country === 'T1' || (s.tzCheck !== false && ctx.tz === 'Europe/Istanbul' && country && !['TR', 'CY', 'XX'].includes(country)))));
    if (onVpn) {
      // strict (the old rule, a switch in Ban Evasion): nobody on a VPN
      if (s.strictVpn) return stop(tor ? 'tor' : 'vpn', vpnMsg, null);
      // otherwise a VPN is fine (in Turkey many keep one on all the time, for the apps that are banned there); only
      // new accounts are limited: none through Tor, and a few a day from one VPN network. Banned devices, networks
      // and emails are still stopped below, VPN or not.
      if (ctx.action === 'signup' && !ctx.uid) {
        if (tor) return stop('tor', vpnMsg, null);
        const k = ctx.ipk || ctx.ip;
        const list = (vpnSignups.get(k) || []).filter((x) => Date.now() - x < 86400e3);
        if (list.length >= VPN_SIGNUPS) return stop('vpn', 'Too many accounts were made through this VPN today. Turn it off and try again.', null);
        list.push(Date.now());
        vpnSignups.set(k, list);
      }
    }
    for (const d of keys.devs) {
      const b = D.devBans[d];
      if (!active(b) || b.userId === ctx.uid) continue;
      if (u) remember(u, keys, ctx.ipk);
      if (u && !(u.bannedUntil > Date.now()) && ban) ban(u.id, b.until, `Ban evasion: same device as @${D.users[b.userId]?.username || '?'}`, b.userId);
      return stop('device', 'This device is blocked from ReTidl.', b.userId);
    }
    const ib = ctx.ipk && D.ipBans[ctx.ipk];
    if (active(ib) && ib.userId !== ctx.uid) return stop('network', 'This network is blocked from ReTidl.', ib.userId);
    const mk = ctx.email && mailKey(ctx.email), mb = mk && D.mailBans[mk];
    if (active(mb) && mb.userId !== ctx.uid) return stop('email', 'This email address is blocked from ReTidl.', mb.userId);
    // softer signs: noted for the moderators
    const fb = keys.fp && D.fpBans[keys.fp], sb = keys.sub && D.subBans[keys.sub];
    if (u && !(u.bannedUntil > Date.now())) {
      // the app always says which device it is on: a connection that doesn't is a script (raids are run by them)
      if (ctx.action === 'connect' && !keys.devs.length) note('script', ctx.action, ctx.uid, null, false);
      if (active(fb) && active(sb) && fb.userId !== ctx.uid) note('fingerprint', ctx.action, ctx.uid, fb.userId, false);
      else if (active(sb) && sb.userId !== ctx.uid && ctx.action === 'signup') note('neighbourhood', ctx.action, ctx.uid, sb.userId, false);
    }
    if (u) remember(u, keys, ctx.ipk);
    return null;
  }

  // ---------------------------------------------------------------- banning and unbanning everything
  /** block every network, device, fingerprint and the email this account is known by. `except`: the moderator's own network */
  function banAll(userId, by, until, reason, except, extraNets = []) {
    const u = D.users[userId];
    if (!u || u.altOf) return { nets: 0, devs: 0 }; // (an alt: the ban is on the account only, never the founder's device, network or email)
    const seen = u.seen || {};
    const recent = (m) => Object.keys(m || {}).filter((k) => Date.now() - m[k] < 120 * 86400e3);
    const nets = new Set([...recent(seen.nets), ...extraNets, u.ipk].filter(Boolean));
    const ipUntil = Math.min(until, Date.now() + CAP);
    const entry = (u2) => ({ userId, by, at: Date.now(), until: u2, reason: reason || '' });
    let n = 0, d = 0;
    const keep = staffNets();
    for (const k of nets) { if (k === except || keep.has(k)) continue; D.ipBans[k] = entry(ipUntil); n++; }
    for (const k of Object.keys(seen.devs || {})) { D.devBans[k] = entry(until); d++; }
    for (const k of recent(seen.fps)) D.fpBans[k] = entry(Math.min(until, Date.now() + 180 * 86400e3));
    for (const k of recent(seen.subs)) D.subBans[k] = entry(Math.min(until, Date.now() + 90 * 86400e3));
    const mk = mailKey(u.email);
    if (mk) D.mailBans[mk] = entry(until);
    store.save();
    return { nets: n, devs: d };
  }
  function liftAll(userId) {
    let n = 0;
    for (const m of [D.ipBans, D.devBans, D.fpBans, D.subBans, D.mailBans]) for (const [k, b] of Object.entries(m)) if (b.userId === userId) { delete m[k]; n++; }
    if (n) store.save();
    return n;
  }
  /** other accounts that share a device, a network or a fingerprint with this one (strongest first) */
  function linksOf(userId) {
    const u = D.users[userId];
    const mine = u?.seen;
    if (!mine || u.altOf) return [];
    const out = [];
    for (const o of Object.values(D.users)) {
      if (o.id === userId || o.bot || !o.seen || o.altOf) continue;
      const shared = (m) => Object.keys(mine[m] || {}).filter((k) => o.seen[m]?.[k]).length;
      // (a fingerprint alone says little: every iPhone of a model, with the same language and time zone, has the same
      // one. It only counts next to the same network or neighbourhood)
      const devs = shared('devs'), nets = shared('nets'), fps = nets || shared('subs') ? shared('fps') : 0;
      if (!devs && !nets && !fps) continue;
      out.push({ user: pub(o.id), banned: !!(o.bannedUntil && o.bannedUntil > Date.now()), devs, nets, fps, score: devs * 100 + fps * 10 + nets });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 50);
  }

  // ---------------------------------------------------------------- Admin Panel → Ban Evasion
  function attach(socket, on, uid, can, mayLift, isFounder = () => false) {
    const need = (perm) => { if (!can(uid, perm)) fail("You don't have permission to do that."); };
    const brief = (id) => { const x = id && D.users[id]; return x ? { ...pub(id), banned: !!(x.bannedUntil && x.bannedUntil > Date.now()), createdAt: x.createdAt } : null; };
    on('admin:evasion', () => {
      need('ban');
      const s = settings();
      return {
        settings: s, canSettings: can(uid, 'ipBan'),
        lists: { vpn: lists.vpn[4].length + lists.vpn[6].length, hosting: lists.hosting[4].length + lists.hosting[6].length, tor: lists.tor[4].length + lists.tor[6].length, owners: lists.asnRanges || 0, at: lists.at || 0 },
        counts: { networks: Object.values(D.ipBans).filter(active).length, devices: Object.values(D.devBans).filter(active).length, emails: Object.values(D.mailBans).filter(active).length },
        log: D.evasion.slice(-300).reverse().map((e) => ({ ...e, user: brief(e.userId), banned: brief(e.bannedId) })),
        vpnOk: Object.values(D.users).filter((x) => x.vpnOk && !x.deleted).map((x) => pub(x.id)),
      };
    });
    on('admin:evasion:dismiss', (d) => {
      need('ban');
      const e = D.evasion.find((x) => x.id === Number(d.id));
      if (e) { e.dismissed = true; store.touch(); }
    });
    on('admin:evasion:settings', (d) => {
      need('ipBan');
      const cur = settings();
      D.settings.netguard = { blockVpn: 'blockVpn' in d ? !!d.blockVpn : cur.blockVpn, blockHosting: 'blockHosting' in d ? !!d.blockHosting : cur.blockHosting, strictVpn: 'strictVpn' in d ? !!d.strictVpn : !!cur.strictVpn };
      store.save();
      log?.(uid, 'netguard', 'settings', '', '', JSON.stringify(D.settings.netguard));
      return { settings: settings() };
    });
    on('admin:evasion:refresh', async () => { need('ipBan'); await refresh(); return { at: lists.at }; });
    on('admin:vpnok', (d) => {
      need('ipBan');
      const t = D.users[d.userId];
      if (!t) fail('User not found.');
      mayLift(uid, t.id);
      if (d.on) t.vpnOk = true; else delete t.vpnOk;
      store.save();
      log?.(uid, d.on ? 'vpn_allow' : 'vpn_disallow', 'user', t.id);
    });
    on('admin:links', (d) => { if (!can(uid, 'users') && !can(uid, 'ban')) need('users'); if (isFounder(String(d.userId || '')) && !isFounder(uid)) return { links: [], vpnOk: false }; return { links: linksOf(String(d.userId || '')), vpnOk: !!D.users[d.userId]?.vpnOk }; });
    on('admin:netcheck', (d) => { need('ipBan'); return { kind: netKind(String(d.ip || '')) }; });
  }

  // (network blocks made before this rule, on a network staff use: lifted)
  {
    const keep = staffNets();
    const lifted = Object.keys(D.ipBans || {}).filter((k) => keep.has(k));
    for (const k of lifted) { log?.(null, 'unban_net', 'network', k.slice(0, 8), 'A network ReTidl staff use', `was blocked for @${D.users[D.ipBans[k].userId]?.username || '?'}`); delete D.ipBans[k]; }
    if (lifted.length) { console.log(`[guard] lifted ${lifted.length} network block(s) on networks staff use`); store.save(); }
  }

  return { netKind, keysOf, check, remember, banAll, liftAll, linksOf, mailKey, attach, refresh, cookieOf, hardBlocked, refuseAdd, refuseRemove, refusedReq, PERMANENT };
};
