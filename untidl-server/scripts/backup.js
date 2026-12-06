// `npm run backup`: asks the running ReTidl server to make a backup right now, and says where the backups are.
// (The server also backs up by itself: a minute after it starts and then every few hours. See server/backup.js.)
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA = process.env.ACCORD_DATA || path.join(ROOT, 'data');
let config = {};
try { config = JSON.parse(fs.readFileSync(path.join(ROOT, 'accord.config.json'), 'utf8')).backup || {}; } catch { /* no config: defaults */ }
const DIR = process.env.ACCORD_BACKUP_DIR || config.dir || (fs.existsSync('D:\\') && !DATA.toUpperCase().startsWith('D:') ? 'D:\\ReTidl-Backups' : path.join(ROOT, 'backups'));
const stateFile = path.join(DIR, 'state.json');
const lastRun = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')).runs.slice(-1)[0]; } catch { return null; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  if (config.off) return console.log('Backups are turned off in accord.config.json ("backup": { "off": true }).');
  const before = lastRun()?.at || 0;
  const flag = path.join(DATA, '.backup');
  fs.writeFileSync(flag, String(Date.now()));
  for (let i = 0; i < 240; i++) {
    await sleep(250);
    const r = lastRun();
    if (r && r.at > before) {
      if (!r.ok) return console.log('The backup FAILED: ' + r.error);
      return console.log(`Backup done: ${path.join(DIR, 'snapshots', r.snapshot)}\n${r.files} new picture/video file(s) copied (${(r.bytes / 1048576).toFixed(1)} MB). Everything is in ${DIR}`);
    }
    if (i === 12 && fs.existsSync(flag)) { fs.rmSync(flag, { force: true }); return console.log('The server did not pick up the request. Is it running (npm start), and restarted since backups were added?'); }
  }
  console.log('No answer after a minute. Look at the server window for a [backup] line.');
})();
