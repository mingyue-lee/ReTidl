// Emoji: Twemoji everywhere, the emoji list, :shortcode: lookup and composer autocomplete.
// Every emoji is drawn as its Twemoji SVG picture (/twemoji/<code>.svg: kept on our server, cached by the browser for a
// year, so each one is downloaded once). The Twemoji colour font (app.css) is only the stand-in: in text boxes, where
// a picture can't go, and for the moment before a picture is put in, so nothing jumps or shows the computer's emoji.
// Kept cheap: only the parts of the page that changed and have an emoji are looked at, once a frame; pictures decode
// off the main thread and load when they come on screen.
import twemoji from '/vendor/twemoji/twemoji.esm.js';
import { h, esc } from './util.js';

// ---------------------------------------------------------------- Twemoji rendering

/** Twemoji file name for an emoji (Twemoji drops FE0F unless the sequence has a ZWJ). */
export function emojiCode(unicode) {
  return twemoji.convert.toCodePoint(unicode.includes('‍') ? unicode : unicode.replace(/️/g, ''));
}
export const emojiUrl = (unicode) => `/twemoji/${emojiCode(unicode)}.svg`;
/** always a picture (for emoji drawn at a percentage of their box, like the streak pet) */
export const emojiPic = (unicode, cls = 'emoji') => `<img class="${cls}" src="${emojiUrl(unicode)}" alt="${esc(unicode)}" draggable="false" loading="lazy" decoding="async">`;
/** an emoji in the UI: its Twemoji picture */
export const emojiImg = (unicode, cls = 'emoji') => emojiPic(unicode, cls);

// emoji in a message: each in a span, so it can be drawn a bit bigger than the text (and huge when it is all there is)
const EMOJI_RUN = /(?:\p{RI}\p{RI}|(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)\p{EMod}?[\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{EMod}?)*)\uFE0F?/gu;
export const wrapEmoji = (html) => html.replace(EMOJI_RUN, (m) => `<span class="ej">${m}</span>`);

// Safety: a picture that failed to load is never made again (FAILED: it stays a letter, drawn by the emoji font).
// Before, a missing picture went back to text, the watcher below saw "new emoji" and made the picture again, which
// failed again: a loop every frame for every such emoji, so one message of a few hundred of them froze the page.
// And at most BUDGET pictures are made per frame: the rest come on the next frames, so a flood never blocks the page.
const FAILED = new Set();
const BUDGET = 150;
let made = 0, spent = false;
const PARSE_OPTS = {
  // (every emoji a picture; ©, ® and ™ stay letters)
  callback: (icon) => {
    if (/^(a9|ae|2122)$/.test(icon) || FAILED.has(icon)) return false;
    if (made >= BUDGET) { spent = true; return false; }
    made++;
    return `/twemoji/${icon}.svg`;
  },
  className: 'emoji',
  attributes: () => ({ draggable: 'false', loading: 'lazy', decoding: 'async' }),
};
function parse(node) {
  try { twemoji.parse(node, PARSE_OPTS); } catch {}
}

// Swap the emoji the font can't draw for their Twemoji picture, including content rendered later: gathered and done
// once a frame, and only where there is an emoji at all.
const ANY_EMOJI = /\p{Extended_Pictographic}/u;
const pending = new Set();
let queued = false;
function flush() {
  queued = false;
  made = 0;
  spent = false;
  const again = [];
  for (const el of pending) {
    if (!el.isConnected || !ANY_EMOJI.test(el.textContent)) continue;
    if (spent) { again.push(el); continue; }
    parse(el);
    if (spent) again.push(el); // (this one had more than this frame's budget: its rest next frame)
  }
  pending.clear();
  for (const el of again) later(el);
}
function later(el) {
  pending.add(el);
  if (!queued) { queued = true; requestAnimationFrame(flush); }
}
function startRendering() {
  later(document.body);
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'characterData') {
        if (m.target.parentElement) later(m.target.parentElement);
      } else {
        for (const n of m.addedNodes) {
          if (n.nodeType === 1 && n.tagName !== 'IMG') later(n);
          else if (n.nodeType === 3 && n.parentElement) later(n.parentElement);
        }
      }
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
if (document.body) startRendering();
else document.addEventListener('DOMContentLoaded', startRendering);
// a missing image falls back to the plain character, and that emoji is never made a picture again (see FAILED)
document.addEventListener('error', (e) => {
  const img = e.target;
  if (img.tagName !== 'IMG' || !img.classList.contains('emoji')) return;
  const code = /\/twemoji\/([0-9a-f-]+)\.svg/.exec(img.getAttribute('src') || '')?.[1];
  if (code) FAILED.add(code);
  img.replaceWith(document.createTextNode(img.alt));
}, true);

