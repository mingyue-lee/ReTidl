// The address this ReTidl runs at: accord.config.json { "domain": "chat.example.com" } (or the ACCORD_DOMAIN environment
// variable). Without either it is untidl.com. Links in emails, invites, redirects, the website's pages and the
// sign-in providers' return addresses are all made from it.
const fs = require('fs');
const path = require('path');

let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'accord.config.json'), 'utf8')); } catch { /* no config yet */ }
const SITE_HOST = String(process.env.ACCORD_DOMAIN || cfg.domain || 'untidl.com').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '') || 'untidl.com';
const SITE_URL = 'https://' + SITE_HOST;

module.exports = { SITE_URL, SITE_HOST };
