// "ReTidl vs …" pages of the website (server/landing.js): one per app people would compare ReTidl with, in English and
// Turkish, as a short article: a table, a few sections, questions people search for (also given to Google as FAQ), and a
// verdict. Claims about the other apps stay general and true (what they are, how you sign up, ads); where they are
// ahead, the page says so. Checked November 2026: their features and prices can change (each page says so).
// rows: [feature, ReTidl, them, who wins: 'us' | 'them' | 'tie']
const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)
const US = {
  en: {
    servers: ['Servers with text and voice channels', 'Yes, with roles and permissions'],
    ads: ['Ads', 'None'],
    phone: ['Sign up without a phone number', 'Yes: email, or a class ambassador code'],
    clips: ['Short video clips', 'Yes, with a For You feed'],
    posts: ['Short text posts', 'Yes, UnReads'],
    study: ['Study rooms and forums', 'Built in'],
    screen: ['Free screen sharing with sound', 'Yes, no 720p limit'],
    tr: ['Made for Türkiye, in Turkish', 'Yes'],
    all: ['Chat, calls, clips and posts in one app', 'Yes'],
  },
  tr: {
    servers: ['Yazı ve ses kanallı sunucular', 'Var, roller ve izinlerle'],
    ads: ['Reklam', 'Yok'],
    phone: ['Telefon numarası olmadan kayıt', 'Var: e-posta ya da sınıf elçisi kodu'],
    clips: ['Kısa video klipler', 'Var, Sana Özel akışıyla'],
    posts: ['Kısa yazı gönderileri', 'Var, UnReads'],
    study: ['Çalışma odaları ve Reddit tarzı forumlar', 'Uygulamanın içinde'],
    screen: ['Sesli, ücretsiz ekran paylaşımı', 'Var, 720p sınırı yok'],
    tr: ["Türkiye için, Türkçe yapıldı", 'Evet'],
    all: ['Sohbet, arama, klip ve gönderi tek uygulamada', 'Evet'],
  },
};
const row = (lang, key, them, who = 'us') => [US[lang][key][0], US[lang][key][1], them, who];

