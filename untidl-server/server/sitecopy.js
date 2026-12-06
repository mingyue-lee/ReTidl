// The website's newer words (server/landing.js puts them in): the home page that shows everything ReTidl is (not only
// chat), Clips / Stories / UnReads on "What's Inside", the table of all the apps on Compare, the Help Center's extra
// topics, and plainer page titles and descriptions for Google (short, a real sentence, the brand once).
const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)

const TITLES = {
  en: {
    '': ['ReTidl — All Your Social Media in One App: Chat, Clips, Stories, Posts', 'Servers with voice channels, short video clips, stories and UnReads posts, for your friends and your class. No ads, free, on the web, Windows and Android.'],
    features: ["What's in ReTidl: Servers, Calls, Clips, Stories and UnReads", 'Voice and video calls, servers with channels and roles, short video clips, 24-hour stories, UnReads posts and study rooms, all in one free app without ads.'],
    school: ['ReTidl for Schools: Class Servers and Study Rooms', 'A server for every class, study rooms with a shared timer, Reddit-style forums, and sign-up with an ambassador code instead of an email.'],
    safety: ['Safety and Privacy on ReTidl', 'No ads and no ad tracking, your IP hidden in calls, two-step login, blocking, and a real moderation team that reviews reports.'],
    download: ['Download ReTidl for Windows, Android and the Web', 'Get the free Windows or Android app, or open ReTidl in your browser. One account everywhere.'],
    support: ['ReTidl Help Center', 'Answers about your account, calls, Clips, UnReads, Wave, supporter tiers, safety and bots, and a way to reach the ReTidl team.'],
    compare: ['Compare ReTidl with Discord, WhatsApp, Instagram and More', 'See how ReTidl compares with Discord, WhatsApp, Instagram, TikTok, Telegram, Snapchat, Threads and X, side by side and one by one.'],
  },
  tr: {
    '': ['ReTidl — Bütün Sosyal Medyan Tek Uygulamada: Sohbet, Klip, Hikaye, Gönderi', 'Arkadaşların ve sınıfın için ses kanallı sunucular, kısa video klipler, hikayeler ve UnReads gönderileri. Reklamsız, ücretsiz; web, Windows ve Android.'],
    features: ["ReTidl'da Neler Var? Sunucular, Aramalar, Klipler, Hikayeler ve UnReads", 'Sesli ve görüntülü arama, kanallı ve rollü sunucular, kısa video klipler, 24 saatlik hikayeler, UnReads gönderileri ve ders odaları; hepsi reklamsız ve ücretsiz tek bir uygulamada.'],
    school: ['Okullar İçin ReTidl: Sınıf Sunucuları ve Ders Odaları', 'Her sınıfa bir sunucu, ortak sayaçlı ders odaları, Reddit tarzı forumlar ve e-posta yerine elçi koduyla kayıt.'],
    safety: ["ReTidl'da Güvenlik ve Gizlilik", 'Reklam ve reklam takibi yok, aramalarda IP adresin gizli, iki adımlı giriş, engelleme ve şikâyetlere bakan gerçek bir moderasyon ekibi.'],
    download: ["ReTidl'ı İndir: Windows, Android ve Web", "Ücretsiz Windows ya da Android uygulamasını indir veya ReTidl'ı tarayıcında aç. Tek hesap, her yerde."],
    support: ['ReTidl Yardım Merkezi', 'Hesabın, aramalar, Klipler, UnReads, Dalga, Tide paketleri, güvenlik ve botlar hakkında cevaplar; bir de ReTidl ekibine ulaşmanın yolu.'],
    compare: ["ReTidl'ı Discord, WhatsApp, Instagram ve Diğerleriyle Karşılaştır", "ReTidl'ı Discord, WhatsApp, Instagram, TikTok, Telegram, Snapchat, Threads ve X ile yan yana ve tek tek karşılaştır."],
  },
};

