// Clips: short vertical videos with a feed (Home → Klipler).
//
// A clip goes:  upload → "processing" (converted to WebM, one at a time) → "review" (only its uploader sees it)
//   → "approved" by a moderator (feed + public profile) or "rejected" with a reason (stays visible to the uploader).
// ReTidl staff who review clips (and tutorials) skip the review, and so does anyone "trusted": 5 or more approved
// clips and none rejected (a rejection takes it away until staff approve it on appeal).
// A clip that several different people report goes back to "review" until a moderator looks.
//
// Every clip is kept twice: <key>.webm (VP9, smaller; Android, Windows, most browsers) and <key>.mp4 (H.264, for
// iPhones and iPads, which cannot play WebM). The app offers both and the device picks the one it can play.
//
// A clip can also be a set of photos (up to 20) that you swipe sideways through: then it has photos: [urls of
// pictures in data/media] and no video files (no key). Everything else (review, feed, likes, comments) is the same.
//
// D.clips[id] = { id, key, userId, caption, status, reason, createdAt, approvedAt, reviewedBy, duration, size,
//   stats: { views, watch, done, skips }, likes: { uid: at }, reports: { uid: reason },
//   reposts: { uid: { at, text } }   people who reposted it, each with an optional line of their own: it shows
//     on their profile and ranks higher for their friends (older data has just the time: { uid: at })
//   pinned: commentId      the one comment the uploader pinned to the top
//   comments: [{ id, userId, text, at, gif?: { url, w, h }, image?: url, replyTo?, likes?: { uid: at }, reports?: { uid: reason }, hidden? }] }
//     newest last; replyTo = the comment it answers; the uploader and moderators can delete any of them
//   key: random name of the files in data/clips (<key>.webm, <key>.jpg); nobody can guess a clip that is not shown to them
//   stats.watch: sum of the watched part (0..1) of every view; watch / views = how well the clip holds people
// D.clipSeen[uid] = { clipId: at }   what someone has watched, so the feed shows new things (they can clear it)
// D.clipSkip[uid] = { uploaderId: n } "not interested" taps: that uploader's clips rank lower for this person
//   (a dislike counts half of one)
// c.dislikes = { uid: at }: the clip is buried for them, and many dislikes lower it for everyone. Everyone sees how many
//
// Tutorials (Clips → Eğitimler) are clips too, with tutorial: { title, platform: 'mobile' | 'pc' }. Only staff with
// the "tutorials" permission post them; they skip the review, may be longer and larger (TUTORIAL), and never
// show in the feed, in My Clips or on a profile: only in the Tutorials tab.
//
// Config (accord.config.json → "clips", all optional): { maxMB, maxSeconds, perDay, minAccountHours, ffmpeg }
const fs = require('fs');
const HT = require('./hashtags');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const REPORTS_TO_HIDE = 4;    // reports from different people that send a clip back to review
const SEEN_KEPT = 600;        // watched clips remembered per person
const FEED_BATCH = 8;
// (added to the founder's clips' score. It was 3.5, more than a clip everyone watches to the end gets, so the founder's
// clips took the top of every feed and nobody else's got seen; now a nudge, and at most one of theirs per batch)
const FOUNDER_BOOST = 0.6;
const FOUNDER_PER_BATCH = 1;
// Cold start: the ranking learns from how people watch a clip, so a clip almost nobody has seen can't win a place on
// its score (and without views it never gets a score). Of every batch, COLD_SLOTS places go to clips with fewer than
// COLD_VIEWS views, the ones with the fewest first (never watched before all), so every clip is tried with real people.
const COLD_SLOTS = 3;
const COLD_VIEWS = 30;
const COLD_AT = [1, 4, 6]; // (where they go in the batch: not side by side)
// Someone whose taste is known (server/cliptaste.js): most of the batch is chosen for them, one new clip that needs
// views and one clip from outside what they usually watch (so the feed doesn't close in on itself) are put in
const KNOWN_COLD_AT = [4];
const EXPLORE_AT = [6];
const UNCLAIMED = /^ut_[a-f0-9]{32}$/; // (people from UnTidl not connected yet: index.js unclaimedPub)
const COMMENTS_MAX = 500;     // per clip; the oldest drop off after that
const PHOTOS_MAX = 20;        // photos in one photo clip
const TUTORIAL = { seconds: 900, bytes: 95 * 1048576 }; // (the tunnel takes uploads up to 100 MB)
const REASONS = ['nudity', 'violence', 'harassment', 'spam', 'ai', 'illegal', 'lowquality', 'other'];

