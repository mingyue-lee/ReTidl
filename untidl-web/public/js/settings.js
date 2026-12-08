// Full-screen User Settings.
import { S, uname } from './state.js';
import { plainEmoji, customTokens, emo } from './markdown.js';
import { req } from './net.js';
import { rtc, micLevel } from './rtc.js';
import { FRAME_NAMES, $, $$, h, esc, avatar, readImage, pickFile, toast, prefs, savePrefs, lsSet, sfx, copy, FRAMES, PREMIUM_FRAMES } from './util.js';
import { icon } from './icons.js';
import { confirmModal, modal, emojiPicker } from './ui.js';
import { previewHTML, customStatusModal, slotsBarHTML, useSlot } from './profile.js';
import { logout, refresh } from './app.js';
import { syncOverlay, overlayText } from './voiceui.js';
import * as KB from './keybinds.js';
import { getBind, display } from './keybinds.js';
import { SOCIALS, socialLogo, socialShown } from './socials.js';
import { t, LANG, LANGS, LOCALE, COUNTRY, detectLang } from './i18n.js';
import * as TH from './theme.js';
import { ticketsPage } from './support.js';
import { canDetect, detectOn, detectedGame, customGames, addCustomGame, removeCustomGame, checkActivityNow } from './activity.js';

const native = window.accordNative;
const COLORS = ['#5865f2', '#757e8a', '#3ba55c', '#faa61a', '#ed4245', '#eb459e', '#9b59b6', '#1abc9c'];

const SECTIONS = [
  ['User Settings', [['account', 'My Account'], ['profile', 'Profiles'], ['privacy', 'Privacy'], ['devices', 'Devices'], ['tickets', 'Reports & Tickets'], ['help', 'Help']]],
  ['App Settings', [['themes', 'Themes'], ['voice', 'Voice & Video'], ['overlay', 'Game Overlay'], ['activity', 'Game Activity'], ['notifications', 'Notifications'], ['keybinds', 'Keybinds'], ['language', 'Language'], ['advanced', 'Advanced'], ['credits', 'Credits']]],
  ['Developers', [['developer', 'Developer Portal']]],
];

// ---- Privacy: who can follow you, who can see your profile and clips, who can write to you (and call you).
// The server keeps to it (server/index.js privacyOf).
function privacyPage(page) {
  const p = { follow: 'everyone', profile: 'everyone', dm: 'everyone', ...(S.me.privacy || {}) };
  const GROUPS = [
    ['follow', 'Who can follow me', 'Followers see your clips in their Following tab.', [
      ['everyone', 'Everyone', 'Anyone can follow you.', 'friends'], ['friends', 'Friends only', 'Only your friends can follow you.', 'person'], ['nobody', 'Nobody', 'Nobody new can follow you.', 'block']]],
    ['profile', 'Who can see my profile and my clips', 'Your bio, banner, collections, socials and songs, and your clips. Your name, picture and status still show in chats and servers.', [
      ['everyone', 'Everyone', 'Like now: anyone can see them.', 'eye'], ['followers', 'Friends and followers', 'Only your friends and the people who follow you.', 'friends'], ['friends', 'Friends only', 'Only your friends.', 'lock']]],
    ['dm', 'Who can message me', 'Direct messages and direct calls. People already in a group with you can still write there.', [
      ['everyone', 'Everyone', 'Anyone can message and call you.', 'chat'], ['servers', 'Friends and people in my servers', 'Your friends, and people who are in a server with you.', 'hash'], ['friends', 'Friends only', 'Only your friends.', 'lock']]],
  ];
  // end-to-end encryption (e2ee.js): where this account and device are, and the chat PIN
  const st = S.e2ee?.state || 'none';
  const e2eCard = `<div class="e2-card ${st === 'ready' ? 'on' : ''}"><div class="e2-card-ic">${icon('lock', 26)}</div><div class="grow"><h3>${t('End-to-end encryption')}</h3>
      <p class="field-hint">${t('Your DMs and group DMs are locked on your device. Only the people in the chat can read them, not even ReTidl.')}</p>
      <div class="e2-state">${t(st === 'ready' ? 'On for this device' : st === 'locked' ? 'On, but locked on this device: enter your chat PIN' : 'Off: create a chat PIN to turn it on')}</div>
      <div class="row-gap">${st === 'none' ? `<button class="btn btn-brand btn-sm" data-e2="setup">${t('Turn on encryption')}</button>` : st === 'locked' ? `<button class="btn btn-brand btn-sm" data-e2="unlock">${t('Unlock')}</button>` : `<button class="btn btn-grey btn-sm" data-e2="pin">${t('Change chat PIN')}</button><button class="btn btn-grey btn-sm" data-e2="lock">${t('Lock on this device')}</button>`}</div></div></div>`;
  page.innerHTML = `<h2>${t('Privacy')}</h2>
    ${e2eCard}<div class="settings-divider"></div>
    ${GROUPS.map(([key, title, desc, opts]) => `<h3>${t(title)}</h3><p class="field-hint">${t(desc)}</p>
      <div class="pv-opts">${opts.map(([v, label, hint, ic]) => `<label class="pv-opt ${p[key] === v ? 'on' : ''}"><input type="radio" name="pv-${key}" value="${v}" ${p[key] === v ? 'checked' : ''}><span class="pv-ic">${icon(ic, 20)}</span><span class="pv-text"><b>${t(label)}</b><small>${t(hint)}</small></span></label>`).join('')}</div>`).join('<div class="settings-divider"></div>')}
    <div class="settings-divider"></div>
    <h3>${t('Clip downloads')}</h3>
    <label class="toggle-row"><div><div class="tr-label">${t('Disallow downloading my clips')}</div><div class="tr-desc">${t('Turn on so nobody can download any of your clips. When off, people can download them with a moving ReTidl watermark that has your name, and you can still disallow it for a single clip while posting.')}</div></div><input type="checkbox" data-clip-dl ${S.me.noClipDownloads ? 'checked' : ''}><span class="switch"></span></label>
    <div class="settings-divider"></div>
    <p class="field-hint">${t('Staff can always see accounts and write to you, for moderation and support. Blocking someone still stops them completely.')}</p>`;
  page.onclick = async (e) => {
    const a = e.target.closest('[data-e2]')?.dataset.e2;
    if (!a) return;
    const m = await import('./e2ee.js');
    if (a === 'setup') await m.setupPin();
    if (a === 'unlock') await m.unlock();
    if (a === 'pin') return m.changePin();
    if (a === 'lock') await m.lockThisDevice();
    privacyPage(page);
  };
  page.onchange = async (e) => {
    const dl = e.target.closest('[data-clip-dl]');
    if (dl) {
      const x = await req('user:update', { clipDownloads: !dl.checked });
      if (x.error) { dl.checked = !dl.checked; return toast(t(x.error), 'error'); }
      S.me.noClipDownloads = dl.checked;
      return toast(t('Saved'));
    }
    const r = e.target.closest('input[type=radio][name^="pv-"]');
    if (!r) return;
    const key = r.name.slice(3);
    const before = p[key];
    p[key] = r.value;
    $$(`input[name="pv-${key}"]`, page).forEach((x) => x.closest('.pv-opt').classList.toggle('on', x.checked));
    const x = await req('user:update', { privacy: { [key]: r.value } });
    if (x.error) {
      p[key] = before;
      $$(`input[name="pv-${key}"]`, page).forEach((y) => { y.checked = y.value === before; y.closest('.pv-opt').classList.toggle('on', y.checked); });
      return toast(t(x.error), 'error');
    }
    S.me.privacy = { ...p };
    toast(t('Saved'));
  };
}

let layer = null;
let section = 'account';
let cleanup = [];

export function openSettings(sec) {
  section = sec || 'account';
  // phones: show the section list first unless a specific page was requested
  const openPage = () => layer?.classList.toggle('page-open', !!sec);
  if (layer) {
    openPage();
    return render();
  }
  layer = h(`<div class="layer settings-layer"><div class="settings">
    <nav class="settings-nav"><button class="settings-nav-back" data-close>${icon('arrowOut', 20)} <span>Back</span></button><div class="settings-nav-inner"></div></nav>
    <div class="settings-content"><button class="settings-back" data-settings-back>${icon('arrowOut', 20)} Settings</button><div class="settings-page"></div>
      <div class="settings-close"><button data-close aria-label="Close">${icon('close', 18)}</button><span>ESC</span></div>
    </div></div></div>`);
  $('#layers').append(layer);
  openPage();
  layer.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) closeSettings();
    const s = e.target.closest('[data-sec]');
    if (s?.dataset.sec === 'admin') return import('./admin.js').then((m) => m.openAdmin());
    if (s?.dataset.sec === 'help') return import('./help.js').then((m) => m.openHelp());
    if (s) { section = s.dataset.sec; layer.classList.add('page-open'); render(); }
    if (e.target.closest('[data-settings-back]')) layer.classList.remove('page-open');
    if (e.target.closest('[data-logout]')) confirmModal({ title: 'Log Out', body: 'Are you sure you want to logout?', submit: 'Log Out', danger: true }).then((ok) => ok && logout());
  });
  document.addEventListener('keydown', escClose, true);
  render();
}

function escClose(e) {
  if (e.key === 'Escape' && layer && !$('.modal-layer') && !$('.ctx-menu') && !$('.popout')) {
    e.stopPropagation();
    closeSettings();
  }
}

export function closeSettings() {
  cleanup.forEach((f) => f());
  cleanup = [];
  const l = layer;
  layer = null;
  if (l) {
    l.classList.add('closing');
    setTimeout(() => l.remove(), 160);
  }
  document.removeEventListener('keydown', escClose, true);
}

/** how long a bio can be: 190, more with a supporter tier */
const bioMax = () => S.me?.sub?.perks?.bio || 190;

function render() {
  cleanup.forEach((f) => f());
  cleanup = [];
  // (the supporter tiers have their own page on Home now: "Tide" in the sidebar)
  const sections = [...SECTIONS, ...(S.me?.ambassador ? [['Ambassador', [['ambassador', 'Ambassador Panel']]]] : []), ...(S.me?.staff ? [['Staff', [['admin', 'Admin Panel']]]] : [])];
  const badge = { tickets: S.me?.ticketsUnread, admin: S.me?.staffUnread };
  $('.settings-nav-inner', layer).innerHTML = sections.map(([title, items]) => `<h4>${title}</h4>${items.map(([id, label]) => `<div class="sn-item ${id === section ? 'active' : ''}" data-sec="${id}">${label}${badge[id] ? `<span class="sn-badge">${badge[id]}</span>` : ''}${id === 'admin' ? icon('arrowOut', 14, 'sn-ext') : ''}</div>`).join('')}<div class="sn-sep"></div>`).join('') +
    `<div class="sn-item danger" data-logout>Log Out ${icon('logout', 16)}</div><div class="sn-version">ReTidl ${esc(S.version || '')}${native?.appVersion ? ` · ${t('Desktop app')} ${esc(native.appVersion)}` : window.accordMobile?.version ? ` · ${window.accordMobile.platform === 'ios' ? 'iOS' : 'Android'} ${esc(window.accordMobile.version)}` : ''}</div>
    <div class="sn-legal"><a href="/terms" target="_blank" rel="noopener">${t('Terms of Service')}</a> · <a href="/privacy" target="_blank" rel="noopener">${t('Privacy Policy')}</a> · <a href="/legal" target="_blank" rel="noopener">${t('Legal')}</a></div>`;
  const page = $('.settings-page', layer);
  page.onclick = page.oninput = page.onchange = null;
  ({ sub: (p) => import('./subs.js').then((m) => m.subPage(p, render)), account, profile, privacy: privacyPage, devices, tickets: ticketsPage, ambassador: (p) => import('./announcements.js').then((m) => m.adminCodesPage(p, true)), voice, overlay, activity: gameActivity, notifications, keybinds, language, advanced, credits, themes, developer: (p) => import('./bots.js').then((m) => m.devPortal(p)) })[section](page);
}

// ---------------------------------------------------------------- pages

function account(page) {
  const me = S.me;
  page.innerHTML = `<h2>My Account</h2>
    <div class="account-card" style="--banner:${esc(me.bannerColor || me.avatarColor)}">
      <div class="ac-banner"></div>
      <div class="ac-head"><button class="avatar-edit" data-act="quick-avatar" data-tip="Click to change avatar">${avatar(me, 80, { status: true })}<span class="avatar-edit-overlay">${icon('edit', 22)}</span></button><div class="ac-name">${esc(uname(me))}</div><button class="btn btn-brand btn-sm" data-go="profile">Edit User Profile</button></div>
      <div class="ac-fields">
        <div class="ac-field"><div><h5>Display Name</h5><span>${esc(me.displayName || "You haven't added a display name yet.")}</span></div><button class="btn btn-grey btn-sm" data-go="profile">Edit</button></div>
        <div class="ac-field"><div><h5>Username</h5><span data-username>${esc(me.username)}</span></div><button class="btn btn-grey btn-sm" data-act="username">${t('Edit')}</button></div>
        <div class="ac-field"><div><h5>Email</h5><span data-nt>${me.email ? esc(me.email) : `<i>${t("You haven't added an email yet.")}</i>`}</span></div><button class="btn btn-grey btn-sm" data-act="email">${me.email ? t('Edit') : t('Add')}</button></div>
        <div class="ac-field ac-birth"><div><h5>${t('Date of birth')}</h5><input class="input" type="date" value="${esc(me.birthDate || '')}" disabled aria-disabled="true">${me.birthDate ? '' : `<i>${t('Not set')}</i>`}<button class="btn-link ac-birth-req" data-act="birth-ticket">${t('Request a change')}</button></div></div>
      </div>
    </div>
    <div class="settings-divider"></div>
    <h3>Password and Authentication</h3>
    <div class="pw-btns"><button class="btn btn-brand btn-sm" data-act="password">Change Password</button><button class="btn btn-grey btn-sm" data-act="pw-reset">${t('Forgot your password?')}</button></div>
    <div class="tfa-box ${me.twoFactor ? 'on' : ''}">
      <div class="tfa-icon">${icon('shield', 22)}</div>
      <div class="tfa-text">
        <h5>${me.twoFactor ? t('Two-factor authentication is on') : t('Two-Factor Authentication')}</h5>
        <span>${me.email ? t('When logging in, you will need your password and a code sent to your email.') : t('Add an email address to your account to turn on two-factor authentication.')}</span>
      </div>
      <button class="btn ${me.twoFactor ? 'btn-red-outline' : 'btn-brand'} btn-sm" data-act="2fa" ${me.email ? '' : 'disabled'}>${me.twoFactor ? t('Turn Off') : t('Turn On')}</button>
    </div>
    <div class="tfa-box ${me.totp ? 'on' : ''}">
      <div class="tfa-icon">${icon('smartphone', 22)}</div>
      <div class="tfa-text">
        <h5>${me.totp ? t('Authenticator app is on') : t('Authenticator App')}</h5>
        <span>${me.totp ? t('Logging in needs a code from your authenticator app. Backup codes left: {n}', { n: me.backupCodesLeft }) : t('Use a code from Google Authenticator, Microsoft Authenticator or a similar app. Works even without email.')}</span>
      </div>
      ${me.totp ? `<button class="btn btn-grey btn-sm" data-act="totp-backup">${t('New backup codes')}</button><button class="btn btn-red-outline btn-sm" data-act="totp-off">${t('Turn Off')}</button>` : `<button class="btn btn-brand btn-sm" data-act="totp-on">${t('Set Up')}</button>`}
    </div>
    ${me.child ? `<div class="settings-divider"></div>
    <h3>${t('Convert to a 13+ account')}</h3>
    <p class="field-hint" style="margin:-4px 0 12px">${t("Your account was made as a 10–12 account with your parent's consent. If you're 13 now, you can turn it into a normal account. Your parent gets an email about it.")}</p>
    <button class="btn btn-brand btn-sm" data-act="convert">${t('Convert to a 13+ account')}</button>` : ''}
    <div class="settings-divider"></div>
    <h3>${t('Account Removal')}</h3>
    <p class="field-hint" style="margin:-4px 0 12px">${t("Disabling your account hides your name and profile picture and stops you from receiving messages. Log back in any time to turn it back on. Deleting schedules your account for permanent removal in 14 days — logging in before then cancels it.")}</p>
    <div class="ss-save" style="justify-content:flex-start"><button class="btn btn-red btn-sm" data-act="deactivate">${t('Disable Account')}</button><button class="btn btn-red-outline btn-sm" data-act="delete-account">${t('Delete Account')}</button></div>`;
  page.onclick = (e) => {
    if (e.target.closest('[data-go]')) { section = 'profile'; render(); }
    if (e.target.closest('[data-act=quick-avatar]')) {
      pickFile('image/*', false, { aspect: 1, round: true, title: 'Crop Avatar' }).then(async ([file]) => {
        if (!file) return;
        try {
          const url = (await readImage(file, 512, { square: true, keepGifUnder: 2e6, gifSquare: true })).url;
          const r = await req('user:update', { avatar: url });
          if (r.error) return toast(r.error, 'error');
          toast('Profile saved');
          setTimeout(() => section === 'account' && layer && render(), 200);
        } catch { toast('Could not read that image', 'error'); }
      });
    }
    if (e.target.closest('[data-act=email]')) changeEmail();
    // (the date of birth only changes through staff: a ticket, ready to send)
    if (e.target.closest('[data-act=birth-ticket]')) import('./support.js').then((m) => m.openNewTicket(null, { category: 'account', subject: t('Change my date of birth'), text: t('My date of birth on ReTidl is wrong. My real date of birth is: ') }));
    if (e.target.closest('[data-act=username]')) changeUsername();
    if (e.target.closest('[data-act=convert]')) convertAccount();
    if (e.target.closest('[data-act="totp-on"]')) totpSetup();
    if (e.target.closest('[data-act="totp-off"]')) totpOff();
    if (e.target.closest('[data-act="totp-backup"]')) totpNewBackup();
    if (e.target.closest('[data-act=deactivate]')) removeAccount(false);
    if (e.target.closest('[data-act="delete-account"]')) removeAccount(true);
    if (e.target.closest('[data-act="2fa"]')) {
      const on = !S.me.twoFactor;
      modal({
        title: on ? 'Turn On Two-Factor Authentication' : 'Turn Off Two-Factor Authentication',
        desc: on ? 'Logging in will need your password and a code sent to your email.' : 'Logging in will only need your password or an email code.',
        submit: on ? 'Turn On' : 'Turn Off',
        body: `<label class="field-label">Password</label><input class="input" type="password" name="pw" required autocomplete="current-password" autofocus>`,
        onSubmit: async (f) => {
          const r = await req('2fa:set', { enabled: on, password: f.pw.value });
          if (!r.error) { toast(on ? t('Two-factor authentication is on') : t('Two-factor authentication is off')); setTimeout(() => section === 'account' && layer && render(), 150); }
          return r;
        },
      });
    }
    if (e.target.closest('[data-act=pw-reset]')) return resetPassword();
    if (e.target.closest('[data-act=password]')) {
      modal({
        title: 'Update your password', desc: 'Enter your current password and a new password.', submit: 'Done',
        body: `<label class="field-label">Current Password</label><input class="input" type="password" name="cur" autocomplete="current-password">
          <div class="field-hint">${t('Forgot it?')} <a href="#" data-forgot>${t('Reset it with a code')}</a></div>
          <label class="field-label">New Password</label><input class="input" type="password" name="next" required minlength="6" autocomplete="new-password">
          <label class="field-label">Confirm New Password</label><input class="input" type="password" name="conf" required autocomplete="new-password">`,
        onOpen: (f, api) => f.querySelector('[data-forgot]')?.addEventListener('click', (ev) => { ev.preventDefault(); api.close?.(); resetPassword(); }),
        onSubmit: async (f) => {
          if (f.next.value !== f.conf.value) return { error: 'Passwords do not match!' };
          const r = await req('user:password', { current: f.cur.value, next: f.next.value });
          if (!r.error) toast('Password updated');
          return r;
        },
      });
    }
  };
}

