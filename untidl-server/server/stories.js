// Stories: a photo or a short video your friends can see for 24 hours.
//
// The app bakes the photo, its filter and the text written on it into one picture. Things that move or mean
// something stay separate and are laid over it when it is shown:
//   D.stories[id] = { id, userId, image, stickers: [{ url, x, y, w, ratio }], mentions: [{ userId, x, y }],
//     createdAt, expiresAt, views: { uid: at } }
// A story can also be a clip someone wants their friends to see: then it has no picture of its own, only
// clip: <clip id>, and shows that clip for as long as the clip is live.
// A video story: the video is uploaded first (POST /api/stories/upload, the file is the request body), then
// story:post names that upload. It is converted like a clip (server/clips.js, one MP4) and only shows once that
// is done: until then the story has processing: true and nobody is told about it.
//   video: <key of data/clips/<key>.mp4 and .jpg>, duration, filter: { name, bright, contrast } (applied when
//   shown), overlay: a see-through picture with the text written on the video, laid over it
// A song can play with a photo or video story (Deezer's 30-second preview, played through /musicpreview like the
// profile songs, so nothing is baked into the file):
//   music: { id (Deezer track), name, artist, icon (/musicart cover), start (second of the preview it starts at),
//   volume 0..1 }   videoVolume: 0..1, how loud the video's own sound is (video stories)
// A reply to a story is an ordinary message in the DM with storyId set, so the chat can show which story it answers.
//   stickers  GIFs (KLIPY only): centre x, y and width as parts of the picture (0..1), ratio = height / width
//   mentions  friends named on the story; they get a notice, and their name on the picture opens their profile
// Who sees a story: its owner and the owner's friends (not people either side has blocked). It is gone after
// 24 hours, and its picture file is then removed by the ordinary clean-up of unused pictures.
const DAY = 86400e3;
const MAX_ACTIVE = 10;
const VIDEO_SECONDS = 30;   // a longer video is cut here
const FILTERS = ['none', 'bw', 'warm', 'cool', 'vivid', 'fade', 'dark'];
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

