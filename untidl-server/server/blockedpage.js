// The page a shut-out device or network gets (instead of a bare "403 Forbidden"): that UnTidl is blocked here, why
// and until when (a device: the reason of its own account's ban; a network: no account's details, as it may be shared
// by someone else), and how to reach support (email: a blocked device can't log in to open a ticket), with a
// reference the staff can look up. English and Turkish, by the browser's language. See index.js and guard.js hardBlocked.
const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

module.exports = function blockedPage(info, permanentAt) {
  const net = info?.kind === 'network';
  const forever = !info?.until || info.until >= permanentAt;
  const until = forever ? null : new Date(info.until);
  const day = (lang) => until && until.toLocaleDateString(lang === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' });
  const ref = info?.ref || '';
  const reason = !net && info?.reason ? info.reason : '';
  const mail = (lang) => `mailto:support@${SITE_HOST}?subject=${encodeURIComponent(lang === 'tr' ? `Engel itirazı (${ref})` : `Block appeal (${ref})`)}`;
  const T = {
    en: {
      title: net ? 'This network is blocked from UnTidl' : 'This device is blocked from UnTidl',
      lead: net ? 'An account that was banned from UnTidl used this internet connection, so UnTidl is blocked on it.' : 'An account on this device was banned from UnTidl for breaking the Terms of Service.',
      reason: 'Reason', time: 'How long', timeV: until ? `Until ${day('en')}` : 'Permanently',
      help: 'Think this is a mistake?', helpT: 'Email us and tell us what happened. Include the reference below so we can find it. You don\'t need to log in.',
      btn: 'Email support', ref: 'Reference', rules: 'Terms of Service', privacy: 'Privacy Policy', safety: 'Child Safety',
    },
    tr: {
      title: net ? "Bu ağdan UnTidl'a erişim engellendi" : "Bu cihazdan UnTidl'a erişim engellendi",
      lead: net ? "UnTidl'dan yasaklanan bir hesap bu internet bağlantısını kullandığı için UnTidl bu ağda engellendi." : "Bu cihazdaki bir hesap, Hizmet Şartlarını ihlal ettiği için UnTidl'dan yasaklandı.",
      reason: 'Neden', time: 'Süre', timeV: until ? `${day('tr')} tarihine kadar` : 'Kalıcı olarak',
      help: 'Bunun bir hata olduğunu mu düşünüyorsun?', helpT: 'Bize e-posta gönder ve ne olduğunu anlat. Bulabilmemiz için aşağıdaki referansı da ekle. Giriş yapman gerekmez.',
      btn: 'Destek ekibine yaz', ref: 'Referans', rules: 'Hizmet Şartları', privacy: 'Gizlilik Politikası', safety: 'Çocuk Güvenliği',
    },
  };
  const part = (lang) => {
    const t = T[lang];
    return `<section lang="${lang}">
  <div class="ic">!</div>
  <h1>${esc(t.title)}</h1>
  <p class="lead">${esc(t.lead)}</p>
  <dl>${reason ? `<dt>${esc(t.reason)}</dt><dd>${esc(reason)}</dd>` : ''}<dt>${esc(t.time)}</dt><dd>${esc(t.timeV)}</dd></dl>
  <div class="box"><b>${esc(t.help)}</b><p>${esc(t.helpT)}</p>
    <a class="btn" href="${esc(mail(lang))}">${esc(t.btn)}</a>
    <p class="mail">support@untidl.com</p>
    ${ref ? `<p class="ref">${esc(t.ref)}: <code>${esc(ref)}</code></p>` : ''}</div>
  <nav><a href="/terms">${esc(t.rules)}</a><a href="/privacy">${esc(t.privacy)}</a><a href="/child-safety">${esc(t.safety)}</a></nav>
</section>`;
  };
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>UnTidl</title><link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
:root { color-scheme: dark; }
body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px 16px; box-sizing: border-box; background: #0c0a14; color: #dbd6e3; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
section { max-width: 460px; width: 100%; text-align: center; }
body:not([data-l="tr"]) section[lang="tr"], body[data-l="tr"] section[lang="en"] { display: none; }
.ic { width: 64px; height: 64px; margin: 0 auto 14px; border-radius: 50%; background: rgba(237, 66, 69, .15); color: #ed4245; font: 800 34px/64px system-ui, sans-serif; }
h1 { margin: 0 0 8px; color: #f1eef5; font-size: 22px; line-height: 1.25; }
.lead { margin: 0 0 18px; color: #9ca191; }
dl { margin: 0 0 18px; padding: 14px 16px; border-radius: 14px; background: #12101c; text-align: left; display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; }
dt { color: #80857a; font-weight: 600; } dd { margin: 0; color: #f1eef5; overflow-wrap: anywhere; }
.box { padding: 18px 16px; border-radius: 14px; background: #181525; }
.box b { color: #f1eef5; font-size: 16px; } .box p { margin: 6px 0 14px; color: #9ca191; }
.btn { display: inline-block; padding: 12px 22px; border-radius: 12px; background: #8b5cf6; color: #ffffff; font-weight: 800; text-decoration: none; }
.box .mail { margin: 10px 0 0; color: #dbd6e3; font-weight: 600; } .box .ref { margin: 6px 0 0; font-size: 13px; }
code { padding: 2px 6px; border-radius: 6px; background: #0c0a14; color: #f1eef5; }
nav { margin-top: 18px; display: flex; justify-content: center; flex-wrap: wrap; gap: 6px 18px; } nav a { color: #9ca191; font-size: 13.5px; }
</style></head>
<body>
${part('en')}
${part('tr')}
<script>document.body.dataset.l = /^tr/i.test(navigator.language || '') ? 'tr' : 'en';</script>
</body></html>`;
};