/** profiles past the 10 Fast-Change slots (brought over from UnTidl when all 10 were full): none is ever thrown away */
function archiveHTML() {
  const list = S.me?.profileArchive || [];
  if (!list.length) return '';
  return `<div class="pf-card pf-arch" data-arch-list><div class="pf-slots-head">${icon('swap', 15)} <b>${t('More saved profiles')}</b><small>${list.length}</small></div>
    <div class="pf-arch-list">${list.map((x, i) => `<div class="pf-arch-row">${avatar({ avatar: x.avatar, avatarColor: x.avatarColor, frame: null }, 32)}<span data-nt>${esc(x.name || t('Profile'))}</span>
      <button type="button" class="btn btn-grey btn-sm" data-arch="${i}">${t('Put on')}</button></div>`).join('')}</div>
    <p class="field-hint">${t('These did not fit in the 10 slots. Put one on to use it; the one you wear now takes its place here.')}</p></div>`;
}

function profile(page) {
  const me = S.me;
  const snapshot = () => ({
    displayName: me.displayName || '', pronouns: me.pronouns || '', about: plainEmoji(me.about || ''), // (custom emoji show as :name: while editing)
    avatarColor: me.avatarColor, bannerColor: me.bannerColor || null, avatar: me.avatar || null, banner: me.banner || null,
    themeColors: me.themeColors ? [...me.themeColors] : null,
    tagText: me.tag?.text || '', tagEmoji: me.tag?.emoji || '',
    games: (me.games || []).map((g) => ({ ...g })),
    movies: (me.movies || []).map((g) => ({ ...g })),
    music: (me.music || []).map((g) => ({ ...g })),
    socials: Object.fromEntries(SOCIALS.map((s) => [s.key, socialShown(s.key, me.socials?.[s.key])])),
    frame: me.frame || '',
  });
  const orig = snapshot();
  const draft = snapshot();
  // (a picture is compared by its length and its end, not by all of its megabytes, on every keystroke)
  const brief = (k, v) => (typeof v === 'string' && v.length > 300 ? `${v.length}:${v.slice(-80)}` : v);
  const origKey = JSON.stringify(orig, brief);
  const dirty = () => JSON.stringify(draft, brief) !== origKey;
  // A picture just picked is a data: URL, often several megabytes. Put into the preview as it is, every keystroke
  // re-read megabytes of HTML and decoded the picture again: enough to freeze the tab, or crash it on a phone.
  // The preview gets a short blob: link to the same picture instead (made once, let go when no longer used).
  const blobs = new Map(); // data: URL -> blob: URL
  const light = (u) => {
    if (typeof u !== 'string' || !u.startsWith('data:')) return u;
    if (!blobs.has(u)) {
      try {
        const [head, b64] = u.split(',');
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        blobs.set(u, URL.createObjectURL(new Blob([bytes], { type: head.slice(5).split(';')[0] })));
      } catch { return u; }
    }
    return blobs.get(u);
  };
  const sweep = () => {
    const live = new Set([draft.avatar, draft.banner]);
    for (const [u, b] of blobs) if (!live.has(u)) { URL.revokeObjectURL(b); blobs.delete(u); }
  };

  page.innerHTML = `<h2>Profiles</h2>
    <div class="pe-slots">${slotsBarHTML()}<p class="field-hint">${t('Fast-Change: 10 profiles of your own. What you change is saved on the profile you are on; pick another to put it on at once (an empty one starts as a copy).')}</p>${archiveHTML()}</div>
    ${serverProfilesHTML()}
    <div class="e2-card untidl-card" data-untidl-card hidden></div>
    <div class="profile-editor">
      <div class="pe-form">
        <label class="field-label">Display Name</label>
        <input class="input" name="displayName" maxlength="32" placeholder="${esc(me.username)}">
        <label class="field-label">Pronouns</label>
        <input class="input" name="pronouns" maxlength="40" placeholder="Add your pronouns">
        <div class="settings-divider"></div>

        <label class="field-label">Avatar</label>
        <div class="row-gap"><button class="btn btn-brand btn-sm" data-act="avatar">Change Avatar</button><button type="button" class="btn btn-grey btn-sm" data-act="avatar-gif" data-keep-popout>${t('Choose a GIF')}</button><button class="btn-link" data-act="rm-avatar">Remove Avatar</button></div>
        <label class="field-label">${t('Profile Picture Frame')}</label>
        <div class="field-hint" style="margin:-4px 0 8px">${t('A frame around your profile picture, everywhere it shows.')}</div>
        <div class="frame-now"></div>
        <label class="field-label">Default Avatar Color</label>
        <div class="swatches" data-sw="avatarColor">${COLORS.map((c) => `<button class="swatch" data-c="${c}" style="background:${c}"></button>`).join('')}</div>
        <div class="settings-divider"></div>

        <label class="field-label">Profile Banner</label>
        <div class="row-gap"><button class="btn btn-brand btn-sm" data-act="banner">Change Banner</button><button type="button" class="btn btn-grey btn-sm" data-act="banner-gif" data-keep-popout>${t('Choose a GIF')}</button><button class="btn-link" data-act="rm-banner">Remove Banner</button></div>
        <label class="field-label">Banner Color</label>
        <div class="field-hint" style="margin:-4px 0 8px">Automatic matches the main color of your avatar.</div>
        <div class="swatches" data-sw="bannerColor"><button class="swatch none" data-c="" data-tip="Automatic">${icon('sparkle', 16)}</button>${COLORS.map((c) => `<button class="swatch" data-c="${c}" style="background:${c}"></button>`).join('')}<input type="color" class="swatch-custom" data-tip="Custom color"></div>
        <div class="settings-divider"></div>

        <label class="field-label">${t('Profile Colors')}</label>
        <div class="field-hint" style="margin:-4px 0 8px">${t('Two colours that tint your whole profile, from top to bottom. Everyone sees them.')}</div>
        <div class="theme-colors"><label><input type="color" data-theme-color="0"><span>${t('Top colour')}</span></label><label><input type="color" data-theme-color="1"><span>${t('Bottom colour')}</span></label><button type="button" class="btn-link" data-act="rm-theme-colors">${t('Remove')}</button></div>
        <div class="settings-divider"></div>

        <div class="pe-style"></div>
        <div class="settings-divider"></div>

        <label class="field-label">Profile Tag</label>
        <div class="field-hint" style="margin:-4px 0 8px">A short tag shown next to your name — up to 6 characters.</div>
        <div class="emoji-input small"><button type="button" class="emoji-input-btn" data-act="tag-emoji" data-keep-popout></button><input class="input" name="tagText" maxlength="6" placeholder="TAG"></div>
        <div class="settings-divider"></div>

        <label class="field-label">Custom Status</label>
        <div class="row-gap"><button class="btn btn-grey btn-sm" data-act="status">${icon('emoji', 16)} ${me.customStatus || me.statusEmoji ? 'Edit' : 'Set'} Custom Status</button><span class="field-hint" style="margin:0">${esc(`${me.statusEmoji || ''} ${me.customStatus || ''}`.trim())}</span></div>
        <div class="settings-divider"></div>

        <label class="field-label">About Me</label>
        <div class="field-hint" style="margin:-4px 0 8px">Markdown works here — **bold**, *italic*, links and emoji.</div>
        <div class="textarea-wrap"><textarea class="input" name="about" rows="4" maxlength="${bioMax()}" data-custom-emoji data-mentions></textarea><button type="button" class="textarea-emoji" data-act="about-emoji" data-keep-popout>${icon('emoji', 20)}</button><span class="textarea-count"></span></div>
        <div class="settings-divider"></div>

        <div class="games-box">
          <div class="games-head"><div><div class="games-title">${t('Games I Love')}</div><div class="games-sub">${t('Add up to 20 games')}</div></div>
            <button type="button" class="games-add" data-act="add-game" data-tip="Add Game" aria-label="${t('Add Game')}">${icon('plus', 20)}</button></div>
          <div class="games-editor"></div>
        </div>
        <div class="settings-divider"></div>
        <div class="games-box">
          <div class="games-head"><div><div class="games-title">${t('Films and Series I Love')}</div><div class="games-sub">${t('Add up to 20 films and series')}</div></div>
            <button type="button" class="games-add" data-act="add-movie" data-tip="${t('Add a Film or Series')}" aria-label="${t('Add a Film or Series')}">${icon('plus', 20)}</button></div>
          <div class="movies-editor games-editor"></div>
          <div class="field-hint tmdb-note">${t('Film and series information comes from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.')}</div>
        </div>
        <div class="settings-divider"></div>
        <div class="games-box">
          <div class="games-head"><div><div class="games-title">${t('Songs I Love')}</div><div class="games-sub">${t('Add up to 20 songs')}</div></div>
            <button type="button" class="games-add" data-act="add-song" data-tip="${t('Add a Song')}" aria-label="${t('Add a Song')}">${icon('plus', 20)}</button></div>
          <div class="music-editor games-editor"></div>
          <div class="field-hint tmdb-note">${t('Songs from Deezer')}</div>
        </div>
        <div class="settings-divider"></div>
        <label class="field-label">${t('Social Profiles')}</label>
        <div class="field-hint" style="margin:-4px 0 8px">${t('Type your username or paste the link to your page. They show as icons on your profile.')}</div>
        <div class="soc-edit">${SOCIALS.map((s) => `<label class="soc-field"><span class="soc-ic soc-${s.key}">${socialLogo(s.key)}</span><span class="soc-name">${t(s.label)}</span><input class="input" data-social="${s.key}" maxlength="200" spellcheck="false" autocomplete="off" placeholder="${esc(s.hint)}"></label>`).join('')}</div>
        <div class="settings-divider"></div>
        <label class="toggle-row"><div><div class="tr-label">🌈 ${t('Prideful badge')}</div><div class="tr-desc">${t('A rainbow badge on your profile. Turn it on or off whenever you like.')}</div></div><input type="checkbox" data-pride ${(me.badges || []).includes('pride') ? 'checked' : ''}><span class="switch"></span></label>
        <label class="toggle-row"><div><div class="tr-label">${t('Hide likes')}</div><div class="tr-desc">${t('Only friends can like or dislike your profile. When this is on, others see "Likes Hidden" instead of the number.')}</div></div><input type="checkbox" data-hide-likes ${me.hideLikes ? 'checked' : ''}><span class="switch"></span></label>
        <label class="toggle-row"><div><div class="tr-label">${t('Hide Frames')} <em class="fp-tier">${icon(me.sub?.perks?.hideFrames ? 'crown' : 'lock', 11)} Tide Pro</em></div><div class="tr-desc">${t('Profile frames are not shown on anyone: in chats, lists and profiles. Only for you; the shop and the frame picker still show them.')}</div></div><input type="checkbox" data-hide-frames ${me.hideFrames ? 'checked' : ''}><span class="switch"></span></label>
      </div>
      <div class="pe-preview"><label class="field-label">Preview</label><div class="pe-card"></div></div>
    </div>
    <div class="save-bar" hidden><span>Careful — you have unsaved changes!</span><button class="btn-link" data-act="reset">Reset</button><button class="btn btn-green btn-sm" data-act="save">Save Changes</button></div>`;

  import('./untidl.js').then((m) => m.mountUntidlCard($('[data-untidl-card]', page))); // (connect your UnTidl account)
  // Server profiles: which saved profile is worn in each server (saved at once)
  page.querySelector('.sp-card')?.addEventListener('change', async (e) => {
    const sel = e.target.closest('[data-sp-server]');
    if (!sel) return;
    const r = await req('server:slot', { serverId: sel.dataset.spServer, slot: sel.value === '' ? null : Number(sel.value) });
    if (r.error) { toast(t(r.error), 'error'); sel.value = S.me.serverSlots?.[sel.dataset.spServer] ?? ''; return; }
    toast(t('Server profile saved.'));
  });
  page.querySelector('[data-sp-upsell]')?.addEventListener('click', () => import('./app.js').then((m) => m.openSubTab?.()));
  // "More saved profiles": put one on (the one worn now takes its place in the list)
  $('[data-arch-list]', page)?.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-arch]');
    if (!b) return;
    if (dirty() && !(await confirmModal({ title: t('Unsaved changes'), body: t('Switching profiles throws away the changes you have not saved yet.'), submit: 'Switch', danger: true }))) return;
    const r = await req('profile:unarchive', { i: +b.dataset.arch });
    if (r.error) return toast(t(r.error), 'error');
    toast(t('Profile put on. The one you wore is in More saved profiles now.'));
    setTimeout(() => section === 'profile' && layer && render(), 250);
  });
  // Fast-Change: put on another saved profile (asks first when there are unsaved changes here)
  $('.pe-slots', page)?.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-slot]');
    if (!b) return;
    if (dirty() && !(await confirmModal({ title: t('Unsaved changes'), body: t('Switching profiles throws away the changes you have not saved yet.'), submit: 'Switch', danger: true }))) return;
    await useSlot(+b.dataset.slot);
    setTimeout(() => section === 'profile' && layer && render(), 250);
  });
  // saved right away (not part of the save bar)
  $('[data-pride]', page).addEventListener('change', async (e) => {
    e.stopPropagation();
    const r = await req('user:update', { pride: e.target.checked });
    if (r.error) { e.target.checked = !e.target.checked; return toast(r.error, 'error'); }
    toast(t(e.target.checked ? 'Prideful badge given' : 'Prideful badge removed'));
  });
  $('[data-hide-frames]', page).addEventListener('change', async (e) => {
    e.stopPropagation();
    if (e.target.checked && !S.me.sub?.perks?.hideFrames) { e.target.checked = false; return toast(t('Hide Frames comes with Tide Pro.'), 'error'); }
    const r = await req('user:update', { hideFrames: e.target.checked });
    if (r.error) { e.target.checked = !e.target.checked; return toast(t(r.error), 'error'); }
    S.me.hideFrames = e.target.checked;
    document.documentElement.classList.toggle('hide-frames', e.target.checked);
    toast(e.target.checked ? t('Frames are hidden') : t('Frames are shown'));
  });
  $('[data-hide-likes]', page).addEventListener('change', async (e) => {
    e.stopPropagation();
    const r = await req('user:update', { hideLikes: e.target.checked });
    if (r.error) { e.target.checked = !e.target.checked; return toast(r.error, 'error'); }
    toast(e.target.checked ? t('Likes are hidden') : t('Likes are shown on your profile'));
  });
  const f = (n) => $(`[name=${n}]`, page);
  f('displayName').value = draft.displayName;
  f('pronouns').value = draft.pronouns;
  f('about').value = draft.about;
  f('tagText').value = draft.tagText;
  import('./subs.js').then((m) => { const el = $('.pe-style', page); if (el) m.mountStyleEditor(el, () => setTimeout(update, 600)); }); // (the preview shows it once the server has it)
  $$('[data-social]', page).forEach((inp) => { inp.value = draft.socials[inp.dataset.social] || ''; });

  const renderGames = () => {
    // a wall of covers; games without a cover get a coloured tile with their name
    $('.games-editor', page).innerHTML = draft.games.map((g, i) => {
      const hue = [...g.name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 360;
      return `<div class="game-card" data-tip="${esc(g.name)}">
        <button type="button" class="game-card-art" data-game-icon="${i}" aria-label="${esc(g.name)}">${g.icon ? `<img src="${esc(g.icon)}" alt="">` : `<span class="game-card-none" style="background:hsl(${hue} 45% 32%)" data-nt>${esc(g.name)}</span>`}</button>
        <button type="button" class="game-card-rm" data-game-rm="${i}" aria-label="Remove">${icon('close', 14)}</button>
      </div>`;
    }).join('') || `<div class="games-empty">${t('No games yet. Press + to add the ones you love.')}</div>`;
    $('[data-act=add-game]', page).disabled = draft.games.length >= 20;
  };

  const renderMusic = () => {
    $('.music-editor', page).innerHTML = draft.music.map((g, i) => `<div class="game-card" data-tip="${esc(g.artist ? `${g.name} – ${g.artist}` : g.name)}">
        <span class="game-card-art">${g.icon ? `<img src="${esc(g.icon)}" alt="">` : `<span class="game-card-none" data-nt>${esc(g.name)}</span>`}</span>
        <button type="button" class="game-card-rm" data-song-rm="${i}" aria-label="Remove">${icon('close', 14)}</button>
      </div>`).join('') || `<div class="games-empty">${t('No songs yet. Press + to add the ones you love.')}</div>`;
    $('[data-act=add-song]', page).disabled = draft.music.length >= 20;
  };

  const renderMovies = () => {
    $('.movies-editor', page).innerHTML = draft.movies.map((g, i) => {
      const hue = [...g.name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 360;
      return `<div class="game-card" data-tip="${esc(g.name)}${g.year ? ` (${g.year})` : ''}">
        <span class="game-card-art">${g.icon ? `<img src="${esc(g.icon)}" alt="">` : `<span class="game-card-none" style="background:hsl(${hue} 45% 32%)" data-nt>${esc(g.name)}</span>`}</span>
        <button type="button" class="game-card-rm" data-movie-rm="${i}" aria-label="Remove">${icon('close', 14)}</button>
      </div>`;
    }).join('') || `<div class="games-empty">${t('Nothing yet. Press + to add the films and series you love.')}</div>`;
    $('[data-act=add-movie]', page).disabled = draft.movies.length >= 20;
  };

  // the frames to pick from, each shown on your own picture
  // the frames in groups, for the picker
  const FRAME_GROUPS = [
    ['Rings', ['gold', 'emerald', 'rosegold', 'ice', 'pixel', 'sunset', 'rainbow', 'neon', 'fire', 'galaxy', 'ocean', 'diamond', 'lava', 'aurora', 'void']],
    ['Around', ['hearts', 'stars', 'sakura', 'flowers', 'leaves', 'snow', 'butterflies', 'music', 'bubbles', 'roses', 'clovers', 'ghosts', 'lightning']],
    ['On top', ['cat', 'bunny', 'fox', 'horns', 'headphones', 'moon', 'bow', 'partyhat', 'witchhat', 'santa', 'sprout', 'crown', 'halo', 'wings']],
    ['Requested', ['pastel', 'thorns', 'polka', 'gothic', 'angel', 'greenstars', 'pixelcat', 'cherry', 'whiteflowers']],
    ['Legendary', ['eclipse', 'nebula', 'phoenix', 'prism', 'frostfire', 'sapphire', 'amethyst', 'ruby', 'topaz', 'jade', 'obsidian', 'celestial', 'solstice', 'tidal', 'thunder', 'venom', 'bloodmoon', 'starlight', 'quasar', 'supernova', 'borealis', 'sakuranight', 'goldleaf', 'platinum', 'opal', 'abyss', 'inferno', 'glacier', 'cyber', 'synthwave', 'vaporwave', 'holo', 'plasma', 'ember', 'twilight', 'midnight', 'spectrum', 'mythic', 'divine', 'dragon', 'koi', 'lotus', 'orchid', 'candy', 'bubblegum', 'mint', 'lagoon', 'sandstorm', 'meteor', 'cosmos']],
    ['Pride flags', ['pride', 'trans', 'bi', 'lesbian', 'pan', 'nonbinary', 'ace', 'genderfluid', 'aro', 'aroace', 'agender', 'omni', 'gay', 'demiboy', 'demigirl']],
  ];
  FRAME_NAMES.custom = 'Custom Frame';
  // (the custom frame's picture and fit: always the latest, they are saved on their own)
  const pic = () => ({ ...me, avatar: light(draft.avatar), avatarColor: draft.avatarColor, frameImg: S.me.frameCustom, frameFit: S.me.customFit });
  // in the editor: the frame you have now, and the button that opens all of them
  const renderFrames = () => {
    $('.frame-now', page).innerHTML = `<div class="fn-pic">${avatar(withFrame(draft.frame), 64)}</div>
      <div class="fn-text"><b>${draft.frame ? esc(frameName(draft.frame)) : t('No frame')}</b>
        <div class="row-gap"><button type="button" class="btn btn-brand btn-sm" data-act="frame-open">${icon('sparkle', 16)} ${t('Change Frame')}</button><button type="button" class="btn btn-grey btn-sm" data-act="frame-store">${icon('store', 16)} ${t('Store')}</button>${draft.frame === 'custom' ? `<button type="button" class="btn btn-grey btn-sm" data-act="frame-custom">${icon('edit', 16)} ${t('Edit')}</button>` : ''}${draft.frame ? `<button type="button" class="btn-link" data-act="frame-none">${t('Remove')}</button>` : ''}</div><div class="field-hint fn-where">${icon('store', 14)} ${t('Every frame is in the Store, the free ones too.')}</div></div>`;
  };
  // Custom frame (Tide Pro): upload your own picture, then size and move it around your profile picture
  const openCustomFrame = (after) => {
    if (!S.me.sub?.perks?.customFrame && !S.me.staffPerms?.includes('frames')) return toast(t('Custom frames come with Tide Pro.'), 'error');
    let img = S.me.frameCustom || null, data = null;
    const fit = { s: 1.4, x: 0, y: 0, ...(S.me.customFit || {}) };
    const P = 180; // (the picture's size in the editor)
    return modal({
      title: 'Custom Frame', cls: 'cf-modal', submit: 'Save',
      body: `<div class="cf-stage"><div class="cf-pic">${avatar({ ...pic(), frame: null }, P)}<div class="cf-frame" ${img ? `style="background-image:url('${esc(img)}')"` : 'hidden'}></div></div>
          <div class="cf-empty" ${img ? 'hidden' : ''}>${icon('image', 22)}<span>${t('Upload a picture for your frame')}</span></div></div>
        <div class="row-gap cf-btns"><button type="button" class="btn btn-brand btn-sm" data-cf="upload">${icon('image', 16)} ${t('Upload Image')}</button><button type="button" class="btn btn-grey btn-sm" data-cf="center">${t('Center')}</button>${S.me.staffPerms?.includes('frames') ? `<button type="button" class="btn btn-grey btn-sm" data-cf="share">${icon('share', 16)} ${t('Share With Everyone')}</button>` : ''}</div>
        <label class="field-label">${t('Size')}</label>
        <input type="range" class="cf-size" min="80" max="300" value="${Math.round(fit.s * 100)}">
        <p class="field-hint">${t('A PNG or GIF with a see-through middle works best. Drag it to move it, change its size with the slider or the mouse wheel. Only the part inside the dashed box shows, around your profile picture everywhere.')}</p>`,
      onOpen: (f, api) => {
        const fr = f.querySelector('.cf-frame'), stage = f.querySelector('.cf-stage'), size = f.querySelector('.cf-size');
        const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
        const draw = () => {
          // (the same as .f-custom in app.css: drawn only inside the dashed box)
          fr.style.backgroundSize = `${P * fit.s}px auto`;
          fr.style.backgroundPosition = `calc(50% + ${P * fit.x}px) calc(50% + ${P * fit.y}px)`;
          size.value = Math.round(fit.s * 100);
        };
        size.oninput = () => { fit.s = size.value / 100; draw(); };
        stage.addEventListener('wheel', (e) => { e.preventDefault(); fit.s = clamp(fit.s * (e.deltaY < 0 ? 1.05 : 1 / 1.05), 0.8, 3); draw(); }, { passive: false });
        let drag = null;
        stage.addEventListener('pointerdown', (e) => { if (!img) return; drag = { x: e.clientX, y: e.clientY, fx: fit.x, fy: fit.y }; try { stage.setPointerCapture(e.pointerId); } catch { /* fine */ } e.preventDefault(); });
        stage.addEventListener('pointermove', (e) => { if (!drag) return; fit.x = clamp(drag.fx + (e.clientX - drag.x) / P, -0.5, 0.5); fit.y = clamp(drag.fy + (e.clientY - drag.y) / P, -0.5, 0.5); draw(); });
        for (const ev of ['pointerup', 'pointercancel']) stage.addEventListener(ev, () => { drag = null; });
        f.addEventListener('click', async (e) => {
          const b = e.target.closest('[data-cf]')?.dataset.cf;
          if (b === 'center') { fit.x = 0; fit.y = 0; draw(); }
          if (b === 'share') { // (staff) save it as your custom frame, then share it: name, category, tier
            if (!img) return toast(t('Choose a picture for your frame.'), 'error');
            const r = await req('frame:custom', { ...(data ? { image: data } : {}), fit: { s: fit.s, x: fit.x, y: fit.y } });
            if (r.error) return toast(t(r.error), 'error');
            data = null;
            draft.frame = orig.frame = 'custom';
            renderFrames();
            update();
            await loadShared();
            return frameShareModal(null, () => api.close());
          }
          if (b === 'upload') {
            const [file] = await pickFile('image/png,image/gif,image/webp');
            if (!file) return;
            if (file.size > 3 * 1024 * 1024 && file.type === 'image/gif') return toast(t('Image is too large.'), 'error');
            try { data = (await readImage(file, 600, { keepGifUnder: 3e6, quality: 0.95 })).url; } catch { return toast(t('Could not read that image'), 'error'); }
            img = data;
            fr.style.backgroundImage = `url('${data}')`;
            fr.hidden = false;
            f.querySelector('.cf-empty').hidden = true;
            draw();
          }
        });
        draw();
      },
      onSubmit: async () => {
        if (!img) return { error: t('Choose a picture for your frame.') };
        const r = await req('frame:custom', { ...(data ? { image: data } : {}), fit: { s: fit.s, x: fit.x, y: fit.y } });
        if (r.error) return { error: t(r.error) };
        draft.frame = 'custom';
        orig.frame = 'custom';
        renderFrames();
        update();
        toast(t('Frame applied'));
        after?.();
      },
    });
  };
  // the screen with every frame, each on your own picture; picking one closes it (saved with "Save Changes")
  // shared frames (staff publish their custom frames for everyone: server "frames:*"), loaded when the page opens
  let shared = [], canPublish = false, owned = [], rules = {}, canDalga = false, usable = null;
  const loadShared = async () => {
    const r = await req('frames:list');
    if (r.error) return;
    shared = r.frames;
    canPublish = r.canPublish;
    owned = r.owned || [];
    usable = r.usable || null; // (an older server: everything, locked ones marked)
    rules = r.rules || {};
    canDalga = !!r.dalga && window.accordMobile?.platform !== 'ios';
  };
  const sharedOf = (k) => (k?.startsWith('x:') ? shared.find((x) => 'x:' + x.id === k) : null);
  const frameName = (k) => (sharedOf(k)?.name || t(FRAME_NAMES[k] || k || ''));
  /** your picture wearing frame `k` (built-in, your custom one or a shared one) */
  const withFrame = (k) => { const sh = sharedOf(k); return sh ? { ...pic(), frame: k, frameImg: sh.image, frameFit: sh.fit } : { ...pic(), frame: k }; };
  const TIERS = ['Everyone', 'Tide Basic', 'Tide Plus', 'Tide Pro'];
  /** staff: share the custom frame you wear (no `f`), or change / remove a shared one */
  const frameShareModal = (f, after) => {
    const groups = [...new Set([...FRAME_GROUPS.map(([g]) => g), ...shared.map((x) => x.group)])];
    const cur = f?.group || groups[0];
    modal({
      title: f ? 'Edit Shared Frame' : 'Share With Everyone', submit: 'Save',
      body: `<div class="fm-share-pic">${f ? avatar({ ...pic(), frame: 'x:' + f.id, frameImg: f.image, frameFit: f.fit }, 96) : avatar({ ...pic(), frame: 'custom' }, 96)}</div>
        <label class="field-label">${t('Name')}</label><input class="input" name="name" maxlength="32" value="${esc(f?.name || '')}" required>
        <label class="field-label">${t('Category')}</label>
        <select class="input" name="group">${groups.map((g) => `<option value="${esc(g)}" ${g === cur ? 'selected' : ''}>${esc(t(g))}</option>`).join('')}<option value="__new">${t('New category…')}</option></select>
        <input class="input fm-newgroup" name="newGroup" maxlength="32" placeholder="${t('Name of the new category')}" hidden>
        <label class="field-label">${t('Who can use it')}</label>
        <select class="input" name="tier">${TIERS.map((n, i) => `<option value="${i}" ${(f?.tier || 0) === i ? 'selected' : ''}>${i ? t('{tier} and up', { tier: n }) : t(n)}</option>`).join('')}</select>
        <label class="field-label">${t('Price in Dalga (0 = not for sale)')}</label><input class="input" type="number" name="price" min="0" max="1000" value="${f?.price || 0}">
        ${f ? `<button type="button" class="btn btn-red-outline btn-sm fm-del" data-del>${icon('trash', 16)} ${t('Remove for everyone')}</button>` : `<p class="field-hint">${t('The custom frame you are wearing is added to the frame picker of everyone. Changing your own custom frame later does not change the shared one.')}</p>`}`,
      onOpen: (form, api) => {
        form.group.onchange = () => { form.newGroup.hidden = form.group.value !== '__new'; if (!form.newGroup.hidden) form.newGroup.focus(); };
        form.querySelector('[data-del]')?.addEventListener('click', async () => {
          if (!(await confirmModal({ title: t('Remove for everyone'), body: t('Remove this frame from the frame picker? People wearing it lose it.'), submit: 'Remove', danger: true }))) return;
          const r = await req('frames:delete', { id: f.id });
          if (r.error) return toast(t(r.error), 'error');
          toast(t('Frame removed'));
          api.close();
          after?.();
        });
      },
      onSubmit: async (form) => {
        const group = form.group.value === '__new' ? form.newGroup.value.trim() : form.group.value;
        const r = await req(f ? 'frames:edit' : 'frames:publish', { id: f?.id, name: form.name.value, group, price: +form.price.value, tier: +form.tier.value });
        if (r.error) return { error: t(r.error) };
        toast(t(f ? 'Saved' : 'Frame shared with everyone'));
        after?.();
      },
    });
  };
  // the screen with every frame, each on your own picture; Apply saves it straight away
  const openFramePicker = async () => {
    await loadShared();
    let chosen = draft.frame || '';
    const myTier = S.me.sub?.tier || 0;
    const canPremium = !!S.me.sub?.perks?.gradient, canCustom = !!S.me.sub?.perks?.customFrame || canPublish;
    // your own frame (Tide Pro): the first tile; picking it opens the editor
    const customTile = `<button type="button" class="frame-pick premium ${chosen === 'custom' ? 'on' : ''} ${canCustom ? '' : 'locked'}" data-custom-frame>${S.me.frameCustom ? avatar({ ...pic(), frame: 'custom' }, 56) : `<span class="fp-none">${icon('image', 20)}</span>`}<span>${t('Custom Frame')}</span><em class="fp-tier">${icon(canCustom ? 'crown' : 'lock', 11)} Tide Pro</em></button>`;
    const shareTile = canPublish && S.me.frameCustom ? `<button type="button" class="frame-pick fp-share" data-share-frame><span class="fp-none">${icon('share', 20)}</span><span>${t('Share With Everyone')}</span></button>` : '';
    // how a frame is got: with a tier, or bought with Dalga (the founder sets them; server frameRule)
    const rule = (k) => (sharedOf(k) ? { tier: sharedOf(k).tier, price: sharedOf(k).price } : rules[k] || { tier: 0, price: 0 });
    const price = (k) => (canDalga ? rule(k).price : 0);
    const isLocked = (k) => !owned.includes(k) && (rule(k).tier ? myTier < rule(k).tier : !!price(k));
    const tag = (k) => (isLocked(k) && price(k) ? `<small class="fp-price">${price(k)}${icon('wave', 12)}</small>` : '');
    // (the founder: the pen on every frame sets how it is got; a shared frame's own pen does that too)
    const pen = (k) => (k && S.me.founder ? `<i class="fp-edit" data-rule-edit="${esc(k)}" data-tip="${esc(t('Edit'))}">${icon('edit', 12)}</i>` : '');
    const tile = (k) => `<button type="button" class="frame-pick ${chosen === k ? 'on' : ''} ${rule(k).tier ? 'premium' : ''} ${isLocked(k) ? 'locked' : ''}" data-frame="${k}">${tag(k)}${pen(k)}${k ? avatar({ ...pic(), frame: k }, 56) : `<span class="fp-none">${icon('close', 20)}</span>`}<span>${t(k ? FRAME_NAMES[k] || k : 'None')}</span>${PREMIUM_FRAMES.includes(k) ? `<em class="fp-tier">${icon(canPremium ? 'heart' : 'lock', 11)} Tide Plus</em>` : ''}</button>`;
    const sharedTile = (x) => `<button type="button" class="frame-pick ${chosen === 'x:' + x.id ? 'on' : ''} ${x.tier ? 'premium' : ''} ${isLocked('x:' + x.id) ? 'locked' : ''}" data-frame="x:${x.id}">${tag('x:' + x.id)}${avatar({ ...pic(), frame: 'x:' + x.id, frameImg: x.image, frameFit: x.fit }, 56)}<span data-nt>${esc(x.name)}</span>${x.tier ? `<em class="fp-tier">${icon(myTier >= x.tier ? 'heart' : 'lock', 11)} ${TIERS[x.tier]}</em>` : ''}${canPublish ? `<i class="fp-edit" data-edit-frame="${x.id}" data-tip="${esc(t('Edit'))}">${icon('edit', 12)}</i>` : ''}</button>`;
    // only the frames that are yours (the founder sees them all, to set how each is got)
    const shows = (k) => !k || S.me.founder || !usable || usable.includes(k) || chosen === k;
    const known = FRAME_GROUPS.map(([g]) => g);
    const extra = [...new Set(shared.map((x) => x.group).filter((g) => !known.includes(g)))];
    const section = (g, keys) => {
      const tiles = keys.filter((k) => FRAMES.includes(k) && shows(k)).map(tile).join('') + shared.filter((x) => x.group === g && shows('x:' + x.id)).map(sharedTile).join('');
      return tiles ? `<h4 class="fm-h">${esc(t(g))}</h4><div class="frame-grid">${tiles}</div>` : '';
    };
    const groups = FRAME_GROUPS.map(([g, keys]) => section(g, keys)).join('') + extra.map((g) => section(g, [])).join('');
    const m = modal({
      title: 'Profile Picture Frames', cls: 'frame-modal', submit: 'Apply',
      body: `<div class="fm-top"><div class="fm-preview">${avatar(withFrame(chosen), 96)}</div><div><b class="fm-name">${chosen ? esc(frameName(chosen)) : t('No frame')}</b>${S.me.founder ? `<div class="fm-rule" hidden><select class="input" data-rule-tier>${TIERS.map((n, i) => `<option value="${i}">${esc(i ? n : t('No tier'))}</option>`).join('')}</select><label class="fm-price"><input class="input" type="number" min="0" max="10000" data-rule-price aria-label="Dalga">${icon('wave', 16)}</label><button type="button" class="btn btn-brand btn-sm" data-rule-buy hidden>${t('Buy')}</button></div>` : ''}<p class="field-hint">${t('Only the frames you own show here. All frames, the free ones too, are in the Store: open one there and get it, then it shows here.')}</p></div></div>
        <button type="button" class="fm-store-big" data-go-store>${icon('wave', 26)}<span><b>${t('Get more frames')}</b><small>${t('Free ones are in the Store too: open one, tap Get for free')}</small></span>${icon('chevronRight', 22)}</button>
        <div class="fm-scroll"><h4 class="fm-h">${t('Your own')}</h4><div class="frame-grid">${tile('')}${customTile}${shareTile}</div>${groups || `<div class="fm-empty">${icon('sparkle', 28)}<b>${t("You don't have any frames yet.")}</b><span>${t('You can check them in the Store.')}</span></div>`}
        <div class="fm-store"><button type="button" class="btn btn-brand fm-store-btn" data-go-store>${icon('wave', 20)} ${t(groups ? 'Get more in the Store' : 'Go to the Store')}</button></div></div>`,
      onOpen: (f) => {
        const again = () => { m.close?.(); openFramePicker(); };
        // (the founder: the frame picked, its tier and price, right here; and buying it, as picking one doesn't for them)
        const syncRule = () => {
          const box = f.querySelector('.fm-rule');
          if (!box) return;
          box.hidden = !chosen || chosen === 'custom';
          if (box.hidden) return;
          box.querySelector('[data-rule-tier]').value = rule(chosen).tier;
          box.querySelector('[data-rule-price]').value = rule(chosen).price;
          box.querySelector('[data-rule-buy]').hidden = !(isLocked(chosen) && price(chosen));
        };
        syncRule();
        f.addEventListener('change', async (e) => {
          if (!e.target.matches('[data-rule-tier], [data-rule-price]')) return;
          const r = await req('frames:rule', { key: chosen, tier: +f.querySelector('[data-rule-tier]').value, price: +f.querySelector('[data-rule-price]').value });
          if (r.error) return toast(t(r.error), 'error');
          if (sharedOf(chosen)) Object.assign(sharedOf(chosen), r.rule); else rules[chosen] = r.rule;
          const b = f.querySelector(`[data-frame="${CSS.escape(chosen)}"]`);
          if (b) b.outerHTML = sharedOf(chosen) ? sharedTile(sharedOf(chosen)) : tile(chosen);
          syncRule();
          toast(t('Changes saved'));
        });
        f.addEventListener('click', (e) => {
          if (e.target.closest('[data-go-store]')) { m.close?.(); closeSettings(); import('./app.js').then((a) => a.openStoreTab?.()); return; }
          if (e.target.closest('[data-rule-buy]')) { import('./dalga.js').then(async (d) => { if (await d.buyFrame(chosen, frameName(chosen), price(chosen))) again(); }); return; }
          const re = e.target.closest('[data-rule-edit]');
          if (re) {
            e.stopPropagation();
            const k = re.dataset.ruleEdit;
            return void modal({
              title: frameName(k), submit: 'Save',
              body: `<div class="fm-share-pic">${avatar(withFrame(k), 96)}</div>
                <label class="field-label">${t('Who can use it')}</label><select class="input" name="tier">${TIERS.map((n, i) => `<option value="${i}" ${rule(k).tier === i ? 'selected' : ''}>${esc(i ? t('{tier} and up', { tier: n }) : t('No tier'))}</option>`).join('')}</select>
                <label class="field-label">${t('Price in Dalga (0 = not for sale)')}</label><input class="input" type="number" name="price" min="0" max="10000" value="${rule(k).price}">`,
              onSubmit: async (x) => {
                const r = await req('frames:rule', { key: k, tier: +x.tier.value, price: +x.price.value });
                if (r.error) return { error: t(r.error) };
                rules[k] = r.rule;
                const b = f.querySelector(`[data-frame="${CSS.escape(k)}"]`);
                if (b) b.outerHTML = tile(k);
                syncRule();
                toast(t('Changes saved'));
              },
            });
          }
          const ed = e.target.closest('[data-edit-frame]');
          if (ed) { e.stopPropagation(); return frameShareModal(shared.find((x) => x.id === ed.dataset.editFrame), again); }
          if (e.target.closest('[data-share-frame]')) return frameShareModal(null, again);
          if (e.target.closest('[data-custom-frame]')) return openCustomFrame(() => m.close?.());
          const b = e.target.closest('[data-frame]');
          if (!b) return;
          if (!S.me.founder && isLocked(b.dataset.frame) && price(b.dataset.frame)) {
            import('./dalga.js').then(async (d) => { if (await d.buyFrame(b.dataset.frame, frameName(b.dataset.frame), price(b.dataset.frame))) again(); });
            return;
          }
          chosen = b.dataset.frame;
          f.querySelectorAll('[data-frame]').forEach((x) => x.classList.toggle('on', x === b));
          f.querySelector('.fm-preview').innerHTML = avatar(withFrame(chosen), 96);
          f.querySelector('.fm-name').textContent = chosen ? frameName(chosen) : t('No frame');
          syncRule();
        });
        f.addEventListener('dblclick', (e) => { if (e.target.closest('[data-frame]')) f.requestSubmit?.(); });
      },
      // Apply saves it straight away (not only on "Save Changes")
      onSubmit: async () => {
        const r = await req('user:update', { frame: chosen || null });
        if (r.error) return { error: t(r.error) };
        draft.frame = chosen;
        orig.frame = chosen;
        renderFrames();
        update();
        toast(t(chosen ? 'Frame applied' : 'Frame removed'));
      },
    });
    return m;
  };

  let drawing = 0;
  const update = () => { if (!drawing) drawing = requestAnimationFrame(() => { drawing = 0; draw(); }); };
  const draw = () => {
    if (!page.isConnected) { sweep(); for (const b of blobs.values()) URL.revokeObjectURL(b); blobs.clear(); return; } // (the page was closed or drawn again)
    sweep();
    const fake = {
      ...me, ...draft, avatar: light(draft.avatar), banner: light(draft.banner), displayName: draft.displayName || null, about: customTokens(draft.about),
      nameStyle: S.me.nameStyle, profileEffect: S.me.profileEffect, // (saved on their own, so always the latest)
      tag: draft.tagText ? { text: draft.tagText, emoji: draft.tagEmoji } : null,
      games: draft.games.filter((g) => g.name.trim()),
      movies: draft.movies,
      music: draft.music,
      socials: me.socials || null, // (the saved ones: the server turns what was typed into the username)
      frame: draft.frame || null, frameImg: withFrame(draft.frame).frameImg, frameFit: withFrame(draft.frame).frameFit,
    };
    $('.pe-card', page).innerHTML = previewHTML(fake);
    // the preview doubles as an editor: click the avatar or banner to change them
    const pa = $('.pe-card .pf-avatar', page);
    const pb = $('.pe-card .pf-banner', page);
    if (pa) pa.dataset.tip = 'Click to change avatar';
    pa?.insertAdjacentHTML('beforeend', `<span class="edit-overlay round">${icon('edit', 20)}</span>`);
    if (pb) pb.dataset.tip = 'Click to change banner';
    pb?.insertAdjacentHTML('beforeend', `<span class="edit-overlay">${icon('image', 18)} ${t('Change Banner')}</span>`);
    $$('[data-sw]', page).forEach((sw) => $$('.swatch', sw).forEach((b) => b.classList.toggle('on', (draft[sw.dataset.sw] || '') === b.dataset.c)));
    $$('[data-theme-color]', page).forEach((inp) => { if (document.activeElement !== inp) inp.value = draft.themeColors?.[+inp.dataset.themeColor] || '#3e284f'; });
    $('[data-act=rm-theme-colors]', page).hidden = !draft.themeColors;
    $('[data-act=tag-emoji]', page).innerHTML = draft.tagEmoji ? emo(esc(draft.tagEmoji)) : icon('emoji', 20);
    $('.textarea-count', page).textContent = bioMax() - draft.about.length;
    $('.save-bar', page).hidden = !dirty();
  };

  page.oninput = (e) => {
    const n = e.target.name;
    if (n in draft && typeof draft[n] === 'string') draft[n] = e.target.value;
    if (e.target.dataset.social) draft.socials[e.target.dataset.social] = e.target.value.trim();
    if (e.target.classList.contains('swatch-custom')) draft.bannerColor = e.target.value;
    if (e.target.dataset.themeColor) { // the first colour picked starts both; after that each one is its own
      draft.themeColors ||= [e.target.value, e.target.value];
      draft.themeColors[+e.target.dataset.themeColor] = e.target.value;
    }
    update();
  };

  // a moving picture (GIF) for the profile picture or banner, cut out by the server and set at once
  const setMoving = async (field, payload) => {
    toast(t(field === 'banner' ? 'Setting your banner…' : 'Setting your profile picture…'));
    const r = await req('user:avatargif', { ...payload, field });
    if (r.error) return toast(t(r.error), 'error');
    draft[field] = r[field];
    orig[field] = r[field];
    update();
    toast(t(field === 'banner' ? 'Banner changed' : 'Profile picture changed'));
  };
  const fileData = (file) => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => no(fr.error); fr.readAsDataURL(file); });
  const pickImage = async (max, square, crop = { aspect: 1 }, field = null) => {
    const [file] = await pickFile('image/*', false, field ? { ...crop, gifRect: true } : crop);
    if (!file) return null;
    if (file.crop) { // a GIF: cut out by the server, still moving
      if (file.file.size > 8 * 1024 * 1024) { toast(t('Image is too large.'), 'error'); return null; }
      await setMoving(field, { data: await fileData(file.file), crop: file.crop });
      return null;
    }
    try { return (await readImage(file, max, { square, keepGifUnder: 2e6, gifSquare: max >= 512, quality: square ? 0.86 : 0.92 })).url; } catch { toast('Could not read that image', 'error'); return null; }
  };

  page.onclick = async (e) => {
    if (e.target.closest('.pe-card .pf-avatar')) { const url = await pickImage(512, true, { aspect: 1, round: true, title: 'Crop Avatar' }, 'avatar'); if (url) { draft.avatar = url; update(); } return; }
    if (e.target.closest('.pe-card .pf-banner')) { const url = await pickImage(1920, false, { aspect: 3, title: 'Crop Banner' }, 'banner'); if (url) { draft.banner = url; update(); } return; }
    const sw = e.target.closest('.swatch:not(.swatch-custom)');
    if (sw) { draft[sw.parentElement.dataset.sw] = sw.dataset.c || null; update(); }
    const gi = e.target.closest('[data-game-icon]');
    if (gi) { const url = await pickImage(96, true); if (url) { draft.games[+gi.dataset.gameIcon].icon = url; renderGames(); update(); } }
    const sr = e.target.closest('[data-song-rm]');
    if (sr) { draft.music.splice(+sr.dataset.songRm, 1); renderMusic(); update(); }
    const mr = e.target.closest('[data-movie-rm]');
    if (mr) { draft.movies.splice(+mr.dataset.movieRm, 1); renderMovies(); update(); }
    const gr = e.target.closest('[data-game-rm]');
    if (gr) { draft.games.splice(+gr.dataset.gameRm, 1); renderGames(); update(); }
    const actEl = e.target.closest('[data-act]');
    const act = actEl?.dataset.act;
    if (act === 'avatar') { const url = await pickImage(512, true, { aspect: 1, round: true, title: 'Crop Avatar' }, 'avatar'); if (url) { draft.avatar = url; update(); } }
    // a GIF from the GIF picker: first the crop window (move / zoom), then the server cuts it out (still moving),
    // keeps its own copy, and it is set at once. The same for the banner (a moving banner is free too).
    if (act === 'avatar-gif' || act === 'banner-gif') {
      const field = act === 'banner-gif' ? 'banner' : 'avatar';
      const { gifPicker, gifSrc } = await import('./gifs.js');
      gifPicker(actEl, async (g) => {
        const { cropImage } = await import('./crop.js');
        const cut = await cropImage(gifSrc(g.url), field === 'banner' ? { aspect: 3, title: 'Crop Banner', gifRect: true } : { aspect: 1, round: true, title: 'Crop Avatar', gifRect: true });
        if (!cut) return;
        await setMoving(field, { url: g.url, thumb: g.thumb, crop: cut.crop });
      });
    }
    if (act === 'rm-avatar') { draft.avatar = null; update(); }
    if (act === 'banner') { const url = await pickImage(1920, false, { aspect: 3, title: 'Crop Banner' }, 'banner'); if (url) { draft.banner = url; update(); } }
    if (act === 'rm-banner') { draft.banner = null; update(); }
    if (act === 'add-game') {
      openGamePicker(e.target.closest('[data-act]'), draft.games.map((g) => g.name.toLowerCase()), (g) => {
        if (draft.games.length >= 20) return;
        draft.games.push({ name: g.name, icon: g.icon || null });
        renderGames();
        update();
      });
    }
    if (act === 'add-movie') {
      openGamePicker(actEl, draft.movies.map((g) => g.name.toLowerCase()), (g) => {
        if (draft.movies.length >= 20) return;
        draft.movies.push({ name: g.name, icon: g.icon || null, type: g.type, year: g.year });
        renderMovies();
        update();
      }, { ev: 'movies:search', key: 'movies', title: 'Add a Film or Series', noCustom: true });
    }
    if (act === 'add-song') {
      openGamePicker(actEl, draft.music.map((g) => (g.name + '|' + (g.artist || '')).toLowerCase()), (g) => {
        if (draft.music.length >= 20) return;
        draft.music.push({ name: g.name, artist: g.artist || '', icon: g.icon || null, id: g.id });
        renderMusic();
        update();
      }, { ev: 'music:search', key: 'music', title: 'Add a Song', noCustom: true });
    }
    if (act === 'tag-emoji') emojiPicker(actEl, (em) => { draft.tagEmoji = draft.tagEmoji === em ? '' : em; update(); }, { side: 'right' });
    if (act === 'about-emoji') {
      const ta = f('about');
      emojiPicker(actEl, (em) => { // (a custom emoji comes back as ":name: " and becomes the picture when the profile is saved)
        const p = ta.selectionStart ?? ta.value.length;
        ta.value = (ta.value.slice(0, p) + em + ta.value.slice(p)).slice(0, bioMax());
        draft.about = ta.value;
        update();
      }, { side: 'left', custom: 'text', stay: true });
    }
    if (act === 'status') customStatusModal();
    if (act === 'rm-theme-colors') { draft.themeColors = null; update(); }
    if (act === 'reset') { section = 'profile'; render(); }
    if (act === 'save') {
      const r = await req('user:update', {
        displayName: draft.displayName, pronouns: draft.pronouns, about: draft.about,
        avatarColor: draft.avatarColor, bannerColor: draft.bannerColor || '', avatar: draft.avatar, banner: draft.banner,
        themeColors: draft.themeColors,
        tagText: draft.tagText, tagEmoji: draft.tagEmoji,
        games: draft.games.filter((g) => g.name.trim()),
        movies: draft.movies,
        music: draft.music,
        socials: draft.socials,
        frame: draft.frame || null,
      });
      if (r.error) return toast(r.error, 'error');
      toast('Profile saved');
      setTimeout(() => section === 'profile' && layer && render(), 200);
    }
  };
  renderGames();
  renderMovies();
  renderMusic();
  renderFrames();
  if (draft.frame?.startsWith('x:')) loadShared().then(() => { if (page.isConnected) { renderFrames(); update(); } }); // (the name and picture of a shared frame)
  $('.frame-now', page).addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'frame-open') openFramePicker();
    if (act === 'frame-store') { closeSettings(); import('./app.js').then((a) => a.openStoreTab?.()); }
    if (act === 'frame-custom') openCustomFrame();
    if (act === 'frame-none') { req('user:update', { frame: null }).then((r) => { if (r.error) return toast(t(r.error), 'error'); draft.frame = ''; orig.frame = ''; renderFrames(); update(); toast(t('Frame removed')); }); }
  });
  // Games without a picture get the real cover when the database knows a game with exactly that name.
  // Nothing is saved until you press Save. (Old uploaded icons are upgraded once by the server: games.js.)
  (async () => {
    let changed = false;
    for (const g of draft.games) {
      if (g.icon) continue; // has a cover, or a picture you uploaded on purpose
      const r = await req('games:search', { q: g.name });
      const hit = (r.games || []).find((x) => x.icon && x.name.toLowerCase() === g.name.trim().toLowerCase());
      if (hit && draft.games.includes(g)) { g.icon = hit.icon; g.name = hit.name; changed = true; }
    }
    if (changed && document.body.contains(page)) { renderGames(); update(); }
  })();
  update();
}