const C = {
  whatsapp: {
    name: 'WhatsApp',
    en: {
      title: 'ReTidl vs WhatsApp: Which Is Better for Friends and Class Groups? (2026)',
      desc: 'ReTidl or WhatsApp for your friends and class group? Servers with voice channels, no phone number needed, no ads, and clips and posts in the same app.',
      h1: 'ReTidl or WhatsApp?',
      lead: 'WhatsApp is how most people text. But a class or a friend group with 30 people, three topics and a call every night outgrows a single group chat fast.',
      rows: (l) => [row(l, 'servers', 'Groups and Communities, no voice channels'), row(l, 'phone', 'A phone number is required'), row(l, 'ads', 'Ads in the Updates tab'), row(l, 'clips', 'No'), row(l, 'posts', 'Channels are one-way'), row(l, 'study', 'No'), ["End-to-end encryption", "Every chat, by default", "DMs and group chats, after a one-time chat PIN", "them"], ['Calls', 'Voice and video calls, and voice channels you can drop into', 'Voice and video calls', 'tie']],
      sections: [
        ['One group chat is not enough', 'In a WhatsApp group everything lands in one stream: homework, memes, plans. On ReTidl a server has as many channels as you need, so #homework stays homework and #memes stays memes, and nobody has to scroll back through 300 messages.'],
        ['Voice channels you just join', "Instead of calling everyone, a voice channel is always there: whoever is free joins, and leaves when they want. It's how friend groups actually hang out, with screen sharing for games and studying."],
        ['No phone number, no ads', "You can sign up with an email, or with a code from your class ambassador, so your number isn't shared with a whole class. And there are no ads anywhere in ReTidl."],
      ],
      faq: [['Can I use ReTidl and WhatsApp together?', "Of course. Many people keep WhatsApp for family and use ReTidl for their class and friend servers."], ['Is ReTidl free?', 'Yes. Everything is free, forever: there are no subscriptions and nothing to buy.'], ['Do I need a phone number for ReTidl?', 'No. An email is enough, or a class ambassador code.']],
      verdict: 'WhatsApp is great for one-to-one texting and family. For a class, a team or a friend group that talks every day, ReTidl gives you channels, voice rooms, clips and posts in one place.',
    },
    tr: {
      title: 'ReTidl mi WhatsApp mı? Arkadaş ve Sınıf Grupları İçin Hangisi Daha İyi? (2026)',
      desc: 'Arkadaşların ve sınıf grubun için ReTidl mi WhatsApp mı? Ses kanallı sunucular, telefon numarası gerekmez, reklam yok; klipler ve gönderiler aynı uygulamada.',
      h1: 'ReTidl mi, WhatsApp mı?',
      lead: 'Çoğumuz WhatsApp\'tan yazışıyoruz. Ama 30 kişilik, üç farklı konusu olan ve her akşam sesli konuşan bir sınıf ya da arkadaş grubu, tek bir sohbet grubuna hızla sığmaz hâle geliyor.',
      rows: (l) => [row(l, 'servers', 'Gruplar ve Topluluklar, ses kanalı yok'), row(l, 'phone', 'Telefon numarası şart'), row(l, 'ads', 'Güncellemeler sekmesinde reklam'), row(l, 'clips', 'Yok'), row(l, 'posts', 'Kanallar tek yönlü'), row(l, 'study', 'Yok'), ["Uçtan uca şifreleme", "Her sohbet, varsayılan olarak", "DM ve grup sohbetleri, tek seferlik sohbet PIN’inden sonra", "them"], ['Aramalar', 'Sesli ve görüntülü arama, istediğin an girdiğin ses kanalları', 'Sesli ve görüntülü arama', 'tie']],
      sections: [
        ['Tek sohbet grubu yetmez', 'WhatsApp grubunda her şey tek akışa düşer: ödev, caps, planlar. ReTidl\'da bir sunucuda istediğin kadar kanal olur; #ödev ödevde, #caps capste kalır, kimse 300 mesaj geri kaydırmak zorunda kalmaz.'],
        ['Girip çıktığın ses kanalları', 'Herkesi tek tek aramak yerine bir ses kanalı hep oradadır: müsait olan girer, istediğinde çıkar. Arkadaş grupları gerçekten böyle takılır; oyun ve ders için ekran paylaşımı da var.'],
        ['Telefon numarası yok, reklam yok', 'E-postayla ya da sınıf elçinin koduyla kaydolabilirsin; numaran bütün sınıfla paylaşılmaz. ReTidl\'ın hiçbir yerinde reklam yok.'],
      ],
      faq: [['ReTidl ile WhatsApp\'ı birlikte kullanabilir miyim?', 'Tabii. Çoğu kişi aile için WhatsApp\'ı tutup sınıf ve arkadaş sunucuları için ReTidl kullanıyor.'], ['ReTidl ücretsiz mi?', 'Evet. Her şey sonsuza dek ücretsiz: abonelik yok, satın alınacak bir şey yok.'], ['ReTidl için telefon numarası gerekir mi?', 'Hayır. E-posta yeter, ya da bir sınıf elçisi kodu.']],
      verdict: 'WhatsApp birebir yazışma ve aile için harika. Her gün konuşan bir sınıf, takım ya da arkadaş grubu için ReTidl kanalları, ses odalarını, klipleri ve gönderileri tek yerde verir.',
    },
  },
  instagram: {
    name: 'Instagram',
    en: {
      title: 'ReTidl vs Instagram: Where Do You Actually Hang Out With Friends? (2026)',
      desc: 'Instagram is for showing; ReTidl is for hanging out. Servers, voice channels, clips without ads and short posts, made for friend groups in Türkiye.',
      h1: 'ReTidl or Instagram?',
      lead: 'Instagram is where people show their best moments to everyone. ReTidl is where you actually spend time with your people.',
      rows: (l) => [row(l, 'servers', 'No'), ['Voice channels to hang out in', 'Yes', 'No', 'us'], row(l, 'ads', 'Ads in the feed, Stories and Reels'), row(l, 'clips', 'Yes, Reels', 'tie'), row(l, 'posts', 'In a separate app (Threads)'), row(l, 'study', 'No'), ['Photo and video sharing', 'Clips, photo posts and stories', 'Yes, its strength', 'them'], row(l, 'all', 'Messaging is part of it; no voice rooms')],
      sections: [
        ['Less showing, more hanging out', "ReTidl is built around small communities: your class, your team, your friends. Talk in channels, jump into a voice channel, share your screen, and keep the conversation going without performing for followers."],
        ['Clips without ads between them', "ReTidl's clips feed has a For You page like you know it, with likes, comments and reposts, but no ads between your friends' clips."],
        ['Posts in the same app', 'With UnReads, short text posts live in the same account, not another app. Your friends and your feed are in one place.'],
      ],
      faq: [['Does ReTidl have stories?', 'Yes, with mentions, stickers and replies.'], ['Is ReTidl a replacement for Instagram?', "It doesn't have to be. Many people keep Instagram for photos and use ReTidl to actually talk with their friends."]],
      verdict: 'Instagram is the place to show photos to the world. For talking, calling and spending time with your own people, with clips and posts on the side, ReTidl fits better.',
    },
    tr: {
      title: 'ReTidl mi Instagram mı? Arkadaşlarınla Asıl Nerede Takılırsın? (2026)',
      desc: 'Instagram göstermek için, ReTidl takılmak için. Sunucular, ses kanalları, reklamsız klipler ve kısa gönderiler; Türkiye\'deki arkadaş grupları için.',
      h1: 'ReTidl mi, Instagram mı?',
      lead: 'Instagram en güzel anlarını herkese gösterdiğin yer. ReTidl ise kendi insanlarınla gerçekten vakit geçirdiğin yer.',
      rows: (l) => [row(l, 'servers', 'Yok'), ['Takılmak için ses kanalları', 'Var', 'Yok', 'us'], row(l, 'ads', 'Akışta, Hikayelerde ve Reels\'te reklam'), row(l, 'clips', 'Var, Reels', 'tie'), row(l, 'posts', 'Ayrı bir uygulamada (Threads)'), row(l, 'study', 'Yok'), ['Fotoğraf ve video paylaşımı', 'Klipler, fotoğraf gönderileri ve hikayeler', 'Var, en güçlü yanı', 'them'], row(l, 'all', 'Mesajlaşma var; ses odası yok')],
      sections: [
        ['Daha az gösteriş, daha çok sohbet', 'ReTidl küçük topluluklar için yapıldı: sınıfın, takımın, arkadaşların. Kanallarda konuş, bir ses kanalına atla, ekranını paylaş; takipçilere gösteri yapmadan sohbete devam et.'],
        ['Araya reklam girmeyen klipler', 'ReTidl\'ın klip akışında bildiğin gibi bir Sana Özel sayfası, beğeniler, yorumlar ve yeniden paylaşımlar var; ama arkadaşlarının kliplerinin arasında reklam yok.'],
        ['Gönderiler de aynı uygulamada', 'UnReads ile kısa yazı gönderileri başka bir uygulamada değil, aynı hesapta. Arkadaşların da akışın da tek yerde.'],
      ],
      faq: [['ReTidl\'da hikaye var mı?', 'Var; etiketler, çıkartmalar ve yanıtlarla.'], ['ReTidl, Instagram\'ın yerine mi geçer?', 'Geçmek zorunda değil. Çoğu kişi fotoğraflar için Instagram\'ı tutup arkadaşlarıyla gerçekten konuşmak için ReTidl kullanıyor.']],
      verdict: 'Instagram fotoğrafları dünyaya göstermenin yeri. Kendi insanlarınla konuşmak, aramak ve vakit geçirmek için, yanında klipler ve gönderilerle, ReTidl daha uygun.',
    },
  },
  tiktok: {
    name: 'TikTok',
    en: {
      title: 'ReTidl vs TikTok: Clips With Your Friends, Not Just For Strangers (2026)',
      desc: 'TikTok has the biggest short-video feed. ReTidl puts clips next to your friends: servers, voice channels, chats and posts, with no ads.',
      h1: 'ReTidl or TikTok?',
      lead: "TikTok is built to keep you watching strangers. ReTidl's clips live next to the people you actually talk to.",
      rows: (l) => [row(l, 'clips', 'Yes, its strength', 'them'), row(l, 'servers', 'No'), ['Voice channels', 'Yes', 'No (LIVE is one-to-many)', 'us'], row(l, 'ads', 'Ads in the feed'), row(l, 'posts', 'Mostly video'), ['Messages for 13–15 year olds', 'Yes, with safety settings', 'Off for under-16s', 'us'], row(l, 'study', 'No')],
      sections: [
        ['Clips that start conversations', 'Every clip on ReTidl is one tap from your friends: send it to a chat, talk about it in a voice channel, or repost it to your profile. Watching becomes something you do together.'],
        ['A feed that learns, without ads', "ReTidl's For You feed puts the clips people watch to the end first and lets you say \"not for me\" with a dislike. And no ads break your flow."],
        ['Made for teens, safely', 'ReTidl is for 13 and up, with moderation by real people, reports that get answered, and settings for who can message you.'],
      ],
      faq: [['Can I post clips with music on ReTidl?', 'Yes. The clip editor lets you add a song, text, stickers and filters.'], ['Will my clips reach people?', 'Clips that people watch to the end are shown to more people, and new clips get a head start.']],
      verdict: "TikTok has the biggest library of short videos. If you want clips together with your friends, chats and voice channels, and no ads, ReTidl is built for that.",
    },
    tr: {
      title: 'ReTidl mi TikTok mu? Klipler Yabancılar İçin Değil, Arkadaşlarınla (2026)',
      desc: 'En büyük kısa video akışı TikTok\'ta. ReTidl ise klipleri arkadaşlarının yanına koyar: sunucular, ses kanalları, sohbetler ve gönderiler; reklamsız.',
      h1: 'ReTidl mi, TikTok mu?',
      lead: 'TikTok seni yabancıları izlemeye devam ettirmek için yapıldı. ReTidl\'ın klipleri ise gerçekten konuştuğun insanların yanında.',
      rows: (l) => [row(l, 'clips', 'Var, en güçlü yanı', 'them'), row(l, 'servers', 'Yok'), ['Ses kanalları', 'Var', 'Yok (CANLI tek yönlü)', 'us'], row(l, 'ads', 'Akışta reklam'), row(l, 'posts', 'Çoğunlukla video'), ['13–15 yaş için mesajlaşma', 'Var, güvenlik ayarlarıyla', '16 yaş altına kapalı', 'us'], row(l, 'study', 'Yok')],
      sections: [
        ['Sohbet başlatan klipler', 'ReTidl\'daki her klip arkadaşlarına bir dokunuş uzakta: sohbete gönder, ses kanalında konuş ya da profiline yeniden paylaş. İzlemek birlikte yaptığın bir şeye dönüşür.'],
        ['Öğrenen, reklamsız bir akış', 'ReTidl\'ın Sana Özel akışı sonuna kadar izlenen klipleri öne çıkarır, beğenmediğinde "bana göre değil" demeni sağlar. Akışını bölen reklam da yok.'],
        ['Gençler için, güvenle', 'ReTidl 13 yaş ve üstü için; gerçek kişilerin moderasyonu, cevaplanan bildirimler ve sana kimin yazabileceğinin ayarlarıyla.'],
      ],
      faq: [['ReTidl\'da müzikli klip paylaşabilir miyim?', 'Evet. Klip düzenleyiciyle şarkı, yazı, çıkartma ve filtre ekleyebilirsin.'], ['Kliplerim insanlara ulaşır mı?', 'Sonuna kadar izlenen klipler daha çok kişiye gösterilir, yeni kliplere de başlangıçta destek verilir.']],
      verdict: 'En büyük kısa video arşivi TikTok\'ta. Klipleri arkadaşlarınla, sohbetlerle ve ses kanallarıyla birlikte, reklamsız istiyorsan ReTidl tam bunun için yapıldı.',
    },
  },
  telegram: {
    name: 'Telegram',
    en: {
      title: 'ReTidl vs Telegram: Communities With Voice, Without a Phone Number (2026)',
      desc: 'Telegram has big groups and bots. ReTidl has servers with many text and voice channels, no phone number needed, clips, posts and study rooms.',
      h1: 'ReTidl or Telegram?',
      lead: "Telegram is fast and great for big groups and channels. ReTidl organises a community into channels you can talk and hang out in, with your voice too.",
      rows: (l) => [row(l, 'servers', 'Groups with topics; one voice chat per group'), row(l, 'phone', 'A phone number is required'), row(l, 'ads', 'Ads in big public channels'), ['Bots', 'Built-in bots, a no-code Bot Builder and an API', 'Huge bot platform', 'them'], row(l, 'clips', 'No'), row(l, 'posts', 'Channels are one-way'), row(l, 'study', 'No'), row(l, 'tr', 'Turkish interface', 'tie')],
      sections: [
        ['Many voice channels, not one', 'A Telegram group has one voice chat. An ReTidl server can have a voice channel for gaming, one for studying and one for just talking, all at once.'],
        ['Your number stays yours', 'Signing up to ReTidl needs an email, not a phone number, so joining a big community never shares your number.'],
        ['More than messages', "Clips, short posts on UnReads, study rooms with Pomodoro and Reddit-style forums: ReTidl is where a class or a friend group spends the whole day."],
      ],
      faq: [['Can I make bots for ReTidl?', 'Yes: with code through the Developer Portal, or without code in the Bot Builder.'], ['How big can an ReTidl server be?', 'Big enough for a whole school, with roles to keep it organised.'], ['Is ReTidl free?', 'Yes, everything is free, forever.']],
      verdict: 'Telegram is excellent for huge groups and broadcast channels. For a community that talks, calls and hangs out every day, with no phone numbers shared, ReTidl is the better home.',
    },
    tr: {
      title: 'ReTidl mi Telegram mı? Telefon Numarası Olmadan, Sesli Topluluklar (2026)',
      desc: 'Telegram\'da büyük gruplar ve botlar var. ReTidl\'da çok sayıda yazı ve ses kanallı sunucular, telefon numarası gerekmez; klipler, gönderiler ve çalışma odaları da var.',
      h1: 'ReTidl mi, Telegram mı?',
      lead: 'Telegram hızlı ve büyük gruplar, kanallar için harika. ReTidl ise bir topluluğu konuşup takılabileceğin, sesinle de katılabileceğin kanallara ayırır.',
      rows: (l) => [row(l, 'servers', 'Konulu gruplar; grup başına tek sesli sohbet'), row(l, 'phone', 'Telefon numarası şart'), row(l, 'ads', 'Büyük herkese açık kanallarda reklam'), ['Botlar', 'Hazır botlar, kodsuz Bot Yapıcı ve API', 'Çok büyük bot platformu', 'them'], row(l, 'clips', 'Yok'), row(l, 'posts', 'Kanallar tek yönlü'), row(l, 'study', 'Yok'), row(l, 'tr', 'Türkçe arayüz', 'tie')],
      sections: [
        ['Tek değil, birçok ses kanalı', 'Bir Telegram grubunda tek sesli sohbet olur. Bir ReTidl sunucusunda aynı anda oyun için, ders için ve sadece sohbet için ayrı ses kanalları olabilir.'],
        ['Numaran sende kalır', 'ReTidl\'a kaydolmak için telefon numarası değil e-posta gerekir; büyük bir topluluğa katılmak numaranı paylaşmak demek değildir.'],
        ['Mesajdan fazlası', 'Klipler, UnReads\'te kısa gönderiler, Pomodoro\'lu çalışma odaları ve Reddit tarzı forumlar: ReTidl bir sınıfın ya da arkadaş grubunun bütün gününü geçirdiği yer.'],
      ],
      faq: [['ReTidl için bot yapabilir miyim?', 'Evet: Geliştirici Portalı\'ndan kodla, ya da Bot Yapıcı ile kodsuz.'], ['Bir ReTidl sunucusu ne kadar büyük olabilir?', 'Koca bir okula yetecek kadar; düzen için roller de var.'], ['ReTidl ücretsiz mi?', 'Evet, her şey sonsuza dek ücretsiz.']],
      verdict: 'Telegram çok büyük gruplar ve yayın kanalları için mükemmel. Her gün konuşan, arayan ve takılan, kimsenin numarasının paylaşılmadığı bir topluluk için ReTidl daha iyi bir yuva.',
    },
  },
  snapchat: {
    name: 'Snapchat',
    en: {
      title: 'ReTidl vs Snapchat: Keep Your Friend Group Together (2026)',
      desc: 'Snapchat is for quick snaps. ReTidl keeps a whole friend group together: servers, voice channels, clips, stories and posts, with no ads.',
      h1: 'ReTidl or Snapchat?',
      lead: 'Snapchat is quick and fun for snaps and streaks. ReTidl is where the whole friend group stays together, with streaks too.',
      rows: (l) => [row(l, 'servers', 'Group chats'), ['Voice channels', 'Yes', 'No', 'us'], row(l, 'ads', 'Ads between stories and in Spotlight'), ['Streaks', 'Yes, with a pet that grows', 'Yes, Snapstreaks', 'tie'], row(l, 'clips', 'Yes, Spotlight', 'tie'), row(l, 'posts', 'No'), ['Camera lenses and filters', 'Filters and stickers in the clip editor', 'Huge lens library', 'them'], row(l, 'study', 'No')],
      sections: [
        ['A home for the whole group', "Snaps disappear; your group shouldn't. On ReTidl the group has a server: channels for every topic, a voice channel to hang out in, and history you can search."],
        ['Streaks, but cuter', 'Keep a streak with a friend and a pet grows with it. Miss a day and it sleeps; use a streak freeze if you have one.'],
        ['No ads between your friends', 'Stories, clips and posts on ReTidl come without ads in between.'],
      ],
      faq: [['Does ReTidl have stories?', 'Yes, with mentions, stickers and replies.'], ['Are there streaks on ReTidl?', 'Yes, with a pet that grows as your streak does.'], ['Is ReTidl safe for teens?', 'ReTidl is for 13 and up, with real moderation and reports that get answered.']],
      verdict: 'Snapchat is fun for quick snaps. For a friend group that wants to talk, call, play and post in one place, without ads, ReTidl is the better fit.',
    },
    tr: {
      title: 'ReTidl mi Snapchat mi? Arkadaş Grubunu Bir Arada Tut (2026)',
      desc: 'Snapchat hızlı snapler için. ReTidl bütün arkadaş grubunu bir arada tutar: sunucular, ses kanalları, klipler, hikayeler ve gönderiler; reklamsız.',
      h1: 'ReTidl mi, Snapchat mi?',
      lead: 'Snapchat snapler ve seriler için hızlı ve eğlenceli. ReTidl ise bütün arkadaş grubunun bir arada kaldığı yer; seriler de var.',
      rows: (l) => [row(l, 'servers', 'Grup sohbetleri'), ['Ses kanalları', 'Var', 'Yok', 'us'], row(l, 'ads', 'Hikayeler arasında ve Spotlight\'ta reklam'), ['Seriler', 'Var, büyüyen bir evcil hayvanla', 'Var, Snapstreak', 'tie'], row(l, 'clips', 'Var, Spotlight', 'tie'), row(l, 'posts', 'Yok'), ['Kamera lensleri ve filtreler', 'Klip düzenleyicide filtre ve çıkartmalar', 'Çok büyük lens kütüphanesi', 'them'], row(l, 'study', 'Yok')],
      sections: [
        ['Bütün grup için bir yuva', 'Snapler kaybolur; grubun kaybolmamalı. ReTidl\'da grubun bir sunucusu olur: her konu için kanallar, takılmak için bir ses kanalı ve aranabilen bir geçmiş.'],
        ['Seriler, ama daha tatlı', 'Bir arkadaşınla seri tut, yanında bir evcil hayvan büyüsün. Bir gün kaçırırsan uyur; seri dondurucun varsa kullan.'],
        ['Arkadaşlarının arasında reklam yok', 'ReTidl\'daki hikayeler, klipler ve gönderiler arasına reklam girmez.'],
      ],
      faq: [['ReTidl\'da hikaye var mı?', 'Var; etiketler, çıkartmalar ve yanıtlarla.'], ['ReTidl\'da seri var mı?', 'Var; serin büyüdükçe büyüyen bir evcil hayvanla.'], ['ReTidl gençler için güvenli mi?', 'ReTidl 13 yaş ve üstü için; gerçek moderasyon ve cevaplanan bildirimlerle.']],
      verdict: 'Snapchat hızlı snapler için eğlenceli. Konuşmak, aramak, oynamak ve paylaşmak için tek bir yer isteyen, reklamsız bir arkadaş grubu için ReTidl daha uygun.',
    },
  },
  threads: {
    name: 'Threads',
    en: {
      title: 'UnReads vs Threads: Short Posts, With Your Friends Right There (2026)',
      desc: 'UnReads is ReTidl\'s own Threads-style app: short posts, replies and reposts, logged in with your ReTidl ID, next to your servers, voice channels and clips.',
      h1: 'UnReads or Threads?',
      lead: "Threads brought short text posts to Meta's apps. UnReads brings them to ReTidl, right next to the friends you already talk to every day.",
      rows: (l) => [row(l, 'posts', 'Yes, its strength', 'tie'), ['Log in with your existing account', 'Your ReTidl ID', 'Your Instagram account', 'tie'], row(l, 'ads', 'Ads in the feed'), row(l, 'servers', 'No'), ['Voice channels', 'Yes', 'No', 'us'], row(l, 'clips', 'In Instagram'), ['Size of the audience', 'Growing', 'Very large', 'them'], row(l, 'tr', 'Turkish interface', 'tie')],
      sections: [
        ['Posts, then a conversation', 'Read something on UnReads and the conversation can continue in a chat or a voice channel with the same people, in the same app.'],
        ['A feed that brings what is new', "UnReads' For You feed moves down what you have already seen and liked, so every refresh has something new."],
        ['Its own app, your same account', `Open UnReads at unreads.${SITE_HOST} or in the ReTidl app, and log in with your ReTidl ID in two taps.`],
      ],
      faq: [['Where do I find UnReads?', `In the ReTidl app (the sidebar, or Sosyal on the phone), or at unreads.${SITE_HOST}.`], ['Do I need a new account?', 'No. Log in with your ReTidl ID.'], ['Can I post pictures?', 'Yes, up to four per read, with a topic.']],
      verdict: 'Threads reaches a huge audience. UnReads is for posting to the people you actually know, with no ads, and everything else ReTidl has one tap away.',
    },
    tr: {
      title: 'UnReads mi Threads mi? Kısa Gönderiler, Arkadaşların Hemen Yanında (2026)',
      desc: 'UnReads, ReTidl\'ın Threads tarzı uygulaması: kısa gönderiler, yanıtlar ve yeniden paylaşımlar; ReTidl ID ile giriş, sunucularının, ses kanallarının ve kliplerinin yanında.',
      h1: 'UnReads mi, Threads mi?',
      lead: 'Threads kısa yazı gönderilerini Meta\'nın uygulamalarına getirdi. UnReads ise onları ReTidl\'a, her gün konuştuğun arkadaşlarının hemen yanına getiriyor.',
      rows: (l) => [row(l, 'posts', 'Var, en güçlü yanı', 'tie'), ['Var olan hesabınla giriş', 'ReTidl ID\'n', 'Instagram hesabın', 'tie'], row(l, 'ads', 'Akışta reklam'), row(l, 'servers', 'Yok'), ['Ses kanalları', 'Var', 'Yok', 'us'], row(l, 'clips', 'Instagram\'da'), ['Kitlenin büyüklüğü', 'Büyüyor', 'Çok büyük', 'them'], row(l, 'tr', 'Türkçe arayüz', 'tie')],
      sections: [
        ['Önce gönderi, sonra sohbet', 'UnReads\'te bir şey okuduğunda sohbet aynı kişilerle, aynı uygulamada bir sohbete ya da ses kanalına taşınabilir.'],
        ['Yeniyi getiren bir akış', 'UnReads\'in Sana Özel akışı daha önce gördüğün ve beğendiğin şeyleri aşağı alır; her yenilemede yeni bir şey çıkar.'],
        ['Kendi uygulaması, aynı hesabın', `UnReads'i unreads.${SITE_HOST}'da ya da ReTidl uygulamasında aç, ReTidl ID'nle iki dokunuşta giriş yap.`],
      ],
      faq: [['UnReads\'i nerede bulurum?', `ReTidl uygulamasında (kenar çubuğu ya da telefonda Sosyal), ya da unreads.${SITE_HOST}'da.`], ['Yeni bir hesap gerekir mi?', 'Hayır. ReTidl ID\'nle giriş yap.'], ['Resim paylaşabilir miyim?', 'Evet, bir read\'de dörde kadar, bir konuyla.']],
      verdict: 'Threads çok büyük bir kitleye ulaşır. UnReads ise gerçekten tanıdığın insanlara reklamsız paylaşmak için; ReTidl\'ın geri kalanı da bir dokunuş uzakta.',
    },
  },
  x: {
    name: 'X (Twitter)',
    en: {
      title: 'ReTidl vs X (Twitter): Your People, Not Everyone (2026)',
      desc: 'X is the world\'s town square. ReTidl is your group\'s home: servers, voice channels, clips and UnReads posts, with no ads.',
      h1: 'ReTidl or X?',
      lead: 'X is where you talk to the whole world. ReTidl is where you talk to your people, and post to them on UnReads.',
      rows: (l) => [row(l, 'posts', 'Yes, its strength', 'tie'), row(l, 'servers', 'Communities, no voice channels'), ['Live audio', 'Voice channels any time, with screen sharing', 'Spaces', 'tie'], row(l, 'ads', 'Ads in the timeline'), ['Paid features', 'None: everything is free', 'X Premium subscription', 'us'], row(l, 'clips', 'Videos in the timeline'), ['News and public conversation', 'Smaller and closer', 'Very large', 'them'], row(l, 'study', 'No')],
      sections: [
        ['A calmer place to post', 'On UnReads you post to the people who follow you on ReTidl. Replies are a conversation, not a pile-on.'],
        ['Everything around the post', 'A read can turn into a chat, a voice channel or a clip, without leaving the app.'],
        ['No ads, ever', 'Your timeline on UnReads and your feed of clips have no ads between them.'],
      ],
      faq: [['What is UnReads?', "ReTidl's app for short text posts, with replies, likes, reposts and quotes."], ['Can I use it on the web?', `Yes, at unreads.${SITE_HOST} or in the ReTidl app.`], ['Is it free?', 'Yes.']],
      verdict: 'X is for following the world. For posting to and hanging out with your own people, without ads, ReTidl and UnReads fit better.',
    },
    tr: {
      title: 'ReTidl mi X (Twitter) mı? Herkes Değil, Kendi İnsanların (2026)',
      desc: 'X dünyanın meydanı. ReTidl ise grubunun evi: sunucular, ses kanalları, klipler ve UnReads gönderileri; reklamsız.',
      h1: 'ReTidl mi, X mi?',
      lead: 'X bütün dünyayla konuştuğun yer. ReTidl ise kendi insanlarınla konuştuğun, UnReads\'te onlara paylaştığın yer.',
      rows: (l) => [row(l, 'posts', 'Var, en güçlü yanı', 'tie'), row(l, 'servers', 'Topluluklar, ses kanalı yok'), ['Canlı ses', 'Her an ses kanalları, ekran paylaşımıyla', 'Spaces', 'tie'], row(l, 'ads', 'Zaman akışında reklam'), ['Ücretli özellikler', 'Yok: her şey ücretsiz', 'X Premium aboneliği', 'us'], row(l, 'clips', 'Akışta videolar'), ['Haber ve kamusal sohbet', 'Daha küçük ve yakın', 'Çok büyük', 'them'], row(l, 'study', 'Yok')],
      sections: [
        ['Paylaşmak için daha sakin bir yer', 'UnReads\'te seni ReTidl\'da takip edenlere paylaşırsın. Yanıtlar linç değil, sohbettir.'],
        ['Gönderinin etrafındaki her şey', 'Bir read uygulamadan çıkmadan sohbete, ses kanalına ya da bir klibe dönüşebilir.'],
        ['Hiç reklam yok', 'UnReads\'teki akışında da klip akışında da araya reklam girmez.'],
      ],
      faq: [['UnReads nedir?', 'ReTidl\'ın kısa yazı gönderileri uygulaması; yanıtlar, beğeniler, yeniden paylaşımlar ve alıntılarla.'], ['Web\'de kullanabilir miyim?', `Evet, unreads.${SITE_HOST}'da ya da ReTidl uygulamasında.`], ['Ücretsiz mi?', 'Evet.']],
      verdict: 'X dünyayı takip etmek için. Kendi insanlarına paylaşmak ve onlarla takılmak için, reklamsız, ReTidl ve UnReads daha uygun.',
    },
  },
};