// the home page: [icon, kicker, title, text, page it links to]
const HOME = {
  en: {
    kicker: 'CHAT · CALLS · CLIPS · STORIES · POSTS',
    h1: 'Your friends, your class, your clips. One app.',
    lead: 'Talk in servers and voice channels, post short clips and stories, share thoughts on UnReads. No ads, free for everyone.',
    heroCompare: 'See how ReTidl compares with Discord, Instagram, TikTok and more',
    allTitle: "More than a chat app",
    allLead: 'Most people use four or five apps to talk, call, post and watch. ReTidl puts them in one place, with the same friends everywhere.',
    tiles: [
      ['hash', 'SERVERS', 'Servers and chat', 'A place for your class or group, with text channels by topic, roles and private rooms.', 'features'],
      ['speaker', 'VOICE AND VIDEO', 'Calls and voice channels', 'Join a voice channel when you are free. Video calls and screen sharing with sound, free.', 'features'],
      ['play', 'CLIPS', 'Short video clips', 'A For You feed, hashtags, sounds and an editor with trim, text, stickers and filters.', 'features'],
      ['camera', 'STORIES', 'Stories for 24 hours', 'Photos and short videos with stickers, music and mentions. See who watched.', 'features'],
      ['chat', 'UNREADS', 'Short posts with UnReads', `Say it in a few words: replies, likes, reposts, quotes and #tags. Also at unreads.${SITE_HOST}.`, 'features'],
      ['book', 'STUDY', 'Study rooms and forums', 'A shared Pomodoro timer for the whole room, and answers your class votes on.', 'school'],
    ],
    oneTitle: 'One app instead of five',
    oneLead: 'What you would otherwise need separate apps for.',
    oneRows: [['Group chats and servers', 'Discord, WhatsApp'], ['Voice hangouts and screen sharing', 'Discord'], ['Short videos', 'TikTok, Instagram Reels'], ['Stories', 'Instagram, Snapchat'], ['Short text posts', 'X, Threads'], ['Study rooms', 'a separate study app']],
    oneUs: 'In ReTidl', oneThem: 'Usually needs',
    cmpTitle: 'How does ReTidl compare?', cmpLead: 'Honest, side-by-side comparisons with the apps you already use: where ReTidl is better, and where they still are.', cmpBtn: 'See all comparisons',
    collage: { clip: '#study break 📚', views: '12.4K', story: ['You', 'Ali', 'Zeynep', 'Mert'], user: 'deniz', read: 'first day of the new study room and it actually works #günaydın', like: '48' },
  },
  tr: {
    kicker: 'SOHBET · ARAMA · KLİP · HİKAYE · GÖNDERİ',
    h1: 'Arkadaşların, sınıfın, kliplerin. Tek uygulamada.',
    lead: "Sunucularda ve ses kanallarında konuş, kısa klipler ve hikayeler paylaş, düşüncelerini UnReads'te yaz. Reklamsız ve herkes için ücretsiz.",
    heroCompare: "ReTidl'ı Discord, Instagram, TikTok ve diğerleriyle karşılaştır",
    allTitle: 'Bir sohbet uygulamasından fazlası',
    allLead: "Çoğumuz konuşmak, aramak, paylaşmak ve izlemek için dört beş uygulama kullanıyoruz. ReTidl hepsini, her yerde aynı arkadaşlarla, tek bir yerde topluyor.",
    tiles: [
      ['hash', 'SUNUCULAR', 'Sunucular ve sohbet', 'Sınıfın ya da grubun için bir yer: konulara göre yazı kanalları, roller ve özel odalar.', 'features'],
      ['speaker', 'SES VE GÖRÜNTÜ', 'Aramalar ve ses kanalları', 'Müsait olduğunda bir ses kanalına gir. Görüntülü arama ve sesli ekran paylaşımı, ücretsiz.', 'features'],
      ['play', 'KLİPLER', 'Kısa video klipler', 'Sana Özel akışı, etiketler, sesler ve kırpma, yazı, çıkartma, filtreli bir düzenleyici.', 'features'],
      ['camera', 'HİKAYELER', '24 saatlik hikayeler', 'Çıkartma, müzik ve etiketli fotoğraflar ve kısa videolar. Kimlerin izlediğini gör.', 'features'],
      ['chat', 'UNREADS', 'UnReads ile kısa gönderiler', `Birkaç kelimeyle söyle: yanıtlar, beğeniler, yeniden paylaşımlar, alıntılar ve #etiketler. unreads.${SITE_HOST}'da da.`, 'features'],
      ['book', 'DERS', 'Ders odaları ve forumlar', 'Bütün odaya ortak bir Pomodoro sayacı ve sınıfının oyladığı cevaplar.', 'school'],
    ],
    oneTitle: 'Beş uygulama yerine bir tane',
    oneLead: 'Normalde ayrı ayrı uygulamalara ihtiyaç duyduğun şeyler.',
    oneRows: [['Grup sohbetleri ve sunucular', 'Discord, WhatsApp'], ['Sesli takılmak ve ekran paylaşımı', 'Discord'], ['Kısa videolar', 'TikTok, Instagram Reels'], ['Hikayeler', 'Instagram, Snapchat'], ['Kısa yazı gönderileri', 'X, Threads'], ['Ders odaları', 'ayrı bir ders uygulaması']],
    oneUs: "ReTidl'da", oneThem: 'Genelde gereken',
    cmpTitle: 'ReTidl diğerlerine göre nasıl?', cmpLead: 'Zaten kullandığın uygulamalarla dürüst, yan yana karşılaştırmalar: ReTidl nerede daha iyi, onlar nerede hâlâ önde.', cmpBtn: 'Bütün karşılaştırmaları gör',
    collage: { clip: '#ders molası 📚', views: '12,4B', story: ['Sen', 'Ali', 'Zeynep', 'Mert'], user: 'deniz', read: 'yeni ders odasının ilk günü ve gerçekten işe yarıyor #günaydın', like: '48' },
  },
};