async function voice(page) {
  // ask the server about the call relay (otherwise only known after joining a call)
  if (!rtc.relay) {
    const ice = await Promise.race([req('ice:get'), new Promise((r) => setTimeout(() => r({}), 2000))]);
    if (ice.iceServers) { rtc.ice = ice.iceServers; rtc.relay = !!ice.relay; rtc.forceRelay = !!ice.forceRelay; }
  }
  let devices = [];
  try { devices = await navigator.mediaDevices.enumerateDevices(); } catch {}
  const opts = (kind, sel) => `<option value="">Default</option>` + devices.filter((d) => d.kind === kind).map((d, i) => `<option value="${esc(d.deviceId)}" ${d.deviceId === sel ? 'selected' : ''}>${esc(d.label || `${kind} ${i + 1}`)}</option>`).join('');
  page.innerHTML = `<h2>Voice Settings</h2>
    <div class="grid-2">
      <div><label class="field-label">Input Device</label><select class="input" data-pref="inputId">${opts('audioinput', prefs.inputId)}</select></div>
      <div><label class="field-label">Output Device</label><select class="input" data-pref="outputId">${opts('audiooutput', prefs.outputId)}</select></div>
    </div>
    ${devices.some((d) => d.label) ? '' : '<p class="field-hint">Device names appear after you grant microphone permission (join a voice channel or run the mic test).</p>'}
    <label class="field-label">Mic Test</label>
    <p class="field-hint">Having mic issues? Start a test and say something silly — we'll show your input level.</p>
    <div class="mic-test"><button class="btn btn-brand btn-sm" data-act="mictest">Let's Check</button><div class="meter"><div class="meter-fill"></div><div class="meter-th"></div></div></div>
    <label class="field-label">Input Sensitivity</label>
    <input type="range" min="2" max="40" value="${prefs.inputSensitivity}" data-range="inputSensitivity" class="range">
    <div class="settings-divider"></div>
    <h3>Voice Processing</h3>
    ${toggle('echoCancellation', 'Echo Cancellation')}
    ${toggle('noiseSuppression', 'Noise Suppression', 'Suppress background noise from your mic.')}
    ${toggle('autoGain', 'Automatic Gain Control')}
    <div class="settings-divider"></div>
    <h3>Privacy</h3>
    ${toggle('hideIp', 'Hide my IP address in calls', rtc.forceRelay ? 'Always on — this server relays every call so nobody can see your IP.' : 'Calls go through the relay server so people in the call never see your IP. Adds a little latency.')}
    <div class="settings-divider"></div>
    <h2>Video Settings</h2>
    <div class="video-preview"><video autoplay playsinline muted class="mirror"></video><div class="vp-placeholder">${icon('video', 48)}<button class="btn btn-brand btn-sm" data-act="camtest">Test Video</button></div></div>
    <label class="field-label">Camera</label>
    <select class="input" data-pref="videoId">${opts('videoinput', prefs.videoId)}</select>`;

  let testStream = null, camStream = null, raf = 0, ctx;
  const stopTests = () => {
    testStream?.getTracks().forEach((t) => t.stop());
    camStream?.getTracks().forEach((t) => t.stop());
    cancelAnimationFrame(raf);
    ctx?.close();
    testStream = camStream = ctx = null;
  };
  cleanup.push(stopTests);
  $('.meter-th', page).style.left = (prefs.inputSensitivity / 40) * 100 + '%';

  page.onchange = (e) => {
    const k = e.target.dataset.pref;
    if (k) {
      prefs[k] = e.target.value;
      savePrefs();
      if (k === 'inputId') rtc.switchInput();
      if (k === 'outputId') rtc.setOutput(e.target.value);
      if (k === 'videoId' && rtc.videoKind === 'camera') rtc.setCamera(true);
    }
    const t = e.target.dataset.toggle;
    if (t) {
      prefs[t] = e.target.checked;
      savePrefs();
      if (['echoCancellation', 'noiseSuppression', 'autoGain'].includes(t)) rtc.switchInput();
    }
  };
  page.oninput = (e) => {
    const r = e.target.dataset.range;
    if (r) {
      prefs[r] = +e.target.value;
      savePrefs();
      $('.meter-th', page).style.left = (prefs.inputSensitivity / 40) * 100 + '%';
    }
  };
  page.onclick = async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'mictest') {
      const btn = e.target.closest('[data-act]');
      if (testStream) { testStream.getTracks().forEach((t) => t.stop()); testStream = null; cancelAnimationFrame(raf); btn.textContent = "Let's Check"; $('.meter-fill', page).style.width = '0'; return; }
      try {
        testStream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: prefs.inputId ? { ideal: prefs.inputId } : undefined, echoCancellation: prefs.echoCancellation, noiseSuppression: prefs.noiseSuppression } });
      } catch { return toast('Could not access microphone', 'error'); }
      btn.textContent = 'Stop Testing';
      ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      ctx.createMediaStreamSource(testStream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const loop = () => {
        an.getByteTimeDomainData(buf);
        let s = 0;
        for (const v of buf) s += (v - 128) ** 2;
        const lvl = Math.sqrt(s / buf.length) / 2;
        const fill = $('.meter-fill', page);
        if (fill) {
          fill.style.width = Math.min(100, (lvl / 40) * 100) + '%';
          fill.classList.toggle('hot', lvl > prefs.inputSensitivity / 2);
        }
        raf = requestAnimationFrame(loop);
      };
      loop();
    }
    if (act === 'camtest') {
      try {
        camStream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: prefs.videoId ? { ideal: prefs.videoId } : undefined } });
        const v = $('.video-preview video', page);
        v.srcObject = camStream;
        $('.vp-placeholder', page).hidden = true;
      } catch { toast('Could not access camera', 'error'); }
    }
  };
}

