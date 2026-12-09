const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)
const crypto = require('crypto');
// Trust & safety: account deactivation/deletion, reports, support tickets and the admin tools.
//
// Data (core.json):
//   D.tickets  { id: { id, number, kind: 'report'|'support', category, status, reporterId, subject,
//                      target, messages: [{ id, authorId, staff, text, at, files? }], createdAt, updatedAt,
//                      userUnread, staffUnread, guest?: { email, username, school, className, lang } } }
//              guest = sent from the website support page without an account (replies go out by email)
//   D.modlog   [{ at, by, action, targetType, targetId, reason, detail }]
//   user flags: deactivated, deleteAt, deleted, bannedUntil, banReason, mutedUntil, muteReason,
//               notices [{ id, kind, reason, at, ack }], staff
//
// Staff = the first account (founder) plus anyone the founder marks as staff.

const DAY = 86400e3;
const PERMANENT = 8.64e15; // max JS date
const REPORT_CATEGORIES = ['child', 'spam', 'harassment', 'hate', 'sexual', 'violence', 'selfharm', 'impersonation', 'illegal', 'inappropriate', 'other'];
const SUPPORT_CATEGORIES = ['account', 'bug', 'appeal', 'feedback', 'ambassador', 'verification', 'other']; // (verification: a blue tick request from ReTidl Studio)
const USER_FIELDS = ['profile', 'name', 'avatar', 'banner', 'bio', 'friendtidl'];