// "What's Inside": three more parts, in the same shape as the others ([icon, kicker, title, text, ticks])
const SPOTS = {
  en: [
    ['play', 'CLIPS', 'Short videos, without the ads', 'Watch and post short clips with a For You feed that learns what you like, and never an ad between them.',
      ['An editor with trim, text, stickers, filters, speed and a cover picture', 'Hashtags: tap #tag to see every clip with it, trending tags in Explore', 'Art: show your art and sell commissions for Wave']],
    ['camera', 'STORIES', 'Stories for 24 hours', 'Share a photo or a short video with your friends and followers for a day.',
      ['Stickers, music, text and @mentions', 'See who watched, and get replies and reactions in your messages', 'Mention a friend and they can share it to their own story']],
    ['chat', 'UNREADS', 'Say it in a few words', 'UnReads is the place for short posts: up to 500 characters and 4 pictures, with your ReTidl ID.',
      ['Replies, likes, reposts and quotes', '#hashtags and trending tags in Search', `In the app, and on its own site: unreads.${SITE_HOST}`]],
  ],
  tr: [
    ['play', 'KLİPLER', 'Kısa videolar, reklamsız', 'Neyi sevdiğini öğrenen Sana Özel akışıyla kısa klipler izle ve paylaş; araya asla reklam girmez.',
      ['Kırpma, yazı, çıkartma, filtre, hız ve kapak resimli bir düzenleyici', "Etiketler: #etikete dokun, onu kullanan bütün klipleri gör; Keşfet'te gündemdeki etiketler", 'Yaratıcı Ödülleri: kliplerini gerçek kişiler izledikçe Dalga kazan']],
    ['camera', 'HİKAYELER', '24 saatlik hikayeler', 'Bir fotoğrafı ya da kısa bir videoyu arkadaşlarınla ve takipçilerinle bir günlüğüne paylaş.',
      ['Çıkartma, müzik, yazı ve @etiketler', 'Kimlerin izlediğini gör; yanıtlar ve tepkiler mesajlarına gelsin', 'Bir arkadaşını etiketle, o da kendi hikayesinde paylaşabilsin']],
    ['chat', 'UNREADS', 'Birkaç kelimeyle söyle', "UnReads kısa gönderilerin yeri: ReTidl ID'nle en fazla 500 karakter ve 4 resim.",
      ['Yanıtlar, beğeniler, yeniden paylaşımlar ve alıntılar', "#etiketler ve Arama'da gündemdeki etiketler", `Uygulamada ve kendi sitesinde: unreads.${SITE_HOST}`]],
  ],
};

// Compare: every app side by side. y = yes, n = no, p = partly (each app's own page says how)
const MATRIX = {
  apps: ['ReTidl', 'Discord', 'WhatsApp', 'Instagram', 'TikTok', 'Telegram', 'Snapchat', 'Threads', 'X'],
  rows: [
    ['servers', 'yyn' + 'nnpnnn'],
    ['voice', 'yynnnpnnp'],
    ['clips', 'ynnyynynp'],
    ['stories', 'ynyyyyynn'],
    ['posts', 'ynnnpp' + 'nyy'],
    ['noads', 'ynnnnnnnn'],
    ['nophone', 'yynyynyyy'],
    ['study', 'ynnnnnnnn'],
  ],
  en: { title: 'Every app, side by side', lead: 'What each app has, at a glance. Tap an app to read the full comparison.', yes: 'Yes', no: 'No', part: 'Partly',
    labels: { servers: 'Servers with channels', voice: 'Voice channels to hang out in', clips: 'Short video feed', stories: 'Stories', posts: 'Short text posts', noads: 'No ads', nophone: 'Sign up without a phone number', study: 'Study rooms' },
    note: 'General, as of November 2026: the other apps change, and their own pages are the final word.' },
  tr: { title: 'Bütün uygulamalar yan yana', lead: 'Hangi uygulamada ne var, bir bakışta. Tam karşılaştırmayı okumak için bir uygulamaya dokun.', yes: 'Var', no: 'Yok', part: 'Kısmen',
    labels: { servers: 'Kanallı sunucular', voice: 'Takılmak için ses kanalları', clips: 'Kısa video akışı', stories: 'Hikayeler', posts: 'Kısa yazı gönderileri', noads: 'Reklamsız', nophone: 'Telefon numarasız kayıt', study: 'Ders odaları' },
    note: 'Genel bilgi, Kasım 2026 itibarıyla: diğer uygulamalar değişebilir; son söz kendi sayfalarınındır.' },
};