// The "+" of the game collection: a search box and a list of games (well-known ones until you type).
// Picking adds the game with its cover; a game the database doesn't know can be added by its name.
// (Also the picker for films and series: other search, no "add without a cover", the year and kind next to the name.)
function openGamePicker(anchor, have, onPick, { ev = 'games:search', key = 'games', title = 'Add Game', noCustom = false } = {}) {
  let list = [];
  let timer = null;
  let asked = 0;
  const m = modal({
    title,
    cls: 'game-picker',
    footer: false,
    body: `<input class="input" name="q" placeholder="${t('Search')}" maxlength="40" autocomplete="off" spellcheck="false">
      <div class="gp-list"><div class="gp-wait">${t('Loading…')}</div></div>`,
  });
  const input = m.form.q;
  const box = $('.gp-list', m.el);
  const draw = (q) => {
    const keyOf = (g) => (key === 'music' ? (g.name + '|' + (g.artist || '')).toLowerCase() : g.name.toLowerCase());
    const rows = list.filter((g) => !have.includes(keyOf(g)));
    const exact = list.some((g) => g.name.toLowerCase() === q.toLowerCase());
    box.innerHTML = rows.map((g, i) => `<button type="button" class="gp-item" data-i="${list.indexOf(g)}">${g.icon ? `<img src="${esc(g.icon)}" alt="" loading="lazy">` : `<span class="gp-noart">${icon('gamepad', 16)}</span>`}<span data-nt>${esc(g.name)}${g.artist ? ` <small class="gp-artist">${esc(g.artist)}</small>` : ''}</span>${g.type ? `<small class="gp-kind">${g.year ? g.year + ' · ' : ''}${t(g.type === 'tv' ? 'Series' : 'Film')}</small>` : ''}</button>`).join('')
      + (q.length >= 2 && !exact && !noCustom ? `<button type="button" class="gp-item gp-custom" data-custom>${icon('plus', 16)}<span>${t('Add "{name}" without a cover', { name: `<span data-nt>${esc(q)}</span>` })}</span></button>` : '')
      || `<div class="gp-wait">${t(key === 'games' ? 'No games found.' : 'Nothing found.')}</div>`;
  };
  const load = async () => {
    const q = input.value.trim();
    const mine = ++asked;
    const r = await req(ev, { q, lang: LANG });
    if (mine !== asked) return; // an older answer arriving late
    list = r[key] || [];
    draw(q);
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 250); });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('.gp-item');
    if (!b) return;
    const g = b.hasAttribute('data-custom') ? { name: input.value.trim().slice(0, 40), icon: null } : list[+b.dataset.i];
    if (!g?.name) return;
    onPick(g);
    have.push(key === 'music' ? (g.name + '|' + (g.artist || '')).toLowerCase() : g.name.toLowerCase());
    m.close();
  });
  m.form.addEventListener('submit', (e) => e.preventDefault());
  load();
  setTimeout(() => input.focus(), 50);
}

