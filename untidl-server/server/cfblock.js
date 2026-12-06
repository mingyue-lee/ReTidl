// Refused (the founder's own ban, guard.js refusedReq) done by Cloudflare itself: the first time a refused network
// reaches the server, its address is added to the zone's IP Access Rules as "block", so from then on Cloudflare stops
// it before ReTidl is reached and shows its own error page (Access denied, error 1006). Until that rule exists, and
// when no key is set, the server just drops the connection (Cloudflare shows its own 502 page).
// accord.config.json:  { "firewall": { "accountId": "...", "apiToken": "..." } }
//   the token: Cloudflare → API Tokens → Create Token → Custom, Entire Account: App Security · Account Firewall Access
//   Rules · Edit (the account id is on any zone's Overview page, right column). A zone token works too: "zoneId"
//   instead of "accountId", with Zone · Firewall Services · Edit.
// Only the rule ids are kept (D.refused[userId].cf); the addresses stay with Cloudflare.
const API = 'https://api.cloudflare.com/client/v4';

module.exports = function cfblock({ D, store, cfg = {} }) {
  const account = process.env.CF_FIREWALL_ACCOUNT_ID || cfg.accountId;
  const zone = process.env.CF_FIREWALL_ZONE_ID || cfg.zoneId;
  const base = account ? `/accounts/${account}/firewall/access_rules/rules` : `/zones/${zone}/firewall/access_rules/rules`;
  const token = process.env.CF_FIREWALL_TOKEN || cfg.apiToken;
  const on = !!((account || zone) && token);
  const pending = new Set(); // (addresses being added right now: one rule each)
  const done = new Set(); // (added since the start)
  const call = async (method, url, body) => {
    const r = await fetch(API + url, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10000) });
    const j = await r.json().catch(() => ({}));
    if (!j.success && !(method === 'DELETE' && r.status === 404)) throw new Error((j.errors || []).map((e) => `${e.code} ${e.message}`).join('; ') || 'HTTP ' + r.status);
    return j.result;
  };
  /** block this address at Cloudflare for the refused account `userId` */
  function block(ip, userId) {
    ip = String(ip || '').replace(/^::ffff:/, '').trim();
    const r = D.refused[userId];
    if (!on || !ip || !r || pending.has(ip) || done.has(ip)) return;
    pending.add(ip);
    const v6 = ip.includes(':');
    const configuration = v6 ? { target: 'ip_range', value: ip.toLowerCase().split(':').slice(0, 4).join(':') + '::/64' } : { target: 'ip', value: ip };
    call('POST', base, { mode: 'block', configuration, notes: `ReTidl refused ${String(userId).slice(-8)}` })
      .then((x) => { done.add(ip); if (D.refused[userId]) { (D.refused[userId].cf ||= []).push(x.id); store.save(); } })
      .catch((e) => { if (/already exists|duplicate/i.test(e.message)) done.add(ip); else console.warn('[refuse] Cloudflare block failed:', e.message); })
      .finally(() => pending.delete(ip));
  }
  /** lift the Cloudflare blocks made for this account (before D.refused[userId] is removed) */
  async function lift(userId) {
    const ids = D.refused[userId]?.cf || [];
    let n = 0;
    for (const id of ids) { try { await call('DELETE', `${base}/${id}`); n++; } catch (e) { console.warn('[refuse] Cloudflare unblock failed:', e.message); } }
    done.clear(); // (an address may be refused again later)
    return n;
  }
  console.log(`[refuse] Cloudflare blocking: ${on ? 'on' : 'off (no firewall.accountId / firewall.apiToken: refused connections are dropped instead)'}`);
  return { on, block, lift };
};
