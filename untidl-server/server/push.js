// Phone notifications for the ReTidl mobile app, sent through Expo's push service (which uses Firebase
// Cloud Messaging on Android and APNs on iOS). A phone registers its Expo push token for the session it's
// logged in with (D.sessions[token].push), so logging out of that session stops its notifications.
//
//   messages: DMs and group DMs, and @mentions (@you, @everyone, @here) in server channels
//   notifs:   what the bell lists (a follow, a like, a comment, a friend request…), with an emoji, in their language
//             (not for profile likes and story / bio mentions: those come as a DM message already)
//   calls:    a "call" data message makes the app ring with a full-screen call screen; "call-end" stops it.
//             iPhone can't ring from a silent push (that needs CallKit), so there a call is a normal notification
//             that opens the call's chat, and nothing is sent when it stops ringing.
//
// A phone that has ReTidl open in front of you gets nothing: the app shows it itself.
const EXPO_PUSH = 'https://exp.host/--/api/v2/push/send';
const TOKEN_RE = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,}\]$/;

const prefs = require('./notifprefs');

module.exports = function push({ D, store, rels, isDMish, R, desktopOpen = () => false, apns = { on: false } }) {
  const muted = (uid, cid, kind) => { const v = D.users[uid]?.chatMute?.[cid]?.[kind]; return v === -1 || v > Date.now(); };
  const foreground = new Set(); // session tokens whose app is open on screen right now

  const L = (lang, en, tr) => (lang === 'tr' ? tr : en);
  const uname = (u) => u?.displayName || u?.username || 'ReTidl';

  /** The phones (logged-in sessions with a push token) of a user, except ones open on screen. */
  // uid -> session tokens with a phone token: scanning every session for each notification froze the server when
  // many went out at once (lives opening: one per reminder). Rebuilt every 30 s or when a phone registers; each
  // entry is checked again when used.
  let pushIdx = null, pushIdxAt = 0;
  function pushIndex() {
    if (pushIdx && Date.now() - pushIdxAt < 30e3) return pushIdx;
    pushIdx = new Map();
    for (const t in D.sessions) {
      const u = D.sessions[t]?.push ? D.tokens[t] : null;
      if (!u) continue;
      let l = pushIdx.get(u);
      if (!l) pushIdx.set(u, (l = []));
      l.push(t);
    }
    pushIdxAt = Date.now();
    return pushIdx;
  }
  function devicesOf(uid, quietable = true) {
    const out = [];
    // "No phone notifications while the PC app is open" (Settings → Notifications; off unless turned on). Calls still ring.
    if (quietable && D.users[uid]?.quietWhenPC && desktopOpen(uid)) return out;
    for (const t of pushIndex().get(uid) || []) {
      const s = D.sessions[t];
      if (s?.push && D.tokens[t] === uid && !foreground.has(t)) out.push({ session: t, to: s.push, lang: s.pushLang, ios: s.pushOS === 'ios', voip: s.pushOS === 'ios' ? s.voip || null : null });
    }
    return out;
  }

  async function send(list) {
    for (let i = 0; i < list.length; i += 100) {
      const batch = list.slice(i, i + 100);
      try {
        const r = await fetch(EXPO_PUSH, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(batch.map(({ session, ...m }) => m)),
          signal: AbortSignal.timeout(10000),
        });
        const j = await r.json().catch(() => null);
        // phones that uninstalled the app: forget their token
        (j?.data || []).forEach((res, k) => {
          if (res?.details?.error === 'DeviceNotRegistered') {
            const s = D.sessions[batch[k].session];
            if (s) { delete s.push; store.save(); }
          }
        });
      } catch (e) {
        console.warn('[push]', e.message);
      }
    }
  }

  function attach(socket, on, uid) {
    // iPhone: the token for VoIP pushes, so calls ring as real phone calls (CallKit; server/apns.js)
    on('push:voip', (d) => {
      const tok = typeof d.token === 'string' ? d.token.trim().toLowerCase() : '';
      const s = D.sessions[socket.data.token];
      if (!s) return;
      if (!/^[0-9a-f]{64,200}$/.test(tok)) { delete s.voip; store.save(); return; }
      for (const x of Object.values(D.sessions)) if (x !== s && x.voip === tok) delete x.voip;
      if (s.voip !== tok) { s.voip = tok; store.touch(); }
    });
    on('push:register', (d) => {
      const tok = typeof d.token === 'string' ? d.token.trim() : '';
      const s = D.sessions[socket.data.token];
      if (!s) return;
      if (!TOKEN_RE.test(tok)) { delete s.push; store.save(); return; }
      // one token belongs to one phone: if it was registered under another session (old login), move it here
      for (const x of Object.values(D.sessions)) if (x !== s && x.push === tok) delete x.push;
      s.push = tok;
      pushIdx = null;
      s.pushLang = d.lang === 'tr' ? 'tr' : 'en';
      s.pushOS = d.platform === 'ios' ? 'ios' : 'android';
      s.client = s.client || (d.platform === 'ios' ? 'ReTidl iOS' : 'ReTidl Android');
      store.touch(); // (light: the phone sends it again every time the app starts)
    });
    // the app tells us when it's on screen (then it shows things itself) or in the background
    on('push:active', (d) => {
      socket.data.foreground = !!d.active;
      if (d.active) foreground.add(socket.data.token);
      else foreground.delete(socket.data.token);
    });
    socket.on('disconnect', () => { if (socket.data.foreground) foreground.delete(socket.data.token); });
  }

  /** A new chat message: notify DM recipients and mentioned people. */
  function message(c, m) {
    if (!c || !['default', 'profile_like', 'story_mention', 'bio_mention'].includes(m.type)) return;
    const author = D.users[m.authorId];
    if (!author) return;
    let targets = [];
    // (which switch in Settings → Notifications a push for this person answers to)
    let catOf = () => (m.type === 'profile_like' ? 'likes' : m.type === 'story_mention' || m.type === 'bio_mention' ? 'mentions' : 'dms');
    if (isDMish(c)) targets = c.recipients.filter((r) => r !== m.authorId);
    else {
      const srv = D.servers[c.serverId];
      if (!srv) return;
      const text = m.content || '';
      const all = !!m.everyone; // (set only when the sender may use @everyone / @here in this channel)
      const roles = new Set(m.roleMentions || []); // (tagged roles: their members)
      targets = srv.members.filter((u) => u !== m.authorId && D.users[u] && (all || (srv.memberRoles?.[u] || []).some((r) => roles.has(r)) || new RegExp(`@${D.users[u].username.replace(/\./g, '\\.')}(?![a-zA-Z0-9_.])`, 'i').test(text)));
      targets = targets.filter((u) => R.hasIn(srv, u, c, 'viewChannel'));
      // (named or in a tagged role: a mention; only through @everyone / @here: that switch)
      catOf = (u) => ((srv.memberRoles?.[u] || []).some((r) => roles.has(r)) || new RegExp(`@${D.users[u].username.replace(/\./g, '\\.')}(?![a-zA-Z0-9_.])`, 'i').test(text) ? 'mentionsServer' : 'everyone');
    }
    const list = [];
    for (const uid of targets) {
      const u = D.users[uid];
      if (!u || u.deleted || u.status === 'dnd' || rels(uid)[m.authorId] === 'blocked') continue;
      if (muted(uid, c.id, 'messages')) continue; // (this chat's messages are muted)
      if (!prefs.allowed(u, catOf(uid), 'push')) continue;
      for (const dev of devicesOf(uid)) {
        const lang = dev.lang;
        const where = c.type === 'dm' ? '' : c.type === 'group' ? ` (${c.name || L(lang, 'Group', 'Grup')})` : ` (#${c.name}, ${D.servers[c.serverId]?.name || ''})`;
        const body = m.type === 'bio_mention' ? L(lang, 'Tagged you in their bio', 'Biyografisinde senden bahsetti')
          : m.type === 'story_mention' ? L(lang, 'Mentioned you in their story', 'Hikayesinde senden bahsetti')
          : m.type === 'profile_like' ? L(lang, 'Liked your profile', 'Profilini beğendi')
          : m.e2e && !m.content ? L(lang, '🔒 Encrypted message', '🔒 Şifreli mesaj') // (end-to-end encrypted: nobody but the chat can read it)
          : m.content ? m.content.replace(/<:([a-z0-9_]{2,32}):[a-f0-9]{40}\.[a-z]+>/gi, ':$1:').slice(0, 180) // (custom emoji as :name:)
          : m.poll ? L(lang, `Poll: ${m.poll.question}`, `Anket: ${m.poll.question}`)
          : m.gift ? L(lang, 'Sent a gift', 'Bir hediye gönderdi')
          : m.sticker ? L(lang, 'Sent a sticker', 'Bir çıkartma gönderdi')
          : m.gif ? L(lang, 'Sent a GIF', 'Bir GIF gönderdi')
          : m.voice ? L(lang, 'Sent a voice message', 'Sesli mesaj gönderdi')
          : m.video ? L(lang, 'Sent a video', 'Bir video gönderdi') : L(lang, 'Sent an image', 'Bir görsel gönderdi');
        list.push({
          session: dev.session, to: dev.to, title: uname(author) + where, body, sound: 'default', priority: 'high',
          channelId: 'messages', data: { type: 'message', channelId: c.id, serverId: c.serverId || null },
        });
      }
    }
    if (list.length) send(list);
  }

  /** a VoIP push to an iPhone; a token Apple says is gone is forgotten (the phone sends a new one when it opens) */
  function ringVoip(dev, payload) {
    apns.voip(dev.voip, payload).then((r) => {
      if (r.ok) return;
      if (r.status === 410 || /BadDeviceToken|Unregistered|DeviceTokenNotForTopic/.test(r.reason)) {
        const s = D.sessions[dev.session];
        if (s && s.voip === dev.voip) { delete s.voip; store.touch(); }
      } else console.warn('[apns] call push failed:', r.status, r.reason);
    });
  }

  /** Calls: ring phones of people who started ringing, stop phones of people who stopped. */
  function call(c, callObj, prevRinging) {
    const now = new Set(callObj ? callObj.ringing : []);
    const list = [];
    for (const uid of now) {
      if (prevRinging.has(uid)) continue;
      const u = D.users[uid];
      if (!u || u.deleted || u.status === 'dnd') continue;
      const caller = D.users[callObj.startedBy];
      for (const dev of devicesOf(uid, false)) {
        const group = c.type === 'group' ? c.name || L(dev.lang, 'Group', 'Grup') : null;
        const name = group ? `${uname(caller)} (${group})` : uname(caller);
        if (dev.ios && dev.voip && apns.on) { ringVoip(dev, { type: 'call', channelId: c.id, name }); continue; }
        if (dev.ios) {
          list.push({
            session: dev.session, to: dev.to, priority: 'high', ttl: 30, sound: 'default',
            title: group ? `📞 ${group}` : `📞 ${uname(caller)}`,
            body: group ? L(dev.lang, `${uname(caller)} is calling the group! 🔔 Tap to join 🎧`, `${uname(caller)} grubu arıyor! 🔔 Katılmak için dokun 🎧`)
              : L(dev.lang, `${uname(caller)} is calling you! 🔔 Tap to answer 📲`, `${uname(caller)} seni arıyor! 🔔 Açmak için dokun 📲`),
            data: { type: 'call', channelId: c.id },
          });
          continue;
        }
        list.push({
          session: dev.session, to: dev.to, priority: 'high', ttl: 30,
          data: {
            type: 'call', channelId: c.id, name, avatar: caller?.avatar || null,
            text: JSON.stringify({ incoming: group ? L(dev.lang, '📞 Group call 🔔', '📞 Grup araması 🔔') : L(dev.lang, '📞 Incoming voice call 🔔', '📞 Gelen sesli arama 🔔'), accept: L(dev.lang, '✅ Accept', '✅ Kabul et'), decline: L(dev.lang, '❌ Decline', '❌ Reddet') }),
          },
        });
      }
    }
    for (const uid of prevRinging) {
      if (now.has(uid)) continue;
      // it stopped ringing for them without them answering: a missed call (it shows on every phone of theirs)
      const answered = callObj?.participants?.has?.(uid) || callObj?.declined?.has?.(uid); // (answered, or said no)
      const by = D.users[callObj?.startedBy] || null;
      for (const dev of devicesOf(uid, false)) {
        if (!dev.ios) list.push({ session: dev.session, to: dev.to, priority: 'high', ttl: 60, data: { type: 'call-end', channelId: c.id } });
        // (iPhone: stop the phone's own call screen ringing; never for a call they answered, which must go on)
        else if (dev.voip && apns.on && !callObj?.participants?.has?.(uid) && !callObj?.declined?.has?.(uid)) ringVoip(dev, { type: 'call-end', channelId: c.id });
        if (!answered && by && D.users[uid]?.status !== 'dnd') {
          list.push({
            session: dev.session, to: dev.to, priority: 'high', sound: 'default', channelId: 'messages',
            title: L(dev.lang, '📵 Missed call', '📵 Cevapsız arama'),
            body: c.type === 'group' ? L(dev.lang, `${uname(by)} called ${c.name || 'the group'} 👥`, `${uname(by)} ${c.name || 'grubu'} aradı 👥`) : L(dev.lang, `${uname(by)} called you 😢 Call back? 📞`, `${uname(by)} seni aradı 😢 Geri ara? 📞`),
            data: { type: 'message', channelId: c.id },
          });
        }
      }
    }
    if (list.length) send(list);
  }

  // what the bell lists, as a phone notification: [emoji, English, Turkish] ({n}: who, {t}: the words)
  const NOTIF = {
    follow: ['👤', '{n} started following you', '{n} seni takip etmeye başladı'],
    live: ['🔴', '{n} is LIVE now', '{n} şu an canlı yayında'],
    lives_open: ['🎄', 'LIVE is here! You got {t} Wave for waiting 🎁', 'CANLI yayınlar geldi! Beklediğin için {t} Dalga kazandın 🎁'],
    unreads_activity: ['💬', 'You have {t} new UnReads notifications', "UnReads'te {t} yeni bildirimin var"],
    friend_request: ['🤝', '{n} sent you a friend request', '{n} sana arkadaşlık isteği gönderdi'],
    friend_accept: ['🎉', '{n} accepted your friend request', '{n} arkadaşlık isteğini kabul etti'],
    ft_reward: ['🌊', 'You won {t} Dalga on FriendTidl!', "FriendTidl'da {t} Dalga kazandın!"],
    irl_like: ['❤️', '{n} liked your IRL photos', '{n} IRL fotoğraflarını beğendi'],
    rs_like: ['❤️', '{n} liked your pin', '{n} pinini beğendi'],
    rs_save: ['📌', '{n} saved your pin', '{n} pinini kaydetti'],
    rs_comment: ['💬', '{n} commented on your pin: {t}', '{n} pinine yorum yaptı: {t}'],
    art_like: ['❤️', '{n} liked your art', '{n} sanatını beğendi'],
    art_comment: ['💬', '{n} commented on your art: {t}', '{n} sanatına yorum yaptı: {t}'],
    art_repost: ['🔁', '{n} reposted your art', '{n} sanatını yeniden paylaştı'],
    art_order: ['🎨', '{n} ordered a commission: {t}', '{n} bir sipariş verdi: {t}'],
    art_delivered: ['🎨', '{n} delivered your commission: {t}', '{n} siparişini teslim etti: {t}'],
    art_paid: ['🌊', 'Commission done! You got {t} Dalga', 'Sipariş tamam! {t} Dalga kazandın'],
    art_refund: ['↩️', 'You got {t} Dalga back for a commission', 'Bir sipariş için {t} Dalga geri aldın'],
    art_disputed: ['⚠️', '{n} reported a commission as not completed: {t}', '{n} bir siparişi tamamlanmadı olarak bildirdi: {t}'],
    irl_comment: ['💬', '{n} commented on your IRL photos: {t}', '{n} IRL fotoğraflarına yorum yaptı: {t}'],
    ft_match: ['🤝', 'Found Friend! You and {n} are friends now', 'Arkadaş Bulundu! {n} ile artık arkadaşsınız'],
    clip_like: ['❤️', '{n} liked your clip', '{n} klibini beğendi'],
    clip_comment: ['💬', '{n} commented: {t}', '{n} yorum yaptı: {t}'],
    comment_reply: ['↩️', '{n} replied: {t}', '{n} yanıtladı: {t}'],
    comment_like: ['💗', '{n} liked your comment', '{n} yorumunu beğendi'],
    clip_repost: ['🔁', '{n} reposted your clip', '{n} klibini yeniden paylaştı'],
    clip_mention: ['📣', '{n} tagged you in a clip', '{n} bir klipte seni etiketledi'],
    story_like: ['💖', '{n} liked your story', '{n} hikayeni beğendi'],
    clip_approved: ['✅', 'Your clip is live! 🎬', 'Klibin yayında! 🎬'],
    clip_rejected: ['❌', "Your clip wasn't approved", 'Klibin onaylanmadı'],
    clip_censored: ['⚠️', 'Part of your clip was hidden', 'Klibinin bir kısmı gizlendi'],
    mod_of_month: ['🏆', "You're the moderator of the month! 🎉", 'Ayın moderatörü sensin! 🎉'],
  };
  /** a new notification (server/notifs.js add): to their phones, unless open on screen or Do Not Disturb */
  function notif(to, n) {
    const k = NOTIF[n.kind];
    const u = D.users[to];
    if (!k || !u || u.deleted || u.status === 'dnd') return;
    const from = n.from ? D.users[n.from] : null;
    const list = [];
    for (const dev of devicesOf(to)) {
      const line = L(dev.lang, k[1], k[2]).replace('{n}', from ? uname(from) : 'ReTidl').replace('{t}', String(n.text || '').slice(0, 140));
      list.push({
        session: dev.session, to: dev.to, title: `${k[0]} ReTidl`, body: line, sound: 'default', priority: 'high',
        channelId: 'messages', data: { type: 'notif', kind: n.kind, clip: (n.clip && typeof n.clip === 'object' ? n.clip.id : n.clip) || null, live: n.live || null, from: n.from || null },
      });
    }
    if (list.length) send(list);
  }

  return { attach, message, call, notif };
};
