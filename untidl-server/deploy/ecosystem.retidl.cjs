// PM2 file for ReTidl on a server where it runs as its own Linux user "retidl", next to other apps.
// The server copies it to /home/retidl/ecosystem.config.cjs. No secrets here: they are in accord.config.json.
//   code     /home/retidl/app            (git clone of this repo; a deploy is `git pull`)
//   data     /home/retidl/data           (users, messages, uploads: outside the code, a pull never touches it)
//   backups  /home/retidl/backups
//   logs     /home/retidl/logs
// Port 4000 is what the Cloudflare Tunnel sends retidl.tech to; scripts/run.js puts the real server on 4101/4102.
module.exports = {
  apps: [{
    name: 'retidl',
    cwd: '/home/retidl/app/untidl-server',
    script: 'scripts/run.js',
    env: {
      PORT: '4000',
      ACCORD_DOMAIN: 'retidl.tech',
      ACCORD_DATA: '/home/retidl/data',
      ACCORD_BACKUP_DIR: '/home/retidl/backups',
      // a memory ceiling for the front process and the server it starts (they inherit this)
      NODE_OPTIONS: '--max-old-space-size=1536',
    },
    max_memory_restart: '2G',
    kill_timeout: 15000,
    out_file: '/home/retidl/logs/out.log',
    error_file: '/home/retidl/logs/error.log',
    merge_logs: true,
    time: true,
  }],
};
