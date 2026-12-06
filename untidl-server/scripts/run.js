// `npm start`: the front door of ReTidl, and restarts without a gap.
//
// This process listens on PORT (3000: what the tunnel sends to) and passes every request and connection on to the
// ReTidl server, which runs as a child of this one on a back port (PORT+101 or PORT+102). A restart (`npm run
// restart`, or the server asking with exit code 75) does not stop anything:
//   1. the running server writes everything down and pauses (it stops writing and answering; pages and files
//      still load from it; the apps hold what they send),
//   2. a new server starts on the other back port, from those files,
//   3. once it answers, everything new goes to it, and the old one disconnects everyone: their apps reconnect at
//      once (to the new server, through this door), send again what they were holding, and nothing reloads,
//   4. the old server leaves a few seconds later.
// If the new one fails to start, the old one simply goes on (and the error is in the log).
// A crash is started again by itself (not more than 5 times a minute); a server using too much memory is replaced
// without a gap (MEM_LIMIT). Ctrl+C / a stop ends the server and this.
// How a restart went: data/.restart-status.json (scripts/restart.js waits for it).
const { spawn } = require('child_process');
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');

const PUBLIC = Number(process.env.PORT) || 3000;
const BACK = [PUBLIC + 101, PUBLIC + 102];
const DIR = process.env.ACCORD_DATA || path.join(__dirname, '..', 'data');
const FLAG = path.join(DIR, '.restart');
const STATUS = path.join(DIR, '.restart-status.json');
const RESTART = 75;
const log = (...a) => console.log('[run]', ...a);
const status = (state, extra = {}) => { try { fs.writeFileSync(STATUS, JSON.stringify({ state, at: Date.now(), ...extra })); } catch { /* fine */ } };

let target = null;      // the back port that gets new requests
let cur = null;         // { child, port } the server in charge
let busy = false;       // a restart is going on
let stopping = false;   // Ctrl+C / a stop: nothing is started again
let crashes = [];

// ---------------------------------------------------------------- the front door
// (no shared pool of connections to the server: each request gets its own, and it is closed the moment either side
// is done or gives up. A shared pool with a limit filled up with requests whose browser had left, and then every
// page and file waited in line: the site hung and the apps said "reconnecting".)
const front = http.createServer((req, res) => {
  const port = target;
  if (!port) { res.writeHead(503, { 'retry-after': '2', 'content-type': 'text/plain' }); return res.end('ReTidl is starting. Try again in a moment.'); }
  const up = http.request({ host: '127.0.0.1', port, method: req.method, path: req.url, headers: req.headers, agent: false }, (r) => {
    res.writeHead(r.statusCode || 502, r.statusMessage, r.headers);
    r.pipe(res);
    r.on('error', () => res.destroy());
  });
  up.on('error', () => { if (!res.headersSent) { res.writeHead(502, { 'retry-after': '2' }); res.end(); } else res.destroy(); });
  // (the visitor left before the answer was done: the request to the server is dropped too)
  res.on('close', () => { if (!res.writableFinished) up.destroy(); });
  req.on('error', () => up.destroy());
  req.pipe(up);
});
// WebSockets (the apps' live connection): a pipe to the server that was in charge when it opened; it lasts until that
// server closes it (at a handover), then the app opens a new one, which goes to the new server
front.on('upgrade', (req, sock, head) => {
  const port = target;
  if (!port) return sock.destroy();
  const up = net.connect(port, '127.0.0.1', () => {
    const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    up.write(lines.join('\r\n') + '\r\n\r\n');
    if (head?.length) up.write(head);
    sock.pipe(up).pipe(sock);
  });
  const end = () => { sock.destroy(); up.destroy(); };
  up.on('error', end); sock.on('error', end); up.on('close', end); sock.on('close', end);
});
front.keepAliveTimeout = 65e3;
front.headersTimeout = 70e3;

// ---------------------------------------------------------------- the servers behind it
function spawnServer(port) {
  // (with the same Node options PM2 gave this process: node_args such as a memory size apply to the server too)
  const child = spawn(process.execPath, [...process.execArgv, path.join(__dirname, '..', 'server', 'index.js')], {
    stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
    env: { ...process.env, PORT: String(port), UNTIDL_SUPERVISED: '1', UNTIDL_HANDOFF: '1' },
  });
  child.port = port;
  child.on('exit', (code, signal) => onExit(child, code, signal));
  return child;
}
/** does the server on this port answer (it has loaded everything and listens) */
async function answers(port) {
  try { return (await fetch(`http://127.0.0.1:${port}/download/info`, { signal: AbortSignal.timeout(4000) })).ok; } catch { return false; }
}
async function waitUp(child, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (child.exitCode != null || child.signalCode) return false;
    if (await answers(child.port)) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}
