// Art (Sosyal → Art, and "Your Art" on profiles): people show their art (one photo + a caption each) and sell
// commissions: what they can draw and the price in Dalga. Ordering pays at once; the Dalga is held by ReTidl until the
// artist delivers (a photo of the finished art + a note) and the buyer accepts it, or 3 days pass after delivery with no
// report. Then the artist gets 70% (ReTidl keeps 30%: CUT). The buyer can report "not completed" any time before that:
// the order waits for ReTidl staff, who pay the artist or give the buyer their Dalga back (Admin → the report ticket).
// The artist can also cancel an order they haven't delivered: the buyer gets everything back.
//   D.art.pieces[id] = { id, uid, photo, caption, at, deleted }
//   D.art.offers[id] = { id, uid, title, desc, price (Dalga), days, at, closed }
//   D.art.orders[id] = { id, offerId, artist, buyer, title, price (Dalga), units, earned, details, status, at,
//                        delivery: { photo, note, at }, doneAt, report: { reason, at }, resolved: { by, how, at } }
//   status: 'paid' (being made) | 'delivered' | 'done' | 'disputed' | 'refunded' | 'cancelled'
//   rating: { stars: 1..5, text, at } (the buyer, once it's done), public: true (the artist shows the finished art on
//   their profile's Commissions, with a watermark and its stars)
const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)
const CUT = 0.3;
const PRICE_MAX = 5000;
const OFFERS_MAX = 6;
const PIECES_PER_DAY = 20;
const AUTO_DAYS = 3;
const DAY = 86400e3;

