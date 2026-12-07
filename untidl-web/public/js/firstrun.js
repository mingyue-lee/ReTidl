// The first minute of a new account: a few full-screen steps before the welcome tour (onboarding.js).
//   hello → your picture and name → what you're into → servers to join (picked by what you're into) → add friends →
//   your private messages (end-to-end encryption: the chat PIN, e2ee.js) → done (then the tour)
// It opens once per account (on each device until it is finished or skipped there), for accounts made in the last
// 3 days. Other pop-ups wait for it like for the tour (tourgate.js).
import { S, uname } from './state.js';
import { req } from './net.js';
import { $, esc, toast, lsGet, lsSet, avatar, pickFile, readImage, copy } from './util.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { registerLayer } from './ui.js';
import { tourStarted, tourEnded } from './tourgate.js';

const doneKey = () => 'accord.firstrun.' + S.me?.id;
const INTERESTS = [
  ['gaming', '🎮', 'Gaming', ['game', 'gaming', 'oyun', '游戏', 'ゲーム', '게임', 'juego', 'игр', 'minecraft', 'valorant', 'fortnite', 'roblox']],
  ['music', '🎵', 'Music', ['music', 'müzik', '音乐', '音楽', '음악', 'música', 'музык', 'song', 'rap']],
  ['art', '🎨', 'Art', ['art', 'sanat', 'çizim', 'draw', '画', '美术', 'アート', '그림', 'arte', 'искус']],
  ['anime', '🌸', 'Anime', ['anime', 'manga', '动漫', 'アニメ', '애니']],
  ['study', '📚', 'Study', ['study', 'school', 'ders', 'okul', 'homework', '学习', '作业', '勉強', '공부', 'estudi', 'учеб']],
  ['tech', '💻', 'Tech & coding', ['tech', 'code', 'coding', 'program', 'yazılım', '编程', '技术', 'プログラ', '코딩', 'código', 'код']],
  ['memes', '😂', 'Memes', ['meme', 'caps', 'funny', '表情包', 'ミーム', '밈', 'мем']],
  ['movies', '🎬', 'Movies & TV', ['movie', 'film', 'dizi', 'series', '电影', '映画', '영화', 'película', 'фильм']],
  ['sports', '⚽', 'Sports', ['sport', 'spor', 'football', 'futbol', '足球', 'スポーツ', '스포츠', 'deporte', 'спорт']],
  ['chat', '💬', 'Just chatting', ['chat', 'sohbet', 'community', 'topluluk', '聊天', '社区', 'チャット', '수다', 'charla', 'общен']],
];

/** a new account: this, then the tour; anyone else: straight to the tour (which decides for itself) */
export function maybeFirstRun() {
  const tour = () => import('./onboarding.js').then((m) => m.maybeStartTour());
  if (!S.me || lsGet(doneKey(), false) || Date.now() - (S.me.createdAt || 0) > 3 * 86400e3) return tour();
  openFirstRun();
}

