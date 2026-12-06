// Automatic backups of everything that cannot be made again.
//
// Where: accord.config.json → "backup": { "dir", "everyHours", "clips", "off" } (all optional).
//   dir         default D:\ReTidl-Backups if there is a D: drive (a different disk than the data), else <project>/backups
//   everyHours  default 6. A backup is also made a minute after the server starts.
//   clips       false leaves the clip videos out (they are the big part)
//   off         true turns backups off
//
// What a backup folder looks like:
//   snapshots/2026-10-13_14-00/   core.json + messages/  (accounts, servers, chats: small, a full copy each time)
//   files/media, files/clips      pictures and clip videos. These never change once written, so they are copied once
//                                 and kept in step: a file deleted in ReTidl stays in the backup for 7 more days.
//   state.json                    when each run happened, and which files are waiting out their 7 days
// Kept: every snapshot of the last 48 hours, then one a day for 30 days.
// Not backed up: accord.config.json (it holds the secret keys; keep your own copy), and things that are fetched
// again when needed (game covers, emoji pictures).
//
// To restore: stop the server, copy a snapshot's core.json and messages/ into data/, copy files/media and
// files/clips into data/media and data/clips, start the server.
const fs = require('fs');
const path = require('path');

const DAY = 86400e3;
const KEEP_DELETED_MS = 7 * DAY;

module.exports = function backup({ store, dataDir, config = {}, projectDir }) {
  // A server started on another data folder (a test copy) only backs up when it is told where to: it must never
  // write into the real backups.
  const explicit = process.env.ACCORD_BACKUP_DIR || config.dir;
  const isMain = path.resolve(dataDir) === path.resolve(projectDir, 'data');
  const off = !!config.off || process.env.ACCORD_BACKUP === 'off' || (!isMain && !explicit);
  const dir = explicit || (fs.existsSync('D:\\') && !dataDir.toUpperCase().startsWith('D:') ? 'D:\\ReTidl-Backups' : path.join(projectDir, 'backups'));
  const every = Math.max(0.25, Number(config.everyHours) || 6) * 3600e3;
  const withClips = config.clips !== false;
  const stateFile = path.join(dir, 'state.json');
  const readState = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return { runs: [], gone: {} }; } };
  let last = readState().runs.slice(-1)[0] || null; // { at, ok, files, bytes, error }

  const stamp = (d = new Date()) => {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}`;
  };
  const stampTime = (name) => { const m = name.match(/^(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)$/); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).getTime() : 0; };

  /** copy what is new in data/<name> to files/<name>; files that are gone from data are removed after 7 days */
  function mirror(name, state, counts) {
    const src = path.join(dataDir, name);
    const dst = path.join(dir, 'files', name);
    fs.mkdirSync(dst, { recursive: true });
    if (!fs.existsSync(src)) return;
    const have = new Set();
    for (const f of fs.readdirSync(src, { withFileTypes: true })) {
      if (!f.isFile()) continue; // (clips/tmp: uploads still being converted)
      have.add(f.name);
      const to = path.join(dst, f.name);
      const size = fs.statSync(path.join(src, f.name)).size;
      if (fs.existsSync(to) && fs.statSync(to).size === size) continue;
      fs.copyFileSync(path.join(src, f.name), to);
      counts.files++;
      counts.bytes += size;
    }
    for (const f of fs.readdirSync(dst)) {
      const key = `${name}/${f}`;
      if (have.has(f)) { delete state.gone[key]; continue; }
      state.gone[key] ||= Date.now();
      if (Date.now() - state.gone[key] > KEEP_DELETED_MS) { fs.rmSync(path.join(dst, f), { force: true }); delete state.gone[key]; }
    }
  }

  function prune() {
    const root = path.join(dir, 'snapshots');
    const all = fs.readdirSync(root).filter(stampTime).sort();
    const keep = new Set();
    const days = new Set();
    for (const name of [...all].reverse()) { // newest first
      const age = Date.now() - stampTime(name);
      const day = name.slice(0, 10);
      if (age < 2 * DAY) keep.add(name);
      else if (age < 30 * DAY && !days.has(day)) keep.add(name); // the last one of each day
      days.add(day);
    }
    for (const name of all) if (!keep.has(name)) fs.rmSync(path.join(root, name), { recursive: true, force: true });
  }

  function run() {
    if (off) return null;
    const counts = { files: 0, bytes: 0 };
    const state = readState();
    const entry = { at: Date.now(), ok: false };
    try {
      store.flush(); // what is on disk is now exactly what is in memory
      const snap = path.join(dir, 'snapshots', stamp());
      fs.mkdirSync(snap, { recursive: true });
      fs.copyFileSync(path.join(dataDir, 'core.json'), path.join(snap, 'core.json'));
      JSON.parse(fs.readFileSync(path.join(snap, 'core.json'), 'utf8')); // a copy that cannot be read is not a backup
      const msgs = path.join(dataDir, 'messages');
      if (fs.existsSync(msgs)) fs.cpSync(msgs, path.join(snap, 'messages'), { recursive: true });
      mirror('media', state, counts);
      if (withClips) mirror('clips', state, counts);
      prune();
      Object.assign(entry, { ok: true, files: counts.files, bytes: counts.bytes, snapshot: path.basename(snap) });
      console.log(`[backup] saved to ${dir} (${path.basename(snap)}, ${counts.files} new file(s), ${(counts.bytes / 1048576).toFixed(1)} MB)`);
    } catch (e) {
      entry.error = String(e.message || e).slice(0, 200);
      console.error('[backup] FAILED:', entry.error);
    }
    state.runs = [...(state.runs || []), entry].slice(-50);
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(state)); } catch { /* reported above */ }
    last = entry;
    return entry;
  }

  if (!off) {
    setTimeout(run, 60e3).unref();
    setInterval(run, every).unref();
    // `npm run backup` asks for one right now by leaving a note in the data folder
    const flag = path.join(dataDir, '.backup');
    fs.rmSync(flag, { force: true });
    setInterval(() => { if (fs.existsSync(flag)) { fs.rmSync(flag, { force: true }); run(); } }, 1000).unref();
  }
  return { run, dir, off, info: () => ({ off, last: last ? { at: last.at, ok: last.ok, error: last.error || null } : null }) };
};
