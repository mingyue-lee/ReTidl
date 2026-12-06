// `npm run unreads:domain`: puts UnReads on its own address, unreads.untidl.com, on the server, in one go:
//   1. the Cloudflare tunnel's config (/etc/cloudflared/config.yml): unreads.untidl.com goes where untidl.com goes
//      (a copy of the old file is kept next to it), checked with `cloudflared tunnel ingress validate`
//   2. the address itself: `cloudflared tunnel route dns <tunnel> unreads.untidl.com` (a CNAME in Cloudflare's DNS)
//   3. the tunnel starts again with it, then ReTidl (a safe restart: scripts/restart.js)
// Runs from this PC over SSH, like `npm run sync` (the key must be loaded: `ssh-add`). Running it again changes nothing.
const { spawn } = require('child_process');

const HOST = process.env.UNTIDL_SERVER || 'root@YOUR_SERVER_IP';
const NAME = process.env.UNREADS_HOST || 'unreads.untidl.com';
const CONF = '/etc/cloudflared/config.yml';
const SSH = process.platform === 'win32' ? 'C:\\Windows\\System32\\OpenSSH\\ssh.exe' : 'ssh';

const ssh = (command, input) => new Promise((resolve) => {
  const p = spawn(SSH, ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', HOST, command], { windowsHide: true });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  p.on('close', (code) => resolve({ code, out, err: err.trim() }));
  p.on('error', (e) => resolve({ code: -1, out: '', err: String(e) }));
  if (input != null) p.stdin.end(input); else p.stdin.end();
});
const say = (s) => console.log(s);
const stop = (s) => { console.log('\n✖ ' + s); process.exit(1); };

(async () => {
  say(`Putting UnReads on ${NAME}…`);
  const read = await ssh(`cat ${CONF}`);
  if (read.code !== 0) stop(`Could not read ${CONF} on the server: ${read.err || 'no answer'}\n  (is the key loaded? run: ssh-add)`);
  const conf = read.out;
  const tunnel = (conf.match(/^\s*tunnel:\s*["']?([^\s"'#]+)/m) || [])[1];
  if (!tunnel) stop(`No "tunnel:" line in ${CONF}.`);

  // 1. the tunnel's config
  if (conf.includes(NAME)) say(`1/3 The tunnel already sends ${NAME} to ReTidl.`);
  else {
    const lines = conf.split('\n');
    const at = lines.findIndex((l) => /^\s*ingress:\s*$/.test(l));
    if (at < 0) stop(`No "ingress:" list in ${CONF}: add ${NAME} by hand.`);
    // untidl.com's rule: the same place (service) for the new name, and the same indentation
    let svc = null, indent = '  ', firstRule = -1, catchAll = -1;
    for (let i = at + 1; i < lines.length; i++) {
      const l = lines[i];
      if (/^\S/.test(l)) break; // (the end of the list)
      const h = l.match(/^(\s*)-\s*hostname:\s*["']?([^\s"'#]+)/);
      if (h) { if (firstRule < 0) firstRule = i; indent = h[1]; if (/(^|\.)untidl\.com$/.test(h[2]) && !svc) { const s = (lines[i + 1] || '').match(/service:\s*(\S+)/); if (s) svc = s[1]; } continue; }
      if (/^\s*-\s*service:/.test(l) && catchAll < 0) catchAll = i;
    }
    if (firstRule < 0) say(`1/3 The tunnel sends every name to ReTidl already (no hostname rules): nothing to add.`);
    else {
      svc ||= 'http://localhost:3000';
      const rule = [`${indent}- hostname: ${NAME}`, `${indent}  service: ${svc}`];
      lines.splice(catchAll > 0 ? catchAll : lines.length, 0, ...rule);
      const next = lines.join('\n');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const w = await ssh(`cp ${CONF} ${CONF}.bak-${stamp} && cat > ${CONF}.new && cloudflared tunnel --config ${CONF}.new ingress validate && mv ${CONF}.new ${CONF}`, next);
      if (w.code !== 0) { await ssh(`rm -f ${CONF}.new`); stop(`The new tunnel config didn't pass its check, so nothing was changed:\n${w.err || w.out}`); }
      say(`1/3 Added ${NAME} → ${svc} to the tunnel (the old config is kept as ${CONF}.bak-${stamp}).`);
    }
  }

  // 2. the address (DNS)
  const dns = await ssh(`cloudflared tunnel route dns ${tunnel} ${NAME} 2>&1 || cloudflared --config ${CONF} tunnel route dns ${tunnel} ${NAME} 2>&1`);
  const dnsOut = (dns.out + dns.err).trim();
  if (dns.code === 0 || /already exists|Added CNAME|is already configured/i.test(dnsOut)) say(`2/3 ${NAME} points at the tunnel.`);
  else {
    say(`2/3 Could not add the address from the server (${dnsOut.split('\n').pop() || 'no answer'}).`);
    say(`    Add it in Cloudflare instead: DNS → Add record → CNAME, name "${NAME.split('.')[0]}", target "${tunnel}.cfargotunnel.com", proxied.`);
  }

  // 3. the tunnel and ReTidl start again
  const r1 = await ssh('systemctl restart cloudflared && sleep 2 && systemctl is-active cloudflared');
  if (r1.code !== 0 || !/active/.test(r1.out)) stop(`The tunnel did not start again: ${r1.err || r1.out}\n  Look: journalctl -u cloudflared -n 40`);
  const r2 = await ssh('cd /home/untidl/app && sudo -u untidl node scripts/restart.js');
  say(`3/3 Tunnel restarted. ReTidl: ${(r2.out || r2.err).trim().split('\n').pop()}`);
  say(`\n✔ Done. Open https://${NAME} in a minute or two (the new address can take a moment to reach everyone).`);
  say(`  If its login says the security check failed: Cloudflare → Turnstile → the widget → add ${NAME} to its hostnames.`);
})();