export function openFirstRun() {
  tourStarted(); // (pop-ups wait: tourgate.js)
  const picked = new Set(lsGet('accord.interests', []));
  let at = 0;
  let suggestions = null;
  const STEPS = ['hello', 'profile', 'interests', 'servers', 'friends', 'private', 'done'];

  const el = document.createElement('div');
  el.className = 'layer fr-layer';
  el.innerHTML = `<div class="fr-bg"><span></span><span></span><span></span></div>
    <div class="fr-card"><div class="fr-dots"></div><div class="fr-page"></div><div class="fr-foot"></div></div>`;
  document.getElementById('layers').append(el);
  let unreg = () => {};
  const finish = (thenTour = true) => {
    lsSet(doneKey(), true);
    unreg();
    el.classList.add('closing');
    setTimeout(() => el.remove(), 250);
    if (thenTour && !lsGet('accord.tour.' + S.me.id, false)) import('./onboarding.js').then((m) => m.startTour());
    else tourEnded();
  };
  unreg = registerLayer({ close: () => finish() });

  const me = () => S.me;
  async function loadSuggestions() {
    const r = await req('discover:list', { q: '' });
    const list = r.servers || [];
    const words = INTERESTS.filter(([k]) => picked.has(k)).flatMap(([, , , w]) => w);
    const score = (s) => { const txt = `${s.name} ${s.description}`.toLowerCase(); return words.filter((w) => txt.includes(w.toLowerCase())).length; };
    suggestions = list.map((s) => ({ ...s, score: score(s) }))
      .sort((a, b) => (b.official - a.official) || (b.score - a.score) || (b.members - a.members)).slice(0, 8);
    if (STEPS[at] === 'servers') draw();
  }

  const pages = {
    hello: () => `<div class="fr-hero"><div class="fr-wave">👋</div>
      <h1>${esc(t('Welcome to ReTidl, {name}!', { name: uname(me()) }))}</h1>
      <p>${esc(t("Let's get you set up. It takes about a minute, and you can change everything later."))}</p>
      <ul class="fr-perks"><li>${icon('lock', 18)} ${esc(t('Your private messages are end-to-end encrypted'))}</li><li>${icon('heart', 18)} ${esc(t('Free forever, no ads'))}</li><li>${icon('friends', 18)} ${esc(t('Servers, voice, clips and stories in one place'))}</li></ul></div>`,
    profile: () => `<h2>${esc(t('How should people see you?'))}</h2><p class="fr-sub">${esc(t('Add a picture and the name shown in chats.'))}</p>
      <div class="fr-profile"><button type="button" class="fr-avatar" data-fr="avatar">${avatar(me(), 112, { frame: false })}<span>${icon('image', 18)}</span></button>
      <label class="fr-field"><span>${esc(t('Display Name'))}</span><input class="input" maxlength="32" data-fr="name" value="${esc(me().displayName || '')}" placeholder="${esc(me().username)}"></label>
      <p class="fr-hint">${esc(t('Your username is @{u}. Friends add you with it.', { u: me().username }))}</p></div>`,
    interests: () => `<h2>${esc(t("What are you into?"))}</h2><p class="fr-sub">${esc(t('Pick a few. We use them to suggest servers.'))}</p>
      <div class="fr-chips">${INTERESTS.map(([k, e, label]) => `<button type="button" class="fr-chip ${picked.has(k) ? 'on' : ''}" data-int="${k}"><span>${e}</span>${esc(t(label))}</button>`).join('')}</div>`,
    servers: () => `<h2>${esc(t('Join some servers'))}</h2><p class="fr-sub">${esc(t('Servers are communities with text and voice channels. Here are some picked for you.'))}</p>
      <div class="fr-servers">${!suggestions ? `<div class="fr-loading">${esc(t('Loading…'))}</div>` : suggestions.length ? suggestions.map((s) => `<div class="fr-srv" data-sid="${esc(s.id)}">
        <div class="fr-srv-ic">${s.icon ? `<img src="${esc(s.icon)}" alt="">` : esc(s.name.slice(0, 2))}</div>
        <div class="fr-srv-txt"><b data-nt>${esc(s.name)}${s.official ? ` <span class="fr-off">${icon('check', 12)}</span>` : ''}</b><small data-nt>${esc(s.description || t('{n} members', { n: s.members }))}</small></div>
        ${s.joined || S.servers[s.id] ? `<span class="fr-joined">${icon('check', 14)} ${esc(t('Joined'))}</span>` : `<button type="button" class="btn btn-brand btn-sm" data-join="${esc(s.id)}">${esc(t('Join'))}</button>`}
      </div>`).join('') : `<div class="fr-loading">${esc(t('There are no public servers yet.'))}</div>`}</div>`,
    friends: () => `<h2>${esc(t('Add your friends'))}</h2><p class="fr-sub">${esc(t('Type their username to send a friend request.'))}</p>
      <form class="fr-add" data-fr="add"><input class="input" maxlength="40" name="u" placeholder="${esc(t('Username'))}" autocomplete="off"><button class="btn btn-brand">${esc(t('Send Request'))}</button></form>
      <div class="fr-sent"></div>
      <div class="fr-share"><div><small>${esc(t('Or share yours'))}</small><b>@${esc(me().username)}</b></div><button type="button" class="btn btn-grey btn-sm" data-fr="copy">${icon('copy', 14)} ${esc(t('Copy'))}</button></div>`,
    private: () => `<div class="fr-lockart">${icon('lock', 44)}</div><h2>${esc(t('Your private messages stay private'))}</h2>
      <p class="fr-sub">${esc(t('DMs and group DMs on ReTidl are end-to-end encrypted: they are locked on your device and only the people in the chat can read them. Not even ReTidl can.'))}</p>
      <div class="fr-pin">${S.e2ee?.ready ? `<span class="fr-joined">${icon('check', 14)} ${esc(t('Your chat PIN is set'))}</span>` : `<p>${esc(t('Make a chat PIN so your messages also open on your other devices.'))}</p><button type="button" class="btn btn-brand" data-fr="pin">${icon('lock', 16)} ${esc(t('Create chat PIN'))}</button>`}</div>`,
    done: () => `<div class="fr-hero"><div class="fr-wave">🎉</div><h1>${esc(t("You're all set!"))}</h1>
      <p>${esc(t('Want a quick tour of where everything is?'))}</p></div>`,
  };

  function draw(dir = 0) {
    const step = STEPS[at];
    $('.fr-dots', el).innerHTML = STEPS.map((_, i) => `<span class="${i === at ? 'on' : i < at ? 'done' : ''}"></span>`).join('');
    const page = $('.fr-page', el);
    page.innerHTML = pages[step]();
    page.classList.remove('fr-in-r', 'fr-in-l');
    void page.offsetWidth;
    if (dir) page.classList.add(dir > 0 ? 'fr-in-r' : 'fr-in-l');
    const foot = $('.fr-foot', el);
    foot.innerHTML = step === 'hello' ? `<button type="button" class="btn-link" data-fr="skip">${esc(t('Skip setup'))}</button><span class="grow"></span><button type="button" class="btn btn-brand btn-lg" data-fr="next">${esc(t("Let's go"))} ${icon('chevronRight', 18)}</button>`
      : step === 'done' ? `<button type="button" class="btn-link" data-fr="notour">${esc(t('Start chatting'))}</button><span class="grow"></span><button type="button" class="btn btn-brand btn-lg" data-fr="tour">${esc(t('Take the tour'))}</button>`
        : `<button type="button" class="btn-link" data-fr="back">${esc(t('Back'))}</button><span class="grow"></span><button type="button" class="btn-link" data-fr="next-skip">${esc(t('Skip'))}</button><button type="button" class="btn btn-brand" data-fr="next">${esc(t('Next'))}</button>`;
    if (step === 'servers' && !suggestions) loadSuggestions();
    $('[data-fr=name], [data-fr=add] input', el)?.focus();
  }
  const go = async (dir) => {
    if (dir > 0 && STEPS[at] === 'profile') {
      const name = $('[data-fr=name]', el).value.trim();
      if (name !== (me().displayName || '')) {
        const r = await req('user:update', { displayName: name });
        if (r.error) return toast(t(r.error), 'error');
      }
    }
    if (STEPS[at] === 'interests') { lsSet('accord.interests', [...picked]); suggestions = null; }
    at = Math.max(0, Math.min(STEPS.length - 1, at + dir));
    draw(dir);
  };

  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const inp = e.target.u;
    const name = inp.value.trim().replace(/^@/, '');
    if (!name) return;
    const r = await req('friend:request', { username: name });
    if (r.error) return toast(t(r.error), 'error');
    inp.value = '';
    $('.fr-sent', el).insertAdjacentHTML('beforeend', `<span class="fr-joined">${icon('check', 14)} ${esc(t('Request sent to @{u}', { u: name }))}</span>`);
  });
  el.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-fr]')?.dataset.fr;
    const chip = e.target.closest('[data-int]');
    if (chip) { picked.has(chip.dataset.int) ? picked.delete(chip.dataset.int) : picked.add(chip.dataset.int); chip.classList.toggle('on'); return; }
    const join = e.target.closest('[data-join]');
    if (join) {
      join.disabled = true;
      const r = await req('discover:join', { serverId: join.dataset.join });
      if (r.error) { join.disabled = false; return toast(t(r.error), 'error'); }
      join.outerHTML = `<span class="fr-joined">${icon('check', 14)} ${esc(t('Joined'))}</span>`;
      return;
    }
    if (a === 'next') return go(1);
    if (a === 'next-skip') return go(1);
    if (a === 'back') return go(-1);
    if (a === 'skip') return finish();
    if (a === 'tour') return finish(true);
    if (a === 'notour') return finish(false);
    if (a === 'copy') { copy('@' + me().username); return toast(t('Copied')); }
    if (a === 'pin') {
      const m = await import('./e2ee.js');
      if (await m.setupPin()) draw();
      return;
    }
    if (a === 'avatar') {
      const [file] = await pickFile('image/*', false, { aspect: 1, round: true, title: 'Crop Avatar' });
      if (!file) return;
      try {
        const url = (await readImage(file, 512, { square: true, keepGifUnder: 2e6, gifSquare: true })).url;
        const r = await req('user:update', { avatar: url });
        if (r.error) return toast(t(r.error), 'error');
        setTimeout(draw, 300);
      } catch { toast(t('Could not read that image'), 'error'); }
    }
  });
  draw();
}