module.exports = function safety(ctx) {
  const { D, store, io, fail, str, pub, broadcastUser, toUsers, endSession, checkPassword, leaveVoice, removeMember,
    deleteServerData, deleteMessages, findMessage, canAccess, isDMish, joinOrder, setRel, rels, R } = ctx;
  const e2eOpen = (m, key) => ctx.e2eOpen?.(m, key) ?? null; // (reported encrypted messages: server/e2ee.js)

  D.tickets ||= {};
  // we don't keep IPs (Privacy Policy): clear them from website tickets saved before this rule
  const withIp = Object.values(D.tickets).filter((t) => t.guest?.ip);
  for (const t of withIp) delete t.guest.ip;
  if (withIp.length) store.save();
  // DMs shared with a report of a profile: D.dmShares[ticketId] = { reporterId, userId, at, messages } (a copy of the
  // last ones, made when the report is sent). Kept apart from the ticket: only the founder ever gets them.
  D.dmShares ||= {};
  D.modlog ||= [];
  for (const l of D.modlog) l.id ||= store.id(); // entries from before log ids existed
  D.settings ||= {};

  // ------------------------------------------------------------------ status helpers
  const isFounder = (uid) => joinOrder.get(uid) === 0;
  // Only the founder's own account (@ege) may remove audit log entries.
  const canClearLogs = (uid) => isFounder(uid) && !D.users[uid].deleted;
  const isStaff = (uid) => !!D.users[uid] && !D.users[uid].deleted && (isFounder(uid) || !!D.users[uid].staff);
  // What a staff member may do. The founder has everything. For everyone else the founder ticks these one by one
  // (Admin Panel → the person's page). Staff from before this list existed have no list saved and keep everything.
  // 'badge' is not something they can do: it shows the "ReTidl Moderator" badge on their profile
  const STAFF_PERMS = ['badge', 'stats', 'tickets', 'users', 'emails', 'warn', 'mute', 'ban', 'ipBan', 'reset', 'cosmetics', 'deleteUser', 'verify', 'ambassadors',
    'servers', 'deleteServer', 'vanity', 'messages', 'deleteMessages', 'log', 'announcements', 'awards', 'contests', 'frames', 'tournaments', 'clips', 'subs', 'tutorials'];
  // what they were given (the founder's ticks), whether or not they may use it right now
  const givenPerms = (uid) => {
    if (!isStaff(uid)) return [];
    const list = D.users[uid].staffPerms;
    return isFounder(uid) || !Array.isArray(list) ? STAFF_PERMS : list.filter((x) => STAFF_PERMS.includes(x));
  };
  // an admin who hasn't passed the admin test yet (server/admintest.js) can use none of it
  let testPending = () => false;
  const staffPerms = (uid) => (testPending(uid) ? [] : givenPerms(uid));
  const can = (uid, perm) => staffPerms(uid).includes(perm);
  // once: everyone already on staff keeps the badge they had before it became something to tick
  if (!D.modBadgePerm) {
    for (const u of Object.values(D.users)) if (u.staff && Array.isArray(u.staffPerms) && !u.staffPerms.includes('badge')) u.staffPerms.unshift('badge');
    D.modBadgePerm = true;
    store.save();
  }
  const staffIds = (perm) => Object.keys(D.users).filter((id) => (perm ? can(id, perm) : isStaff(id)));
  const bannedInfo = (u) => (u && u.bannedUntil && u.bannedUntil > Date.now() ? { until: u.bannedUntil >= PERMANENT ? null : u.bannedUntil, reason: u.banReason || '' } : null);
  const mutedInfo = (u) => (u && u.mutedUntil && u.mutedUntil > Date.now() ? { until: u.mutedUntil, reason: u.muteReason || '' } : null);
  function checkNotMuted(uid) {
    const m = mutedInfo(D.users[uid]);
    if (m) {
      const e = new Error('You are muted and cannot do that right now.');
      e.expose = true;
      throw e;
    }
  }

  /**
   * The reason of a ban, mute or lock: required, and a real one. The person punished sees it and other staff rely on
   * it, so spaces, a couple of letters, one key held down, a keyboard mash ("asdfgh") or a placeholder ("test", "x",
   * "ban", ".") are turned away. Returns the cleaned text.
   */
  const NOT_REASONS = new Set(['test', 'testt', 'deneme', 'asd', 'asdf', 'qwe', 'qwerty', 'x', 'xx', 'xxx', 'a', 'aa', 'ban', 'banned', 'yasak', 'mute', 'reason', 'neden', 'sebep', 'yok', 'none', 'no', 'idk', 'bilmem', 'bilmiyorum', 'lol', 'ok', 'tamam', 'sus', 'bye', 'gg', 'nothing', 'hiç', 'hic', 'random', 'rastgele', 'just because', 'öylesine', 'oylesine', 'çünkü', 'cunku', 'because']);
  // (4 or more keys in a row on a keyboard, either way: "qwer", "asdf", "lkjh", "zxcv")
  const ROWS = ['qwertyuiopğü', 'asdfghjklşi', 'zxcvbnmöç'];
  const mashed = (low) => { for (const r of ROWS) for (const row of [r, [...r].reverse().join('')]) for (let i = 0; i + 4 <= row.length; i++) if (low.includes(row.slice(i, i + 4))) return true; return false; };
  function realReason(v, max = 500) {
    const text = String(v ?? '').replace(/[\u200B-\u200D\uFEFF\u3164\u2800]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
    const letters = text.match(/\p{L}/gu) || [];
    const low = letters.join('').toLocaleLowerCase('tr');
    const plain = text.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N} ]/gu, '').trim();
    const counts = {};
    for (const c of low) counts[c] = (counts[c] || 0) + 1;
    const top = Math.max(0, ...Object.values(counts));
    const vowels = (low.match(/[aeıioöuüâîûéè]/g) || []).length;
    const ok = text.length >= 8 && letters.length >= 6 && Object.keys(counts).length >= 4 && top / letters.length <= 0.45
      && vowels / letters.length >= 0.18 && !/\p{L}{26,}/u.test(text) && !NOT_REASONS.has(plain) && !mashed(low);
    if (!ok) fail('Write a real reason (a few words about what they did). The person sees it, and other staff rely on it.');
    return text;
  }
  function log(by, action, targetType, targetId, reason = '', detail = '') {
    D.modlog.push({ id: store.id(), at: Date.now(), by, action, targetType, targetId, reason, detail });
    if (D.modlog.length > 2000) D.modlog.splice(0, D.modlog.length - 2000);
    store.save();
  }
  function notify(uid, kind, reason, extra = {}) {
    const u = D.users[uid];
    if (!u) return;
    // the same message again before the first was read (a double click, the same warning twice): shown once
    const same = (u.notices || []).find((x) => !x.ack && x.kind === kind && x.reason === (reason || ''));
    if (same) {
      Object.assign(same, { at: Date.now(), ...extra });
      store.save();
      io.to('user:' + uid).emit('notice', same);
      broadcastUser(uid);
      return;
    }
    const n = { id: store.id(), kind, reason: reason || '', at: Date.now(), ack: false, ...extra };
    (u.notices ||= []).push(n);
    if (u.notices.length > 50) u.notices.splice(0, u.notices.length - 50);
    store.save();
    io.to('user:' + uid).emit('notice', n);
    broadcastUser(uid);
  }
  // staff views show the real account, even when it is deactivated (public profiles are hidden then)
  const rawUser = (id) => {
    const u = D.users[id];
    return u ? { id: u.id, username: u.username, displayName: u.displayName || null, avatar: u.avatar || null, avatarColor: u.avatarColor } : null;
  };
  const endAllSessions = (uid) => { for (const t of Object.keys(D.tokens)) if (D.tokens[t] === uid) endSession(t); };
  /**
   * ban an account until `until`: logged out everywhere, out of voice. A ban with an end only hides what they made until
   * it ends (server/index.js hideBanned; a banned account shows as deleted); a permanent one wipes it. Returns how many
   * messages were deleted. u.banSnap: the name and picture they had, for the ban's link (ban:card), as a wipe clears them.
   */
  function banUser(targetId, by, until, reason) {
    if (until >= PERMANENT) ctx.hooks?.userBanned?.(targetId); // (a tier goes with a permanent ban only: a ban with an end keeps it)
    const u = D.users[targetId];
    if (!u) return 0;
    u.bannedUntil = until;
    u.banReason = reason || '';
    u.banSnap = { name: u.displayName || u.username, avatar: u.avatar || null, avatarColor: u.avatarColor };
    // a banned account loses the Early Supporter badge for good, and the next person in line gets the spot
    if (!u.noEarly) { u.noEarly = true; ctx.earlyChanged?.(); }
    store.save();
    io.to('user:' + u.id).emit('banned', bannedInfo(u));
    if (voiceOf(u.id)) leaveVoice(u.id);
    endAllSessions(u.id);
    const wiped = until >= PERMANENT ? wipeBanned(u.id) : (ctx.hideBanned?.(u.id), 0);
    broadcastUser(u.id);
    return wiped;
  }

  // ------------------------------------------------------------------ deactivation & deletion
  /** D.accountLog: [{ id, username, name, kind: 'deactivated' | 'delete_request' | 'reactivated' | 'deleted', at, by, reason }], newest last */
  const accountLog = (u, kind, by = null, reason = '') => {
    (D.accountLog ||= []).push({ id: u.id, username: u.username, name: u.displayName || null, kind, at: Date.now(), ...(by ? { by } : {}), ...(reason ? { reason } : {}) });
    if (D.accountLog.length > 5000) D.accountLog.splice(0, D.accountLog.length - 5000);
  };
  function deactivate(uid, deleteAt = null) {
    const u = D.users[uid];
    accountLog(u, deleteAt ? 'delete_request' : 'deactivated');
    u.deactivatedAt = Date.now();
    if (voiceOf(uid)) leaveVoice(uid);
    u.deactivated = true;
    u.deleteAt = deleteAt;
    // asked for deletion: the Early Supporter spot goes to the next person (for good)
    if (deleteAt && !u.noEarly) { u.noEarly = true; ctx.earlyChanged?.(); }
    store.save();
    broadcastUser(uid);
    // let the request that asked for this get its reply before the sockets close
    setTimeout(() => endAllSessions(uid), 150);
  }
  const voiceOf = (uid) => ctx.voice.get(uid);
  /** Called on every successful login: a deactivated (or pending-deletion) account comes back. */
  function reactivate(u) {
    if (!u.deactivated) return false;
    accountLog(u, 'reactivated');
    u.deactivated = false;
    u.deleteAt = null;
    store.save();
    broadcastUser(u.id);
    return true;
  }
  /** Permanently remove personal data. Messages stay but show as "Deleted User". */
  function finalizeDelete(uid, by = null, reason = '') {
    const u = D.users[uid];
    if (!u || u.deleted) return;
    accountLog(u, 'deleted', by, reason);
    if (!u.noEarly) { u.noEarly = true; ctx.earlyChanged?.(); }
    if (voiceOf(uid)) leaveVoice(uid);
    endAllSessions(uid);
    for (const s of Object.values(D.servers)) {
      if (!s.members.includes(uid)) continue;
      if (s.ownerId === uid) {
        const others = s.members.filter((m) => m !== uid && !D.users[m]?.deleted);
        if (!others.length) { deleteServerData(s); continue; }
        // hand the server to the highest-ranked remaining member (earliest member on ties)
        others.sort((a, b) => R.rank(s, b) - R.rank(s, a));
        s.ownerId = others[0];
      }
      removeMember(s, uid);
    }
    for (const other of Object.keys(rels(uid))) {
      setRel(uid, other, null);
      if (rels(other)[uid]) setRel(other, uid, null);
    }
    delete D.relationships[uid];
    ctx.hooks?.userDeleted?.(uid); // (their clips and watch history go too)
    delete u.parentConsent;
    delete u.ipk;
    delete u.totp;
    delete u.totpPending;
    delete u.profileVotes;
    delete u.socials;
    delete u.frame;
    if (u.frameCustom) { ctx.releaseMedia?.(u.frameCustom); delete u.frameCustom; }
    for (const x of Object.values(D.users)) if (x.profileVotes?.[uid]) delete x.profileVotes[uid]; // their votes on others go too
    Object.assign(u, {
      username: 'deleted_user_' + u.id.slice(-6), displayName: null, email: null, salt: null, hash: null, twoFactor: false,
      avatar: null, banner: null, about: '', pronouns: '', tagText: '', tagEmoji: '', games: [], customStatus: '', statusEmoji: '',
      bannerColor: null, notices: [], deactivated: false, deleteAt: null, deleted: true, deletedAt: Date.now(),
    });
    store.save();
    broadcastUser(uid);
    if (by) log(by, 'delete_account', 'user', uid, reason);
  }
  /**
   * A permanent ban wipes the account's content: every message it wrote (in servers, DMs and groups), its reactions,
   * its clips and stories, its stickers, and its whole profile (picture, banner, name, bio and the rest).
   * The login itself stays, so the ban keeps working and can still be lifted, but what was wiped stays gone.
   */
  function wipeBanned(uid) {
    const u = D.users[uid];
    if (!u) return 0;
    const files = [u.avatar, u.banner];
    let n = 0;
    for (const [cid, list] of Object.entries(D.messages)) {
      const ids = [];
      for (const m of list || []) {
        if (m.authorId === uid) { ids.push(m.id); for (const a of m.attachments || []) files.push(a.url); continue; }
        for (const [e, who] of Object.entries(m.reactions || {})) {
          if (!Array.isArray(who) || !who.includes(uid)) continue;
          m.reactions[e] = who.filter((x) => x !== uid);
          if (!m.reactions[e].length) delete m.reactions[e];
        }
      }
      if (!ids.length) continue;
      n += ids.length;
      const c = D.channels[cid];
      if (c) deleteMessages(c, ids);
      else D.messages[cid] = list.filter((m) => m.authorId !== uid);
    }
    for (const st of u.stickers || []) files.push(st.url);
    ctx.hooks?.userDeleted?.(uid); // (their clips and stories)
    delete u.profileVotes;
    for (const x of Object.values(D.users)) if (x.profileVotes?.[uid]) delete x.profileVotes[uid];
    if (u.frameCustom) files.push(u.frameCustom);
    for (const k of ['nameStyle', 'profileEffect', 'themeColors', 'avatarColor', 'aboutMentions', 'movies', 'music', 'socials', 'frame', 'frameCustom', 'frameFit', 'profileSlots', 'profileSlot', 'profileArchive']) delete u[k];
    Object.assign(u, {
      displayName: null, avatar: null, banner: null, about: '', pronouns: '', tagText: '', tagEmoji: '', games: [],
      customStatus: '', statusEmoji: '', bannerColor: null, stickers: [],
    });
    store.save();
    ctx.releaseMedia?.(...files);
    return n;
  }
  // finish scheduled deletions (14 days after the user asked)
  setInterval(() => {
    for (const u of Object.values(D.users)) if (u.deactivated && u.deleteAt && u.deleteAt <= Date.now()) finalizeDelete(u.id);
  }, 3600e3).unref();
  setTimeout(() => {
    for (const u of Object.values(D.users)) if (u.deactivated && u.deleteAt && u.deleteAt <= Date.now()) finalizeDelete(u.id);
  }, 10000);

  // ------------------------------------------------------------------ tickets
  const reportTimes = new Map();
  function checkReportRate(uid) {
    const now = Date.now();
    const l = (reportTimes.get(uid) || []).filter((t) => now - t < 3600e3);
    if (l.length >= 15) fail('You have sent a lot of reports recently. Please try again later.');
    l.push(now);
    reportTimes.set(uid, l);
  }
  const dmOf = (a, b) => (b ? Object.values(D.channels).find((c) => c.type === 'dm' && c.recipients.includes(a) && c.recipients.includes(b)) : null);
  // who a report is about, when it can be a DM with them: their profile, or messages in a DM
  const reportedIn = (t, uid) => (t.target?.type === 'user' ? t.target.user.id : t.target?.channelType === 'dm' ? D.channels[t.target.channelId]?.recipients.find((id) => id !== uid) : null);
  const snapUser = (id) => {
    const u = D.users[id];
    return u ? { id: u.id, username: u.username, displayName: u.displayName || null, avatar: u.avatar || null, avatarColor: u.avatarColor, banner: u.banner || null, about: u.about || '' } : { id, username: 'unknown' };
  };
  function newTicket(fields) {
    D.settings.ticketSeq = (D.settings.ticketSeq || 0) + 1;
    const t = { id: store.id(), number: D.settings.ticketSeq, status: 'open', createdAt: Date.now(), updatedAt: Date.now(), messages: [], userUnread: false, staffUnread: true, ...fields };
    D.tickets[t.id] = t;
    store.save();
    toUsers(staffIds('tickets'), 'admin:tickets', { id: t.id });
    return t;
  }
  // short description of what a ticket is about (the app turns it into a translated sentence)
  function targetInfo(t) {
    const x = t.target;
    if (!x) return null;
    if (x.type === 'messages') return { type: 'messages', count: x.messages.length, users: [...new Set(x.messages.map((m) => m.author?.username))] };
    if (x.type === 'user') return { type: 'user', username: x.user.username, field: x.field };
    if (x.type === 'server') return { type: 'server', name: x.name };
    return null;
  }
  const HIDDEN = '•••'; // shown in place of an email address to staff who may not see them
  const summary = (t, forStaff, viewer) => ({
    id: t.id, number: t.number, kind: t.kind, category: t.category, status: t.status, subject: t.subject || '', targetInfo: targetInfo(t),
    targetType: t.target?.type || null, createdAt: t.createdAt, updatedAt: t.updatedAt,
    unread: forStaff ? t.staffUnread : t.userUnread,
    ...(forStaff ? { reporter: rawUser(t.reporterId), guest: t.guest ? { email: can(viewer, 'emails') ? t.guest.email : HIDDEN } : null } : {}),
  });
  const full = (t, forStaff, viewer) => ({
    ...summary(t, forStaff, viewer), target: t.target || null,
    messages: t.messages.map((m) => ({ ...m, author: m.staff ? (forStaff ? rawUser(m.authorId) : null) : forStaff ? rawUser(m.authorId) : pub(m.authorId) })),
  });
  const addTicketMessage = (t, authorId, staff, text, system = false, files = []) => {
    t.messages.push({ id: store.id(), authorId, staff, text, at: Date.now(), system, ...(files.length ? { files } : {}) });
    t.updatedAt = Date.now();
  };

  // ------------------------------------------------------------------ login integration
  function loginBlock(u) {
    const b = bannedInfo(u);
    if (!b) return;
    const e = new Error('This account has been banned.');
    e.expose = true;
    e.data = { ban: b };
    throw e;
  }

  // ------------------------------------------------------------------ admin helpers
  function adminTarget(by, userId) {
    const u = D.users[userId];
    if (!u || u.deleted) fail('User not found.');
    if (userId === by) fail("You can't do that to yourself.");
    if (isStaff(userId) && !isFounder(by)) fail('Only the founder can take action against staff.');
    if (isFounder(userId)) fail("The founder's account can't be moderated.");
    return u;
  }
  // Taking a punishment away: never by the person who has it (the founder can't be punished, so has none), and on other
  // staff only by the founder.
  function mayLift(by, userId) {
    if (isFounder(by)) return;
    if (userId === by) fail("You can't lift your own punishment.");
    if (isStaff(userId)) fail('Only the founder can take action against staff.');
  }
  const userRow = (u, viewer) => ({
    id: u.id, username: u.username, displayName: u.displayName || null, avatar: u.avatar || null, avatarColor: u.avatarColor,
    email: can(viewer, 'emails') ? u.email || null : null, emailHidden: !can(viewer, 'emails') || undefined,
    createdAt: u.createdAt, verified: !!u.verified, guide: !!u.guide, nominated: !!u.nominated, ambassador: !!u.ambassador, ambassadorCode: u.ambassadorCode || null, child: u.ageGroup === '10-12', parentConsentAt: u.parentConsent?.at || null, deleted: !!u.deleted, deactivated: !!u.deactivated, deleteAt: u.deleteAt || null, staff: isStaff(u.id), founder: isFounder(u.id),
    ban: bannedInfo(u), underage: u.underage ? true : undefined, refused: isFounder(viewer) && D.refused?.[u.id] ? true : undefined, ipBanUntil: ctx.ipBans?.until(u.id) || undefined, mute: mutedInfo(u), liveLock: u.videoBan > Date.now() ? { until: u.videoBan } : null, warnings: (u.notices || []).filter((n) => n.kind === 'warning').length,
  });
  const serverRow = (s) => ({ id: s.id, name: s.name, icon: s.icon || null, owner: rawUser(s.ownerId), memberCount: s.members.length, createdAt: s.createdAt });

  // ------------------------------------------------------------------ socket handlers
  function attach(socket, on, uid) {
    // --- your own account
    on('account:deactivate', (d) => {
      if (!checkPassword(D.users[uid], String(d.password || ''))) fail('Password is incorrect.');
      deactivate(uid, null);
    });
    on('account:delete', (d) => {
      if (!checkPassword(D.users[uid], String(d.password || ''))) fail('Password is incorrect.');
      deactivate(uid, Date.now() + 14 * DAY);
    });
    on('notice:ack', (d) => {
      const n = (D.users[uid].notices || []).find((x) => x.id === d.id);
      if (n) { n.ack = true; store.save(); broadcastUser(uid); }
    });

    // --- reports
    on('report:create', (d) => {
      checkReportRate(uid);
      const category = REPORT_CATEGORIES.includes(d.category) ? d.category : 'other';
      const details = str(d.details, 1000);
      let target;
      if (d.type === 'messages') {
        const c = D.channels[d.channelId];
        if (!canAccess(uid, c)) fail('Channel not found.');
        const ids = [...new Set(Array.isArray(d.messageIds) ? d.messageIds : [])].slice(0, 25);
        const msgs = ids.map((id) => findMessage(c.id, id)).filter((m) => m && ['default', 'post', 'reply'].includes(m.type)).sort((a, b) => a.ts - b.ts);
        if (!msgs.length) fail('Select at least one message to report.');
        if (msgs.every((m) => m.authorId === uid)) fail("You can't report your own messages.");
        const srv = c.serverId ? D.servers[c.serverId] : null;
        target = {
          type: 'messages', channelId: c.id, channelType: c.type, channelName: c.name || null, serverId: srv?.id || null, serverName: srv?.name || null,
          // (an end-to-end encrypted message: its text, opened with the key the reporter's app sent: server/e2ee.js)
          messages: msgs.map((m) => ({ id: m.id, authorId: m.authorId, author: snapUser(m.authorId), ...(m.e2e && !m.content ? { e2e: true, content: e2eOpen(m, d.e2eKeys?.[m.id]) ?? '[encrypted: the reporter could not open it]' } : { content: m.title ? `${m.title}\n${m.content}` : m.content }), attachments: m.attachments || [], gif: m.gif || null, ts: m.ts })),
        };
      } else if (d.type === 'user') {
        const u = D.users[d.userId];
        if (!u || u.deleted) fail('User not found.');
        if (u.id === uid) fail("You can't report yourself.");
        target = { type: 'user', field: USER_FIELDS.includes(d.field) ? d.field : 'profile', user: snapUser(u.id) };
        // (an IRL post reported from the app: irlId, or 'IRL post <id>' in the details from 0.293 apps)
        const irlId = str(d.irlId, 40) || (/^IRL post (\S+)/.exec(details) || [])[1];
        if (irlId && D.irl?.[irlId]?.uid === u.id) target.irlId = irlId;
        // (an art commission reported "not completed" by its buyer: server/art.js)
        // (art reported from the art page: artPieceId)
        const pieceId = str(d.artPieceId, 40);
        if (pieceId && D.art?.pieces?.[pieceId]?.uid === u.id) target.artPieceId = pieceId;
        const artId = str(d.artOrderId, 40);
        if (artId && D.art?.orders?.[artId]?.artist === u.id && D.art.orders[artId].buyer === uid) target.artOrderId = artId;
      } else if (d.type === 'server') {
        const s = D.servers[d.serverId];
        if (!s || !s.members.includes(uid)) fail('Server not found.');
        target = { type: 'server', serverId: s.id, name: s.name, icon: s.icon || null, ownerId: s.ownerId, owner: snapUser(s.ownerId), memberCount: s.members.length };
      } else fail('Invalid report.');
      const t = newTicket({ kind: 'report', category, reporterId: uid, target });
      if (details) addTicketMessage(t, uid, false, details);
      store.save();
      return { ticketId: t.id, number: t.number, shareable: !!dmOf(uid, reportedIn(t, uid)) }; // (the app then asks about sharing the DMs)
    });

    // after reporting a profile the reporter is asked, with no answer picked for them, whether to share their DMs with
    // that person: this is the yes
    on('report:shareDM', (d) => {
      const t = D.tickets[str(d.ticketId, 40)];
      if (!t || t.reporterId !== uid || D.dmShares[t.id]) fail('Not found.');
      const other = reportedIn(t, uid);
      const dm = dmOf(uid, other);
      if (!dm) fail('Not found.');
      const msgs = (dm && D.messages[dm.id] || []).filter((m) => ['default', 'post', 'reply'].includes(m.type)).slice(-300);
      if (msgs.length) D.dmShares[t.id] = { reporterId: uid, userId: other, at: Date.now(), messages: msgs.map((m) => ({ id: m.id, authorId: m.authorId, author: snapUser(m.authorId), content: m.content || '', attachments: m.attachments || [], gif: m.gif || null, ts: m.ts })) };
      store.save();
    });

    // --- support tickets (yours)
    on('ticket:create', (d) => {
      checkReportRate(uid);
      const subject = str(d.subject, 100);
      const text = str(d.text, 2000);
      if (!subject) fail('Please add a subject.');
      if (!text) fail('Please describe your problem.');
      // (a blue tick request only comes from ReTidl Studio, where the requirements are checked)
      const t = newTicket({ kind: 'support', category: SUPPORT_CATEGORIES.includes(d.category) && d.category !== 'verification' ? d.category : 'other', reporterId: uid, subject });
      addTicketMessage(t, uid, false, text, false, ctx.ticketFiles.take(uid, d.files));
      store.save();
      return { ticketId: t.id, number: t.number };
    });
    on('tickets:mine', () => ({
      tickets: Object.values(D.tickets).filter((t) => t.reporterId === uid).sort((a, b) => b.updatedAt - a.updatedAt).map((t) => summary(t, false)),
    }));
    const myTicket = (id) => {
      const t = D.tickets[id];
      if (!t || t.reporterId !== uid) fail('Ticket not found.');
      return t;
    };
    on('ticket:get', (d) => {
      const t = myTicket(d.id);
      if (t.userUnread) { t.userUnread = false; store.save(); broadcastUser(uid); }
      return { ticket: full(t, false) };
    });
    on('ticket:reply', (d) => {
      const t = myTicket(d.id);
      if (t.status === 'closed') fail('This ticket is closed.');
      const text = str(d.text, 2000);
      const files = ctx.ticketFiles.take(uid, d.files);
      if (!text && !files.length) fail('Message is empty.');
      addTicketMessage(t, uid, false, text, false, files);
      if (t.status === 'resolved') t.status = 'open';
      t.staffUnread = true;
      store.save();
      toUsers(staffIds('tickets'), 'admin:tickets', { id: t.id });
      return { ticket: full(t, false) };
    });
    on('ticket:close', (d) => {
      const t = myTicket(d.id);
      t.status = 'closed';
      addTicketMessage(t, uid, false, 'closed', true);
      store.save();
      toUsers(staffIds('tickets'), 'admin:tickets', { id: t.id });
    });

    // --- admin
    const admin = (ev, perm, fn) => on(ev, (d) => {
      if (perm ? !can(uid, perm) : !isStaff(uid)) fail("You don't have permission to do that.");
      return fn(d);
    });
    admin('admin:stats', null, () => ({
      ...(can(uid, 'stats') ? {
        users: Object.values(D.users).filter((u) => !u.deleted && !bannedInfo(u)).length, // (banned accounts are not counted)
        online: ctx.online.size,
        servers: Object.keys(D.servers).length,
        banned: Object.values(D.users).filter((u) => bannedInfo(u)).length,
      } : {}),
      ...(isFounder(uid) ? { backup: ctx.hooks?.backupInfo?.() || null } : {}), // when the last backup was made, and if it worked
      ...(can(uid, 'tickets') ? {
        openTickets: Object.values(D.tickets).filter((t) => t.status === 'open').length,
        unreadTickets: Object.values(D.tickets).filter((t) => t.status === 'open' && t.staffUnread).length,
        ageChecks: (D.ageChecks || []).filter((c) => c.status === 'pending').length, // (server/agelock.js: forms waiting)
        ftNames: ctx.ftPending?.() || 0, // (server/friendtidl.js: first names waiting for staff)
        kdApps: ctx.kdPending?.() || 0, // (server/kingdom.js: visa and citizenship applications waiting for the royal stamp)
      } : {}),
    }));
    admin('admin:tickets', 'tickets', (d) => {
      const status = ['open', 'resolved', 'closed'].includes(d.status) ? d.status : null;
      const kind = ['report', 'support'].includes(d.kind) ? d.kind : null;
      const list = Object.values(D.tickets).filter((t) => (!status || t.status === status) && (!kind || t.kind === kind));
      // (child safety reports first, always: /child-safety)
      const urgent = (t) => (t.category === 'child' && t.status === 'open' ? 1 : 0);
      list.sort((a, b) => (urgent(b) - urgent(a)) || (b.staffUnread - a.staffUnread) || b.updatedAt - a.updatedAt);
      return { tickets: list.slice(0, 200).map((t) => summary(t, true, uid)) };
    });
    const staffTicket = (id) => {
      const t = D.tickets[id];
      if (!t) fail('Ticket not found.');
      return t;
    };
    admin('admin:ticket', 'tickets', (d) => {
      const t = staffTicket(d.id);
      if (t.staffUnread) { t.staffUnread = false; store.save(); }
      const out = full(t, true, uid);
      // current state of what was reported, so staff can see what is still there
      if (t.target?.type === 'messages') out.live = t.target.messages.map((m) => !!findMessage(t.target.channelId, m.id));
      if (t.target?.type === 'user') out.liveUser = D.users[t.target.user.id] ? userRow(D.users[t.target.user.id], uid) : null;
      if (t.target?.artOrderId) {
        const o = D.art?.orders?.[t.target.artOrderId];
        out.liveArt = o ? { id: o.id, title: o.title, price: o.price, status: o.status, details: o.details, at: o.at, days: o.days, artist: snapUser(o.artist), buyer: snapUser(o.buyer), delivery: o.delivery || null, report: o.report || null, resolved: o.resolved || null } : null;
      }
      if (t.target?.artPieceId) { const p = D.art?.pieces?.[t.target.artPieceId]; out.livePiece = p && !p.deleted ? { id: p.id, photo: p.photo, caption: p.caption || '', at: p.at, hidden: !!p.hidden } : null; }
      if (t.target?.irlId) { const p = D.irl?.[t.target.irlId]; out.liveIrl = p && !p.deleted ? { id: p.id, photos: p.photos, caption: p.caption, at: p.at, hidden: !!p.hidden } : null; }
      if (t.target?.type === 'server') out.liveServer = D.servers[t.target.serverId] ? serverRow(D.servers[t.target.serverId]) : null;
      out.reporterRow = D.users[t.reporterId] ? userRow(D.users[t.reporterId], uid) : null;
      if (isFounder(uid) && D.dmShares[t.id]) out.dmShare = { count: D.dmShares[t.id].messages.length };
      if (t.guest) out.guest = { email: can(uid, 'emails') ? t.guest.email : HIDDEN, via: t.guest.via || 'website', name: t.guest.name || null, username: t.guest.username || null, school: t.guest.school || null, className: t.guest.className || null };
      if (t.category === 'verification') out.candidate = D.users[t.reporterId] ? userRow(D.users[t.reporterId], uid) : null; // (who asked for the blue tick)
      if (t.category === 'ambassador') {
        // the account to make an ambassador: the sender, or the username they gave on the website
        const cand = D.users[t.reporterId] || Object.values(D.users).find((u) => !u.deleted && t.guest?.username && u.username === t.guest.username);
        out.candidate = cand ? userRow(cand, uid) : null;
      }
      return { ticket: out };
    });
    // the DMs shared with a report: the founder only, and every opening goes in the audit log
    on('admin:ticket:dms', (d) => {
      if (!isFounder(uid)) fail("You don't have permission to do that.");
      const share = D.dmShares[str(d.id, 40)];
      if (!share) fail('Not found.');
      log(uid, 'dm_share_open', 'user', share.userId, '', `${share.messages.length} message(s)`);
      return { messages: share.messages };
    });
    admin('admin:ticket:reply', 'tickets', (d) => {
      const t = staffTicket(d.id);
      const text = str(d.text, 2000);
      if (!text) fail('Message is empty.');
      addTicketMessage(t, uid, true, text);
      t.userUnread = true;
      store.save();
      if (!t.guest) ticketNotice(t, text);
      if (t.guest) {
        // sent from the website without an account: the reply goes to their email
        ctx.mail.send({ to: t.guest.email, ...ctx.mail.ticketReplyEmail(t.number, t.subject, text, t.guest.lang), replyTo: `${t.guest.inbox === 'destek' ? 'destek' : 'support'}@${SITE_HOST}` }).catch((e) => console.error('[support] reply email failed', e.message));
        return { ok: true, emailed: true };
      }
      io.to('user:' + t.reporterId).emit('ticket:update', { id: t.id, number: t.number, reply: true });
      broadcastUser(t.reporterId);
      return { ok: true };
    });
    admin('admin:ticket:status', 'tickets', (d) => {
      const t = staffTicket(d.id);
      if (!isFounder(uid) && (t.target?.user?.id === uid || t.target?.ownerId === uid || t.target?.messages?.some((m) => m.authorId === uid))) fail("You can't lift your own punishment.");
      if (!['open', 'resolved', 'closed'].includes(d.status)) fail('Invalid status.');
      t.status = d.status;
      addTicketMessage(t, uid, true, d.status, true);
      t.userUnread = true;
      store.save();
      if (t.reporterId) {
        io.to('user:' + t.reporterId).emit('ticket:update', { id: t.id, number: t.number });
        broadcastUser(t.reporterId);
      }
      log(uid, 'ticket_' + d.status, 'ticket', t.id, '', '#' + t.number);
    });

    // who deactivated or deleted their account (or had it deleted), newest first
    admin('admin:gone', 'users', () => {
      const nameOf = (id) => { const x = D.users[id]; return x ? x.displayName || x.username : null; };
      const rows = (D.accountLog || []).slice().reverse().map((x) => ({ ...x, byName: x.by ? nameOf(x.by) : null }));
      // (closed before this list existed: from the accounts themselves)
      const seen = new Set(rows.map((x) => x.id));
      for (const u of Object.values(D.users)) {
        if (seen.has(u.id) || !(u.deactivated || u.deleted)) continue;
        rows.push({ id: u.id, username: u.username, name: u.displayName || null, kind: u.deleted ? 'deleted' : u.deleteAt ? 'delete_request' : 'deactivated', at: u.deletedAt || u.deactivatedAt || 0, old: true });
      }
      return {
        rows: rows.slice(0, 1000).map((x) => {
          const u = D.users[x.id];
          return { ...x, now: !u ? 'gone' : u.deleted ? 'deleted' : u.deactivated ? (u.deleteAt ? 'delete_request' : 'deactivated') : 'active', deleteAt: u?.deleteAt || null, avatar: u?.avatar || null, avatarColor: u?.avatarColor || null };
        }),
      };
    });
    admin('admin:users', 'users', (d) => {
      const q = str(d.q, 100).toLowerCase().replace(/^@/, '');
      // (the founder's account is not in the list for anyone else)
      let list = Object.values(D.users).filter((u) => (!u.deleted || q === u.id) && (!isFounder(u.id) || isFounder(uid)));
      const byEmail = can(uid, 'emails'); // (searching by email would otherwise give addresses away)
      if (q) list = list.filter((u) => u.id === q || u.username.includes(q) || (u.displayName || '').toLowerCase().includes(q) || (byEmail && (u.email || '').includes(q)));
      list.sort((a, b) => b.createdAt - a.createdAt);
      return { users: list.slice(0, 50).map((u) => userRow(u, uid)) };
    });
    // Admin Panel → Banned Users: every account banned right now (newest ban first): the reason, until when, who
    // banned them and when (from the audit log), searchable by name, username or reason
    admin('admin:banned', 'ban', (d) => {
      const q = str(d.q, 100).toLowerCase().replace(/^@/, '');
      const lastBan = new Map();
      for (const l of D.modlog) if (l.action === 'ban' && l.targetType === 'user') lastBan.set(l.targetId, l);
      let list = Object.values(D.users).filter((u) => !u.deleted && bannedInfo(u));
      if (q) list = list.filter((u) => u.id === q || u.username.includes(q) || (u.displayName || '').toLowerCase().includes(q) || (u.banReason || '').toLowerCase().includes(q));
      const at = (u) => lastBan.get(u.id)?.at || 0;
      list.sort((a, b) => at(b) - at(a) || (b.bannedUntil || 0) - (a.bannedUntil || 0));
      return {
        total: Object.values(D.users).filter((u) => !u.deleted && bannedInfo(u)).length,
        users: list.slice(0, 300).map((u) => { const l = lastBan.get(u.id); return { ...userRow(u, uid), bannedAt: l?.at || null, bannedBy: l ? rawUser(l.by) : null, banDetail: l?.detail || '' }; }),
      };
    });
    admin('admin:user', 'users', (d) => {
      const u = D.users[d.userId];
      if (!u) fail('User not found.');
      // (nobody but the founder opens the founder's account in the Admin Panel)
      if (isFounder(u.id) && !isFounder(uid)) fail('User not found.');
      const sessions = Object.keys(D.tokens).filter((t) => D.tokens[t] === u.id).map((t) => D.sessions[t] || {});
      return {
        user: {
          ...userRow(u, uid), about: u.about || '', banner: u.banner || null,
          sub: u.sub && u.sub.until > Date.now() ? { tier: u.sub.tier, until: u.sub.until } : null,
          ...(isFounder(uid) && isStaff(u.id) && !isFounder(u.id) ? { staffPerms: givenPerms(u.id) } : {}),
          lastSeen: Math.max(0, ...sessions.map((x) => x.lastSeen || 0)) || null, sessions: sessions.length, online: ctx.online.has(u.id),
          notices: (u.notices || []).slice().reverse(),
          ft: ctx.ftInfo?.(u.id) || null, // (date of birth, age group, FriendTidl)
          // (Didit: their id there (the ReTidl user id is Didit's vendor_data), status, the age check, the last scans)
          didit: (u.didit || (D.ageScans || []).some((s) => s.userId === u.id)) ? {
            id: u.didit?.id || null, status: u.didit?.status || null, blocked: !!u.diditBlock, check: u.ageCheck?.status || null, closed: !!u.ageFailed,
            scans: (D.ageScans || []).filter((s) => s.userId === u.id).slice(-5).reverse().map((s) => ({ id: s.id, at: s.at, status: s.status, age: s.age ?? null, how: s.how || null })),
          } : null,
          servers: Object.values(D.servers).filter((s) => s.members.includes(u.id)).map((s) => ({ ...serverRow(s), owner: s.ownerId === u.id })),
          reportsAgainst: Object.values(D.tickets).filter((t) => t.target?.user?.id === u.id || t.target?.messages?.some((m) => m.authorId === u.id) || t.target?.ownerId === u.id).map((t) => summary(t, true, uid)),
          history: D.modlog.filter((l) => l.targetType === 'user' && l.targetId === u.id).slice(-30).reverse().map((l) => ({ ...l, byUser: rawUser(l.by) })),
        },
      };
    });
    admin('admin:warn', 'warn', (d) => {
      const u = adminTarget(uid, d.userId);
      const reason = str(d.reason, 500);
      if (!reason) fail('Please give a reason.');
      notify(u.id, 'warning', reason);
      log(uid, 'warn', 'user', u.id, reason);
    });
    admin('admin:mute', 'mute', (d) => {
      const u = adminTarget(uid, d.userId);
      const minutes = Math.max(0, Math.min(60 * 24 * 365, Number(d.minutes) || 0));
      const reason = minutes ? realReason(d.reason) : '';
      if (!minutes) {
        u.mutedUntil = null;
        u.muteReason = '';
        store.save();
        broadcastUser(u.id);
        ctx.voiceMuteChanged?.(u.id); // (in a voice channel: they may talk again)
        log(uid, 'unmute', 'user', u.id);
        return;
      }
      u.mutedUntil = Date.now() + minutes * 60e3;
      u.muteReason = reason;
      ctx.voiceMuteChanged?.(u.id); // (in a voice channel right now: silenced at once)
      notify(u.id, 'mute', reason, { until: u.mutedUntil });
      log(uid, 'mute', 'user', u.id, reason, `${minutes} min`);
    });
    admin('admin:ban', 'ban', (d) => {
      const u = adminTarget(uid, d.userId);
      const days = Number(d.days) || 0;
      const reason = days < 0 ? '' : realReason(d.reason);
      if (days < 0) {
        u.bannedUntil = null;
        u.banReason = '';
        delete u.banSnap;
        const lifted = ctx.ipBans?.remove(u.id) || 0; // the network block goes with the ban
        store.save();
        log(uid, 'unban', 'user', u.id, '', lifted ? 'network block lifted' : '');
        broadcastUser(u.id); // (it showed as a deleted account while banned: back to normal for everyone)
        return;
      }
      // every ban also blocks the networks, devices and email of the account (before its logins are ended)
      const blocked = ctx.ipBans.add(u.id, uid, days ? Date.now() + days * DAY : PERMANENT, reason, D.sessions[socket.data.token]?.ipk);
      const wiped = banUser(u.id, uid, days ? Date.now() + days * DAY : PERMANENT, reason);
      log(uid, 'ban', 'user', u.id, reason, (days ? `${days} days` : 'permanent') + ` + ${blocked.nets} network(s), ${blocked.devs} device(s)` + `, ${wiped} message(s) deleted`);
      // the same person's other accounts (picked in the ban dialog from the linked accounts): banned with it
      let alts = 0;
      for (const id of (Array.isArray(d.alts) ? d.alts : []).slice(0, 50)) {
        const a = D.users[id];
        if (!a || a.deleted || id === u.id || isStaff(id) || bannedInfo(a)) continue;
        const why = `Alt of @${u.username}${reason ? `: ${reason}` : ''}`.slice(0, 500);
        ctx.ipBans.add(id, uid, days ? Date.now() + days * DAY : PERMANENT, why, D.sessions[socket.data.token]?.ipk);
        banUser(id, uid, days ? Date.now() + days * DAY : PERMANENT, why);
        log(uid, 'ban', 'user', id, why, (days ? `${days} days` : 'permanent') + ` (alt of @${u.username})`);
        alts++;
      }
      return { ok: true, ips: blocked.nets, devs: blocked.devs, alts };
    });
    // the network block alone: put one on an account that is already banned, or lift it and keep the ban
    admin('admin:ipban', 'ipBan', (d) => {
      const u = adminTarget(uid, d.userId);
      if (!d.on) {
        const n = ctx.ipBans.remove(u.id);
        log(uid, 'ip_unban', 'user', u.id);
        return { ips: n };
      }
      if (!bannedInfo(u)) fail('Ban the account first.');
      const x = ctx.ipBans.add(u.id, uid, u.bannedUntil, u.banReason, D.sessions[socket.data.token]?.ipk);
      log(uid, 'ip_ban', 'user', u.id, u.banReason, `${x.nets} network(s), ${x.devs} device(s)`);
      return { ips: x.nets, devs: x.devs };
    });
    admin('admin:reset', 'reset', (d) => {
      const u = adminTarget(uid, d.userId);
      const fields = (Array.isArray(d.fields) ? d.fields : []).filter((f) => ['avatar', 'name', 'banner', 'bio', 'status'].includes(f));
      if (!fields.length) fail('Nothing to reset.');
      const oldPics = [fields.includes('avatar') && u.avatar, fields.includes('banner') && u.banner];
      if (fields.includes('avatar')) { u.avatar = null; if (u.frameCustom) oldPics.push(u.frameCustom); delete u.frameCustom; if (u.frame === 'custom') delete u.frame; } // (their own frame goes with the picture)
      if (fields.includes('banner')) { u.banner = null; u.bannerColor = null; }
      ctx.releaseMedia?.(...oldPics);
      if (fields.includes('name')) { u.displayName = null; u.pronouns = ''; u.tagText = ''; u.tagEmoji = ''; }
      if (fields.includes('bio')) u.about = '';
      if (fields.includes('status')) { u.customStatus = ''; u.statusEmoji = ''; }
      for (const p of [...(u.profileSlots || []), ...(u.profileArchive || [])]) {
        if (!p) continue;
        if (fields.includes('avatar')) { if (p.avatar) oldPics.push(p.avatar); if (p.frameCustom) oldPics.push(p.frameCustom); delete p.avatar; delete p.frameCustom; if (p.frame === 'custom') delete p.frame; }
        if (fields.includes('banner')) { if (p.banner) oldPics.push(p.banner); delete p.banner; delete p.bannerColor; }
        if (fields.includes('name')) { delete p.displayName; delete p.pronouns; delete p.tagText; delete p.tagEmoji; }
        if (fields.includes('bio')) { delete p.about; delete p.aboutMentions; }
        if (fields.includes('status')) { delete p.customStatus; delete p.statusEmoji; }
      }
      ctx.releaseMedia?.(...oldPics); // (pictures only a saved profile still had)
      store.save();
      const reason = str(d.reason, 500);
      notify(u.id, 'reset', reason, { fields });
      log(uid, 'reset_profile', 'user', u.id, reason, fields.join(', '));
    });
    admin('admin:deleteUser', 'deleteUser', (d) => {
      const u = adminTarget(uid, d.userId);
      finalizeDelete(u.id, uid, str(d.reason, 500));
    });
    admin('admin:staff', null, (d) => {
      if (!isFounder(uid)) fail('Only the founder can change staff.');
      // (by id, or by username from Admin Panel → Admins)
      const u = d.username ? Object.values(D.users).find((x) => x.username === String(d.username).trim().replace(/^@/, '').toLowerCase()) : D.users[d.userId];
      if (!u || u.deleted || isFounder(u.id)) fail('User not found.');
      if (d.staff && !u.staff) u.staffPerms = []; // nothing until the founder ticks it
      if (!d.staff) delete u.staffPerms;
      // (removed by hand: no trying the admin test again to get it back; added by hand: the test as usual)
      if (u.adminTest) { if (d.staff) delete u.adminTest.noRetry; else u.adminTest.noRetry = true; }
      u.staff = !!d.staff;
      store.save();
      broadcastUser(u.id);
      log(uid, d.staff ? 'add_staff' : 'remove_staff', 'user', u.id);
    });
    admin('admin:staff:perms', null, (d) => {
      if (!isFounder(uid)) fail('Only the founder can change staff.');
      const u = D.users[d.userId];
      if (!u || u.deleted || isFounder(u.id) || !u.staff) fail('User not found.');
      u.staffPerms = STAFF_PERMS.filter((x) => (Array.isArray(d.perms) ? d.perms : []).includes(x));
      store.save();
      broadcastUser(u.id);
      log(uid, 'staff_perms', 'user', u.id, '', u.staffPerms.join(', ') || '-');
      return { perms: u.staffPerms };
    });
    // Admin Panel → Admins: the whole team, what each of them may do, and how active they have been
    admin('admin:staff:list', null, () => {
      const since = Date.now() - 30 * DAY;
      const staff = Object.values(D.users).filter((u) => !u.deleted && isStaff(u.id)).map((u) => {
        const acts = D.modlog.filter((l) => l.by === u.id);
        const last = acts[acts.length - 1];
        return { user: pub(u.id), founder: isFounder(u.id), perms: givenPerms(u.id), testPending: testPending(u.id) || undefined, online: ctx.online.has(u.id), actions30: acts.filter((l) => l.at >= since).length, lastAction: last ? { at: last.at, action: last.action } : null };
      }).sort((a, b) => b.founder - a.founder || b.actions30 - a.actions30);
      return { staff, all: STAFF_PERMS, canEdit: isFounder(uid) };
    });

    // Verified badge (any staff member can give or remove it)
    admin('admin:verify', 'verify', (d) => {
      const u = D.users[d.userId];
      if (!u || u.deleted) fail('User not found.');
      u.verified = !!d.verified;
      store.save();
      broadcastUser(u.id);
      log(uid, d.verified ? 'verify' : 'unverify', 'user', u.id);
    });
    // The "Rehber" (guide) badge: for people who help others find their way around. Same permission as the verified badge.
    // "ReTidl's Pick" (ReTidl'ın Seçimi): a badge staff give to people ReTidl loves and wants to point out. Same permission as the verified badge.
    admin('admin:nominate', 'verify', (d) => {
      const u = D.users[d.userId];
      if (!u || u.deleted) fail('User not found.');
      if (d.nominated) u.nominated = true; else delete u.nominated;
      store.save();
      broadcastUser(u.id);
      log(uid, d.nominated ? 'nominate' : 'unnominate', 'user', u.id);
    });
    admin('admin:guide', 'verify', (d) => {
      const u = D.users[d.userId];
      if (!u || u.deleted) fail('User not found.');
      if (d.guide) u.guide = true; else delete u.guide;
      store.save();
      broadcastUser(u.id);
      log(uid, d.guide ? 'guide' : 'unguide', 'user', u.id);
    });
    // The "Onurlu" (Prideful) badge, a rainbow: given or taken from someone's profile menu. Same permission as the verified badge.
    admin('admin:pride', 'verify', (d) => {
      const u = D.users[d.userId];
      if (!u || u.deleted) fail('User not found.');
      if (d.pride) u.pride = true; else delete u.pride;
      store.save();
      broadcastUser(u.id);
      log(uid, d.pride ? 'pride' : 'unpride', 'user', u.id);
    });
    // Removing audit log entries: @ege only. Removals are not logged themselves.
    on('admin:log:delete', (d) => {
      if (!canClearLogs(uid)) fail('Only @ege can remove audit log entries.');
      const before = D.modlog.length;
      if (d.all === true) D.modlog.length = 0;
      else {
        const ids = new Set((Array.isArray(d.ids) ? d.ids : []).map(String));
        D.modlog = D.modlog.filter((l) => !ids.has(l.id));
      }
      store.save();
      return { removed: before - D.modlog.length };
    });

    // Ambassador role (any staff member can give or remove it): ambassadors get a panel to make their own codes
    admin('admin:ambassador', 'ambassadors', (d) => {
      const u = D.users[d.userId];
      if (!u || u.deleted) fail('User not found.');
      u.ambassador = !!d.on || undefined;
      // their codes stop working while they aren't an ambassador
      const owner = (c) => c.owner || c.createdBy;
      for (const c of Object.values(D.ambassadorCodes || {})) if (owner(c) === u.id) c.disabled = !d.on || undefined;
      // people who joined with their code and have no email: locked until they add one (or unlocked again)
      const inviter = (x) => x.invitedBy || (D.ambassadorCodes?.[x.ambassadorCode] && owner(D.ambassadorCodes[x.ambassadorCode]));
      let affected = 0;
      for (const x of Object.values(D.users)) {
        if (x.deleted || x.email || !x.ambassadorCode || inviter(x) !== u.id) continue;
        affected++;
        if (d.on) { delete x.needsEmail; broadcastUser(x.id); continue; }
        x.needsEmail = true;
        const v = ctx.voice.get(x.id);
        if (v) { io.to(v.socketId).emit('voice:kicked', { channelId: v.channelId }); leaveVoice(x.id); }
        broadcastUser(x.id);
      }
      store.save();
      broadcastUser(u.id);
      log(uid, d.on ? 'add_ambassador' : 'remove_ambassador', 'user', u.id, '', affected ? `${affected} accounts` : '');
      return { affected };
    });

    // ambassador codes: sign up without an email. Staff manage every code, ambassadors their own.
    // Everyone who signs up with a code shows "Joined via X's Ambassador Code" on their badge.
    const codes = (ev, fn) => on(ev, (d) => {
      if (!can(uid, 'ambassadors') && !D.users[uid]?.ambassador) fail("You don't have permission to do that.");
      return fn(d || {});
    });
    const codeOwner = (c) => c.owner || c.createdBy;
    const nameOf = (id) => { const u = D.users[id]; return u && !u.deleted ? u.displayName || u.username : null; };
    codes('codes:list', (d) => {
      const all = can(uid, 'ambassadors') && !d.mine;
      return {
        codes: Object.values(D.ambassadorCodes ||= {}).filter((c) => all || codeOwner(c) === uid).sort((a, b) => b.createdAt - a.createdAt)
          .map((c) => {
            const joined = Object.values(D.users).filter((u) => u.ambassadorCode === c.code && !u.deleted);
            return {
              ...c, ownerId: codeOwner(c), ownerName: nameOf(codeOwner(c)), users: joined.length,
              // (staff: the accounts that signed up with it, newest first)
              ...(all ? { members: joined.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 500).map((u) => ({ id: u.id, username: u.username, displayName: u.displayName || null, avatar: u.avatar || null, avatarColor: u.avatarColor, createdAt: u.createdAt || 0 })) } : {}),
            };
          }),
      };
    });
    codes('codes:create', (d) => {
      D.ambassadorCodes ||= {};
      let owner = uid;
      if (can(uid, 'ambassadors') && str(d.owner, 40)) {
        const name = str(d.owner, 40).replace(/^@/, '').toLowerCase();
        const o = Object.values(D.users).find((u) => !u.deleted && u.username === name);
        if (!o) fail('No user with that username.');
        owner = o.id;
      }
      if (!can(uid, 'ambassadors') && Object.values(D.ambassadorCodes).filter((c) => codeOwner(c) === uid).length >= 20) fail('You can have up to 20 codes. Delete one you no longer use.');
      let code = str(d.code, 24).toUpperCase().replace(/[^A-Z0-9-]/g, '');
      if (!code) {
        const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        do code = Array.from(crypto.randomBytes(6), (b) => abc[b % abc.length]).join('');
        while (D.ambassadorCodes[code]);
      }
      if (code.length < 4) fail('Codes need at least 4 letters or numbers.');
      if (D.ambassadorCodes[code]) fail('That code already exists.');
      D.ambassadorCodes[code] = { code, note: str(d.note, 100), maxUses: Number(d.maxUses) > 0 ? Math.min(1000000, Math.round(Number(d.maxUses))) : 0 /* 0 = unlimited */, uses: 0, owner, createdBy: uid, createdAt: Date.now() };
      store.save();
      log(uid, 'code_create', 'code', code, '', code);
      return { code: D.ambassadorCodes[code] };
    });
    codes('codes:delete', (d) => {
      const c = D.ambassadorCodes?.[d.code];
      if (!c || (!can(uid, 'ambassadors') && codeOwner(c) !== uid)) fail('Code not found.');
      delete D.ambassadorCodes[d.code];
      store.save();
      log(uid, 'code_delete', 'code', c.code, '', c.code);
    });

    admin('admin:servers', 'servers', (d) => {
      const q = str(d.q, 100).toLowerCase();
      let list = Object.values(D.servers);
      if (q) list = list.filter((s) => s.id === q || s.name.toLowerCase().includes(q));
      list.sort((a, b) => b.members.length - a.members.length);
      return { servers: list.slice(0, 50).map(serverRow) };
    });
    admin('admin:server', 'servers', (d) => {
      const s = D.servers[d.serverId];
      if (!s) fail('Server not found.');
      return {
        server: {
          ...serverRow(s), official: !!s.official, byUntidl: !!s.byUntidl, public: !!s.public, noPublic: !!s.noPublic, description: s.description || '', vanity: Object.keys(D.invites).find((k) => D.invites[k].vanity && D.invites[k].serverId === s.id) || null,
          channels: s.channels.map((id) => D.channels[id]).filter(Boolean).map((c) => ({ id: c.id, name: c.name, type: c.type })),
          members: s.members.slice(0, 200).map(rawUser).filter(Boolean),
          reports: Object.values(D.tickets).filter((t) => t.target?.serverId === s.id).map((t) => summary(t, true, uid)),
        },
      };
    });
    // Take a server out of Discover for good (or allow it again). While it is off the server's own people cannot
    // make it public; nothing else about the server changes.
    admin('admin:server:nopublic', 'servers', (d) => {
      const s = D.servers[d.serverId];
      if (!s) fail('Server not found.');
      if (!d.on) mayLift(uid, s.ownerId);
      if (d.on) { s.noPublic = true; delete s.public; } else delete s.noPublic;
      log(uid, d.on ? 'server_nopublic' : 'server_public_allowed', 'server', s.id, str(d.reason, 300), s.name);
      store.save();
      ctx.hooks?.serverChanged?.(s);
      return { noPublic: !!s.noPublic };
    });
    // Marks only ReTidl staff can give a server: "official" (a blue tick next to its name) and "made by ReTidl" (a badge).
    admin('admin:server:marks', 'servers', (d) => {
      const s = D.servers[d.serverId];
      if (!s) fail('Server not found.');
      for (const k of ['official', 'byUntidl']) {
        if (!(k in d)) continue;
        if (d[k]) s[k] = true; else delete s[k];
        log(uid, `server_${k}_${d[k] ? 'on' : 'off'}`, 'server', s.id, '', s.name);
      }
      store.save();
      ctx.hooks?.serverChanged?.(s);
      return { official: !!s.official, byUntidl: !!s.byUntidl };
    });
    admin('admin:deleteServer', 'deleteServer', (d) => {
      const s = D.servers[d.serverId];
      if (!s) fail('Server not found.');
      const reason = str(d.reason, 500);
      const owner = s.ownerId;
      deleteServerData(s);
      notify(owner, 'server_removed', reason, { serverName: s.name });
      log(uid, 'delete_server', 'server', s.id, reason, s.name);
    });

    admin('admin:message', 'messages', (d) => {
      const id = str(d.messageId, 40);
      for (const [cid, list] of Object.entries(D.messages)) {
        const m = list.find((x) => x.id === id);
        if (!m) continue;
        const c = D.channels[cid];
        // (direct messages and groups: the founder only, and it goes in the audit log)
        if (!c?.serverId) { if (!isFounder(uid)) fail("You don't have permission to do that."); log(uid, 'dm_lookup', 'channel', cid, '', id); }
        return { message: { ...m, author: rawUser(m.authorId), channel: { id: cid, type: c?.type, name: c?.name || null, serverId: c?.serverId || null, serverName: c?.serverId ? D.servers[c.serverId]?.name : null } } };
      }
      fail('Message not found. It may already be deleted.');
    });
    admin('admin:deleteMessages', 'deleteMessages', (d) => {
      const c = D.channels[d.channelId];
      if (!c) fail('Channel not found.');
      const ids = (Array.isArray(d.messageIds) ? d.messageIds : []).slice(0, 100).map(String);
      const found = ids.filter((id) => findMessage(c.id, id));
      if (!found.length) fail('Those messages are already deleted.');
      deleteMessages(c, found);
      log(uid, 'delete_messages', 'channel', c.id, str(d.reason, 500), `${found.length} message(s)`);
      return { deleted: found.length };
    });
    admin('admin:log', 'log', () => ({
      log: D.modlog.slice(-200).reverse().map((l) => ({
        ...l, byUser: rawUser(l.by),
        target: l.targetType === 'user' ? rawUser(l.targetId) : l.targetType === 'server' ? { name: l.detail } : null,
      })),
    }));
  }

  /**
   * An email to support@${SITE_HOST} or destek@${SITE_HOST} (server/index.js /api/mail/inbound, through a Cloudflare Email
   * Worker): a support ticket like the website's (replies are emailed back). An answer to one of our emails (its
   * subject has "#<number>" and it comes from the same address) goes on that ticket and opens it again.
   * Returns { ticket, isNew }.
   */
  function emailTicket({ email, name, inbox, subject, text, files = 0 }) {
    const lang = inbox === 'destek' || /[çğıöşüÇĞİÖŞÜ]/.test(subject + text) ? 'tr' : 'en';
    const body = (text || '').trim().slice(0, 4000) + (files ? `\n\n[${files} attachment(s) in the email, not shown here]` : '');
    const num = /#(\d{1,7})\b/.exec(subject || '')?.[1];
    const old = num && Object.values(D.tickets).find((t) => t.number === Number(num) && (t.guest?.email === email || D.users[t.reporterId]?.email === email));
    if (old) {
      addTicketMessage(old, old.reporterId || null, false, body || '(empty email)');
      old.messages[old.messages.length - 1].via = 'email';
      old.status = 'open';
      old.staffUnread = true;
      old.updatedAt = Date.now();
      store.save();
      toUsers(staffIds('tickets'), 'admin:tickets', { id: old.id });
      return { ticket: old, isNew: false };
    }
    const acct = Object.values(D.users).find((u) => !u.deleted && u.email === email);
    const t = newTicket({
      kind: 'support', category: 'other', reporterId: null, subject: str(subject, 100) || (lang === 'tr' ? '(konu yok)' : '(no subject)'),
      guest: { email, name: str(name, 80) || null, username: acct?.username || null, lang, via: 'email', inbox },
    });
    addTicketMessage(t, null, false, body || '(empty email)');
    t.messages[t.messages.length - 1].via = 'email';
    store.save();
    return { ticket: t, isNew: true };
  }

  /** A ticket from the website support page (no account needed). Replies are emailed. */
  function createGuestTicket({ category, email, subject, text, username, school, className, lang }) {
    const t = newTicket({
      kind: 'support', category: SUPPORT_CATEGORIES.includes(category) ? category : 'other', reporterId: null, subject,
      guest: { email, username: username || null, school: school || null, className: className || null, lang: lang === 'tr' ? 'tr' : 'en' },
    });
    addTicketMessage(t, null, false, text);
    store.save();
    return t;
  }

  // ---- answered tickets: a pop-up (notices.js) the first time, with a way to open the ticket. One per ticket: a
  // newer answer replaces an unread older one
  function ticketNotice(t, text) {
    const u = D.users[t.reporterId];
    if (!u || t.guest) return;
    u.notices = (u.notices || []).filter((n) => !(n.kind === 'ticket_answer' && n.ticketId === t.id && !n.ack));
    notify(t.reporterId, 'ticket_answer', String(text || '').slice(0, 300), { ticketId: t.id, number: t.number, ticketKind: t.kind, subject: t.subject || '', category: t.category || '' });
  }
  // ---- a clip taken down by staff (server/clips.js): a ticket the owner can write in and appeal from, and a pop-up
  // with the reason and the clip the first time they come back
  const clipTarget = (c) => ({ type: 'clip', clipId: c.id, caption: c.caption || '', thumb: c.photos ? c.photos[0] : `/clips/${c.key}.jpg`, video: c.photos ? null : `/clips/${c.key}.${c.mp4 ? 'mp4' : 'webm'}`, photos: c.photos || null });
  function clipRemoved(c, reason, by) {
    const old = c.ticketId && D.tickets[c.ticketId];
    const t = old || newTicket({ kind: 'clip', category: 'clip', reporterId: c.userId, subject: c.caption || '', target: clipTarget(c), staffUnread: false });
    if (old) { old.status = 'open'; delete old.target.restored; }
    addTicketMessage(t, by, true, reason);
    t.userUnread = true;
    c.ticketId = t.id;
    store.save();
    notify(c.userId, 'clip_removed', reason, { clip: clipTarget(c), ticketId: t.id, number: t.number });
    io.to('user:' + c.userId).emit('ticket:update', { id: t.id, number: t.number });
    broadcastUser(c.userId);
    return t;
  }
  function clipAppealed(c, text) {
    const t = c.ticketId && D.tickets[c.ticketId];
    if (!t) return;
    t.target.appealed = Date.now();
    addTicketMessage(t, c.userId, false, text);
    t.status = 'open';
    t.staffUnread = true;
    store.save();
    toUsers(staffIds('tickets'), 'admin:tickets', { id: t.id });
  }
  function clipRestored(c, by) {
    const t = c.ticketId && D.tickets[c.ticketId];
    if (!t) return;
    t.target.restored = Date.now();
    addTicketMessage(t, by, true, 'clip_restored', true);
    t.status = 'resolved';
    t.userUnread = true;
    store.save();
    ticketNotice(t, 'clip_restored');
    io.to('user:' + c.userId).emit('ticket:update', { id: t.id, number: t.number });
    broadcastUser(c.userId);
  }

  return {
    clipRemoved, clipAppealed, clipRestored, realReason,
    createGuestTicket, emailTicket,
    /** a support ticket opened by the app itself for someone (a blue tick request from ReTidl Studio), with its first message */
    createTicket(fields, text) { const t = newTicket({ kind: 'support', ...fields }); addTicketMessage(t, fields.reporterId, false, text); store.save(); return t; },
    attach, banUser, mayLift, isStaff, isFounder, can, staffPerms, givenPerms, setTestGate: (fn) => { testPending = fn; }, STAFF_PERMS, canClearLogs, notify, log, bannedInfo, mutedInfo, checkNotMuted, reactivate, loginBlock, finalizeDelete, deactivate,
    unreadTickets: (uid) => Object.values(D.tickets).filter((t) => t.reporterId === uid && t.userUnread).length,
    staffUnread: () => Object.values(D.tickets).filter((t) => t.status === 'open' && t.staffUnread).length,
  };
};
