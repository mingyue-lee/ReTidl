// The public website: home, features, school, safety, ReTidl vs Discord and download pages.
// Rendered on the server in Turkish or English (/tr/..., /en/..., and auto-detected without a prefix)
// so search engines index real text in both languages. The app itself lives at /app.
const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)

const fs = require('fs');
const path = require('path');

// site.css gets a version from its last change, so browsers and Cloudflare never keep an old copy
function cssVersion() {
  try { return Math.round(fs.statSync(path.join(__dirname, '..', '..', 'untidl-web', 'public', 'site.css')).mtimeMs).toString(36); } catch { return '1'; }
}

const COMPARE = require('./compare');
const COPY = require('./sitecopy');
const MASCOT = require('./mascots');
const HOME2 = require('./home2');
const SL = require('./sitelang'); // the other languages: dictionaries over the English text (server/sitelocales)
// the Help Center: a page for each topic, and one to write to the team
const HELP_TOPICS = ['account', 'calls', 'creators', 'unreads', 'dalga', ...(require('./lockdown').freeForever ? [] : ['tiers']), 'safety', 'bots'];
const PAGES = ['', 'klasik', 'features', 'compare', 'school', 'safety', 'vs-discord', ...COMPARE.SLUGS.map((s) => 'vs-' + s), 'download', 'support', ...HELP_TOPICS.map((k) => 'support/' + k), 'support/contact'];
// (the menu: one "Compare" entry for all the comparisons)
const NAV = ['features', 'compare', 'school', 'safety', 'download', 'support'];

