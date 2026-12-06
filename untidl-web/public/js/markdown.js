// Discord-flavoured markdown subset. Input is raw text; output is safe HTML.
import { wrapEmoji } from './emoji.js';
import { esc } from './util.js';
import { S } from './state.js';
import { icon } from './icons.js';
import { t as tr, LANG } from './i18n.js';

// "#destekçi", "#invite", …: links to ReTidl's own pages, in any chat (a server's own channel with the same name wins).
//   [Home tab, label, icon, words that point to it (Turkish and English)]
export const APP_LINKS = [
  ['sub', 'Tide', 'heart', ['destekçi', 'destekci', 'supporter']],
  ['invites', 'Invite Friends', 'personAdd', ['davet', 'invite']],
  ['awards', 'Awards', 'gift', ['ödüller', 'oduller', 'awards']],
  ['contests', 'Competitions', 'star', ['yarışmalar', 'yarismalar', 'competitions']],
  ['news', 'Announcements', 'megaphone', ['duyurular', 'announcements']],
  ['clips', 'Clips', 'clips', ['klipler', 'clips']],
  ['dalga', 'Dalga', 'wave', ['dalga', 'waves']],
  ['store', 'Store', 'store', ['mağaza', 'magaza', 'store', 'shop']],
  ['unreads', 'UnReads', 'at', ['unreads', 'unread', 'reads']],
  ['friendtidl', 'FriendTidl', 'personAdd', ['arkadaşbul', 'arkadasbul', 'friendtidl']],
  ['wrapped', 'Wrapped 2026', 'sparkle', ['wrapped', 'yılım']],
  ['studio', 'ReTidl Studio', 'dashboard', ['stüdyo', 'studyo', 'studio']],
  ...(window.accordMobile?.platform === 'ios' ? [] : [['omtidl', 'OmTidl', 'shuffle', ['omtidl']]]), // (not in the iPhone app)
  ['tutorials', 'Tutorials', 'book', ['eğitimler', 'egitimler', 'tutorials']],
  ['download', 'Download', 'computer', ['indir', 'download']],
];
const appLink = (word) => {
  const w = [word.toLowerCase(), word.toLocaleLowerCase('tr-TR')];
  return APP_LINKS.find(([, , , words]) => words.some((x) => w.includes(x)));
};
/** the word to type for each link, in the app's language (for the "#" suggestions) */
export const appLinkWords = () => APP_LINKS.map(([tab, label, ic, words]) => ({ tab, label: tr(label), icon: ic, word: LANG === 'tr' ? words[0] : words[words.length - 1] }));
document.addEventListener('click', (e) => {
  const rl = e.target.closest?.('a[href]');
  const rm = rl && rl.href.match(/^https?:\/\/(?:www\.)?(?:untidl\.com|localhost:\d+)\/(?:reads\/|#unreads\/)(\d{6,})/);
  if (rm) { e.preventDefault(); e.stopPropagation(); return void import('./unreads.js').then((m) => m.openUnreads({ post: rm[1] })); }
  const a = e.target.closest?.('[data-app-link]');
  if (a) { e.preventDefault(); e.stopPropagation(); import('./app.js').then((m) => (a.dataset.appLink === 'studio' ? m.openStudio() : a.dataset.appLink === 'unreads' ? m.openUnreads() : a.dataset.appLink === 'friendtidl' ? import('./clips.js').then((c) => c.openFriendTidlTab()) : a.dataset.appLink === 'wrapped' ? import('./wrapped.js').then((w) => w.openWrapped()) : m.openHomeTab(a.dataset.appLink))); }
}, true);

const IMG_RE = /\.(png|jpe?g|gif|webp)(\?[^\s]*)?$/i;
// (one character class, no alternatives: it checks each character once, however long the message. An earlier
// (A|B|\s|ZWJ|VS)+ took exponential time on a long emoji message ending in a letter, and froze the chat)
const EMOJI_ONLY = /^[\p{Extended_Pictographic}\p{Emoji_Component}\s\u200D\uFE0F]+$/u;

// A server's custom emoji in a message: <:name:file> (file = its picture in /media). Typed and shown in the
// message box as :name:; customTokens() swaps it in when the message goes out, plainEmoji() back for plain text.
const CUSTOM = '<:([a-z0-9_]{2,32}):([a-f0-9]{40}\\.(?:png|jpg|gif|webp))>';
export const plainEmoji = (text) => String(text || '').replace(new RegExp(CUSTOM, 'gi'), ':$1:').replace(ROLE_TOKEN, (_, id) => '@' + (roleById(id)?.name || 'deleted-role'));

// A role mention: <@&roleId>. Typed (and shown in the message box) as @Role Name; roleTokens() swaps it in when the
// message goes out, plainEmoji() back. It notifies the role's members when the role allows it (see server/index.js).
const ROLE_TOKEN = /<@&(\d{6,24})>/g;
export function roleById(id) {
  for (const s of [S.servers?.[S.view?.guild], ...Object.values(S.servers || {})]) { const r = s?.roles?.find((x) => x.id === id); if (r) return { ...r, serverId: s.id }; }
  return null;
}
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "@Moderatörler" → <@&id> for the roles of the server this channel is in (the longest names first; a member's @username wins) */
export function roleTokens(text, c) {
  const s = S.servers?.[c?.serverId];
  text = String(text || '');
  if (!s?.roles?.length || !text.includes('@')) return text;
  const taken = new Set(s.members.map((id) => (id === S.me?.id ? S.me : S.users[id])?.username).filter(Boolean));
  const roles = s.roles.filter((r) => !taken.has(r.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length);
  return text.split(/(```[\s\S]*?```|`[^`\n]*`)/).map((part, i) => (i % 2 ? part
    : roles.reduce((acc, r) => acc.replace(new RegExp(`@${reEsc(r.name)}(?![\\p{L}\\p{N}_])`, 'giu'), `<@&${r.id}>`), part))).join('');
}
/** every custom emoji this person can use: the ones of all their servers, the server being looked at first (it wins when two share a name) */
export function myEmojis() {
  const out = [], seen = new Set();
  for (const s of [S.servers?.[S.view?.guild], ...Object.values(S.servers || {})]) {
    for (const e of s?.emojis || []) if (!seen.has(e.id)) { seen.add(e.id); out.push({ ...e, serverId: s.id, server: s.name }); }
  }
  return out;
}
/** custom emoji in text that is not a message (a bio, a comment, a caption): takes escaped text, gives HTML */
export const emo = (escaped) => String(escaped || '').replace(/&lt;:([a-z0-9_]{2,32}):([a-f0-9]{40}\.(?:png|jpg|gif|webp))&gt;/gi, (_, name, file) => `<img class="emoji custom-emoji" src="/media/${file}" alt=":${name}:" data-tip=":${name}:" data-nt draggable="false" loading="lazy">`);
export function customTokens(text) {
  text = String(text || '');
  const list = text.includes(':') ? myEmojis() : [];
  if (!list.length) return text;
  return text.split(/(```[\s\S]*?```|`[^`\n]*`)/).map((part, i) => (i % 2 ? part : part.replace(/(?<!<):([a-z0-9_]{2,32}):/gi, (all, name) => {
    const e = list.find((x) => x.name === name.toLowerCase());
    return e ? `<:${e.name}:${e.url.split('/').pop()}>` : all;
  }))).join('');
}

export function isJumbo(text) {
  if ((text || '').length > 600) return false; // (at most 27 emoji are drawn big: a long one never is)
  const t = (text || '').trim().replace(new RegExp(CUSTOM, 'gi'), '😀'); // (a custom emoji counts as an emoji)
  if (!t || /\d|[#*]/.test(t)) return false;
  return EMOJI_ONLY.test(t) && [...t.replace(/\s/g, '')].length <= 27;
}

export function findLinks(text) {
  return [...(text || '').matchAll(/https?:\/\/[^\s<>]+/g)].map((m) => m[0]);
}
export const isImageUrl = (u) => IMG_RE.test(u);
export function inviteCodes(text) {
  return [...(text || '').matchAll(/\/invite\/([A-Za-z0-9-]{3,32})\b/g)].map((m) => m[1]);
}

export function storyIds(text) {
  return [...(text || '').matchAll(/\/story\/(\d{6,24})\b/g)].map((m) => m[1]);
}
/** gift codes in a message (links like untidl.com/gift/ABCD-EFGH-JKLM-NPQR) */
export function giftCodes(text) {
  return [...(text || '').matchAll(/\/gift\/([A-Z0-9]{4}(?:-[A-Z0-9]{4}){3})(?![A-Z0-9-])/g)].map((m) => m[1]);
}
/** ban cards in a message (links like untidl.com/banned/0123456789abcdef) */
export function banCards(text) {
  return [...(text || '').matchAll(/\/banned\/([a-f0-9]{16})(?![a-f0-9])/g)].map((m) => m[1]);
}
export function clipIds(text) {
  return [...(text || '').matchAll(/\/(?:clip|tutorial)\/(\d{6,24})\b/g)].map((m) => m[1]); // (a tutorial is a clip underneath)
}

// `known`: extra people @mentions may point to, besides the ones this app already knows (the people tagged in a bio)
export function md(src, known = null) {
  const parts = String(src || '').split('```');
  let out = '';
  parts.forEach((p, i) => {
    if (i % 2 === 1 && i < parts.length - 1) {
      const code = p.replace(/^[a-zA-Z0-9+-]*\n/, '').replace(/^\n|\n$/g, '');
      out += `<pre class="codeblock"><code>${esc(code)}</code></pre>`;
    } else {
      out += i % 2 === 1 ? inline('```' + p, known) : inline(p, known);
    }
  });
  return out;
}

function inline(text, known = null) {
  const tokens = [];
  const keep = (html) => `\u0000${tokens.push(html) - 1}\u0000`;

  let t = text.replace(/`([^`\n]+)`/g, (_, c) => keep(`<code class="inline">${esc(c)}</code>`));
  t = t.replace(new RegExp(CUSTOM, 'gi'), (_, name, file) => keep(`<img class="emoji custom-emoji" src="/media/${esc(file)}" alt=":${esc(name)}:" data-tip=":${esc(name)}:" data-nt draggable="false" loading="lazy">`));
  t = t.replace(/https?:\/\/[^\s<>]+/g, (url) => {
    let tail = '';
    const m = url.match(/[).,!?:;'"]+$/);
    if (m) { tail = m[0]; url = url.slice(0, -tail.length); }
    return keep(`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>`) + tail;
  });
  t = t.replace(ROLE_TOKEN, (_, id) => {
    const r = roleById(id);
    return keep(`<span class="mention role-mention" style="--rc:${/^#[0-9a-f]{6}$/i.test(r?.color || '') ? r.color : '#99aab5'}">@${esc(r?.name || 'deleted-role')}</span>`);
  });
  t = t.replace(/@([a-zA-Z0-9_.]{2,32})/g, (all, name) => {
    const lower = name.toLowerCase();
    if (lower === 'everyone' || lower === 'here') return keep(`<span class="mention">@${esc(name)}</span>`);
    const u = [S.me, ...Object.values(S.users), ...(known || [])].find((x) => x && x.username === lower)
      || (known && /\.$/.test(lower) && known.find((x) => x.username === lower.replace(/\.+$/, ''))); // ("@ali." at the end of a sentence)
    const tail = u && u.username !== lower ? name.match(/\.+$/)[0] : ''; // the full stop after the name stays a full stop
    // (@2324, when nobody is called that: the @ Orbit of Settings -> Credits opens when it is clicked)
    if (!u && lower === '2324') return keep('<span class="mention at-orbit-mention" data-at-orbit role="button">@2324</span>');
    return u ? keep(`<span class="mention" data-user="${esc(u.id)}">@${esc(u.displayName || u.username)}</span>`) + tail : all;
  });
  // #channel: a link to a channel of the server being looked at (only channels this person can see are known here)
  const srv = S.servers?.[S.view?.guild];
  if (srv) {
    const chans = srv.channels.map((id) => S.channels[id]).filter(Boolean);
    const find = (n) => chans.find((c) => c.name === n) || chans.find((c) => c.name.toLowerCase() === n.toLowerCase()); // ("general" and "General" can both exist)
    t = t.replace(/(^|[\s(])#([^\s#<>\u0000]{1,100})/g, (all, pre, name) => {
      let tail = '';
      let ch = find(name);
      while (!ch && /[).,!?:;'"]$/.test(name)) { tail = name.slice(-1) + tail; name = name.slice(0, -1); ch = find(name); } // "#genel." at the end of a sentence
      return ch ? pre + keep(`<span class="mention ch-mention" data-act="goto-channel" data-ch="${esc(ch.id)}">#${esc(ch.name)}</span>`) + tail : all;
    });
  }
  t = t.replace(/(^|[\s(])#([^\s#<>\u0000]{1,30})/g, (all, pre, name) => {
    let tail = '';
    let link = appLink(name);
    while (!link && /[).,!?:;'"]$/.test(name)) { tail = name.slice(-1) + tail; name = name.slice(0, -1); link = appLink(name); }
    return link ? pre + keep(`<span class="mention ch-mention app-link" data-app-link="${link[0]}">${icon(link[2], 14)}${esc(tr(link[1]))}</span>`) + tail : all;
  });

  t = esc(t);
  // block quotes
  t = t.replace(/(^|\n)&gt; ?([^\n]*)/g, (_, pre, body) => `${pre}<blockquote>${body}</blockquote>`);
  t = t
    .replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<u>$1</u>')
    .replace(/(^|[^*\w])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/(^|[^_\w])_([^_\n]+)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/\|\|([^|]+)\|\|/g, '<span class="spoiler">$1</span>')
    .replace(/<\/blockquote>\n/g, '</blockquote>')
    .replace(/\n/g, '<br>');
  return wrapEmoji(t).replace(/\u0000(\d+)\u0000/g, (_, i) => tokens[+i]);
}

export function mentionsMe(m) {
  if (!S.me || m.authorId === S.me.id) return false;
  const c = m.content || '';
  if (m.everyone) return true; // @everyone / @here from someone allowed to use them
  if (m.roleMentions?.length) { // a role I have
    const s = S.servers?.[S.channels?.[m.channelId]?.serverId];
    const mine = new Set(s?.memberRoles?.[S.me.id] || []);
    if (m.roleMentions.some((id) => mine.has(id))) return true;
  }
  return new RegExp(`@${S.me.username.replace(/\./g, '\\.')}(?![a-zA-Z0-9_.])`, 'i').test(c);
}
