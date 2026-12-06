// ReTidl support articles, as pages of the website (untidl.com/support/<name>), opened in the browser from the app.
// Now: phone-web (the phone app's old look, ending on 1 January 2027).
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ARTICLES = {
  'phone-web': {
    en: {
      title: 'Phone web is being discontinued', updated: 'Updated 21 November 2026',
      lead: 'The Phone web look of the ReTidl phone app will not be updated any more, and it will be discontinued on 1 January 2027.',
      sections: [
        ['What is Phone web?', 'Phone web is the older look of the ReTidl phone app: the website made for phones, shown inside the app. The app now has a new look, made for phones from the ground up (in the app it is called Native).'],
        ['What changes now?', 'Phone web gets no new updates. New features, like ReTidl Wrapped 2026, FriendTidl and everything coming next, only come to the new look.'],
        ['Why do some things stop working?', "ReTidl's server keeps being updated for the new look, while Phone web isn't. Because of that, some features in Phone web may start breaking."],
        ['What happens on 1 January 2027?', 'Phone web stops working. From that day the ReTidl app always opens in the new look, on every phone.'],
        ['How do I switch to the new look?', 'In the app: Menu → App look → Native (new). In Phone web you can also tap "Switch to the new look" on the notice. Your account, chats, servers, friends and everything else stay exactly the same: only the look changes.'],
        ['Something is missing or broken in the new look', 'Tell us: open Menu → Reports & Tickets in the app and write what happened (a screenshot helps). We are working on the new look every day.'],
      ],
      cta: 'Open ReTidl', help: 'More help',
    },
    tr: {
      title: 'Telefon web kapatılıyor', updated: '21 Kasım 2026 tarihinde güncellendi',
      lead: "ReTidl telefon uygulamasının Telefon web görünümü artık güncellenmeyecek ve 1 Ocak 2027'de tamamen kapatılacak.",
      sections: [
        ['Telefon web nedir?', "Telefon web, ReTidl telefon uygulamasının eski görünümü: telefonlar için yapılmış web sitesinin uygulama içinde gösterilmesi. Uygulamanın artık telefonlar için sıfırdan yapılmış yeni bir görünümü var (uygulamada Native olarak geçer)."],
        ['Şimdi ne değişiyor?', "Telefon web yeni güncelleme almıyor. ReTidl Wrapped 2026, FriendTidl ve bundan sonra gelecek her şey gibi yeni özellikler sadece yeni görünüme geliyor."],
        ['Neden bazı şeyler çalışmıyor?', "ReTidl'ın sunucusu yeni görünüm için güncellenmeye devam ediyor, Telefon web ise güncellenmiyor. Bu yüzden Telefon web'de bazı özellikler bozulmaya başlayabilir."],
        ["1 Ocak 2027'de ne olacak?", 'Telefon web çalışmayı bırakacak. O günden itibaren ReTidl uygulaması her telefonda her zaman yeni görünümde açılacak.'],
        ['Yeni görünüme nasıl geçerim?', "Uygulamada: Menü → Uygulama görünümü → Native (yeni). Telefon web'deki uyarıda \"Yeni görünüme geç\"e de dokunabilirsin. Hesabın, sohbetlerin, sunucuların, arkadaşların ve her şey aynen kalır: sadece görünüm değişir."],
        ['Yeni görünümde bir şey eksik ya da bozuk', 'Bize söyle: uygulamada Menü → Raporlar ve Talepler\'i aç ve ne olduğunu yaz (ekran görüntüsü çok yardımcı olur). Yeni görünüm üzerinde her gün çalışıyoruz.'],
      ],
      cta: "ReTidl'ı aç", help: 'Daha fazla yardım',
    },
  },
};

module.exports = function supportPage(name, lang) {
  const a = ARTICLES[name];
  if (!a) return null;
  const x = a[lang] || a.en;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(x.title)} · ReTidl Support</title><meta name="description" content="${esc(x.lead)}"><meta property="og:title" content="${esc(x.title)}"><meta property="og:description" content="${esc(x.lead)}"><meta name="theme-color" content="#0c0a14">
<link rel="icon" href="/favicon.ico">
<style>
*{box-sizing:border-box}body{margin:0;background:#0c0a14;color:#dbdee1;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;line-height:1.6}
header{display:flex;align-items:center;gap:10px;padding:16px 20px;border-bottom:1px solid rgba(255,255,255,.08);background:#16171a}
header a{color:#fff;text-decoration:none;font-weight:900;font-size:19px;display:flex;align-items:center;gap:8px}header a span{color:#8b5cf6}
header small{color:#949ba4;font-weight:700;margin-left:6px}
main{max-width:720px;margin:0 auto;padding:32px 20px 60px}
.badge{display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(255,176,32,.15);color:#ffb020;font-weight:800;font-size:13px}
h1{color:#fff;font-size:clamp(28px,6vw,40px);line-height:1.15;margin:14px 0 8px}.upd{color:#949ba4;font-size:14px}
.lead{font-size:18px;color:#fff;background:#2b2d31;border-left:4px solid #ffb020;padding:16px 18px;border-radius:10px;margin:22px 0 28px}
h2{color:#fff;font-size:20px;margin:28px 0 6px}p{margin:0 0 10px}
.date{display:flex;align-items:center;gap:14px;background:linear-gradient(135deg,#3a2a7a,#0c0a14);border-radius:16px;padding:18px;margin:10px 0 24px}.date b{font-size:44px;color:#fff;line-height:1}.date span{color:#dbdee1;font-weight:700}
.btns{display:flex;gap:10px;flex-wrap:wrap;margin-top:34px}.btns a{padding:12px 20px;border-radius:999px;font-weight:800;text-decoration:none}
.go{background:#8b5cf6;color:#ffffff}.more{background:#2b2d31;color:#fff}
</style></head><body>
<header><a href="/"><span>Un</span>Tidl</a><small>${lang === 'tr' ? 'Destek' : 'Support'}</small></header>
<main>
<span class="badge">${lang === 'tr' ? 'Duyuru' : 'Notice'}</span>
<h1>${esc(x.title)}</h1><div class="upd">${esc(x.updated)}</div>
<p class="lead">${esc(x.lead)}</p>
<div class="date"><b>01.01</b><span>${lang === 'tr' ? "2027: Telefon web'in son günü" : '2027: the end of Phone web'}</span></div>
${x.sections.map(([h, p]) => `<h2>${esc(h)}</h2><p>${esc(p)}</p>`).join('')}
<div class="btns"><a class="go" href="/app">${esc(x.cta)}</a><a class="more" href="${lang === 'tr' ? '/tr/support' : '/support'}">${esc(x.help)}</a></div>
</main></body></html>`;
};