// Game suggestions under a text box: type a few letters, pick the game (name + cover from the game database).
let suggestTimer = null;
function suggestGames(input, onPick) {
  const box = input.parentElement.querySelector('.game-suggest');
  if (!box) return;
  clearTimeout(suggestTimer);
  const q = input.value.trim();
  if (q.length < 2) { box.hidden = true; return; }
  suggestTimer = setTimeout(async () => {
    const r = await req('games:search', { q });
    if (input.value.trim() !== q || !document.body.contains(input)) return; // they kept typing
    const list = r.games || [];
    box.hidden = !list.length;
    box.innerHTML = list.map((g, i) => `<button type="button" class="game-sg" data-i="${i}">${g.icon ? `<img src="${esc(g.icon)}" alt="">` : `<span class="game-sg-none">${icon('gamepad', 16)}</span>`}<span data-nt>${esc(g.name)}</span></button>`).join('');
    box.onmousedown = (e) => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      e.preventDefault(); // (keep the click from blurring the box first)
      box.hidden = true;
      onPick(list[+b.dataset.i]);
    };
    input.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 150), { once: true });
  }, 300);
}

// Settings -> Game Activity: show the game you're playing, and teach ReTidl games it doesn't know.
function gameActivity(page) {
  const render = () => {
    const custom = Object.entries(customGames());
    const now = detectedGame();
    page.innerHTML = `<h2>${t('Game Activity')}</h2>
      ${canDetect ? '' : `<div class="notice">${icon('gamepad', 20)}<span>${t('ReTidl notices the game you are playing in the <b>desktop app for Windows</b>. A browser or a phone cannot see other programs.')}</span></div>`}
      <label class="toggle-row"><div><div class="tr-label">${t('Show the game I am playing')}</div><div class="tr-desc">${t('Friends and server members see "Playing ..." on your profile. Only the name of the game is shared, never the list of programs on your computer.')}</div></div><input type="checkbox" data-toggle="gameActivity" ${detectOn() ? 'checked' : ''}><span class="switch"></span></label>
      ${canDetect ? `<div class="ga-now">${now ? `${icon('gamepad', 18)} ${t('Right now: {game}', { game: `<b data-nt>${esc(now)}</b>` })}` : t('No game detected right now.')}</div>
      <div class="settings-divider"></div>
      <label class="field-label">${t('My games')}</label>
      <div class="field-hint" style="margin:-4px 0 8px">${t('Is your game not noticed? Start it, then add it here.')}</div>
      <div class="ga-list">${custom.map(([exe, name]) => `<div class="ga-row"><span><b data-nt>${esc(name)}</b><small data-nt>${esc(exe)}</small></span><button class="game-rm" data-rm="${esc(exe)}" data-tip="Remove">${icon('trash', 18)}</button></div>`).join('')}</div>
      <button class="btn btn-grey btn-sm" data-act="add-running">${icon('plus', 16)} ${t('Add the game I am running')}</button>` : ''}`;
  };
  render();
  page.onchange = (e) => {
    if (e.target.dataset.toggle === 'gameActivity') { prefs.gameActivity = e.target.checked; savePrefs(); checkActivityNow().then(render); }
  };
  page.onclick = async (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { removeCustomGame(rm.dataset.rm); return render(); }
    if (!e.target.closest('[data-act=add-running]')) return;
    const apps = (await native.windowApps()).filter((a) => !/^(untidl|explorer|applicationframehost|textinputhost|systemsettings|searchhost|shellexperiencehost)\.exe$/.test(a.exe));
    let chosen = null;
    modal({
      title: 'Add a Game',
      desc: t('Pick the program that is your game, then give it its name.'),
      submit: 'Add',
      body: `<div class="ga-apps">${apps.map((a, i) => `<button type="button" class="ga-app" data-i="${i}"><b data-nt>${esc(a.title)}</b><small data-nt>${esc(a.exe)}</small></button>`).join('') || `<div class="field-hint">${t('No open programs found. Start your game first.')}</div>`}</div>
        <label class="field-label">${t('Game name')}</label>
        <div class="game-name-wrap"><input class="input" name="name" maxlength="40" required autocomplete="off"><div class="game-suggest" hidden></div></div>`,
      onOpen: (f) => {
        f.addEventListener('click', (ev) => {
          const b = ev.target.closest('.ga-app');
          if (!b) return;
          chosen = apps[+b.dataset.i];
          $$('.ga-app', f).forEach((x) => x.classList.toggle('on', x === b));
          if (!f.name.value) f.name.value = chosen.title.slice(0, 40);
          f.name.focus();
        });
        f.name.addEventListener('input', () => suggestGames(f.name, (g) => { f.name.value = g.name; }));
      },
      onSubmit: (f) => {
        if (!chosen) return { error: t('Pick a program first.') };
        addCustomGame(chosen.exe, f.name.value);
        render();
      },
    });
  };
}

