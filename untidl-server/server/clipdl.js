// A clip as a download: the video with a watermark that glides from corner to corner (the ReTidl logo, "ReTidl"
// and the creator's @username), so a clip reposted somewhere else still says where it came from and who made it.
// The server's ffmpeg has no drawtext, so the watermark is drawn once as a picture (logo + text through libass)
// and then laid over the video, moving. Finished files are kept for a day, so the same download is made once.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const FONTS = path.join(ROOT, 'public', 'fonts');
const LOGO = path.join(ROOT, 'public', 'logo-512.png');
const KEEP_MS = 24 * 3600e3;

module.exports = function clipdl({ ffmpeg, dir }) {
  fs.mkdirSync(dir, { recursive: true });
  const making = new Map(); // file -> promise (one clip is made once, however many ask at the same time)
  let chain = Promise.resolve(); // one at a time

  const run = (args, cwd) => new Promise((resolve) => {
    const p = spawn(ffmpeg, args, { windowsHide: true, ...(cwd ? { cwd } : {}) });
    try { require('os').setPriority(p.pid, 10); } catch { /* normal priority */ }
    let err = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-8000); });
    p.on('error', (e) => resolve({ code: -1, err: String(e) }));
    p.on('close', (code) => resolve({ code, err }));
  });
  // (the .ass file and the fonts are named from the folder ffmpeg runs in: no drive letter or odd sign to escape)
  const FONTS_REL = path.relative(dir, FONTS).replace(/\\/g, '/');

  /** the watermark picture: { file, w, h } for a video whose shorter side is `s` pixels */
  async function mark(base, s, username) {
    const L = Math.round(s * 0.11);            // the logo
    const big = Math.round(L * 0.5), small = Math.round(L * 0.36);
    const w = Math.round(L * 1.2 + Math.max(4.2 * big, (username.length + 1) * small * 0.62)), h = L;
    const pad = Math.round(L * 1.2);
    const ass = `${base}.ass`, png = `${base}.png`;
    const name = '@' + username.replace(/[{}\\]/g, '');
    const style = (size, bold) => `{\\an4\\fs${size}\\b${bold ? 800 : 600}\\bord${Math.max(1, Math.round(size / 14))}\\shad${Math.max(1, Math.round(size / 12))}\\3c&H000000&\\4c&H000000&\\4a&H60&\\1c&HFFFFFF&}`;
    fs.writeFileSync(ass, `[Script Info]\nScriptType: v4.00+\nPlayResX: ${w}\nPlayResY: ${h}\nWrapStyle: 2\n\n` +
      `[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n` +
      `Style: D,Inter,${big},&H00FFFFFF,&H00FFFFFF,&H00000000,&H60000000,0,0,0,0,100,100,0,0,1,1,1,4,0,0,0,1\n\n` +
      `[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n` +
      `Dialogue: 0,0:00:00.00,0:00:10.00,D,,0,0,0,,{\\pos(${pad},${Math.round(h * 0.3)})}${style(big, true)}ReTidl\n` +
      `Dialogue: 0,0:00:00.00,0:00:10.00,D,,0,0,0,,{\\pos(${pad},${Math.round(h * 0.74)})}${style(small, false)}${name}\n`);
    const r = await run(['-hide_banner', '-y', '-f', 'lavfi', '-i', `color=c=black@0.0:s=${w}x${h},format=rgba`, '-i', LOGO,
      '-filter_complex', `[1:v]scale=${L}:${L}[l];[0:v][l]overlay=0:0:format=auto,format=rgba,ass=${path.basename(ass)}:fontsdir=${FONTS_REL}:alpha=1`,
      '-frames:v', '1', png], dir);
    fs.promises.unlink(ass).catch(() => {});
    if (r.code !== 0) throw new Error('watermark: ' + r.err.slice(-300));
    return { file: png, w, h };
  }

  /** the size of a video */
  async function sizeOf(src) {
    const m = (await run(['-hide_banner', '-i', src])).err.match(/Video:.*?(\d{2,5})x(\d{2,5})/);
    return m ? { W: +m[1], H: +m[2] } : null;
  }

  /**
   * The x/y of the watermark at time t: it rests in a corner, then glides to the next (top left → top right →
   * bottom right → bottom left → …). Each glide adds its step once its time has come, so the sum is the position.
   */
  function path4(pts, rest, glide) {
    const P = rest + glide, T = pts.length * P;
    const axis = (k) => {
      let e = String(pts[0][k]);
      for (let i = 0; i < pts.length; i++) {
        const d = pts[(i + 1) % pts.length][k] - pts[i][k];
        if (d) e += `+${d}*clip((mod(t\\,${T})-${i * P + rest})/${glide}\\,0\\,1)`;
      }
      return e;
    };
    return { x: axis(0), y: axis(1) };
  }

  async function make(src, out, username) {
    const size = await sizeOf(src);
    if (!size) throw new Error('size');
    const { W, H } = size;
    const base = path.join(dir, 'wm-' + crypto.randomBytes(6).toString('hex'));
    const wm = await mark(base, Math.min(W, H), username);
    const m = Math.round(Math.min(W, H) * 0.04);
    const L = m, R = W - wm.w - m, Tp = m, B = H - wm.h - Math.round(m * 2.5);
    const p = path4([[L, Tp], [R, Tp], [R, B], [L, B]], 3, 1.2);
    const tmp = out + '.part';
    const r = await run(['-hide_banner', '-y', '-i', src, '-loop', '1', '-i', wm.file,
      '-filter_complex', `[1:v]format=rgba,colorchannelmixer=aa=0.85[w];[0:v][w]overlay=x='${p.x}':y='${p.y}':shortest=1:format=auto,format=yuv420p[v]`,
      '-map', '[v]', '-map', '0:a:0?', '-map_metadata', '-1',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-threads', '2',
      '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-f', 'mp4', tmp]);
    fs.promises.unlink(wm.file).catch(() => {});
    if (r.code !== 0) { fs.promises.unlink(tmp).catch(() => {}); throw new Error('overlay: ' + r.err.slice(-300)); }
    await fs.promises.rename(tmp, out);
  }

  /** old downloads go (a day after they were made) */
  async function sweep() {
    for (const f of await fs.promises.readdir(dir).catch(() => [])) {
      const p = path.join(dir, f);
      const st = await fs.promises.stat(p).catch(() => null);
      if (st && Date.now() - st.mtimeMs > KEEP_MS) fs.promises.unlink(p).catch(() => {});
    }
  }

  /** the watermarked file for a clip (made if needed): resolves to its path */
  function get({ id, src, username, stamp }) {
    const key = crypto.createHash('sha1').update(`${id}|${username}|${stamp}|2`).digest('hex').slice(0, 16);
    const out = path.join(dir, `${id}-${key}.mp4`);
    if (fs.existsSync(out)) { const now = new Date(); fs.promises.utimes(out, now, now).catch(() => {}); return Promise.resolve(out); }
    if (making.has(out)) return making.get(out);
    const job = chain.then(() => make(src, out, username)).then(() => out);
    chain = job.catch(() => {}).then(sweep).catch(() => {});
    making.set(out, job);
    job.finally(() => making.delete(out)).catch(() => {});
    return job;
  }

  return { get, path4 };
};