module.exports = function art({ D, store, fail, str, pub, rels, clips, dalga, notify, safety, toUser, dmNote, origin = SITE_URL }) {
  D.art ||= {};
  D.art.pieces ||= {};
  D.art.offers ||= {};
  D.art.orders ||= {};
  const A = D.art;
  const blocked = (a, b) => rels(a)?.[b] === 'blocked' || rels(b)?.[a] === 'blocked';
  const alive = (u) => u && !u.deleted && !u.deactivated && !u.underage && !(u.bannedUntil && u.bannedUntil > Date.now());
  const kid = (uid) => D.users[uid]?.ageGroup === '10-12';
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const tell = (to, kind, from, extra) => { try { notify?.add(to, kind, from, { art: true }, extra); } catch { /* extra */ } };
  const changed = (o) => { for (const u of [o.artist, o.buyer]) try { toUser?.(u, 'art:order', { id: o.id }); } catch { /* fine */ } };

  const count = (o) => { let n = 0; for (const _ in o || {}) n++; return n; };
  const pieceView = (p, uid) => ({
    id: p.id, user: pub(p.uid), photo: p.photo, caption: p.caption, at: p.at,
    likes: count(p.likes), liked: !!p.likes?.[uid], comments: (p.comments || []).filter((c) => !blocked(uid, c.uid)).length,
    reposts: count(p.reposts), reposted: !!p.reposts?.[uid],
  });
  /** an artist's stars: the average of what buyers gave (one decimal) and how many */
  const ratingOf = (artist) => {
    let sum = 0, n = 0;
    for (const o of Object.values(A.orders)) if (o.artist === artist && o.rating?.stars) { sum += o.rating.stars; n++; }
    return n ? { avg: Math.round((sum / n) * 10) / 10, n } : null;
  };
  /** the finished commissions an artist chose to show */
  const publicOf = (artist) => Object.values(A.orders).filter((o) => o.artist === artist && o.public && o.status === 'done' && o.delivery?.photo).sort((a, b) => (b.doneAt || b.at) - (a.doneAt || a.at));
  const publicView = (o) => ({ id: o.id, title: o.title, photo: o.delivery.photo, stars: o.rating?.stars || null, review: o.rating?.text || '', at: o.doneAt || o.at, artist: pub(o.artist) });
  const offerView = (o) => ({ id: o.id, user: pub(o.uid), title: o.title, desc: o.desc, price: o.price, days: o.days, at: o.at, rating: ratingOf(o.uid) });
  const orderView = (o, uid) => ({
    id: o.id, title: o.title, price: o.price, details: o.details, status: o.status, at: o.at,
    artist: pub(o.artist), buyer: pub(o.buyer), mine: o.buyer === uid ? 'buyer' : 'artist',
    delivery: o.delivery || null, doneAt: o.doneAt || null, report: o.report ? { at: o.report.at } : null,
    autoAt: o.status === 'delivered' && o.delivery ? o.delivery.at + AUTO_DAYS * DAY : null, days: o.days,
    get: Math.round(o.units * (1 - CUT)) / dalga.UNIT, rating: o.rating || null, public: !!o.public,
  });
  // a piece 3 different people reported is hidden until staff look; one you reported is hidden for you
  const shown = (p, viewer) => !p.deleted && (p.uid === viewer || ((!p.hidden || safety.can?.(viewer, 'ban') || safety.can?.(viewer, 'deleteMessages')) && !p.reports?.[viewer]));
  const piecesOf = (uid, viewer = uid) => Object.values(A.pieces).filter((p) => p.uid === uid && shown(p, viewer)).sort((a, b) => b.at - a.at);
  const offersOf = (uid) => Object.values(A.offers).filter((o) => o.uid === uid && !o.closed).sort((a, b) => a.price - b.price);
  const canSee = (viewer, uid) => alive(D.users[uid]) && (viewer === uid || !blocked(viewer, uid));
  const getOrder = (id, uid) => {
    const o = A.orders[String(id || '')];
    if (!o || (uid && o.artist !== uid && o.buyer !== uid)) fail('That commission was not found.');
    return o;
  };

  /** the artist gets 70% (ReTidl keeps 30%) */
  function release(o, why = 'accepted') {
    if (!['paid', 'delivered', 'disputed'].includes(o.status)) return;
    const get = Math.round(o.units * (1 - CUT));
    if (D.users[o.artist]) dalga.refund(o.artist, get, 'art_paid');
    o.status = 'done';
    o.doneAt = Date.now();
    o.how = why;
    tell(o.artist, 'art_paid', o.buyer, { text: String(get / dalga.UNIT) });
    changed(o);
    store.save();
  }
  /** the buyer gets all of it back */
  function giveBack(o, status = 'refunded') {
    if (!['paid', 'delivered', 'disputed'].includes(o.status)) return;
    dalga.refund(o.buyer, o.units, 'art_refund', o.earned || 0);
    o.status = status;
    o.doneAt = Date.now();
    tell(o.buyer, 'art_refund', o.artist, { text: String(o.price) });
    changed(o);
    store.save();
  }
  // delivered and not reported for 3 days: paid out
  setInterval(() => {
    const now = Date.now();
    for (const o of Object.values(A.orders)) if (o.status === 'delivered' && o.delivery && now - o.delivery.at > AUTO_DAYS * DAY) release(o, 'auto');
  }, 30 * 60e3).unref?.();

  function attach(socket, on, uid) {
    // ---- someone's art: their newest pieces and the commissions they offer ("Your Art" on a profile; all: the art page)
    on('art:of', (d) => {
      const other = String(d?.userId || uid);
      if (!canSee(uid, other)) return { pieces: [], count: 0, offers: [] };
      const all = piecesOf(other, uid);
      const pubs = publicOf(other);
      return { pieces: (d?.all ? all.slice(0, 300) : all.slice(0, 6)).map((p) => pieceView(p, uid)), count: all.length, offers: offersOf(other).map(offerView),
        rating: ratingOf(other), commissions: pubs.slice(0, 60).map(publicView), commissionsCount: pubs.length,
        ...(d?.all ? { reposts: Object.values(A.pieces).filter((p) => shown(p, uid) && p.reposts?.[other] && canSee(uid, p.uid)).sort((a, b) => b.reposts[other] - a.reposts[other]).slice(0, 60).map((p) => pieceView(p, uid)) } : {}) };
    });
    // ---- the Art tab: newest art from everyone, and the commissions on offer
    on('art:feed', (d) => {
      const before = Number(d?.before) || Infinity;
      const ok = (x) => canSee(uid, x);
      const pieces = Object.values(A.pieces).filter((p) => shown(p, uid) && p.at < before && ok(p.uid)).sort((a, b) => b.at - a.at).slice(0, 30);
      const offers = d?.before ? [] : Object.values(A.offers).filter((o) => !o.closed && ok(o.uid) && dalga.mayReceive(o.uid)).sort((a, b) => b.at - a.at).slice(0, 40);
      return { pieces: pieces.map((p) => pieceView(p, uid)), offers: offers.map(offerView), more: pieces.length === 30 };
    });
    // ---- Art → Art: a For You feed. Newer first, shaken up a little per person (the same for 6 hours, so pages
    // follow on), never your own or blocked people's; offset: how many were shown already
    on('art:fyp', (d) => {
      const offset = Math.max(0, Math.min(5000, Math.floor(Number(d?.offset) || 0)));
      const seed = uid + ':' + Math.floor(Date.now() / (6 * 3600e3));
      const jitter = (id) => { let h = 2166136261; for (const c of seed + id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 1000) / 1000 * 2 * DAY; };
      const all = Object.values(A.pieces).filter((p) => shown(p, uid) && canSee(uid, p.uid)).map((p) => [p, p.at + jitter(p.id)]).sort((a, b) => b[1] - a[1]);
      const page = all.slice(offset, offset + 12).map(([p]) => pieceView(p, uid));
      return { pieces: page, more: offset + 12 < all.length };
    });
    // ---- one piece of art (a card in a chat)
    on('art:piece:get', (d) => {
      const p = A.pieces[String(d?.id || '')];
      if (!p || p.deleted || !canSee(uid, p.uid)) return { gone: true };
      return { piece: pieceView(p, uid) };
    });
    // ---- one commission (a card in a chat)
    on('art:offer:get', (d) => {
      const o = A.offers[String(d?.id || '')];
      if (!o || o.closed || !canSee(uid, o.uid)) return { gone: true };
      return { offer: offerView(o) };
    });
    // ---- Art → Commissions: every open commission, newest first
    on('art:offers', () => ({ offers: Object.values(A.offers).filter((o) => !o.closed && canSee(uid, o.uid) && dalga.mayReceive(o.uid)).sort((a, b) => b.at - a.at).slice(0, 200).map(offerView) }));
    // ---- likes, comments and reposts on a piece
    const seePiece = (id) => { const p = A.pieces[String(id || '')]; if (!p || p.deleted || !canSee(uid, p.uid)) fail('That art is gone.'); return p; };
    on('art:like', (d) => {
      const p = seePiece(d?.id);
      p.likes ||= {};
      if (p.likes[uid]) delete p.likes[uid];
      else { p.likes[uid] = Date.now(); if (p.uid !== uid) tell(p.uid, 'art_like', uid, { text: p.caption.slice(0, 80) }); }
      store.save();
      return { likes: count(p.likes), liked: !!p.likes[uid] };
    });
    on('art:repost', (d) => {
      const p = seePiece(d?.id);
      if (p.uid === uid) fail("You can't repost your own art.");
      p.reposts ||= {};
      if (p.reposts[uid]) delete p.reposts[uid];
      else { p.reposts[uid] = Date.now(); tell(p.uid, 'art_repost', uid, {}); }
      store.save();
      return { reposts: count(p.reposts), reposted: !!p.reposts[uid] };
    });
    on('art:comments', (d) => {
      const p = seePiece(d?.id);
      return { comments: (p.comments || []).filter((c) => !blocked(uid, c.uid) && alive(D.users[c.uid])).map((c) => ({ ...c, user: pub(c.uid), mine: c.uid === uid })) };
    });
    on('art:comment', (d) => {
      const p = seePiece(d?.id);
      safety.checkNotMuted?.(uid);
      const text = str(d.text, 300);
      if (!text) fail('Write something.');
      const c = { id: newId(), uid, text, at: Date.now() };
      (p.comments ||= []).push(c);
      if (p.comments.length > 500) p.comments.shift();
      if (p.uid !== uid) tell(p.uid, 'art_comment', uid, { text: text.slice(0, 80) });
      store.save();
      return { comment: { ...c, user: pub(uid), mine: true } };
    });
    on('art:uncomment', (d) => {
      const p = seePiece(d?.id);
      const i = (p.comments || []).findIndex((c) => c.id === d.commentId && (c.uid === uid || p.uid === uid || safety.can?.(uid, 'ban')));
      if (i < 0) fail('Comment not found.');
      p.comments.splice(i, 1);
      store.save();
      return { ok: true };
    });
    // ---- your art
    on('art:post', (d) => {
      safety.checkNotMuted?.(uid);
      const day = Date.now() - DAY;
      if (Object.values(A.pieces).filter((p) => p.uid === uid && p.at > day).length >= PIECES_PER_DAY) fail("That's a lot of art for one day. Post more tomorrow!");
      const photo = String(d?.photo || '');
      if (!clips.ownsPhoto(photo, uid)) fail('Choose a photo of your art.');
      clips.takePhoto(photo);
      const p = { id: newId(), uid, photo, caption: str(d.caption, 300).replace(/\n{3,}/g, '\n\n'), at: Date.now() };
      A.pieces[p.id] = p;
      store.save();
      return { piece: pieceView(p, uid) };
    });
    // reported (the report itself goes to staff as a ticket from the app: report:create with artPieceId)
    on('art:piece:report', (d) => {
      const p = A.pieces[String(d?.id || '')];
      if (!p || p.deleted) fail('That art is gone.');
      if (p.uid === uid) fail("You can't report your own art.");
      (p.reports ||= {})[uid] = Date.now();
      if (count(p.reports) >= 3 && !p.hidden) { p.hidden = Date.now(); safety.log?.('system', 'art_hidden', 'user', p.uid, 'art reports', p.id); }
      store.save();
      return { ok: true };
    });
    on('art:delete', (d) => {
      const p = A.pieces[String(d?.id || '')];
      if (!p || p.deleted) fail('That art is gone.');
      if (p.uid !== uid && !safety.can?.(uid, 'ban') && !safety.can?.(uid, 'deleteMessages')) fail("You can't delete this.");
      if (p.uid !== uid) safety.log?.(uid, 'art_delete', 'user', p.uid, '', p.caption || p.id);
      p.deleted = Date.now();
      store.save();
      return { ok: true };
    });
    // ---- commissions you offer: what you can make, the price in Dalga, how many days it takes
    on('art:offer:save', (d) => {
      safety.checkNotMuted?.(uid);
      if (kid(uid)) fail('Commissions are for 13 and over.');
      if (!dalga.mayReceive(uid)) fail('Turn tips back on in your settings to take commissions.');
      const title = str(d.title, 80).replace(/\s+/g, ' ').trim();
      const desc = str(d.desc, 600).replace(/\n{3,}/g, '\n\n');
      const price = Number(d.price);
      const days = Math.max(1, Math.min(60, Math.round(Number(d.days)) || 7));
      if (!title) fail('Say what you can make.');
      if (!Number.isFinite(price) || price < 1 || price > PRICE_MAX || Math.round(price) !== price) fail('Choose a price between 1 and 5000 Dalga.');
      let o = d.id ? A.offers[String(d.id)] : null;
      if (o && o.uid !== uid) fail('That commission was not found.');
      if (!o) {
        if (offersOf(uid).length >= OFFERS_MAX) fail('You can offer up to 6 commissions.');
        o = { id: newId(), uid, at: Date.now() };
        A.offers[o.id] = o;
      }
      Object.assign(o, { title, desc, price, days, closed: undefined });
      store.save();
      return { offer: offerView(o) };
    });
    on('art:offer:close', (d) => {
      const o = A.offers[String(d?.id || '')];
      if (!o || (o.uid !== uid && !safety.can?.(uid, 'ban'))) fail('That commission was not found.');
      o.closed = Date.now();
      store.save();
      return { ok: true };
    });
    // ---- ordering: paid now, held until the art is delivered and accepted
    on('art:order', (d) => {
      const o = A.offers[String(d?.offerId || '')];
      if (!o || o.closed) fail('This commission is not available any more.');
      if (o.uid === uid) fail("You can't order your own commission.");
      if (!canSee(uid, o.uid) || !dalga.mayReceive(o.uid)) fail('This commission is not available any more.');
      if (kid(uid)) fail('Commissions are for 13 and over.');
      if (!dalga.allowed(uid)) fail('Dalga is not open yet.');
      safety.checkNotMuted?.(uid);
      const details = str(d.details, 1000).trim();
      if (!details) fail('Tell the artist what you want.');
      if (Object.values(A.orders).filter((x) => x.buyer === uid && x.artist === o.uid && ['paid', 'delivered', 'disputed'].includes(x.status)).length >= 3) fail('You already have 3 commissions waiting with this artist.');
      const units = o.price * dalga.UNIT;
      const before = D.users[uid].dalgaEarned || 0;
      if (require('./lockdown').noWave) fail('Commissions are turned off.'); // (ReTidl: no Wave)
      dalga.spend(uid, units, 'art_order', o.uid);
      const earned = Math.max(0, before - (D.users[uid].dalgaEarned || 0)); // (clip-earned Dalga that went into it: given back the same way)
      const x = { id: newId(), offerId: o.id, artist: o.uid, buyer: uid, title: o.title, price: o.price, units, earned, days: o.days, details, status: 'paid', at: Date.now() };
      A.orders[x.id] = x;
      safety.log?.(uid, 'dalga_art_order', 'user', o.uid, '', `${o.price} Dalga, ${o.title}`);
      tell(o.uid, 'art_order', uid, { text: o.title });
      // (a message from the buyer in their DM with the artist, so they can talk about it: the commission's card with
      // "Bought your commission" over it, then what they asked for)
      try {
        if (dmNote?.(uid, o.uid, { content: `${origin}/commission/${o.id}`, tag: 'commission' })) dmNote(uid, o.uid, { content: details });
      } catch (e) { console.warn('[art] dm', e.message); }
      changed(x);
      store.save();
      return { order: orderView(x, uid) };
    });
    // the buyer's stars for a finished commission (1–5, a few words); changeable
    on('art:rate', (d) => {
      const o = getOrder(d?.id, uid);
      if (o.buyer !== uid) fail('Only the buyer can rate it.');
      if (o.status !== 'done') fail('You can rate it once it is done.');
      const stars = Math.round(Number(d?.stars));
      if (!(stars >= 1 && stars <= 5)) fail('Choose 1 to 5 stars.');
      const first = !o.rating;
      o.rating = { stars, text: str(d?.text, 300), at: Date.now() };
      if (first) tell(o.artist, 'art_order', uid, { text: `${'★'.repeat(stars)}${'☆'.repeat(5 - stars)} ${o.title}` });
      changed(o);
      store.save();
      return { order: orderView(o, uid) };
    });
    // the artist: show (or hide) the finished art on their profile's Commissions
    on('art:public', (d) => {
      const o = getOrder(d?.id, uid);
      if (o.artist !== uid) fail('Only the artist can do this.');
      if (o.status !== 'done' || !o.delivery?.photo) fail('Only finished commissions can be shown.');
      if (d?.on) o.public = true; else delete o.public;
      changed(o);
      store.save();
      return { order: orderView(o, uid) };
    });
    on('art:orders', () => {
      const list = Object.values(A.orders).filter((o) => o.buyer === uid || o.artist === uid).sort((a, b) => b.at - a.at).slice(0, 100);
      return { orders: list.map((o) => orderView(o, uid)) };
    });
    // the artist: the finished art (a photo) and a note
    on('art:deliver', (d) => {
      const o = getOrder(d?.id, uid);
      if (o.artist !== uid) fail('Only the artist can deliver it.');
      if (o.status !== 'paid') fail('This commission is not waiting for the art.');
      const photo = String(d?.photo || '');
      if (!clips.ownsPhoto(photo, uid)) fail('Add a photo of the finished art.');
      clips.takePhoto(photo);
      o.delivery = { photo, note: str(d.note, 600), at: Date.now() };
      o.status = 'delivered';
      tell(o.buyer, 'art_delivered', uid, { text: o.title });
      changed(o);
      store.save();
      return { order: orderView(o, uid) };
    });
    // the buyer: happy with it (the artist is paid now)
    on('art:accept', (d) => {
      const o = getOrder(d?.id, uid);
      if (o.buyer !== uid) fail('Only the buyer can accept it.');
      if (o.status !== 'delivered') fail('The art has not been delivered yet.');
      release(o, 'accepted');
      return { order: orderView(o, uid) };
    });
    // the buyer: "not completed" (a scam, nothing delivered, not what was ordered): ReTidl staff decide
    on('art:report', (d) => {
      const o = getOrder(d?.id, uid);
      if (o.buyer !== uid) fail('Only the buyer can report it.');
      if (!['paid', 'delivered'].includes(o.status)) fail('This commission is already finished.');
      o.status = 'disputed';
      o.report = { reason: str(d.reason, 1000), at: Date.now() };
      safety.log?.(uid, 'art_report', 'user', o.artist, o.report.reason, o.title);
      tell(o.artist, 'art_disputed', uid, { text: o.title });
      changed(o);
      store.save();
      return { order: orderView(o, uid) };
    });
    // the artist: can't do it (the buyer gets everything back)
    on('art:cancel', (d) => {
      const o = getOrder(d?.id, uid);
      if (o.artist !== uid) fail('Only the artist can cancel it.');
      if (o.status !== 'paid') fail('This commission can not be cancelled now.');
      giveBack(o, 'cancelled');
      return { order: orderView(o, uid) };
    });
    // ---- staff: a reported commission (from its report ticket): pay the artist, or give the buyer their Dalga back
    on('admin:art', (d) => {
      if (!safety.can?.(uid, 'ban') && !safety.can?.(uid, 'tickets')) fail("You don't have permission to do that.");
      const o = getOrder(d?.id);
      if (d.how === 'pay' || d.how === 'refund') {
        if (!['paid', 'delivered', 'disputed'].includes(o.status)) fail('This commission is already finished.');
        o.resolved = { by: uid, how: d.how, at: Date.now() };
        if (d.how === 'pay') release(o, 'staff'); else giveBack(o, 'refunded');
        safety.log?.(uid, 'art_resolve', 'user', d.how === 'pay' ? o.artist : o.buyer, d.how, o.title);
      }
      return { order: { ...orderView(o, o.buyer), report: o.report || null, resolved: o.resolved || null } };
    });
  }
  /** for the report ticket in Admin (server/safety.js) */
  const forTicket = (id) => { const o = A.orders[String(id || '')]; return o ? { ...orderView(o, o.buyer), report: o.report || null, resolved: o.resolved || null } : null; };
  return { attach, forTicket, CUT };
};