// ---------------------------------------------------------------- whole-emoji Backspace / Delete
// An emoji can be several code points (❤️ = heart + FE0F, 👍🏽 = thumb + skin tone, 👨‍👩‍👧 = ZWJ
// sequence), and the browser deletes them one piece at a time. Delete the whole grapheme instead.
const segmenter = 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const EMOJI_PART = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;

function graphemeAround(text, pos, backwards) {
  // look at a small window around the caret; emoji sequences are at most ~35 code units
  const from = Math.max(0, pos - 40);
  const to = Math.min(text.length, pos + 40);
  for (const { segment, index } of segmenter.segment(text.slice(from, to))) {
    const start = from + index;
    const end = start + segment.length;
    if (backwards ? end === pos : start === pos) return { start, end, segment };
  }
  return null;
}

document.addEventListener('keydown', (e) => {
  if (!segmenter || (e.key !== 'Backspace' && e.key !== 'Delete')) return;
  if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return; // Ctrl+Backspace etc. keep native word deletion
  const el = e.target;
  if (!(el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(text|search|)$/.test(el.type)))) return;
  if (el.selectionStart !== el.selectionEnd) return;
  const pos = el.selectionStart;
  const g = graphemeAround(el.value, pos, e.key === 'Backspace');
  if (!g || g.segment.length < 2 || !EMOJI_PART.test(g.segment)) return; // plain characters: let the browser handle it
  e.preventDefault();
  el.setSelectionRange(g.start, g.end);
  // execCommand keeps the undo history (Ctrl+Z) and fires the input event; fall back if unavailable
  if (!document.execCommand('delete')) {
    el.setRangeText('', g.start, g.end, 'end');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
}, true);

// ---------------------------------------------------------------- data & shortcodes

let data = null;
let loading = null;
const byShortcode = new Map();

/** [{ u: unicode, n: name, s: [shortcodes], g: group, k: keywords, t?: [skin tones] }] */
export function loadEmoji() {
  if (data) return Promise.resolve(data);
  loading ||= fetch('/api/emoji.json')
    .then((r) => r.json())
    .then((list) => {
      data = list;
      for (const e of list) for (const s of e.s) if (!byShortcode.has(s)) byShortcode.set(s, e);
      return data;
    })
    .catch(() => (loading = null, []));
  return loading;
}
loadEmoji();

export const emojiForShortcode = (code) => byShortcode.get(String(code).toLowerCase())?.u || null;
export function shortcodeFor(unicode) {
  const e = data?.find((x) => x.u === unicode || x.t?.includes(unicode));
  return e ? e.s[0] : null;
}