// What is special about each comparison (on top of the rows and sections above): rows only that app has, a few more
// sections about how the two really differ, and how a group moves over. Kept general and true; checked November 2026.
const EXTRA = {
  whatsapp: {
    en: {
      rows: [['Status / Stories', 'Stories with stickers, music, mentions and replies', 'Status updates', 'tie'], ['Big groups that stay readable', 'Channels by topic, threads and pinned messages', 'One stream per group (Communities group a few together)', 'us'], ['Desktop app made for games', 'In-game overlay and push-to-talk', 'Desktop app for chats and calls', 'us']],
      sections: [['Status vs Stories', "WhatsApp Status disappears after 24 hours, and so do ReTidl stories. The difference is who sees them: on ReTidl your friends and followers see your stories next to your clips and reads, and they can reply, react or mention you back."], ['Where WhatsApp is still better', "WhatsApp encrypts every chat end to end by default, and almost everyone already has it. ReTidl encrypts DMs and group chats too, but server channels aren't encrypted, and pictures in DMs aren't yet. For family texting WhatsApp is hard to beat; we don't pretend otherwise."]],
      steps: ['Make a server for your class or group and add channels like #homework, #plans and #memes.', 'Share the invite link (or its QR code) in your WhatsApp group once.', 'Make a voice channel for evenings: people join when they are free, no calling around.'],
    },
    tr: {
      rows: [['Durum / Hikayeler', 'Çıkartma, müzik, etiket ve yanıtlı hikayeler', 'Durum güncellemeleri', 'tie'], ['Okunur kalan büyük gruplar', 'Konulara göre kanallar, alt başlıklar ve sabitlenmiş mesajlar', 'Grup başına tek akış (Topluluklar birkaç grubu bir araya getirir)', 'us'], ['Oyun için yapılmış masaüstü uygulaması', 'Oyun içi arayüz ve bas-konuş', 'Sohbet ve arama için masaüstü uygulaması', 'us']],
      sections: [['Durum mu, hikaye mi?', "WhatsApp Durumu 24 saat sonra kaybolur; ReTidl hikayeleri de öyle. Fark, kimin gördüğünde: ReTidl'da hikayelerini arkadaşların ve takipçilerin kliplerinin ve read'lerinin yanında görür; yanıt verebilir, tepki bırakabilir ya da seni etiketleyebilir."], ["WhatsApp'ın hâlâ daha iyi olduğu yer", "WhatsApp her sohbeti varsayılan olarak uçtan uca şifreler ve neredeyse herkeste zaten var. ReTidl da DM ve grup sohbetlerini şifreler, ama sunucu kanalları şifreli değil ve DM’lerdeki resimler henüz değil. Aile mesajlaşması için WhatsApp’ı geçmek zor; aksini iddia etmiyoruz."]],
      steps: ['Sınıfın ya da grubun için bir sunucu kur; #ödev, #planlar ve #caps gibi kanallar ekle.', 'Davet bağlantısını (ya da QR kodunu) WhatsApp grubuna bir kez at.', 'Akşamlar için bir ses kanalı aç: müsait olan girer, kimseyi tek tek aramaya gerek kalmaz.'],
    },
  },
  instagram: {
    en: {
      rows: [['Stories (24 hours)', 'Yes: photo and video stories with stickers, music, mentions, replies and reactions', 'Yes, Stories', 'tie'], ['Close Friends', 'Private servers and channels only your people can see', 'Close Friends list for stories', 'tie'], ['Group voice hangouts', 'Voice channels with screen sharing, any time', 'Group video calls in DMs', 'us'], ['Ads between stories', 'None', 'Yes', 'us']],
      sections: [['Stories, without the ads in between', "ReTidl has stories too: post a photo or a short video for 24 hours, add stickers, music and @mentions, and see who watched. Your friends tap through them like on Instagram, but there's never an ad between two stories."], ['Reels vs Clips', "Clips are ReTidl's short videos, with a For You feed, sounds, duets of sorts through replies, and an editor with trim, text, stickers and filters."], ['DMs vs servers', "Instagram DMs are great for one person at a time. When it's your whole class or friend group, a server with channels and a voice room keeps everything in one place instead of ten group chats."]],
      steps: ['Sign up with your email (no phone number needed) and pick a username like your Instagram one.', 'Post your first story and clip: your friends find you by username or your invite link.', 'Put the invite link in your Instagram bio or story so your followers can join your server.'],
    },
    tr: {
      rows: [['Hikayeler (24 saat)', 'Var: çıkartma, müzik, etiket, yanıt ve tepkili fotoğraf ve video hikayeleri', 'Var, Hikayeler', 'tie'], ['Yakın Arkadaşlar', 'Sadece senin insanlarının görebildiği özel sunucular ve kanallar', 'Hikayeler için Yakın Arkadaşlar listesi', 'tie'], ['Grupça sesli takılmak', 'Her an ekran paylaşımlı ses kanalları', "DM'de grup görüntülü araması", 'us'], ['Hikayeler arasında reklam', 'Yok', 'Var', 'us']],
      sections: [['Hikayeler, arada reklam olmadan', "ReTidl'da da hikaye var: 24 saatliğine bir fotoğraf ya da kısa video paylaş; çıkartma, müzik ve @etiket ekle, kimlerin izlediğini gör. Arkadaşların Instagram'daki gibi dokunarak geçer, ama iki hikaye arasına asla reklam girmez."], ['Reels mi, Klipler mi?', "Klipler ReTidl'ın kısa videoları: Sana Özel akışı, sesler ve kırpma, yazı, çıkartma, filtreli bir düzenleyiciyle."], ['DM mi, sunucu mu?', "Instagram DM'leri tek kişiyle konuşmak için harika. Ama konu bütün sınıfın ya da arkadaş grubunsa, kanalları ve ses odası olan bir sunucu on ayrı grup sohbeti yerine her şeyi tek yerde toplar."]],
      steps: ['E-postanla kaydol (telefon numarası gerekmez) ve Instagram\'dakine benzer bir kullanıcı adı seç.', 'İlk hikayeni ve klibini paylaş: arkadaşların seni kullanıcı adınla ya da davet bağlantınla bulur.', 'Takipçilerin sunucuna katılabilsin diye davet bağlantısını Instagram biyografine ya da hikayene koy.'],
    },
  },
  tiktok: {
    en: {
      rows: [['Stories', 'Yes, 24-hour photo and video stories', 'Yes, TikTok Stories', 'tie'], ['Hashtags', 'Yes: tap #tag to see every clip with it, and trending tags in Explore', 'Yes', 'tie'], ['Talk with the people who watch you', 'Your own server with text and voice channels', 'Comments, DMs and LIVE', 'us']],
      sections: [['Your audience, in your own server', "On TikTok your followers are a number. On ReTidl you can open a server for them: channels to talk in, a voice room for Q&A, roles for your closest fans, and your clips right next to it."]],
      steps: ['Post your best TikToks as ReTidl clips (the editor trims, adds text and stickers).', 'Use hashtags so people find them in Explore.', 'Open a server for your followers and pin its invite on your profile.'],
    },
    tr: {
      rows: [['Hikayeler', 'Var, 24 saatlik fotoğraf ve video hikayeleri', 'Var, TikTok Hikayeleri', 'tie'], ['Etiketler', 'Var: #etikete dokun, onu kullanan bütün klipleri gör; Keşfet\'te gündemdeki etiketler', 'Var', 'tie'], ['Seni izleyenlerle konuşmak', 'Yazı ve ses kanallı kendi sunucun', 'Yorumlar, DM ve CANLI', 'us']],
      sections: [['Kitlen, kendi sunucunda', "TikTok'ta takipçilerin bir sayıdan ibaret. ReTidl'da onlar için bir sunucu açabilirsin: konuşacakları kanallar, soru-cevap için bir ses odası, en yakın hayranların için roller ve hemen yanında kliplerin."]],
      steps: ["En iyi TikTok'larını ReTidl klibi olarak paylaş (düzenleyici kırpar, yazı ve çıkartma ekler).", "İnsanlar Keşfet'te bulsun diye etiket kullan.", 'Takipçilerin için bir sunucu aç ve davetini profiline sabitle.'],
    },
  },
  telegram: {
    en: {
      rows: [['Voice', 'Many voice channels per server, join and leave any time', 'One voice chat per group', 'us'], ['Stories', 'Yes', 'Yes', 'tie'], ['Short videos and posts feed', 'Clips and UnReads', 'No feed', 'us']],
      sections: [['Channels vs servers', "A Telegram channel is one person talking to many. An ReTidl server is many people talking together: text channels by topic, several voice rooms, roles and permissions, and announcement channels when you do want one-way."], ['Where Telegram is still better', "Telegram's bot platform is huge and its groups can hold far more people. If you run a giant public community or rely on a specific Telegram bot, that matters."]],
      steps: ['Make a server and an #announcements channel only you can write in, like your Telegram channel.', 'Add topic channels for the conversation that used to get lost in the group.', 'Add ready-made bots, or build your own without code in the Bot Builder.'],
    },
    tr: {
      rows: [['Ses', 'Sunucu başına birçok ses kanalı, istediğin an gir çık', 'Grup başına tek sesli sohbet', 'us'], ['Hikayeler', 'Var', 'Var', 'tie'], ['Kısa video ve gönderi akışı', 'Klipler ve UnReads', 'Akış yok', 'us']],
      sections: [['Kanal mı, sunucu mu?', "Telegram kanalı, bir kişinin çok kişiye konuştuğu yerdir. ReTidl sunucusu ise çok kişinin birlikte konuştuğu yer: konulara göre yazı kanalları, birkaç ses odası, roller ve izinler; tek yönlü duyuru istediğinde de duyuru kanalları."], ["Telegram'ın hâlâ daha iyi olduğu yer", "Telegram'ın bot platformu çok büyük ve grupları çok daha fazla kişi alabiliyor. Dev bir herkese açık topluluk yönetiyorsan ya da belirli bir Telegram botuna bağlıysan bu önemli."]],
      steps: ["Bir sunucu kur ve Telegram kanalın gibi sadece senin yazabildiğin bir #duyurular kanalı aç.", 'Grupta kaybolan sohbetler için konu kanalları ekle.', "Hazır botları ekle ya da Bot Yapıcı'da kod yazmadan kendi botunu yap."],
    },
  },
  snapchat: {
    en: {
      rows: [['Stories', 'Yes, 24-hour stories with stickers and mentions', 'Yes, its strength', 'tie'], ['Messages that stay', 'Messages stay until you delete them', 'Snaps disappear by default', 'tie'], ['Group voice rooms', 'Voice channels with screen sharing', 'Group calls', 'us']],
      sections: [['Streaks, with something to show for it', "ReTidl has streaks too: keep talking every day and your streak grows, with a little pet that grows with it. Miss a day and it waits for you a bit before it's gone."], ['Stories and Spotlight', "Your stories work like Snapchat's: 24 hours, then gone. Clips are the Spotlight part: short videos anyone can find through For You, hashtags and Explore."]],
      steps: ['Add your Snapchat friends by username or share your invite link.', 'Start a streak with your best friends in DMs.', 'Make a small private server for your group: a chat, a voice room and your memes in one place.'],
    },
    tr: {
      rows: [['Hikayeler', 'Var, çıkartma ve etiketli 24 saatlik hikayeler', 'Var, en güçlü yanı', 'tie'], ['Kalıcı mesajlar', 'Mesajlar sen silene kadar kalır', 'Snap\'ler varsayılan olarak kaybolur', 'tie'], ['Grup ses odaları', 'Ekran paylaşımlı ses kanalları', 'Grup aramaları', 'us']],
      sections: [['Seriler, karşılığında bir şeyle', "ReTidl'da da seri var: her gün konuşmaya devam et, serin büyüsün; onunla birlikte büyüyen küçük bir evcil hayvanın da olsun. Bir gün kaçırırsan, kaybolmadan önce seni biraz bekler."], ['Hikayeler ve Spotlight', "Hikayelerin Snapchat'teki gibi çalışır: 24 saat, sonra kaybolur. Klipler de Spotlight kısmı: herkesin Sana Özel, etiketler ve Keşfet ile bulabildiği kısa videolar."]],
      steps: ['Snapchat arkadaşlarını kullanıcı adıyla ekle ya da davet bağlantını paylaş.', 'En yakın arkadaşlarınla DM\'de bir seri başlat.', 'Grubun için küçük, özel bir sunucu kur: sohbet, ses odası ve capsleriniz tek yerde.'],
    },
  },
  threads: {
    en: {
      rows: [['Hashtags and topics', 'Yes: #tags and a topic on each read, trending tags in Search', 'Topic tags', 'tie'], ['Its own website', `unreads.${SITE_HOST}, with your ReTidl ID`, 'threads.net', 'tie'], ['Quotes and reposts', 'Yes', 'Yes', 'tie']],
      sections: [['One account, two apps', "UnReads is part of ReTidl: the same account, the same friends and followers. A read can turn into a chat, a voice call or a clip without switching apps."], ['Replies that stay a conversation', "Most replies come from your own people, you can block anyone in a tap, and pile-ons are against the rules: moderators act on reports."]],
      steps: [`Open UnReads in the ReTidl app or at unreads.${SITE_HOST} and log in with your ReTidl ID.`, 'Follow the people you already follow on ReTidl in one tap.', 'Post your first read with a #tag so people find it.'],
    },
    tr: {
      rows: [['Etiketler ve konular', "Var: #etiketler, her read'de bir konu, Arama'da gündemdeki etiketler", 'Konu etiketleri', 'tie'], ['Kendi web sitesi', `unreads.${SITE_HOST}, ReTidl ID'nle`, 'threads.net', 'tie'], ['Alıntı ve yeniden paylaşım', 'Var', 'Var', 'tie']],
      sections: [['Tek hesap, iki uygulama', "UnReads, ReTidl'ın bir parçası: aynı hesap, aynı arkadaşlar ve takipçiler. Bir read, uygulama değiştirmeden sohbete, sesli aramaya ya da bir klibe dönüşebilir."], ['Sohbet olarak kalan yanıtlar', "Yanıtların çoğu kendi insanlarından gelir, istediğini tek dokunuşla engelleyebilirsin ve toplu saldırı kurallara aykırıdır: moderatörler bildirimlere göre harekete geçer."]],
      steps: [`UnReads'i ReTidl uygulamasında ya da unreads.${SITE_HOST}'da aç ve ReTidl ID'nle giriş yap.`, "ReTidl'da zaten takip ettiğin kişileri tek dokunuşla takip et.", 'İnsanlar bulsun diye ilk read\'ini bir #etiketle paylaş.'],
    },
  },
  x: {
    en: {
      rows: [['Hashtags', 'Yes, with trending tags', 'Yes, with trends', 'tie'], ['Who sees your posts', 'Your followers and For You, in a smaller community', 'The whole world', 'tie'], ['Verified badge', 'Given by the team to real public accounts', 'Part of Premium', 'us']],
      sections: [['Smaller on purpose', "UnReads is closer to your own people than a global timeline. Your reads reach your followers first, and For You shows reads from people near your circles instead of whatever is loudest."], ['Spaces vs voice channels', "X Spaces are scheduled talks to an audience. An ReTidl voice channel is always open: your group drops in, talks, shares a screen and leaves, every day."]],
      steps: ['Log in to UnReads with your ReTidl ID.', 'Follow your friends and pick a few #tags to look through.', 'Start a server when a conversation needs more than replies.'],
    },
    tr: {
      rows: [['Etiketler', 'Var, gündemdeki etiketlerle', 'Var, gündemle', 'tie'], ['Gönderilerini kim görür', 'Takipçilerin ve Sana Özel, daha küçük bir toplulukta', 'Bütün dünya', 'tie'], ['Onaylı rozeti', 'Ekip tarafından gerçek, herkese açık hesaplara verilir', "Premium'un bir parçası", 'us']],
      sections: [['Bilerek daha küçük', "UnReads, küresel bir zaman akışından çok kendi insanlarına yakın. Read'lerin önce takipçilerine ulaşır; Sana Özel de en çok bağıranı değil, çevrene yakın kişilerin read'lerini gösterir."], ['Spaces mi, ses kanalları mı?', "X Spaces, bir kitleye yapılan planlı konuşmalardır. ReTidl ses kanalı ise hep açıktır: grubun her gün uğrar, konuşur, ekran paylaşır ve çıkar."]],
      steps: ["ReTidl ID'nle UnReads'e giriş yap.", 'Arkadaşlarını takip et ve göz atmak için birkaç #etiket seç.', 'Bir sohbet yanıtlardan fazlasını gerektirdiğinde bir sunucu kur.'],
    },
  },
};
// Turkish: the name with its suffix ("WhatsApp'ın", "TikTok'un", "Snapchat'in")
const GEN = { whatsapp: "WhatsApp'ın", instagram: "Instagram'ın", tiktok: "TikTok'un", telegram: "Telegram'ın", snapchat: "Snapchat'in", threads: "Threads'in", x: "X'in" };
const FROM = { whatsapp: "WhatsApp'tan", instagram: "Instagram'dan", tiktok: "TikTok'tan", telegram: "Telegram'dan", snapchat: "Snapchat'ten", threads: "Threads'ten", x: "X'ten" };
const WITH = { whatsapp: "WhatsApp'la", instagram: "Instagram'la", tiktok: "TikTok'la", telegram: "Telegram'la", snapchat: "Snapchat'le", threads: "Threads'le", x: "X'le" };