// ---------------------------------------------------------------- text
const T = {
  en: {
    nav: { features: "What's Inside", school: 'For Schools', safety: 'Safety', compare: 'Compare', 'vs-discord': 'ReTidl vs Discord', download: 'Download', support: 'Support' },
    login: 'Log In', openWeb: 'Open in Browser', download: 'Download for Windows', downloadSoon: 'Windows app coming soon',
    dlMeta: 'Windows 10 / 11 · 64-bit · v{v} · {size}', menu: 'Menu',
    downloadAndroid: 'Download for Android • APK', apkMeta: 'Android 7 or newer · v{v} · {size}',
    pills: ['100% ad-free', 'Free for everyone', 'Every feature, free forever'],
    ctaTitle: 'Your friends are waiting.', ctaText: 'Create a free account in less than a minute. No ads, no catch.',
    more: 'Learn more', terms: 'Terms of Service', privacy: 'Privacy Policy', contact: 'Contact', other: 'Türkçe', rights: 'Open source under AGPL-3.0.', fork: 'ReTidl is a fork of UnTidl, an open-source project by Mwixy.', madeIn: 'Developed in China', source: 'Source code',
    bannerMade: 'Made in China', bannerFork: 'An open-source fork of UnTidl', language: 'Language', legal: 'Legal', paidTerms: 'Paid Services Terms', online4: 'ONLINE — 4',
    trademark: 'Discord is a trademark of Discord Inc. ReTidl is not affiliated with Discord.',
    mock: { server: 'Friend Group', text: 'Text Channels', voice: 'Voice Channels', general: 'general', qa: 'homework-help', study: 'study room', timer: 'Study · 24:12', a: '子轩', b: '小雨',
      m1: 'did anyone solve question 4 from math?', m2: 'yes! posting it in #homework-help', m3: 'study room at 8? 25 min + 5 break 📚' },
    pages: {
      '': {
        title: 'ReTidl: Ad-Free Chat, Voice & Video Calls for Friends and School',
        desc: 'Chat, voice and video calls, screen sharing, study rooms and servers for your class. 100% ad-free and free forever, with every feature for everyone. On the web, Windows and Android.',
        h1: "Your friends are here. Ads aren't.",
        lead: 'Chat, voice and video calls, screen sharing with sound, study rooms and servers for your class. Everything you need is free, for everyone.',
        reasonsTitle: 'Three reasons people switch',
        reasons: [
          ['speaker', 'Talk, play, share', 'Crystal-clear calls, screen sharing with sound and a Windows app made for gaming.', 'features'],
          ['book', 'Built for your class', 'Study rooms with a shared Pomodoro timer, Reddit-style forums and sign-up without email.', 'school'],
          ['lock', "Your privacy first", "Private chats are end-to-end encrypted, your IP stays hidden in calls, and a real moderation team has your back.", 'safety'],
        ],
        noAdsKicker: 'NO ADS. NO TRACKING. NO PAYWALL ON THE BASICS.',
        noAdsTitle: "You're never the product.",
        noAdsText: "You'll never see an ad on ReTidl, and your data is never used for advertising. Everything is free for everyone, forever: chat, voice and video calls, 1080p screen sharing, servers, study rooms, longer clips, more stickers and profile styles. There are no subscriptions and nothing to buy.",
        noAdsList: ['0 ads, banners or sponsored posts', 'Everything you need to talk with friends, free', 'No subscriptions and nothing to buy: every feature is free', 'Screen sharing without a 720p limit, free'],
        miniCompareTitle: 'ReTidl vs Discord, at a glance', miniCompareLink: 'See the full comparison',
      },
      features: {
        title: "What's Inside ReTidl: Calls, Servers, Study Rooms & More",
        desc: 'Voice and video calls, screen sharing with sound, servers with roles and channel rules, Pomodoro study rooms, Reddit-style forums, GIFs and a Windows app with an in-game overlay.',
        h1: 'Everything you need, free.',
        lead: "A tour of what's inside ReTidl: from late-night gaming calls to the night-before-the-exam study room.",
        spots: [
          ['speaker', 'VOICE & VIDEO', 'Like being in the same room', 'Clear voice, video calls and screen sharing for you and your friends, on any internet connection.',
            ["Share your screen with your computer's sound too (Windows app and Chrome)", 'Connects on any network, and reconnects by itself if your internet drops', 'See who is talking with a green ring, and set everyone\'s volume separately']],
          ['hash', 'SERVERS', 'Your server, your rules', 'Make a home for your class, team or friend group, and organize it exactly how you like.',
            ['Text, voice and Q&A channels in categories, with emoji in channel names', 'Drag and drop channels and categories into any order', 'Roles with colors, and per-channel rules: read-only announcements or private mod rooms']],
          ['book', 'STUDY ROOMS', 'Study together, break together', 'Voice rooms with a shared Pomodoro timer. Everyone sees the same countdown.',
            ['Presets like 25:5 and 50:10, or your own times', 'Auto-mute during study time, unmute for the break', 'Perfect for the night before an exam']],
          ['forum', 'FORUMS', 'Your own little Reddit', "Posts with up and down votes, flairs, pictures and links, and comments in threads.",
            ['Hot, New and Top: the best posts rise', 'Reply to any comment, collapse a thread', 'Every server can have its own forum']],
          ['star', 'FUN', 'Show who you are', 'Profiles that feel like yours, and a chat that is never boring.',
            ['GIFs and emoji everywhere, with :shortcodes:', 'Profile banners, bio, custom status and your game collection', 'Badges like Early Supporter, Server Owner and Collector']],
          ['computer', 'WINDOWS APP', 'Made for gaming', 'Everything from the web, plus extras that make sense while you play.',
            ['In-game overlay', 'Global shortcuts: mute (Ctrl+Shift+M) and deafen without leaving your game', 'Answer or decline calls with F5 / F6']],
        ],
      },
      school: {
        title: 'ReTidl for Schools: Study Rooms, Reddit-style forums and Class Servers',
        desc: 'ReTidl is built for students: class servers, Pomodoro study rooms, Reddit-style forums, and sign-up with an ambassador code instead of email.',
        h1: 'From one class to the whole school.',
        lead: 'ReTidl started in a school and is built for students. Every class can have its own server, study room and Q&A channel, and joining takes seconds.',
        cards: [
          ['id', 'Class ambassadors', 'One student per class becomes an ReTidl Ambassador. They create sign-up codes and see how many classmates joined with each one.'],
          ['mail', 'No email? No problem.', 'Students can sign up with their ambassador\'s code instead of an email address. Their badge shows whose code they joined with.'],
          ['qr', 'QR invites', 'Show a QR code on the board and the whole class joins your server in seconds.'],
          ['book', 'Study rooms', 'Shared Pomodoro timers with auto-mute, so studying together actually means studying.'],
          ['megaphone', 'Read-only announcements', 'Channels only teachers or class reps can write in. Everyone reads, nobody spams.'],
        ],
        ambTitle: 'Want to be the ambassador of your class?',
        ambText: 'Ambassadors get the Ambassador badge and their own panel to make sign-up codes. Write to us and tell us your school and class.',
        ambBtn: 'Become an ambassador',
      },
      safety: {
        title: 'Safety & Privacy on ReTidl: Encrypted DMs, No Ads, Real Moderation',
        desc: 'DMs are end-to-end encrypted, and no ads means no ad tracking. Calls hide your IP address, two-factor login protects your account, and a moderation team handles reports.',
        h1: "Your privacy isn't up for negotiation.",
        lead: "We don't sell ads, so we have no reason to track you. Here is everything ReTidl does to keep you and your account safe.",
        cards: [
          ['block', 'No ad tracking', 'There are no ads on ReTidl, so nothing you do is collected to build an advertising profile.'],
          ['lock', "End-to-end encrypted chats", "DMs and group chats are encrypted on your device. Only the people in the chat can read them: not us, not anyone else."],
          ['speaker', 'Your IP stays hidden', 'Calls go through a relay server by default, so the people you call can\'t see your IP address.'],
          ['shield', 'Two-factor login', 'Turn on 2FA and every login with your password also needs a code sent to your email.'],
          ['flag', 'Reports & real moderators', 'Report a user, a server or a message. A real moderation team reviews it and can warn, mute or ban.'],
          ['person', 'Block anyone', 'Blocked people can\'t message you, call you or add you as a friend.'],
          ['trash', 'Delete means delete', 'Delete your account and, after 14 days, your email, password, profile and friends are removed for good.'],
        ],
        kidsTitle: 'For parents',
        kidsText: `ReTidl is for ages 13 and up. Parents can ask us to see or delete their child's data at any time at support@${SITE_HOST}.`,
      },
      'vs-discord': {
        title: 'ReTidl vs Discord: An Honest Comparison (2026)',
        desc: 'How does ReTidl compare to Discord? No ads, works in Türkiye without a VPN, built-in study rooms and Reddit-style forums, and every feature free, with no subscription. An honest side-by-side comparison.',
        h1: 'ReTidl or Discord?',
        lead: "Discord is a great app. But it's been blocked in Türkiye since October 2024, and many of its best features cost money. Here is an honest, side-by-side comparison.",
        colFeature: 'Feature', colUs: 'ReTidl', colThem: 'Discord',
        rows: [
          ['Access from Türkiye', 'Works, no VPN needed', 'Blocked by court order since October 2024', 'us'],
          ['Ads', 'None, ever', 'Sponsored "Quests"', 'us'],
          ['Paid subscription', 'None: every feature is free, forever', 'Nitro: $9.99 / month', 'us'],
          ['Screen sharing quality', '1080p and 60 fps, free for everyone', '720p on the free plan, higher needs Nitro', 'us'],
          ['Study rooms (Pomodoro)', 'Built in', 'Needs a bot', 'us'],
          ['Reddit-style forums with votes and threaded comments', 'Built in', 'Forum channels, without voting', 'us'],
          ['Sign up without email or phone', 'Yes, with an ambassador code', 'No', 'us'],
          ['Screen sharing with sound', 'Yes', 'Yes', 'tie'],
          ['Turkish interface', 'Yes', 'Yes', 'tie'],
          ['Web and Windows apps', 'Yes', 'Yes', 'tie'],
          ['Phone app', 'Android app, and the web on any phone', 'iOS and Android apps', 'tie'],
          ['Bots', 'Built-in bots, a no-code Bot Builder and a Developer Portal', 'Thousands of bots', 'them'],
          ['Short video clips and text posts', 'Yes: Clips and UnReads', 'No', 'us'],
        ],
        noteTitle: 'Where Discord is still ahead',
        note: "Discord has a huge bot ecosystem built over many years. We're honest about that. But if you want a place to talk with your friends and class without ads, without paying and without a VPN, with clips and posts in the same app, ReTidl is built exactly for that.",
        footnote: 'Comparison based on publicly available information as of November 2026. Discord\'s prices and features may change.',
      },
      support: {
        faqTitle: 'Frequently asked questions', faqLead: 'Find a quick answer, or write to us below.', search: 'Search the help…', noResults: 'Nothing found. Write to us below and we will help.', contactTitle: 'Still need help?', contactLead: "Send a message to the ReTidl team. You don't need an account: we'll answer by email.", paid: 'Paid Services Terms',
        faq: [["account", "person", "Account and login", [["How do I create an account?", `Open [${SITE_HOST}/app](/app) or the app, choose **Register**, and enter your email, a username and a password. ReTidl is for people aged 13 and over.`], ["I forgot my password.", "On the login screen press **Forgot your password?** and enter your email. We send you a link to choose a new one."], ["How do I turn on two-factor authentication?", "Go to **Settings → My Account** and turn on **Two-Factor Authentication**. When you log in with your password, you also need a code we send to your email."], ["Can I log in on my phone without typing my password?", `Yes. In the app choose **Log In via Code**, then get a code at ${SITE_HOST} while logged in and paste it into the app.`], ["How do I delete my account?", "In **Settings → My Account** press **Delete Account**. It is removed for good after 14 days, and logging in before then cancels it. [Full details](/delete-account)."], ["My account was banned. What can I do?", "You can see why on the screen that tells you about the ban. If you think it was a mistake, send an appeal with the form below (choose **Appeal a moderation decision**)."]]], ["dalga", "star", "Wave", [["What is Wave?", "Wave is ReTidl's in-app credit, for gifts to friends and tips for creators. Everything in the Store (frames, banners, profile effects, packs) is free for everyone."], ["How do I buy Wave?", "On the website: the **Wave** page, by card. In the Android app: the Wave page, through Google Play. In the iPhone app Wave can't be bought. Bigger packs include free extra Wave."], ["Can I turn Wave back into money?", "No. Wave can only be used inside ReTidl and can never be cashed out, sold or exchanged."], ["Can I get a refund?", "Wave that was bought or spent is not refunded, except where the law gives you a right to it. For purchases made through Google Play, Google's refund rules apply; if Google refunds a purchase, its Wave is taken back."], ["How can I get Wave for free?", "Invite friends (**Invite Friends** page), and sell your art as commissions in **Art**."], ["I paid but my Wave didn't arrive.", "Wait a few minutes and reopen the Wave page. If it still isn't there, write to us with the form below and include your username and the payment receipt."]]], ["tiers", "heart", "Tide tiers and the Store", [["What are Tide Basic, Tide Plus and Tide Pro?", "Supporter tiers with extras like name colours, profile effects, more profiles, higher screen share quality and server boosts. Compare them on the **Tide** page."], ["How do I cancel my subscription?", "On the **Tide** page press **Cancel subscription**. You keep your tier until the end of the period you paid for, and nothing more is charged."], ["Does a tier bought with Wave renew?", "No. A tier bought with Wave lasts 30 days and ends by itself."], ["Are Store items mine forever?", "Items you buy with Wave are yours for good. Items that come with a tier are only yours while you have that tier."], ["How do gift codes work?", "A gift code gives a tier, Wave or a Store item to whoever uses it first. Use one on the **Tide** page or by opening its link."], ["What happens to my tier if I am banned?", "A permanent ban for breaking the Terms ends the tier at once, with no refund except where the law requires one. A temporary ban doesn't: you keep your tier. See the [Paid Services Terms](/paid-terms)."]]], ["creators", "megaphone", "Clips", [["Why was my clip not approved?", "Clips are checked before they go public. The notification says why. Fix it and post again, or appeal with the form below."]]], ["calls", "speaker", "Calls and the apps", [["People can't hear me.", "Allow the microphone for ReTidl in your browser or phone settings, and check the input device in **Settings → Voice & Video**."], ["Where can I get the apps?", `Windows and Android on the [Download page](/download), or simply use [${SITE_HOST}/app](/app) in your browser. An iPhone app is coming.`], ["Calls keep cutting out.", "Try another network or turn off a VPN. On Android, allow ReTidl to run in the background in the battery settings."]]], ["safety", "shield", "Safety", [["How do I report someone?", "Right-click (or hold) the person, the message or the clip and choose **Report**. Our staff look at every report."], ["How do I block someone?", "Open their profile and choose **Block**. They can't message you or see your profile and clips, and you won't see theirs."], ["Who can use ReTidl?", `People aged 13 and over. Parents can ask us to see or delete their child's data by writing to support@${SITE_HOST}.`]]]],
        title: 'ReTidl Support: Get Help or Become an Ambassador',
        desc: 'Contact the ReTidl team: account help, bug reports, appeals, feedback, or ask to become the ReTidl Ambassador of your class. No account needed.',
        h1: 'How can we help?',
        lead: 'Quick answers to common questions, and a direct line to the ReTidl team if you need more.',
        cats: [['account', 'Account help'], ['bug', 'Report a bug'], ['appeal', 'Appeal a moderation decision'], ['feedback', 'Feedback or idea'], ['ambassador', 'Ask to be an Ambassador'], ['other', 'Something else']],
        category: 'What is it about?', email: 'Your email', emailHint: 'We send our answer here.',
        username: 'Your ReTidl username', usernameHint: 'The account that will become an ambassador. No account yet? Create one first.',
        school: 'School', className: 'Class', classPh: 'e.g. 10-B',
        subject: 'Subject', text: 'Message', textPh: 'Tell us as much as you can.', ambTextPh: 'Why would you be a good ambassador for your class?',
        send: 'Send', sending: 'Sending…', done: 'Thanks! Your ticket #{n} was created. We usually answer within a few days, by email.',
        error: `Something went wrong. Please try again, or email support@${SITE_HOST}.`,
        inApp: 'Have an account? You can also open a ticket in the app (Settings → Reports & Tickets) and follow the answers there.',
        ambInfo: 'Ambassadors get the Ambassador badge and a panel to create sign-up codes for their class.',
        defaultSubject: 'I want to be an ReTidl Ambassador',
      },
      download: {
        title: 'Download ReTidl for Windows, Android and iPhone, or Open It in Your Browser',
        desc: 'Get ReTidl for free: download the Windows or Android app, or use it right in your browser. No ads.',
        h1: 'Download ReTidl. Free.',
        lead: 'Download the Windows or Android app, or just open ReTidl in your browser. Your account works everywhere.',
        win: ['Windows', 'The full experience: in-game overlay, global shortcuts and screen sharing with your computer\'s sound.', 'Windows 10 or 11, 64-bit'],
        web: ['Browser', 'No download needed. Works in Chrome, Edge, Firefox and Safari.', 'Open in Browser'],
        android: ['Android', 'The ReTidl app for Android phones: calls that ring like real calls, notifications for messages, and calls that keep going in the background.', 'Android 7 or newer', 'Download for Android', 'Android app coming soon', 'Android · v{v} · {size} · APK file: allow "install from this source" when your phone asks'],
        phone: ['iPhone', 'The ReTidl iPhone app is in public beta on TestFlight, Apple\'s app for trying apps early. Anyone can join.', 'iPhone · public beta', 'Join on TestFlight', 'How to install and update'],
      },
    },
  },

  tr: {
    nav: { features: 'Neler Var', school: 'Okullar İçin', safety: 'Güvenlik', compare: 'Karşılaştır', 'vs-discord': 'ReTidl vs Discord', download: 'İndir', support: 'Destek' },
    login: 'Giriş Yap', openWeb: 'Tarayıcıda Aç', download: 'Windows için İndir', downloadSoon: 'Windows uygulaması yakında',
    dlMeta: 'Windows 10 / 11 · 64-bit · v{v} · {size}', menu: 'Menü',
    downloadAndroid: 'Android için İndir • APK', apkMeta: 'Android 7 veya üzeri · v{v} · {size}',
    pills: ['%100 reklamsız', 'Herkese ücretsiz', 'Tüm özellikler sonsuza dek ücretsiz'],
    ctaTitle: 'Arkadaşların seni bekliyor.', ctaText: 'Bir dakikadan kısa sürede ücretsiz hesap oluştur. Reklam yok, gizli bir şart yok.',
    more: 'Daha fazlası', terms: 'Hizmet Şartları', privacy: 'Gizlilik Politikası', contact: 'İletişim', other: 'English', rights: 'AGPL-3.0 lisansıyla açık kaynak.', fork: 'ReTidl, Mwixy’nin açık kaynaklı projesi UnTidl’ın bir çatalıdır.', madeIn: 'Çin’de geliştirildi', source: 'Kaynak kodu',
    bannerMade: 'Çin’de yapıldı', bannerFork: 'UnTidl’ın açık kaynaklı bir çatalı', language: 'Dil', legal: 'Yasal', paidTerms: 'Ücretli Hizmet Şartları', online4: 'ÇEVRİMİÇİ — 4',
    trademark: "Discord, Discord Inc.'in ticari markasıdır. ReTidl'ın Discord ile bir bağlantısı yoktur.",
    mock: { server: 'Arkadaş Grubu', text: 'Metin Kanalları', voice: 'Ses Kanalları', general: 'genel', qa: 'soru-cevap', study: 'ders odası', timer: 'Çalışma · 24:12', a: '@', b: '阿杰',
      m1: 'matematikte 4. soruyu çözen var mı?', m2: "evet! #soru-cevap'a atıyorum", m3: 'akşam 8de ders odası? 25 dk + 5 mola 📚' },
    pages: {
      '': {
        title: 'ReTidl: Reklamsız, Ücretsiz Sohbet, Sesli ve Görüntülü Arama',
        desc: "Sohbet, sesli ve görüntülü arama, ekran paylaşımı, ders çalışma odaları ve sınıfın için sunucular. %100 reklamsız ve sonsuza dek ücretsiz; tüm özellikler herkese açık. Web'de, Windows'ta ve Android'de.",
        h1: 'Arkadaşların burada. Reklamlar değil.',
        lead: 'Sohbet, sesli ve görüntülü arama, sesli ekran paylaşımı, ders odaları ve sınıfın için sunucular. İhtiyacın olan her şey ücretsiz, herkes için.',
        reasonsTitle: "İnsanların ReTidl'a geçmesinin üç nedeni",
        reasons: [
          ['speaker', 'Konuş, oyna, paylaş', 'Pürüzsüz aramalar, sesli ekran paylaşımı ve oyun için yapılmış bir Windows uygulaması.', 'features'],
          ['book', 'Sınıfın için yapıldı', 'Ortak Pomodoro sayaçlı ders odaları, Reddit tarzı forumlar ve e-postasız kayıt.', 'school'],
          ['lock', "Önce gizliliğin", "Özel sohbetler uçtan uca şifreli, aramalarda IP adresin gizli ve arkanda gerçek bir moderasyon ekibi var.", 'safety'],
        ],
        noAdsKicker: 'REKLAM YOK. TAKİP YOK. TEMEL ÖZELLİKLERDE ÖDEME DUVARI YOK.',
        noAdsTitle: 'Ürün asla sen değilsin.',
        noAdsText: "ReTidl'da asla reklam görmezsin ve verilerin reklam için kullanılmaz. Sohbet, sesli ve görüntülü arama, ekran paylaşımı, sunucular ve ders odaları herkes için ücretsiz. Daha uzun klipler, daha fazla çıkartma, profil stilleri ve 1080p ekran paylaşımı da dahil her şey sonsuza dek ücretsiz: abonelik yok, satın alınacak bir şey yok.",
        noAdsList: ['0 reklam, banner veya sponsorlu gönderi', 'Arkadaşlarınla konuşmak için gereken her şey ücretsiz', 'Abonelik yok, satın alınacak bir şey yok: tüm özellikler ücretsiz', '720p sınırı olmadan ekran paylaşımı, ücretsiz'],
        miniCompareTitle: 'Bir bakışta ReTidl ve Discord', miniCompareLink: 'Tam karşılaştırmayı gör',
      },
      features: {
        title: "ReTidl'da Neler Var: Aramalar, Sunucular, Ders Odaları ve Daha Fazlası",
        desc: 'Sesli ve görüntülü arama, sesli ekran paylaşımı, roller ve kanal kuralları olan sunucular, Pomodoro ders odaları, Reddit tarzı forumlar, GIF\'ler ve oyun içi arayüzlü Windows uygulaması.',
        h1: 'İhtiyacın olan her şey, ücretsiz.',
        lead: "ReTidl'ın içinde neler var: gece yarısı oyun aramalarından sınav öncesi ders odasına kadar.",
        spots: [
          ['speaker', 'SES VE GÖRÜNTÜ', 'Sanki aynı odadaymışsınız gibi', 'Net ses, görüntülü arama ve ekran paylaşımı. Hangi internete bağlı olursanız olun.',
            ['Ekranını bilgisayarının sesiyle birlikte paylaş (Windows uygulaması ve Chrome)', 'Her ağda bağlanır; internetin koparsa kendiliğinden geri bağlanır', 'Konuşanı yeşil halkadan gör, herkesin sesini ayrı ayarla']],
          ['hash', 'SUNUCULAR', 'Senin sunucun, senin kuralların', 'Sınıfın, takımın ya da arkadaş grubun için bir yer kur ve tam istediğin gibi düzenle.',
            ["Kategorilerde metin, ses ve soru-cevap kanalları; kanal adlarında emoji", 'Kanalları ve kategorileri sürükle-bırak ile istediğin sıraya koy', 'Renkli roller ve kanal kuralları: sadece okunabilen duyurular ya da gizli mod odaları']],
          ['book', 'DERS ODALARI', 'Birlikte çalış, birlikte mola ver', 'Ortak Pomodoro sayaçlı ses odaları. Herkes aynı geri sayımı görür.',
            ['25:5, 50:10 gibi hazır süreler ya da kendi sürelerin', 'Çalışma süresinde otomatik sessiz, molada sesler açık', 'Sınavdan önceki gece için birebir']],
          ['forum', 'ÖDEV SORU-CEVAP', 'Takıldığın soru, sınıfının cevabı', 'Bir soruda mı takıldın? Fotoğrafıyla paylaş, sınıf arkadaşların yardım etsin.',
            ['Cevaplar oylanır, en iyisi en üste çıkar', 'İşine yarayan cevabı kabul edildi olarak işaretle', 'Her sınıfın kendi soru-cevap kanalı olabilir']],
          ['star', 'EĞLENCE', 'Kendini göster', 'Sana ait hissettiren profiller ve asla sıkıcı olmayan bir sohbet.',
            [':kısakod: desteğiyle her yerde GIF ve emoji', 'Profil kapağı, hakkımda, özel durum ve oyun koleksiyonun', 'Erken Destekçi, Sunucu Sahibi, Koleksiyoncu gibi rozetler']],
          ['computer', 'WINDOWS UYGULAMASI', 'Oyun için yapıldı', "Web'deki her şey, artı oyun oynarken işine yarayacak ekstralar.",
            ['Oyun içi arayüz', 'Genel kısayollar: oyundan çıkmadan sessize al (Ctrl+Shift+M) ve sağırlaştır', 'Gelen aramaları F5 / F6 ile kabul et ya da reddet']],
        ],
      },
      school: {
        title: 'Okullar İçin ReTidl: Ders Odaları, Ödev Soru-Cevap ve Sınıf Sunucuları',
        desc: 'ReTidl öğrenciler için yapıldı: sınıf sunucuları, Pomodoro ders odaları, Reddit tarzı forumlar ve e-posta yerine elçi koduyla kayıt.',
        h1: 'Bir sınıftan bütün okula.',
        lead: 'ReTidl bir okulda başladı ve öğrenciler için yapılıyor. Her sınıfın kendi sunucusu, ders odası ve soru-cevap kanalı olabilir; katılmak saniyeler sürer.',
        cards: [
          ['id', 'Sınıf elçileri', 'Her sınıftan bir öğrenci ReTidl Elçisi olur. Kayıt kodları oluşturur ve her kodla kaç sınıf arkadaşının katıldığını görür.'],
          ['mail', 'E-postan yok mu? Sorun değil.', 'Öğrenciler e-posta yerine elçilerinin koduyla kaydolabilir. Rozetlerinde kimin koduyla katıldıkları yazar.'],
          ['qr', 'QR ile davet', 'Tahtada bir QR kod göster; bütün sınıf saniyeler içinde sunucuna katılsın.'],
          ['book', 'Ders odaları', 'Otomatik sessize almalı ortak Pomodoro sayaçları; birlikte ders çalışmak gerçekten ders çalışmak olsun.'],
          ['megaphone', 'Sadece okunabilen duyurular', 'Sadece öğretmenlerin ya da sınıf temsilcilerinin yazabildiği kanallar. Herkes okur, kimse spam yapmaz.'],
        ],
        ambTitle: 'Sınıfının elçisi olmak ister misin?',
        ambText: 'Elçiler Elçi rozeti ve kayıt kodları oluşturabilecekleri kendi panellerini alır. Bize yaz; okulunu ve sınıfını söyle.',
        ambBtn: 'Elçi ol',
      },
      safety: {
        title: "ReTidl'da Güvenlik ve Gizlilik: Reklam Yok, Gizli IP, Gerçek Moderasyon",
        desc: 'Reklam olmadığı için reklam takibi de yok. Aramalarda IP adresin gizli, iki adımlı giriş hesabını korur, şikâyetlere moderasyon ekibi bakar.',
        h1: 'Gizliliğin pazarlık konusu değil.',
        lead: 'Reklam satmıyoruz, bu yüzden seni takip etmek için bir nedenimiz yok. İşte seni ve hesabını korumak için ReTidl\'ın yaptığı her şey.',
        cards: [
          ['block', 'Reklam takibi yok', "ReTidl'da reklam yok; yaptığın hiçbir şey reklam profili çıkarmak için toplanmaz."],
          ['lock', "Uçtan uca şifreli sohbetler", "DM ve grup sohbetleri cihazında şifrelenir. Onları sadece sohbetteki kişiler okuyabilir: ne biz ne de başkası."],
          ['speaker', 'IP adresin gizli', 'Aramalar varsayılan olarak bir aktarıcı sunucu üzerinden geçer; aradığın kişiler IP adresini göremez.'],
          ['shield', 'İki adımlı giriş', "2FA'yı aç; şifrenle yapılan her giriş, e-postana gönderilen bir kodu da ister."],
          ['flag', 'Şikâyet ve gerçek moderatörler', 'Bir kullanıcıyı, sunucuyu ya da mesajı şikâyet et. Gerçek bir moderasyon ekibi inceler; uyarabilir, susturabilir ya da yasaklayabilir.'],
          ['person', 'İstediğini engelle', 'Engellediğin kişiler sana mesaj atamaz, seni arayamaz ve arkadaş olarak ekleyemez.'],
          ['trash', 'Silmek, silmek demek', 'Hesabını sil; 14 gün sonra e-postan, şifren, profilin ve arkadaşların tamamen kaldırılır.'],
        ],
        kidsTitle: 'Veliler için',
        kidsText: `ReTidl 13 yaş ve üzeri içindir. Veliler çocuklarının verilerini görmeyi ya da silmeyi istedikleri zaman support@${SITE_HOST} adresinden isteyebilir.`,
      },
      'vs-discord': {
        title: 'ReTidl ve Discord: Dürüst Bir Karşılaştırma (2026)',
        desc: "ReTidl, Discord'la nasıl karşılaştırılır? Reklam yok, Türkiye'de VPN'siz çalışır, ders odaları ve Reddit tarzı forumlar dahili, tüm özellikler aboneliksiz ve ücretsiz. Dürüst ve yan yana bir karşılaştırma.",
        h1: 'ReTidl mi, Discord mu?',
        lead: "Discord harika bir uygulama. Ama Ekim 2024'ten beri Türkiye'de erişime kapalı ve en iyi özelliklerinin çoğu para istiyor. İşte dürüst, yan yana bir karşılaştırma.",
        colFeature: 'Özellik', colUs: 'ReTidl', colThem: 'Discord',
        rows: [
          ["Türkiye'den erişim", "Çalışır, VPN gerekmez", "Ekim 2024'ten beri mahkeme kararıyla erişim engelli", 'us'],
          ['Reklamlar', 'Hiç yok', 'Sponsorlu "Görevler" (Quests)', 'us'],
          ['Ücretli abonelik', 'Yok: tüm özellikler sonsuza dek ücretsiz', 'Nitro: aylık 9,99 $', 'us'],
          ['Ekran paylaşımı kalitesi', '1080p ve 60 fps, herkese ücretsiz', "Ücretsizde 720p, daha yükseği Nitro ile", 'us'],
          ['Ders odası (Pomodoro)', 'Dahili', 'Bot gerekir', 'us'],
          ['Oylamalı ve iç içe yorumlu Reddit tarzı forumlar', 'Dahili', 'Forum kanalları var, oylama yok', 'us'],
          ['E-posta veya telefon olmadan kayıt', 'Var, elçi koduyla', 'Yok', 'us'],
          ['Sesli ekran paylaşımı', 'Var', 'Var', 'tie'],
          ['Türkçe arayüz', 'Var', 'Var', 'tie'],
          ["Web ve Windows uygulaması", 'Var', 'Var', 'tie'],
          ['Telefon uygulaması', 'Android uygulaması ve her telefonda web', 'iOS ve Android uygulamaları', 'tie'],
          ['Botlar', 'Hazır botlar, kodsuz Bot Yapıcı ve Geliştirici Portalı', 'Binlerce bot', 'them'],
          ['Kısa video klipler ve yazı gönderileri', 'Var: Klipler ve UnReads', 'Yok', 'us'],
        ],
        noteTitle: 'Discord\'un hâlâ önde olduğu yerler',
        note: "Discord'un telefon uygulamaları ve devasa bir bot ekosistemi var; bunu açıkça söylüyoruz. Ama arkadaşlarınla ve sınıfınla reklamsız, para ödemeden ve VPN'siz konuşabileceğin bir yer istiyorsan, ReTidl tam olarak bunun için yapıldı.",
        footnote: "Karşılaştırma, Kasım 2026 itibarıyla herkese açık bilgilere dayanır. Discord'un fiyatları ve özellikleri değişebilir.",
      },
      support: {
        faqTitle: 'Sıkça sorulan sorular', faqLead: 'Hızlı bir cevap bul ya da aşağıdan bize yaz.', search: 'Yardımda ara…', noResults: 'Bir şey bulunamadı. Aşağıdan bize yaz, yardım edelim.', contactTitle: 'Hâlâ yardıma mı ihtiyacın var?', contactLead: 'ReTidl ekibine mesaj gönder. Hesaba gerek yok: e-postayla yanıt veririz.', paid: 'Ücretli Hizmet Şartları',
        faq: [["account", "person", "Hesap ve giriş", [["Nasıl hesap açarım?", `[${SITE_HOST}/app](/app) adresini ya da uygulamayı aç, **Kaydol**'u seç ve e-postanı, bir kullanıcı adı ve şifre gir. ReTidl 13 yaş ve üzeri içindir.`], ["Şifremi unuttum.", "Giriş ekranında **Şifreni mi unuttun?**'a bas ve e-postanı gir. Yeni şifre seçmen için bir bağlantı göndeririz."], ["İki faktörlü doğrulamayı nasıl açarım?", "**Ayarlar → Hesabım**'da **İki Faktörlü Doğrulama**'yı aç. Şifrenle giriş yaptığında e-postana gönderdiğimiz bir kod da gerekir."], ["Telefonda şifre yazmadan giriş yapabilir miyim?", `Evet. Uygulamada **Kodla giriş yap**'ı seç, sonra ${SITE_HOST}'da giriş yapmışken bir kod al ve uygulamaya yapıştır.`], ["Hesabımı nasıl silerim?", "**Ayarlar → Hesabım**'da **Hesabı Sil**'e bas. 14 gün sonra kalıcı olarak silinir; o zamana kadar giriş yaparsan iptal olur. [Ayrıntılar](/delete-account)."], ["Hesabım yasaklandı. Ne yapabilirim?", "Nedenini yasağı bildiren ekranda görebilirsin. Hata olduğunu düşünüyorsan aşağıdaki formla itiraz gönder (**Bir moderasyon kararına itiraz et**'i seç)."]]], ["dalga", "star", "Dalga", [["Dalga nedir?", "Dalga, ReTidl'ın uygulama içi kredisidir; arkadaşlarına hediye ve yaratıcılara bahşiş için. Mağazadaki her şey (çerçeveler, afişler, profil efektleri, paketler) herkese ücretsiz."], ["Nasıl Dalga alırım?", "Web sitesinde: **Dalga** sayfasından kartla. Android uygulamasında: Dalga sayfasından Google Play ile. iPhone uygulamasında Dalga alınamaz. Büyük paketlerde ücretsiz ek Dalga vardır."], ["Dalgayı paraya çevirebilir miyim?", "Hayır. Dalga yalnızca ReTidl içinde kullanılır; asla nakde çevrilemez, satılamaz veya takas edilemez."], ["İade alabilir miyim?", "Satın alınan veya harcanan Dalga, yasanın hak tanıdığı durumlar dışında iade edilmez. Google Play ile yapılan alımlarda Google'ın iade kuralları geçerlidir; Google bir alımı iade ederse o Dalga geri alınır."], ["Nasıl ücretsiz Dalga kazanırım?", "Arkadaşlarını davet et (**Davet Et** sayfası) ve **Sanat**'ta sanatını sipariş olarak sat."], ["Ödeme yaptım ama Dalgam gelmedi.", "Birkaç dakika bekleyip Dalga sayfasını yeniden aç. Hâlâ yoksa aşağıdaki formla kullanıcı adını ve ödeme makbuzunu ekleyerek bize yaz."]]], ["tiers", "heart", "Tide paketleri ve Mağaza", [["Tide Basic, Tide Plus ve Tide Pro nedir?", "İsim renkleri, profil efektleri, daha fazla profil, daha yüksek ekran paylaşımı kalitesi ve sunucu takviyesi gibi ekstralar veren destekçi paketleri. **Tide** sayfasında karşılaştırabilirsin."], ["Aboneliğimi nasıl iptal ederim?", "**Tide** sayfasında **Aboneliği iptal et**'e bas. Ödediğin dönemin sonuna kadar paketin devam eder ve daha fazla ücret alınmaz."], ["Dalga ile alınan paket yenilenir mi?", "Hayır. Dalga ile alınan paket 30 gün sürer ve kendiliğinden biter."], ["Mağaza ürünleri sonsuza dek benim mi?", "Dalga ile aldığın ürünler sonsuza dek senindir. Bir paketle gelen ürünler ise yalnızca o paket sende olduğu sürece senindir."], ["Hediye kodları nasıl çalışır?", "Bir hediye kodu, onu ilk kullanana bir paket, Dalga veya Mağaza ürünü verir. **Tide** sayfasından ya da bağlantısını açarak kullanabilirsin."], ["Yasaklanırsam paketime ne olur?", "Şartları ihlal ettiğin için gelen kalıcı bir yasak paketi hemen bitirir; yasanın gerektirdiği durumlar dışında iade yapılmaz. Geçici bir yasak bitirmez: paketin sende kalır. [Ücretli Hizmet Şartları](/paid-terms)'na bak."]]], ["creators", "megaphone", "Klipler", [["Klibim neden onaylanmadı?", "Klipler herkese açılmadan önce kontrol edilir. Bildirimde nedeni yazar. Düzeltip yeniden paylaş ya da aşağıdaki formla itiraz et."]]], ["calls", "speaker", "Aramalar ve uygulamalar", [["Beni duymuyorlar.", "Tarayıcının veya telefonunun ayarlarında ReTidl'a mikrofon izni ver ve **Ayarlar → Ses ve Görüntü**'de giriş cihazını kontrol et."], ["Uygulamaları nereden indiririm?", `Windows ve Android [İndir sayfasında](/download); ya da tarayıcında [${SITE_HOST}/app](/app) adresini kullan. iPhone uygulaması yolda.`], ["Aramalar kopuyor.", "Başka bir ağ dene veya VPN'i kapat. Android'de pil ayarlarından ReTidl'ın arka planda çalışmasına izin ver."]]], ["safety", "shield", "Güvenlik", [["Birini nasıl bildiririm?", "Kişiye, mesaja veya klibe sağ tıkla (ya da basılı tut) ve **Raporla**'yı seç. Ekibimiz her bildirime bakar."], ["Birini nasıl engellerim?", "Profilini aç ve **Engelle**'yi seç. Sana mesaj atamaz, profilini ve kliplerini göremez; sen de onunkileri görmezsin."], ["ReTidl'ı kimler kullanabilir?", `13 yaş ve üzeri kişiler. Veliler, support@${SITE_HOST} adresine yazarak çocuklarının verilerini görmeyi veya silmeyi isteyebilir.`]]]],
        title: 'ReTidl Destek: Yardım Al ya da Elçi Ol',
        desc: "ReTidl ekibine ulaş: hesap yardımı, hata bildirimi, itiraz, öneri ya da sınıfının ReTidl Elçisi olmak için başvur. Hesap gerekmez.",
        h1: 'Nasıl yardımcı olabiliriz?',
        lead: 'Sık sorulan sorulara hızlı cevaplar, daha fazlası gerekirse de ReTidl ekibine doğrudan ulaşma yolu.',
        cats: [['account', 'Hesap yardımı'], ['bug', 'Hata bildir'], ['appeal', 'Moderasyon kararına itiraz et'], ['feedback', 'Geri bildirim veya fikir'], ['ambassador', 'Elçi olmak için başvur'], ['other', 'Başka bir şey']],
        category: 'Konu ne hakkında?', email: 'E-posta adresin', emailHint: 'Cevabımızı buraya göndeririz.',
        username: 'ReTidl kullanıcı adın', usernameHint: 'Elçi olacak hesap. Henüz hesabın yok mu? Önce bir tane oluştur.',
        school: 'Okul', className: 'Sınıf', classPh: 'örn. 10-B',
        subject: 'Konu', text: 'Mesaj', textPh: 'Olabildiğince ayrıntılı anlat.', ambTextPh: 'Neden sınıfın için iyi bir elçi olursun?',
        send: 'Gönder', sending: 'Gönderiliyor…', done: 'Teşekkürler! #{n} numaralı destek talebin oluşturuldu. Genellikle birkaç gün içinde e-postayla cevap veririz.',
        error: `Bir şeyler ters gitti. Tekrar dene ya da support@${SITE_HOST} adresine yaz.`,
        inApp: 'Hesabın var mı? Uygulamada da (Ayarlar → Raporlar ve Destek Talepleri) talep açıp cevapları oradan takip edebilirsin.',
        ambInfo: 'Elçiler Elçi rozeti ve sınıfları için kayıt kodları oluşturabilecekleri bir panel alır.',
        defaultSubject: 'ReTidl Elçisi olmak istiyorum',
      },
      download: {
        title: "ReTidl'ı İndir: Windows, Android ve iPhone Uygulaması ya da Tarayıcıda Aç",
        desc: "ReTidl'ı ücretsiz al: Windows ya da Android uygulamasını indir veya doğrudan tarayıcında kullan. Reklam yok.",
        h1: "ReTidl'ı İndir. Ücretsiz.",
        lead: "Windows ya da Android uygulamasını indir veya ReTidl'ı tarayıcında aç. Hesabın her yerde çalışır.",
        win: ['Windows', 'Tam deneyim: oyun içi arayüz, genel kısayollar ve bilgisayarının sesiyle ekran paylaşımı.', 'Windows 10 veya 11, 64-bit'],
        web: ['Tarayıcı', "İndirme gerekmez. Chrome, Edge, Firefox ve Safari'de çalışır.", 'Tarayıcıda Aç'],
        android: ['Android', "Android telefonlar için ReTidl uygulaması: gerçek arama gibi çalan aramalar, mesaj bildirimleri ve arka planda devam eden aramalar.", 'Android 7 veya üzeri', 'Android için İndir', 'Android uygulaması yakında', 'Android · v{v} · {size} · APK dosyası: telefonun sorduğunda "bu kaynaktan yüklemeye" izin ver'],
        phone: ['iPhone', "ReTidl'ın iPhone uygulaması, Apple'ın uygulamaları erken deneme uygulaması TestFlight'ta herkese açık betada. Herkes katılabilir.", 'iPhone · herkese açık beta', "TestFlight'ta katıl", 'Nasıl yüklenir ve güncellenir'],
      },
    },
  },
};