function overlay(page) {
  page.innerHTML = `<h2>Game Overlay</h2>
    ${native ? '' : `<div class="notice">${icon('layers', 20)}<span>The game overlay is available in the <b>ReTidl desktop app</b>. Settings here are saved and used when you open the desktop app.</span></div>`}
    ${toggle('overlay', 'Enable in-game overlay', 'Shows who is talking in your voice channel on top of your games and other apps. Works with windowed and borderless-fullscreen games.')}
    ${toggle('overlayCalls', 'Show incoming calls', 'Pop up incoming calls on top of your game. Answer with your keybinds or by clicking the buttons.')}
    <label class="field-label">Voice Widget Position</label>
    <div class="pos-picker">${['top-left', 'top-right', 'bottom-left', 'bottom-right'].map((p) => `<button class="pos ${p} ${prefs.overlayPos === p ? 'on' : ''}" data-pos="${p}"><span></span></button>`).join('')}</div>
    ${native ? `<button class="btn btn-grey btn-sm mt" data-act="preview">Preview Overlay (5s)</button>` : ''}`;
  page.onchange = (e) => {
    const t = e.target.dataset.toggle;
    if (t) { prefs[t] = e.target.checked; savePrefs(); syncOverlay(); }
  };
  page.onclick = (e) => {
    const p = e.target.closest('[data-pos]');
    if (p) { prefs.overlayPos = p.dataset.pos; savePrefs(); syncOverlay(); $$('.pos', page).forEach((b) => b.classList.toggle('on', b === p)); }
    if (e.target.closest('[data-act=preview]')) {
      native.setOverlay({
        enabled: true, pos: prefs.overlayPos,
        call: { channelId: 'preview', name: '@' + S.me.username, avatar: S.me.avatar, color: S.me.avatarColor },
        voice: { title: 'Preview', members: [{ id: S.me.id, name: uname(S.me), avatar: S.me.avatar, color: S.me.avatarColor, speaking: true }, { id: 'x', name: 'Buddy', color: '#eb459e', muted: true }] },
        preview: true,
        ...overlayText(),
      });
      setTimeout(syncOverlay, 5000);
    }
  };
}

const NP = {
  likes: ['heart', 'Likes', 'On your clips, comments, stories and profile'], comments: ['chat', 'Comments and replies', 'On your clips, and answers to your comments'],
  reposts: ['repost', 'Reposts', 'When someone reposts your clip'], mentions: ['at', 'Mentions', 'In clips, stories and bios'],
  follows: ['personAdd', 'New followers', 'When someone follows you'], friends: ['friends', 'Friend requests', 'Requests, and when yours are accepted'],
  clips: ['clips', 'Your clips', 'Approved, not approved or censored'], rewards: ['trophy', 'Rewards', 'Mod of the Month'],
  unreads: ['chat', 'UnReads', 'Every 5 new UnReads notifications'],
  dms: ['chat', 'Direct messages', 'DMs and group chats'], mentionsServer: ['at', 'Mentions in servers', '@you, or a role you have'],
  everyone: ['megaphone', '@everyone and @here', 'In servers'],
};
/** Settings → Notifications: a row per kind of thing, a switch for in ReTidl and one for the phone */
async function drawNotifPrefs(page) {
  const box = page.querySelector('[data-np]');
  const r = await Promise.race([req('notif:prefs'), new Promise((ok) => setTimeout(() => ok({ error: 'late' }), 8000))]);
  if (!box.isConnected) return;
  if (r.error) { box.innerHTML = `<div class="np-loading">${t('These settings are coming soon.')}</div>`; return; }
  const sw = (cat, where, on) => (on === null ? '<span class="np-none">—</span>' : `<label class="np-sw"><input type="checkbox" data-np="${cat}:${where}" ${on ? 'checked' : ''}><span class="switch"></span></label>`);
  const row = (c) => { const [ic, name, desc] = NP[c.key] || ['bell', c.key, '']; return `<div class="np-row"><span class="np-ic">${icon(ic, 18)}</span><div class="np-t"><b>${esc(t(name))}</b><small>${esc(t(desc))}</small></div>${sw(c.key, 'app', c.app)}${sw(c.key, 'push', c.push)}</div>`; };
  const act = r.cats.filter((c) => c.app !== null), msg = r.cats.filter((c) => c.app === null);
  box.innerHTML = `<div class="np-head"><span></span><span></span><span>${t('In ReTidl')}</span><span>${t('Phone')}</span></div>${act.map(row).join('')}
    <div class="np-sub">${t('Messages')}</div>${msg.map(row).join('')}
    <label class="toggle-row np-quiet"><div><div class="tr-label">${t('No phone notifications while the PC app is open')}</div><div class="tr-desc">${t('While ReTidl is open on your computer, your phone stays quiet. Calls still ring.')}</div></div><input type="checkbox" data-quietpc ${r.quietWhenPC ? 'checked' : ''}><span class="switch"></span></label>`;
}

function notifications(page) {
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  page.innerHTML = `<h2>Notifications</h2>
    ${toggle('notifications', 'Enable Desktop Notifications', perm === 'denied' ? 'Notifications are blocked by your browser for this site.' : 'Get notified about direct messages and mentions when ReTidl is in the background.')}
    ${perm === 'default' ? '<button class="btn btn-brand btn-sm" data-act="perm">Allow notifications</button>' : ''}
    <h3 class="np-h">${t('What you get notified about')}</h3>
    <p class="field-hint">${t('In ReTidl: the bell and the pop-up. Phone: notifications on your phone when the app is closed.')}</p>
    <div class="np-table" data-np><div class="np-loading">${t('Loading…')}</div></div>
    ${toggle('sounds', 'Sounds', 'Message, join/leave, mute and ringtone sounds.')}
    <label class="field-label">Sound Volume</label>
    <input type="range" min="0" max="100" value="${prefs.soundVolume ?? 80}" data-range="soundVolume" class="range">
    <label class="field-label">Preview Sounds</label>
    <div class="sound-grid">${[['message', 'Message'], ['friend', 'Friend Request'], ['connect', 'Join Voice'], ['disconnect', 'Leave Voice / Hang Up'], ['userJoin', 'User Joined'], ['userLeave', 'User Left'], ['callEnd', 'Call Ended'], ['mute', 'Mute'], ['unmute', 'Unmute'], ['deafen', 'Deafen'], ['undeafen', 'Undeafen'], ['streamStart', 'Stream Start'], ['streamStop', 'Stream Stop'], ['ring', 'Incoming Call'], ['outgoing', 'Outgoing Call']].map(([k, l]) => `<button class="sound-btn" data-sound="${k}">${icon('volume', 16)}${l}</button>`).join('')}</div>`;
  drawNotifPrefs(page);
  page.onchange = async (e) => {
    if (e.target.matches('[data-quietpc]')) {
      const r = await req('notif:quietpc', { on: e.target.checked });
      if (r.error) { e.target.checked = !e.target.checked; toast(t(r.error), 'error'); }
      return;
    }
    const np = e.target.dataset.np;
    if (np) {
      const [cat, where] = np.split(':');
      const r = await req('notif:prefs:set', { cat, where, on: e.target.checked });
      if (r.error) { e.target.checked = !e.target.checked; return toast(t(r.error), 'error'); }
      return;
    }
    const k = e.target.dataset.toggle;
    if (k) { prefs[k] = e.target.checked; savePrefs(); }
  };
  page.oninput = (e) => {
    if (e.target.dataset.range) { prefs[e.target.dataset.range] = +e.target.value; savePrefs(); }
  };
  page.onclick = (e) => {
    if (e.target.closest('[data-act=perm]')) Notification.requestPermission().then(() => render());
    const snd = e.target.closest('[data-sound]');
    if (snd) sfx(snd.dataset.sound);
  };
}

function keybinds(page) {
  const scope = (a) => (a.global && native ? t('Global') : t('In app'));
  const render = () => {
    page.innerHTML = `<h2>${t('Keybinds')}</h2>
      <p class="field-hint" style="margin:-8px 0 16px">${t('Click a keybind, then press the new key combination. Esc cancels, Backspace clears.')}${native ? ' ' + t('Global keybinds work even while a game or another app is focused.') : ''}</p>
      <div class="keybinds">
        ${KB.ACTIONS.map((a) => `<div class="kb-row">
          <span>${t(a.label)}</span><span class="kb-scope">${scope(a)}</span>
          <button class="kb-key" data-kb="${a.id}">${getBind(a.id) ? esc(display(getBind(a.id))) : `<em>${t('Not set')}</em>`}</button>
          <button class="kb-reset" data-kb-reset="${a.id}" data-tip="${t('Reset to default')}" ${getBind(a.id) === a.def ? 'disabled' : ''}>${icon('arrowOut', 16)}</button>
          ${native && a.global && KB.failed.has(a.id) ? `<div class="kb-warn">${icon('close', 14)} ${t('Another app is already using this shortcut. Pick different keys.')}</div>` : ''}
        </div>`).join('')}
        <div class="kb-row fixed"><span>${t('Edit last message')}</span><span class="kb-scope">${t('Fixed')}</span><kbd>${t('↑ (empty message box)')}</kbd></div>
        <div class="kb-row fixed"><span>${t('Close / cancel')}</span><span class="kb-scope">${t('Fixed')}</span><kbd>Esc</kbd></div>
      </div>
      <button class="btn btn-grey btn-sm mt" data-kb-reset-all>${t('Reset All Keybinds')}</button>`;
  };
  let recording = null;
  const stopRecording = () => {
    if (!recording) return;
    recording = null;
    document.body.classList.remove('recording-keybind');
    document.removeEventListener('keydown', onKey, true);
    KB.syncNative(); // re-enable global shortcuts
    render();
  };
  const onKey = (e) => {
    if (!recording) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) return stopRecording();
    if (e.key === 'Backspace' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
      KB.setBind(recording, '');
      return stopRecording();
    }
    const combo = KB.comboFromEvent(e);
    if (!combo) return; // waiting for a non-modifier key
    const clash = KB.actionUsing(combo, recording);
    if (clash) {
      toast(`${t('That key is already used for')} ${t(clash.label)}`, 'error');
      return;
    }
    KB.setBind(recording, combo);
    toast(t('Keybind saved'));
    stopRecording();
  };
  page.onclick = (e) => {
    const k = e.target.closest('[data-kb]');
    if (k) {
      if (recording) stopRecording();
      recording = k.dataset.kb;
      document.body.classList.add('recording-keybind');
      KB.syncNative(true); // pause global shortcuts so pressing them here doesn't trigger actions
      const btn = page.querySelector(`[data-kb="${recording}"]`);
      btn.classList.add('recording');
      btn.innerHTML = `<em>${t('Press keys…')}</em>`;
      document.addEventListener('keydown', onKey, true);
      return;
    }
    const r = e.target.closest('[data-kb-reset]');
    if (r) {
      KB.setBind(r.dataset.kbReset, KB.ACTIONS.find((a) => a.id === r.dataset.kbReset).def);
      return render();
    }
    if (e.target.closest('[data-kb-reset-all]')) {
      KB.resetBinds();
      render();
    }
  };
  const onChange = () => { if (!recording) render(); };
  window.addEventListener('accord:keybinds', onChange);
  cleanup.push(stopRecording, () => window.removeEventListener('accord:keybinds', onChange));
  render();
}

function language(page) {
  const cur = LANGS[prefs.lang] ? prefs.lang : 'auto';
  // (a country code's flag: two regional-indicator letters)
  const flagOf = (cc) => (/^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '🌍');
  const detected = detectLang();
  const where = COUNTRY ? `${flagOf(COUNTRY)} ${COUNTRY}` : '';
  const opts = [
    ['auto', t('Automatic'), '🌐', `${t('Based on your location')}${where ? ` · ${where}` : ''} → ${LANGS[detected].name}`],
    ...Object.entries(LANGS).map(([code, l]) => [code, l.name, l.flag, l.en]),
  ];
  page.innerHTML = `<h2>${t('Language')}</h2>
    <p class="field-hint" style="margin:-8px 0 16px">${t('Choose the language ReTidl uses. The app will reload.')}</p>
    <div class="lang-list">
      ${opts.map(([code, name, flag, sub]) => `<label class="radio-card lang-card"><input type="radio" name="lang" value="${code}" ${cur === code ? 'checked' : ''}><span class="lang-flag">${flag}</span><div><b ${code === 'auto' ? '' : 'data-nt'}>${esc(name)}</b><small data-nt>${esc(sub)}</small></div><span class="radio"></span></label>`).join('')}
    </div>`;
  page.onchange = (e) => {
    if (e.target.name !== 'lang' || e.target.value === cur) return;
    prefs.lang = e.target.value;
    savePrefs();
    const next = prefs.lang === 'auto' ? detectLang() : prefs.lang;
    native?.setLang?.(next);
    if (next === LANG) return render(); // same language, nothing to reload
    location.reload();
  };
}

// Third-party work ReTidl uses, with the attribution each license asks for.
const CREDITS = [
  { name: 'Twemoji', what: 'Emoji graphics', by: '© Twitter, Inc. and other contributors', license: 'CC-BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', url: 'https://github.com/jdecked/twemoji' },
  { name: 'Twemoji Mozilla', what: 'Color emoji font (text boxes)', by: 'Mozilla, based on Twemoji by Twitter, Inc.', license: 'CC-BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', url: 'https://github.com/mozilla/twemoji-colr' },
  { name: 'Inter', what: 'Typeface', by: '© The Inter Project Authors (Rasmus Andersson)', license: 'SIL Open Font License 1.1', licenseUrl: '/fonts/Inter-OFL.txt', url: 'https://rsms.me/inter/' },
  { name: 'Emojibase', what: 'Emoji data & :shortcodes:', by: 'Miles Johnson', license: 'MIT', licenseUrl: 'https://github.com/milesj/emojibase/blob/master/LICENSE', url: 'https://emojibase.dev' },
  { name: 'Material Icons', what: 'Interface icons', by: 'Google', license: 'Apache 2.0', licenseUrl: 'https://www.apache.org/licenses/LICENSE-2.0', url: 'https://fonts.google.com/icons' },
  { name: 'KLIPY', what: 'GIF search', by: 'KLIPY', license: 'KLIPY API terms', licenseUrl: 'https://klipy.com', url: 'https://klipy.com' },
  { name: 'Cloudflare Realtime TURN', what: 'Call relay (IP protection)', by: 'Cloudflare, Inc.', license: 'Service', licenseUrl: 'https://developers.cloudflare.com/realtime/turn/', url: 'https://developers.cloudflare.com/realtime/turn/what-is-turn/' },
  { name: 'qrcode-generator', what: 'QR codes for invites', by: 'Kazuhiko Arase', license: 'MIT', licenseUrl: 'https://github.com/kazuhikoarase/qrcode-generator/blob/master/LICENSE', url: 'https://github.com/kazuhikoarase/qrcode-generator' },
  { name: 'jsQR', what: 'QR code scanning', by: 'Cosmo Wolfe', license: 'Apache 2.0', licenseUrl: 'https://github.com/cozmo/jsQR/blob/master/LICENSE', url: 'https://github.com/cozmo/jsQR' },
  { name: 'Socket.IO', what: 'Realtime connection', by: 'Guillermo Rauch and contributors', license: 'MIT', licenseUrl: 'https://github.com/socketio/socket.io/blob/main/LICENSE', url: 'https://socket.io' },
  { name: 'Express', what: 'Web server', by: 'OpenJS Foundation and contributors', license: 'MIT', licenseUrl: 'https://github.com/expressjs/express/blob/master/LICENSE', url: 'https://expressjs.com' },
  { name: 'Electron', what: 'Desktop app', by: 'OpenJS Foundation and contributors', license: 'MIT', licenseUrl: 'https://github.com/electron/electron/blob/main/LICENSE', url: 'https://www.electronjs.org' },
];

