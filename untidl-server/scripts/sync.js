// `npm run sync`: sends the code from this PC to the ReTidl server as you save, one way only (PC -> server).
//   - only the code: public/, server/, scripts/ and package files. Never data/, node_modules/, the keys
//     (accord.config.json), backups, or the phone/desktop app sources, so it can never touch the live data.
//   - a saved file reaches the server within a second or two; a deleted one is deleted there too
//   - changes to public/ are live at once (like here); a change to server/ needs a restart: `npm run server:restart`
//   - package.json changed: `npm install` runs on the server by itself
// Uses this PC's SSH key (the ssh-agent must have it: `ssh-add` after a Windows restart).
// `npm run server:restart`: asks the server to restart safely (like `npm run restart` here).
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const HOST = process.env.UNTIDL_SERVER || 'root@YOUR_SERVER_IP';
const REMOTE = '/home/untidl/app';
const ROOT = path.join(__dirname, '..');
const WIN = process.platform === 'win32';
const SSH = WIN ? 'C:\\Windows\\System32\\OpenSSH\\ssh.exe' : 'ssh';
const SCP = WIN ? 'C:\\Windows\\System32\\OpenSSH\\scp.exe' : 'scp';
const TAR = WIN ? 'C:\\Windows\\System32\\tar.exe' : 'tar';
const DIRS = ['public', 'server', 'scripts'];
const FILES = ['package.json', 'package-lock.json', 'CHANGELOG.md', 'CREDITS.md', 'README.md'];

/** is this (a path relative to the project, with /) something that is sent? */
const sent = (rel) => FILES.includes(rel) || DIRS.some((d) => rel.startsWith(d + '/'));

const run = (cmd, args, input) => new Promise((resolve) => {
  const p = spawn(cmd, args, { windowsHide: true });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code) => resolve({ code, out: out.trim() }));
  p.on('error', (e) => resolve({ code: -1, out: String(e) }));
  if (input) p.stdin.end(input); else p.stdin.end();
});
const ssh = (command) => run(SSH, ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', HOST, command]);
const q = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
const stamp = () => new Date().toLocaleTimeString();

/** send these files (relative paths) as one small archive, unpacked in place on the server */
async function send(files) {
  const tmp = path.join(os.tmpdir(), `untidl-sync-${process.pid}.tar`);
  const list = path.join(os.tmpdir(), `untidl-sync-${process.pid}.txt`);
  fs.writeFileSync(list, files.join('\n'));
  const a = await run(TAR, ['-cf', tmp, '-C', ROOT, '-T', list]);
  if (a.code !== 0) return console.log(`[${stamp()}] could not pack the files: ${a.out}`);
  const remoteTar = `/tmp/untidl-sync-${process.pid}.tar`;
  const b = await run(SCP, ['-o', 'BatchMode=yes', '-q', tmp, `${HOST}:${remoteTar}`]);
  fs.rmSync(tmp, { force: true });
  if (b.code !== 0) return console.log(`[${stamp()}] could not reach the server: ${b.out}\n  (is the key loaded? run: ssh-add)`);
  // (unpacked as the untidl user, so only the files sent here become theirs: a "chown -R" of the whole app also
  // walked data/, which was slow and failed when a media file was deleted at the same moment)
  const c = await ssh(`chmod 644 ${remoteTar} && sudo -u untidl tar -xf ${remoteTar} -C ${REMOTE} --no-same-owner --no-same-permissions; r=$?; rm -f ${remoteTar}; exit $r`);
  if (c.code !== 0) return console.log(`[${stamp()}] could not unpack on the server: ${c.out}`);
  return true;
}
async function remove(files) {
  const c = await ssh(files.map((f) => `rm -f ${q(REMOTE + '/' + f)}`).join(' && '));
  if (c.code !== 0) console.log(`[${stamp()}] could not delete on the server: ${c.out}`);
}

async function restart() {
  console.log('Asking the server to restart…');
  const r = await ssh(`cd ${REMOTE} && sudo -u untidl node scripts/restart.js`);
  console.log(r.out || (r.code === 0 ? 'Done.' : 'Failed.'));
}

/** every file that is sent, as relative paths */
function allFiles() {
  const out = FILES.filter((f) => fs.existsSync(path.join(ROOT, f)));
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(rel); else out.push(rel);
    }
  };
  for (const d of DIRS) if (fs.existsSync(path.join(ROOT, d))) walk(d);
  return out;
}

async function main() {
  if (process.argv.includes('--restart')) return restart();
  const files = allFiles();
  console.log(`Sending everything once (${files.length} files) to ${HOST}…`);
  if (!(await send(files))) return process.exit(1);
  console.log(`[${stamp()}] in sync. Watching for changes (Ctrl+C to stop).`);
  // then every save, collected for a moment so a save of many files goes in one go
  const changed = new Set();
  let timer = null;
  const flush = async () => {
    timer = null;
    const batch = [...changed];
    changed.clear();
    const exist = batch.filter((f) => fs.existsSync(path.join(ROOT, f)) && fs.statSync(path.join(ROOT, f)).isFile());
    const gone = batch.filter((f) => !fs.existsSync(path.join(ROOT, f)));
    if (exist.length && (await send(exist))) console.log(`[${stamp()}] sent ${exist.length === 1 ? exist[0] : exist.length + ' files'}`);
    if (gone.length) { await remove(gone); console.log(`[${stamp()}] deleted ${gone.join(', ')}`); }
    if (exist.some((f) => f === 'package.json' || f === 'package-lock.json')) {
      console.log(`[${stamp()}] package.json changed: installing packages on the server…`);
      const r = await ssh(`cd ${REMOTE} && sudo -u untidl npm install --omit=dev --no-audit --no-fund --loglevel=error`);
      console.log(r.code === 0 ? `[${stamp()}] packages installed` : `[${stamp()}] npm install failed: ${r.out}`);
    }
    if (exist.some((f) => f.startsWith('server/'))) console.log('  (server code changed: run "npm run server:restart" when you want it live)');
  };
  fs.watch(ROOT, { recursive: true }, (_ev, name) => {
    if (!name) return;
    const rel = name.split(path.sep).join('/');
    if (!sent(rel) || /(^|\/)\.|~$|\.tmp$/.test(rel)) return; // (editors' temporary files)
    changed.add(rel);
    clearTimeout(timer);
    timer = setTimeout(flush, 400);
  });
}
main();
