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
      const lang = (/^([a-zA-Z0-9+#-]*)\n/.exec(p) || [])[1] || '';
      const code = p.replace(/^[a-zA-Z0-9+#-]*\n/, '').replace(/^\n|\n$/g, '');
      out += `<pre class="codeblock"><code>${highlight(code, lang)}</code></pre>`;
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
  // [text](https://…): a link with its own words (the address shows when pointing at it, so it can't hide where it goes)
  t = t.replace(/\[([^\]\n]{1,200})\]\(<?(https?:\/\/[^\s<>()]+(?:\([^\s<>()]*\)[^\s<>()]*)*)>?\)/g, (_, label, url) =>
    keep(`<a class="md-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(url)}">${emph(esc(label))}</a>`));
  // <https://…>: a link shown without the <> around it
  t = t.replace(/<(https?:\/\/[^\s<>]+)>/g, (_, url) => keep(`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>`));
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

  let out = wrapEmoji(blocks(esc(t)));
  for (let n = 0; n < 5 && out.includes('\u0000'); n++) out = out.replace(/\u0000(\d+)\u0000/g, (_, i) => tokens[+i]); // (a link's words can hold kept bits too)
  return out;
}

// ---------------------------------------------------------------- Markdown (on escaped text)
/** bold, italic, underline, strikethrough, spoilers */
const emph = (t) => t
  .replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/__([^_]+)__/g, '<u>$1</u>')
  .replace(/(^|[^*\w])\*([^*\n]+)\*/g, '$1<em>$2</em>')
  .replace(/(^|[^_\w])_([^_\n]+)_(?!\w)/g, '$1<em>$2</em>')
  .replace(/~~([^~]+)~~/g, '<s>$1</s>')
  .replace(/\|\|([^|]+)\|\|/g, '<span class="spoiler">$1</span>');

const LIST_ITEM = /^( *)([-*+]|\d{1,9}[.)]) +(.*)$/;
const TABLE_SEP = /^ *\|? *:?-{3,}:? *(\| *:?-{3,}:? *)*\|? *$/;
const HR = /^ {0,3}([-*_])( *\1){2,} *$/;
/** a message's lines as blocks: headings (# ## ###), subtext (-#), lists (- * + and 1.), task lists (- [ ] / - [x]),
 *  quotes (> a line, >>> all the rest), tables (| a | b | with |---|---| under), lines (---). The rest is text */
function blocks(t) {
  const lines = t.split('\n');
  let out = '', para = [];
  const flush = () => { if (para.length) { out += emph(para.join('\n')).replace(/\n/g, '<br>'); para = []; } };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m;
    if ((m = /^&gt;&gt;&gt; (.*)$/.exec(l)) || l === '&gt;&gt;&gt;') { flush(); return out + `<blockquote>${blocks([m ? m[1] : '', ...lines.slice(i + 1)].join('\n').replace(/^\n/, ''))}</blockquote>`; }
    if (/^&gt; ?/.test(l)) {
      flush();
      const q = [];
      for (; i < lines.length && (m = /^&gt; ?(.*)$/.exec(lines[i])); i++) q.push(m[1]);
      i--;
      out += `<blockquote>${blocks(q.join('\n'))}</blockquote>`;
      continue;
    }
    if ((m = /^(#{1,6}) +(.+?)(?: +#+)? *$/.exec(l))) { flush(); out += `<div class="md-h md-h${Math.min(m[1].length, 4)}" role="heading" aria-level="${m[1].length}">${emph(m[2])}</div>`; continue; }
    if ((m = /^-# +(.+)$/.exec(l))) { flush(); out += `<div class="md-sub">${emph(m[1])}</div>`; continue; }
    if (HR.test(l)) { flush(); out += '<hr class="md-hr">'; continue; }
    if (l.includes('|') && TABLE_SEP.test(lines[i + 1] || '')) {
      const cells = (r) => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      const head = cells(l), align = cells(lines[i + 1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : ''));
      if (head.length === align.length && head.length <= 20) {
        flush();
        const cell = (tag, c, k) => `<${tag}${align[k] ? ` style="text-align:${align[k]}"` : ''}>${emph(c || '')}</${tag}>`;
        let rows = '';
        for (i += 2; i < lines.length && lines[i].includes('|'); i++) { const r = cells(lines[i]); rows += `<tr>${head.map((_, k) => cell('td', r[k], k)).join('')}</tr>`; }
        i--;
        out += `<div class="md-table-wrap"><table class="md-table"><thead><tr>${head.map((c, k) => cell('th', c, k)).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
        continue;
      }
    }
    if (LIST_ITEM.test(l)) {
      flush();
      const items = [];
      for (; i < lines.length && (m = LIST_ITEM.exec(lines[i])); i++) items.push({ indent: m[1].length, ordered: /\d/.test(m[2]), start: parseInt(m[2], 10) || 1, text: m[3] });
      i--;
      out += list(items);
      continue;
    }
    para.push(l);
  }
  flush();
  return out;
}
/** list items (a more indented one goes inside the one above it) */
function list(items) {
  let html = '';
  const stack = [];
  for (const it of items) {
    while (stack.length && it.indent < stack[stack.length - 1].indent) html += `</li></${stack.pop().tag}>`;
    let top = stack[stack.length - 1];
    if (top && it.indent === top.indent && top.tag !== (it.ordered ? 'ol' : 'ul')) { html += `</li></${stack.pop().tag}>`; top = stack[stack.length - 1]; } // (- then 1.: a new list)
    if (!top || it.indent > top.indent) {
      const tag = it.ordered ? 'ol' : 'ul';
      html += `<${tag} class="md-list"${it.ordered && it.start !== 1 ? ` start="${it.start}"` : ''}>`;
      stack.push({ indent: it.indent, tag });
    } else html += '</li>';
    const task = /^\[( |x|X)\] +(.*)$/.exec(it.text);
    html += task ? `<li class="md-task"><input type="checkbox" disabled${task[1] === ' ' ? '' : ' checked'}> ${emph(task[2])}` : `<li>${emph(it.text)}`;
  }
  while (stack.length) html += `</li></${stack.pop().tag}>`;
  return html;
}

// ---------------------------------------------------------------- code blocks: colours for common languages (```js)
const KW = {
  js: 'await async break case catch class const continue debugger default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while with yield null true false undefined NaN',
  ts: 'interface type enum implements private public protected readonly declare namespace abstract as keyof any unknown never number string boolean',
  py: 'and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield self print',
  c: 'auto break case char const continue default do double else enum extern float for goto if inline int long register return short signed sizeof static struct switch typedef union unsigned void volatile while bool true false NULL nullptr class public private protected virtual namespace using template typename new delete this throw try catch include define',
  java: 'abstract boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long new null package private protected public return short static super switch this throw throws try void while true false var val fun let func String',
  cs: 'abstract bool break byte case catch char class const continue decimal default do double else enum event false finally float for foreach if in int interface internal is long namespace new null object out override private protected public readonly ref return sealed short static string struct switch this throw true try using var virtual void while async await',
  go: 'break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var nil true false string int bool error',
  rust: 'as async await break const continue crate else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while Some None Ok Err',
  php: 'abstract and array as break case catch class const continue default do echo else elseif extends false final for foreach function global if implements include interface namespace new null or private protected public require return static switch this throw true try use var while',
  sh: 'if then else elif fi for while do done case esac in function return echo export local exit sudo cd',
  lua: 'and break do else elseif end false for function goto if in local nil not or repeat return then true until while',
  sql: 'select from where and or not insert into values update set delete create table drop alter index join left right inner outer on as group by order having limit offset null is in like distinct count primary key',
  css: '',
};
const LANG_OF = { js: 'js', javascript: 'js', jsx: 'js', mjs: 'js', json: 'js', ts: 'ts', typescript: 'ts', tsx: 'ts', py: 'py', python: 'py', c: 'c', h: 'c', cpp: 'c', 'c++': 'c', hpp: 'c',
  java: 'java', kotlin: 'java', kt: 'java', swift: 'java', dart: 'java', cs: 'cs', csharp: 'cs', 'c#': 'cs', go: 'go', golang: 'go', rs: 'rust', rust: 'rust', php: 'php',
  sh: 'sh', bash: 'sh', shell: 'sh', zsh: 'sh', lua: 'lua', luau: 'lua', sql: 'sql', css: 'css', scss: 'css' };
const COMMENT = { py: /#[^\n]*/, sh: /#[^\n]*/, lua: /--\[\[[\s\S]*?\]\]|--[^\n]*/, sql: /--[^\n]*|\/\*[\s\S]*?\*\// };
const C_COMMENT = /\/\/[^\n]*|\/\*[\s\S]*?\*\//;
const STRING = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/;
const NUMBER = /\b0x[\da-fA-F]+\b|\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?\b/;
const kwSets = {};
function highlight(code, lang) {
  const L = LANG_OF[String(lang).toLowerCase()];
  if (!L || code.length > 20000) return esc(code);
  const words = (kwSets[L] ||= new Set((KW[L] + (L === 'ts' ? ' ' + KW.js : '')).split(' ').filter(Boolean).map((w) => (L === 'sql' ? w.toLowerCase() : w))));
  const re = new RegExp(`(${(COMMENT[L] || C_COMMENT).source})|(${STRING.source})|(${NUMBER.source})|([A-Za-z_$][\\w$]*)`, 'g');
  let html = '', last = 0;
  for (const m of code.matchAll(re)) {
    const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'n' : words.has(L === 'sql' ? m[4].toLowerCase() : m[4]) ? 'k' : code[m.index + m[0].length] === '(' ? 'f' : '';
    html += esc(code.slice(last, m.index)) + (cls ? `<span class="hl-${cls}">${esc(m[0])}</span>` : esc(m[0]));
    last = m.index + m[0].length;
  }
  return html + esc(code.slice(last));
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