// Disable (deactivate) or delete your own account. Both log you out everywhere.
function removeAccount(del) {
  modal({
    title: del ? 'Delete Account' : 'Disable Account',
    desc: del
      ? t('Your account will be permanently deleted in 14 days. Until then it is disabled, and logging in cancels the deletion. After that, your profile, email and friends are removed; your messages stay but show as "Deleted User". Servers you own are handed to another member (or deleted if you are the only one).')
      : t("Your name and profile picture will be hidden, and nobody can message you or add you as a friend. You'll be logged out everywhere. Log in again any time to turn your account back on."),
    submit: del ? 'Delete Account' : 'Disable Account',
    danger: true,
    body: `<label class="field-label">${t('Password')}</label><input class="input" type="password" name="pw" required autocomplete="current-password">`,
    onSubmit: async (f) => {
      const r = await req(del ? 'account:delete' : 'account:deactivate', { password: f.pw.value });
      if (r.error) return r;
      // the server logs every device out; this one goes back to the login screen
    },
  });
}

// ---------------------------------------------------------------- authenticator app (TOTP)
const refreshAccount = () => setTimeout(() => section === 'account' && layer && render(), 150);
function totpSetup() {
  modal({
    title: 'Set Up Authenticator App',
    desc: t('Enter your password to continue.'),
    submit: 'Continue',
    body: `<label class="field-label">${t('Password')}</label><input class="input" type="password" name="pw" required autocomplete="current-password">`,
    onSubmit: async (f) => {
      const r = await req('totp:setup', { password: f.pw.value });
      if (r.error) return r;
      setTimeout(() => totpScan(r), 150);
    },
  });
}
async function totpScan({ secret, uri }) {
  const { qrDataUrl } = await import('./qr.js');
  const qr = await qrDataUrl(uri, 360).catch(() => null);
  modal({
    title: 'Scan the QR code',
    submit: 'Turn On',
    cls: 'totp-modal',
    body: `<ol class="totp-steps">
        <li>${t('Open your authenticator app (Google Authenticator, Microsoft Authenticator, Authy…) and add a new account.')}</li>
        <li>${t('Scan this QR code, or type the key below.')}</li>
      </ol>
      ${qr ? `<img class="totp-qr" src="${qr}" alt="${t('QR code for your authenticator app')}">` : ''}
      <div class="totp-key"><code data-nt>${esc(secret.match(/.{1,4}/g).join(' '))}</code><button type="button" class="btn btn-grey btn-sm" data-copy>${t('Copy')}</button></div>
      <label class="field-label">${t('Enter the 6-digit code from the app')}</label>
      <input class="input totp-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" required>`,
    onOpen: (f) => {
      f.querySelector('[data-copy]').onclick = () => copy(secret);
      f.code.oninput = () => { f.code.value = f.code.value.replace(/\D/g, '').slice(0, 6); };
    },
    onSubmit: async (f) => {
      const r = await req('totp:enable', { code: f.code.value });
      if (r.error) return r;
      refreshAccount();
      setTimeout(() => showBackupCodes(r.backupCodes, true), 150);
    },
  });
}
function showBackupCodes(codes, first) {
  modal({
    title: first ? 'Authenticator app is on' : 'New backup codes',
    desc: t("Save these backup codes somewhere safe. If you lose your phone, each one lets you log in once. You won't see them again."),
    submit: "I've saved them",
    cancel: '',
    cls: 'totp-modal',
    body: `<div class="backup-codes" data-nt>${codes.map((c) => `<code>${esc(c)}</code>`).join('')}</div>
      <button type="button" class="btn btn-grey btn-sm" data-copy>${icon('copy', 16)} ${t('Copy all')}</button>`,
    onOpen: (f) => { f.querySelector('[data-copy]').onclick = () => copy(codes.join('\n')); },
  });
}
function totpOff() {
  modal({
    title: 'Turn Off Authenticator App',
    desc: t('Enter your password and a code from your authenticator app (or a backup code).'),
    submit: 'Turn Off',
    danger: true,
    body: `<label class="field-label">${t('Password')}</label><input class="input" type="password" name="pw" required autocomplete="current-password">
      <label class="field-label">${t('Authenticator code or backup code')}</label><input class="input" name="code" autocomplete="one-time-code" maxlength="9" required>`,
    onSubmit: async (f) => {
      const r = await req('totp:disable', { password: f.pw.value, code: f.code.value });
      if (r.error) return r;
      toast(t('Authenticator app turned off'));
      refreshAccount();
    },
  });
}
function totpNewBackup() {
  modal({
    title: 'New backup codes',
    desc: t('Your old backup codes will stop working. Enter a code from your authenticator app to continue.'),
    submit: 'Continue',
    body: `<label class="field-label">${t('Authenticator code or backup code')}</label><input class="input" name="code" autocomplete="one-time-code" maxlength="9" required>`,
    onSubmit: async (f) => {
      const r = await req('totp:backup', { code: f.code.value });
      if (r.error) return r;
      refreshAccount();
      setTimeout(() => showBackupCodes(r.backupCodes, false), 150);
    },
  });
}

// 10-12 account → 13+ account: keep the parent's email, or verify a new one first. The parent is always emailed.
function convertAccount() {
  const done = () => { toast(t('Your account is now a 13+ account.')); if (section === 'account' && layer) render(); };
  modal({
    title: 'Convert to a 13+ account',
    submit: 'Continue',
    body: `<p class="modal-text">${t('Which email should your account use from now on?')}</p>
      <label class="radio-card"><input type="radio" name="how" value="keep" checked>${icon('mail', 24)}<div><b>${t('Keep old e-mail and convert')}</b><small>${esc(t("Keep using {email}. Login codes keep going there.", { email: S.me.email || '' }))}</small></div><span class="radio"></span></label>
      <label class="radio-card"><input type="radio" name="how" value="new">${icon('plus', 24)}<div><b>${t('Connect a new e-mail and convert')}</b><small>${t("Use your own email. We'll send a code to it first.")}</small></div><span class="radio"></span></label>
      <label class="check-row"><input type="checkbox" name="age"><span>${t('I am 13 or older.')}</span></label>
      <div class="field-hint">${t('Your parent will get an email saying the account was converted.')}</div>`,
    onSubmit: async (f) => {
      if (!f.age.checked) return { error: t('Please confirm that you are 13 or older.') };
      if (f.how.value === 'keep') {
        const r = await req('convert:finish', { confirm13: true, lang: LANG });
        if (r.error) return r;
        return done();
      }
      setTimeout(() => newEmailStep(done), 150);
    },
  });
}
function newEmailStep(done) {
  modal({
    title: 'Connect a new e-mail',
    submit: 'Send Code',
    body: `<label class="field-label">${t('Email')}</label><input class="input" name="email" type="email" autocomplete="email" required>`,
    onSubmit: async (f) => {
      const email = f.email.value.trim();
      const r = await req('convert:start', { email, lang: LANG });
      if (r.error) return r;
      setTimeout(() => modal({
        title: 'Check your email',
        submit: 'Convert',
        body: `<p class="modal-text">${esc(t('We sent a 6-digit code to {email}.', { email }))}</p><label class="field-label">${t('Code')}</label><input class="input" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" required>`,
        onSubmit: async (g) => {
          const x = await req('convert:finish', { ticket: r.ticket, code: g.code.value, confirm13: true, lang: LANG });
          if (x.error) return x;
          done();
        },
      }), 150);
    },
  });
}

// Add or change the account email: enter the address, then the code we email to it.
function changeEmail() {
  modal({
    title: S.me.email ? 'Change your email' : 'Add an email',
    desc: 'We will send a 6-digit code to confirm it.',
    submit: 'Send Code',
    body: `<label class="field-label">Email</label><input class="input" type="email" name="email" required autocomplete="email" spellcheck="false" autofocus>`,
    onSubmit: async (f) => {
      const email = f.email.value.trim();
      const r = await req('email:start', { email, lang: LANG });
      if (r.error) return r;
      setTimeout(() => emailCode(r.ticket, email), 50);
    },
  });
}
function emailCode(ticket, email) {
  modal({
    title: 'Check your email',
    desc: t('We sent a 6-digit code to {email}.', { email }),
    submit: 'Verify',
    body: `<label class="field-label">Code</label><input class="input auth-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" required autofocus>
      <div class="field-hint"><a data-resend-code>${t('Resend code')}</a></div>`,
    onSubmit: async (f) => {
      const r = await req('email:verify', { ticket, code: f.code.value });
      if (r.error) return r;
      toast(t('Email verified'));
      setTimeout(() => section === 'account' && layer && render(), 150);
    },
  });
  const link = document.querySelector('[data-resend-code]');
  if (link) link.onclick = async () => {
    const r = await req('code:resend', { ticket });
    toast(r.error ? r.error : t('Code sent'), r.error ? 'error' : undefined);
  };
}