module.exports = function stories({ D, store, fail, str, pub, rels, toUsers, imageData, safety, isGifUrl, releaseMedia, clipBrief, dmNote, clips, checkSendRate, perks, notify }) {
  D.stories ||= {};
  const alive = (s) => s.expiresAt > Date.now();
  const live = (s) => alive(s) && !s.processing;
  const friendsOf = (uid) => Object.entries(rels(uid)).filter(([, t]) => t === 'friend').map(([id]) => id);
  const canSee = (uid, s) => s.userId === uid || (rels(uid)[s.userId] === 'friend' && rels(s.userId)[uid] !== 'blocked');
  const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
  /** the song of a story, made safe (null when there is none) */
  const songOf = (m) => {
    const id = Math.round(Number(m?.id));
    if (!m || !Number.isSafeInteger(id) || id <= 0) return null;
    return {
      id, name: str(m.name, 80) || '?', artist: str(m.artist, 60), icon: typeof m.icon === 'string' && /^\/musicart\/[a-f0-9]{32}\.jpg$/.test(m.icon) ? m.icon : null,
      start: Math.round(num(m.start, 0, 29, 0) * 10) / 10, volume: Math.round(num(m.volume, 0, 1, 0.8) * 100) / 100,
    };
  };

  function remove(s) {
    delete D.stories[s.id];
    store.save();
    releaseMedia?.(s.image, s.overlay);
    if (s.video) clips.removeStoryVideo(s.video);
  }
  // a video that was still being converted when the server stopped: its upload is gone
  for (const s of Object.values(D.stories)) if (s.processing) remove(s);
  // uploaded videos waiting for their story:post (dropped if that never comes)
  const uploads = new Map(); // id -> { uid, file, at }
  setInterval(() => { for (const [id, u] of uploads) if (Date.now() - u.at > 15 * 60e3) { uploads.delete(id); fs.promises.unlink(u.file).catch(() => {}); } }, 60e3).unref();
  /** tell the friends there is something new, and everyone mentioned gets a notice in their DM with a link to the story */
  const announce = (s, friends) => {
    toUsers([s.userId, ...friends], 'stories:new', { userId: s.userId });
    for (const id of new Set(s.mentions.map((m) => m.userId))) { dmNote?.(s.userId, id, { type: 'story_mention', content: s.id }); notify?.add(id, 'story_mention', s.userId, { story: s.id }); }
  };
  // stories past their 24 hours
  setInterval(() => { for (const s of Object.values(D.stories)) if (!alive(s)) remove(s); }, 10 * 60e3).unref();

  const view = (s, uid) => ({
    id: s.id, image: s.image, stickers: s.stickers, createdAt: s.createdAt, expiresAt: s.expiresAt,
    ...(s.music ? { music: s.music } : {}), ...(s.videoVolume !== undefined ? { videoVolume: s.videoVolume } : {}),
    ...(s.clip ? { clip: clipBrief(s.clip) || { gone: true } } : {}),
    ...(s.video ? { video: { src: `/clips/${s.video}.mp4`, thumb: `/clips/${s.video}.jpg`, duration: s.duration || 0 }, overlay: s.overlay || null, filter: s.filter || null } : {}),
    mentions: s.mentions.map((m) => ({ user: pub(m.userId), x: m.x, y: m.y })).filter((m) => m.user),
    seen: s.userId === uid || !!s.views[uid], liked: !!s.likes?.[uid],
    ...(s.userId === uid ? { mine: true, views: Object.keys(s.views).length, likes: Object.keys(s.likes || {}).length } : {}),
  });

  function attach(socket, on, uid) {
    // everyone whose stories I can see right now, mine first, then the ones I have not watched yet
    on('stories:list', () => {
      const groups = new Map();
      for (const s of Object.values(D.stories).sort((a, b) => a.createdAt - b.createdAt)) {
        if (!live(s) || !canSee(uid, s) || !D.users[s.userId] || D.users[s.userId].deleted || D.users[s.userId].bannedUntil > Date.now()) continue;
        if (!groups.has(s.userId)) groups.set(s.userId, { user: pub(s.userId), stories: [] });
        groups.get(s.userId).stories.push(view(s, uid));
      }
      const rank = (g) => (g.user.id === uid ? 0 : g.stories.some((x) => !x.seen) ? 1 : 2);
      return { groups: [...groups.values()].sort((a, b) => rank(a) - rank(b) || b.stories[b.stories.length - 1].createdAt - a.stories[a.stories.length - 1].createdAt) };
    });

    on('story:post', (d) => {
      safety.checkNotMuted(uid);
      if (D.users[uid].needsEmail) fail('Add an email address to keep using ReTidl.');
      if (Object.values(D.stories).filter((s) => s.userId === uid && alive(s)).length >= MAX_ACTIVE) fail('You already have 10 stories up. Delete one or wait until one ends.');
      const clip = d.clipId ? clipBrief(String(d.clipId)) : null;
      if (d.clipId && (!clip || !clips.canShare(clip.id, uid))) fail('That clip is not available.');
      const up = !clip && d.videoId ? uploads.get(String(d.videoId)) : null;
      if (d.videoId && !clip && up?.uid !== uid) fail('That upload is gone. Choose the video again.');
      if (!clip && !up && (typeof d.image !== 'string' || !d.image.startsWith('data:image/'))) fail('Invalid image.');
      const image = clip || up ? null : imageData(d.image, 3 * 1024 * 1024, uid);
      const video = up ? {
        video: crypto.randomBytes(16).toString('hex'), processing: true,
        overlay: typeof d.overlay === 'string' && d.overlay.startsWith('data:image/') ? imageData(d.overlay, 2 * 1024 * 1024, uid) : null,
        filter: { name: FILTERS.includes(d.filter?.name) ? d.filter.name : 'none', bright: num(d.filter?.bright, 50, 150, 100), contrast: num(d.filter?.contrast, 50, 150, 100) },
      } : {};
      if (up) uploads.delete(String(d.videoId));
      const friends = new Set(friendsOf(uid));
      const s = {
        id: store.id(), userId: uid, image, ...(clip ? { clip: clip.id } : {}), ...video, createdAt: Date.now(), expiresAt: Date.now() + DAY, views: {},
        ...(!clip && songOf(d.music) ? { music: songOf(d.music) } : {}),
        ...(up && d.videoVolume !== undefined ? { videoVolume: Math.round(num(d.videoVolume, 0, 1, 1) * 100) / 100 } : {}),
        stickers: (Array.isArray(d.stickers) ? d.stickers : []).slice(0, 5).filter((x) => x && typeof x.url === 'string' && isGifUrl(x.url))
          .map((x) => ({ url: x.url.slice(0, 400), x: num(x.x, 0, 1, 0.5), y: num(x.y, 0, 1, 0.5), w: num(x.w, 0.1, 0.95, 0.4), ratio: num(x.ratio, 0.2, 5, 1) })),
        mentions: (Array.isArray(d.mentions) ? d.mentions : []).slice(0, 5).filter((x) => x && friends.has(x.userId) && !(D.users[x.userId]?.bannedUntil > Date.now()))
          .map((x) => ({ userId: x.userId, x: num(x.x, 0, 1, 0.5), y: num(x.y, 0, 1, 0.5) })),
      };
      D.stories[s.id] = s;
      store.save();
      if (!up) { announce(s, friends); return { story: view(s, uid) }; }
      // the video is converted first; the story goes up (and its 24 hours start) when that is done
      clips.storyVideo(up.file, s.video, perks?.(uid)?.storySec || VIDEO_SECONDS).then((r) => { // (30 seconds, more with a supporter tier)
        fs.promises.unlink(up.file).catch(() => {});
        if (!D.stories[s.id]) return clips.removeStoryVideo(s.video); // deleted meanwhile
        if (!r.ok) { remove(s); return toUsers([uid], 'story:failed', { reason: r.reason }); }
        delete s.processing;
        s.duration = r.duration;
        s.createdAt = Date.now();
        s.expiresAt = Date.now() + DAY;
        store.save();
        announce(s, friendsOf(uid));
      });
      return { processing: true };
    });

    // enough of a story to show a card for it in a chat (someone shared its link): only if I may see the story
    on('story:peek', (d) => {
      const s = D.stories[d.id];
      if (!s || !live(s) || !canSee(uid, s)) fail('That story is gone, or you cannot see it.');
      return { id: s.id, user: pub(s.userId), thumb: s.image || (s.video ? `/clips/${s.video}.jpg` : clipBrief(s.clip)?.thumb) || null, createdAt: s.createdAt };
    });
    // a reply to a friend's story: a message in the DM with them that remembers which story it answers
    on('story:reply', (d) => {
      const s = D.stories[d.id];
      if (!s || !live(s) || !canSee(uid, s) || s.userId === uid) fail('That story is gone, or you cannot see it.');
      safety.checkNotMuted(uid);
      checkSendRate(uid);
      const text = str(d.text, 500);
      // (a GIF can be the reply, with or without words)
      const gif = d.gif && typeof d.gif.url === 'string' && isGifUrl(d.gif.url) ? { url: d.gif.url.slice(0, 400), w: Math.min(4000, Number(d.gif.w) || 0), h: Math.min(4000, Number(d.gif.h) || 0), title: '' } : null;
      if (!text && !gif) fail('Message is empty.');
      const message = dmNote(uid, s.userId, { content: text, storyId: s.id, ...(gif ? { gif } : {}) });
      if (!message) fail('Your message could not be delivered.');
      return { message };
    });
    // a like on a friend's story: only the owner sees who liked it (in the "seen by" list)
    on('story:like', (d) => {
      const s = D.stories[d.id];
      if (!s || !live(s) || !canSee(uid, s) || s.userId === uid) fail('That story is gone, or you cannot see it.');
      s.likes ||= {};
      if (d.on) { s.likes[uid] = Date.now(); if (!s.views[uid]) s.views[uid] = Date.now(); } else delete s.likes[uid];
      store.save();
      if (d.on) notify?.add(s.userId, 'story_like', uid, { story: s.id });
      else notify?.remove(s.userId, 'story_like', uid, { story: s.id });
      return { liked: !!s.likes[uid] };
    });
    on('story:view', (d) => {
      const s = D.stories[d.id];
      if (!s || !live(s) || !canSee(uid, s) || s.userId === uid || s.views[uid]) return;
      s.views[uid] = Date.now();
      store.save();
    });
    on('story:viewers', (d) => {
      const s = D.stories[d.id];
      if (!s || s.userId !== uid) fail('That story is gone.');
      // (the people who liked it first, then the newest viewers)
      return { users: Object.entries(s.views).sort((a, b) => (!!s.likes?.[b[0]] - !!s.likes?.[a[0]]) || b[1] - a[1]).map(([id]) => (pub(id) ? { ...pub(id), likedStory: !!s.likes?.[id] } : null)).filter(Boolean) };
    });
    on('story:delete', (d) => {
      const s = D.stories[d.id];
      if (!s || (s.userId !== uid && !safety.can(uid, 'deleteMessages'))) fail('That story is gone.');
      if (s.userId !== uid) safety.log(uid, 'story_delete', 'user', s.userId);
      remove(s);
      toUsers([s.userId, ...friendsOf(s.userId)], 'stories:new', { userId: s.userId });
    });
  }

  /** the video of a story goes up as the body of a plain request (like a clip); story:post then turns it into a story */
  function routes(app) {
    app.post('/api/stories/upload', (req, res) => {
      const say = (code, error) => { if (!res.headersSent) res.status(code).json({ error }); };
      const uid = D.tokens[String(req.headers.authorization || '').replace(/^Bearer /, '')];
      const u = uid && D.users[uid];
      if (!u || u.deleted || u.deactivated || safety.bannedInfo(u)) return say(401, 'Not logged in.');
      try { safety.checkNotMuted(uid); } catch (e) { return say(403, e.expose ? e.message : 'Something went wrong.'); }
      const tooBig = `Videos can be up to ${Math.round(clips.maxBytes / 1048576)} MB.`;
      if (Number(req.headers['content-length']) > clips.maxBytes) return say(413, tooBig);
      if ([...uploads.values()].filter((x) => x.uid === uid).length >= 2) return say(429, 'Wait a moment and try again.');
      const id = crypto.randomBytes(12).toString('hex');
      const file = path.join(clips.tmpDir, 'story-' + id);
      const out = fs.createWriteStream(file);
      let size = 0, dead = false;
      const abort = (code, msg) => { if (dead) return; dead = true; req.unpipe(out); out.destroy(); fs.promises.unlink(file).catch(() => {}); say(code, msg); req.resume(); };
      req.on('data', (chunk) => { size += chunk.length; if (size > clips.maxBytes) abort(413, tooBig); });
      req.on('aborted', () => abort(400, 'Upload cancelled.'));
      out.on('error', () => abort(500, 'Something went wrong.'));
      out.on('finish', () => {
        if (dead) return;
        if (size < 1000) return abort(400, 'That file is not a video we can read.');
        uploads.set(id, { uid, file, at: Date.now() });
        res.json({ videoId: id });
      });
      req.pipe(out);
    });
  }

  return { attach, routes, removeUser: (uid) => { for (const s of Object.values(D.stories)) { if (s.userId === uid) remove(s); else { delete s.views[uid]; s.mentions = s.mentions.filter((m) => m.userId !== uid); } } } };
};