const SLUGS = Object.keys(C);
/** the page's texts for landing.js (L.pages['vs-<slug>']) */
function pageFor(slug, lang) {
  const c = C[slug], x = c[lang];
  return {
    title: x.title, desc: x.desc, h1: x.h1, lead: x.lead,
    colFeature: lang === 'tr' ? 'Özellik' : 'Feature', colUs: slug === 'threads' ? 'UnReads' : 'ReTidl', colThem: c.name,
    rows: [...x.rows(lang), ...(EXTRA[slug]?.[lang]?.rows || [])], sections: [...x.sections, ...(EXTRA[slug]?.[lang]?.sections || [])], steps: EXTRA[slug]?.[lang]?.steps || [],
    faq: x.faq, verdict: x.verdict, name: c.name, fromName: FROM[slug],
    footnote: lang === 'tr' ? `Karşılaştırma, Kasım 2026 itibarıyla herkese açık bilgilere dayanır. ${GEN[slug]} özellikleri ve fiyatları değişebilir.` : `Comparison based on publicly available information as of November 2026. ${c.name}'s features and prices may change.`,
    trademark: lang === 'tr' ? `${c.name}, sahibinin ticari markasıdır. ReTidl'ın ${WITH[slug]} bir bağlantısı yoktur.` : `${c.name} is a trademark of its owner. ReTidl is not affiliated with ${c.name}.`,
  };
}
module.exports = { SLUGS, pageFor, NAMES: Object.fromEntries(SLUGS.map((s) => [s, C[s].name])) };