// the Help Center: two more topics, and its words
const HELP = {
  en: {
    name: 'Help Center', topics: 'Browse by topic', popular: 'Popular questions', articles: '{n} articles', topicLead: '{n} answers about this topic.', back: 'Help Center',
    contactCard: 'Still need help?', contactCardText: 'Write to the ReTidl team. No account needed: we answer by email.', contactBtn: 'Contact us', search: 'Search the Help Center…', noResults: 'Nothing found. Try other words, or contact us.',
    other: 'Other topics', notFound: "Didn't find what you were looking for?",
    extra: [
      ['unreads', 'chat', 'UnReads', [
        ['What is UnReads?', `ReTidl's place for short posts ("reads"): up to 500 characters and 4 pictures, with replies, likes, reposts and quotes. It's in the ReTidl app and at [unreads.${SITE_HOST}](https://unreads.${SITE_HOST}).`],
        ['Do I need a new account?', `No. You log in with your ReTidl ID. On unreads.${SITE_HOST} you can also tap **Continue with ReTidl**.`],
        ['How do hashtags work?', 'Write # and a word in a read, like #günaydın. Tap it to see every read with that tag. **Search** shows the tags people used most this week. Clips have hashtags too.'],
        ['Who can see my reads?', 'Reads are public: anyone on ReTidl and UnReads can see them, and a read\'s link shows it on the web without its replies. Don\'t post private information. [UnReads rules](/terms#unreads).'],
      ]],
      ['bots', 'computer', 'Bots and developers', [
        ['How do I add a bot to my server?', 'Open the server\'s **Bots** page (you need Manage Server), pick a bot and tap **Add to Server**. You can also add a bot by its ID.'],
        ['Can I make a bot without coding?', 'Yes. Open the [Developer Portal](/developers), go to **Bot Builder** and build it from blocks: commands, events, buttons, forms and ready-made modules. ReTidl runs it for you.'],
        ['What is "Log in with ReTidl"?', 'A way to let people log in to your website or game with their ReTidl account. Make a login app in the [Developer Portal](/developers); the docs there show the whole flow.'],
        ['My bot token leaked. What do I do?', 'Open your bot in the [Developer Portal](/developers), go to **Bot** and tap **Reset Token**. The old token stops working at once.'],
      ]],
    ],
  },
  tr: {
    name: 'Yardım Merkezi', topics: 'Konulara göz at', popular: 'Sık sorulanlar', articles: '{n} makale', topicLead: 'Bu konuda {n} cevap.', back: 'Yardım Merkezi',
    contactCard: 'Hâlâ yardıma mı ihtiyacın var?', contactCardText: 'ReTidl ekibine yaz. Hesap gerekmez: e-postayla cevap veririz.', contactBtn: 'Bize ulaş', search: 'Yardım Merkezinde ara…', noResults: 'Bir şey bulunamadı. Başka kelimeler dene ya da bize ulaş.',
    other: 'Diğer konular', notFound: 'Aradığını bulamadın mı?',
    extra: [
      ['unreads', 'chat', 'UnReads', [
        ['UnReads nedir?', `ReTidl'ın kısa gönderiler ("read") için olan yeri: en fazla 500 karakter ve 4 resim; yanıtlar, beğeniler, yeniden paylaşımlar ve alıntılarla. ReTidl uygulamasında ve [unreads.${SITE_HOST}](https://unreads.${SITE_HOST}) adresinde.`],
        ['Yeni bir hesaba ihtiyacım var mı?', `Hayır. ReTidl ID'nle giriş yaparsın. unreads.${SITE_HOST}'da **ReTidl ile devam et**'e de dokunabilirsin.`],
        ['Etiketler nasıl çalışır?', "Bir read'e # ve bir kelime yaz, örneğin #günaydın. Ona dokununca o etiketi kullanan bütün read'leri görürsün. **Arama**, bu hafta en çok kullanılan etiketleri gösterir. Kliplerde de etiket var."],
        ["Read'lerimi kimler görebilir?", "Read'ler herkese açıktır: ReTidl ve UnReads'teki herkes görebilir, bir read'in bağlantısı da onu yanıtları olmadan web'de gösterir. Özel bilgi paylaşma. [UnReads kuralları](/terms#unreads)."],
      ]],
      ['bots', 'computer', 'Botlar ve geliştiriciler', [
        ['Sunucuma nasıl bot eklerim?', "Sunucunun **Botlar** sayfasını aç (Sunucuyu Yönet izni gerekir), bir bot seç ve **Sunucuya Ekle**'ye dokun. Bir botu ID'siyle de ekleyebilirsin."],
        ['Kod yazmadan bot yapabilir miyim?', "Evet. [Geliştirici Portalı](/developers)'nı aç, **Bot Yapıcı**'ya git ve botunu bloklardan yap: komutlar, olaylar, butonlar, formlar ve hazır modüller. ReTidl senin için çalıştırır."],
        ['"ReTidl ile giriş yap" nedir?', "İnsanların web sitene ya da oyununa ReTidl hesaplarıyla giriş yapmasını sağlamanın yolu. [Geliştirici Portalı](/developers)'nda bir giriş uygulaması yap; oradaki belgeler bütün akışı gösterir."],
        ['Bot tokenim sızdı. Ne yapmalıyım?', "Botunu [Geliştirici Portalı](/developers)'nda aç, **Bot**'a git ve **Tokeni Sıfırla**'ya dokun. Eski token hemen çalışmayı bırakır."],
      ]],
    ],
  },
};

