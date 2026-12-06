// Social profiles on a ReTidl profile: links only (nothing is connected or checked). People type their username
// or paste the link to their page; what is kept is only the username part, and the app builds the link from it,
// so a profile can never link anywhere but these five sites.
//
//   users[id].socials = { youtube: '@name' | 'channel/UC…' | 'c/name' | 'user/name', tiktok, instagram, github, x }
const SITES = {
  youtube: { hosts: ['youtube.com', 'm.youtube.com'], ok: /^(@[A-Za-z0-9_.-]{3,30}|channel\/UC[A-Za-z0-9_-]{22}|c\/[A-Za-z0-9_.-]{1,100}|user\/[A-Za-z0-9_.-]{1,100})$/, label: 'YouTube' },
  tiktok: { hosts: ['tiktok.com', 'm.tiktok.com'], ok: /^[A-Za-z0-9_.]{2,24}$/, label: 'TikTok' },
  instagram: { hosts: ['instagram.com', 'instagr.am'], ok: /^[A-Za-z0-9_.]{1,30}$/, label: 'Instagram' },
  github: { hosts: ['github.com'], ok: /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/, label: 'GitHub' },
  x: { hosts: ['x.com', 'twitter.com', 'mobile.twitter.com'], ok: /^[A-Za-z0-9_]{1,15}$/, label: 'X' },
};

/** the username part of what someone typed for this site; '' to remove it; null when it doesn't fit */
function handle(key, raw) {
  const site = SITES[key];
  let v = String(raw || '').trim();
  if (!v) return '';
  if (v.length > 200) return null;
  // a link: it must be to this site; keep the path
  const link = v.match(/^(?:https?:\/\/)?(?:www\.)?([a-z0-9.-]+\.[a-z]{2,})(\/[^?#]*)?/i);
  if (link && (/^https?:\/\//i.test(v) || site.hosts.includes(link[1].toLowerCase()) || /^www\./i.test(v))) {
    if (!site.hosts.includes(link[1].toLowerCase())) return null;
    v = (link[2] || '').replace(/^\/+|\/+$/g, '');
  }
  if (key === 'youtube') {
    const p = v.split('/');
    v = p[0].startsWith('@') ? p[0] : p.slice(0, 2).join('/'); // (a link to a channel's tab: just the channel)
    if (/^[A-Za-z0-9_.-]{3,30}$/.test(v)) v = '@' + v; // a bare name is a handle
  } else {
    v = v.replace(/^@/, '').split('/')[0];
  }
  return site.ok.test(v) ? v : null;
}

/** what user:update was sent → the socials to keep (fails on one that doesn't fit) */
function clean(input, fail) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const key of Object.keys(SITES)) {
    const h = handle(key, input[key]);
    if (h === null) fail(`That ${SITES[key].label} link or username doesn't look right.`);
    if (h) out[key] = h;
  }
  return out;
}

module.exports = { SITES, handle, clean };
