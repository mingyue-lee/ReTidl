// Runs before `npm run dist` (see package.json "predist"). Two things used to break the desktop build:
//  1. ReTidl still open: Windows won't let the build replace files that are in use.
//  2. electron-builder's code-signing tools: their archive contains two Mac-only symlinks, which Windows can't
//     create without admin rights or Developer Mode, so unpacking "fails" and the build stops. We unpack it
//     ourselves (ignoring those two files) into the place electron-builder looks first.
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

if (process.platform === 'win32') {
  const running = execFileSync('tasklist', ['/FI', 'IMAGENAME eq ReTidl.exe', '/FO', 'CSV', '/NH'], { encoding: 'utf8' });
  if (/ReTidl\.exe/i.test(running)) {
    console.error('\n  ReTidl is still open. Quit it first (right-click its icon next to the clock -> Quit), then run "npm run dist" again.\n');
    process.exit(1);
  }

  const cache = path.join(process.env.ELECTRON_BUILDER_CACHE || path.join(process.env.LOCALAPPDATA, 'electron-builder', 'Cache'), 'winCodeSign');
  const target = path.join(cache, 'winCodeSign-2.6.0');
  fs.mkdirSync(cache, { recursive: true });
  if (!fs.existsSync(path.join(target, 'rcedit-x64.exe'))) {
    let archive = fs.readdirSync(cache).map((f) => path.join(cache, f)).find((f) => /\.7z$/.test(f) && fs.statSync(f).size > 5e6);
    if (!archive) {
      archive = path.join(cache, 'winCodeSign-2.6.0.7z');
      console.log('  downloading the Windows build tools (5.6 MB)...');
      const r = spawnSync('curl', ['-sL', '--retry', '5', '-o', archive, 'https://github.com/electron-userland/electron-builder-binaries/releases/download/winCodeSign-2.6.0/winCodeSign-2.6.0.7z'], { stdio: 'inherit' });
      if (r.status !== 0) { console.error('  could not download the build tools'); process.exit(1); }
    }
    const sevenZip = path.join(__dirname, '..', 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe');
    spawnSync(sevenZip, ['x', '-bd', '-y', archive, '-o' + target], { stdio: 'ignore' }); // exit code 2 = only the two Mac symlinks failed
    if (!fs.existsSync(path.join(target, 'rcedit-x64.exe'))) { console.error('  could not unpack the Windows build tools'); process.exit(1); }
    console.log('  Windows build tools prepared.');
  }
  // leftovers of failed attempts
  for (const f of fs.readdirSync(cache)) if (/^\d+(\.7z)?$/.test(f)) fs.rmSync(path.join(cache, f), { recursive: true, force: true });
}
