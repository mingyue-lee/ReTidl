// The Store's little lines under each thing (the same as the website's public/js/store.js: copied from it).
import { LANG } from './config';
const FRAME_TAGS = {
  gold: ['Forged in the first dawn', 'İlk şafakta dövüldü'], emerald: ['A green flame that never dies', 'Hiç sönmeyen yeşil alev'], rosegold: ['Blessed by a forgotten queen', 'Unutulmuş bir kraliçenin kutsaması'], ice: ['Carved from a sleeping glacier', 'Uyuyan bir buzuldan oyuldu'],
  pixel: ['Relic of the 8-bit age', '8-bit çağının kalıntısı'], sunset: ['The last light, caught in a ring', 'Son ışık, bir halkada saklı'], rainbow: ['Every colour swore an oath here', 'Bütün renkler burada yemin etti'], neon: ['It hums when no one is looking', 'Kimse bakmazken uğuldar'],
  fire: ['Stolen from a dragon’s breath', 'Ejderha nefesinden çalındı'], galaxy: ['A universe bent to your will', 'İradene boyun eğen bir evren'], ocean: ['The tide remembers your name', 'Gelgit adını hatırlıyor'], diamond: ['Born under impossible pressure', 'İmkansız bir baskıda doğdu'],
  lava: ['The earth’s heart, still beating', 'Dünyanın hâlâ atan kalbi'], aurora: ['Woven from the northern sky', 'Kuzey göğünden dokundu'], void: ['It looks back', 'O da sana bakıyor'],
  hearts: ['A love spell, gently cast', 'Usulca yapılmış bir aşk büyüsü'], stars: ['A constellation chose you', 'Bir takımyıldız seni seçti'], sakura: ['Petals that never touch the ground', 'Yere hiç değmeyen yapraklar'], flowers: ['Grown in a witch’s garden', 'Bir cadının bahçesinde yetişti'],
  leaves: ['The laurel of forgotten victors', 'Unutulmuş galiplerin defnesi'], snow: ['The silence of the first winter', 'İlk kışın sessizliği'], butterflies: ['Tiny spirits, following you', 'Peşindeki minik ruhlar'], music: ['A melody older than time', 'Zamandan eski bir ezgi'],
  bubbles: ['Each one holds a tiny wish', 'Her birinde minik bir dilek'], roses: ['Beauty that bites back', 'Isıran güzellik'], clovers: ['Fortune bows to you', 'Talih önünde eğilir'], ghosts: ['They only wanted a friend', 'Tek istedikleri bir dosttu'], lightning: ['A storm, kept on a leash', 'Tasmalı bir fırtına'],
  cat: ['Nine lives and a secret', 'Dokuz can ve bir sır'], bunny: ['It hears what the moon whispers', 'Ayın fısıltısını duyar'], fox: ['A trickster spirit’s gift', 'Hilebaz bir ruhun armağanı'], horns: ['A small deal, nothing serious', 'Ufak bir anlaşma, ciddi değil'], headphones: ['Tuned to another realm', 'Başka bir aleme ayarlı'],
  moon: ['Borrowed from the night', 'Geceden ödünç alındı'], bow: ['Tied with an unbreakable knot', 'Çözülmez bir düğümle bağlı'], partyhat: ['Summons joy on command', 'Emrinle neşe çağırır'], witchhat: ['Comes with a few curses', 'Birkaç lanetle birlikte gelir'], santa: ['Knows who has been naughty', 'Kimin yaramaz olduğunu bilir'],
  sprout: ['One day, a world tree', 'Bir gün, bir dünya ağacı'], crown: ['Heavy is the head', 'Taç ağır gelir'], halo: ['Heaven looked the other way', 'Cennet görmezden geldi'], wings: ['The sky has been waiting', 'Gökyüzü seni bekliyordu'],
  pastel: ['Painted with a dream’s last colours', 'Bir rüyanın son renkleriyle boyandı'], thorns: ['Guards what it loves', 'Sevdiğini korur'], polka: ['A pattern with hidden meaning', 'Gizli anlamlı bir desen'], gothic: ['From the cathedral of night', 'Gecenin katedralinden'], angel: ['A fallen feather, still warm', 'Düşmüş, hâlâ sıcak bir tüy'],
  greenstars: ['Wishes that came true', 'Gerçek olan dilekler'], pixelcat: ['A guardian from the old games', 'Eski oyunlardan bir koruyucu'], cherry: ['Spring’s final enchantment', 'Baharın son büyüsü'], whiteflowers: ['Bloom only by moonlight', 'Yalnızca ay ışığında açar'],
  pride: ['All colours, one unbreakable spell', 'Bütün renkler, kırılmaz tek büyü'], trans: ['Your truest form, revealed', 'En gerçek halin, ortaya çıktı'], bi: ['Two moons, one sky', 'İki ay, tek gökyüzü'], lesbian: ['Sunset sworn to its own', 'Kendine yeminli gün batımı'], pan: ['Hearts beyond every border', 'Sınır tanımayan kalpler'], nonbinary: ['Walks between the worlds', 'Dünyalar arasında yürür'],
  ace: ['A quiet, ancient power', 'Sessiz, kadim bir güç'], aroace: ['Whole on its own, and proud of it', 'Kendi başına tam, ve bununla gurur duyuyor'], genderfluid: ['Ever-changing, like the tide', 'Gelgit gibi hep değişen'], aro: ['A heart that answers to itself', 'Yalnız kendine cevap veren kalp'], agender: ['Beyond every name', 'Bütün isimlerin ötesinde'], omni: ['Love as wide as the stars', 'Yıldızlar kadar geniş aşk'], gay: ['A bond the old gods envied', 'Eski tanrıların kıskandığı bağ'], demiboy: ['Half moon, wholly you', 'Yarım ay, tamamen sen'], demigirl: ['Half moon, wholly you', 'Yarım ay, tamamen sen'],
};
const EFFECT_TAGS = {
  fireflies: ['Tiny lanterns from the old forest', 'Eski ormandan minik fenerler'], fog: ['The mist hides what you are', 'Sis ne olduğunu gizler'], lightning: ['The sky answers when you call', 'Çağırınca gökyüzü cevap verir'], galaxy: ['Nebulas drift across your page', 'Sayfanda bulutsular süzülür'], autumn: ['The last leaves of a dying age', 'Biten bir çağın son yaprakları'],
  matrix: ['You have seen the code', 'Kodu gördün'], runes: ['A circle no one dares to break', 'Kimsenin bozmaya cesaret edemediği çember'], waves: ['The deep rises to meet you', 'Derinler seni karşılamaya yükselir'], bats: ['The night sends its messengers', 'Gece habercilerini gönderir'], sunbeams: ['A blessing from a golden age', 'Altın çağdan bir kutsama'],
  sparkle: ['Stardust clings to you', 'Yıldız tozu üstüne sinmiş'], snow: ['A winter only you can summon', 'Yalnız senin çağırabildiğin kış'], aurora: ['The sky bows down to your page', 'Gökyüzü sayfana eğilir'], hearts: ['A charm that never fades', 'Hiç solmayan bir tılsım'], stars: ['Night falls around you', 'Etrafına gece çöker'],
  embers: ['Ashes of a burned-down kingdom', 'Yanmış bir krallığın külleri'], rain: ['The clouds follow you now', 'Bulutlar artık peşinde'], bubbles: ['Rising from the deep', 'Derinlerden yükselir'], confetti: ['A celebration from another world', 'Başka bir dünyadan kutlama'], sakura: ['A blossom storm, just for you', 'Sana özel çiçek fırtınası'], neon: ['A city that dreams in colour', 'Renkli rüyalar gören şehir'],
};
// (what has no line of its own, like the frames and banners the ReTidl team makes: one of these, always the same one for the same thing)
const KIND_TAGS = {
  frame: [['Crafted in the ReTidl forge', 'ReTidl ocağında dövüldü'], ['Touched by the makers', 'Yaratıcıların dokunuşu'], ['An artifact of the deep waves', 'Derin dalgaların eseri'], ['One of a kind, or so they say', 'Eşi yok, öyle diyorlar']],
  banner: [['A sky from a world not yet found', 'Henüz bulunmamış bir dünyanın göğü'], ['Hang it high. Let them wonder.', 'Yükseğe as. Merak etsinler.'], ['A window into somewhere else', 'Başka bir yere açılan pencere'], ['Painted by a dreaming hand', 'Rüya gören bir elle boyandı'], ['The legend above your name', 'Adının üstündeki efsane']],
  effect: [['Old magic, moving', 'Hareket eden eski büyü']],
  bundle: [['A sealed chest of rare things', 'Nadir şeylerle dolu mühürlü sandık'], ['A full set, bound by one spell', 'Tek büyüyle bağlı tam takım'], ['Found together, kept together', 'Birlikte bulundu, birlikte kalır']],
};
const CAT_TAGS = {
  Rings: ['Forged in light, sealed around you', 'Işıkta dövüldü, etrafında mühürlendi'], Around: ['Little spirits that circle your soul', 'Ruhunun etrafında dönen minik ruhlar'], 'On top': ['Crowns and charms for the chosen', 'Seçilmişler için taçlar ve tılsımlar'],
  Requested: ['Summoned by the people', 'Halk tarafından çağrıldı'], 'Pride flags': ['Wear your true colours like a spell', 'Gerçek renklerini bir büyü gibi taşı'],
};
Object.assign(CAT_TAGS, {
  'Final Touch': ['The last detail that changes everything', 'Her şeyi değiştiren son ayrıntı'], 'Cartoony Collection': ['Little friends straight out of a cartoon', 'Çizgi filmden fırlamış minik dostlar'],
  'Profile Effects': ['Living magic for your whole profile', 'Bütün profilin için yaşayan büyü'], Premium: ['Only the rarest light is kept here', 'Burada yalnız en nadir ışık saklanır'], Legendary: ['The finest frames ever made, all alive', 'Şimdiye kadar yapılmış en iyi çerçeveler, hepsi canlı'], Rosemary: ['A garden that remembers everything', 'Her şeyi hatırlayan bir bahçe'], Karakterler: ['Faces from a thousand tales', 'Bin masaldan yüzler'],
});
// (the things the team added, each with a line of its own, by its key: [English, Türkçe]; npm run shop:names lists them)
const NAME_TAGS = {
  "frame:x:1792080561558001": ["@z4yzy0ffl1ne's wings, lent to you for good", "@z4yzy0ffl1ne'in kanatları, artık senin"],
  "frame:x:1793556984690001": ["The same wings, seen in another light", "Aynı kanatlar, başka bir ışıkta"],
  "frame:x:1792083147601001": ["Tied with a ribbon no one can undo", "Kimsenin çözemeyeceği bir kurdeleyle bağlı"],
  "frame:x:1792338634400001": ["The spirits keep watch around you", "Ruhlar etrafında nöbet tutar"],
  "frame:x:1793473688267001": ["Every night is Halloween with this one", "Bununla her gece Cadılar Bayramı"],
  "frame:x:1793556606663001": ["Rosemarry, in the calm of deep water", "Rosemarry, derin suyun sakinliğinde"],
  "frame:x:1793556624747001": ["Rosemarry, soft as a first blush", "Rosemarry, ilk kızarış kadar yumuşak"],
  "frame:x:1793556641310001": ["Rosemarry, burning like a love letter", "Rosemarry, bir aşk mektubu gibi yanar"],
  "frame:x:1793556655860001": ["Rosemarry, cool as a spring sea", "Rosemarry, bahar denizi kadar serin"],
  "frame:x:1793556748024001": ["The voice of the future, singing around you", "Geleceğin sesi, etrafında şarkı söylüyor"],
  "frame:x:1793557829128001": ["A last touch of teal and twin tails", "Turkuaz ve iki örgüden son bir dokunuş"],
  "frame:x:1793640030026001": ["Drills, bread and a voice of her own", "Matkap saçlar, ekmek ve kendine has bir ses"],
  "frame:x:1793556776020001": ["A frame with one wish on it", "Tek bir dileği olan çerçeve"],
  "frame:x:1793556904518001": ["Meow first, ask questions later", "Önce miyav, sorular sonra"],
  "frame:x:1793556935017001": ["Fallen, and better for it", "Düştü ve daha güzel oldu"],
  "frame:x:1793556950858001": ["The other face of the fallen one", "Düşenin öbür yüzü"],
  "frame:x:1793557065893001": ["Leaves a little glitter wherever you go", "Gittiğin her yere biraz sim bırakır"],
  "frame:x:1793557134923001": ["A forest that blooms at dusk", "Alacakaranlıkta açan bir orman"],
  "frame:x:1793557654442001": ["Dust from a star that wished on you", "Sana dilek tutan bir yıldızın tozu"],
  "frame:x:1793557766989001": ["Rainbows and pop-tarts, forever", "Gökkuşağı ve kurabiye, sonsuza dek"],
  "frame:x:1793557909266001": ["Hop in, the music is just starting", "Atla, müzik daha yeni başlıyor"],
  "frame:x:1793557944894001": ["Fearless, and it shows", "Korkusuz, belli ki"],
  "frame:x:1793557982828001": ["A magnetic little shine", "Mıknatıs gibi çeken minik bir parıltı"],
  "frame:x:1793558086613001": ["It's you. It was always you.", "Sensin. Hep sendin."],
  "frame:x:1793558233105001": ["Totally gnarly, no notes", "Tam olarak efsane, yorum yok"],
  "frame:x:1793558352273001": ["A star dipped in glitter", "Sime batırılmış bir yıldız"],
  "frame:x:1793560886937001": ["Two letters, one legend", "İki harf, tek efsane"],
  "frame:x:1793564728812001": ["Mine by day, wander by night", "Gündüz kaz, gece keşfet"],
  "frame:x:1793638678252001": ["For the one you keep looking at", "Gözünü alamadığın kişi için"],
  "frame:x:1793710732715001": ["Rewind, choose again, feel everything", "Geri sar, yeniden seç, her şeyi hisset"],
  "frame:x:1793901459242001": ["Standing with everyone, out loud", "Herkesin yanında, yüksek sesle"],
  "frame:x:1793913096097001": ["Evori, the dreamer of the bunch", "Evori, grubun hayalperesti"],
  "frame:x:1793913116424001": ["Terrari, born from moss and mud", "Terrari, yosun ve çamurdan doğdu"],
  "frame:x:1793913134555001": ["Solari, a little sun with big plans", "Solari, büyük planları olan minik bir güneş"],
  "bundle:1793564059784001": ["A spellbook in a box", "Kutuya sığmış bir büyü kitabı"],
  "bundle:1793567521627001": ["Every Rosemarry colour, picked in one go", "Bütün Rosemarry renkleri, tek seferde"],
  "bundle:1793567689188001": ["Moons and stars, gathered for you", "Senin için toplanmış aylar ve yıldızlar"],
  "bundle:1793568009924001": ["Every pair of wings, in one nest", "Bütün kanatlar, tek bir yuvada"],
  "bundle:1793640101430001": ["The whole singing crew, version one", "Bütün şarkıcı ekip, birinci sürüm"],
  "bundle:1793913254320001": ["Three little dreamers, flying together", "Birlikte uçan üç minik hayalperest"],
  "frame:x:1792085135136001": ["The first face of a thousand tales", "Bin masalın ilk yüzü"],
  "frame:x:1792085164709001": ["Second, but never second best", "İkinci ama asla ikinci sınıf"],
  "frame:x:1792085179641001": ["Third time is the charm", "Üçüncüde iş biter"],
  "frame:x:1792085190275001": ["A hero from a book no one finished", "Kimsenin bitirmediği bir kitabın kahramanı"],
  "frame:x:1792085202571001": ["Walked out of a dream, still smiling", "Rüyadan gülümseyerek çıktı"],
  "frame:x:1792085215355001": ["Quiet, until the story needs them", "Hikâye isteyene kadar sessiz"],
  "frame:x:1792085232051001": ["Lucky number seven, in person", "Uğurlu yedi, bizzat"],
  "frame:x:1792085251118001": ["Always ready for the next chapter", "Her zaman bir sonraki bölüme hazır"],
  "frame:x:1792085263843001": ["The one who saves the day at the end", "Sonunda günü kurtaran"],
  "frame:x:1792085273382001": ["A perfect ten, and they know it", "Tam on, ve bunu biliyor"],
  "frame:x:1792085286351001": ["Shows up at 11, right on time", "Saat 11 de gelir, tam zamanında"],
  "frame:x:1792085296345001": ["A full dozen of attitude", "Bir düzine tavır"],
  "frame:x:1792085310993001": ["Thirteen: unlucky for everyone else", "On üç: başkaları için uğursuz"],
  "frame:x:1792085319274001": ["A side character with main character energy", "Ana karakter havasında bir yan karakter"],
  "frame:x:1792085354713001": ["The plot twist you did not see coming", "Göremediğin olay örgüsü dönemeci"],
  "frame:x:1792085366867001": ["Sweet sixteen, forever", "Sonsuza dek tatlı on altı"],
  "frame:x:1792085383154001": ["Lives in the margins of a sketchbook", "Bir eskiz defterinin kenarlarında yaşar"],
  "frame:x:1792085393058001": ["Grown up, but still a little wild", "Büyüdü ama hâlâ biraz vahşi"],
  "frame:x:1792085402306001": ["Drawn at midnight, awake ever since", "Gece yarısı çizildi, o günden beri uyanık"],
  "frame:x:1792085413556001": ["Twenty out of ten", "Ondan yirmi"],
  "frame:x:1792085423927001": ["Twenty-one tales and counting", "Yirmi bir masal ve devam ediyor"],
  "frame:x:1792085432801001": ["Double trouble, twice over", "İki kat bela, iki kere"],
  "frame:x:1792085441549001": ["The secret ending", "Gizli son"],
  "frame:x:1792085451668001": ["A full day of mischief", "Koca bir gün yaramazlık"],
  "frame:x:1792085462911001": ["A quarter of a hundred stories", "Yüz hikâyenin dörtte biri"],
  "frame:x:1792085478054001": ["The last page, and the best one", "Son sayfa, ve en iyisi"],
};
const OTHER_CAT = ['A realm that opens only for the curious', 'Yalnız meraklılara açılan bir diyar'];
const pick = (list, key) => { let n = 0; for (const c of key) n = (n * 31 + c.charCodeAt(0)) % 1009; return list[n % list.length]; };
const lang = (two) => two[LANG === 'tr' ? 1 : 0];
export const tagOf = (x) => {
  if (x.tagline) return x.tagline;
  if (NAME_TAGS[x.key]) return lang(NAME_TAGS[x.key]);
  return lang((x.kind === 'frame' ? FRAME_TAGS[x.frame] : x.kind === 'effect' ? EFFECT_TAGS[x.effect] : null) || pick(KIND_TAGS[x.kind], x.key));
};
const catKey = (th) => (/legendary/i.test(th) ? 'Legendary' : /premium/i.test(th) ? 'Premium' : /rosemar/i.test(th) ? 'Rosemary' : /karakter|char/i.test(th) ? 'Karakterler' : th);
export const catTag = (th) => lang(CAT_TAGS[catKey(th)] || OTHER_CAT);
export const catPlace = (th) => ({ Legendary: -1, Premium: 0, Rosemary: 1, 'Profile Effects': 2, Karakterler: 9 }[catKey(th)] ?? 5);
const COLOR_HUE = { purple: 280, blue: 205, green: 145, brown: 28, yellow: 48, orange: 24, red: 355, pink: 330, white: 215, black: 240 };
const NAME_HUE = { gold: 46, rainbow: 300, neon: 190, fire: 18, ice: 195, galaxy: 265, hearts: 340, stars: 50, sakura: 335, cat: 30, crown: 45, halo: 50, horns: 0, headphones: 220, emerald: 150, rosegold: 15, pixel: 120, ocean: 200, flowers: 320, leaves: 110, snow: 200, butterflies: 280, music: 260, lightning: 55, bubbles: 190, diamond: 195, lava: 10, aurora: 160, void: 270, wings: 210, sparkle: 50, embers: 20, rain: 210, confetti: 320, neonfx: 190 };
/** each card glows in the colour of what it sells (a hue, 0-360) */
export function hueOf(x) {
  if (x.color) return COLOR_HUE[x.color];
  const name = x.frame || x.effect;
  if (name in NAME_HUE) return NAME_HUE[name];
  let n = 7;
  for (const c of x.key) n = (n * 31 + c.charCodeAt(0)) % 360;
  return n;
}
export const FRAME_NAMES = { gold: 'Gold', rainbow: 'Rainbow', neon: 'Neon', fire: 'Fire', ice: 'Ice', galaxy: 'Galaxy', hearts: 'Hearts', stars: 'Stars', sakura: 'Sakura', cat: 'Cat ears', crown: 'Crown', halo: 'Halo', horns: 'Horns', headphones: 'Headphones',
    emerald: 'Emerald', rosegold: 'Rose gold', pixel: 'Pixel', ocean: 'Ocean', flowers: 'Flowers', leaves: 'Laurel', snow: 'Snowflakes', butterflies: 'Butterflies', music: 'Music', lightning: 'Lightning', bubbles: 'Bubbles', moon: 'Moon', bunny: 'Bunny ears', bow: 'Bow', partyhat: 'Party hat', witchhat: 'Witch hat', santa: 'Santa hat', sprout: 'Sprout',
    pride: 'Pride', trans: 'Trans', demiboy: 'Demiboy', demigirl: 'Demigirl', bi: 'Bi', lesbian: 'Lesbian', pan: 'Pan', nonbinary: 'Non-binary', ace: 'Asexual', genderfluid: 'Genderfluid', aroace: 'Aroace', aro: 'Aromantic', agender: 'Agender', omni: 'Omnisexual', gay: 'MLM',
    diamond: 'Diamond', lava: 'Lava', aurora: 'Aurora', sunset: 'Sunset', void: 'Void', roses: 'Roses', clovers: 'Clovers', ghosts: 'Ghosts', wings: 'Wings', fox: 'Fox ears',
    thorns: 'Thorns', polka: 'Polka dots', gothic: 'Gothic', angel: 'Angel', greenstars: 'Green stars', pixelcat: 'Pixel cat', cherry: 'Cherry blossom', whiteflowers: 'White flowers', pastel: 'Pastel',
    eclipse: "Eclipse", nebula: "Nebula", phoenix: "Phoenix", prism: "Prism", frostfire: "Frostfire", sapphire: "Royal Sapphire", amethyst: "Amethyst", ruby: "Ruby", topaz: "Imperial Topaz", jade: "Jade Dynasty", obsidian: "Obsidian", celestial: "Celestial", solstice: "Solstice", tidal: "Tidal", thunder: "Thunderstrike", venom: "Venom", bloodmoon: "Blood Moon", starlight: "Starlight", quasar: "Quasar", supernova: "Supernova", borealis: "Borealis", sakuranight: "Sakura Night", goldleaf: "Gold Leaf", platinum: "Platinum", opal: "Opal", abyss: "Abyss", inferno: "Inferno", glacier: "Glacier", cyber: "Cyberpunk", synthwave: "Synthwave", vaporwave: "Vaporwave", holo: "Hologram", plasma: "Plasma", ember: "Ember", twilight: "Twilight", midnight: "Midnight", spectrum: "Spectrum", mythic: "Mythic", divine: "Divine", dragon: "Dragon Scale", koi: "Koi Pond", lotus: "Lotus", orchid: "Orchid", candy: "Candy Crush", bubblegum: "Bubblegum", mint: "Mint Frost", lagoon: "Lagoon", sandstorm: "Sandstorm", meteor: "Meteor", cosmos: "Cosmos" };
