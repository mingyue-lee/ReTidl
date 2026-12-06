// The website's new home page (untidl.com): one big hero panel with streaks of light, a bento of ReTidl's facts, a
// statement, a bright "join" block, a Tide strip, and a download pill that stays at the bottom. The previous home
// page is still there at /klasik (landing.js BODIES.classic), not deleted.
const SL = require('./sitelang');
const COPY = {
  tr: {
    badge: "Çin'de yapıldı",
    h1: ['Bütün sosyal medyan,', 'tek', 'uygulamada.'],
    lead: "Sunucular ve ses kanalları, kısa video klipler, hikayeler, kısa gönderiler ve mesajlar: ayrı ayrı uygulamalar yerine hepsi tek hesapta, aynı arkadaşlarla. Reklamsız ve ücretsiz.",
    appsKicker: 'HEPSİ TEK UYGULAMADA', appsTitle: 'Bir sohbet uygulamasından çok daha fazlası', appsLead: 'Normalde beş ayrı uygulamada yaptığın her şey, ReTidl\'da aynı yerde.', instead: 'yerine',
    apps: [
      ['chat', 'Sohbet ve sunucular', 'Konulara göre kanallar, roller, özel mesajlar ve gruplar.', 'Discord, WhatsApp'],
      ['clips', 'Klipler', 'Sana Özel akışı, etiketler, sesler ve düzenleyiciyle kısa videolar.', 'TikTok, Reels'],
      ['stories', 'Hikayeler', '24 saatlik fotoğraf ve videolar; çıkartma, müzik ve etiketle.', 'Instagram, Snapchat'],
      ['reads', 'UnReads', 'Birkaç kelimelik gönderiler: yanıt, beğeni, alıntı ve #etiketler.', 'X, Threads'],
      ['calls', 'Aramalar ve ses kanalları', 'Görüntülü arama ve sesli ekran paylaşımı, ücretsiz.', 'Discord, FaceTime'],
      ['one', 'Tek hesap, tek arkadaş listesi', 'Klibini beğenen, sohbetindeki ve hikayeni izleyen aynı insanlar.', ''],
    ],
    users: '{n}+ kullanıcı', where: "Web, Windows ve Android",
    android: 'Android için indir', ios: "iPhone için indir (TestFlight)", web: 'Tarayıcıda aç', windows: 'Windows için İndir', windowsSoon: 'Tarayıcıda Aç',
    cards: [
      ['dark', 'REKLAM', '0', 'Hiç reklam yok: ne sohbetlerde, ne hikayelerde, ne de kliplerin arasında. Verilerin reklam için kullanılmaz.', 'ads'],
      ['white', 'EKRAN PAYLAŞIMI', 'Sesli', "Bilgisayarının sesiyle ekran paylaşımı, ücretsiz ve 720p sınırı olmadan. Tide Plus ile 1080p ve 60 fps.", 'screen'],
      ['lime', 'TEK HESAP, HER YERDE', '{n}+', "Web'de, Windows'ta ve Android'de aynı hesap, aynı arkadaşlar.", 'users'],
      ['lime', 'BEŞİ BİR ARADA', '5 → 1', 'Sohbet, arama, klip, hikaye ve UnReads gönderileri: beş uygulama yerine bir tane.', 'all'],
      ['white', 'DERS ODALARI', '25:5', 'Bütün odaya ortak bir Pomodoro sayacı: çalışırken herkes sessizde, molada sohbet.', 'study'],
      ['dark', 'GİZLİLİK', 'IP gizli', 'Aramalar aktarıcı bir sunucudan geçer; aradığın kişiler IP adresini göremez. İki adımlı giriş de var.', 'privacy'],
    ],
    statement: "ReTidl, iki kişilik bir sohbetten bütün bir okula kadar her ölçekte çalışır: ses kanalları, ekran paylaşımı, sunucular, klipler, hikayeler ve UnReads, reklamsız ve ücretsiz, tek bir yerde.",
    compare: 'Karşılaştır:',
    ctaTitle: ['Arkadaşların', 'seni bekliyor.'], ctaText: "Bir dakikadan kısa sürede ücretsiz hesap oluştur. Sesli odada takıl, sunucunu kur, anlarını paylaş.",
    supTitle: "ReTidl'ı ayakta tut", supText: 'Reklam yok. Sunucuları ve yeni özellikleri, isteğe bağlı Tide paketleriyle siz ayakta tutuyorsunuz.', supBtn: 'Tide al',
  },
  en: {
    badge: 'Made in China',
    h1: ['All your social media,', 'one', 'app.'],
    lead: 'Servers and voice channels, short video clips, stories, short posts and messages: instead of separate apps, all on one account, with the same friends. No ads, free.',
    appsKicker: 'ALL IN ONE APP', appsTitle: 'Much more than a chat app', appsLead: 'Everything you would do in five different apps, in one place on ReTidl.', instead: 'instead of',
    apps: [
      ['chat', 'Chat and servers', 'Channels by topic, roles, direct messages and groups.', 'Discord, WhatsApp'],
      ['clips', 'Clips', 'Short videos with a For You feed, hashtags, sounds and an editor.', 'TikTok, Reels'],
      ['stories', 'Stories', '24-hour photos and videos, with stickers, music and mentions.', 'Instagram, Snapchat'],
      ['reads', 'UnReads', 'Posts of a few words: replies, likes, quotes and #tags.', 'X, Threads'],
      ['calls', 'Calls and voice channels', 'Video calls and screen sharing with sound, free.', 'Discord, FaceTime'],
      ['one', 'One account, one friends list', 'The same people like your clip, sit in your chat and watch your story.', ''],
    ],
    users: '{n}+ people', where: 'Web, Windows and Android',
    android: 'Download for Android', ios: 'Download for iPhone (TestFlight)', web: 'Open in browser', windows: 'Download for Windows', windowsSoon: 'Open in Browser',
    cards: [
      ['dark', 'ADS', '0', "No ads at all: not in chats, not in stories, not between clips. Your data isn't used for ads.", 'ads'],
      ['white', 'SCREEN SHARING', 'With sound', "Share your screen with your computer's sound, free and without a 720p limit. 1080p and 60 fps with Tide Plus.", 'screen'],
      ['lime', 'ONE ACCOUNT, EVERYWHERE', '{n}+', 'On the web, Windows and Android: the same account, the same friends.', 'users'],
      ['lime', 'FIVE IN ONE', '5 → 1', 'Chat, calls, clips, stories and UnReads posts: one app instead of five.', 'all'],
      ['white', 'STUDY ROOMS', '25:5', 'One shared Pomodoro timer for the whole room: muted while working, talking in the break.', 'study'],
      ['dark', 'PRIVACY', 'IP hidden', "Calls go through a relay server, so the people you call can't see your IP address. Two-step login too.", 'privacy'],
    ],
    statement: 'ReTidl works at every size, from a chat between two people to a whole school: voice channels, screen sharing, servers, clips, stories and UnReads, without ads and free, in one place.',
    compare: 'Compare:',
    ctaTitle: ['Your friends', 'are waiting.'], ctaText: 'Create a free account in less than a minute. Hang out in a voice room, set up your server, share your moments.',
    supTitle: 'Keep ReTidl going', supText: 'No ads. The servers and new features are kept going by people like you, with optional Tide tiers.', supBtn: 'Get Tide',
  },
};