// ---------------------------------------------------------------- icons (same paths as the app, 24x24)
const ICONS = {
  logo: 'M5 3.5h14a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-6.2L8 22v-3.5H5a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3zM7.3 11a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0-3.4 0zm6 0a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0-3.4 0zM8.5 14.2c1 .9 2.2 1.3 3.5 1.3s2.5-.4 3.5-1.3l-.9-1c-.7.6-1.6.9-2.6.9s-1.9-.3-2.6-.9z',
  play: 'M8 5v14l11-7z',
  windows: 'M3 5.5 10.5 4.4V11.5H3zM11.5 4.3 21 3v8.5h-9.5zM3 12.5h7.5v7.1L3 18.5zM11.5 12.5H21V21l-9.5-1.3z',
  apple: 'M16.37 12.6c-.03-2.6 2.12-3.85 2.22-3.91-1.21-1.77-3.09-2.01-3.76-2.04-1.6-.16-3.12.94-3.93.94-.81 0-2.06-.92-3.39-.89-1.74.03-3.35 1.01-4.25 2.57-1.81 3.14-.46 7.8 1.3 10.35.86 1.25 1.89 2.65 3.24 2.6 1.3-.05 1.79-.84 3.36-.84 1.57 0 2.01.84 3.39.81 1.4-.03 2.28-1.27 3.14-2.53.99-1.45 1.4-2.85 1.42-2.92-.03-.01-2.72-1.04-2.74-4.14zM13.8 4.96c.72-.87 1.2-2.07 1.07-3.27-1.03.04-2.28.69-3.02 1.55-.66.77-1.24 1.99-1.09 3.17 1.15.09 2.32-.58 3.04-1.45z',
  android: 'M17.6 9.48l1.84-3.18a.5.5 0 0 0-.87-.5l-1.86 3.22A11.4 11.4 0 0 0 12 8a11.4 11.4 0 0 0-4.71.99L5.43 5.79a.5.5 0 1 0-.87.5L6.4 9.48A10.8 10.8 0 0 0 1 18h22a10.8 10.8 0 0 0-5.4-8.52zM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z',
  plus: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z',
  camera: 'M12 8.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4zM9 2 7.17 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3.17L15 2H9zm3 15a5 5 0 1 1 0-10 5 5 0 0 1 0 10z',
  chat: 'M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z',
  heart: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
  help: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26A1.99 1.99 0 0 0 12 7a2 2 0 0 0-2 2H8a4 4 0 1 1 8 0c0 .88-.36 1.68-.93 2.25z',
  speaker: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
  hash: 'M20 10V8h-4V4h-2v4h-4V4H8v4H4v2h4v4H4v2h4v4h2v-4h4v4h2v-4h4v-2h-4v-4h4zm-6 4h-4v-4h4v4z',
  shield: 'M12 1 3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z',
  book: 'M21 5c-1.11-.35-2.33-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1zm0 13.5c-1.1-.35-2.3-.5-3.5-.5-1.7 0-4.15.65-5.5 1.5V8c1.35-.85 3.8-1.5 5.5-1.5 1.2 0 2.4.15 3.5.5v11.5z',
  forum: 'M21 6h-2v9H6v2c0 .55.45 1 1 1h11l4 4V7c0-.55-.45-1-1-1zm-4 6V3c0-.55-.45-1-1-1H3c-.55 0-1 .45-1 1v14l4-4h10c.55 0 1-.45 1-1z',
  lock: 'M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z',
  download: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
  globe: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm6.93 6h-2.95a15.65 15.65 0 0 0-1.38-3.56A8.03 8.03 0 0 1 18.93 8zM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96zM4.26 14C4.1 13.36 4 12.69 4 12s.1-1.36.26-2h3.38c-.08.66-.14 1.32-.14 2s.06 1.34.14 2H4.26zm.82 2h2.95c.32 1.25.78 2.45 1.38 3.56A7.99 7.99 0 0 1 5.08 16zm2.95-8H5.08a7.99 7.99 0 0 1 4.33-3.56A15.65 15.65 0 0 0 8.03 8zM12 19.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96zM14.34 14H9.66c-.09-.66-.16-1.32-.16-2s.07-1.35.16-2h4.68c.09.65.16 1.32.16 2s-.07 1.34-.16 2zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8.03 8.03 0 0 1-4.33 3.56zM16.36 14c.08-.66.14-1.32.14-2s-.06-1.34-.14-2h3.38c.16.64.26 1.31.26 2s-.1 1.36-.26 2h-3.38z',
  check: 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  minus: 'M5 11h14v2H5z',
  star: 'M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
  computer: 'M20 18c1.1 0 1.99-.9 1.99-2L22 6c0-1.1-.9-2-2-2H4c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2H0v2h24v-2h-4zM4 6h16v10H4V6z',
  smartphone: 'M17 1.01 7 1c-1.1 0-2 .9-2 2v18c0 1.1.9 2 2 2h10c1.1 0 2-.9 2-2V3c0-1.1-.9-1.99-2-1.99zM17 19H7V5h10v14z',
  id: 'M20 3H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zM8 7a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zm5 10H3.5v-.75c0-1.65 3-2.5 4.5-2.5s4.5.85 4.5 2.5V17zm7-2h-5v-2h5v2zm0-4h-5V9h5v2z',
  mail: 'M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z',
  person: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
  qr: 'M3 11h8V3H3v8zm2-6h4v4H5V5zM3 21h8v-8H3v8zm2-6h4v4H5v-4zM13 3v8h8V3h-8zm6 6h-4V5h4v4zM13 13h2v2h-2zM15 15h2v2h-2zM13 17h2v2h-2zM17 17h2v2h-2zM19 19h2v2h-2zM15 19h2v2h-2zM17 13h2v2h-2zM19 15h2v2h-2z',
  megaphone: 'M18 11v2h4v-2h-4zm-2 6.61c.96.71 2.21 1.65 3.2 2.39.4-.53.8-1.07 1.2-1.6-.99-.74-2.24-1.68-3.2-2.4-.4.54-.8 1.08-1.2 1.61zM20.4 5.6c-.4-.53-.8-1.07-1.2-1.6-.99.74-2.24 1.68-3.2 2.4.4.53.8 1.07 1.2 1.6.96-.72 2.21-1.65 3.2-2.4zM4 9c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h1v4h2v-4h1l5 3V6L8 9H4zm11.5 3c0-1.33-.58-2.53-1.5-3.35v6.69c.92-.81 1.5-2.01 1.5-3.34z',
  block: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zM4 12c0-4.42 3.58-8 8-8 1.85 0 3.55.63 4.9 1.69L5.69 16.9A7.902 7.902 0 0 1 4 12zm8 8c-1.85 0-3.55-.63-4.9-1.69L18.31 7.1A7.902 7.902 0 0 1 20 12c0 4.42-3.58 8-8 8z',
  flag: 'M14.4 6 14 4H5v17h2v-7h5.6l.4 2h7V6z',
  trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  menu: 'M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z',
  arrow: 'M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z',
};
const icon = (n, s = 24) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="${ICONS[n]}"/></svg>`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------------------------------------------------------------- building blocks
// The main button always goes to the download page (the files themselves are on that page). On Android phones
// it's labelled for the Android app instead of the Windows one; that swap happens in the browser (ANDROID_JS),
// not here, so a cached page is still right for every visitor.
const apkMetaText = (L, ctx) => L.apkMeta.replace('{v}', ctx.apk.version).replace('{size}', `${Math.round(ctx.apk.size / 1048576)} MB`);
const androidAttrs = (L, ctx) => (ctx.apk ? ` data-android-label="${esc(L.downloadAndroid)}" data-android-meta="${esc(apkMetaText(L, ctx))}"` : '');
const ANDROID_JS = `(function () {
  if (!/Android/i.test(navigator.userAgent)) return;
  document.querySelectorAll('a[data-android-label]').forEach(function (a) {
    var label = a.querySelector('[data-dl-label]');
    if (label) label.textContent = a.getAttribute('data-android-label');
    var meta = a.closest('.cta-row') && a.closest('.cta-row').parentNode.querySelector('.dl-meta');
    if (meta) meta.textContent = a.getAttribute('data-android-meta');
  });
})();`;
// choosing a language in the menu also sets it for the app (the same setting as Settings → Language there), and
// counts as the first-visit choice (js/langpick.js)
// an ad or a post that links here with ?ref=<tag> (letters, digits and -, up to 40): kept for 30 days and sent with
// the sign-up (users[id].ref), so the staff see how many people each link brought (Admin Panel → Ad Links).
// (not the same as /app?ref=, which is a friend's invite code)
const ADREF_JS = `(function () {
  try {
    var tag = new URLSearchParams(location.search).get('ref') || '';
    if (/^[A-Za-z0-9-]{1,40}$/.test(tag)) localStorage.setItem('retidl.adref', JSON.stringify({ tag: tag.toLowerCase(), at: Date.now() }));
  } catch (e) {}
})();`;
const SETLANG_JS = `(function () {
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-setlang]');
    if (!a) return;
    try {
      var p = JSON.parse(localStorage.getItem('accord.prefs') || '{}') || {};
      p.lang = a.getAttribute('data-setlang');
      localStorage.setItem('accord.prefs', JSON.stringify(p));
      localStorage.setItem('retidl.langPicked', '1');
    } catch (x) {}
  });
})();`;
function downloadButtons(L, ctx, { big = true } = {}) {
  const cls = big ? ' btn-lg' : '';
  const dl = ctx.installer
    ? `<a class="btn btn-brand${cls}" href="${ctx.downloadPage}"${androidAttrs(L, ctx)}>${icon('download', 20)}<span data-dl-label>${esc(L.download)}</span></a>`
    : `<a class="btn btn-brand${cls}" href="${ctx.downloadPage}"${androidAttrs(L, ctx)}>${icon('download', 20)}<span data-dl-label>${esc(L.downloadSoon)}</span></a>`;
  return `${dl}<a class="btn btn-grey${cls}" href="/app">${icon('globe', 20)}${esc(L.openWeb)}</a>`;
}
const dlMeta = (L, ctx) => (ctx.installer ? esc(L.dlMeta.replace('{v}', ctx.installer.version).replace('{size}', `${Math.round(ctx.installer.size / 1048576)} MB`)) : '');
const pageHero = (P) => `<div class="wrap page-hero"><h1>${esc(P.h1)}</h1><p class="lead">${esc(P.lead)}</p></div>`;
function cta(L, ctx) {
  return `<section class="cta"><div class="wrap"><h2>${esc(L.ctaTitle)}</h2><p class="sub center">${esc(L.ctaText)}</p>
    <div class="cta-row center">${downloadButtons(L, ctx)}</div></div></section>`;
}
function mock(L) {
  const m = L.mock;
  return `<div class="mock" aria-hidden="true">
    <div class="mock-rail"><i></i><i class="on"></i><i></i><i></i></div>
    <div class="mock-side"><b>${esc(m.server)}</b><small>${esc(m.text)}</small>
      <span class="on">${icon('hash', 16)}${esc(m.general)}</span><span>${icon('forum', 16)}${esc(m.qa)}</span>
      <small>${esc(m.voice)}</small><span>${icon('book', 16)}${esc(m.study)}</span><em>${esc(m.timer)}</em></div>
    <div class="mock-chat">
      <div class="msg"><div class="av" style="background:#e67e22">${esc(m.a[0])}</div><div><b>${esc(m.a)}</b><p>${esc(m.m1)}</p></div></div>
      <div class="msg"><div class="av" style="background:#3498db">${esc(m.b[0])}</div><div><b>${esc(m.b)}</b><p>${esc(m.m2)}</p></div></div>
      <div class="msg"><div class="av" style="background:#e67e22">${esc(m.a[0])}</div><div><b>${esc(m.a)}</b><p>${esc(m.m3)}</p></div></div>
      <div class="mock-input"></div></div></div>`;
}
/** a comparison as a short article: the table, a few sections, questions and answers, the verdict, the others */
function vsArticle(L, P, ctx, href, slug) {
  return `${pageHero(P)}
    <section><div class="wrap">${compareTable(P, P.rows)}</div></section>
    <section><div class="wrap vs-article">
      ${P.sections.map(([h, p]) => `<h2>${esc(h)}</h2><p>${esc(p)}</p>`).join('')}
      ${P.steps?.length ? `<h2>${esc(L === T.tr ? `${P.fromName} ReTidl'a geçmek` : `Moving from ${P.name} to ReTidl`)}</h2><ol class="vs-steps">${P.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
      <div class="note"><h3>${esc(L === T.tr ? 'Sonuç' : 'The verdict')}</h3><p>${esc(P.verdict)}</p></div>
      <h2>${esc(L === T.tr ? 'Sık sorulanlar' : 'Questions people ask')}</h2>
      <div class="vs-faq">${P.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
      <p class="fine">${esc(P.footnote)} ${esc(P.trademark)}</p>
    </div></section>
    ${moreCompares(L, href, slug)}`;
}
function compareTable(P, rows) {
  const mark = (who, side) => (who === 'tie' ? 'tie' : who === side ? 'win' : 'lose');
  return `<div class="table-wrap"><table class="compare">
    <thead><tr><th>${esc(P.colFeature)}</th><th class="us">${icon('logo', 20)} ${esc(P.colUs)}</th><th>${esc(P.colThem)}</th></tr></thead>
    <tbody>${rows.map(([f, us, them, who]) => `<tr><th scope="row">${esc(f)}</th>
      <td class="${mark(who, 'us')}" data-label="${esc(P.colUs)}">${icon(who === 'them' ? 'minus' : 'check', 18)}<span>${esc(us)}</span></td>
      <td class="${mark(who, 'them')}" data-label="${esc(P.colThem)}">${icon(who === 'us' ? 'close' : who === 'tie' ? 'check' : 'check', 18)}<span>${esc(them)}</span></td></tr>`).join('')}</tbody>
  </table></div>`;
}

// ---------------------------------------------------------------- pages
const BODIES = {
  klasik(L, P, ctx, href) {
    const c = P.collage, m = L.mock;
    const M = (kind, color, size, cls, flip) => MASCOT.pick({ kind, color: MASCOT.COLORS[color], size, cls, flip });
    const av = (letter, color) => `<i class="hm-av" style="background:${color}">${esc(letter)}</i>`;
    // the app as it looks, on a computer: servers, channels, a chat and who's in the voice channel
    const win = `<div class="hm-win"><div class="hm-bar"><i></i><i></i><i></i></div><div class="hm-body">
        <div class="hm-rail"><b class="on">${icon('logo', 22)}</b><b style="background:#4f9cf0">9A</b><b style="background:#eb5ea4">🎮</b><b style="background:#f0b232">📚</b></div>
        <div class="hm-side"><h5>${esc(m.server)}</h5><small>${esc(m.text)}</small><span class="on">${icon('hash', 16)}${esc(m.general)}</span><span>${icon('forum', 16)}${esc(m.qa)}</span><small>${esc(m.voice)}</small><span>${icon('speaker', 16)}${esc(m.study)}</span>
          <div class="hm-vc">${av('杰', '#8b5cf6')}${av('萱', '#eb5ea4')}${av('浩', '#4f9cf0')}</div><em>${esc(m.timer)}</em></div>
        <div class="hm-chat">
          <div class="hm-msg">${av('林', '#9b6cf0')}<div><b>小林 <small>14:02</small></b><p>${esc(m.m1)}</p></div></div>
          <div class="hm-msg">${av(m.b[0], '#4f9cf0')}<div><b>${esc(m.b)} <small>14:03</small></b><p>${esc(m.m2)}</p></div></div>
          <div class="hm-msg">${av('林', '#9b6cf0')}<div><b>小林 <small>14:05</small></b><p>${esc(m.m3)}</p></div></div>
          <div class="hm-input">${icon('plus', 16)}<span>#${esc(m.general)}</span></div></div></div></div>`;
    const phone = (inner, cls = '') => `<div class="hm-phone ${cls}"><div class="hm-notch"></div>${inner}</div>`;
    const clip = `<div class="hm-clip"><span class="hm-play">${icon('play', 40)}</span><div class="hm-cap"><b>@${esc(c.user)}</b><p>${esc(c.clip)}</p></div><div class="hm-acts"><span>${icon('heart', 26)}<small>${esc(c.views)}</small></span><span>${icon('chat', 22)}<small>312</small></span></div></div>`;
    const MOCK = {
      server: `<div class="hm-card hm-g1">${win}</div>`,
      call: `<div class="hm-card hm-g2"><div class="hm-call">
          <div class="hm-tile big"><span class="hm-live">${esc(P.live)}</span><div class="hm-screen"><i></i><i></i><i></i></div><small>${icon('computer', 14)} 小林</small></div>
          <div class="hm-tile" style="--t:#2d74c4">${av('杰', '#4f9cf0')}<small>阿杰</small></div>
          <div class="hm-tile" style="--t:#a83c79">${av('萱', '#eb5ea4')}<small>雨萱</small></div>
          <div class="hm-tile" style="--t:#a8761a">${av('浩', '#f0b232')}<small>浩然</small></div></div></div>`,
      clip: `<div class="hm-card hm-g3">${phone(clip)}</div>`,
      social: `<div class="hm-card hm-g4"><div class="hm-social">
          <div class="hm-stories"><b>${esc(P.storyTitle)}</b><div>${c.story.map((n, k) => `<span class="${k ? 'ring' : 'me'}">${av(n[0], ['#8b5cf6', '#4f9cf0', '#eb5ea4', '#f0b232'][k])}<small>${esc(n)}</small></span>`).join('')}</div></div>
          <div class="hm-read">${av(c.user[0].toUpperCase(), '#9b6cf0')}<div><b>${esc(c.user)} <small>2s</small></b><p>${esc(c.read).replace(/#(\S+)/g, '<em>#$1</em>')}</p><span>${icon('heart', 15)} ${esc(c.like)} &nbsp; ${icon('chat', 15)} 7</span></div></div></div></div>`,
      study: `<div class="hm-card hm-g5">${MASCOT.stand('sadcan', 150, 'hm-card-m')}<div class="hm-study"><div class="hm-ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,.15)" stroke-width="10"/><circle cx="60" cy="60" r="52" fill="none" stroke="#a78bfa" stroke-width="10" stroke-linecap="round" stroke-dasharray="327" stroke-dashoffset="90" transform="rotate(-90 60 60)"/></svg><div><b>24:12</b><small>${esc(P.study[0])}</small></div></div>
          <div class="hm-study-r"><b>${icon('book', 18)} ${esc(P.study[2])}</b><small>${esc(P.study[1])}</small><div class="hm-row">${av('杰', '#8b5cf6')}${av('萱', '#eb5ea4')}${av('浩', '#4f9cf0')}${av('林', '#9b6cf0')}</div></div></div></div>`,
    };
    const PEEK = { server: ['wave', 'green'], call: ['headphones', 'pink'], clip: ['phone', 'blue'], social: ['party', 'yellow'], study: ['book', 'purple'] };
    return `<div class="hm">
      <div class="hm-stars" aria-hidden="true"></div>
      <section class="hm-hero"><div class="wrap hm-hero-in">
        <div class="hm-hero-t"><h1>${esc(P.h1)}</h1><p>${esc(P.lead)}</p></div>
        <div class="hm-hero-art" aria-hidden="true">${win}${phone(clip, 'hm-phone-hero')}
          ${MASCOT.stand('halaycan', 230, 'hm-hero-m')}</div>
      </div>
      <div class="wrap hm-ctas">${downloadButtons(L, ctx)}</div><div class="dl-meta hm-meta">${dlMeta(L, ctx)}</div>
      <p class="hm-cmp"><a href="${href('compare')}">${esc(P.heroCompare)} ${icon('arrow', 16)}</a></p></section>
      ${P.panels.map(([k, h, p], n) => `<section class="hm-sec"><div class="wrap"><div class="hm-panel ${n % 2 ? 'rev' : ''}">
        <div class="hm-mock">${MOCK[k]}</div>
        <div class="hm-txt"><h2>${esc(h)}</h2><p>${esc(p)}</p></div></div></div></section>`).join('')}
      <section class="hm-sec"><div class="wrap hm-one"><h2>${esc(P.oneTitle)}</h2><p class="hm-sub">${esc(P.oneLead)}</p>
        <div class="one"><div class="one-row one-head"><span></span><span>${esc(P.oneUs)}</span><span>${esc(P.oneThem)}</span></div>
          ${P.oneRows.map(([f, apps]) => `<div class="one-row"><span class="one-f">${esc(f)}</span><span class="one-us">${icon('check', 20)}</span><span class="one-them">${esc(apps)}</span></div>`).join('')}</div></div></section>
      <section class="hm-sec"><div class="wrap hm-cmpbox"><h2>${esc(P.cmpTitle)}</h2><p class="hm-sub">${esc(P.cmpLead)}</p>
        <div class="vs-more">${ALL_VS.map(([sl, n]) => `<a class="vs-chip" href="${href('vs-' + sl)}">ReTidl vs ${esc(n)}</a>`).join('')}</div>
        <a class="btn btn-white btn-lg" href="${href('compare')}">${esc(P.cmpBtn)} ${icon('arrow', 18)}</a></div></section>
      <section class="hm-sec"><div class="wrap noads hm-noads">${MASCOT.stand('sinircan', 190, 'hm-noads-m')}
        <div><div class="kicker">${esc(P.noAdsKicker)}</div><h2>${esc(P.noAdsTitle)}</h2><p class="sub">${esc(P.noAdsText)}</p></div>
        <ul class="zero">${P.noAdsList.map((x) => `<li>${icon('check', 20)}${esc(x)}</li>`).join('')}</ul></div></section>
    </div>`;
  },
  ''(L, P, ctx, href, lang) {
    const m = L.mock;
    const av = (letter, color) => `<i class="hm-av" style="background:${color}">${esc(letter)}</i>`;
    // the app, big: servers, channels, the chat and who is online
    const win = `<div class="hm-win nw-win"><div class="hm-bar"><i></i><i></i><i></i></div><div class="hm-body">
        <div class="hm-rail"><b class="on">${icon('logo', 22)}</b><b style="background:#4f9cf0">9A</b><b style="background:#eb5ea4">🎮</b><b style="background:#f0b232">📚</b></div>
        <div class="hm-side"><h5>${esc(m.server)}</h5><small>${esc(m.text)}</small><span class="on">${icon('hash', 16)}${esc(m.general)}</span><span>${icon('forum', 16)}${esc(m.qa)}</span><small>${esc(m.voice)}</small><span>${icon('speaker', 16)}${esc(m.study)}</span>
          <div class="hm-vc">${av('杰', '#8b5cf6')}${av('萱', '#eb5ea4')}${av('浩', '#4f9cf0')}</div><em>${esc(m.timer)}</em></div>
        <div class="hm-chat">
          <div class="hm-msg">${av('林', '#9b6cf0')}<div><b>小林 <small>14:02</small></b><p>${esc(m.m1)}</p></div></div>
          <div class="hm-msg">${av(m.b[0], '#4f9cf0')}<div><b>${esc(m.b)} <small>14:03</small></b><p>${esc(m.m2)}</p></div></div>
          <div class="hm-msg">${av('林', '#9b6cf0')}<div><b>小林 <small>14:05</small></b><p>${esc(m.m3)}</p></div></div>
          <div class="hm-input">${icon('plus', 16)}<span>#${esc(m.general)}</span></div></div>
        <div class="nw-members"><small>${esc(L.online4)}</small>${[['琪', '#8b5cf6', '思琪'], ['萱', '#eb5ea4', '雨萱'], ['浩', '#4f9cf0', '浩然'], ['林', '#9b6cf0', '小林']].map(([x, c2, nm]) => `<span>${av(x, c2)}<b>${esc(nm)}</b></span>`).join('')}</div></div></div>`;
    return HOME2.body(lang, ctx, href, { esc, icon, win, stand: (n2, s2, c2) => MASCOT.stand(n2, s2, c2), vs: ALL_VS });
  },
  features(L, P, ctx, href) {
    return `${pageHero(P)}
    ${P.spots.map(([ic, kicker, h, p, list], i) => `<section class="${i % 2 ? 'band' : ''}"><div class="wrap spot">
      <div class="spot-ic">${icon(ic, 56)}</div>
      <div><div class="kicker">${esc(kicker)}</div><h2>${esc(h)}</h2><p class="sub">${esc(p)}</p>
        <ul class="ticks">${list.map((x) => `<li>${icon('check', 20)}${esc(x)}</li>`).join('')}</ul></div></div></section>`).join('')}`;
  },
  school(L, P, ctx, href) {
    return `${pageHero(P)}
    <section><div class="wrap"><div class="grid">${P.cards.map(([ic, h, p]) => `<div class="card"><div class="ic">${icon(ic)}</div><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('')}</div></div></section>
    <section class="band"><div class="wrap callout"><div><h2>${esc(P.ambTitle)}</h2><p class="sub">${esc(P.ambText)}</p></div>
      <a class="btn btn-brand btn-lg" href="${href('support/contact')}?type=ambassador">${icon('id', 20)}${esc(P.ambBtn)}</a></div></section>`;
  },
  support(L, P, ctx, href, lang) {
    const H = P.help;
    const all = P.faq.flatMap(([k, ic, title, qs]) => qs.map(([q, a], n) => ({ k, title, q, a, n })));
    return `<div class="wrap page-hero hc-hero"><h1>${esc(P.h1)}</h1><p class="lead">${esc(P.lead)}</p>
      <label class="faq-search hc-search">${icon('help', 20)}<input type="search" data-hc-q placeholder="${esc(H.search)}" aria-label="${esc(H.search)}"></label>
      <div class="hc-hits" hidden>${all.map((x) => `<a class="hc-hit" href="${href('support/' + x.k)}#q${x.n}" data-t="${esc((x.q + ' ' + x.a).toLocaleLowerCase(lang))}"><b>${esc(x.q)}</b><small>${esc(x.title)}</small></a>`).join('')}<p class="hc-none" hidden>${esc(H.noResults)}</p></div></div>
    <section class="hc-sec"><div class="wrap"><h2>${esc(H.topics)}</h2>
      <div class="hc-topics">${P.faq.map(([k, ic, title, qs]) => `<a class="hc-topic" href="${href('support/' + k)}"><span class="tile-ic">${icon(ic, 24)}</span><h3>${esc(title)}</h3><ul>${qs.slice(0, 3).map(([q]) => `<li>${esc(q)}</li>`).join('')}</ul><small>${esc(H.articles.replace('{n}', qs.length))} ${icon('arrow', 14)}</small></a>`).join('')}</div></div></section>
    <section class="band"><div class="wrap"><h2>${esc(H.popular)}</h2>
      <div class="hc-popular">${P.faq.slice(0, 8).map(([k, , title, qs]) => `<a href="${href('support/' + k)}#q0">${icon('help', 18)}<span>${esc(qs[0][0])}</span><small>${esc(title)}</small></a>`).join('')}</div></div></section>
    <section><div class="wrap hc-contact"><div><h2>${esc(H.contactCard)}</h2><p class="sub">${esc(H.contactCardText)}</p></div><a class="btn btn-brand btn-lg" href="${href('support/contact')}">${icon('mail', 20)}${esc(H.contactBtn)}</a></div></section>
    <script>${HC_JS}</script>`;
  },
  'support/topic'(L, P, ctx, href, lang) {
    const S = P.S, H = S.help;
    return `<div class="wrap hc-crumbs"><a href="${href('support')}">${icon('help', 16)} ${esc(H.back)}</a><span>›</span><b>${esc(P.h1)}</b></div>
    <div class="wrap hc-layout">
      <aside class="hc-side"><b>${esc(H.topics)}</b>${S.faq.map(([k, ic, title]) => `<a href="${href('support/' + k)}" ${k === P.topic ? 'aria-current="page"' : ''}>${icon(ic, 18)}${esc(title)}</a>`).join('')}<a href="${href('support/contact')}">${icon('mail', 18)}${esc(H.contactBtn)}</a></aside>
      <div class="hc-main">
        <div class="hc-title"><span class="tile-ic">${icon(P.ic, 28)}</span><div><h1>${esc(P.h1)}</h1><p class="sub">${esc(P.lead)}</p></div></div>
        <ol class="hc-toc">${P.qs.map(([q], n) => `<li><a href="#q${n}">${esc(q)}</a></li>`).join('')}</ol>
        ${P.qs.map(([q, a], n) => `<article class="hc-art" id="q${n}"><h2>${esc(q)}</h2><p>${rich(a, href)}</p></article>`).join('')}
        <div class="hc-contact hc-contact-sm"><div><h3>${esc(H.notFound)}</h3><p class="sub">${esc(H.contactCardText)}</p></div><a class="btn btn-brand" href="${href('support/contact')}">${icon('mail', 18)}${esc(H.contactBtn)}</a></div>
      </div>
    </div>`;
  },
  'support/contact'(L, P, ctx, href, lang) {
    const H = P.help;
    return `<div class="wrap hc-crumbs"><a href="${href('support')}">${icon('help', 16)} ${esc(H.back)}</a><span>›</span><b>${esc(P.h1)}</b></div>
    <section class="band" id="contact"><div class="wrap support"><div class="faq-head"><h2>${esc(P.contactTitle)}</h2><p class="sub">${esc(P.contactLead)}</p></div>
      <form class="sform" novalidate data-lang="${lang}" data-done="${esc(P.done)}" data-error="${esc(P.error)}" data-sending="${esc(P.sending)}" data-amb-subject="${esc(P.defaultSubject)}" data-text-ph="${esc(P.textPh)}" data-amb-text-ph="${esc(P.ambTextPh)}">
        <label for="s-cat">${esc(P.category)}</label>
        <select id="s-cat" name="category">${P.cats.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select>
        <div class="amb-only" hidden><p class="amb-info">${icon('id', 18)}${esc(P.ambInfo)}</p></div>
        <label for="s-email">${esc(P.email)}</label>
        <input id="s-email" name="email" type="email" autocomplete="email" maxlength="254" required>
        <small>${esc(P.emailHint)}</small><span class="err" data-for="email"></span>
        <div class="amb-only" hidden>
          <label for="s-user">${esc(P.username)}</label>
          <input id="s-user" name="username" maxlength="33" autocomplete="username" spellcheck="false" placeholder="@">
          <small>${esc(P.usernameHint)}</small><span class="err" data-for="username"></span>
          <div class="two">
            <div><label for="s-school">${esc(P.school)}</label><input id="s-school" name="school" maxlength="100"><span class="err" data-for="school"></span></div>
            <div><label for="s-class">${esc(P.className)}</label><input id="s-class" name="grade" maxlength="40" placeholder="${esc(P.classPh)}"><span class="err" data-for="className"></span></div>
          </div>
        </div>
        <label for="s-subject">${esc(P.subject)}</label>
        <input id="s-subject" name="subject" maxlength="100" required><span class="err" data-for="subject"></span>
        <label for="s-text">${esc(P.text)}</label>
        <textarea id="s-text" name="text" rows="7" maxlength="2000" required placeholder="${esc(P.textPh)}"></textarea><span class="err" data-for="text"></span>
        <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">
        ${ctx.turnstile ? `<div class="cf-turnstile" data-sitekey="${esc(ctx.turnstile)}" data-action="support" data-theme="dark" data-appearance="interaction-only" data-language="${lang}"></div><span class="err" data-for="captcha"></span>` : ''}
        <button class="btn btn-brand btn-lg" type="submit">${esc(P.send)}</button>
        <div class="sform-msg" role="status"></div>
      </form>
      <p class="fine">${esc(P.inApp)}</p>
    </div></section>
    ${ctx.turnstile ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>' : ''}
    <script>${SUPPORT_JS}</script>`;
  },
  safety(L, P, ctx, href) {
    return `${pageHero(P)}
    <section><div class="wrap"><div class="grid">${P.cards.map(([ic, h, p]) => `<div class="card"><div class="ic">${icon(ic)}</div><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('')}</div></div></section>
    <section class="band"><div class="wrap callout"><div><h2>${esc(P.kidsTitle)}</h2><p class="sub">${esc(P.kidsText)}</p></div></div></section>`;
  },
  compare(L, P, ctx, href) {
    const M = P.matrix, W = M[L === T.tr ? 'tr' : 'en'];
    const cell = (v) => (v === 'y' ? `<td class="mx-y" title="${esc(W.yes)}">${icon('check', 18)}</td>` : v === 'p' ? `<td class="mx-p" title="${esc(W.part)}">${icon('minus', 18)}</td>` : `<td class="mx-n" title="${esc(W.no)}">${icon('close', 16)}</td>`);
    const slugOf = (name) => ALL_VS.find(([, n]) => n === name)?.[0];
    return `${pageHero(P)}
    <section><div class="wrap"><h2>${esc(W.title)}</h2><p class="sub">${esc(W.lead)}</p>
      <div class="table-wrap mx-wrap"><table class="mx"><thead><tr><th></th>${M.apps.map((a, k) => `<th class="${k ? '' : 'mx-us'}">${k ? `<a href="${href('vs-' + slugOf(a))}">${esc(a)}</a>` : `${icon('logo', 18)} ${esc(a)}`}</th>`).join('')}</tr></thead>
        <tbody>${M.rows.map(([key, v]) => `<tr><th scope="row">${esc(W.labels[key])}</th>${[...v].map(cell).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="fine">${icon('check', 14)} ${esc(W.yes)} · ${icon('minus', 14)} ${esc(W.part)} · ${icon('close', 12)} ${esc(W.no)}. ${esc(W.note)}</p></div></section>
    <section><div class="wrap"><div class="vs-grid">${ALL_VS.map(([sl, n]) => { const X = L.pages['vs-' + sl]; return `<a class="card vs-card" href="${href('vs-' + sl)}"><span class="vs-names">${icon('logo', 22)} ReTidl <i>vs</i> ${esc(n)}</span><h3>${esc(X.h1)}</h3><p>${esc(X.lead)}</p><span class="text-link">${esc(P.read)} ${icon('arrow', 16)}</span></a>`; }).join('')}</div></div></section>`;
  },
  'vs-whatsapp'(L, P, ctx, href) { return vsArticle(L, P, ctx, href, 'whatsapp'); },
  'vs-instagram'(L, P, ctx, href) { return vsArticle(L, P, ctx, href, 'instagram'); },
  'vs-tiktok'(L, P, ctx, href) { return vsArticle(L, P, ctx, href, 'tiktok'); },
  'vs-telegram'(L, P, ctx, href) { return vsArticle(L, P, ctx, href, 'telegram'); },
  'vs-snapchat'(L, P, ctx, href) { return vsArticle(L, P, ctx, href, 'snapchat'); },
  'vs-threads'(L, P, ctx, href) { return vsArticle(L, P, ctx, href, 'threads'); },
  'vs-x'(L, P, ctx, href) { return vsArticle(L, P, ctx, href, 'x'); },
  'vs-discord'(L, P, ctx, href) {
    return `${pageHero(P)}
    <section><div class="wrap">${compareTable(P, P.rows)}
      <div class="note"><h3>${esc(P.noteTitle)}</h3><p>${esc(P.note)}</p></div>
      <p class="fine">${esc(P.footnote)} ${esc(L.trademark)}</p></div></section>
    ${moreCompares(L, href, 'discord')}`;
  },
  download(L, P, ctx, href) {
    const [wt, wp, wm] = P.win;
    const [bt, bp, bb] = P.web;
    const [pt, pp, pm, pb, pg] = P.phone;
    const [at, ap, am, ab, asoon, ameta] = P.android;
    const apkMeta = ctx.apk ? esc(ameta.replace('{v}', ctx.apk.version).replace('{size}', `${Math.round(ctx.apk.size / 1048576)} MB`)) : esc(am);
    return `${pageHero(P)}
    <section><div class="wrap"><div class="grid grid-4">
      <div class="card dl"><div class="ic">${icon('computer')}</div><h3>${esc(wt)}</h3><p>${esc(wp)}</p>
        ${ctx.installer ? `<a class="btn btn-brand" href="/download/windows">${icon('download', 20)}${esc(L.download)}</a>` : `<a class="btn btn-brand" aria-disabled="true">${esc(L.downloadSoon)}</a>`}
        <small>${dlMeta(L, ctx) || esc(wm)}</small></div>
      <div class="card dl dl-android"><div class="ic">${icon('smartphone')}</div><h3>${esc(at)}</h3><p>${esc(ap)}</p>
        ${ctx.apk ? `<a class="btn btn-brand" href="/download/android">${icon('download', 20)}${esc(ab)}</a>` : `<a class="btn btn-brand" aria-disabled="true">${esc(asoon)}</a>`}
        <small>${apkMeta}</small></div>
      <div class="card dl"><div class="ic">${icon('globe')}</div><h3>${esc(bt)}</h3><p>${esc(bp)}</p>
        <a class="btn btn-grey" href="/app">${icon('globe', 20)}${esc(bb)}</a><small>untidl.com/app</small></div>
      <div class="card dl"><div class="ic">${icon('smartphone')}</div><h3>${esc(pt)}</h3><p>${esc(pp)}</p>
        <a class="btn btn-brand" href="https://testflight.apple.com/join/J8exJKhn" rel="noopener">${icon('download', 20)}${esc(pb)}</a><small>${esc(pm)} · <a href="/ios">${esc(pg)}</a></small></div>
    </div></div></section>`;
  },
};

// the Help Center's search: the questions of every topic that have all the words typed
const HC_JS = `(function () {
  var q = document.querySelector('[data-hc-q]'); if (!q) return;
  var box = document.querySelector('.hc-hits'), none = document.querySelector('.hc-none');
  q.addEventListener('input', function () {
    var words = q.value.trim().toLocaleLowerCase(document.documentElement.lang).split(/\\s+/).filter(Boolean), n = 0;
    box.hidden = !words.length;
    document.querySelectorAll('.hc-hit').forEach(function (a) {
      var ok = words.length && words.every(function (w) { return a.dataset.t.indexOf(w) >= 0; }) && n < 8;
      a.hidden = !ok; if (ok) n++;
    });
    none.hidden = !!n;
  });
})();`;
// the FAQ: typing filters the questions (and opens the ones that match), the categories jump to their part
const FAQ_JS = `(function () {
  var q = document.querySelector('[data-faq-q]'); if (!q) return;
  var none = document.querySelector('.faq-none');
  q.addEventListener('input', function () {
    var v = q.value.trim().toLocaleLowerCase(), any = false;
    document.querySelectorAll('.faq-group').forEach(function (g) {
      var hit = 0;
      g.querySelectorAll('.faq-q').forEach(function (d) {
        var ok = !v || d.textContent.toLocaleLowerCase().indexOf(v) >= 0;
        d.hidden = !ok; d.open = !!v && ok; if (ok) hit++;
      });
      g.hidden = !hit; if (hit) any = true;
    });
    none.hidden = any;
  });
})();`;

// the support form: show the ambassador fields for that type, send it as JSON
const SUPPORT_JS = `(function () {
  var f = document.querySelector('.sform'); if (!f) return;
  var amb = function () { return f.category.value === 'ambassador'; };
  var sync = function () {
    document.querySelectorAll('.amb-only').forEach(function (el) { el.hidden = !amb(); });
    f.text.placeholder = amb() ? f.dataset.ambTextPh : f.dataset.textPh;
    if (amb() && !f.subject.value) f.subject.value = f.dataset.ambSubject;
    if (!amb() && f.subject.value === f.dataset.ambSubject) f.subject.value = '';
  };
  if (/[?&]type=ambassador/.test(location.search)) f.category.value = 'ambassador';
  f.category.onchange = sync; sync();
  f.onsubmit = function (e) {
    e.preventDefault();
    var btn = f.querySelector('button[type=submit]'), msg = f.querySelector('.sform-msg'), label = btn.textContent;
    f.querySelectorAll('.err').forEach(function (x) { x.textContent = ''; });
    msg.textContent = ''; msg.className = 'sform-msg';
    btn.disabled = true; btn.textContent = f.dataset.sending;
    var body = {}; ['category', 'email', 'username', 'school', 'subject', 'text', 'website'].forEach(function (k) { body[k] = f[k].value; });
    body.className = f.grade.value;
    var tok = f.querySelector('[name="cf-turnstile-response"]'); body.captcha = tok ? tok.value : '';
    body.lang = f.dataset.lang;
    fetch('/api/support', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        btn.disabled = false; btn.textContent = label;
        try { if (window.turnstile) window.turnstile.reset(); } catch (e) {} // each token works once
        if (r.ok) { f.reset(); sync(); msg.className = 'sform-msg ok'; msg.textContent = f.dataset.done.replace('{n}', r.number || ''); return; }
        var slot = r.field && f.querySelector('.err[data-for="' + r.field + '"]');
        if (slot) { slot.textContent = r.error; (f[r.field] || {}).focus && f[r.field].focus(); }
        else { msg.className = 'sform-msg bad'; msg.textContent = r.error || f.dataset.error; }
      })
      .catch(function () { btn.disabled = false; btn.textContent = label; msg.className = 'sform-msg bad'; msg.textContent = f.dataset.error; });
  };
})();`;

// ---------------------------------------------------------------- the comparisons (server/compare.js)
for (const lang of ['en', 'tr']) {
  for (const slug of COMPARE.SLUGS) T[lang].pages['vs-' + slug] = COMPARE.pageFor(slug, lang);
  T[lang].pages.compare = lang === 'tr' ? {
    title: 'ReTidl Karşılaştırmaları: Discord, WhatsApp, Instagram, TikTok ve Fazlası (2026)',
    desc: 'ReTidl\'ı Discord, WhatsApp, Instagram, TikTok, Telegram, Snapchat, Threads ve X ile karşılaştır: reklamsız, telefon numarası gerekmez, sunucular, ses kanalları, klipler ve UnReads tek uygulamada.',
    h1: 'ReTidl ile karşılaştır', lead: 'Sohbet, arama, klip ve gönderi: her biri için ayrı bir uygulama mı, yoksa hepsi tek yerde mi? Her uygulamayla dürüst bir karşılaştırma.',
    more: 'Diğer karşılaştırmalar', read: 'Karşılaştırmayı oku',
  } : {
    title: 'ReTidl Comparisons: Discord, WhatsApp, Instagram, TikTok and More (2026)',
    desc: 'Compare ReTidl with Discord, WhatsApp, Instagram, TikTok, Telegram, Snapchat, Threads and X: no ads, no phone number needed, servers, voice channels, clips and UnReads in one app.',
    h1: 'Compare ReTidl', lead: 'Chat, calls, clips and posts: a different app for each, or all of them in one place? An honest comparison with each app.',
    more: 'More comparisons', read: 'Read the comparison',
  };
}
const ALL_VS = [['discord', 'Discord'], ...COMPARE.SLUGS.map((s) => [s, COMPARE.NAMES[s]])];
for (const lang of ['en', 'tr']) {
  const P = T[lang].pages;
  for (const [pg, [title, desc]] of Object.entries(COPY.TITLES[lang])) Object.assign(P[pg], { title, desc });
  Object.assign(P[''], COPY.HOME[lang]);
  P.klasik = P[''];
  P.features.spots = [...P.features.spots.slice(0, 2), ...COPY.SPOTS[lang], ...P.features.spots.slice(2)];
  P.compare.matrix = COPY.MATRIX;
  // the Help Center: every topic its own page (the answers are given to Google as FAQ), and the contact page
  const H = COPY.HELP[lang], S = P.support;
  S.faq = [...S.faq, ...H.extra];
  // ReTidl: everything is free forever (server/lockdown.js freeForever): no tiers topic, nothing about buying Wave
  if (require('./lockdown').freeForever) {
    S.faq = S.faq.filter((t) => t[0] !== 'tiers');
    const w = S.faq.find((t) => t[0] === 'dalga');
    if (w) w[3] = w[3].filter((_, i) => [0, 2, 4].includes(i)); // what Wave is, no cashing out, getting it free
  }
  S.help = H;
  Object.assign(S, { h1: lang === 'tr' ? 'Nasıl yardımcı olabiliriz?' : 'How can we help?', lead: lang === 'tr' ? 'Bir konu seç ya da aradığını yaz.' : 'Pick a topic, or type what you are looking for.' });
  for (const [k, ic, title, qs] of S.faq) {
    P['support/' + k] = { title: `${title} · ReTidl ${H.name}`, desc: qs.slice(0, 3).map((q) => q[0]).join(' '), h1: title, lead: H.topicLead.replace('{n}', qs.length), topic: k, ic, qs, S };
  }
  P['support/contact'] = { ...S, title: `${S.contactTitle} · ReTidl ${H.name}`, desc: S.contactLead, h1: S.contactTitle, lead: S.contactLead, S };
}
// every other language: the finished English text, string by string from its dictionary (English where there is none)
for (const lg of SL.DICT_LANGS) T[lg] = SL.tree(T.en, lg);
// the home page in Google and on shared links: "Discord alternative" the way people search for it in each language
// (strongest in Turkish and Russian: Discord is blocked in Türkiye and Russia). The old text stays after it.
const HOME_SEO = {
  en: ['ReTidl: Discord Alternative — All Your Social Media in One App', 'A free Discord alternative with no ads. '],
  tr: ["Discord Alternatifi ReTidl: VPN'siz, Sosyal Medyan Tek Yerde", "Türkiye'de VPN'siz çalışan, reklamsız ve ücretsiz Discord alternatifi. "],
  ru: ['Альтернатива Discord без VPN — ReTidl: все соцсети в одном месте', 'Бесплатная альтернатива Discord без рекламы, работает в России без VPN. '],
  es: ['ReTidl, la alternativa a Discord: todas tus redes en una app', 'Una alternativa a Discord gratis y sin anuncios. '],
  de: ['ReTidl – die Discord-Alternative: Social Media in einer App', 'Die kostenlose Discord-Alternative ohne Werbung. '],
  ja: ['ReTidl — Discord の代わりに：すべての SNS をひとつのアプリに', '広告なし・無料の Discord の代わりになるアプリ。'],
  ko: ['ReTidl — 디스코드 대안: 모든 소셜 미디어를 하나의 앱에', '광고 없는 무료 디스코드 대안. '],
  zh: ['ReTidl — Discord 替代：一个应用搞定所有社交', '免费、无广告的 Discord 替代。'],
};
for (const [lg, [title, lead]] of Object.entries(HOME_SEO)) { const H = T[lg]?.pages['']; if (H) Object.assign(H, { title, desc: lead + H.desc }); }
/** [text](url) links and **bold** in the help answers */
const rich = (x, href) => esc(x).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => `<a href="${u.startsWith('/') && !/^\/(app|delete-account|paid-terms|terms|privacy|developers|legal)/.test(u) ? href(u.slice(1)) : u}">${t}</a>`);
/** links to the other comparisons (at the bottom of each one) */
function moreCompares(L, href, except) {
  const C = L.pages.compare;
  return `<section><div class="wrap"><h2>${esc(C.more)}</h2><div class="vs-more">${ALL_VS.filter(([s]) => s !== except).map(([s, n]) => `<a class="vs-chip" href="${href('vs-' + s)}">ReTidl vs ${esc(n)}</a>`).join('')}</div></div></section>`;
}

// ---------------------------------------------------------------- page shell
function render(lang, { page = '', installer = null, apk = null, turnstile = '', stats = null } = {}) {
  if (!PAGES.includes(page)) return null;
  const L = T[lang] || T.en;
  const P = L.pages[page];
  const href = (pg) => `/${lang}${pg ? '/' + pg : ''}`;
  const ctx = { installer, apk, turnstile, stats, downloadPage: href('download') };
  const url = (lg) => `${SITE_URL}/${lg}${page ? '/' + page : ''}`;
  const LG = SL.LANGS[lang] || SL.LANGS.en;
  // the language menu: every language of the website, this page in each
  const langMenu = (cls) => `<details class="langsel ${cls}"><summary aria-label="${esc(L.language)}">${icon('globe', 18)}<span>${esc(LG.name)}</span></summary><div class="langsel-list">${SL.CODES.map((c) => `<a href="${url(c).replace(SITE_URL, '')}" hreflang="${c}" lang="${c}" data-setlang="${c}"${c === lang ? ' aria-current="true"' : ''}><span class="langsel-flag">${SL.LANGS[c].flag}</span>${esc(SL.LANGS[c].name)}</a>`).join('')}</div></details>`;
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', name: P.title, description: P.desc, url: url(lang), inLanguage: lang },
      ...(page === '' ? [
        { '@type': 'WebSite', name: 'ReTidl', alternateName: ['ReTidl App', SITE_HOST], url: `${SITE_URL}/`, inLanguage: ['tr', 'en'] },
        { '@type': 'Organization', name: 'ReTidl', url: `${SITE_URL}/`, logo: `${SITE_URL}/logo-512.png`, email: `support@${SITE_HOST}` },
      ] : []),
      ...(P.qs || (page.startsWith('vs-') && P.faq) ? [{ '@type': 'FAQPage', mainEntity: (P.qs || P.faq).map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a.replace(/\*\*|\[|\]\([^)]*\)/g, '') } })) }] : []),
      ...(page.startsWith('support/') ? [{ '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: L.pages.support.help.name, item: url(lang).replace(/\/support\/.*/, '/support') }, { '@type': 'ListItem', position: 2, name: P.h1, item: url(lang) }] }] : []),
      ...(page.startsWith('vs-') ? [{ '@type': 'Article', headline: P.title, description: P.desc, inLanguage: lang, author: { '@type': 'Organization', name: 'ReTidl' }, publisher: { '@type': 'Organization', name: 'ReTidl', logo: { '@type': 'ImageObject', url: `${SITE_URL}/logo-512.png` } }, dateModified: '2026-11-05', mainEntityOfPage: url(lang) }] : []),
      ...(page === '' || page === 'download' ? [{
        '@type': 'SoftwareApplication', name: 'ReTidl', url: `${SITE_URL}/`, description: P.desc,
        applicationCategory: 'CommunicationApplication', operatingSystem: 'Windows, Web, Android, iOS',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'TRY' },
      }] : []),
    ],
  };
  const navItems = NAV.map((pg) => `<a href="${href(pg)}" ${pg === page || (pg === 'compare' && page.startsWith('vs-')) || (pg === 'support' && page.startsWith('support/')) ? 'aria-current="page"' : ''}>${esc(L.nav[pg])}</a>`).join('');
  const body = BODIES[page] || (page.startsWith('support/') ? BODIES['support/topic'] : null);
  return `<!doctype html>
<html lang="${LG.locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(P.title)}</title>
<meta name="description" content="${esc(P.desc)}">
<link rel="canonical" href="${url(lang)}">
${SL.CODES.map((c) => `<link rel="alternate" hreflang="${c}" href="${url(c)}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${SITE_URL}/${page}">
<meta name="robots" content="${page === 'klasik' ? 'noindex, follow' : 'index, follow'}">
<meta name="theme-color" content="#12101c">
<meta property="og:type" content="website">
<meta property="og:site_name" content="ReTidl">
<meta property="og:url" content="${url(lang)}">
<meta property="og:title" content="${esc(P.title)}">
<meta property="og:description" content="${esc(P.desc)}">
<meta property="og:image" content="${SITE_URL}/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="${LG.og}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(P.title)}">
<meta name="twitter:description" content="${esc(P.desc)}">
<meta name="twitter:image" content="${SITE_URL}/og-image.png">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<script>
  // Sign-up/ambassador links (?code=) go to the app, and so does the desktop app. Everyone else stays on the
  // website, logged in or not: the app opens with "Open in Browser".
  (function () {
    var go = function () { location.replace('/app' + location.search + location.hash); };
    try { if (/[?&]code=/.test(location.search) || (${page === '' ? 'true' : 'false'} && /Electron\\//.test(navigator.userAgent))) go(); } catch (e) {}
  })();
</script>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<link rel="preload" href="/fonts/Inter-Variable.ttf" as="font" type="font/ttf" crossorigin>
<link rel="stylesheet" href="/site.css?v=${cssVersion()}">
</head>
<body class="${page === '' ? 'home2 nw-site' : page === 'klasik' ? 'home' : 'nw-site'} has-cn-banner">
<div class="cn-banner"><span class="cn-flag">🇨🇳</span><b>${esc(L.bannerMade)}</b>${lang === 'zh' ? '' : '<span class="cn-zh" lang="zh-CN">中国制造</span>'}<span class="cn-sep">·</span><a href="https://github.com/mingyue-lee/ReTidl" target="_blank" rel="noopener">${esc(L.bannerFork)}</a></div>
<header>
  <div class="wrap nav">
    <a class="brand" href="${href('')}">${icon('logo', 30)}ReTidl</a>
    <nav class="nav-links" aria-label="${esc(L.menu)}">${navItems}</nav>
    <div class="nav-right">
      ${langMenu('hide-sm')}
      <a class="btn btn-grey hide-sm" href="/app">${esc(L.login)}</a>
      <a class="btn btn-brand" href="/app">${esc(L.openWeb)}</a>
      <details class="mnav"><summary aria-label="${esc(L.menu)}">${icon('menu')}</summary><nav>${navItems}<a href="/app">${esc(L.login)}</a>${SL.CODES.filter((c) => c !== lang).map((c) => `<a href="${url(c).replace(SITE_URL, '')}" hreflang="${c}" lang="${c}" data-setlang="${c}">${SL.LANGS[c].flag} ${esc(SL.LANGS[c].name)}</a>`).join('')}</nav></details>
    </div>
  </div>
</header>
<main>
${body(L, P, ctx, href, lang)}
${page.startsWith('support') || page === '' ? '' : page === 'klasik' ? `<section class="cta hm-end"><div class="wrap"><h2>${esc(L.ctaTitle)}</h2><p class="sub center">${esc(L.ctaText)}</p><div class="cta-row center">${downloadButtons(L, ctx)}</div></div></section>` : cta(L, ctx)}
</main>
<footer>
  <div class="wrap foot">
    <div class="foot-brand"><a class="brand" href="${href('')}">${icon('logo', 24)}ReTidl</a><p>${esc(L.pills.join(' · '))}</p></div>
    <nav class="foot-links">${navItems}</nav>
    <nav class="foot-links"><a href="/legal">${esc(L.legal)}</a><a href="/terms">${esc(L.terms)}</a><a href="/privacy">${esc(L.privacy)}</a><a href="mailto:support@untidl.com">${esc(L.contact)}</a></nav>
    <div class="foot-langs">${SL.CODES.map((c) => `<a href="${url(c).replace(SITE_URL, '')}" hreflang="${c}" lang="${c}" data-setlang="${c}"${c === lang ? ' aria-current="true"' : ''}>${esc(SL.LANGS[c].name)}</a>`).join('')}</div>
  </div>
  <div class="wrap copy">© ${new Date().getFullYear()} ReTidl. ${esc(L.rights)}</div>
  <div class="wrap copy fork-note">${esc(L.fork)} <a href="https://github.com/Mwixy/untidl" target="_blank" rel="noopener">UnTidl</a> · <a href="https://github.com/mingyue-lee/ReTidl" target="_blank" rel="noopener">${esc(L.source)}</a> · ${esc(L.madeIn)} 🇨🇳</div>
</footer>
<script>${ANDROID_JS}</script>
<script>${SETLANG_JS}</script>
<script>${ADREF_JS}</script>
<script src="/js/langpick.js"></script>
</body>
</html>`;
}

module.exports = { render, PAGES };
