// How many people use ReTidl: accounts, and how many were active in the last day, week and month (DAU / WAU / MAU).
// "Active" = had ReTidl open (one of their logged-in sessions was seen) in that time, or wrote a message.
// Reads the saved data (data/core.json and the channels' message files); changes nothing.
//   npm run stats            (on the server: cd /home/untidl/app && sudo -u untidl npm run stats)
const fs = require('fs');
const path = require('path');

const DIR = process.env.ACCORD_DATA || path.join(__dirname, '..', 'data');
const D = JSON.parse(fs.readFileSync(path.join(DIR, 'core.json'), 'utf8'));
const now = Date.now();
const DAY = 864e5;
const real = (u) => u && !u.deleted && !u.bot;
const users = Object.values(D.users || {}).filter(real);

// when each person was last around: their sessions' "last seen"
const last = new Map();
for (const [tok, s] of Object.entries(D.sessions || {})) {
  const uid = D.tokens?.[tok];
  if (!uid || !real(D.users[uid])) continue;
  const t = s.lastSeen || s.createdAt || 0;
  if (t > (last.get(uid) || 0)) last.set(uid, t);
}
// and the messages they wrote in the last 30 days (also counts people who logged out since)
const msgDir = path.join(DIR, 'messages');
let files = 0;
if (fs.existsSync(msgDir)) {
  for (const f of fs.readdirSync(msgDir)) {
    if (!f.endsWith('.json')) continue;
    files++;
    let list;
    try { list = JSON.parse(fs.readFileSync(path.join(msgDir, f), 'utf8')); } catch { continue; }
    if (!Array.isArray(list)) list = list?.messages || [];
    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i];
      if (!m?.ts || now - m.ts > 30 * DAY) break;
      if (real(D.users[m.authorId]) && m.ts > (last.get(m.authorId) || 0)) last.set(m.authorId, m.ts);
    }
  }
}
const within = (days) => [...last.values()].filter((t) => now - t <= days * DAY).length;
const joined = (days) => users.filter((u) => now - (u.createdAt || 0) <= days * DAY).length;
const mau = within(30);
console.log(`
ReTidl — ${new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}
  Accounts (not deleted, not bots): ${users.length}
  Active today (DAU, 24 h):         ${within(1)}
  Active this week (WAU, 7 days):   ${within(7)}
  Active this month (MAU, 30 days): ${mau}  (${users.length ? Math.round((mau / users.length) * 100) : 0}% of accounts)
  New accounts: ${joined(1)} today, ${joined(7)} this week, ${joined(30)} this month
  (${files} chats looked through)
`);

// New accounts per day (Turkey time), the last 60 days, as a bar chart; and how many came with a friend's invite
// code (users[id].referredBy). Counts only.
const dayOf = (t) => new Date(t + 3 * 3600e3).toISOString().slice(0, 10);
const perDay = new Map();
for (let i = 59; i >= 0; i--) perDay.set(dayOf(now - i * DAY), { n: 0, ref: 0 });
for (const u of Object.values(D.users || {})) {
  if (u.bot || !u.createdAt || now - u.createdAt > 60 * DAY) continue; // (deleted ones counted too: they did sign up)
  const d = perDay.get(dayOf(u.createdAt));
  if (d) { d.n++; if (u.referredBy) d.ref++; }
}
const top = Math.max(1, ...[...perDay.values()].map((d) => d.n));
console.log('  New accounts per day (last 60 days; # = with a friend\'s invite code)');
for (const [day, d] of perDay) {
  const w = Math.round((d.n / top) * 40), r = Math.round((d.ref / top) * 40);
  console.log(`  ${day} ${new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short' })} ${String(d.n).padStart(4)} ${'#'.repeat(r)}${'='.repeat(Math.max(0, w - r))}`);
}
const wk = (from, to) => [...perDay.values()].slice(60 - to, 60 - from).reduce((a, d) => a + d.n, 0);
console.log(`\n  Last 7 days: ${wk(0, 7)}   the 7 before: ${wk(7, 14)}   4 weeks ago: ${wk(21, 28)}   8 weeks ago: ${wk(49, 56)}`);