/** Best matches for a search: exact shortcode, shortcode prefix, then name/keywords. */
export function searchEmoji(q, limit = 60) {
  if (!data) return [];
  q = q.toLowerCase().replace(/^:|:$/g, '').trim();
  if (!q) return data.slice(0, limit);
  const scored = [];
  for (const e of data) {
    let score = 0;
    if (e.s.includes(q)) score = 100;
    else if (e.s.some((s) => s.startsWith(q))) score = 60;
    else if (e.s.some((s) => s.includes(q))) score = 40;
    else if (e.n.toLowerCase().includes(q)) score = 30;
    else if (e.k.includes(q)) score = 10;
    if (score) scored.push([score, e]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map((x) => x[1]);
}

/** Turn :shortcodes: into emoji (skips `code` spans and blocks, and a server's custom emoji <:name:file>). */
export function replaceShortcodes(text) {
  if (!data || !text.includes(':')) return text;
  return text
    .split(/(```[\s\S]*?```|`[^`\n]*`|<:[a-z0-9_]{2,32}:[^>\s]+>)/i)
    .map((part, i) => (i % 2 ? part : part.replace(/:([a-z0-9_+\-]{2,40}):/gi, (all, code) => emojiForShortcode(code) || all)))
    .join('');
}

// ---------------------------------------------------------------- composer autocomplete

/**
 * Discord-style ":sm" suggestions for a textarea. Returns { handleKey(e) } — call it first in
 * the textarea's keydown handler; it returns true when it consumed the key.
 */
// Also completes @mentions when `people` is given: a function returning the people who can be mentioned here,
// as [{ username, name, html }] (html = their picture). Typing "@" lists them; more letters narrow it down.
// And #channels when `channels` is given: a function returning [{ name, html }] (html = the channel's icon).
// And a server's own emoji when `emojis` is given: a function returning [{ name, url }]; they come first.
export function attachAutocomplete(input, anchor, { people = null, peopleTitle = 'MEMBERS', channels = null, channelsTitle = 'CHANNELS', emojis = null, commands = null, commandHTML = null, onCommand = null } = {}) {
  let box = null;
  let items = [];
  let sel = 0;
  let range = null; // [start, end] of the ":partial" or "@partial" being completed
  let mode = 'emoji';
  // (not a person: "@2324" in a message opens the @ Orbit, the animation hidden in Settings -> Credits)
  const ORBIT = { username: '2324', name: '2324', html: '<span class="ac-orbit">@</span>', roleLabel: '' };
  const searchPeople = (q, only = null) => { // (only: 'user' or 'role')
    q = q.toLowerCase();
    const list = [...people(only === 'role'), ...(only || !q ? [] : [ORBIT])].filter((p) => !only || !!p.role === (only === 'role')).map((p) => ({ ...p, _n: p.name.toLowerCase() }));
    const rank = (p) => { const u = p.username.toLowerCase(); return u.startsWith(q) || p._n.startsWith(q) ? 0 : u.includes(q) || p._n.includes(q) ? 1 : 2; };
    return list.filter((p) => rank(p) < 2).sort((a, b) => rank(a) - rank(b) || a._n.localeCompare(b._n)).slice(0, 8).map((p) => ({ u: '@' + p.username, person: p }));
  };

  const close = () => {
    box?.remove();
    box = null;
    items = [];
  };
  const choose = (i) => {
    const e = items[i];
    if (!e || !range) return close();
    if (e.cmd) onCommand?.(e.cmd);
    const v = input.value;
    input.value = v.slice(0, range[0]) + e.u + ' ' + v.slice(range[1]);
    const pos = range[0] + e.u.length + 1;
    input.selectionStart = input.selectionEnd = pos;
    close();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  };
  const render = () => {
    if (!items.length) return close();
    if (!box) {
      box = h('<div class="emoji-ac" role="listbox"></div>');
      box.addEventListener('mousedown', (e) => {
        const row = e.target.closest('[data-i]');
        if (row) { e.preventDefault(); choose(+row.dataset.i); }
      });
      anchor.append(box);
    }
    box.innerHTML = mode === 'commands'
      ? `<div class="emoji-ac-title">COMMANDS</div>` + items.map((e, i) => `<div class="emoji-ac-row ac-command ${i === sel ? 'sel' : ''}" data-i="${i}">${commandHTML(e.cmd)}</div>`).join('')
      : mode === 'channels'
      ? `<div class="emoji-ac-title">${esc(channelsTitle)}</div>` + items.map((e, i) => `<div class="emoji-ac-row ac-channel ${i === sel ? 'sel' : ''}" data-i="${i}" data-nt>${e.channel.html}<span>${esc(e.channel.name)}</span></div>`).join('')
      : mode === 'people'
      ? `<div class="emoji-ac-title">${esc(peopleTitle)}</div>` + items.map((e, i) => `<div class="emoji-ac-row ac-person ${i === sel ? 'sel' : ''}" data-i="${i}" data-nt>${e.person.html}<span>${esc(e.person.name)}</span><small>${esc(e.person.role ? e.person.roleLabel || 'Role' : e.person.username)}</small></div>`).join('')
      : `<div class="emoji-ac-title">EMOJI</div>` + items.map((e, i) => `<div class="emoji-ac-row ${i === sel ? 'sel' : ''}" data-i="${i}">${e.custom ? `<img class="emoji" src="${esc(e.custom)}" alt="">` : emojiImg(e.u)}<span>:${esc(e.s[0])}:</span></div>`).join('');
  };

  input.addEventListener('input', () => {
    const pos = input.selectionStart;
    const before = input.value.slice(0, pos);
    // a completed :code: turns into the emoji right away
    const done = before.match(/(^|\s):([a-z0-9_+\-]{2,40}):$/i);
    if (done && emojiForShortcode(done[2])) {
      const start = pos - done[2].length - 2;
      const u = emojiForShortcode(done[2]);
      input.value = input.value.slice(0, start) + u + input.value.slice(pos);
      input.selectionStart = input.selectionEnd = start + u.length;
      close();
      return;
    }
    // "/" or "/partial" at the very start: the slash commands of the bots in this server
    const slash = commands && before.match(/^\/([\p{L}\p{N}_-]{0,32})$/u);
    if (slash) {
      const q = slash[1].toLowerCase();
      const list = commands().filter((x) => x.name.startsWith(q) || (q.length > 1 && x.name.includes(q)));
      if (list.length) {
        mode = 'commands';
        range = [0, pos];
        items = list.sort((a, b) => b.name.startsWith(q) - a.name.startsWith(q)).slice(0, 25).map((x) => ({ u: '/' + x.name, cmd: x }));
        sel = 0;
        return render();
      }
    }
    // typing a command's options: when the next one is a member, a channel or a role, its list opens by itself (no
    // need to type @ or #)
    const want = commands && optionAt(before);
    if (want && (want.type === 'user' || want.type === 'role') && people) {
      mode = 'people';
      range = [pos - want.word.length, pos];
      items = searchPeople(want.word.replace(/^@/, ''), want.type);
      sel = want.optional && !want.word ? -1 : 0; // (optional and nothing typed yet: Enter sends the command as it is)
      return render();
    }
    if (want && want.type === 'channel' && channels) {
      const q = want.word.replace(/^#/, '').toLowerCase();
      mode = 'channels';
      range = [pos - want.word.length, pos];
      items = channels().filter((c) => !c.hint && c.type !== 'voice' && c.name.toLowerCase().includes(q)) // (a command's channel: no voice channels or app pages)
        .sort((a, b) => (b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)))
        .slice(0, 8).map((c) => ({ u: '#' + c.name, channel: c }));
      sel = want.optional && !want.word ? -1 : 0;
      return render();
    }
    // "@" or "@partial" right before the cursor: people who can be mentioned here
    const at = people && before.match(/(^|\s)@([a-zA-Z0-9_.]{0,32})$/);
    if (at) {
      mode = 'people';
      range = [pos - at[2].length - 1, pos];
      items = searchPeople(at[2]);
      sel = 0;
      return render();
    }
    // "#" or "#partial": channels of this server
    const hash = channels && before.match(/(^|\s)#([^\s#]{0,50})$/);
    if (hash) {
      const q = hash[2].toLowerCase();
      mode = 'channels';
      range = [pos - hash[2].length - 1, pos];
      items = channels().filter((c) => c.name.toLowerCase().includes(q))
        .sort((a, b) => (b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)))
        .slice(0, 8).map((c) => ({ u: '#' + c.name, channel: c }));
      sel = 0;
      return render();
    }
    const m = before.match(/(^|\s):([a-z0-9_+\-]{2,40})$/i);
    if (!m || !data) return close();
    mode = 'emoji';
    range = [pos - m[2].length - 1, pos];
    // the server's own emoji first (they stay as :name: in the box and become the picture when the message is sent)
    const q = m[2].toLowerCase();
    const own = (emojis?.() || []).filter((e) => e.name.includes(q)).sort((a, b) => b.name.startsWith(q) - a.name.startsWith(q)).slice(0, 6).map((e) => ({ u: `:${e.name}:`, s: [e.name], custom: e.url }));
    items = [...own, ...searchEmoji(m[2], 10 - Math.min(own.length, 5))];
    sel = 0;
    render();
  });
  input.addEventListener('blur', () => setTimeout(close, 150));
  // "/ban @ali 1h" with the cursor at the end: which option is being typed now ({ type, word }), or null. The words
  // before it are matched to the options in order; an optional one is skipped when the word doesn't look like it.
  // (an optional one opens its list too; it closes by itself when what's typed doesn't match anything)
  function optionAt(before) {
    const m = before.match(/^\/([\p{L}\p{N}_-]{1,32})\s+([^]*)$/u);
    const cmd = m && commands().find((x) => x.name === m[1].toLowerCase());
    if (!cmd?.opts?.length) return null;
    const words = m[2].split(/\s+/);
    const word = words.pop();
    const looks = (type, w) => (type === 'user' || type === 'role' ? /^(@|<@)/.test(w) : type === 'channel' ? /^(#|<#)/.test(w) : type === 'number' ? /^-?\d+([.,]\d+)?$/.test(w) : type === 'duration' ? /^\d+\s*[a-zçğıöşü]+$/i.test(w) : true);
    let i = 0;
    for (const w of words) {
      while (i < cmd.opts.length && !cmd.opts[i].required && !looks(cmd.opts[i].type, w)) i++;
      if (i >= cmd.opts.length || cmd.opts[i].type === 'text') return null;
      i++;
    }
    for (; i < cmd.opts.length; i++) {
      const o = cmd.opts[i];
      if (o.type === 'text') return null;
      if (['user', 'role', 'channel'].includes(o.type)) return { type: o.type, word, optional: !o.required };
      if (o.required || (word && looks(o.type, word))) return null;
    }
    return null;
  }

  return {
    handleKey(e) {
      if (!box || !items.length) return false;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        sel = sel < 0 ? (e.key === 'ArrowDown' ? 0 : items.length - 1) : (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        render();
      } else if (e.key === 'Enter' && sel < 0) { close(); return false; } // (nothing picked: the message is sent)
      else if (e.key === 'Enter' || e.key === 'Tab') choose(Math.max(0, sel));
      else if (e.key === 'Escape') close();
      else return false;
      e.preventDefault();
      e.stopPropagation();
      return true;
    },
    close,
  };
}