// Devices: every place this account is logged in, with a way to log each one out.
function parseUA(ua = '') {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : null;
  const client = /Electron\//.test(ua) ? 'ReTidl Desktop' : /Edg(A|iOS)?\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera'
    : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome'
    : /Safari/.test(ua) ? 'Safari' : null;
  return { os, client, mobile: /iPhone|iPad|Android|Mobile/.test(ua) };
}
function place(x) {
  let country = x.country;
  try { if (country) country = new Intl.DisplayNames([LOCALE || 'en'], { type: 'region' }).of(country); } catch {}
  const parts = [x.city, x.region !== x.city ? x.region : null, country].filter(Boolean);
  return parts.length ? parts.join(', ') : t('Unknown location');
}
function ago(ts) {
  if (!ts) return '';
  const rtf = new Intl.RelativeTimeFormat(LOCALE || 'en', { numeric: 'auto' });
  const s = (ts - Date.now()) / 1000;
  for (const [unit, n] of [['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(s) >= n) return rtf.format(Math.round(s / n), unit);
  return rtf.format(0, 'minute');
}
function devices(page) {
  let list = null;
  const row = (x) => {
    const d = parseUA(x.ua);
    const name = [d.os, d.client].filter(Boolean).join(' · ') || t('Unknown device');
    const status = x.current ? `<span class="dev-now">${t('This device')}</span>` : x.online ? `<span class="dev-now">${t('Active now')}</span>` : esc(ago(x.lastSeen));
    return `<div class="dev-row">
      <div class="dev-icon">${icon(d.mobile ? 'smartphone' : 'computer', 22)}</div>
      <div class="dev-info"><b data-nt>${esc(name)}</b><span><span data-nt>${esc(place(x))}</span> · ${status}</span></div>
      ${x.current ? '' : `<button class="dev-x" data-revoke="${esc(x.id)}" data-tip="${t('Log out this device')}" aria-label="${t('Log out this device')}">${icon('close', 18)}</button>`}
    </div>`;
  };
  const draw = () => {
    const cur = list?.filter((x) => x.current) || [];
    const other = list?.filter((x) => !x.current) || [];
    page.innerHTML = `<h2>${t('Devices')}</h2>
      <p class="field-hint" style="margin:-8px 0 20px">${t("Here are all the devices that are currently logged in with your ReTidl account. If you see an entry you don't recognize, log out of that device and change your password immediately.")}</p>
      ${!list ? `<div class="field-hint">${t('Loading…')}</div>` : `
      <h3>${t('Current Device')}</h3>
      <div class="dev-list">${cur.map(row).join('')}</div>
      <h3 style="margin-top:24px">${t('Other Devices')}</h3>
      <div class="dev-list">${other.length ? other.map(row).join('') : `<div class="field-hint">${t('No other devices are logged in.')}</div>`}</div>
      ${other.length ? `<div class="settings-divider"></div>
        <h3>${t('Log out of all known devices')}</h3>
        <p class="field-hint" style="margin:-4px 0 12px">${t("You'll have to log back in on all logged-out devices.")}</p>
        <button class="btn btn-red-outline btn-sm" data-act="revoke-all">${t('Log Out All Other Devices')}</button>` : ''}`}
      <p class="field-hint" style="margin-top:24px">${t('Locations are approximate and based on the network each device connects from.')}</p>`;
  };
  const load = async () => {
    const r = await req('sessions:list');
    if (r.error) return toast(r.error, 'error');
    list = r.sessions;
    draw();
  };
  page.onclick = async (e) => {
    const rv = e.target.closest('[data-revoke]');
    if (rv) {
      const r = await req('sessions:revoke', { id: rv.dataset.revoke });
      if (r.error) toast(r.error, 'error');
      return load();
    }
    if (e.target.closest('[data-act="revoke-all"]')) {
      if (!(await confirmModal({ title: 'Log Out All Other Devices', body: "You'll have to log back in on all logged-out devices.", submit: 'Log Out', danger: true }))) return;
      const r = await req('sessions:revokeOthers');
      if (r.error) toast(r.error, 'error');
      else toast(t('Logged out of all other devices'));
      load();
    }
  };
  draw();
  load();
}

/** Settings → Profiles: "Server profiles", one of your saved profiles worn in each server (Tide Plus and Tide Pro) */
function serverProfilesHTML() {
  // (without Tide Plus, only the servers at boost level 3, where everyone may)
  const tiered = (S.me.sub?.tier || 0) >= 2;
  const servers = Object.values(S.servers || {}).filter((s) => s.members?.includes(S.me.id) && (tiered || s.boost?.perks?.profilesForAll)).sort((a, b) => a.name.localeCompare(b.name));
  const head = `<div class="sp-card-h">${icon('layers', 16)} <b>${t('Server profiles')}</b></div>`;
  if (!servers.length) return tiered ? "" : `<div class="pf-card sp-card">${head}<p class="field-hint">${t('With Tide Plus or Tide Pro you can wear a different profile in each server: another name, picture, banner, colours, frame and bio, from your Fast-Change profiles.')}</p><button type="button" class="btn btn-brand btn-sm" data-sp-upsell>${t('See Tide Plus')}</button></div>`;
  const slots = S.me.profileSlots || [];
  const opts = (sid) => {
    const on = S.me.serverSlots?.[sid];
    return `<option value="" ${on === undefined ? 'selected' : ''}>${esc(t('My normal profile'))}</option>` + slots.map((x, i) => x.filled && !x.locked ? `<option value="${i}" ${on === i ? 'selected' : ''}>${esc(`${t('Profile {n}', { n: i + 1 })}${x.name ? ' · ' + x.name : ''}`)}</option>` : '').join('');
  };
  return `<div class="pf-card sp-card">${head}<p class="field-hint">${t('Pick which of your profiles you wear in each server. Make more with Fast-Change above: whatever you edit below is saved on the profile you are on.')}</p>
    <div class="sp-rows">${servers.map((s) => `<label class="sp-row"><span class="sp-srv">${s.icon ? `<img src="${esc(s.icon)}" alt="">` : esc(s.name.slice(0, 2))}</span><span class="sp-name" data-nt>${esc(s.name)}</span><select class="input" data-sp-server="${s.id}">${opts(s.id)}</select></label>`).join('')}</div></div>`;
}

function credits(page) {
  const link = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>`;
  page.innerHTML = `<h2>${t('Credits')}</h2>
    <p class="field-hint" style="margin:-8px 0 20px">${t('ReTidl is built with these great open-source projects and services. Thank you!')}</p>
    <div class="credit-community credit-fork">
      <div class="cc-icon">${icon('logo', 30)}</div>
      <div><div class="credit-top"><b>${t('A fork of UnTidl')}</b><span class="credit-what">${t('Developed in China')} 🇨🇳</span></div>
        <div class="credit-by">${t('UnTidl is an open-source project by Mwixy.')}</div>
        <p>${t('ReTidl is built on UnTidl’s code, with a new look and more languages. Like UnTidl, it is open source under the AGPL-3.0 license.')}</p>
        <div class="credit-links">${link('https://github.com/Mwixy/untidl', t('UnTidl on GitHub'))}${link('https://github.com/mingyue-lee/ReTidl', t('ReTidl on GitHub'))}</div></div>
    </div>
    <div class="credit-community">
      <div class="cc-icon">${icon('friends', 30)}</div>
      <div><div class="credit-top"><b>${t('The Community')}</b><span class="credit-what">${t('The reason ReTidl exists')}</span></div>
        <div class="credit-by">${t('Everyone who uses ReTidl. You.')}</div>
        <p>${t('You asked for the features, found the bugs, invited your friends, and made this place feel alive. Most of what you see here started as a message from one of you.')}</p>
        <p class="cc-thanks">${t('ReTidl is not built for a community. It is built by one. Thank you for building it with us.')}</p></div>
    </div>
    <div class="credits">
      ${CREDITS.map((c) => `<div class="credit">
        <div class="credit-top"><b data-nt>${esc(c.name)}</b><span class="credit-what">${esc(t(c.what))}</span></div>
        <div class="credit-by" data-nt>${esc(c.by)}</div>
        <div class="credit-links"><span class="credit-license">${link(c.licenseUrl, c.license)}</span>${link(c.url, t('Website'))}</div>
      </div>`).join('')}
    </div>
    <p class="field-hint" style="margin-top:20px">${t('The logo, sounds and default avatars come from UnTidl, by Mwixy.')} <button type="button" class="glow-at" data-at data-nt aria-label="The @ Orbit">@</button></p>`;
  page.onclick = (e) => { if (e.target.closest('[data-at]')) openAtOrbit(); };
}

// The @ Orbit, full screen over the app. Closes with the button, Escape, or Escape inside the animation.
export function openAtOrbit() {
  if (document.querySelector('.at-overlay')) return;
  const el = h(`<div class="at-overlay" role="dialog" aria-label="The @ Orbit">
    <iframe src="/at" title="The @ Orbit"></iframe>
    <button type="button" class="at-close" aria-label="${t('Close')}">${icon('close', 22)}</button>
  </div>`);
  const close = () => { el.remove(); removeEventListener('keydown', onKey, true); removeEventListener('message', onMsg); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const onMsg = (e) => { if (e.origin === location.origin && e.data === 'untidl:at-close') close(); };
  el.querySelector('.at-close').onclick = close;
  addEventListener('keydown', onKey, true);
  addEventListener('message', onMsg);
  document.body.append(el);
  el.querySelector('iframe').focus();
}

function advanced(page) {
  // (in the phone app: the older web looks, folded away at the very bottom; the app opens in Native again next time)
  const older = window.accordMobile?.uiModes && ['native', 'page'].includes(window.accordMobile?.shell) ? `<div class="settings-divider"></div>
    <details class="older-looks"><summary>${t('Older app looks')}</summary>
      <p class="field-hint">${t('Phone web gets no new updates: new features only come to the new look. It will stop working on 1 January 2027, and ReTidl will then open in the new look.')}</p>
      <div class="ui-looks">${UI_LOOKS.filter(([k]) => k !== 'native').map(([k, name, hint]) => `<button type="button" class="ui-look" data-uilook="${k}"><img src="/img/looks/${k}.jpg" alt="" loading="lazy" draggable="false"><span><b>${t(name)}</b><small>${t(hint)}</small></span></button>`).join('')}</div>
    </details>` : '';
  page.innerHTML = `<h2>Advanced</h2>
    <div class="ac-field"><div><h5>Clear local cache</h5><span>Resets read markers, layout and preferences on this device.</span></div><button class="btn btn-red-outline btn-sm" data-act="clear">Clear</button></div>${older}`;
  page.onclick = async (e) => {
    const look = e.target.closest('[data-uilook]')?.dataset.uilook;
    if (look) {
      if (await confirmModal({ title: t('Use an older look?'), body: t('Phone web gets no new updates: new features only come to the new look. It will stop working on 1 January 2027, and ReTidl will then open in the new look.'), submit: t('Use it') })) window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'uiMode', mode: look }));
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'clear' && (await confirmModal({ title: 'Clear local cache', body: 'This resets preferences on this device. You will stay logged in.', submit: 'Clear', danger: true }))) {
      const token = localStorage.getItem('accord.token');
      localStorage.clear();
      localStorage.setItem('accord.token', token);
      location.reload();
    }
  };
}

// The phone app's look (only in the app, from 1.4: accordMobile.uiModes): its native screens, this page made for
// phones, or this page as a phone's browser shows it. The app switches and remembers it (mobile/src/lib/data.js).
const UI_LOOKS = [['native', 'Native', 'The app\'s own screens, like other iPhone and Android apps. New features come here.', 'smartphone'], ['web', 'Phone web', 'No new updates. Stops working on 1 January 2027.', 'layers']];
// (the one we suggest: the native screens on iPhone, this page made for phones on Android; mobile/src/components/LookPicker.js)
const lookBest = () => 'native'; // (Native, on iPhone and Android alike)
/** the looks, in a window of their own (from the top of Chats in the phone app's web looks: public/js/app.js) */
export function openLookModal() {
  const m = modal({
    title: t('App look'), footer: false, cls: 'look-modal',
    body: `<p class="field-hint" style="margin:-4px 0 16px">${t('How the ReTidl app looks on this phone.')}</p>${appLookHTML().replace(/<h2>[\s\S]*?<\/p>/, '').replace('<div class="settings-divider"></div>', '')}`,
    onOpen: (f) => f.addEventListener('click', (e) => {
      const look = e.target.closest('[data-uilook]')?.dataset.uilook;
      if (!look) return;
      m.close?.();
      if (look !== uiLook()) window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'uiMode', mode: look }));
    }),
  });
}
const uiLook = () => { const a = window.accordMobile; return a?.shell === 'native' ? 'native' : a?.browser ? 'browser' : 'web'; };
const appLookHTML = () => (!window.accordMobile?.uiModes ? '' : `<h2>${t('App look')}</h2>
  <p class="field-hint" style="margin:-8px 0 14px">${t('How the ReTidl app looks on this phone.')}</p>
  <div class="ui-looks">${UI_LOOKS.map(([k, name, hint]) => `<button type="button" class="ui-look ${uiLook() === k ? 'active' : ''}" data-uilook="${k}" aria-pressed="${uiLook() === k}">${k === lookBest() ? `<em class="ui-look-best">${t('Recommended')}</em>` : ''}<img src="/img/looks/${k}.jpg" alt="" loading="lazy" draggable="false"><span><b>${uiLook() === k ? icon('check', 15) : ''}${t(name)}</b><small>${t(hint)}</small></span></button>`).join('')}</div>
  <div class="settings-divider"></div>`);

// Themes: pick one of the built-in color themes (saved on this device).
let themeEditorOpen = false; // the colour editor shows once "Custom theme" is chosen (or your colours already are custom)
function themes(page) {
  const draw = () => {
    const cur = TH.currentPreset();
    if (!cur) themeEditorOpen = true;
    const theme = TH.currentTheme();
    const auto = TH.isAuto();
    const big = (id, label, ic) => {
      const c = TH.presetTheme(id);
      const on = !auto && cur === id;
      return `<button class="theme-big ${on ? 'active' : ''}" data-preset="${id}" aria-pressed="${on}" style="--tb-bg:${c['bg-1']};--tb-side:${c['bg-2']};--tb-text:${c['text-strong']};--tb-muted:${c.muted};--tb-brand:${c.brand}">
        <span class="tb-art"><span class="tb-side"><i></i><i></i><i></i></span><span class="tb-chat"><i></i><i></i><i style="width:45%"></i><b></b></span></span>
        <span class="tb-name">${icon(ic, 18)}<span>${t(label)}</span>${on ? icon('check', 16) : ''}</span>
      </button>`;
    };
    page.innerHTML = `${['native', 'page'].includes(window.accordMobile?.shell) ? '' : appLookHTML()}<h2>${t('Themes')}</h2>
      <p class="field-hint" style="margin:-8px 0 20px">${t('Pick a look for ReTidl. Your choice is saved on this device.')}</p>
      <div class="theme-bigs">${big('light', 'Light', 'sun')}${big('graphite', 'Dark', 'moon')}</div>
      <label class="toggle-row theme-auto"><div><div class="tr-label">${t('Automatic')}</div><div class="tr-desc">${t('Light or dark with your phone or computer, changing by itself when it does.')}</div></div><input type="checkbox" data-theme-auto ${auto ? 'checked' : ''}><span class="switch"></span></label>
      <h3 class="theme-more">${t('More themes')}</h3>
      <div class="theme-grid">${TH.PRESETS.map((p) => {
        const c = TH.presetTheme(p.id);
        return `<button class="theme-card ${cur === p.id ? 'active' : ''}" data-preset="${p.id}" aria-pressed="${cur === p.id}">
          <span class="tc-preview" style="background:${c['bg-1']}">
            <span class="tc-rail" style="background:${c['bg-3']}"><i style="background:${c.brand}"></i><i style="background:${c['bg-1']}"></i><i style="background:${c['bg-1']}"></i></span>
            <span class="tc-side" style="background:${c['bg-2']}"><i style="background:${c.muted}"></i><i style="background:${c.muted}"></i><i style="background:${c.muted}"></i></span>
            <span class="tc-chat">
              <span class="tc-msg"><b style="background:${c.brand}"></b><span><i style="background:${c['text-strong']};width:40%"></i><i style="background:${c.text};width:80%"></i></span></span>
              <span class="tc-msg"><b style="background:${c.link}"></b><span><i style="background:${c['text-strong']};width:30%"></i><i style="background:${c.text};width:65%"></i></span></span>
              <span class="tc-input" style="background:${c['bg-input']}"></span>
            </span>
          </span>
          <span class="tc-name"><span data-nt>${esc(p.name)}</span>${cur === p.id ? icon('check', 16) : ''}</span>
        </button>`;
      }).join('')}
        <button class="theme-card tc-custom ${themeEditorOpen ? 'active' : ''}" data-act="theme-custom" aria-pressed="${themeEditorOpen}">
          <span class="tc-preview">${icon('edit', 30)}</span>
          <span class="tc-name"><span>${t('Custom theme')}</span>${themeEditorOpen ? icon('check', 16) : ''}</span>
        </button></div>
      ${!themeEditorOpen ? '' : `<div class="settings-divider"></div>
      <div class="tk-head"><h3>${t('Your own theme')}${cur ? '' : ` <span class="flag f-blue">${t('Custom')}</span>`}</h3><button class="btn btn-grey btn-sm" data-act="theme-reset">${t('Back to the default look')}</button></div>
      <p class="field-hint" style="margin:-4px 0 12px">${t('Change any color. Pick a theme above to start from it, then adjust. Changes show right away and are saved on this device.')}</p>
      ${TH.THEME_GROUPS.map(([group, rows]) => `<h4 class="th-group">${t(group)}</h4><div class="th-colors">${rows.map(([k, label]) => `<label class="th-color"><input type="color" data-color="${k}" value="${theme[k]}"><span class="th-label">${t(label)}</span><input class="th-hex" data-hex="${k}" value="${theme[k]}" maxlength="7" spellcheck="false" aria-label="${t(label)}"></label>`).join('')}</div>`).join('')}`}`;
  };
  // a color changed: apply it, keep the picker open (so no redraw), and take the "active" mark off the themes
  const change = (key, hex, from) => {
    if (!TH.isHex(hex)) return;
    TH.setColor(key, hex);
    const other = from.dataset.color ? $(`[data-hex="${key}"]`, page) : $(`[data-color="${key}"]`, page);
    if (other) other.value = hex.toLowerCase();
    const cur = TH.currentPreset();
    page.querySelectorAll('.theme-card[data-preset]').forEach((c) => c.classList.toggle('active', c.dataset.preset === cur));
  };
  page.oninput = (e) => {
    if (e.target.dataset.color) change(e.target.dataset.color, e.target.value, e.target);
    if (e.target.dataset.hex) { let v = e.target.value.trim(); if (v && v[0] !== '#') v = '#' + v; change(e.target.dataset.hex, v, e.target); }
  };
  page.onchange = (e) => { if (e.target.dataset.hex || e.target.dataset.color) draw(); }; // (finished with a color: tidy the page)
  page.onclick = (e) => {
    if (e.target.closest('[data-theme-auto]')) return setTimeout(() => { TH.setAuto(e.target.closest('[data-theme-auto]').checked); draw(); }, 0);
    const look = e.target.closest('[data-uilook]')?.dataset.uilook;
    if (look) return void (look !== uiLook() && window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'uiMode', mode: look })));
    if (e.target.closest('[data-act=theme-reset]')) { TH.pickPreset('graphite'); themeEditorOpen = false; return draw(); }
    if (e.target.closest('[data-act=theme-custom]')) {
      themeEditorOpen = true;
      draw();
      return page.querySelector('.th-group')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    const p = e.target.closest('[data-preset]');
    if (!p) return;
    TH.pickPreset(p.dataset.preset);
    themeEditorOpen = false; // a ready-made theme was chosen: the editor goes away again
    draw();
  };
  draw();
}

/**
 * Forgot your password: a code to your email (or from your authenticator app), then a new password. The other devices
 * are logged out.
 */
function resetPassword() {
  const me = S.me;
  const canMail = !!me.email, canApp = !!me.totp;
  if (!canMail && !canApp) return toast(t('Add an email address first, or use your authenticator app.'), 'error');
  const pick = (how) => modal({
    title: t('Reset your password'),
    desc: how === 'email' ? t('We sent a 6-digit code to your email.') : t('Open your authenticator app and enter its code.'),
    submit: t('Reset Password'),
    body: `<label class="field-label">${t(how === 'email' ? 'Code from the email' : 'Authenticator code')}</label>
      <input class="input big code-input" name="code" required inputmode="numeric" autocomplete="one-time-code" maxlength="${how === 'email' ? 6 : 10}" spellcheck="false">
      ${how === 'email' && canApp ? `<div class="field-hint"><a href="#" data-other>${t('Use my authenticator app instead')}</a></div>` : how === 'app' && canMail ? `<div class="field-hint"><a href="#" data-other>${t('Send a code to my email instead')}</a></div>` : ''}
      <label class="field-label">${t('New Password')}</label><input class="input" type="password" name="next" required minlength="6" autocomplete="new-password">
      <label class="field-label">${t('Confirm New Password')}</label><input class="input" type="password" name="conf" required autocomplete="new-password">
      <label class="check-row"><input type="checkbox" name="others" checked><span>${t('Log out my other devices')}</span></label>`,
    onOpen: async (f, api) => {
      f.querySelector('[data-other]')?.addEventListener('click', (ev) => { ev.preventDefault(); api.close?.(); start(how === 'email' ? 'app' : 'email'); });
      f._ticket = null;
      if (how === 'email') {
        const r = await req('password:reset:start', { how: 'email', lang: document.documentElement.lang === 'tr' ? 'tr' : 'en' });
        if (r.error) { toast(t(r.error), 'error'); return api.close?.(); }
        f._ticket = r.ticket;
        const d = f.closest('.modal')?.querySelector('.modal-head p');
        if (d) d.textContent = t('We sent a 6-digit code to {email}.', { email: r.email });
      }
    },
    onSubmit: async (f) => {
      if (f.next.value !== f.conf.value) return { error: t('Passwords do not match!') };
      if (how === 'email' && !f._ticket) return { error: t('The code is still being sent. Wait a moment.') };
      const r = await req('password:reset:finish', { ticket: f._ticket, code: f.code.value, next: f.next.value, logoutOthers: f.others.checked });
      if (r.error) return { error: t(r.error) };
      toast(t('Your password was reset.'));
      return r;
    },
  });
  const start = (how) => pick(how);
  start(canMail ? 'email' : 'app');
}

function toggle(key, label, desc = '') {
  return `<label class="toggle-row"><div><div class="tr-label">${label}</div>${desc ? `<div class="tr-desc">${desc}</div>` : ''}</div><input type="checkbox" data-toggle="${key}" ${prefs[key] ? 'checked' : ''}><span class="switch"></span></label>`;
}

/** Change the username (the real one, after the @): once every 14 days, and it needs the password. */
function changeUsername() {
  const next = (S.me.usernameChangedAt || 0) + 14 * 86400e3;
  if (next > Date.now()) return toast(t('You changed your username recently. You can change it again on {date}.', { date: new Date(next).toLocaleDateString(LANG === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'long' }) }), 'error');
  modal({
    title: 'Change Username',
    desc: esc(t('You can change your username once every 14 days. Your old one is kept for you for 14 days, then anyone can take it. Old @mentions of you stop pointing to you.')),
    submit: 'Change Username',
    body: `<label class="field-label">${t('New username')}</label>
      <input class="input" name="username" maxlength="32" required autocomplete="off" spellcheck="false" data-no-emoji value="${esc(S.me.username)}">
      <p class="field-hint">${t('2-32 characters: letters, numbers, _ and . only.')}</p>
      <label class="field-label">${t('Current Password')}</label>
      <input class="input" type="password" name="password" required autocomplete="current-password">`,
    onOpen: (f) => { f.username.oninput = () => { f.username.value = f.username.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''); }; f.username.select(); },
    onSubmit: async (f) => {
      const r = await req('user:username', { username: f.username.value, password: f.password.value });
      if (r.error) return { error: t(r.error) };
      Object.assign(S.me, r);
      const span = document.querySelector('[data-username]');
      if (span) span.textContent = r.username;
      toast(t('Your username is now {name}.', { name: r.username }));
    },
  });
}