// the home page's big panels: [mock, title, text]
HOME.en.panels = [
  ['server', 'A place for your class and your friends', 'Make a server with channels by topic, roles and private rooms. Homework stays in #homework, memes stay in #memes, and nobody scrolls back through 300 messages.'],
  ['call', 'Talk like you are in the same room', 'Drop into a voice channel when you are free. Video calls and screen sharing with your computer\'s sound, free, with your IP hidden.'],
  ['clip', 'Clips, without the ads', 'A For You feed that learns what you like, hashtags, sounds and an editor with trim, text and stickers. Never an ad between two clips.'],
  ['social', 'Stories and UnReads', '24-hour stories and posts of a few words, with your own people. See what your friends are up to at a glance.'],
  ['study', 'Study together, for real', 'A study room with one shared Pomodoro timer: everyone is muted while working and talks in the break. Forums your class votes on, like Reddit.'],
];
HOME.tr.panels = [
  ['server', 'Sınıfın ve arkadaşların için bir yer', 'Konulara göre kanallar, roller ve özel odalarla bir sunucu kur. Ödev #ödev\'de, capsler #caps\'te kalsın; kimse 300 mesaj geri kaydırmasın.'],
  ['call', 'Aynı odadaymış gibi konuş', 'Müsait olduğunda bir ses kanalına gir. Görüntülü arama ve bilgisayarının sesiyle ekran paylaşımı ücretsiz; IP adresin de gizli.'],
  ['clip', 'Klipler, reklamsız', 'Neyi sevdiğini öğrenen Sana Özel akışı, etiketler, sesler ve kırpma, yazı, çıkartmalı bir düzenleyici. İki klip arasına asla reklam girmez.'],
  ['social', 'Hikayeler ve UnReads', '24 saatlik hikayeler ve birkaç kelimelik gönderiler, kendi insanlarınla. Arkadaşların ne yapıyor, tek bakışta gör.'],
  ['study', 'Birlikte, gerçekten ders çalış', 'Ortak bir Pomodoro sayaçlı ders odası: çalışırken herkes sessizde, molada sohbet. Sınıfının oyladığı, Reddit gibi forumlar.'],
];
HOME.en.live = 'LIVE'; HOME.tr.live = 'CANLI';
HOME.en.study = ['Focus', 'Break in 5 min', 'Study room']; HOME.tr.study = ['Çalışma', '5 dk sonra mola', 'Ders odası'];
HOME.en.storyTitle = 'Stories'; HOME.tr.storyTitle = 'Hikayeler';
module.exports = { TITLES, HOME, SPOTS, MATRIX, HELP };
