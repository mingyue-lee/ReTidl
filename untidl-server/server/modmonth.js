// "Best Mod of the Month": the founder picks one ReTidl moderator each month (Admin Panel → Mod of the Month). They
// wear a gold badge for that calendar month (Istanbul time); when the month ends it is gone until the next pick, and
// it can't go to the same person two months in a row: it passes to someone else.
//   D.modOfMonth = [{ month: 'YYYY-MM', userId, by, at, note }]   newest last (kept: the last 36)
const monthKey = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit' }).format(new Date(t));
const prevMonth = (m) => { const [y, mo] = m.split('-').map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`; };

module.exports = function modmonth({ D, store, fail, str, pub, safety, notify, onChange }) {
  D.modOfMonth ||= [];
  const pickOf = (m) => D.modOfMonth.find((x) => x.month === m) || null;
  /** this month's Best Mod (their user id), or null */
  const current = () => pickOf(monthKey())?.userId || null;

  // a new month: last month's badge goes (their profile is sent again without it)
  let shownMonth = monthKey();
  setInterval(() => {
    const m = monthKey();
    if (m === shownMonth) return;
    const old = pickOf(shownMonth)?.userId;
    shownMonth = m;
    if (old) onChange?.(old);
  }, 60e3).unref();

  function attach(socket, on, uid) {
    const founder = () => { if (!safety.isFounder(uid)) fail("You don't have permission to do that."); };
    on('admin:modmonth', () => {
      founder();
      const m = monthKey(), since = Date.now() - 30 * 86400e3;
      const actions = {};
      for (const e of D.modlog || []) if (e.at >= since && e.by) actions[e.by] = (actions[e.by] || 0) + 1;
      const last = pickOf(prevMonth(m))?.userId || null;
      const staff = Object.keys(D.users).filter((id) => safety.isStaff(id) && !D.users[id].deleted)
        .map((id) => ({ user: pub(id), actions: actions[id] || 0, wins: D.modOfMonth.filter((x) => x.userId === id).length, lastMonth: id === last }))
        .sort((a, b) => b.actions - a.actions);
      const cur = pickOf(m);
      return {
        month: m, staff,
        current: cur ? { user: pub(cur.userId), note: cur.note || '', at: cur.at } : null,
        history: D.modOfMonth.slice(-12).reverse().map((x) => ({ month: x.month, user: pub(x.userId), note: x.note || '' })).filter((x) => x.user),
      };
    });
    on('admin:modmonth:set', (d) => {
      founder();
      const t = D.users[d.userId];
      if (!t || t.deleted || !safety.isStaff(t.id)) fail('Pick someone from the ReTidl team.');
      const m = monthKey();
      if (pickOf(prevMonth(m))?.userId === t.id) fail('They were last month\'s Best Mod: this month it goes to someone else.');
      const old = pickOf(m);
      const entry = { month: m, userId: t.id, by: uid, at: Date.now(), note: str(d.note, 200) };
      if (old) Object.assign(old, entry); else D.modOfMonth.push(entry);
      if (D.modOfMonth.length > 36) D.modOfMonth.splice(0, D.modOfMonth.length - 36);
      store.save();
      safety.log(uid, 'mod_of_month', 'user', t.id, entry.note, m);
      if (old?.userId && old.userId !== t.id) onChange?.(old.userId);
      onChange?.(t.id);
      notify?.add(t.id, 'mod_of_month', null, {}, { text: entry.note });
      return { ok: true };
    });
  }
  return { attach, current };
};