/** a message to a server, and its answer (or null after `ms`) */
const ask = (child, type, answer, ms) => new Promise((resolve) => {
  if (!child.connected) return resolve(null);
  const tm = setTimeout(() => { child.off('message', on); resolve(null); }, ms);
  const on = (m) => { if (m?.type === answer) { clearTimeout(tm); child.off('message', on); resolve(m); } };
  child.on('message', on);
  child.send({ type });
});

function onExit(child, code, signal) {
  if (child.retiring) return; // (the old one leaving after a handover)
  if (cur?.child !== child) return; // (a new one that failed to start: restart() deals with it)
  if (stopping) return process.exit(code ?? (signal ? 1 : 0));
  if (code === RESTART) { log('the server asked to restart'); cur = null; target = null; return boot(); } // (an old-style restart: a short gap)
  // a crash: started again by itself, unless it keeps crashing
  const now = Date.now();
  crashes = crashes.filter((t) => now - t < 60e3);
  crashes.push(now);
  cur = null;
  if (crashes.length > 5) { log('the server crashed 5 times within a minute: not starting it again. Look at the error above.'); return process.exit(code || 1); }
  log(`the server stopped with an error (code ${code}${signal ? ', ' + signal : ''}); starting it again in 2 seconds…`);
  setTimeout(boot, 2000);
}

async function boot() {
  if (stopping) return;
  const port = BACK[0];
  const child = spawnServer(port);
  cur = { child, port };
  if (await waitUp(child, 300e3)) { target = port; log(`ReTidl is open on port ${PUBLIC} (server on ${port})`); }
}

async function restart() {
  if (busy || stopping) return;
  if (!cur || target == null) { log('a restart was asked while the server is still starting: later'); return; }
  busy = true;
  const old = cur, t0 = Date.now();
  const port = BACK.find((p) => p !== old.port);
  status('starting');
  log('restart: pausing the running server…');
  const frozen = await ask(old.child, 'freeze', 'frozen', 20e3);
  if (!frozen) log('restart: the running server did not answer the pause (an older one?): going on anyway');
  log(`restart: starting the new server on port ${port}…`);
  const child = spawnServer(port);
  const ok = await waitUp(child, 240e3);
  if (!ok) {
    log('restart: the new server did not start. The old one goes on. Look at the error above.');
    try { child.kill('SIGKILL'); } catch { /* gone */ }
    old.child.send?.({ type: 'thaw' });
    status('failed', { ms: Date.now() - t0 });
    busy = false;
    return;
  }
  target = port;
  cur = { child, port };
  lastSwitch = Date.now();
  old.child.retiring = true;
  old.child.send?.({ type: 'handoff' });
  setTimeout(() => { try { old.child.kill('SIGKILL'); } catch { /* gone */ } }, 20e3).unref();
  log(`restart: done in ${((Date.now() - t0) / 1000).toFixed(1)} s, nobody was disconnected for longer than a moment`);
  status('done', { ms: Date.now() - t0 });
  busy = false;
}

// Memory: PM2 only sees this process now, so the server's own size is watched here. Over MEM_LIMIT (MB; 9000 unless
// UNTIDL_MEM_LIMIT says otherwise) for 3 whole minutes it is replaced the same way, without a gap. (Right after a
// switch everyone reconnects at once and the server briefly reaches 5-7 GB: a lower limit, checked at once, replaced
// it again every minute, and each time messages waited.)
const MEM_LIMIT = Number(process.env.UNTIDL_MEM_LIMIT) || 9000;
let over = 0, lastSwitch = 0;
setInterval(() => {
  if (busy || !cur?.child?.pid || process.platform !== 'linux') return;
  try {
    const mb = Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${cur.child.pid}/status`, 'utf8'))?.[1] || 0) / 1024;
    if (Date.now() - lastSwitch < 10 * 60e3) { over = 0; return; } // (just switched: the reconnect rush settles first)
    over = mb > MEM_LIMIT ? over + 1 : 0;
    if (over >= 6) { over = 0; log(`the server has used over ${MEM_LIMIT} MB for 3 minutes (${Math.round(mb)} MB now): replacing it without a gap`); restart(); }
  } catch { /* (it is restarting) */ }
}, 30e3).unref();

// `npm run restart` leaves a note in the data folder
fs.rmSync(FLAG, { force: true });
setInterval(() => {
  if (!fs.existsSync(FLAG)) return;
  fs.rmSync(FLAG, { force: true });
  restart();
}, 500);

// Ctrl+C or a stop (PM2): the server saves and stops, and this follows it out
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (stopping) return;
    stopping = true;
    if (!cur) process.exit(0);
    try { cur.child.kill(sig); } catch { process.exit(0); }
    setTimeout(() => process.exit(0), 15e3).unref();
  });
}

front.listen(PUBLIC, () => log(`front door on port ${PUBLIC}`));
boot();
