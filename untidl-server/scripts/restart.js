// `npm run restart`: asks the running ReTidl to restart, without a gap (scripts/run.js: a new server starts next to
// the running one, everyone moves over, nothing reloads). It waits and says how it went.
// (A server started the old way restarts the old way: a short gap, the apps show a small "updating" bar.)
const fs = require('fs');
const path = require('path');

const DIR = process.env.ACCORD_DATA || path.join(__dirname, '..', 'data');
const FLAG = path.join(DIR, '.restart');
const STATUS = path.join(DIR, '.restart-status.json');
const PORT = process.env.PORT || 3000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const up = async () => { try { return (await fetch(`http://127.0.0.1:${PORT}/download/info`, { signal: AbortSignal.timeout(4000) })).ok; } catch { return false; } };
const readStatus = () => { try { return JSON.parse(fs.readFileSync(STATUS, 'utf8')); } catch { return null; } };

(async () => {
  let there = false;
  for (let i = 0; i < 5 && !there; i++) { there = await up(); if (!there) await sleep(1500); }
  if (!there) return console.log(`No ReTidl server is answering on port ${PORT}. Start it with: npm start`);
  const t0 = Date.now();
  fs.writeFileSync(FLAG, String(t0));
  let taken = false;
  for (let i = 0; i < 16 && !taken; i++) { await sleep(250); taken = !fs.existsSync(FLAG); }
  if (!taken) {
    fs.rmSync(FLAG, { force: true });
    return console.log('The server did not pick up the request. It is probably an older start that cannot restart itself:\nstop it once (Ctrl+C) and start it with "npm start". From then on "npm run restart" works.');
  }
  // the new way: run.js says how it is going
  await sleep(800);
  const s0 = readStatus();
  if (s0 && s0.at >= t0 - 1000) {
    console.log('Restarting without a gap: the new server is starting next to the running one…');
    for (let i = 0; i < 300; i++) {
      const s = readStatus();
      if (s?.state === 'done') return console.log(`Done in ${(s.ms / 1000).toFixed(1)} s. Everyone moved over to the new server.`);
      if (s?.state === 'failed') return console.log('The new server did not start, so the old one goes on (nothing changed for anyone). Look at the server log for the error.');
      await sleep(1000);
    }
    return console.log('It is taking more than 5 minutes. Look at the server log.');
  }
  // the old way: the server restarts itself
  console.log('Restarting…');
  for (let i = 0; i < 120; i++) {
    if (await up()) return console.log(`Back up after ${((Date.now() - t0) / 1000).toFixed(1)} s.`);
    await sleep(250);
  }
  console.log('The server has not come back after 30 s. Look at its window for an error.');
})();