module.exports = function clips(ctx) {
  let act = () => {}; // (server/creators.js: what people do on clips, for Creator Rewards)
  const { D, store, io, fail, str, strTok = ctx.str, perks, pub, pubFor, dalga, stickerOf, rels, safety, checkSendRate, config = {}, dataDir, imageData, releaseMedia, isGifUrl, notify, follows, canSeeProfile = () => true } = ctx;
  D.clips ||= {};
  D.clipSeen ||= {};
  D.clipSkip ||= {};
  D.clipSeenN ||= {}; // how many times someone watched each clip: D.clipSeenN[uid] = { clipId: n } (only for the ones in clipSeen)
  D.clipSaves ||= {}; // saved clips: D.clipSaves[uid] = { clipId: when it was saved } (only that person sees them)
  // what each person likes (For You): learned from what they watch, like, comment on, share, dislike, skip
  const taste = require('./cliptaste')({ D, store, tagsOf: HT.tagsOf });
  D.clipDays ||= {}; // ReTidl Studio: uploaderId -> { 'YYYY-MM-DD' (Türkiye): views that day } (the last 90 days)

  // ---- the clip editor (the app's Post a Clip): a part of the video (start / end, in seconds), a filter, a song
  //   c.edit = { start, end, filter }   used while converting (the clip really is cut, and the colours are in it)
  //   c.music = { id, name, artist, icon, start, volume }   Deezer's 30-second preview, played next to the clip like a
  //   story's song (through /musicpreview, nothing of the song is put into the file); c.videoVolume = 0..1
  const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
  const songOf = (m) => {
    const id = Math.round(Number(m?.id));
    if (!m || !Number.isSafeInteger(id) || id <= 0) return null;
    return {
      id, name: str(m.name, 80) || '?', artist: str(m.artist, 60), icon: typeof m.icon === 'string' && /^\/musicart\/[a-f0-9]{32}\.jpg$/.test(m.icon) ? m.icon : null,
      start: Math.round(num(m.start, 0, 29, 0) * 10) / 10, volume: Math.round(num(m.volume, 0, 1, 0.8) * 100) / 100,
    };
  };
  // the editor's filters (the same names as for stories), made with ffmpeg so they are in the video and its picture
  const FILTER_VF = {
    bw: 'hue=s=0',
    warm: 'colorbalance=rs=.12:gs=.04:bs=-.12,eq=saturation=1.25',
    cool: 'colorbalance=rs=-.1:bs=.12,eq=saturation=1.15:brightness=.02',
    vivid: 'eq=saturation=1.6:contrast=1.08',
    fade: 'eq=contrast=.85:brightness=.05:saturation=.8',
    dark: 'eq=brightness=-.08:contrast=1.2',
  };
  //   c.edit also: bright / contrast (50..150), stickers [{ url (KLIPY GIF), x, y (its centre), w (width), ratio
  //   (height / width) }] as parts of the picture, overlay: true when the text and mentions were drawn into a
  //   see-through picture (TMP/<id>-ov.png); both are put into the video while converting. c.mentions: friends tagged
  //   (told when the clip is public).
  const editOf = (x) => {
    if (!x || typeof x !== 'object') return null;
    const start = Math.round(num(x.start, 0, 3600, 0) * 10) / 10;
    const end = x.end != null ? Math.round(num(x.end, start + 1, 3600, 0) * 10) / 10 : null;
    const filter = FILTER_VF[x.filter] ? x.filter : null;
    const bright = Math.round(num(x.bright, 50, 150, 100)), contrast = Math.round(num(x.contrast, 50, 150, 100));
    const stickers = (Array.isArray(x.stickers) ? x.stickers : []).slice(0, 5).filter((s) => s && typeof s.url === 'string' && isGifUrl?.(s.url))
      .map((s) => ({ url: s.url.slice(0, 400), x: num(s.x, 0, 1, 0.5), y: num(s.y, 0, 1, 0.5), w: num(s.w, 0.1, 0.95, 0.4), ratio: num(s.ratio, 0.2, 5, 1) }));
    // words drawn on the video by the phone app's editor (ffmpeg drawtext while converting, below: drawVF): where its
    // middle is (0..1), its size (a share of the height), colour, and a dark box behind it. Emoji can't be drawn: left out.
    const draw = (Array.isArray(x.draw) ? x.draw : []).slice(0, 8).map((d) => ({
      t: str(d?.t, 120).replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '').replace(/\s+/g, ' ').trim(),
      x: num(d?.x, 0, 1, 0.5), y: num(d?.y, 0, 1, 0.5), s: num(d?.s, 0.02, 0.15, 0.05), c: /^#[0-9a-f]{6}$/i.test(d?.c || '') ? d.c : '#ffffff', bg: !!d?.bg,
    })).filter((d) => d.t);
    const e = { start, ...(end ? { end } : {}), ...(filter ? { filter } : {}), ...(bright !== 100 ? { bright } : {}), ...(contrast !== 100 ? { contrast } : {}), ...(stickers.length ? { stickers } : {}), ...(draw.length ? { draw } : {}) };
    return Object.keys(e).length > 1 || start ? e : null;
  };
  // who may see a clip, chosen while posting: nothing = everyone, audience 'friends' = only the uploader's friends,
  // 'unlisted' = everyone, on their profile and by link but in no feed or search, 'except' = everyone but c.except (ids)
  const audienceOf = (x) => {
    if (x?.audience === 'friends' || x?.audience === 'unlisted') return { audience: x.audience };
    const except = x?.audience === 'except' && Array.isArray(x.except) ? [...new Set(x.except.map(String))].filter((id) => D.users[id]).slice(0, 100) : [];
    return except.length ? { audience: 'except', except } : {};
  };
  const mayWatch = (c, uid) => {
    if (c.userId !== uid && (rels(uid)[c.userId] === 'blocked' || rels(c.userId)[uid] === 'blocked')) return false; // (a block hides clips both ways)
    if (c.userId !== uid && !isStaff(uid) && D.users[c.userId]?.bannedUntil > Date.now()) return false; // (hidden until the ban ends)
    if (!c.audience || c.audience === 'unlisted' || c.userId === uid || isStaff(uid)) return true;
    return c.audience === 'friends' ? rels(c.userId)[uid] === 'friend' : !c.except?.includes(uid);
  };
  const inFeeds = (c, uid) => c.audience !== 'unlisted' && mayWatch(c, uid);
  // (a story has its own viewers: a clip kept from some people can't go in one, a friends-only one only in its owner's)
  const canShare = (id, uid) => { const c = D.clips[id]; return !!c && c.audience !== 'except' && (c.audience !== 'friends' || c.userId === uid); };
  const ovFile = (c) => path.join(TMP, `${c.id}-ov.png`);
  /** ffmpeg options for the part of the video kept (before -i) and the filter (in front of -vf) */
  const cutOf = (c) => (c.edit?.start ? ['-ss', String(c.edit.start)] : []);
  const vfOf = (c) => (c.edit?.filter ? FILTER_VF[c.edit.filter] + ',' : '')
    + (c.edit?.bright || c.edit?.contrast ? `eq=brightness=${(((c.edit.bright || 100) - 100) / 200).toFixed(3)}:contrast=${((c.edit.contrast || 100) / 100).toFixed(2)},` : '');
  const SCALE = "scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)'";
  /**
   * What ffmpeg reads and how the picture is made: the part kept, the filter, and (from the editor) the GIFs and the
   * picture with the text laid over it. `layers`: { W, H (the size the clip comes out at), overlay (file), gifs }.
   */
  const FONT = path.join(__dirname, 'fonts', 'Inter-Variable.ttf');
  const fpath = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:'); // (a path inside an ffmpeg filter)
  /** the phone editor's words, as drawtext filters (each word's text in a file, so nothing in it needs escaping) */
  function drawVF(c) {
    let out = '';
    for (const [i, d] of (c.edit?.draw || []).entries()) {
      const file = path.join(TMP, `${c.id}-t${i}.txt`);
      try { fs.writeFileSync(file, d.t); } catch { continue; }
      out += `drawtext=fontfile='${fpath(FONT)}':textfile='${fpath(file)}':expansion=none:fontsize=h*${d.s.toFixed(3)}:fontcolor=${d.c}:x=w*${d.x.toFixed(3)}-text_w/2:y=h*${d.y.toFixed(3)}-text_h/2${d.bg ? ':box=1:boxcolor=black@0.55:boxborderw=14' : ':shadowcolor=black@0.6:shadowx=2:shadowy=2'},`;
    }
    return out;
  }
  function picture(c, input, layers) {
    if (!layers || (!layers.overlay && !layers.gifs.length)) return [...cutOf(c), '-i', input, '-map', '0:v:0', '-map', '0:a:0?', '-vf', vfOf(c) + SCALE + ',fps=30,' + drawVF(c) + 'format=yuv420p'];
    const { W, H } = layers;
    const ins = [...cutOf(c), '-i', input];
    const g = [`[0:v]${vfOf(c)}scale=${W}:${H},setsar=1,fps=30[b0]`];
    let cur = 'b0', n = 1;
    for (const [i, s] of layers.gifs.entries()) {
      ins.push('-ignore_loop', '0', '-i', s.file);
      const gw = Math.max(2, Math.round((W * s.w) / 2) * 2), gh = Math.round(gw * s.ratio);
      g.push(`[${n}:v]scale=${gw}:-2,setsar=1[g${i}]`, `[${cur}][g${i}]overlay=x=${Math.round(W * s.x - gw / 2)}:y=${Math.round(H * s.y - gh / 2)}:shortest=1[b${i + 1}]`);
      cur = `b${i + 1}`;
      n++;
    }
    if (layers.overlay) {
      ins.push('-i', layers.overlay);
      g.push(`[${n}:v]scale=${W}:${H}[ov]`, `[${cur}][ov]overlay=0:0[bo]`);
      cur = 'bo';
    }
    g.push(`[${cur}]${drawVF(c)}format=yuv420p[vout]`);
    return [...ins, '-filter_complex', g.join(';'), '-map', '[vout]', '-map', '0:a:0?'];
  }
  /** the size the clip comes out at (shorter side at most 720, like SCALE), and the editor's GIFs fetched */
  async function layersOf(c, info) {
    if (!c.edit?.overlay && !c.edit?.stickers?.length) return null;
    const m = info.match(/Video: [^\n]*?, (\d{2,5})x(\d{2,5})[ ,\n]/);
    if (!m) return null;
    let w = +m[1], h = +m[2];
    const rot = info.match(/rotation of (-?\d+(?:\.\d+)?) degrees/);
    if (rot && Math.abs(Math.round(+rot[1])) % 180 === 90) [w, h] = [h, w]; // (a phone video filmed upright)
    const even = (x) => Math.max(2, Math.round(x / 2) * 2);
    let W, H;
    if (w > h) { H = even(Math.min(720, h)); W = even((w * H) / h); } else { W = even(Math.min(720, w)); H = even((h * W) / w); }
    const gifs = [];
    for (const [i, s] of (c.edit.stickers || []).entries()) {
      const file = path.join(TMP, `${c.id}-g${i}.gif`);
      try {
        if (!fs.existsSync(file)) {
          const r = await fetch(s.url, { signal: AbortSignal.timeout(15000) });
          const buf = r.ok ? Buffer.from(await r.arrayBuffer()) : null;
          if (!buf || buf.length > 8e6 || buf.length < 50) continue;
          fs.writeFileSync(file, buf);
        }
        gifs.push({ ...s, file });
      } catch { /* that GIF is left out */ }
    }
    return { W, H, overlay: c.edit.overlay && fs.existsSync(ovFile(c)) ? ovFile(c) : null, gifs };
  }
  const dropLayers = (c) => { rm(ovFile(c)); for (let i = 0; i < 8; i++) { rm(path.join(TMP, `${c.id}-g${i}.gif`)); rm(path.join(TMP, `${c.id}-t${i}.txt`)); } };
  /**
   * A photo with the editor's edits put into it (ffmpeg, one picture out): the filter and light, the GIF stickers
   * (their first picture) and the words, placed as shares of the photo's own width and height. A new picture in
   * data/media (its url), or null when it couldn't be made (the photo is then posted as it was).
   */
  async function bakePhoto(u, e) {
    const src = path.join(dataDir, 'media', path.basename(String(u)));
    if (!fs.existsSync(src)) return null;
    const c = { id: 'ph' + crypto.randomBytes(6).toString('hex'), edit: e };
    const out = path.join(TMP, `${c.id}.jpg`);
    try {
      const ins = ['-i', src];
      const W = 1080; // (every photo comes out 1080 wide: the GIFs are sized from that)
      const g = [`[0:v]${vfOf(c)}scale=${W}:-2,setsar=1[b0]`];
      let cur = 'b0', n = 1;
      for (const [i, st] of (e.stickers || []).entries()) {
        const file = path.join(TMP, `${c.id}-g${i}.gif`);
        try {
          const r = await fetch(st.url, { signal: AbortSignal.timeout(15000) });
          const buf = r.ok ? Buffer.from(await r.arrayBuffer()) : null;
          if (!buf || buf.length > 8e6 || buf.length < 50) continue;
          fs.writeFileSync(file, buf);
        } catch { continue; }
        ins.push('-i', file);
        const gw = Math.max(2, Math.round((W * st.w) / 2) * 2);
        g.push(`[${n}:v]scale=${gw}:-2,setsar=1[g${i}]`, `[${cur}][g${i}]overlay=x='main_w*${st.x.toFixed(3)}-overlay_w/2':y='main_h*${st.y.toFixed(3)}-overlay_h/2'[b${i + 1}]`);
        cur = `b${i + 1}`;
        n++;
      }
      g.push(`[${cur}]${drawVF(c)}format=yuvj420p[vout]`);
      const r = await runTool(FFMPEG, ['-hide_banner', '-v', 'error', '-y', ...ins, '-filter_complex', g.join(';'), '-map', '[vout]', '-frames:v', '1', '-q:v', '3', out], 60e3);
      if (!r.ok || !fs.existsSync(out)) return null;
      const buf = fs.readFileSync(out);
      const name = crypto.createHash('sha1').update(buf).digest('hex') + '.jpg';
      const dest = path.join(dataDir, 'media', name);
      if (!fs.existsSync(dest)) fs.writeFileSync(dest, buf);
      return '/media/' + name;
    } catch (err) {
      console.warn('[clips] photo edit failed', err.message);
      return null;
    } finally {
      rm(out);
      dropLayers(c);
    }
  }

  /** tagged friends hear about it once the clip is public */
  const tellMentions = (c) => {
    if (!c.mentions?.length || c.mentionsSent || c.status !== 'approved') return;
    c.mentionsSent = true;
    for (const id of c.mentions) {
      notify?.add(id, 'clip_mention', c.userId, { clip: c.id });
      try { ctx.tagDM?.(c.userId, id, c.id); } catch (e) { console.error('[clips] tag DM', e.message); } // (a DM from them: the clip as a card)
    }
  };

  const LIMITS = {
    bytes: (Number(process.env.CLIPS_MAX_MB) || config.maxMB || 60) * 1024 * 1024,
    seconds: config.maxSeconds || 60,
    perDay: config.perDay || 15,
    minAccountMs: (process.env.CLIPS_MIN_AGE_H !== undefined ? Number(process.env.CLIPS_MIN_AGE_H) : config.minAccountHours ?? 12) * 3600e3,
    waiting: 3, // clips one person can have in processing/review at a time
  };
  /** the limits of one person: the usual ones, or the higher ones of their supporter tier */
  const lim = (uid) => {
    const p = perks?.(uid) || {};
    return { bytes: Math.max(LIMITS.bytes, (p.clipMB || 0) * 1048576), seconds: Math.max(LIMITS.seconds, p.clipSec || 0), perDay: Math.max(LIMITS.perDay, p.clipsPerDay || 0) };
  };
  /** the length limit of this clip: a tutorial's, or its uploader's */
  const limOf = (c) => (c.tutorial ? { seconds: Math.max(TUTORIAL.seconds, lim(c.userId).seconds) } : lim(c.userId));
  const canTut = (uid) => safety.can(uid, 'tutorials');
  const tutorialOf = (x) => {
    const title = str(x?.title, 100).replace(/\s+/g, ' ').trim();
    if (!title) fail('Give the tutorial a name.');
    return { title, platform: x?.platform === 'pc' ? 'pc' : 'mobile' };
  };
  const DIR = path.join(dataDir, 'clips');
  const TMP = path.join(DIR, 'tmp');
  fs.mkdirSync(TMP, { recursive: true });
  let FFMPEG = process.env.FFMPEG || config.ffmpeg || null;
  if (!FFMPEG) { try { FFMPEG = require('ffmpeg-static'); } catch { FFMPEG = 'ffmpeg'; } }

  // Downloads (⋯ → Download): the video with a moving watermark (server/clipdl.js). The creator decides: per clip
  // when posting (c.noDownload), or for all their clips in Privacy settings (u.noClipDownloads). Photo clips aren't
  // downloadable. A download is a link that works for 10 minutes.
  const dl = require('./clipdl')({ ffmpeg: FFMPEG, dir: path.join(dataDir, 'clipdl') });
  const dlLinks = new Map(); // token -> { file, name, exp }
  const dlCount = new Map(); // uid -> [times] (20 an hour)
  const canDownload = (c) => !c.photos && c.status === 'approved' && !c.noDownload && !D.users[c.userId]?.noClipDownloads;
  const fileOf = (c, ext) => path.join(DIR, `${c.key}.${ext}`);
  const tmpOf = (c) => path.join(TMP, c.id);
  const rm = (f) => fs.promises.unlink(f).catch(() => {});
  const commentSpam = require('./commentspam')();
  const isStaff = (uid) => safety.can(uid, 'clips'); // ReTidl staff who were given "clips": they review, and their own clips skip the review
  const mine = (uid) => Object.values(D.clips).filter((c) => c.userId === uid);
  // a repost as saved: { at, text } (or just the time, from before reposts could carry text)
  const rpAt = (v) => (typeof v === 'number' ? v : v?.at || 0);
  const rpText = (v) => (typeof v === 'object' && v ? v.text || '' : '');
  const TRUSTED_AFTER = 5;
  const isTrusted = (uid) => {
    if (isStaff(uid)) return true;
    let ok = 0;
    for (const c of Object.values(D.clips)) {
      if (c.userId !== uid || c.tutorial) continue;
      if (c.status === 'rejected') return false;
      if (c.status === 'approved') ok++;
    }
    return ok >= TRUSTED_AFTER;
  };
  const reportedComments = (c) => (c.comments || []).filter((m) => m.reports && Object.keys(m.reports).length);
  // what is waiting for the moderators: clips to review, and comments somebody reported
  const queueSize = () => Object.values(D.clips).reduce((n, c) => n + (c.status === 'review' ? 1 : 0) + reportedComments(c).length, 0);
  const tellStaff = () => { for (const id of Object.keys(D.users)) if (isStaff(id)) io.to('user:' + id).emit('clips:queue', { count: queueSize() }); };
  const tellOwner = (c) => io.to('user:' + c.userId).emit('clips:status', { id: c.id, status: c.status, reason: c.reason || '', ...(c.tutorial ? { tutorial: true } : {}) });

  /** what the app gets for one clip; `viewer` decides the personal bits */
  // the people I know (friends, and people I follow) who reposted a clip, the latest first, with what they wrote
  function repostedBy(c, viewer) {
    if (!viewer || !c.reposts) return {};
    const r = rels(viewer);
    const by = Object.keys(c.reposts).filter((id) => id !== viewer && D.users[id] && !D.users[id].deleted && r[id] !== 'blocked' && (r[id] === 'friend' || follows?.isFollowing(viewer, id)))
      .sort((a, b) => rpAt(c.reposts[b]) - rpAt(c.reposts[a])).slice(0, 3);
    return by.length ? { repostedBy: by.map((id) => ({ user: pub(id), text: rpText(c.reposts[id]) })) } : {};
  }
  // ------------------------------------------------------------- boosting (paid with Dalga)
  // A creator pays Dalga for their approved clip to be shown to more people: it gets a slot in other people's feeds
  // (the 3rd clip of a batch, once per person) until that many people watched it, for up to BOOST_DAYS; what wasn't
  // reached by then comes back (not when the clip was taken down for breaking the rules). While it is boosted it
  // carries a "Boosted" label wherever it shows (paid promotion must be labelled), and the views the boost brought
  // don't count for Creator Rewards (bought views must not turn into prize Dalga).
  //   D.clipBoosts = [{ id, clipId, uid, plan, people, units, earned, at, until, to: { viewerId: 0 offered | 1 watched }, n, done?, back? }]
  // Any number of people from BOOST_MIN (no top): the more people, the less each costs. In units (a tenth of a Dalga):
  // 20 × (people / 100) ^ 0.8, so 100 people = 2 Dalga, 300 ≈ 4.8, 1,000 ≈ 12.6, 10,000 ≈ 79.6. A bigger boost gets
  // more days to reach everyone: 7, or one more for every 150 people past 1,000 (BOOST_DAYS_MAX at most).
  const BOOST = { min: 50, base: 20, exp: 0.8, days: 7, daysPer: 150, daysMax: 60 };
  const boostUnits = (people) => Math.max(1, Math.ceil(BOOST.base * Math.pow(people / 100, BOOST.exp)));
  const boostDays = (people) => Math.min(BOOST.daysMax, Math.max(BOOST.days, BOOST.days + Math.ceil((people - 1000) / BOOST.daysPer)));
  const BOOST_PRESETS = [100, 500, 1000, 5000];
  const BOOST_PLANS = BOOST_PRESETS.map((n) => ({ key: String(n), people: n, dalga: boostUnits(n) / 10 })); // (for older apps)
  const BOOST_DAYS = BOOST.days;
  D.clipBoosts ||= [];
  const liveBoost = (c) => { for (const b of D.clipBoosts) if (b.clipId === c.id && !b.done) return b; return null; };
  function settleBoosts() {
    const now = Date.now();
    let changed = false;
    for (const b of D.clipBoosts) {
      if (b.done) continue;
      const c = D.clips[b.clipId];
      const full = b.n >= b.people;
      if (!full && c && now < b.until && (c.status === 'approved' || c.status === 'review')) continue; // (on, or paused while it is checked again)
      b.done = now;
      delete b.to;
      changed = true;
      // what wasn't reached comes back, unless the clip was taken down for breaking the rules
      if (!full && !(c && c.status === 'rejected')) {
        const back = Math.floor(b.units * (1 - b.n / b.people));
        if (back > 0) { dalga()?.refund?.(b.uid, back, 'boost_back', Math.floor(back * (b.earned || 0) / b.units)); b.back = back; }
      }
    }
    if (D.clipBoosts.length > 3000) D.clipBoosts.splice(0, D.clipBoosts.length - 3000);
    if (changed) store.save();
  }
  setInterval(settleBoosts, 10 * 60e3).unref();
  /** a boosted clip for this person's next batch (the one furthest behind), or null */
  function boostFor(uid, ok) {
    const now = Date.now();
    let best = null, behind = Infinity;
    for (const b of D.clipBoosts) {
      if (b.done || now >= b.until || b.n >= b.people || b.uid === uid || (b.to && uid in b.to)) continue;
      const c = D.clips[b.clipId];
      if (!c || !ok(c)) continue;
      const r = b.n / b.people - (now - b.at) / (b.until - b.at); // (how far behind it is)
      if (r < behind) { behind = r; best = b; }
    }
    return best;
  }
  const boostView = (b, own) => (own ? { boost: { people: b.people, n: b.n, until: b.until } } : {});

  function view(c, viewer, extra = {}) {
    const own = c.userId === viewer;
    const staff = isStaff(viewer);
    return {
      id: c.id, user: pub(c.userId), caption: c.caption, status: c.status, createdAt: c.createdAt, duration: c.duration || 0,
      ...(c.mentions?.length ? { tagged: c.mentions.map((id) => pub(id)).filter((u) => u && !u.deleted) } : {}),
      video: c.photos || c.status === 'processing' || c.status === 'failed' ? null : `/clips/${c.key}.webm`,
      mp4: c.mp4 && c.status !== 'processing' && c.status !== 'failed' ? `/clips/${c.key}.mp4` : null,
      thumb: c.photos ? c.photos[0] : c.status === 'processing' || c.status === 'failed' ? null : `/clips/${c.key}.jpg`,
      ...(c.photos ? { photos: c.photos } : {}),
      ...(c.tutorial ? { tutorial: c.tutorial } : {}),
      ...(c.music ? { music: c.music } : {}), ...(c.videoVolume !== undefined ? { videoVolume: c.videoVolume } : {}),
      ...(viewer && c.userId !== viewer && follows?.isFollowing(viewer, c.userId) ? { following: true } : {}),
      ...(c.censoring ? { censoring: true } : {}), ...(c.censored?.length && (own || staff) ? { censored: true } : {}),
      ...(canDownload(c) || ((own || staff) && !c.photos && c.status === 'approved') ? { download: true } : {}), ...(own && !c.photos ? { downloads: !c.noDownload && !D.users[c.userId]?.noClipDownloads, downloadsLocked: !!D.users[c.userId]?.noClipDownloads } : {}),
      likes: Object.keys(c.likes).length, liked: !!c.likes[viewer], disliked: !!c.dislikes?.[viewer], dislikes: Object.keys(c.dislikes || {}).length, comments: (c.comments || []).length,
      reposts: Object.keys(c.reposts || {}).length, reposted: !!c.reposts?.[viewer], myRepostText: rpText(c.reposts?.[viewer]), saved: !!D.clipSaves[viewer]?.[c.id],
      ...repostedBy(c, viewer),
      ...(own || staff ? { views: c.stats.views, reason: c.reason || '' } : {}),
      ...((b) => (b ? { boosted: true, ...boostView(b, own) } : own && c.status === 'approved' && !c.tutorial && !require('./lockdown').noWave ? { canBoost: true } : {}))(liveBoost(c)), // (ReTidl, lockdown.js noWave: no boosting)
      ...(staff ? { reports: Object.values(c.reports) } : {}),
      ...(c.appeal && (own || staff) ? { appeal: { text: c.appeal.text, at: c.appeal.at, was: c.appeal.was } } : {}),
      ...extra,
    };
  }

  // ------------------------------------------------------------- converting
  // One clip at a time, at low priority and on two threads, so the PC this runs on stays usable.
  const queue = [];
  let busy = false;
  let running = null;   // the converter that is working right now
  let stopping = false; // the server is about to restart: whatever is converting starts over afterwards
  const run = (args) => new Promise((resolve) => {
    if (stopping) return;
    const p = spawn(FFMPEG, args, { windowsHide: true });
    running = p;
    try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed here: normal priority */ }
    let err = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-20000); });
    p.on('error', (e) => { if (!stopping) resolve({ code: -1, err: String(e) }); });
    p.on('close', (code) => { if (running === p) running = null; if (!stopping) resolve({ code, err }); }); // (stopped on purpose: never answered, so the clip is not marked as failed)
  });

  /** the MP4 copy (H.264 + AAC) for devices that can't play WebM; false if it could not be made (the WebM still works) */
  async function makeMp4(c, input, layers = null) {
    const r = await run(['-hide_banner', '-y', ...picture(c, input, layers), '-map_metadata', '-1', '-map_chapters', '-1',
      '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'main', '-crf', '27', '-maxrate', '1500k', '-bufsize', '3000k', '-threads', '2', '-g', '90',
      '-c:a', 'aac', '-b:a', '96k', '-ac', '2', '-t', String(keptOf(c)), '-movflags', '+faststart', '-f', 'mp4', fileOf(c, 'mp4')]);
    if (r.code !== 0) { console.error('[clips] mp4 failed', c.id, r.err.slice(-300)); await rm(fileOf(c, 'mp4')); return false; }
    return true;
  }

  const keptOf = (c) => Math.max(1, c.kept || limOf(c).seconds); // (how long the converted clip is)
  async function convert(c) {
    const src = tmpOf(c);
    const giveUp = async (reason) => {
      c.status = 'failed';
      c.reason = reason;
      dropLayers(c);
      await rm(src); await rm(fileOf(c, 'webm')); await rm(fileOf(c, 'mp4')); await rm(fileOf(c, 'jpg'));
      store.save();
      tellOwner(c);
    };
    // what is it? (ffmpeg prints the file's details and stops: no output file given)
    const info = (await run(['-hide_banner', '-i', src])).err;
    const dur = info.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (!dur || !/Stream #.*Video:/.test(info)) return giveUp('That file is not a video we can read.');
    const whole = Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]);
    // (the part chosen in the editor; a longer video is fine when the part kept is short enough)
    const from = Math.min(c.edit?.start || 0, Math.max(0, whole - 1));
    if (c.edit) c.edit.start = from;
    const seconds = Math.max(0, Math.min(whole, c.edit?.end || whole) - from);
    const maxSec = limOf(c).seconds;
    c.kept = Math.min(seconds, maxSec);
    if (seconds > maxSec + 1) return giveUp(c.tutorial ? `Tutorials can be up to ${Math.round(maxSec / 60)} minutes long.` : `Clips can be up to ${maxSec} seconds long.`);
    if (seconds < 1) return giveUp('That video is too short.');
    // WebM (VP9 + Opus), shorter side at most 720, 30 fps. -map_metadata -1 drops everything the phone wrote
    // into the file (location, device, date).
    let layers = await layersOf(c, info);
    const webm = () => run(['-hide_banner', '-y', ...picture(c, src, layers), '-map_metadata', '-1', '-map_chapters', '-1',
      '-c:v', 'libvpx-vp9', '-b:v', '1100k', '-crf', '34', '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1', '-threads', '2', '-g', '90',
      '-c:a', 'libopus', '-b:a', '64k', '-ac', '2', '-t', String(keptOf(c)), '-f', 'webm', fileOf(c, 'webm')]);
    let r = await webm();
    // (a GIF ffmpeg can't read: again without the GIFs, then without anything laid over it)
    if (r.code !== 0 && layers?.gifs.length) { console.error('[clips] with GIFs failed', c.id, r.err.slice(-300)); layers = { ...layers, gifs: [] }; r = await webm(); }
    if (r.code !== 0 && layers) { console.error('[clips] with text failed', c.id, r.err.slice(-300)); layers = null; r = await webm(); }
    if (r.code !== 0) { console.error('[clips] convert failed', c.id, r.err.slice(-400)); return giveUp("We couldn't convert that video."); }
    await run(['-hide_banner', '-y', '-ss', String(Math.min(1, seconds / 2)), '-i', fileOf(c, 'webm'), '-frames:v', '1', '-vf', "scale='min(360,iw)':-2", '-q:v', '5', fileOf(c, 'jpg')]);
    c.mp4 = await makeMp4(c, src, layers);
    await rm(src);
    dropLayers(c);
    if (!D.clips[c.id]) { await rm(fileOf(c, 'webm')); await rm(fileOf(c, 'mp4')); await rm(fileOf(c, 'jpg')); return; } // deleted while converting
    c.duration = Math.round(Math.min(seconds, maxSec) * 10) / 10;
    c.size = (await fs.promises.stat(fileOf(c, 'webm')).catch(() => ({ size: 0 }))).size;
    if (c.tutorial || isTrusted(c.userId)) { c.status = 'approved'; c.approvedAt = Date.now(); } else c.status = 'review';
    tellMentions(c);
    store.save();
    tellOwner(c);
    if (c.status === 'review') tellStaff();
  }
  // Story videos are converted in the same queue, so there is still only one conversion at a time.
  const jobs = [];
  /** A story video: one MP4 (it only lives for a day) and a still picture. Answers { ok, duration } or { ok: false, reason }. */
  const storyVideo = (src, key, maxSeconds) => new Promise((resolve) => {
    jobs.push(async () => {
      const f = { key };
      const bad = async (reason) => { await rm(fileOf(f, 'mp4')); await rm(fileOf(f, 'jpg')); resolve({ ok: false, reason }); };
      const info = (await run(['-hide_banner', '-i', src])).err;
      const dur = info.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (!dur || !/Stream #.*Video:/.test(info)) return bad('That file is not a video we can read.');
      const seconds = Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]);
      if (seconds < 0.5) return bad('That video is too short.');
      const r = await run(['-hide_banner', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1', '-map_chapters', '-1',
        '-vf', "scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)',fps=30,format=yuv420p",
        '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'main', '-crf', '27', '-maxrate', '1500k', '-bufsize', '3000k', '-threads', '2', '-g', '90',
        '-c:a', 'aac', '-b:a', '96k', '-ac', '2', '-t', String(maxSeconds), '-movflags', '+faststart', '-f', 'mp4', fileOf(f, 'mp4')]);
      if (r.code !== 0) { console.error('[stories] convert failed', r.err.slice(-300)); return bad("We couldn't convert that video."); }
      await run(['-hide_banner', '-y', '-ss', String(Math.min(0.5, seconds / 2)), '-i', fileOf(f, 'mp4'), '-frames:v', '1', '-vf', "scale='min(360,iw)':-2", '-q:v', '5', fileOf(f, 'jpg')]);
      const out = (await run(['-hide_banner', '-i', fileOf(f, 'mp4')])).err.match(/Video:.*?, (\d{2,5})x(\d{2,5})/);
      resolve({ ok: true, duration: Math.round(Math.min(seconds, maxSeconds) * 10) / 10, ...(out ? { w: +out[1], h: +out[2] } : {}) });
    });
    pump();
  });
  const removeStoryVideo = (key) => { rm(fileOf({ key }, 'mp4')); rm(fileOf({ key }, 'jpg')); };

  // ------------------------------------------------------------- censoring (staff, from Review)
  // Instead of rejecting a clip, a moderator can censor parts of it and let it through: the sound muted for a while,
  // or a part of the picture (or all of it) blurred or blacked out for a while. The clip is made again from its WebM
  // with those parts changed, then it is approved, and the uploader is told.
  //   c.censored = [{ kind: 'mute' | 'blur' | 'black', start, end (seconds), x, y, w, h (parts of the picture) }]
  const partsOf = (list) => (Array.isArray(list) ? list : []).slice(0, 20)
    .map((p) => ({ kind: ['mute', 'beep', 'blur', 'black'].includes(p?.kind) ? p.kind : null, start: num(p?.start, 0, 3600, 0), end: num(p?.end, 0, 3600, 0), x: num(p?.x, 0, 0.98, 0), y: num(p?.y, 0, 0.98, 0), w: num(p?.w, 0.02, 1, 1), h: num(p?.h, 0.02, 1, 1) }))
    .filter((p) => p.kind && p.end > p.start + 0.05)
    .map((p) => ({ ...p, w: Math.min(p.w, 1 - p.x), h: Math.min(p.h, 1 - p.y) }));
  async function censorClip(c, parts) {
    const src = fileOf(c, 'webm'), out = path.join(TMP, `${c.id}-cens.webm`), mp4 = path.join(TMP, `${c.id}-cens.mp4`);
    const info = (await run(['-hide_banner', '-i', src])).err;
    const hasAudio = /Stream #.*Audio:/.test(info);
    const f = (x) => x.toFixed(4);
    const en = (p) => `enable='between(t,${p.start.toFixed(2)},${p.end.toFixed(2)})'`;
    const g = [];
    let cur = '0:v', n = 0;
    for (const p of parts.filter((x) => x.kind === 'blur' || x.kind === 'black')) {
      const next = `v${n + 1}`;
      if (p.kind === 'black') g.push(`[${cur}]drawbox=x=iw*${f(p.x)}:y=ih*${f(p.y)}:w=iw*${f(p.w)}:h=ih*${f(p.h)}:color=black:t=fill:${en(p)}[${next}]`);
      else g.push(`[${cur}]split[m${n}][c${n}]`, `[c${n}]crop=iw*${f(p.w)}:ih*${f(p.h)}:iw*${f(p.x)}:ih*${f(p.y)},boxblur=luma_radius='min(w,h)/7':luma_power=4:chroma_radius='min(cw,ch)/7':chroma_power=4[b${n}]`, `[m${n}][b${n}]overlay=x=main_w*${f(p.x)}:y=main_h*${f(p.y)}:${en(p)}[${next}]`);
      cur = next; n++;
    }
    // sound: muted for "mute" and "beep" parts; for "beep" a 1 kHz tone plays instead (silent the rest of the time)
    const quiet = parts.filter((x) => x.kind === 'mute' || x.kind === 'beep'), beeps = parts.filter((x) => x.kind === 'beep');
    const vOut = n ? `[${cur}]format=yuv420p[vout]` : null;
    const anyBeep = beeps.map((p) => `between(t,${p.start.toFixed(2)},${p.end.toFixed(2)})`).join('+');
    const aOut = !hasAudio || !quiet.length ? null : beeps.length
      ? `[0:a]${quiet.map((p) => `volume=0:${en(p)}`).join(',')}[am];sine=frequency=1000:sample_rate=48000,volume=1.3,volume=0:enable='not(${anyBeep})'[bp];[am][bp]amix=inputs=2:duration=first:normalize=0[aout]`
      : `[0:a]${quiet.map((p) => `volume=0:${en(p)}`).join(',')}[aout]`;
    const graph = [...g, ...(vOut ? [vOut] : []), ...(aOut ? [aOut] : [])];
    // (only what changed is made again: the picture or the sound is copied as it is otherwise)
    const r = await run(['-hide_banner', '-y', '-i', src, ...(graph.length ? ['-filter_complex', graph.join(';')] : []),
      '-map', vOut ? '[vout]' : '0:v:0', ...(hasAudio ? ['-map', aOut ? '[aout]' : '0:a:0'] : []),
      ...(vOut ? ['-c:v', 'libvpx-vp9', '-b:v', '1100k', '-crf', '34', '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1', '-threads', '2', '-g', '90'] : ['-c:v', 'copy']),
      ...(hasAudio ? (aOut ? ['-c:a', 'libopus', '-b:a', '64k', '-ac', '2'] : ['-c:a', 'copy']) : []), '-f', 'webm', out]);
    if (r.code !== 0) { console.error('[clips] censor failed', c.id, r.err.slice(-400)); await rm(out); return false; }
    const m = await run(['-hide_banner', '-y', '-i', out, '-map', '0:v:0', '-map', '0:a:0?', '-vf', 'format=yuv420p',
      '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'main', '-crf', '27', '-maxrate', '1500k', '-bufsize', '3000k', '-threads', '2', '-g', '90',
      '-c:a', 'aac', '-b:a', '96k', '-ac', '2', '-movflags', '+faststart', '-f', 'mp4', mp4]);
    if (!D.clips[c.id]) { await rm(out); await rm(mp4); return false; } // (deleted meanwhile)
    // The censored clip gets NEW file names: clip files are kept by browsers and Cloudflare for a day, so under the
    // old names everyone went on getting the uncensored copy. The old files are deleted.
    const old = { key: c.key }, fresh = { key: crypto.randomBytes(16).toString('hex') };
    await fs.promises.rename(out, fileOf(fresh, 'webm'));
    if (m.code === 0) await fs.promises.rename(mp4, fileOf(fresh, 'mp4')); else await rm(mp4);
    await run(['-hide_banner', '-y', '-ss', String(Math.min(1, (c.duration || 2) / 2)), '-i', fileOf(fresh, 'webm'), '-frames:v', '1', '-vf', "scale='min(360,iw)':-2", '-q:v', '5', fileOf(fresh, 'jpg')]);
    c.key = fresh.key;
    c.mp4 = m.code === 0;
    c.size = (await fs.promises.stat(fileOf(c, 'webm')).catch(() => ({ size: 0 }))).size;
    for (const ext of ['webm', 'mp4', 'jpg']) await rm(fileOf(old, ext));
    return true;
  }
  // (clips censored before they got new names: moved to new names once, so nobody gets the old copy)
  setTimeout(async () => {
    for (const c of Object.values(D.clips)) {
      if (!c.censored?.length || c.censorRenamed || !c.key) continue;
      const old = { key: c.key }, fresh = { key: crypto.randomBytes(16).toString('hex') };
      try {
        for (const ext of ['webm', 'mp4', 'jpg']) if (fs.existsSync(fileOf(old, ext))) await fs.promises.rename(fileOf(old, ext), fileOf(fresh, ext));
        c.key = fresh.key;
        c.censorRenamed = true;
        store.save();
      } catch (e) { console.error('[clips] rename censored', c.id, e.message); }
    }
  }, 3000).unref();

  // Words seen in a clip's picture, so search finds text made anywhere (tesseract-ocr on the server, with its "tur" and
  // "eng" languages; without it this simply stays off). One clip at a time, a few frames each, on low priority and in
  // its own process, older clips too: c.seenText, c.seenAt.
  const stickerBusy = new Set();
  const STICKER_GIF_MAX = 4 * 1024 * 1024;
  const TESS = process.env.TESSERACT || config.tesseract || 'tesseract';
  const runTool = (cmd, args, ms) => new Promise((resolve) => {
    const nice = process.platform === 'linux';
    const p = spawn(nice ? 'nice' : cmd, nice ? ['-n', '15', cmd, ...args] : args, { windowsHide: true, env: { ...process.env, OMP_THREAD_LIMIT: '1' } });
    let out = '';
    const tm = setTimeout(() => p.kill('SIGKILL'), ms);
    p.stdout.on('data', (b) => { if (out.length < 20000) out += b; });
    p.stderr.on('data', () => {});
    p.on('error', () => { clearTimeout(tm); resolve({ ok: false, out: '' }); });
    p.on('close', (code) => { clearTimeout(tm); resolve({ ok: code === 0, out }); });
  });
  const readPicture = (file) => runTool(TESS, [file, 'stdout', '-l', 'tur+eng', '--psm', '11'], 30e3);
  // (what comes out of a picture with no text is noise: only words that look like words are kept)
  const realWords = (text) => [...new Set((text.match(/[\p{L}\p{N}]{3,}/gu) || []).filter((w) => /\d/.test(w) || (/[aeıioöuüAEIİOÖUÜ]/.test(w) && !/(.)\1\1/.test(w))))];
  async function readClip(c) {
    const words = [];
    let worked = false;
    if (c.photos) {
      for (const p of c.photos.slice(0, 6)) {
        const r = await readPicture(path.join(dataDir, 'media', path.basename(p)));
        worked ||= r.ok;
        words.push(...realWords(r.out));
      }
    } else {
      const file = c.mp4 ? fileOf(c, 'mp4') : fileOf(c, 'webm');
      const len = c.duration || 10;
      const png = path.join(TMP, `${c.id}-seen.png`);
      for (const at of [0.5, len * 0.25, len * 0.5, len * 0.75, Math.max(0.5, len - 0.7)]) {
        const f = await runTool(FFMPEG, ['-v', 'error', '-ss', at.toFixed(1), '-i', file, '-frames:v', '1', '-vf', 'scale=900:-2', '-y', png], 30e3);
        if (!f.ok) continue;
        const r = await readPicture(png);
        worked ||= r.ok;
        words.push(...realWords(r.out));
      }
      await rm(png);
    }
    if (!worked) return false;
    if (!D.clips[c.id]) return true;
    c.seenAt = Date.now();
    const seen = [...new Set(words)].join(' ').slice(0, 800);
    if (seen) c.seenText = seen;
    store.touch?.();
    return true;
  }
  const readNext = async () => {
    const c = Object.values(D.clips).sort((a, b) => b.createdAt - a.createdAt).find((x) => x.status === 'approved' && !x.tutorial && !x.censoring && !x.seenAt);
    const ok = !c || await readClip(c).catch(() => false);
    if (!ok) { c.seenTries = (c.seenTries || 0) + 1; if (c.seenTries >= 2) c.seenAt = Date.now(); }
    if (!stopping) setTimeout(readNext, c ? 8e3 : 120e3).unref();
  };
  setTimeout(async () => {
    if ((await runTool(TESS, ['--version'], 10e3)).ok) readNext(); else console.log('[clips] no tesseract: words in videos are not read.');
  }, 60e3).unref();

  async function pump() {
    if (busy) return;
    busy = true;
    while (queue.length || jobs.length) {
      if (jobs.length) { await jobs.shift()().catch((e) => console.error('[stories]', e)); continue; }
      const c = D.clips[queue.shift()];
      if (c?.status === 'processing') await convert(c).catch((e) => console.error('[clips]', e));
    }
    // clips from before the MP4 copy existed: make it from their WebM, when nothing else is waiting
    while (backfill.length && !queue.length) {
      const c = D.clips[backfill.shift()];
      if (!c || c.mp4) continue;
      const ok = await makeMp4(c, fileOf(c, 'webm')).catch(() => false);
      if (!D.clips[c.id]) { await rm(fileOf(c, 'mp4')); continue; }
      if (ok) { c.mp4 = true; store.save(); }
    }
    busy = false;
    if (queue.length || jobs.length) pump();
  }
  // after a restart: carry on with what was waiting; anything whose upload is gone has failed
  for (const c of Object.values(D.clips)) if (c.censoring) delete c.censoring; // (censoring that was cut off: it can be done again)
  for (const c of Object.values(D.clips)) {
    if (c.status !== 'processing') continue;
    if (fs.existsSync(tmpOf(c))) queue.push(c.id);
    else { c.status = 'failed'; c.reason = "We couldn't convert that video."; }
  }
  // uploads left behind (a power cut or a stop in the middle of an upload, or their clip was deleted): nothing
  // will ever convert them, so they only take up space
  for (const f of fs.readdirSync(TMP)) if (D.clips[f]?.status !== 'processing') rm(path.join(TMP, f));
  const backfill = Object.values(D.clips).filter((c) => !c.mp4 && !['processing', 'failed'].includes(c.status) && fs.existsSync(fileOf(c, 'webm'))).map((c) => c.id);
  setTimeout(pump, 2000).unref();

  /** a clip brought over from UnTidl (server/untidl-import.js): a video file (converted and reviewed like an upload)
   *  or photos already in /media. It keeps its first date; the daily limits don't count it. */
  function importClip({ uid, file, photos, caption, createdAt, likes, comments, music, videoVolume, reposts }) {
    const at = Math.min(Number(createdAt) || Date.now(), Date.now());
    const base = { id: store.id(), userId: uid, caption: strTok(String(caption || ''), 150).replace(/\s+/g, ' '), createdAt: at, imported: 'untidl',
      stats: { views: 0, watch: 0, done: 0, skips: 0 }, likes: likes && typeof likes === 'object' ? { ...likes } : {}, reports: {},
      ...(Array.isArray(comments) && comments.length ? { comments: comments.slice(-COMMENTS_MAX) } : {}),
      ...(songOf(music) ? { music: songOf(music), videoVolume: Math.round(Math.max(0, Math.min(1, Number(videoVolume ?? 1) || 0)) * 100) / 100 } : {}),
      ...(reposts && typeof reposts === 'object' && Object.keys(reposts).length ? { reposts: { ...reposts } } : {}) };
    if (base.comments?.some((m) => m.pinned)) { base.pinned = base.comments.find((m) => m.pinned).id; base.comments.forEach((m) => delete m.pinned); }
    if (photos?.length) {
      const trusted = isTrusted(uid);
      const c = { ...base, photos: photos.slice(0, PHOTOS_MAX), status: trusted ? 'approved' : 'review', ...(trusted ? { approvedAt: Date.now() } : {}) };
      D.clips[c.id] = c;
      store.save();
      if (c.status === 'review') tellStaff();
      return c.id;
    }
    const c = { ...base, key: crypto.randomBytes(16).toString('hex'), status: 'processing' };
    fs.copyFileSync(file, tmpOf(c));
    fs.rmSync(file, { force: true });
    D.clips[c.id] = c;
    store.save();
    queue.push(c.id);
    pump();
    return c.id;
  }

  function remove(c) {
    delete D.clips[c.id];
    for (const seen of Object.values(D.clipSeen)) delete seen[c.id];
    releaseMedia?.(...(c.comments || []).map((x) => x.image));
    if (c.photos) releaseMedia?.(...c.photos);
    else { rm(tmpOf(c)); rm(fileOf(c, 'webm')); rm(fileOf(c, 'mp4')); rm(fileOf(c, 'jpg')); }
    store.save();
  }

  // ------------------------------------------------------------- upload (plain HTTP: the video is the request body)
  function checkMayUpload(uid) {
    const u = D.users[uid];
    safety.checkNotMuted(uid);
    if (u.needsEmail) fail('Add an email address to keep using ReTidl.');
    if (!isStaff(uid) && Date.now() - (u.createdAt || 0) < LIMITS.minAccountMs) fail(`New accounts can post clips after their first ${Math.round(LIMITS.minAccountMs / 3600e3)} hours.`);
    const list = mine(uid);
    if (list.filter((c) => c.status === 'processing' || c.status === 'review').length >= LIMITS.waiting) fail('You already have clips waiting. Wait until they are reviewed.');
    if (!isStaff(uid) && list.filter((c) => Date.now() - c.createdAt < 86400e3).length >= lim(uid).perDay) fail(`You can post up to ${lim(uid).perDay} clips a day.`);
  }
  function routes(app, express) {
    app.use('/clips', express.static(DIR, { maxAge: '1d', index: false, dotfiles: 'ignore' }));
    app.get('/clipdl/:token', (req, res) => {
      const l = dlLinks.get(String(req.params.token));
      if (!l || l.exp < Date.now() || !fs.existsSync(l.file)) return res.status(404).send('This download link has expired.');
      res.download(l.file, l.name);
    });
    /** who is uploading (null: not logged in, banned or gone) */
    const uploader = (req) => {
      const uid = D.tokens[String(req.headers.authorization || '').replace(/^Bearer /, '')];
      const u = uid && D.users[uid];
      return u && !u.deleted && !u.deactivated && !u.underage && !safety.bannedInfo(u) ? uid : null; // (under 13: server/agelock.js)
    };
    /** may they post, and the clip as the request's headers describe it: { uid, c, maxBytes } or { code, error } */
    function prepare(req) {
      const uid = uploader(req);
      if (!uid) return { code: 401, error: 'Not logged in.' };
      // a tutorial says so in a header: { title, platform }
      let tutorial = null;
      try {
        if (req.headers['x-clip-tutorial']) {
          if (!canTut(uid)) fail("You don't have permission to do that.");
          let x = null;
          try { x = JSON.parse(decodeURIComponent(String(req.headers['x-clip-tutorial']))); } catch { /* broken header */ }
          tutorial = tutorialOf(x);
        }
        if (!tutorial) checkMayUpload(uid);
        else if (mine(uid).filter((c) => c.status === 'processing').length >= LIMITS.waiting) fail('You already have clips waiting. Wait until they are reviewed.');
      } catch (e) { return { code: 403, error: e.expose ? e.message : 'Something went wrong.' }; }
      const maxBytes = tutorial ? Math.max(TUTORIAL.bytes, lim(uid).bytes) : lim(uid).bytes;
      let caption = '';
      try { caption = strTok(decodeURIComponent(String(req.headers['x-clip-caption'] || '')), 150).replace(/\s+/g, ' '); } catch { /* broken header: no caption */ }
      const c = { id: store.id(), key: crypto.randomBytes(16).toString('hex'), userId: uid, caption: tutorial ? '' : caption, status: 'processing', createdAt: Date.now(), stats: { views: 0, watch: 0, done: 0, skips: 0 }, likes: {}, reports: {}, ...(tutorial ? { tutorial } : {}) };
      // what was chosen in the editor: { start, end, filter, music, videoVolume }
      try {
        const x = req.headers['x-clip-edit'] ? JSON.parse(decodeURIComponent(String(req.headers['x-clip-edit']))) : null;
        const edit = editOf(x), song = !tutorial && songOf(x?.music);
        if (edit) c.edit = edit;
        const ov = typeof x?.overlay === 'string' && overlays.get(x.overlay);
        if (ov && ov.uid === uid) { fs.renameSync(ov.file, ovFile(c)); overlays.delete(x.overlay); (c.edit ||= { start: 0 }).overlay = true; }
        const tagged = [...new Set((Array.isArray(x?.mentions) ? x.mentions : []).map(String))].filter((id) => rels(uid)[id] === 'friend' && !(D.users[id]?.bannedUntil > Date.now())).slice(0, 5);
        if (tagged.length && !tutorial) c.mentions = tagged;
        // (the words drawn on the video are in its picture, so they are kept as words too, for search)
        const onVideo = [...(Array.isArray(x?.texts) ? x.texts : []), ...(c.edit?.draw || []).map((d) => d.t)].slice(0, 12).map((v) => str(v, 120)).filter(Boolean).join(' ');
        if (onVideo) c.onVideo = onVideo;
        if (song) { c.music = song; c.videoVolume = Math.round(num(x.videoVolume, 0, 1, 1) * 100) / 100; }
        if (x?.download === false) c.noDownload = true;
        if (!tutorial) Object.assign(c, audienceOf(x));
      } catch { /* a broken header: the video as it is */ }
      return { uid, c, maxBytes };
    }
    /** the whole video is in tmpOf(c): it waits to be converted */
    function accept(c, uid, res) {
      D.clips[c.id] = c;
      store.save();
      queue.push(c.id);
      pump();
      res.json({ clip: view(c, uid) });
    }
    const tooBig = (maxBytes) => `Videos can be up to ${Math.round(maxBytes / 1048576)} MB.`;

    // The video in one request (older apps). Through the tunnel one request may take at most about 100 seconds and
    // 100 MB, which a long phone video often doesn't fit in: newer apps send it in pieces (below).
    app.post('/api/clips/upload', (req, res) => {
      const say = (code, error) => { if (!res.headersSent) res.status(code).json({ error }); };
      const p = prepare(req);
      if (p.error) return say(p.code, p.error);
      const { uid, c, maxBytes } = p;
      if (Number(req.headers['content-length']) > maxBytes) return say(413, tooBig(maxBytes));
      const out = fs.createWriteStream(tmpOf(c));
      let size = 0, dead = false;
      const abort = (code, msg) => { if (dead) return; dead = true; req.unpipe(out); out.destroy(); rm(tmpOf(c)); say(code, msg); req.resume(); };
      req.on('data', (chunk) => { size += chunk.length; if (size > maxBytes) abort(413, tooBig(maxBytes)); });
      req.on('aborted', () => abort(400, 'Upload cancelled.'));
      out.on('error', () => abort(500, 'Something went wrong.'));
      out.on('finish', () => {
        if (dead) return;
        if (size < 1000) return abort(400, 'That file is not a video we can read.');
        accept(c, uid, res);
      });
      req.pipe(out);
    });

    // The video in pieces: start (the same headers as above, and X-Clip-Size) → PUT each piece (?at= where it
    // goes; each is a short request of its own) → finish. A piece that fails is sent again from where the server got
    // to (409 says { got }). An upload left unfinished for an hour is thrown away.
    const PIECE = 8 * 1048576;
    const pending = new Map(); // id -> { uid, c, maxBytes, size, got, file, at, busy }
    const drop = (id) => { const u = pending.get(id); if (!u) return; pending.delete(id); rm(u.file); dropLayers(u.c); };
    setInterval(() => { for (const [id, u] of pending) if (Date.now() - u.at > 3600e3) drop(id); }, 600e3).unref();
    app.post('/api/clips/upload/start', (req, res) => {
      const p = prepare(req);
      if (p.error) return res.status(p.code).json({ error: p.error });
      const size = Number(req.headers['x-clip-size']);
      if (!(size >= 1000)) return res.status(400).json({ error: 'That file is not a video we can read.' });
      if (size > p.maxBytes) return res.status(413).json({ error: tooBig(p.maxBytes) });
      // (one upload at a time per person: an older one they started and left is replaced)
      for (const [id, u] of pending) if (u.uid === p.uid) drop(id);
      const id = crypto.randomBytes(12).toString('hex');
      const file = path.join(TMP, `up-${id}`);
      try { fs.writeFileSync(file, ''); } catch { return res.status(500).json({ error: 'Something went wrong.' }); }
      pending.set(id, { ...p, size, got: 0, file, at: Date.now(), busy: false });
      res.json({ id, piece: PIECE });
    });
    app.put('/api/clips/upload/:id', (req, res) => {
      const id = String(req.params.id);
      const u = pending.get(id);
      if (!u || u.uid !== uploader(req)) { req.resume(); return res.status(404).json({ error: 'This upload has expired. Try again.' }); }
      if (u.busy || Number(req.query.at) !== u.got) { req.resume(); return res.status(409).json({ got: u.got }); }
      u.busy = true;
      u.at = Date.now();
      const parts = [];
      let n = 0, over = false, done = false;
      const end = (code, body) => { if (done) return; done = true; u.busy = false; if (!res.headersSent) res.status(code).json(body); };
      req.on('data', (b) => { if (over) return; n += b.length; if (n > PIECE || u.got + n > u.size) { over = true; parts.length = 0; } else parts.push(b); });
      req.on('aborted', () => end(400, { got: u.got }));
      req.on('error', () => end(400, { got: u.got }));
      req.on('end', () => {
        if (over) return end(413, { error: tooBig(u.maxBytes) });
        fs.appendFile(u.file, Buffer.concat(parts), (err) => {
          if (err) return end(500, { error: 'Something went wrong.', got: u.got });
          if (pending.get(id) !== u) return end(404, { error: 'This upload has expired. Try again.' });
          u.got += n;
          end(200, { got: u.got });
        });
      });
    });
    app.post('/api/clips/upload/:id/finish', (req, res) => {
      const id = String(req.params.id);
      const u = pending.get(id);
      if (!u || u.uid !== uploader(req)) return res.status(404).json({ error: 'This upload has expired. Try again.' });
      if (u.busy || u.got !== u.size) return res.status(409).json({ got: u.got });
      pending.delete(id);
      try { fs.renameSync(u.file, tmpOf(u.c)); } catch { rm(u.file); return res.status(500).json({ error: 'Something went wrong.' }); }
      u.c.createdAt = Date.now();
      accept(u.c, u.uid, res);
    });
  }

  // ------------------------------------------------------------- feed
  // Stage 1 ranking: how well a clip holds people (above all: how many watch it to the end, how few swipe away
  // straight off) + likes - dislikes + freshness, a head start for new clips so they get seen at all, and a boost
  // for clips from friends or that friends liked.
  // Watching a clip to the end says more the longer the clip is: everyone finishes a 1-second clip, few finish a
  // 2-minute one. So how well a clip holds people counts by its length: about a third at 1 second, half at 5,
  // three quarters at 30, all of it from about 90 seconds (a little more at 2 minutes). A photo post counts as long as
  // its photos take to look at.
  const lengthOf = (c) => (c.photos ? 2.5 + 1.5 * (c.photos.length - 1) : c.duration || 15);
  const lengthWeight = (c) => Math.min(1.1, 0.3 + 0.7 * Math.log(1 + lengthOf(c) / 6) / Math.log(16));
  // Photo posts as clips are shown less: each one is left out of this share of the feeds it would be in (the person
  // posting it is told so first, and pointed to UnReads, which is made for photos). Not for their own feed; a paid
  // boost (boostFor) still reaches everyone it was paid for.
  const PHOTO_DOWNGRADE = 0.05;
  function score(c, uid, friends, followed = null) {
    const s = c.stats;
    if (c.dislikes?.[uid]) return -10; // (you said no: it goes to the very back)
    const hold = (s.watch + 2) / (s.views + 4);               // starts at 0.5, settles on the real average
    const complete = (s.done + 1) / (s.views + 5);            // watched to 90% or more (counts twice what hold does)
    const swiped = s.skips / (s.views + 5);                   // left within the first 15%
    let dislikes = 0;
    for (const _ in c.dislikes || {}) dislikes++;
    const dislikeRate = dislikes / (s.views + 10);
    let likes = 0;
    for (const _ in c.likes) likes++;
    const likeRate = (likes + 1) / (s.views + 10);
    const ageH = (Date.now() - (c.approvedAt || c.createdAt)) / 3600e3;
    // new clips first: a big head start for the first two days (it was 0.5 over three days, too little against old
    // clips with a good record, so new ones never got up there)
    const fresh = 1.3 * Math.exp(-ageH / 48);
    const explore = s.views < 30 ? 0.4 : 0;
    // rising: a new clip (under 4 days) that its first viewers watched to the end and liked goes up fast, so a good clip
    // gets popular instead of staying with its first few views
    const rising = ageH < 96 && s.views >= 4 ? Math.min(1.5, Math.max(0, 3 * ((s.done + 1) / (s.views + 5)) + 6 * likeRate - 1.2)) : 0;
    // old (over 2 weeks): steps back so the new ones have room
    const stale = ageH > 336 ? 0.5 : 0;
    const friendMade = friends.has(c.userId) ? 0.3 : (followed ? followed.has(c.userId) : follows?.isFollowing(uid, c.userId)) ? 0.3 : 0; // (a friend's, or someone you follow)
    let friendLiked = 0, friendReposted = 0;
    if (friends.size) {
      for (const id in c.likes) if (friends.has(id)) { friendLiked = 0.25; break; }
      for (const id in c.reposts || {}) if (friends.has(id)) { friendReposted = 0.35; break; } // a repost says more than a like
    }
    const skip = Math.min(0.6, (D.clipSkip[uid]?.[c.userId] || 0) * 0.2);
    const boost = safety.isFounder?.(c.userId) ? FOUNDER_BOOST : 0; // (the founder's clips come up more)
    // comments and shares say more than likes (the "Algo 101" summary weighs each kind of engagement)
    const commentRate = Math.min(0.5, (c.comments?.length || 0) / (s.views + 10));
    let reposts = 0;
    for (const _ in c.reposts || {}) reposts++;
    const shareRate = Math.min(0.5, reposts / (s.views + 10));
    // For You: how much this person should like it by what it is (long-term), and how this sitting is going
    const mine = taste.affinity(uid, c);
    return boost + 2.2 * mine.long + 1.2 * mine.now + 2.5 * commentRate + 3.5 * shareRate + (hold + 2 * complete) * lengthWeight(c) - 1.2 * swiped + 2 * likeRate - 4 * dislikeRate + fresh + rising - stale + explore + friendMade + friendLiked + friendReposted - skip + Math.random() * 0.3;
  }
  /** one line for "why am I seeing this" */
  function why(c, uid, friends) {
    if (friends.has(c.userId)) return { kind: 'friend' };
    if (follows?.isFollowing(uid, c.userId)) return { kind: 'following' };
    const rp = Object.keys(c.reposts || {}).find((id) => friends.has(id));
    if (rp) return { kind: 'friendReposted', user: pub(rp), text: rpText(c.reposts[rp]) };
    const f = Object.keys(c.likes).find((id) => friends.has(id));
    if (f) return { kind: 'friendLiked', user: pub(f) };
    if (c.stats.views < 20) return { kind: 'new' };
    return { kind: 'popular' };
  }
  function feed(uid, exclude = []) {
    const friends = new Set(Object.entries(rels(uid)).filter(([, t]) => t === 'friend').map(([id]) => id));
    const blocked = new Set(Object.entries(rels(uid)).filter(([, t]) => t === 'blocked').map(([id]) => id));
    const seen = D.clipSeen[uid] || {};
    const skipNow = new Set(exclude);
    // (each uploader is checked once, not once per clip: with thousands of clips this was most of the feed's time)
    const okUser = new Map();
    const userOk = (id) => { if (!okUser.has(id)) okUser.set(id, !blocked.has(id) && !!pub(id) && !D.users[id]?.deleted && canSeeProfile(uid, id)); return okUser.get(id); };
    const pool = Object.values(D.clips).filter((c) => c.status === 'approved' && !c.tutorial && !skipNow.has(c.id) && !c.censoring && userOk(c.userId) && inFeeds(c, uid) // (one being censored: not until it's done)
      && !(c.photos && c.userId !== uid && Math.random() < PHOTO_DOWNGRADE)); // (photo posts: left out of 5% of feeds; UnReads is for photos)
    const followed = new Set(follows?.followingOf(uid) || []);
    const rank = (list) => list.map((c) => [score(c, uid, friends, followed), c]).sort((a, b) => b[0] - a[0]).map(([, c]) => c);
    const unseen = pool.filter((c) => !seen[c.id]);
    const fresh = rank(unseen);
    // (cold start, see COLD_SLOTS: the fewest views first, shuffled among equals so they all get their turn; your own
    // clips and ones you said no to aren't tried on you)
    const knows = taste.known(uid);
    const coldAt = knows ? KNOWN_COLD_AT : COLD_AT;
    // (with a known taste the new clip tried on them leans to what they like: views count less than the match)
    const cold = unseen.filter((c) => c.stats.views < COLD_VIEWS && c.userId !== uid && !c.dislikes?.[uid] && !(D.clipSkip[uid]?.[c.userId] >= 3))
      .map((c) => [c.stats.views + Math.random() * 3 - (knows ? 25 * taste.affinity(uid, c).long : 0), c]).sort((a, b) => a[0] - b[0]).slice(0, coldAt.length).map(([, c]) => c);
    if (cold.length) {
      const rest = fresh.filter((c) => !cold.includes(c));
      cold.forEach((c, i) => rest.splice(Math.min(rest.length, coldAt[i] ?? rest.length), 0, c));
      fresh.splice(0, fresh.length, ...rest);
    }
    // exploration: the best clip from outside what they usually watch (taken from further down the list)
    if (knows && fresh.length > FEED_BATCH) {
      const outside = fresh.slice(FEED_BATCH).filter((c) => !cold.includes(c) && c.userId !== uid && taste.affinity(uid, c).long < 0.1).slice(0, EXPLORE_AT.length);
      for (const c of outside) fresh.splice(fresh.indexOf(c), 1);
      outside.forEach((c, i) => fresh.splice(Math.min(fresh.length, EXPLORE_AT[i]), 0, c));
    }
    // nothing new left: go round again, but watched clips come back slowly: first the ones watched longest ago
    // (more than 3 days, then more than 12 hours) and seen the fewest times, a little shuffled so it isn't the same
    // order every time; one seen in the last half hour only when there is nothing else at all
    const again = fresh.length < FEED_BATCH ? rewatchOrder(uid, pool.filter((c) => seen[c.id])) : [];
    const out = spread([...fresh, ...again], recentPosters(seen)).slice(0, FEED_BATCH);
    const b = boostFor(uid, (c) => c.status === 'approved' && !c.tutorial && !c.censoring && !skipNow.has(c.id) && !c.dislikes?.[uid] && userOk(c.userId) && inFeeds(c, uid));
    if (b) {
      const c = D.clips[b.clipId];
      const at = out.indexOf(c);
      if (at >= 0) out.splice(at, 1);
      out.splice(Math.min(2, out.length), 0, c);
      if (out.length > FEED_BATCH) out.pop();
      (b.to ||= {})[uid] = 0;
    }
    return out.map((c) => view(c, uid, { why: b && c.id === b.clipId ? { kind: 'boosted' } : why(c, uid, friends), seen: !!seen[c.id] }));
  }
  // Not the same people over and over: in a batch nobody comes twice in a row or more than MAX_PER_POSTER times,
  // and the people whose clips were just watched don't open the next batch. (Only when there is something else to
  // show: with few clips the order stays as ranked.)
  const MAX_PER_POSTER = 2;
  /** who posted the clips this person watched last (the most recent first) */
  function recentPosters(seen) {
    const last = Object.entries(seen).sort((a, b) => b[1] - a[1]).slice(0, 6);
    return new Set(last.map(([id]) => D.clips[id]?.userId).filter(Boolean));
  }
  function spread(list, recent) {
    const out = [], left = list.slice(), per = new Map();
    while (out.length < FEED_BATCH && left.length) {
      const prev = out[out.length - 1]?.userId;
      const fits = (c, strict) => c.userId !== prev && (per.get(c.userId) || 0) < (safety.isFounder?.(c.userId) ? FOUNDER_PER_BATCH : MAX_PER_POSTER) && (!strict || out.length >= 3 || !recent.has(c.userId));
      let i = left.findIndex((c) => fits(c, true));
      if (i < 0) i = left.findIndex((c) => fits(c, false));
      if (i < 0) i = 0; // (nobody else left)
      const [c] = left.splice(i, 1);
      out.push(c);
      per.set(c.userId, (per.get(c.userId) || 0) + 1);
    }
    return out.concat(left);
  }
  /** watched clips in the order they may come back (see feed) */
  function rewatchOrder(uid, list) {
    const seen = D.clipSeen[uid] || {}, n = D.clipSeenN[uid] || {}, now = Date.now();
    const tier = (c) => { const ago = now - seen[c.id]; return ago > 3 * 86400e3 ? 0 : ago > 12 * 3600e3 ? 1 : ago > 30 * 60e3 ? 2 : 3; };
    const key = new Map(list.map((c) => [c.id, (n[c.id] || 1) + Math.random() * 0.8 - (now - seen[c.id]) / 86400e3 / 10]));
    return list.sort((a, b) => tier(a) - tier(b) || key.get(a.id) - key.get(b.id));
  }
  /** Clips → Following: the clips of the people you follow, newest first */
  function followingFeed(uid, exclude = []) {
    const who = new Set(follows?.followingOf(uid) || []);
    const skipNow = new Set(exclude);
    const seenF = D.clipSeen[uid] || {};
    return Object.values(D.clips).filter((c) => who.has(c.userId) && c.status === 'approved' && !c.tutorial && !skipNow.has(c.id) && D.users[c.userId] && !D.users[c.userId].deleted && rels(uid)[c.userId] !== 'blocked' && canSeeProfile(uid, c.userId) && inFeeds(c, uid))
      // (newest first, but the ones not watched yet before the ones that were)
      .sort((a, b) => (!!seenF[a.id] - !!seenF[b.id]) || (b.approvedAt || b.createdAt) - (a.approvedAt || a.createdAt)).slice(0, FEED_BATCH).map((c) => view(c, uid, { why: { kind: 'following' }, seen: !!seenF[c.id] }));
  }
  /** a day in Türkiye's time, "2026-10-26" */
  const dayKey = (ts) => new Date(ts + 3 * 3600e3).toISOString().slice(0, 10);
  // The blue tick: what an UnTiddler needs before they can ask for it (ReTidl staff still decide). Each with how
  // far along they are.
  const VERIFY_NEEDS = { followers: 500, clips: 3, days: 30 };
  function verifyState(u, followers, clips) {
    const days = Math.floor((Date.now() - (u.createdAt || Date.now())) / 86400e3);
    const reqs = [
      { key: 'followers', have: followers, need: VERIFY_NEEDS.followers },
      { key: 'clips', have: clips, need: VERIFY_NEEDS.clips },
      { key: 'days', have: days, need: VERIFY_NEEDS.days },
      { key: 'twofa', have: u.totp || u.twoFactor ? 1 : 0, need: 1 },
      { key: 'clean', have: safety.bannedInfo?.(u) || safety.mutedInfo?.(u) ? 0 : 1, need: 1 }, // (not banned or muted right now)
    ].map((r) => ({ ...r, ok: r.have >= r.need }));
    const pending = Object.values(D.tickets || {}).some((t) => t.reporterId === u.id && t.category === 'verification' && t.status === 'open');
    return { verified: !!u.verified, pending, ready: reqs.every((r) => r.ok), reqs };
  }
  function markSeen(uid, id) {
    const seen = (D.clipSeen[uid] ||= {});
    seen[id] = Date.now();
    const n = (D.clipSeenN[uid] ||= {});
    n[id] = Math.min(50, (n[id] || 0) + 1);
    const ids = Object.keys(seen);
    if (ids.length > SEEN_KEPT) for (const old of ids.sort((a, b) => seen[a] - seen[b]).slice(0, ids.length - SEEN_KEPT)) { delete seen[old]; delete n[old]; }
  }

  // the editor's text and mentions, drawn into a see-through PNG by the app: sent just before the video (the upload
  // names it), then laid over the video while converting; dropped after 30 minutes if no video comes
  const overlays = new Map(); // token -> { uid, file, at }
  setInterval(() => { for (const [k, o] of overlays) if (Date.now() - o.at > 30 * 60e3) { overlays.delete(k); rm(o.file); } }, 60e3).unref();

  // photos sent for a photo clip that has not been posted yet (dropped if it never is)
  const photoUploads = new Map(); // url -> { uid, at }
  setInterval(() => { for (const [url, u] of photoUploads) if (Date.now() - u.at > 20 * 60e3) { photoUploads.delete(url); releaseMedia?.(url); } }, 60e3).unref();

  // ------------------------------------------------------------- sockets
  function attach(socket, on, uid) {
    // a photo clip: the photos come one at a time, then clips:photos:post makes the clip out of them
    on('clips:photo', (d) => {
      checkMayUpload(uid);
      if ([...photoUploads.values()].filter((x) => x.uid === uid).length >= PHOTOS_MAX * 2) fail('Wait a moment and try again.');
      if (typeof d.image !== 'string' || !d.image.startsWith('data:image/')) fail('Invalid image.');
      const url = imageData(d.image, 3 * 1024 * 1024, uid);
      photoUploads.set(url, { uid, at: Date.now() });
      return { url };
    });
    on('clips:overlay', (d) => {
      checkMayUpload(uid);
      const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(d.image || ''));
      const buf = m ? Buffer.from(m[1], 'base64') : null;
      if (!buf || buf.length < 100 || buf.length > 4e6 || buf.readUInt32BE(0) !== 0x89504e47) fail('That picture could not be read.');
      if ([...overlays.values()].filter((o) => o.uid === uid).length >= 5) fail('Wait a moment and try again.');
      const token = crypto.randomBytes(12).toString('hex');
      const file = path.join(TMP, `ov-${token}.png`);
      fs.writeFileSync(file, buf);
      overlays.set(token, { uid, file, at: Date.now() });
      return { token };
    });
    on('clips:photos:post', async (d) => {
      checkMayUpload(uid);
      const sent = (Array.isArray(d.photos) ? d.photos : []).slice(0, PHOTOS_MAX * 2);
      let photos = [...new Set(sent.filter((u) => photoUploads.get(u)?.uid === uid))];
      if (!photos.length) fail('Choose at least one photo.');
      if (photos.length > PHOTOS_MAX) fail(`A photo clip can have up to ${PHOTOS_MAX} photos.`);
      // the phone editor's words, GIF stickers, filter and light, put into each photo (its own place for each: d.edits[i])
      const edits = Array.isArray(d.edits) ? d.edits : [];
      if (edits.some(Boolean)) {
        const done = [];
        for (const u of photos) {
          const e = editOf({ ...(edits[sent.indexOf(u)] || {}), start: 0 });
          done.push(e ? (await bakePhoto(u, e)) || u : u);
        }
        for (const u of done) if (!photoUploads.has(u)) photoUploads.set(u, { uid, at: Date.now() });
        photos = done;
      }
      const trusted = isTrusted(uid);
      const c = { id: store.id(), userId: uid, caption: strTok(d.caption, 150).replace(/\s+/g, ' '), photos, status: trusted ? 'approved' : 'review', createdAt: Date.now(), ...(trusted ? { approvedAt: Date.now() } : {}),
        stats: { views: 0, watch: 0, done: 0, skips: 0 }, likes: {}, reports: {}, ...(songOf(d.music) ? { music: songOf(d.music) } : {}), ...audienceOf(d) };
      const tagged = [...new Set((Array.isArray(d.mentions) ? d.mentions : []).map(String))].filter((id) => rels(uid)[id] === 'friend' && !(D.users[id]?.bannedUntil > Date.now())).slice(0, 5);
      if (tagged.length) c.mentions = tagged;
      D.clips[c.id] = c;
      for (const u of photos) photoUploads.delete(u);
      store.save();
      if (c.status === 'review') tellStaff();
      else tellMentions(c);
      return { clip: view(c, uid) };
    });
    if (isStaff(uid)) setTimeout(() => socket.emit('clips:queue', { count: queueSize() }), 1500); // the badge on Home → Klipler
    const visible = (id) => {
      const c = D.clips[id];
      if (!c || (c.status !== 'approved' && c.userId !== uid && !isStaff(uid))) fail('That clip is not available.');
      if (!canSeeProfile(uid, c.userId)) fail("This person's clips are private.");
      if (!mayWatch(c, uid)) fail('That clip is not available.');
      return c;
    };
    on('clips:feed', (d) => ({ clips: d.following ? followingFeed(uid, Array.isArray(d.exclude) ? d.exclude.slice(0, 200).map(String) : []) : feed(uid, Array.isArray(d.exclude) ? d.exclude.slice(0, 50).map(String) : []), queue: isStaff(uid) ? queueSize() : 0 }));
    // Clips → search: people (who post clips, your friends and who you follow, or anyone by their exact username)
    // and clips (by caption, song, or who posted them)
    on('clips:search', (d) => {
      // (letters are folded, so case and Turkish letters don't matter: "sukru" finds "Şükrü", "isik" finds "Işık")
      const fold = (x) => String(x || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
      // "#tag": the clips with that hashtag in their caption, the most liked first (server/hashtags.js)
      const tag = HT.asTag(str(d.q, 60));
      if (tag) {
        const blockedBy = (id) => rels(uid)[id] === 'blocked' || rels(id)?.[uid] === 'blocked';
        const hits = [];
        for (const c of Object.values(D.clips)) {
          if (c.status !== 'approved' || c.tutorial || c.censoring || !D.users[c.userId] || D.users[c.userId].deleted || blockedBy(c.userId) || !canSeeProfile(uid, c.userId) || !inFeeds(c, uid)) continue;
          if (!HT.tagsOf(c.caption).includes(tag)) continue;
          let likes = 0;
          for (const _ in c.likes) likes++;
          hits.push([Math.log2(1 + likes) - (Date.now() - (c.approvedAt || c.createdAt)) / 86400e3 / 30, c]);
        }
        return { users: [], clips: hits.sort((a, b) => b[0] - a[0]).slice(0, 90).map(([, c]) => view(c, uid)), tag: { name: str(d.q, 60).trim().slice(1), count: hits.length } };
      }
      const q = fold(str(d.q, 60)).replace(/^@/, '').replace(/#/g, '').replace(/\s+/g, ' ').trim();
      if (q.length < 2) return { users: [], clips: [] };
      // every word typed has to be found (in any order); a word found at the start of a word counts more
      const words = q.split(' ').filter(Boolean);
      const starts = (hay, w) => hay.startsWith(w) || hay.includes(' ' + w) || hay.includes('_' + w) || hay.includes('.' + w);
      const blockedBy = (id) => rels(uid)[id] === 'blocked' || rels(id)?.[uid] === 'blocked';
      const posted = new Set(Object.values(D.clips).filter((c) => c.status === 'approved' && !c.tutorial).map((c) => c.userId));
      const known = (id) => posted.has(id) || rels(uid)[id] === 'friend' || follows?.isFollowing(uid, id);
      // people: by username or display name (anywhere in it); exact names first, then people you know or who post
      // clips, then names that start with it, then the most followed
      const users = [];
      for (const u of Object.values(D.users)) {
        if (u.deleted || u.deactivated || u.id === uid || blockedBy(u.id) || safety.bannedInfo?.(u)) continue;
        const un = fold(u.username), dn = fold(u.displayName);
        if (!un.includes(q) && !dn.includes(q) && !words.every((w) => un.includes(w) || dn.includes(w))) continue;
        const score = (un === q || dn === q ? 8 : 0) + (known(u.id) ? 3 : 0) + (un.startsWith(q) || dn.startsWith(q) || dn.split(/\s+/).some((w) => w.startsWith(q)) ? 2 : 0);
        users.push([u, score]);
      }
      const ranked = users.sort((a, b) => b[1] - a[1]).slice(0, 40)
        .map(([u, sc]) => [u, sc + (follows?.info(u.id, uid).followers || 0) / 1000]).sort((a, b) => b[1] - a[1]).slice(0, 20)
        .map(([u]) => ({ ...pub(u.id), ...(follows ? follows.info(u.id, uid) : {}) }));
      // clips: by caption, the words on the video, song, artist or who posted it. The whole phrase in the caption first, then the words found
      // at the start of words, then the most liked (a little less for old ones), newest last
      const okUser = new Map();
      const userOk = (id) => { if (!okUser.has(id)) okUser.set(id, !!D.users[id] && !D.users[id].deleted && !blockedBy(id) && canSeeProfile(uid, id)); return okUser.get(id); };
      const found = [];
      for (const c of Object.values(D.clips)) {
        if (c.status !== 'approved' || c.tutorial || c.censoring || !userOk(c.userId) || !inFeeds(c, uid)) continue;
        const cap = fold(`${c.caption || ''} ${c.onVideo || ''}`).replace(/#/g, ''), seen = fold(c.seenText), song = fold(`${c.music?.name || ''} ${c.music?.artist || ''}`), who = fold(`${D.users[c.userId].username} ${D.users[c.userId].displayName || ''}`);
        const hay = `${cap} ${seen} ${song} ${who}`;
        if (!words.every((w) => hay.includes(w))) continue;
        let likes = 0;
        for (const _ in c.likes) likes++;
        const ageD = (Date.now() - (c.approvedAt || c.createdAt)) / 86400e3;
        const score = (cap.includes(q) ? 6 : 0) + words.reduce((s, w) => s + (starts(cap, w) ? 3 : cap.includes(w) ? 2 : starts(song, w) || starts(who, w) ? 1.5 : 1), 0) + Math.log2(1 + likes) / (1 + ageD / 60);
        found.push([score, c]);
      }
      const clips = found.sort((a, b) => b[0] - a[0] || b[1].createdAt - a[1].createdAt).slice(0, 60).map(([, c]) => view(c, uid));
      return { users: ranked, clips };
    });
    // Clips → Explore: what's popular lately (the last 2 weeks, by likes, views and how well it holds people) and
    // UnTiddlers to follow (the most followed who post clips, not ones you follow already)
    on('clips:explore', () => {
      const blocked = (id) => rels(uid)[id] === 'blocked' || rels(id)?.[uid] === 'blocked';
      const okUser = new Map();
      const userOk = (id) => { if (!okUser.has(id)) okUser.set(id, !!D.users[id] && !D.users[id].deleted && !blocked(id) && canSeeProfile(uid, id)); return okUser.get(id); };
      const since = Date.now() - 14 * 86400e3;
      const count = (o) => { let n = 0; for (const _ in o || {}) n++; return n; };
      const hot = [];
      const posters = new Map(); // uploaderId -> live clips
      for (const c of Object.values(D.clips)) {
        if (c.status !== 'approved' || c.tutorial || c.censoring || !userOk(c.userId) || !inFeeds(c, uid)) continue;
        posters.set(c.userId, (posters.get(c.userId) || 0) + 1);
        if ((c.approvedAt || c.createdAt) < since) continue;
        const s = c.stats;
        // (newer counts more: a clip from today with a few likes can be up there, not only the first week's big ones)
        const ageD = (Date.now() - (c.approvedAt || c.createdAt)) / 86400e3;
        hot.push([(count(c.likes) * 3 + s.views * 0.5 + ((s.watch + 2) / (s.views + 4)) * 20 * lengthWeight(c)) / (1 + ageD / 3), c]);
      }
      // (at most 3 of one person's, so it's everyone's clips)
      const perUser = new Map();
      const trending = hot.sort((a, b) => b[0] - a[0]).filter(([, c]) => { const n = (perUser.get(c.userId) || 0) + 1; perUser.set(c.userId, n); return n <= 3; }).slice(0, 36).map(([, c]) => view(c, uid));
      const creators = [...posters.keys()].filter((id) => id !== uid && !follows?.isFollowing(uid, id))
        .map((id) => [id, (follows ? follows.info(id, uid).followers : 0) + posters.get(id) * 0.1]).sort((a, b) => b[1] - a[1]).slice(0, 12)
        .map(([id]) => ({ ...pub(id), ...(follows ? follows.info(id, uid) : {}), clips: posters.get(id) }));
      // (and the hashtags used most in clips of the last 2 weeks)
      const tags = HT.trending(Object.values(D.clips).filter((c) => c.status === 'approved' && !c.tutorial && (c.approvedAt || c.createdAt) > since).map((c) => c.caption), 15);
      return { trending, creators, tags };
    });
    // a boosted server's clips (level 1): the latest clips of its members
    on('clips:server', (d) => {
      const s = D.servers[d.serverId];
      if (!s || !s.members.includes(uid)) fail('Server not found.');
      if (!ctx.boostPerks?.(s)?.serverClips) fail('Server clips come with boost level 1.');
      const members = new Set(s.members);
      const clips = Object.values(D.clips).filter((c) => members.has(c.userId) && c.status === 'approved' && !c.tutorial && !c.censoring && D.users[c.userId] && !D.users[c.userId].deleted && rels(uid)[c.userId] !== 'blocked' && canSeeProfile(uid, c.userId) && inFeeds(c, uid))
        .sort((a, b) => (b.approvedAt || b.createdAt) - (a.approvedAt || a.createdAt)).slice(0, 60).map((c) => view(c, uid));
      return { clips };
    });
    on('clips:get', (d) => ({ clip: view(visible(d.id), uid) }));
    // a part of a clip as a sticker (up to 7 seconds, cut to a square): a GIF on your own stickers that remembers its clip
    on('clips:sticker', async (d) => {
      safety.checkNotMuted(uid);
      const c = visible(d.id);
      if (c.photos) fail('Only videos can be turned into stickers.');
      if (c.status !== 'approved' || c.audience === 'friends' || c.audience === 'except') fail('This clip cannot be turned into a sticker.');
      const me = D.users[uid];
      me.stickers ||= [];
      const most = perks(uid).stickers + dalga().extra(uid, 'stickers');
      if (me.stickers.length >= most) fail(`You can have up to ${most} stickers.`);
      if (stickerBusy.has(uid)) fail('Wait a moment and try again.');
      const start = Math.max(0, Math.min((c.duration || 7) - 0.5, Number(d.start) || 0));
      const len = Math.max(0.5, Math.min(7, Number(d.len) || 7));
      const frac = (v, dflt) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : dflt; };
      const size = Math.max(0.2, frac(d.size, 1)), x = frac(d.x, 0.5), y = frac(d.y, 0.5);
      const side = `min(iw,ih)*${size.toFixed(4)}`;
      const crop = `crop=w='${side}':h='${side}':x='(iw-${side})*${x.toFixed(4)}':y='(ih-${side})*${y.toFixed(4)}'`;
      const out = path.join(TMP, `${c.id}-${uid}-sticker.gif`);
      stickerBusy.add(uid);
      let url;
      try {
        // (too big for a sticker: again smaller)
        for (const [px, fps] of [[256, 12], [200, 10], [150, 8]]) {
          const r = await runTool(FFMPEG, ['-v', 'error', '-ss', start.toFixed(2), '-t', len.toFixed(2), '-i', c.mp4 ? fileOf(c, 'mp4') : fileOf(c, 'webm'), '-an', '-vf', `${crop},fps=${fps},scale=${px}:${px}:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=3`, '-loop', '0', '-y', out], 60e3);
          if (!r.ok) continue;
          const buf = await fs.promises.readFile(out);
          if (buf.length <= STICKER_GIF_MAX) { url = imageData(`data:image/gif;base64,${buf.toString('base64')}`, STICKER_GIF_MAX, uid); break; }
        }
      } finally { stickerBusy.delete(uid); await rm(out); }
      if (!url) fail('That sticker could not be made. Try a shorter part.');
      let name = str(d.name, 32).toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
      if (name.length < 2) name = 'clip';
      const base = name.slice(0, 29);
      for (let i = 2; me.stickers.some((e) => e.name === name); i++) name = base + '_' + i;
      me.stickers.push({ id: store.id(), name, url, by: uid, at: Date.now() });
      D.stickerMakers[url] ||= { by: uid, at: Date.now(), serverId: null, clip: c.id };
      store.save();
      return { stickers: me.stickers };
    });
    // boosting a clip of your own with Dalga (see BOOST_PLANS)
    const boostable = (id) => {
      const c = D.clips[id];
      if (!c || c.userId !== uid) fail('Clip not found.');
      if (c.status !== 'approved' || c.tutorial) fail('Only a clip that is live in the feed can be boosted.');
      if (require('./lockdown').noWave) fail('Boosting clips is turned off.'); // (ReTidl: no Wave, so no boosts either)
      if (D.users[uid]?.ageGroup === '10-12') fail('Boosting is for people 13 and over.');
      if (!dalga()?.allowed(uid)) fail('Dalga is not open yet.');
      return c;
    };
    // ReTidl Studio → Öne Çıkarma: boosts running now, the ones that ended, and the clips that could be boosted
    const myBoostable = () => mine(uid).filter((c) => c.status === 'approved' && !c.tutorial && !liveBoost(c)).sort((x, y) => y.stats.views - x.stats.views);
    on('clips:boosts:mine', () => {
      const mineB = D.clipBoosts.filter((b) => b.uid === uid).sort((x, y) => y.at - x.at);
      const brief = (b) => { const c = D.clips[b.clipId]; return { id: b.id, clip: c ? { id: c.id, thumb: view(c, uid).thumb, caption: c.caption || '', status: c.status } : null, people: b.people, n: b.n, dalga: b.units / (dalga()?.UNIT || 10), back: (b.back || 0) / (dalga()?.UNIT || 10), at: b.at, until: b.until, done: b.done || null }; };
      return {
        plans: BOOST_PLANS, presets: BOOST_PRESETS, pricing: BOOST, days: BOOST_DAYS, balance: dalga() ? dalga().balance(uid) / dalga().UNIT : 0, kid: D.users[uid]?.ageGroup === '10-12', open: !!dalga()?.allowed(uid),
        active: mineB.filter((b) => !b.done).map(brief), past: mineB.filter((b) => b.done).slice(0, 30).map(brief),
        boostable: myBoostable().slice(0, 30).map((c) => view(c, uid)),
      };
    });
    // the full-screen "boost it" pop-up: at most every 3 days, for creators with a live clip that isn't boosted
    // (it remembers when it was shown: users[id].boostPromoAt)
    on('clips:boost:promo', () => {
      const u = D.users[uid];
      if (!u || require('./lockdown').noWave || u.ageGroup === '10-12' || !dalga()?.allowed(uid) || Date.now() - (u.boostPromoAt || 0) < 3 * 86400e3) return {};
      const c = myBoostable()[0];
      if (!c) return {};
      u.boostPromoAt = Date.now();
      store.touch?.();
      return { clip: view(c, uid), plans: BOOST_PLANS, days: BOOST_DAYS };
    });
    on('clips:boost:plans', (d) => {
      const c = boostable(d.id);
      const b = liveBoost(c);
      return { views: c.stats.views, plans: BOOST_PLANS, presets: BOOST_PRESETS, pricing: BOOST, days: BOOST_DAYS, balance: dalga().balance(uid) / dalga().UNIT, boost: b ? { people: b.people, n: b.n, until: b.until } : null };
    });
    on('clips:boost', (d) => {
      const c = boostable(d.id);
      if (liveBoost(c)) fail('This clip is already boosted.');
      // (people: any number from BOOST.min; older apps send one of the old plans)
      const people = Math.round(Number(d.people) || ({ s: 100, m: 300, l: 1000 })[d.plan] || Number(d.plan) || 0);
      if (!(people >= BOOST.min) || people > 10_000_000) fail(`Choose at least ${BOOST.min} people.`);
      const units = boostUnits(people);
      const plan = { key: String(people), people };
      const u = D.users[uid];
      const earnedBefore = Math.min(u.dalgaEarned || 0, dalga().balance(uid));
      dalga().spend(uid, units, 'boost', c.id);
      const now = Date.now();
      D.clipBoosts.push({ id: crypto.randomBytes(6).toString('hex'), clipId: c.id, uid, plan: plan.key, people: plan.people, units, earned: Math.min(units, earnedBefore), at: now, until: now + boostDays(people) * 86400e3, to: {}, n: 0 });
      store.save();
      return { clip: view(c, uid) };
    });
    on('clips:mine', () => ({
      clips: mine(uid).filter((c) => !c.tutorial).sort((a, b) => b.createdAt - a.createdAt).map((c) => view(c, uid)),
      trusted: isTrusted(uid), limits: { seconds: lim(uid).seconds, mb: Math.round(lim(uid).bytes / 1048576), perDay: lim(uid).perDay, photos: PHOTOS_MAX },
      history: Object.keys(D.clipSeen[uid] || {}).length,
    }));
    on('clips:of', (d) => (!canSeeProfile(uid, d.userId) ? { clips: [], reposts: [], private: true } : {
      clips: Object.values(D.clips).filter((c) => c.userId === d.userId && c.status === 'approved' && !c.tutorial && mayWatch(c, uid)).sort((a, b) => b.createdAt - a.createdAt).slice(0, 60).map((c) => view(c, uid)),
      // what this person reposted, the latest repost first
      reposts: Object.values(D.clips).filter((c) => c.reposts?.[d.userId] && c.status === 'approved' && D.users[c.userId] && !D.users[c.userId].deleted && rels(uid)[c.userId] !== 'blocked' && mayWatch(c, uid))
        .sort((a, b) => rpAt(b.reposts[d.userId]) - rpAt(a.reposts[d.userId])).slice(0, 60).map((c) => view(c, uid, { repostText: rpText(c.reposts[d.userId]) })),
    }));
    // saving a clip for later (a bookmark; nobody else sees it), and the saved ones, the latest saved first
    on('clips:save', (d) => {
      const c = visible(d.id);
      const mine = (D.clipSaves[uid] ||= {});
      if (d.on) {
        if (Object.keys(mine).length >= 2000) fail('You saved a lot of clips already. Remove some first.');
        mine[c.id] = Date.now();
      } else delete mine[c.id];
      store.touch?.();
      return { saved: !!mine[c.id] };
    });
    on('clips:saved', () => {
      const mine = D.clipSaves[uid] || {};
      const clips = Object.entries(mine).sort((a, b) => b[1] - a[1]).map(([id]) => D.clips[id])
        .filter((c) => c && c.status === 'approved' && D.users[c.userId] && !D.users[c.userId].deleted && mayWatch(c, uid) && canSeeProfile(uid, c.userId) && mayWatch(c, uid))
        .slice(0, 300).map((c) => view(c, uid));
      return { clips };
    });
    // everyone who reposted a clip with what they wrote: people I know first, then the latest
    on('clips:reposters', (d) => {
      const c = visible(d.id);
      const r = rels(uid);
      const known = (id) => (r[id] === 'friend' || follows?.isFollowing(uid, id) ? 1 : 0);
      const ids = Object.keys(c.reposts || {}).filter((id) => id !== uid && D.users[id] && !D.users[id].deleted && r[id] !== 'blocked' && canSeeProfile(uid, id))
        .sort((a, b) => known(b) - known(a) || rpAt(c.reposts[b]) - rpAt(c.reposts[a])).slice(0, 200);
      return { people: ids.map((id) => ({ user: pub(id), text: rpText(c.reposts[id]) })) };
    });
    on('clips:repost', (d) => {
      const c = visible(d.id);
      if (c.status !== 'approved') fail('That clip is not available.');
      if (c.userId === uid) fail("You can't repost your own clip.");
      // (reposting again with other words keeps the first time, so it does not jump to the top of the profile)
      if (d.on) { safety.checkNotMuted(uid); (c.reposts ||= {})[uid] = { at: rpAt(c.reposts[uid]) || Date.now(), text: strTok(d.text, 150).replace(/\s+/g, ' ') }; } else if (c.reposts) delete c.reposts[uid];
      store.save();
      if (d.on) { notify?.add(c.userId, 'clip_repost', uid, { clip: c.id }, { text: c.reposts[uid].text }); act('share', uid, c); taste.learn(uid, c, 'share'); }
      else notify?.remove(c.userId, 'clip_repost', uid, { clip: c.id });
      return { reposts: Object.keys(c.reposts || {}).length, reposted: !!c.reposts?.[uid], repostText: rpText(c.reposts?.[uid]) };
    });
    // one view = one time someone left a clip: how much of it they watched (0..1, more than 1 = watched it again)
    on('clips:view', (d) => {
      const c = D.clips[d.id];
      if (!c || c.status !== 'approved') return;
      let part = Math.max(0, Math.min(3, Number(d.watched) || 0));
      // a photo post has no length: how long it stayed on screen against the time its photos take to look at (2.5 s
      // for the first, 1.5 s for each more), or the share of its photos seen, whichever says more. (Older apps send
      // only "watched": then that.)
      if (c.photos && (d.seconds != null || d.seen != null)) {
        const n = c.photos.length, secs = Math.max(0, Math.min(600, Number(d.seconds) || 0)), seenN = Math.max(0, Math.min(n, Number(d.seen) || 0));
        part = Math.min(1.5, Math.max(n > 1 ? seenN / n : 0, secs / (2.5 + 1.5 * (n - 1))));
      }
      if (c.userId !== uid) { // (your own views don't count)
        // (one of the people a boost brought it to: counted for the boost, not for Creator Rewards)
        const bst = liveBoost(c), viaBoost = !!bst && bst.to?.[uid] === 0;
        if (viaBoost) { bst.to[uid] = 1; bst.n++; if (bst.n >= bst.people) settleBoosts(); }
        c.stats.views++;
        c.stats.watch += Math.min(1.5, part);
        if (part >= 0.9) c.stats.done++;
        if (part < 0.15) c.stats.skips++;
        if (part >= 0.5 && !viaBoost) act('view', uid, c);
        taste.learn(uid, c, 'view', part);
        // (ReTidl Studio's views per day: one number per UnTiddler per day, not per clip)
        const days = (D.clipDays[c.userId] ||= {}), day = dayKey(Date.now());
        days[day] = (days[day] || 0) + 1;
        if (Object.keys(days).length > 90) for (const k of Object.keys(days).sort().slice(0, -90)) delete days[k];
      }
      markSeen(uid, c.id);
      store.touch(); // (a view: light, see store.js)
    });
    on('clips:like', (d) => {
      const c = visible(d.id);
      if (d.on) { c.likes[uid] = Date.now(); if (c.dislikes) delete c.dislikes[uid]; } else delete c.likes[uid];
      store.touch(); // (a like: light, see store.js)
      if (d.on) { notify?.add(c.userId, 'clip_like', uid, { clip: c.id }); act('like', uid, c); taste.learn(uid, c, 'like'); }
      else notify?.remove(c.userId, 'clip_like', uid, { clip: c.id });
      return { likes: Object.keys(c.likes).length, liked: !!c.likes[uid], disliked: !!c.dislikes?.[uid], dislikes: Object.keys(c.dislikes || {}).length };
    });
    // a dislike: this clip goes to the back of your feed, that uploader comes up a little less (half a "not
    // interested"), and many dislikes lower the clip for everyone. A like and a dislike can't both be on
    on('clips:dislike', (d) => {
      const c = visible(d.id);
      if (c.userId === uid) fail("You can't dislike your own clip.");
      const had = !!c.dislikes?.[uid];
      if (d.on) {
        (c.dislikes ||= {})[uid] = Date.now();
        if (c.likes[uid]) { delete c.likes[uid]; notify?.remove(c.userId, 'clip_like', uid, { clip: c.id }); }
        if (!had) { const m = (D.clipSkip[uid] ||= {}); m[c.userId] = Math.min(5, (m[c.userId] || 0) + 0.5); taste.learn(uid, c, 'dislike'); }
      } else if (c.dislikes) delete c.dislikes[uid];
      store.touch();
      return { likes: Object.keys(c.likes).length, liked: !!c.likes[uid], disliked: !!c.dislikes?.[uid], dislikes: Object.keys(c.dislikes || {}).length };
    });
    // --- comments (only on clips that are live; people the uploader blocked can't write)
    // A comment can be liked, answered (one level: an answer to an answer joins the same thread) and reported.
    // Reports work like on clips: moderators see every reported comment, and after REPORTS_TO_HIDE reports from
    // different people it is hidden from everyone else until a moderator deletes it or says it can stay.
    const commentOf = (c, id) => (c.comments || []).find((x) => x.id === id);
    /** does this text have one of the words this maker filters? (any case, also with dots or spaces between the letters) */
    const filterHits = (owner, text) => {
      const words = owner?.commentFilter;
      if (!words?.length || !text) return false;
      const low = text.toLocaleLowerCase('tr-TR');
      const tight = low.replace(/[^\p{L}\p{N}]+/gu, '');
      return words.some((w) => low.includes(w) || (w.length >= 4 && tight.includes(w.replace(/[^\p{L}\p{N}]+/gu, ''))));
    };
    const commentView = (c, m) => ({
      id: m.id, user: pubFor(uid, m.userId), text: m.text, at: m.at, replyTo: m.replyTo || null, ...(m.tip ? { tip: m.tip } : {}), ...(m.sticker ? { sticker: m.sticker } : {}), ...(m.gif ? { gif: m.gif } : {}), ...(m.image ? { image: m.image } : {}),
      uploader: m.userId === c.userId, own: m.userId === uid, mine: m.userId === uid || c.userId === uid || isStaff(uid),
      likes: Object.keys(m.likes || {}).length, liked: !!m.likes?.[uid], reported: !!m.reports?.[uid], creatorLiked: m.userId !== c.userId && !!m.likes?.[c.userId],
      pinned: c.pinned === m.id, canPin: c.userId === uid && !m.replyTo, ...(m.filtered ? { filtered: true, canAllow: c.userId === uid || isStaff(uid) } : {}),
      ...(isStaff(uid) && m.reports ? { reports: Object.values(m.reports), hidden: !!m.hidden } : {}),
    });
    on('clips:comments', (d) => {
      const c = visible(d.id);
      const blocked = rels(uid);
      const all = (c.comments || []).filter((m) => (UNCLAIMED.test(m.userId) || (D.users[m.userId] && !D.users[m.userId].deleted)) && blocked[m.userId] !== 'blocked' && rels(c.userId)[m.userId] !== 'blocked' && (!m.hidden || isStaff(uid)) && (!m.filtered || m.userId === uid || c.userId === uid || isStaff(uid)));
      // the pinned comment, then those with a gift (the biggest first), then newest first; under each one its answers, oldest first
      const answers = new Map();
      for (const x of all) if (x.replyTo) (answers.get(x.replyTo) || answers.set(x.replyTo, []).get(x.replyTo)).push(x);
      return {
        comments: all.filter((m) => !m.replyTo).reverse().sort((x, y) => (y.id === c.pinned) - (x.id === c.pinned) || (y.tip || 0) - (x.tip || 0)).map((m) => ({ ...commentView(c, m), replies: (answers.get(m.id) || []).map((x) => commentView(c, x)) })),
        count: (c.comments || []).length,
        tips: c.userId !== uid && dalga().allowed(uid),
      };
    });
    on('clips:comment', (d) => {
      const c = visible(d.id);
      if (c.status !== 'approved') fail('Comments open once the clip is live.');
      safety.checkNotMuted(uid);
      if (rels(c.userId)[uid] === 'blocked') fail("You can't comment on this clip.");
      const text = strTok(d.text, 300).replace(/\s+/g, ' ');
      // a GIF (KLIPY only) can go with the words, or be the whole comment
      let gif = null;
      if (d.gif && typeof d.gif === 'object') {
        const url = str(d.gif.url, 400);
        if (!isGifUrl?.(url)) fail('Invalid GIF.');
        gif = { url, w: Math.min(4000, Number(d.gif.w) || 0), h: Math.min(4000, Number(d.gif.h) || 0) };
      }
      // or one photo (a picture stored like any other upload; removed with the comment)
      if (d.image && gif) fail('A comment can have a GIF or a photo, not both.');
      const image = typeof d.image === 'string' && d.image.startsWith('data:image/') ? imageData(d.image, 3 * 1024 * 1024, uid) : null;
      // or a sticker, as in a chat
      const found = typeof d.sticker?.url === 'string' ? stickerOf(uid, d.sticker.url) : null;
      if (d.sticker && !found) fail('That sticker is gone.');
      if (found && (gif || image)) fail('A comment can have a GIF or a photo, not both.');
      const sticker = found ? { url: found.url, name: found.name } : null;
      if (!text && !gif && !image && !sticker && !d.dalga) fail('Write a comment.');
      let parent = d.replyTo ? commentOf(c, d.replyTo) : null;
      if (d.replyTo && !parent) fail('That comment is gone.');
      if (parent?.replyTo) parent = commentOf(c, parent.replyTo) || parent; // answering an answer: same thread
      checkSendRate?.(uid);
      // the same words under clip after clip (not on your own clips, not with a gift, not for staff; a picture alone is no spam)
      const watch = text && !d.dalga && c.userId !== uid && !isStaff(uid);
      const spam = watch ? commentSpam.check(uid, c.id, text) : null;
      if (spam?.spam) {
        for (const e of spam.earlier) {
          const m = D.clips[e.clip]?.comments?.find((x) => x.id === e.comment);
          if (m) { (m.reports ||= {}).auto = 'spam'; m.hidden = true; }
        }
        if (spam.earlier.length) { store.save(); tellStaff(); safety.log(null, 'comment_spam', 'user', uid, '', text.slice(0, 120)); }
        fail(spam.cooldown ? 'You cannot comment for a while because of spam.' : 'This looks like spam. Write something different.');
      }
      const tip = d.dalga ? dalga().tip(uid, c.userId, d.dalga, c.id) : 0; // (a tip with the comment: server/dalga.js)
      // the clip's maker doesn't want these words under their clips (Studio → Comment filter): the comment is kept,
      // but only its writer and the maker see it (the maker can let it through)
      const filtered = c.userId !== uid && filterHits(D.users[c.userId], text);
      const m = { id: store.id(), userId: uid, text, at: Date.now(), ...(tip ? { tip } : {}), ...(sticker ? { sticker } : {}), ...(gif ? { gif } : {}), ...(image ? { image } : {}), ...(parent ? { replyTo: parent.id } : {}), ...(filtered ? { filtered: true } : {}) };
      (c.comments ||= []).push(m);
      if (watch) commentSpam.note(uid, c.id, m.id, text);
      act('comment', uid, c);
      taste.learn(uid, c, 'comment');
      if (c.comments.length > COMMENTS_MAX) releaseMedia?.(...c.comments.splice(0, c.comments.length - COMMENTS_MAX).map((x) => x.image));
      store.save();
      // the person answered, and the clip's owner (once, if they are the same person)
      const said = text || (gif ? 'GIF' : image ? '📷' : sticker ? `:${sticker.name}:` : '');
      if (!filtered && parent && parent.userId !== uid) notify?.add(parent.userId, 'comment_reply', uid, { clip: c.id, comment: m.id }, { text: said });
      if (!filtered && c.userId !== uid && c.userId !== parent?.userId) notify?.add(c.userId, 'clip_comment', uid, { clip: c.id, comment: m.id }, { text: said });
      return { comment: commentView(c, m), count: c.comments.length };
    });
    // the maker lets a filtered comment through (it shows to everyone from now on)
    on('clips:comment:allow', (d) => {
      const c = visible(d.id);
      if (c.userId !== uid && !isStaff(uid)) fail('Only the clip\'s maker can do that.');
      const m = commentOf(c, d.commentId);
      if (!m) fail('That comment is gone.');
      delete m.filtered;
      store.save();
      return { comment: commentView(c, m) };
    });
    // Studio → Comment filter: the words (up to 100) your clips' comments can't have
    on('clips:filter:get', () => ({ words: D.users[uid].commentFilter || [] }));
    on('clips:filter:set', (d) => {
      const words = [...new Set([].concat(d.words || []).map((w) => str(String(w), 40).trim().toLocaleLowerCase('tr-TR')).filter((w) => w.length >= 2))].slice(0, 100);
      if (words.length) D.users[uid].commentFilter = words; else delete D.users[uid].commentFilter;
      store.save();
      return { words };
    });
    // the uploader can pin one comment to the top of their clip
    on('clips:comment:pin', (d) => {
      const c = visible(d.id);
      if (c.userId !== uid) fail('Only the uploader can pin a comment.');
      const m = commentOf(c, d.commentId);
      if (!m) fail('That comment is gone.');
      if (m.replyTo) fail('Only a comment can be pinned, not a reply.');
      if (d.on) c.pinned = m.id; else if (c.pinned === m.id) delete c.pinned;
      store.save();
      return { pinned: c.pinned || null };
    });
    on('clips:comment:like', (d) => {
      const c = visible(d.id);
      const m = commentOf(c, d.commentId);
      if (!m) fail('That comment is gone.');
      m.likes ||= {};
      if (d.on) m.likes[uid] = Date.now(); else delete m.likes[uid];
      store.touch(); // (a like: light)
      if (d.on) notify?.add(m.userId, 'comment_like', uid, { clip: c.id, comment: m.id }, { text: m.text });
      else notify?.remove(m.userId, 'comment_like', uid, { clip: c.id, comment: m.id });
      return { likes: Object.keys(m.likes).length, liked: !!m.likes[uid], creatorLiked: m.userId !== c.userId && !!m.likes[c.userId] };
    });
    on('clips:comment:report', (d) => {
      const c = visible(d.id);
      const m = commentOf(c, d.commentId);
      if (!m) fail('That comment is gone.');
      if (m.userId === uid) fail("You can't report your own comment.");
      if (m.reports?.[uid]) fail('You have already reported this comment.');
      (m.reports ||= {})[uid] = REASONS.includes(d.reason) ? d.reason : 'other';
      if (Object.keys(m.reports).length >= REPORTS_TO_HIDE) m.hidden = true;
      store.save();
      tellStaff();
    });
    // a moderator looked at a reported comment and it can stay
    on('clips:comment:keep', (d) => {
      if (!isStaff(uid)) fail("You don't have permission to do that.");
      const c = D.clips[d.id];
      const m = c && commentOf(c, d.commentId);
      if (!m) fail('That comment is gone.');
      delete m.reports;
      delete m.hidden;
      store.save();
      safety.log(uid, 'clip_comment_keep', 'user', m.userId, '', m.text.slice(0, 120));
      tellStaff();
    });
    on('clips:comment:delete', (d) => {
      const c = isStaff(uid) ? D.clips[d.id] : visible(d.id);
      const m = c && commentOf(c, d.commentId);
      if (!m) fail('That comment is gone.');
      if (m.userId !== uid && c.userId !== uid && !isStaff(uid)) fail("You don't have permission to do that.");
      if (m.userId !== uid && c.userId !== uid) safety.log(uid, 'clip_comment_delete', 'user', m.userId, '', m.text.slice(0, 120));
      const reported = !!m.reports;
      const gone = c.comments.filter((x) => x === m || x.replyTo === m.id);
      c.comments = c.comments.filter((x) => x !== m && x.replyTo !== m.id); // (its answers go with it)
      releaseMedia?.(...gone.map((x) => x.image));
      if (c.pinned === m.id) delete c.pinned;
      store.save();
      if (reported) tellStaff();
      return { count: c.comments.length };
    });
    // who liked a clip, newest first (people you blocked are left out)
    on('clips:likers', (d) => {
      const c = visible(d.id);
      const blocked = rels(uid);
      return { users: Object.entries(c.likes).sort((a, b) => b[1] - a[1]).map(([id]) => id).filter((id) => (UNCLAIMED.test(id) || (D.users[id] && !D.users[id].deleted)) && blocked[id] !== 'blocked').slice(0, 200).map(pub), total: Object.keys(c.likes).length };
    });
    on('clips:skip', (d) => {
      const c = D.clips[d.id];
      if (!c) return;
      const m = (D.clipSkip[uid] ||= {});
      m[c.userId] = Math.min(5, (m[c.userId] || 0) + 1);
      taste.learn(uid, c, 'notInterested');
      markSeen(uid, c.id);
      store.save();
    });
    on('clips:history:clear', () => {
      delete D.clipSeen[uid];
      delete D.clipSeenN[uid];
      delete D.clipSkip[uid];
      taste.forget(uid); // (and what the feed learned about them)
      store.save();
    });
    // --- ReTidl Studio: an UnTiddler's numbers, their clips, and the way to the blue tick
    on('studio:overview', () => {
      const u = D.users[uid];
      const mine = Object.values(D.clips).filter((c) => c.userId === uid && !c.tutorial);
      const live = mine.filter((c) => c.status === 'approved');
      const count = (o) => { let n = 0; for (const _ in o || {}) n++; return n; };
      const total = { clips: live.length, views: 0, likes: 0, comments: 0, reposts: 0, watch: 0, done: 0 };
      for (const c of live) { total.views += c.stats.views; total.watch += c.stats.watch; total.done += c.stats.done; total.likes += count(c.likes); total.comments += (c.comments || []).length; total.reposts += count(c.reposts); }
      // the last 28 days, day by day: views, likes and new followers
      const today = dayKey(Date.now());
      const days = Array.from({ length: 28 }, (_, i) => dayKey(Date.now() - (27 - i) * 86400e3));
      const views = days.map((d) => D.clipDays[uid]?.[d] || 0);
      const likesBy = Object.fromEntries(days.map((d) => [d, 0]));
      for (const c of live) for (const at of Object.values(c.likes || {})) { const d = dayKey(at); if (d in likesBy) likesBy[d]++; }
      const followersBy = Object.fromEntries(days.map((d) => [d, 0]));
      for (const who of Object.values(D.follows || {})) { const at = who[uid]; if (at) { const d = dayKey(at); if (d in followersBy) followersBy[d]++; } }
      const info = follows ? follows.info(uid, uid) : { followers: 0, following: 0 };
      // the newest comments on their clips (not their own)
      const comments = live.flatMap((c) => (c.comments || []).filter((m) => m.userId !== uid && !m.hidden).map((m) => ({ clipId: c.id, thumb: view(c, uid).thumb, user: pub(m.userId), text: m.text || (m.gif ? 'GIF' : m.image ? '📷' : ''), at: m.at })))
        .sort((a, b) => b.at - a.at).slice(0, 6);
      return {
        total: { ...total, followers: info.followers || 0, following: info.following || 0, avgWatch: total.views ? Math.round((total.watch / total.views) * 100) : 0 },
        days, views, likes: days.map((d) => likesBy[d]), followers: days.map((d) => followersBy[d]), today,
        top: [...live].sort((a, b) => b.stats.views - a.stats.views || count(b.likes) - count(a.likes)).slice(0, 5).map((c) => view(c, uid)),
        comments, verify: verifyState(u, info.followers || 0, live.length),
      };
    });
    on('studio:verify:apply', (d) => {
      const u = D.users[uid];
      const info = follows ? follows.info(uid, uid) : { followers: 0 };
      const st = verifyState(u, info.followers || 0, Object.values(D.clips).filter((c) => c.userId === uid && !c.tutorial && c.status === 'approved').length);
      if (st.verified) fail('You already have the blue tick.');
      if (st.pending) fail('Your request is already waiting for ReTidl staff.');
      if (!st.ready) fail('You don’t meet every requirement yet.');
      const liveCount = st.reqs.find((r) => r.key === 'clips').have;
      const why = str(d.text, 600);
      const t = safety.createTicket({ category: 'verification', reporterId: uid, subject: `Mavi tik başvurusu: @${u.username}` },
        `ReTidl Studio'dan mavi tik başvurusu.\n${info.followers} takipçi · ${st.reqs.find((r) => r.key === 'clips').have} klip${why ? `\n\n${why}` : ''}`);
      return { ticketId: t.id, number: t.number, verify: verifyState(u, info.followers || 0, liveCount) };
    });
    // --- tutorials: everyone sees the live ones; whoever may post them also sees the ones still converting
    on('tutorials:list', () => ({
      tutorials: Object.values(D.clips).filter((c) => c.tutorial && (c.status === 'approved' || canTut(uid))).sort((a, b) => b.createdAt - a.createdAt).map((c) => view(c, uid)),
      canPost: canTut(uid), limits: { minutes: Math.round(TUTORIAL.seconds / 60), mb: Math.round(TUTORIAL.bytes / 1048576) },
    }));
    on('tutorials:edit', (d) => {
      const c = D.clips[d.id];
      if (!c?.tutorial || !canTut(uid)) fail('That clip is not available.');
      c.tutorial = tutorialOf(d);
      store.save();
      return { clip: view(c, uid) };
    });
    on('clips:delete', (d) => {
      const c = D.clips[d.id];
      if (!c || (c.userId !== uid && !isStaff(uid) && !(c.tutorial && canTut(uid)))) fail('That clip is not available.');
      if (c.userId !== uid) safety.log(uid, 'clip_delete', 'user', c.userId, '', c.caption || c.id);
      remove(c);
      tellStaff();
    });
    // ⋯ → Download: makes (or finds) the watermarked file and answers a link to it
    on('clips:download', async (d) => {
      const c = visible(d.id);
      const own = c.userId === uid;
      if (c.photos || c.status !== 'approved') fail('This clip can’t be downloaded.');
      if (!canDownload(c) && !own && !isStaff(uid)) fail('The creator turned off downloads for this clip.');
      const times = (dlCount.get(uid) || []).filter((x) => Date.now() - x < 3600e3);
      if (times.length >= 20 && !isStaff(uid)) fail('You downloaded a lot of clips. Try again in a while.');
      times.push(Date.now()); dlCount.set(uid, times);
      const src = c.mp4 && fs.existsSync(fileOf(c, 'mp4')) ? fileOf(c, 'mp4') : fileOf(c, 'webm');
      const creator = D.users[c.userId];
      let file;
      try { file = await dl.get({ id: c.id, src, username: creator?.username || 'untidl', stamp: c.key }); } catch (e) { console.error('[clips] download failed', c.id, e.message); fail("We couldn't make the download. Try again."); }
      for (const [k, v] of dlLinks) if (v.exp < Date.now()) dlLinks.delete(k);
      const token = crypto.randomBytes(18).toString('base64url');
      dlLinks.set(token, { file, name: `ReTidl-${creator?.username || 'clip'}-${c.id}.mp4`, exp: Date.now() + 10 * 60e3 });
      return { url: `/clipdl/${token}` };
    });
    // the creator turns downloads of one clip on or off (Privacy settings can turn them off for all their clips)
    on('clips:downloads', (d) => {
      const c = D.clips[d.id];
      if (!c || c.userId !== uid || c.photos) fail('That clip is not available.');
      if (d.on) delete c.noDownload; else c.noDownload = true;
      store.save();
      return { clip: view(c, uid) };
    });
    on('clips:report', (d) => {
      const c = visible(d.id);
      if (c.userId === uid) fail("You can't report your own clip.");
      if (c.reports[uid]) fail('You have already reported this clip.');
      c.reports[uid] = REASONS.includes(d.reason) ? d.reason : 'other';
      markSeen(uid, c.id);
      if (c.status === 'approved' && Object.keys(c.reports).length >= REPORTS_TO_HIDE) { c.status = 'review'; c.rereview = true; tellOwner(c); }
      store.save();
      tellStaff();
    });

    // --- moderators
    on('clips:queue', () => {
      if (!isStaff(uid)) fail("You don't have permission to do that.");
      const list = Object.values(D.clips);
      return {
        clips: list.filter((c) => c.status === 'review').sort((a, b) => a.createdAt - b.createdAt).map((c) => view(c, uid, { rereview: !!c.rereview })),
        reported: list.filter((c) => c.status === 'approved' && Object.keys(c.reports).length).sort((a, b) => Object.keys(b.reports).length - Object.keys(a.reports).length).map((c) => view(c, uid)),
        comments: list.flatMap((c) => reportedComments(c).map((m) => ({ clip: view(c, uid), comment: commentView(c, m) }))).sort((a, b) => b.comment.reports.length - a.comment.reports.length),
      };
    });
    on('clips:censor', (d) => {
      if (!isStaff(uid)) fail("You don't have permission to do that.");
      const c = D.clips[d.id];
      if (!c || c.photos || !['review', 'approved'].includes(c.status)) fail('That clip is not available.');
      if (c.censoring) fail('That clip is already being censored.');
      const parts = partsOf(d.parts);
      if (!parts.length) fail('Mark at least one part to censor.');
      c.censoring = true;
      store.save();
      safety.log(uid, 'clip_censor', 'user', c.userId, parts.map((p) => `${p.kind} ${p.start.toFixed(1)}-${p.end.toFixed(1)}s`).join(', '), c.caption || c.id);
      jobs.push(async () => {
        const ok = await censorClip(c, parts).catch((e) => { console.error('[clips] censor', e); return false; });
        delete c.censoring;
        if (!D.clips[c.id]) return;
        if (ok) {
          c.censored = [...(c.censored || []), ...parts];
          c.censorRenamed = true;
          c.status = 'approved'; c.approvedAt ||= Date.now(); c.reason = ''; c.reports = {}; delete c.rereview; c.reviewedBy = uid;
          notify?.add(c.userId, 'clip_censored', null, { clip: c.id });
          tellMentions(c);
        }
        store.save();
        tellOwner(c);
        tellStaff();
        io.to('user:' + uid).emit('clips:censored', { id: c.id, ok });
      });
      pump();
      return { ok: true };
    });
    // İtiraz: someone whose clip was rejected asks for another look, once per clip, with a few words. The clip goes
    // back to the review queue with them; staff decide again (a second rejection is final)
    on('clips:appeal', (d) => {
      const c = D.clips[d.id];
      if (!c || c.userId !== uid || c.tutorial) fail('That clip is not available.');
      if (c.status !== 'rejected') fail('Only a rejected clip can be appealed.');
      if (c.appeal) fail('You already appealed this clip.');
      if (!c.key && !c.photos) fail('That clip is not available.');
      const text = str(d.text, 500);
      if (!text) fail('Tell us why it should be published.');
      c.appeal = { text, at: Date.now(), was: c.reason || '' };
      c.status = 'review';
      c.reason = '';
      store.save();
      safety.clipAppealed?.(c, text);
      safety.log(uid, 'clip_appeal', 'user', uid, text.slice(0, 200), c.caption || c.id);
      tellStaff();
      return { clip: view(c, uid) };
    });
    on('clips:review', (d) => {
      if (!isStaff(uid)) fail("You don't have permission to do that.");
      const c = D.clips[d.id];
      if (!c || !['review', 'approved'].includes(c.status)) fail('That clip is not available.');
      if (d.approve && c.userId === uid && !safety.isFounder(uid)) fail("You can't lift your own punishment.");
      if (d.approve) {
        c.status = 'approved';
        c.approvedAt ||= Date.now();
        c.reason = '';
        c.reports = {}; // looked at and fine: earlier reports are settled
      } else {
        c.status = 'rejected';
        c.reason = str(d.reason, 200) || 'It breaks the rules for clips.';
      }
      const restored = d.approve && c.ticketId && !D.tickets?.[c.ticketId]?.target?.restored;
      delete c.rereview;
      c.reviewedBy = uid;
      store.save();
      safety.log(uid, d.approve ? 'clip_approve' : 'clip_reject', 'user', c.userId, c.reason || '', c.caption || c.id);
      tellOwner(c);
      if (!c.tutorial) notify?.add(c.userId, d.approve ? 'clip_approved' : 'clip_rejected', null, { clip: c.id }, { text: d.approve ? '' : c.reason });
      // (taken down: a ticket to answer or appeal from, and a pop-up with the reason and the clip; let back up: its ticket says so)
      if (!d.approve && !c.tutorial) safety.clipRemoved?.(c, c.reason, uid);
      if (restored) safety.clipRestored?.(c, uid);
      tellMentions(c);
      tellStaff();
      return { queue: queueSize() };
    });
  }

  /** before a restart: stop the converter; the clip it was on is still "processing" and is picked up again at start */
  const shutdown = () => { stopping = true; try { running?.kill(); } catch { /* already gone */ } };
  /** a live clip in a few fields, for things that show a clip elsewhere (a story); null when it is not live */
  const brief = (id) => {
    const c = D.clips[id];
    if (!c || c.status !== 'approved' || !D.users[c.userId] || D.users[c.userId].deleted) return null;
    if (c.photos) return { id: c.id, user: pub(c.userId), caption: c.caption, thumb: c.photos[0], photos: c.photos, video: null, mp4: null, ...(c.music ? { music: c.music } : {}) };
    return { id: c.id, user: pub(c.userId), caption: c.caption, thumb: `/clips/${c.key}.jpg`, video: `/clips/${c.key}.webm`, mp4: c.mp4 ? `/clips/${c.key}.mp4` : null,
      duration: c.duration || null, ...(c.music ? { music: c.music } : {}), ...(c.videoVolume !== undefined ? { videoVolume: c.videoVolume } : {}) };
  };
  /** someone was blocked: what they wrote on the clips of the person who blocked them goes, with the answers under it */
  function dropComments(owner, other) {
    for (const c of mine(owner)) {
      const theirs = new Set((c.comments || []).filter((m) => m.userId === other).map((m) => m.id));
      if (!theirs.size) continue;
      const gone = c.comments.filter((m) => theirs.has(m.id) || theirs.has(m.replyTo));
      c.comments = c.comments.filter((m) => !gone.includes(m));
      releaseMedia?.(...gone.map((m) => m.image));
      if (theirs.has(c.pinned)) delete c.pinned;
    }
    store.save();
  }

  /** a clip brought over before, brought again (server/untidl-import.js): the likes, comments and reposts it got on
   *  UnTidl since are added (nothing already here is changed or removed). Returns how many were added. */
  function mergeImported(id, { likes = {}, comments = [], reposts = {} } = {}) {
    const c = D.clips[id];
    if (!c || c.imported !== 'untidl') return 0;
    let n = 0;
    c.likes ||= {};
    for (const [k, v] of Object.entries(likes)) if (c.likes[k] === undefined && k !== c.userId) { c.likes[k] = v; n++; }
    for (const [k, v] of Object.entries(reposts)) if (!c.reposts?.[k] && k !== c.userId) { (c.reposts ||= {})[k] = v; n++; }
    const have = new Set((c.comments || []).map((m) => m.id));
    const add = comments.filter((m) => !have.has(m.id)).map(({ pinned, ...m }) => m);
    if (add.length) { c.comments = [...(c.comments || []), ...add].sort((a, b) => a.at - b.at).slice(-COMMENTS_MAX); n += add.length; }
    if (n) store.save();
    return n;
  }

  /** someone connected their UnTidl account: the likes and comments that waited as "unclaimed" (from) become theirs (to) */
  function claimUntidl(from, to) {
    if (!UNCLAIMED.test(from) || !D.users[to]) return 0;
    let n = 0;
    for (const c of Object.values(D.clips)) {
      if (c.likes?.[from] !== undefined) { if (c.userId !== to && c.likes[to] === undefined) c.likes[to] = c.likes[from]; delete c.likes[from]; n++; }
      if (c.reposts?.[from] !== undefined) { if (c.userId !== to && c.reposts[to] === undefined) c.reposts[to] = c.reposts[from]; delete c.reposts[from]; n++; }
      for (const m of c.comments || []) {
        if (m.userId === from) { m.userId = to; n++; }
        if (m.likes?.[from] !== undefined) { if (m.likes[to] === undefined) m.likes[to] = m.likes[from]; delete m.likes[from]; n++; }
      }
    }
    if (n) store.save();
    return n;
  }

  return { importClip, mergeImported, claimUntidl, ownsPhoto: (u, uid) => photoUploads.get(u)?.uid === uid, takePhoto: (u) => photoUploads.delete(u), onAct: (fn) => { act = fn; }, settleBoosts, attach, routes, dropComments, queueSize, shutdown, brief, canShare, storyVideo, removeStoryVideo, tmpDir: TMP, maxBytes: LIMITS.bytes, removeUser: (uid) => { for (const c of mine(uid)) remove(c); for (const c of Object.values(D.clips)) { if (c.comments) { releaseMedia?.(...c.comments.filter((m) => m.userId === uid).map((m) => m.image)); c.comments = c.comments.filter((m) => m.userId !== uid); } if (c.reposts) delete c.reposts[uid]; delete c.likes[uid]; if (c.pinned && !c.comments?.some((m) => m.id === c.pinned)) delete c.pinned; } delete D.clipSeen[uid]; delete D.clipSeenN[uid]; delete D.clipSkip[uid]; } };
};
