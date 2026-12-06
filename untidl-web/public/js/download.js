// Home → Download: the desktop app page.
import { esc } from './util.js';
import { icon } from './icons.js';
import { t, LOCALE } from './i18n.js';

const isWindows = /Windows/.test(navigator.userAgent);
const isPhone = /iPhone|iPad|Android|Mobile/.test(navigator.userAgent);
const isIOS = /iPhone|iPad/.test(navigator.userAgent);

export async function renderDownloadPage(section) {
  const feature = (ic, title, text) => `<div class="dlp-feature"><span class="dlp-f-ic">${icon(ic, 22)}</span><div><b>${t(title)}</b><p>${t(text)}</p></div></div>`;
  section.innerHTML = `<div class="dlp ${isPhone ? 'on-phone' : ''}">
    <div class="dlp-hero">
      <img class="dlp-logo" src="/apple-touch-icon.png" alt="">
      <h1>${t('Get ReTidl for Windows')}</h1>
      <p>${t('The ReTidl desktop app has everything from the website, plus features made for gaming.')}</p>
      ${window.accordNative ? `<div class="dlp-have">${icon('check', 18)} ${t("You're using the ReTidl desktop app.")}</div>` : ''}
      <div class="dlp-cta"><a class="btn btn-brand dlp-btn" href="/download/windows" download data-dl>${icon('computer', 22)} ${t('Download for Windows')}</a><div class="dlp-meta" data-meta>${t('Windows 10 and 11 · 64-bit')}</div></div>
      ${!isWindows && !window.accordNative ? `<div class="dlp-warn">${icon('warning', 16)} ${t("The desktop app is for Windows. You're on another system, so keep using ReTidl in your browser for now.")}</div>` : ''}
    </div>

    <div class="dlp-features">
      ${feature('layers', 'Game overlay', 'See who is talking and answer calls without leaving your game.')}
      ${feature('phone', 'Better calls', 'Clearer voice and screen sharing that keeps working while you play.')}
      ${feature('keyboard', 'Keybinds that work everywhere', 'Mute, deafen and answer calls with your keyboard, even in a game.')}
      ${feature('bell', 'Notifications & tray', 'Get notified about messages and calls, and keep ReTidl running in the tray.')}
    </div>

    <div class="dlp-cols">
      <div class="dlp-card">
        <h3>${t('How to install')}</h3>
        <ol class="dlp-steps">
          <li>${t('Click Download for Windows and open the downloaded file.')}</li>
          <li>${t('If Windows shows "Windows protected your PC", click More info and then Run anyway. This appears because the app is new and not signed yet.')}</li>
          <li>${t('ReTidl installs in a few seconds and opens by itself. Log in with your usual account.')}</li>
          <li>${t('Right-click the icon on your taskbar and choose Pin to taskbar.')}</li>
        </ol>
      </div>
      <div class="dlp-card dlp-card-phone">
        <h3>${t('On your phone')}</h3>
        ${window.accordMobile?.platform === 'ios' ? `<div class="dlp-have">${icon('check', 18)} ${t("You're using the ReTidl iPhone app.")}</div>` : `
        <p>${t('ReTidl for Android: calls that ring like real calls, message notifications, and calls that keep going in the background.')}</p>
        ${window.accordMobile
          ? `<div class="dlp-have">${icon('check', 18)} ${t("You're using the ReTidl Android app.")}</div>`
          : `<div class="dlp-cta dlp-cta-android"><a class="btn btn-brand dlp-btn" href="/download/android" download data-apk>${icon('smartphone', 22)} ${t('Download for Android')}</a><div class="dlp-meta" data-apk-meta>${t('Android 7 or newer')}</div></div>
        ${window.accordMobile ? '' : `<ul class="dlp-steps">
          <li>${t('Open the downloaded file. If your phone asks, allow installing from this source: that appears for apps that are not from the Play Store.')}</li>
          <li>${t('Log in, and allow notifications and the microphone.')}</li>
        </ul>`}`}
        <p><b>iPhone:</b> ${t('the ReTidl iPhone app is in public beta on TestFlight. Anyone can join.')}</p>
        <div class="dlp-cta"><a class="btn btn-brand dlp-btn" href="https://testflight.apple.com/join/J8exJKhn" target="_blank" rel="noopener">${icon('smartphone', 22)} ${t('Join on TestFlight')}</a><div class="dlp-meta"><a href="/ios" target="_blank" rel="noopener">${t('How to install and update')}</a></div></div>
        ${isPhone && isIOS ? `<div class="dlp-have">${icon('smartphone', 18)} ${t('You are on an iPhone or iPad right now.')}</div>` : ''}`}
      </div>
    </div>
    <p class="dlp-fine">${t('Mac and Linux versions are not available yet.')}</p>
  </div>`;

  // version, size and date of the newest installer
  const meta = section.querySelector('[data-meta]');
  const unavailable = () => {
    if (!meta) return;
    meta.textContent = t('The desktop app is not available yet.');
    section.querySelector('[data-dl]').classList.add('disabled');
  };
  try {
    const res = await fetch('/download/info?app=2', { cache: 'no-store' });
    const info = res.ok ? await res.json() : { available: false };
    if (!meta) return;
    const apkMeta = section.querySelector('[data-apk-meta]');
    if (apkMeta) {
      if (info.android?.available) {
        const d = new Date(info.android.updatedAt).toLocaleDateString(LOCALE, { dateStyle: 'medium' });
        apkMeta.innerHTML = `${esc(t('Version {v}', { v: info.android.version }))} · ${(info.android.size / 1048576).toFixed(0)} MB · ${esc(t('Updated {date}', { date: d }))}<br>${t('Android 7 or newer')}`;
      } else {
        apkMeta.textContent = t('The Android app is not available yet.');
        section.querySelector('[data-apk]')?.classList.add('disabled');
      }
    }
    if (!info.available) return unavailable();
    const date = new Date(info.updatedAt).toLocaleDateString(LOCALE, { dateStyle: 'medium' });
    meta.innerHTML = `${esc(t('Version {v}', { v: info.version }))} · ${(info.size / 1048576).toFixed(0)} MB · ${esc(t('Updated {date}', { date }))}<br>${t('Windows 10 and 11 · 64-bit')}`;
  } catch {
    unavailable();
  }
}