/** the page's body; `h` holds landing.js's helpers (esc, icon, mascot, the comparisons, the app mock) */
function body(lang, ctx, href, h) {
  const W = COPY[lang] || (SL.LANGS[lang] ? (COPY[lang] = SL.tree(COPY.en, lang)) : COPY.en);
  const { esc, icon } = h;
  const n = ctx.stats?.users ? Math.max(10, Math.floor(ctx.stats.users / (ctx.stats.users >= 1000 ? 100 : 10)) * (ctx.stats.users >= 1000 ? 100 : 10)).toLocaleString((SL.LANGS[lang] || SL.LANGS.en).locale) : null;
  const fill = (s) => s.replace('{n}', n || '');
  const win = ctx.installer;
  const dl = win
    ? `<a class="nw-pill nw-lime" href="${ctx.downloadPage}">${icon('windows', 18)}<span>${esc(W.windows)}</span></a>`
    : `<a class="nw-pill nw-lime" href="/app">${icon('globe', 18)}<span>${esc(W.windowsSoon)}</span></a>`;
  const rounds = `<a class="nw-round" href="${ctx.apk ? '/download/android' : ctx.downloadPage}" title="${esc(W.android)}" aria-label="${esc(W.android)}">${icon('android', 20)}</a><a class="nw-round" href="/ios" title="${esc(W.ios)}" aria-label="${esc(W.ios)}">${icon('apple', 20)}</a>${win ? `<a class="nw-round" href="/app" title="${esc(W.web)}" aria-label="${esc(W.web)}">${icon('globe', 20)}</a>` : ''}`;
  const av = (letter, color, size = 34) => `<i class="nw-av" style="background:${color};--z:${size}px">${esc(letter)}</i>`;
  const tr = lang === 'tr';
  const t = (en, trText) => (tr ? trText : SL.tx(lang, en));
  const clipInner = `<div class="nw-clip"><span class="nw-play">${icon('play', 34)}</span><div class="nw-cap"><b>@deniz</b><p>${t('#study break', '#ders molası')} 📚</p></div><div class="nw-acts"><span>${icon('heart', 22)}<small>12K</small></span><span>${icon('chat', 20)}<small>312</small></span></div></div>`;
  const phoneClip = `<div class="nw-phone nw-shot-phone" aria-hidden="true"><i class="nw-notch"></i>${clipInner}</div>`;
  const ring = (l, c, label, on = true) => `<span class="nw-st ${on ? 'ring' : ''}">${av(l, c, 46)}<small>${esc(label)}</small></span>`;
  const storyRow = `<div class="nw-shot-stories" aria-hidden="true">${ring('S', '#8b5cf6', t('You', 'Sen'), false)}${ring('A', '#4f9cf0', 'Ali')}${ring('Z', '#eb5ea4', 'Zeynep')}${ring('M', '#f0b232', 'Mert')}</div>`;
  const readCard = `<div class="nw-read nw-shot-read" aria-hidden="true">${av('D', '#9b6cf0')}<div><b>deniz <small>2${t('m', 'dk')}</small></b><p>${t('first day of the new study room and it actually works', 'yeni ders odasının ilk günü ve gerçekten işe yarıyor')} <em>#${t('goodmorning', 'günaydın')}</em></p><span>${icon('heart', 14)} 48 &nbsp; ${icon('chat', 14)} 7</span></div></div>`;
  const pics = {
    chat: `<div class="nw-mini-chat"><div class="nw-mc-side"><span class="on">${icon('hash', 14)} ${t('general', 'genel')}</span><span>${icon('hash', 14)} ${t('homework', 'ödev')}</span><span>${icon('speaker', 14)} ${t('study room', 'ders odası')}</span></div><div class="nw-mc-msgs"><p>${av('A', '#4f9cf0', 24)}<span>${t('anyone solved question 4?', '4. soruyu çözen var mı?')}</span></p><p>${av('D', '#9b6cf0', 24)}<span>${t('yes, posting it 👍', 'evet, atıyorum 👍')}</span></p></div></div>`,
    clips: `<div class="nw-phone nw-phone-sm"><i class="nw-notch"></i>${clipInner}</div>`,
    stories: `<div class="nw-story-card"><div class="nw-story-bars"><i class="on"></i><i></i><i></i></div><div class="nw-story-who">${av('Z', '#eb5ea4', 26)}<b>Zeynep</b><small>3${t('h', 'sa')}</small></div><span class="nw-story-sticker">${t('Exams over!', 'Sınav bitti!')} 🎉</span></div>`,
    reads: `<div class="nw-read">${av('D', '#9b6cf0')}<div><b>deniz <small>2${t('m', 'dk')}</small></b><p>${t('a feed with no ads is so relaxing', 'reklamsız bir akış ne kadar rahatlatıcıymış')} <em>#UnReads</em></p><span>${icon('heart', 14)} 128 &nbsp; ${icon('chat', 14)} 14</span></div></div>`,
    calls: `<div class="nw-call"><div class="nw-tile big"><span class="nw-live">${t('LIVE', 'CANLI')}</span><div class="nw-scr"><i></i><i></i><i></i></div></div><div class="nw-tile" style="background:#2d74c4">${av('A', '#4f9cf0', 36)}</div><div class="nw-tile" style="background:#a83c79">${av('Z', '#eb5ea4', 36)}</div><div class="nw-tile" style="background:#a8761a">${av('M', '#f0b232', 36)}</div></div>`,
    one: `<div class="nw-one">${av('E', '#8b5cf6', 64)}<div class="nw-one-links">${['chat', 'play', 'camera', 'speaker', 'hash'].map((i) => `<span>${icon(i, 18)}</span>`).join('')}</div></div>`,
  };
  const extra = {
    ads: '',
    screen: `<div class="nw-bars">${[38, 62, 48, 80, 56, 92, 70, 84, 60, 74, 50, 66].map((x) => `<i style="height:${x}%"></i>`).join('')}</div>`,
    users: `<div class="nw-plat"><span>${icon('globe', 18)}</span><span>${icon('windows', 18)}</span><span>${icon('android', 18)}</span><span>${icon('apple', 18)}</span><small>${esc(W.where)}</small></div>`,
    all: `<div class="nw-chips">${['hash', 'speaker', 'play', 'camera', 'chat'].map((i) => `<span>${icon(i, 18)}</span>`).join('')}</div>`,
    study: `<div class="nw-prog"><i style="width:72%"></i></div>`,
    privacy: `<div class="nw-lock">${icon('lock', 46)}</div>`,
  };
  const cards = W.cards.filter((c) => c[4] !== 'users' || n);
  return `<div class="nw">
    <section class="nw-hero"><div class="nw-hero-bg" aria-hidden="true"></div>
      <div class="nw-hero-in">
        <h1>${esc(W.h1[0])}<br><em>${esc(W.h1[1])}</em> ${esc(W.h1[2])}</h1>
        <p class="nw-lead">${esc(W.lead)}</p>
        <div class="nw-ctas">${dl}${rounds}</div>
        ${n ? `<p class="nw-meta">${icon('person', 15)} ${esc(fill(W.users))} · ${esc(W.where)}</p>` : `<p class="nw-meta">${esc(W.where)}</p>`}
      </div>
      <div class="nw-shot"><div class="nw-real"><div class="nw-real-bar"><i></i><i></i><i></i></div><img src="/img/site/app-${lang === 'tr' ? 'tr' : 'en'}-1x.webp" srcset="/img/site/app-${lang === 'tr' ? 'tr' : 'en'}-1x.webp 1x, /img/site/app-${lang === 'tr' ? 'tr' : 'en'}.webp 2x" width="1440" height="860" alt="${esc(t('The ReTidl app: the channels of a server, the chat and who is in the voice room', 'ReTidl uygulaması: bir sunucunun kanalları, sohbet ve ses odasındakiler'))}" fetchpriority="high"></div>${phoneClip}${storyRow}${readCard}</div>
    </section>
    <section class="nw-sec"><div class="nw-wrap">
      <div class="nw-head"><small>${esc(W.appsKicker)}</small><h2>${esc(W.appsTitle)}</h2><p>${esc(W.appsLead)}</p></div>
      <div class="nw-apps">${W.apps.map(([k, title, text, inst]) => `<div class="nw-app nw-app-${k}"><div class="nw-app-pic">${pics[k]}</div><div class="nw-app-t"><b>${esc(title)}</b><p>${esc(text)}</p>${inst ? `<span class="nw-instead">${['tr', 'ja', 'ko'].includes(lang) ? `${esc(inst)} ${esc(W.instead)}` : `${esc(W.instead)} ${esc(inst)}`}</span>` : ''}</div></div>`).join('')}</div>
    </div></section>
    <section class="nw-sec"><div class="nw-wrap nw-bento">
      ${cards.map(([tone, k, big, text, key]) => `<div class="nw-card nw-${tone} nw-${key}"><small>${esc(k)}</small><b>${esc(fill(big))}</b>${extra[key]}<p>${esc(text)}</p></div>`).join('')}
    </div></section>
    <section class="nw-sec"><div class="nw-wrap"><p class="nw-statement">${esc(W.statement)}</p>
      <div class="nw-cmp"><span>${esc(W.compare)}</span>${h.vs.map(([sl, name]) => `<a href="${href('vs-' + sl)}">${esc(name)}</a>`).join('')}</div></div></section>
    <section class="nw-sec"><div class="nw-wrap"><div class="nw-join">
      <div><h2>${esc(W.ctaTitle[0])}<br>${esc(W.ctaTitle[1])}</h2><p>${esc(W.ctaText)}</p></div>
      <div class="nw-join-btns">${win ? `<a class="nw-pill nw-black" href="${ctx.downloadPage}">${icon('windows', 18)}<span>${esc(W.windows)}</span></a>` : ''}<a class="nw-pill nw-ghost" href="/app">${icon('globe', 18)}<span>${esc(W.web)}</span></a></div>
      ${h.stand('halaycan', 190, 'nw-join-m')}
    </div></div></section>
    ${require('./lockdown').noSales ? '' : `<section class="nw-sec nw-sec-sm"><div class="nw-wrap"><div class="nw-sup">
      <div><b>${esc(W.supTitle)}</b><p>${esc(W.supText)}</p></div>
      <a class="nw-pill nw-lime nw-sm" href="/app">${icon('heart', 16)}<span>${esc(W.supBtn)}</span></a>
    </div></div></section>`}
    <div class="nw-dock" hidden>${dl}${rounds}</div>
  </div>
  <script>(function(){var d=document.querySelector('.nw-dock'),c=document.querySelector('.nw-ctas');if(!d||!c)return;var f=function(){d.hidden=c.getBoundingClientRect().bottom>0;};addEventListener('scroll',f,{passive:true});f();})();</script>`;
}
module.exports = { body, COPY };
