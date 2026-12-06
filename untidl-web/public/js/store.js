// The Store (Home → Store): frames, banners, profile effects and bundles, bought with Dalga. See server/shop.js.
import { S } from './state.js';
import { req, socket } from './net.js';
import { $, $$, esc, toast, avatar, lsGet, lsSet, copy, FRAME_NAMES } from './util.js';
import { icon } from './icons.js';
import { modal, confirmModal, paidAgreeHTML, paidAgreed } from './ui.js';
import { t, LANG } from './i18n.js';
import { NO_PAY, wave } from './dalga.js';

const KINDS = [['frame', 'Profile Frames'], ['banner', 'Banners'], ['effect', 'Profile Effects'], ['bundle', 'Bundles']];
const KIND_ONE = { frame: 'Frame', banner: 'Banner', effect: 'Profile Effect', bundle: 'Bundle' };
const TIER_NAMES = ['', 'Tide Basic', 'Tide Plus', 'Tide Pro'];
const COLOR_CSS = { purple: '#9b59b6', blue: '#3498db', green: '#2ecc71', brown: '#8e5a2b', yellow: '#f1c40f', orange: '#e67e22', red: '#e74c3c', pink: '#e84393', white: '#f2f3f5', black: '#0c0a14' };
const SORTS = [['high', 'Price: high to low'], ['low', 'Price: low to high'], ['new', 'Recently added'], ['name', 'Name']];

let D = null;                 // what shop:list gave
let page = null;
const F = { tab: 'home', q: '', sort: 'high', kinds: new Set(), color: '', theme: '', mine: false, shuffle: 0, slide: 0, hideFilters: false };

const byKey = (k) => D.items.find((x) => x.key === k);
const nameOf = (x) => (x.renamed ? x.name : x.kind === 'frame' && FRAME_NAMES[x.frame] ? t(FRAME_NAMES[x.frame]) : x.kind === 'effect' ? t(x.name) : x.name);
const isMine = (x) => D.owned.includes(x.key);
/** what a bundle's parts cost on their own, for the "-11%" */
const worth = (x) => (x.members || []).reduce((n, k) => n + (byKey(k)?.price || 0), 0);
const offOf = (x) => { const w = worth(x); return x.kind === 'bundle' && w > x.price ? Math.round((1 - x.price / w) * 100) : 0; };

// each card glows in the colour of what it sells
const COLOR_HUE = { purple: 280, blue: 205, green: 145, brown: 28, yellow: 48, orange: 24, red: 355, pink: 330, white: 215, black: 240 };
const NAME_HUE = { gold: 46, rainbow: 300, neon: 190, fire: 18, ice: 195, galaxy: 265, hearts: 340, stars: 50, sakura: 335, cat: 30, crown: 45, halo: 50, horns: 0, headphones: 220, emerald: 150, rosegold: 15, pixel: 120, ocean: 200, flowers: 320, leaves: 110, snow: 200, butterflies: 280, music: 260, lightning: 55, bubbles: 190, diamond: 195, lava: 10, aurora: 160, void: 270, wings: 210, sparkle: 50, embers: 20, rain: 210, confetti: 320, neonfx: 190 };
function hueOf(x) {
  if (x.color) return COLOR_HUE[x.color];
  const name = x.frame || x.effect;
  if (name in NAME_HUE) return NAME_HUE[name];
  let n = 7;
  for (const c of x.key) n = (n * 31 + c.charCodeAt(0)) % 360;
  return n;
}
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
  'Profile Effects': ['Living magic for your whole profile', 'Bütün profilin için yaşayan büyü'], Premium: ['Only the rarest light is kept here', 'Burada yalnız en nadir ışık saklanır'], Rosemary: ['A garden that remembers everything', 'Her şeyi hatırlayan bir bahçe'], Karakterler: ['Faces from a thousand tales', 'Bin masaldan yüzler'],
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
const tagOf = (x) => {
  if (x.tagline) return x.tagline;
  if (NAME_TAGS[x.key]) return lang(NAME_TAGS[x.key]);
  return lang((x.kind === 'frame' ? FRAME_TAGS[x.frame] : x.kind === 'effect' ? EFFECT_TAGS[x.effect] : null) || pick(KIND_TAGS[x.kind], x.key));
};
const catTag = (th) => lang(CAT_TAGS[catKey(th)] || OTHER_CAT);
/** how high something stands: the tiers above everything you can buy, the highest tier first */
const rank = (x) => (x.tier || 0) * 1e5 + (x.price || 0);
const NEW_FOR = 14 * 864e5;
const isNew = (x) => x.at && Date.now() - x.at < NEW_FOR;
// (everything is shown on your own picture)
const head = () => ({ ...S.me, frame: '' });
const mock = ({ banner, effect, avatarOf, big }) => `<div class="st-mock ${effect ? `pf fx fx-${esc(effect)}` : ''}">
  <div class="st-mock-top">${banner ? `<img src="${esc(banner)}" alt="" loading="lazy" draggable="false">` : ''}</div>
  <div class="st-mock-av">${avatar(avatarOf || head(big), big ? 76 : 40)}</div>
  <i></i><i></i><i></i>
</div>`;
/** a picture of the thing itself */
function art(x, big) {
  const size = big ? 132 : 104;
  if (x.kind === 'frame') return `<div class="st-art st-art-frame">${avatar({ ...head(big), frame: x.frame, frameImg: x.frameImg, frameFit: x.frameFit }, size)}</div>`;
  if (x.kind === 'banner') return `<div class="st-art st-art-card"><img class="st-blur" src="${esc(x.image)}" alt="" loading="lazy" draggable="false">${mock({ banner: x.image, big })}</div>`;
  if (x.kind === 'effect') return `<div class="st-art st-art-card">${mock({ effect: x.effect, big })}</div>`;
  const parts = (x.members || []).map(byKey).filter(Boolean), pic = parts.find((p) => p.kind === 'banner');
  // (the big window: the whole pack worn at once, on one profile)
  if (big) {
    const ring = parts.find((p) => p.kind === 'frame'), fx = parts.find((p) => p.kind === 'effect');
    const worn = ring ? { ...head(), frame: ring.frame, frameImg: ring.frameImg, frameFit: ring.frameFit } : head();
    return `<div class="st-art st-art-card">${pic ? `<img class="st-blur" src="${esc(pic.image)}" alt="" draggable="false">` : ''}${mock({ banner: pic?.image, effect: fx?.effect, avatarOf: worn, big })}<span class="st-chest">${icon('gift', 14)}${parts.length}</span></div>`;
  }
  const fan = parts.slice(0, 3);
  return `<div class="st-art st-art-bundle">
    ${pic ? `<img class="st-blur" src="${esc(pic.image)}" alt="" loading="lazy" draggable="false">` : ''}
    <div class="st-fan st-fan-${fan.length}">${fan.map((p) => `<div class="st-fan-tile" style="--h:${hueOf(p)}">${mini(p)}</div>`).join('')}</div>
    <span class="st-chest">${icon('gift', 14)}${parts.length}</span>
  </div>`;
}
/** a small picture of one thing, for packs */
function mini(p) {
  if (p.kind === 'banner') return `<img src="${esc(p.image)}" alt="" loading="lazy" draggable="false">`;
  if (p.kind === 'effect') return `<div class="st-mini-fx pf fx fx-${esc(p.effect)}"></div>`;
  return avatar({ ...head(), frame: p.frame, frameImg: p.frameImg, frameFit: p.frameFit }, 58);
}
function priceHTML(x) {
  if (isMine(x)) return `<span class="st-owned">${icon('check', 14)}${t('Yours')}</span>`;
  if (!x.price && x.tier) return `<span class="st-tier">${t('With {name}', { name: TIER_NAMES[x.tier] })}</span>`;
  if (!x.price) return `<span class="st-tier">${t('Free')}</span>`;
  const off = offOf(x);
  return `<span class="st-pill">${wave(x.price)}</span>${off ? `<span class="st-off">-${off}%</span>` : ''}${x.tier ? `<span class="st-tier">${t('or {name}', { name: TIER_NAMES[x.tier] })}</span>` : ''}`;
}
const dots = (x) => (x.color ? `<i class="st-dot" style="--c:${COLOR_CSS[x.color]}"></i>` : '');
const card = (x, i = 0) => `<button type="button" class="st-card ${x.hidden ? 'st-gone' : ''}" style="--h:${hueOf(x)};--i:${Math.min(i, 12)}" data-item="${esc(x.key)}">${art(x)}
  ${x.hidden && D.founder ? `<span class="st-new st-gone-tag">${t('Not in the Store')}</span>` : isNew(x) && !isMine(x) ? `<span class="st-new">${t('New')}</span>` : ''}
  ${D.founder ? `<i class="st-pen" data-edit="${esc(x.key)}" data-tip="${esc(t('Edit'))}">${icon('edit', 14)}</i>` : ''}
  <span class="st-info"><b>${esc(nameOf(x))}</b><small class="st-tag">${esc(tagOf(x))}</small><span class="st-price">${priceHTML(x)}${dots(x)}</span></span>
</button>`;

function sorted(list) {
  const by = {
    new: (a, b) => b.at - a.at, low: (a, b) => rank(a) - rank(b), high: (a, b) => rank(b) - rank(a), name: (a, b) => a.name.localeCompare(b.name),
  }[F.sort];
  const out = [...list].sort(by);
  if (F.shuffle) out.sort((a, b) => hash(a.key) - hash(b.key));
  // (characters last, Miku, Teto and the Talkoid pack first among them)
  return out.sort((a, b) => lowCat(a) - lowCat(b) || (lowCat(a) && lowCat(b) ? starOf(a) - starOf(b) : 0));
}
/** a fixed mix for each press of Shuffle */
const hash = (s) => { let n = F.shuffle * 2654435761 >>> 0; for (const c of s) n = (n ^ c.charCodeAt(0)) * 16777619 >>> 0; return n; };
function chosen() {
  const q = F.q.trim().toLocaleLowerCase();
  return D.items.filter((x) => (!F.kinds.size || F.kinds.has(x.kind)) && (!F.color || x.color === F.color) && (!F.theme || x.theme === F.theme)
    && (!F.mine || isMine(x)) && (!q || x.name.toLocaleLowerCase().includes(q) || x.theme.toLocaleLowerCase().includes(q)));
}
/** the frame groups first, in their order, then the themes the founder made */
const themes = () => {
  const all = [...new Set(D.items.map((x) => x.theme).filter(Boolean))];
  const fixed = (D.groups || []).filter((g) => all.includes(g));
  const list = [...fixed, ...all.filter((x) => !fixed.includes(x)).sort((a, b) => a.localeCompare(b))];
  return list.sort((a, b) => catPlace(a) - catPlace(b)); // (keeps the order above inside each place)
};
/** Premium and Rosemary on top of the store, Karakterler at the very bottom. By the words, as the staff name these */
const catKey = (th) => (/premium/i.test(th) ? 'Premium' : /rosemar/i.test(th) ? 'Rosemary' : /karakter|char/i.test(th) ? 'Karakterler' : th);
const catPlace = (th) => ({ Premium: 0, Rosemary: 1, 'Profile Effects': 2, Karakterler: 9 }[catKey(th)] ?? 5);
const CAT_ART = {
  'Profile Effects': 'linear-gradient(110deg, #0a1f4a, #12a3b8 34%, #7c3aed 68%, #e0468f)', Premium: 'linear-gradient(110deg, #1a0b36, #8a5cf6 38%, #e8b64a 72%, #2a1a05)', Rosemary: 'linear-gradient(115deg, #10291f, #4d8f6d 45%, #c77fa0 80%, #2a1226)', Karakterler: 'linear-gradient(115deg, #0e2340, #2f80c9 50%, #1d1a4f)',
  Rings: 'linear-gradient(115deg, #3a2a05, #b8860b 45%, #2a1c04)', Around: 'linear-gradient(115deg, #4b0f3a, #d6457f 50%, #3a0d4b)', 'On top': 'linear-gradient(115deg, #1c1456, #6d4bd8 50%, #122a5c)',
  Requested: 'linear-gradient(115deg, #05403c, #18a999 50%, #123a5c)', 'Pride flags': 'linear-gradient(100deg, #b3261e, #c77700, #a89200, #1e7d3a, #1f5fbf, #6b2fa8)',
};
const catArt = (th) => {
  if (CAT_ART[catKey(th)]) return CAT_ART[catKey(th)];
  let n = 11;
  for (const c of th) n = (n * 31 + c.charCodeAt(0)) % 360;
  return `linear-gradient(115deg, hsl(${n} 60% 16%), hsl(${n} 70% 42%) 50%, hsl(${(n + 40) % 360} 60% 18%))`;
};
/** the banner of a category: its own picture if the founder gave it one, its things on it */
function catBanner(th) {
  const list = D.items.filter((x) => x.theme === th), pic = D.catPics?.[th];
  const show = list.filter((x) => x.kind === 'frame').slice(0, 5);
  return `<div class="st-cat" style="--art:${catArt(th)}" data-theme-go="${esc(th)}">${pic ? `<img class="st-cat-pic" src="${esc(pic)}" alt="" draggable="false">` : ''}
    <div class="st-cat-text"><h3>${esc(t(th))}</h3><p class="st-cat-tag">${esc(catTag(th))}</p><small>${t('{n} items', { n: list.length })}</small></div>
    <div class="st-cat-show">${show.map((x) => `<span>${avatar({ ...head(), frame: x.frame, frameImg: x.frameImg, frameFit: x.frameFit }, 64)}</span>`).join('')}</div>
    ${D.founder ? `<i class="st-pen" data-cat-pic="${esc(th)}" data-tip="${esc(t('Edit'))}">${icon('edit', 14)}</i>` : ''}</div>`;
}

const sortHTML = () => `<label class="st-sort"><span>${t('Sort by')}</span><select class="input" data-sort>${SORTS.map(([k, l]) => `<option value="${k}" ${F.sort === k ? 'selected' : ''}>${esc(t(l))}</option>`).join('')}</select></label>`;
function heroHTML() {
  const s = D.slides[F.slide % (D.slides.length || 1)];
  if (!s) {
    const show = D.items.filter((x) => x.kind === 'frame').sort((a, b) => b.price - a.price).slice(0, 3);
    return `<div class="st-hero st-hero-plain"><div class="st-hero-text">${icon('wave', 28)}<h2>${t('The Wave Vault')}</h2><p>${t('Relics, skies and old magic. Claim them and they are yours forever.')}</p></div>
      <div class="st-hero-show">${show.map((x) => `<span>${avatar({ ...head(), frame: x.frame, frameImg: x.frameImg, frameFit: x.frameFit }, 96)}</span>`).join('')}</div></div>`;
  }
  return `<div class="st-hero" ${s.theme ? `data-theme-go="${esc(s.theme)}"` : ''}><img src="${esc(s.image)}" alt="" draggable="false">${s.title ? `<h2>${esc(s.title)}</h2>` : ''}
    ${D.slides.length > 1 ? `<button type="button" class="st-next" data-next aria-label="${esc(t('Next'))}">${icon('chevronRight', 20)}</button>` : ''}
    ${D.founder ? `<button type="button" class="st-slide-x" data-slide-x="${esc(s.id)}" data-tip="${esc(t('Delete'))}">${icon('close', 16)}</button>` : ''}</div>`;
}
const KIND_LOOK = { frame: [200, 'star'], banner: [320, 'image'], effect: [50, 'sparkle'], bundle: [270, 'gift'] };
function tilesHTML() {
  const n = (k) => D.items.filter((x) => x.kind === k).length;
  return `<div class="sto-tiles">${KINDS.filter(([k]) => n(k)).map(([k, l]) => `<button type="button" class="sto-tile" style="--h:${KIND_LOOK[k][0]}" data-kind-go="${k}">${icon(KIND_LOOK[k][1], 24)}<b>${esc(t(l))}</b><small>${n(k)}</small></button>`).join('')}</div>`;
}
const row = (title, list, more = '') => (list.length ? `<section class="st-row"><div class="st-row-h"><h3>${esc(title)}</h3>${more}</div><div class="sto-grid">${list.map((x, i) => card(x, i)).join('')}</div></section>` : '');

/** in the characters: Hatsune Miku, then Teto, then the Talkoid pack, then the rest */
const STAR = [/miku/i, /teto/i, /talkoid/i];
const starOf = (x) => { const i = STAR.findIndex((re) => re.test(x.name || '')); return i < 0 ? STAR.length : i; };
const lowCat = (x) => catPlace(x.theme || '') === 9;
function homeHTML() {
  // (the characters only in their own row, at the very bottom)
  const sell = D.items.filter((x) => x.price && !lowCat(x));
  const fresh = [...sell].sort((a, b) => b.at - a.at).slice(0, 4);
  const catRow = (th) => `<section class="st-row">${catBanner(th)}<div class="sto-grid">${D.items.filter((x) => x.theme === th).sort((a, b) => (catPlace(th) === 9 ? starOf(a) - starOf(b) : 0) || rank(b) - rank(a)).map((x, i) => card(x, i)).join('')}</div></section>`;
  // (free frames up front: people didn't know the free ones are got here too; the ones not yours yet first)
  const free = D.items.filter((x) => x.kind === 'frame' && !x.price && !x.tier && !lowCat(x)).sort((a, b) => isMine(a) - isMine(b)).slice(0, 12);
  return `${heroHTML()}${tilesHTML()}
    ${free.length ? `<section class="st-row st-free"><div class="st-row-h"><h3>${icon('gift', 20)} ${esc(t('Free frames'))}</h3><span class="st-free-how">${esc(t('Tap one, then Get for free. Then it is in your frame picker.'))}</span></div><div class="sto-grid">${free.map((x, i) => card(x, i)).join('')}</div></section>` : ''}
    ${themes().filter((th) => catPlace(th) <= 2).map(catRow).join('')}
    ${row(t('New'), fresh)}
    ${row(t('Bundles'), sell.filter((x) => x.kind === 'bundle').slice(0, 8))}
    ${row(t('Find your style'), sorted(sell).slice(0, 12), `<div class="st-row-tools">${sortHTML()}<button type="button" class="btn btn-grey btn-sm" data-shuffle>${t('Shuffle!')}</button></div>`)}
    ${themes().filter((th) => catPlace(th) > 2).map(catRow).join('')}`;
}
function browseHTML() {
  const list = sorted(chosen());
  const filters = F.hideFilters ? '' : `<aside class="st-filters">
    <h4>${t('Only show')}</h4>
    ${KINDS.map(([k, l]) => `<label class="st-check"><input type="checkbox" data-kind="${k}" ${F.kinds.has(k) ? 'checked' : ''}><span>${esc(t(l))}</span></label>`).join('')}
    <label class="st-check"><input type="checkbox" data-mine ${F.mine ? 'checked' : ''}><span>${t('Yours')}</span></label>
    <h4>${t('Colour')}</h4>
    <div class="st-colors">${D.colors.map((c) => `<button type="button" class="st-color ${F.color === c ? 'on' : ''}" style="--c:${COLOR_CSS[c]}" data-color="${c}" aria-label="${esc(t(c))}"></button>`).join('')}</div>
    ${themes().length ? `<h4>${t('Themes')}</h4><div class="st-themes">${themes().map((th) => `<button type="button" class="st-theme ${F.theme === th ? 'on' : ''}" data-theme="${esc(th)}">${esc(t(th))}</button>`).join('')}</div>` : ''}
  </aside>`;
  return `<div class="st-browse"><div class="st-main">
    <div class="st-tools">${sortHTML()}<button type="button" class="btn btn-grey btn-sm" data-filters>${icon('filter', 16)}${t(F.hideFilters ? 'Show filters' : 'Hide filters')}</button></div>
    ${F.theme ? catBanner(F.theme) : ''}
    ${list.length ? `<div class="sto-grid">${list.map((x, i) => card(x, i)).join('')}</div>` : `<p class="field-hint dl-center st-none">${t('Nothing here yet.')}</p>`}
  </div>${filters}</div>`;
}
function draw() {
  if (!page?.isConnected || !D) return;
  const body = $('.st-body', page);
  if (!body) {
    page.innerHTML = `<div class="st-page">
      <div class="st-top">
        <button type="button" class="st-tab" data-tab="home">${t('Featured')}</button><button type="button" class="st-tab" data-tab="browse">${t('Browse')}</button>
        <span class="grow"></span>
        <input class="input st-search" data-search placeholder="${esc(t('Search the store'))}" value="${esc(F.q)}" data-no-emoji>
        ${D.founder ? `<button type="button" class="btn btn-grey btn-sm" data-gen>${t('Gift cards')}</button><button type="button" class="btn btn-grey btn-sm" data-make-pack>${t('Make a pack')}</button><button type="button" class="btn btn-brand btn-sm" data-add>${t('Add')}</button>` : ''}
        <button type="button" class="st-balance" data-dalga ${S.me?.noWave ? 'hidden' : ''}></button>
      </div>
      ${NO_PAY ? `<p class="field-hint dl-center st-nopay">${t('You cannot buy from the app.')}</p>` : ''}
      <div class="st-body"></div></div>`;
    return draw();
  }
  $$('.st-tab', page).forEach((b) => b.classList.toggle('on', b.dataset.tab === F.tab));
  $('.st-balance', page).innerHTML = wave(D.balance / 10);
  body.innerHTML = F.tab === 'home' ? homeHTML() : browseHTML();
}

/** one thing, large: what it is, and buying or wearing it */
function itemModal(key) {
  const x = byKey(key);
  if (!x) return;
  const mine = isMine(x), kit = x.kind === 'bundle';
  const on = x.kind === 'frame' ? D.wearing.frame === x.frame : x.kind === 'banner' ? D.wearing.banner === x.image : D.wearing.effect === x.effect;
  const short = x.price && !mine && D.balance / 10 < x.price;
  // (a free frame is yours once you get it: "Get for free")
  const freeFrame = x.kind === 'frame' && !x.price && !x.tier;
  const usable = !kit && (mine || (x.tier ? D.tier >= x.tier : !x.price && !freeFrame));
  const sold = x.price && !NO_PAY;
  const parts = (x.members || []).map(byKey).filter(Boolean);
  const buttons = [
    usable && `<button type="button" class="btn btn-brand" data-wear>${t(on ? 'Take off' : 'Use')}</button>`,
    freeFrame && !mine && `<button type="button" class="btn btn-brand" data-buy>${t('Get for free')}</button>`,
    x.price && !mine && !NO_PAY && !short && `<button type="button" class="btn btn-brand" data-buy>${t('Buy for {n}', { n: wave(x.price) })}</button>`,
    short && !NO_PAY && `<button type="button" class="btn btn-brand" data-more>${t('Get more Dalga')}</button>`,
    x.tier && D.tier < x.tier && !NO_PAY && `<button type="button" class="btn btn-grey" data-tier>${t('Get {name}', { name: TIER_NAMES[x.tier] })}</button>`,
    sold && D.balance / 10 >= x.price && `<button type="button" class="btn btn-grey" data-giftcode>${icon('gift', 16)}${t('Gift code for {n}', { n: wave(x.price) })}</button>`,
    D.founder && `<button type="button" class="btn btn-grey" data-freecode>${t('Free gift code')}</button>`,
  ].filter(Boolean).join('');
  const m = modal({
    cls: 'sto-modal', footer: false,
    body: `<div style="display:contents;--h:${hueOf(x)}">${art(x, true)}</div><div class="st-m-text">
      <small>${esc(t(KIND_ONE[x.kind]))}${x.theme ? ` · ${esc(t(x.theme))}` : ''}</small><h2>${esc(nameOf(x))}</h2><p class="st-m-tag">${esc(tagOf(x))}</p>
      <div class="st-m-price">${priceHTML(x)}</div>
      ${kit ? `<ul class="st-parts">${parts.map((p) => `<li><span class="st-part-pic" style="--h:${hueOf(p)}">${mini(p)}</span><span>${esc(nameOf(p))}<small>${esc(t(KIND_ONE[p.kind]))}</small></span>${p.price ? `<s>${wave(p.price)}</s>` : ''}</li>`).join('')}</ul>` : ''}
      ${x.price && !mine ? `<p class="field-hint">${t('Yours forever. Dalga cannot be paid back.')}</p>` : ''}
      ${NO_PAY && !mine ? `<p class="field-hint">${t('You cannot buy from the app.')}</p>` : ''}
      ${x.price && !mine && !NO_PAY ? paidAgreeHTML() : ''}
      <div class="st-m-btns">${buttons}</div></div>`,
    onOpen: (f) => {
      f.addEventListener('click', async (e) => {
        if (e.target.closest('[data-buy]')) {
          if (x.price && !paidAgreed(f)) return toast(t('Tick the box to agree to the Paid Item Terms first.'), 'error');
          const r = await req('shop:buy', { key });
          if (r.error) return toast(t(r.error), 'error');
          Object.assign(D, { owned: r.owned, balance: r.balance });
          m.close?.();
          toast(t('It is yours!'));
          draw();
          return itemModal(key);
        }
        if (e.target.closest('[data-wear]')) {
          const r = await req('shop:use', { key, off: on });
          if (r.error) return toast(t(r.error), 'error');
          D.wearing = r.wearing;
          m.close?.();
          toast(t('Changes saved'));
          return;
        }
        if (e.target.closest('[data-giftcode]')) {
          const r = await req('shop:gift', { key });
          if (r.error) return toast(t(r.error), 'error');
          D.balance = r.balance;
          m.close?.();
          draw();
          return import('./subs.js').then((a) => a.showGiftCode(r));
        }
        if (e.target.closest('[data-freecode]')) {
          const r = await req('shop:code', { key, count: 1 });
          if (r.error) return toast(t(r.error), 'error');
          m.close?.();
          return import('./subs.js').then((a) => a.showGiftCode(r.codes[0]));
        }
        if (e.target.closest('[data-more]')) { m.close?.(); import('./app.js').then((a) => a.openDalgaTab()); }
        if (e.target.closest('[data-tier]')) { m.close?.(); import('./app.js').then((a) => a.openSubTab()); }
      });
    },
  });
}

/** Change Effect: laid out like the frame picker. Yours first, the rest show how to get them */
export async function openEffectPicker(done) {
  D ||= lsGet(savedKey(), null);
  await load();
  if (!D) return toast(t('The Store is not ready yet.'), 'error');
  const list = D.items.filter((x) => x.kind === 'effect');
  const can = (x) => isMine(x) || (x.tier ? D.tier >= x.tier : !x.price);
  let chosen = D.wearing.effect || '';
  const now = () => list.find((x) => x.effect === chosen);
  const tag = (x) => (can(x) ? '' : x.price ? `<small class="fp-price">${x.price}${icon('wave', 12)}</small>` : `<span class="fp-tier">${esc(TIER_NAMES[x.tier])}</span>`);
  const tile = (x) => `<button type="button" class="frame-pick ${chosen === x.effect ? 'on' : ''} ${can(x) ? '' : 'locked'}" style="--h:${hueOf(x)}" data-fx="${esc(x.effect)}">${tag(x)}<div class="st-fx-tile pf fx fx-${esc(x.effect)}"></div><small>${esc(nameOf(x))}</small></button>`;
  const big = () => mock({ banner: S.me.banner, effect: chosen, avatarOf: S.me, big: true });
  const yours = list.filter(can), rest = list.filter((x) => !can(x));
  const m = modal({
    title: t('Profile Effects'), cls: 'frame-modal fx-modal', submit: 'Apply',
    body: `<div class="fm-top"><div class="fm-preview">${big()}</div><div><b class="fm-name"></b><p class="st-m-tag" data-fx-tag></p></div></div>
      <div class="fm-scroll"><h4 class="fm-h">${t('Your own')}</h4><div class="frame-grid"><button type="button" class="frame-pick ${chosen ? '' : 'on'}" data-fx=""><span class="fp-none">${icon('close', 20)}</span><small>${t('None')}</small></button>${yours.map(tile).join('')}</div>
      ${rest.length ? `<h4 class="fm-h">${t('Get more')}</h4><div class="frame-grid">${rest.map(tile).join('')}</div>` : ''}</div>`,
    onOpen: (f) => {
      const label = () => {
        const x = now();
        f.querySelector('.fm-name').textContent = x ? nameOf(x) : t('None');
        f.querySelector('[data-fx-tag]').textContent = x ? tagOf(x) : '';
        f.querySelector('button[type=submit]').textContent = x && !can(x) ? t('See in the Store') : t('Apply');
      };
      label();
      f.addEventListener('click', (e) => {
        const b = e.target.closest('[data-fx]');
        if (!b) return;
        chosen = b.dataset.fx;
        f.querySelectorAll('[data-fx]').forEach((x) => x.classList.toggle('on', x === b));
        f.querySelector('.fm-preview').innerHTML = big();
        label();
      });
    },
    onSubmit: async () => {
      const x = now();
      if (x && !can(x)) { setTimeout(() => itemModal(x.key), 150); return undefined; }
      const r = await req('shop:use', x ? { key: x.key } : { key: list[0].key, off: true });
      if (r.error) return { error: t(r.error) };
      D.wearing = r.wearing;
      toast(t('Changes saved'));
      done?.();
      return undefined;
    },
  });
  return m;
}

const readFile = (file) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ok(''); r.readAsDataURL(file); });
const metaFields = (x) => `
  <label class="field-label">${t('Tagline')}</label><input class="input" data-f-tag maxlength="60" value="${esc(x?.tagline || '')}" placeholder="${esc(tagOf(x || { kind: 'banner', key: '' }))}">
  <label class="field-label">${t('Theme')}</label><input class="input" data-f-theme list="st-themes" maxlength="32" value="${esc(x?.theme || '')}" placeholder="${esc(t('Type a new one to make it'))}"><datalist id="st-themes">${themes().map((th) => `<option value="${esc(th)}">`).join('')}</datalist>
  <label class="field-label">${t('Colour')}</label><select class="input" data-f-color><option value="">${t('None')}</option>${D.colors.map((c) => `<option value="${c}" ${x?.color === c ? 'selected' : ''}>${esc(t(c))}</option>`).join('')}</select>`;
/** the founder: a new banner or bundle, or the details of anything */
function editModal(key, kind) {
  const x = key ? byKey(key) : null;
  kind = x?.kind || kind;
  const own = kind === 'banner' || kind === 'bundle';
  const parts = D.items.filter((y) => y.kind !== 'bundle');
  const body = `
    <label class="field-label">${t('Name')}</label><input class="input" data-f-name maxlength="40" value="${esc(own ? x?.name || '' : x.renamed ? x.name : '')}" ${own ? '' : `placeholder="${esc(x.renamed ? '' : nameOf(x))}"`}>
    ${kind === 'frame' || kind === 'effect' ? `<label class="field-label">${t('Comes with')}</label><select class="input" data-f-tier>${TIER_NAMES.map((n, i) => `<option value="${i}" ${x.tier === i ? 'selected' : ''}>${esc(n || t('No tier'))}</option>`).join('')}</select>` : ''}
    <label class="field-label">${t('Price in Dalga')}</label><input class="input" type="number" min="0" max="10000" data-f-price value="${x?.price || 0}">
    ${kind === 'banner' ? `<label class="field-label">${t('Picture (GIF works too)')}</label><input class="input" type="file" accept="image/*" data-f-image>` : ''}
    ${kind === 'bundle' ? `<label class="field-label">${t('What is in it')}</label><input class="input st-pick-q" data-pick-q placeholder="${esc(t('Search the store'))}" data-no-emoji><div class="st-pick">${parts.map((y) => `<label class="st-check"><input type="checkbox" value="${esc(y.key)}" ${x?.members?.includes(y.key) ? 'checked' : ''}><span>${esc(y.name)} <small>${esc(t(KIND_ONE[y.kind]))}</small></span></label>`).join('')}</div><p class="st-worth" data-worth></p>` : ''}
    ${metaFields(x)}
    <div class="st-edit-acts">
      ${x ? `<button type="button" class="btn-link" data-hide>${x.hidden ? t('Put back in the Store') : t('Remove from the Store')}</button>` : ''}
      ${x && own ? `<button type="button" class="btn-link st-del" data-del>${t('Delete for good')}</button>` : ''}
    </div>
    ${x ? `<p class="field-hint">${t('Removing only stops selling it: whoever has it keeps it.')}</p>` : ''}`;
  const m = modal({
    title: kind === 'bundle' && !x ? t('Make a pack') : t(x ? 'Edit' : 'Add {what}', { what: t(KIND_ONE[kind]) }), submit: t('Save'), body,
    onOpen: (f) => {
      f.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!(await confirmModal({ title: t('Delete for good'), body: `<p>${esc(t('{name} is deleted from the Store. Whoever bought it keeps it.', { name: nameOf(x) }))}</p>`, submit: t('Delete'), danger: true }))) return;
        const r = await req('shop:delete', { key }); if (r.error) return toast(t(r.error), 'error'); m.close?.(); await load();
      });
      f.querySelector('[data-hide]')?.addEventListener('click', async () => {
        const r = await req('shop:hide', { key, hidden: !x.hidden });
        if (r.error) return toast(t(r.error), 'error');
        toast(t(x.hidden ? 'Back in the Store' : 'Removed from the Store'));
        m.close?.();
        await load();
      });
      // (a pack: what is in it is worth, and what the price takes off)
      const worthEl = f.querySelector('[data-worth]');
      if (!worthEl) return;
      const sum = () => {
        const w = [...f.querySelectorAll('.st-pick input:checked')].reduce((n, c) => n + (byKey(c.value)?.price || 0), 0), price = +f.querySelector('[data-f-price]').value;
        worthEl.innerHTML = w ? `${t('Worth {n}', { n: wave(w) })}${price && w > price ? ` · -${Math.round((1 - price / w) * 100)}%` : ''}` : '';
      };
      f.addEventListener('change', sum);
      f.addEventListener('input', (e) => {
        sum();
        if (!e.target.matches('[data-pick-q]')) return;
        const q = e.target.value.trim().toLocaleLowerCase();
        f.querySelectorAll('.st-pick label').forEach((l) => { l.hidden = !!q && !l.textContent.toLocaleLowerCase().includes(q); });
      });
      sum();
    },
    onSubmit: async (f) => {
      const price = +f.querySelector('[data-f-price]').value, theme = f.querySelector('[data-f-theme]').value, color = f.querySelector('[data-f-color]').value, tagline = f.querySelector('[data-f-tag]').value;
      let r;
      if (own) {
        const file = f.querySelector('[data-f-image]')?.files[0];
        r = await req('shop:save', {
          id: x?.key.split(':')[1], kind, price, theme, color, tagline, name: f.querySelector('[data-f-name]').value, image: file ? await readFile(file) : undefined,
          members: [...f.querySelectorAll('.st-pick input:checked')].map((c) => c.value),
        });
      } else {
        r = await req('shop:meta', { key, price, theme, color, tagline, name: f.querySelector('[data-f-name]').value.trim(), tier: +(f.querySelector('[data-f-tier]')?.value || 0) });
        if (!r.error && kind === 'frame') r = await req('frames:rule', { key: x.frame, tier: +f.querySelector('[data-f-tier]').value, price });
        if (!r.error) await load();
      }
      if (r.error) throw new Error(t(r.error));
    },
  });
}
/** the founder: gift cards for anything, as many as needed */
function generator(key = '') {
  const list = [...D.items].sort((a, b) => a.kind.localeCompare(b.kind) || nameOf(a).localeCompare(nameOf(b)));
  modal({
    title: t('Gift card generator'), submit: t('Make codes'),
    desc: esc(t('Free codes for anything in the store. Whoever uses a code first gets it.')),
    body: `<label class="field-label">${t('What it gives')}</label><select class="input" data-g-key>${KINDS.map(([k, l]) => `<optgroup label="${esc(t(l))}">${list.filter((x) => x.kind === k).map((x) => `<option value="${esc(x.key)}" ${x.key === key ? 'selected' : ''}>${esc(nameOf(x))}</option>`).join('')}</optgroup>`).join('')}</select>
      <label class="field-label">${t('How many')}</label><input class="input" type="number" min="1" max="50" value="1" data-g-n>`,
    onSubmit: async (f) => {
      const r = await req('shop:code', { key: f.querySelector('[data-g-key]').value, count: +f.querySelector('[data-g-n]').value });
      if (r.error) throw new Error(t(r.error));
      setTimeout(() => modal({
        title: t('Your codes'), submit: t('Done'), cancel: null,
        body: `<textarea class="input st-codes" readonly rows="${Math.min(10, r.codes.length + 1)}">${esc(r.codes.map((c) => c.link).join('\n'))}</textarea><button type="button" class="btn btn-brand btn-sm" data-copy-all>${t('Copy')}</button>`,
        onOpen: (x) => { x.querySelector('[data-copy-all]').onclick = () => { copy(r.codes.map((c) => c.link).join('\n')); toast(t('Link copied')); }; },
      }), 150);
    },
  });
}
function addMenu() {
  const m = modal({
    title: t('Add to the store'), footer: false,
    body: `<div class="st-addlist"><button type="button" class="btn btn-grey" data-k="banner">${t('Banner')}</button><button type="button" class="btn btn-grey" data-k="bundle">${t('Bundle')}</button><button type="button" class="btn btn-grey" data-k="slide">${t('Big picture at the top')}</button></div><p class="field-hint">${t('Frames and effects are already here: use the pen on one to price it.')}</p>`,
    onOpen: (f) => f.addEventListener('click', (e) => {
      const k = e.target.closest('[data-k]')?.dataset.k;
      if (!k) return;
      m.close?.();
      if (k === 'slide') slideModal(); else editModal(null, k);
    }),
  });
}
function catPicModal(theme) {
  modal({
    title: t(theme), submit: t('Save'),
    body: `<label class="field-label">${t('Picture (GIF works too)')}</label><input class="input" type="file" accept="image/*" data-f-image>${D.catPics?.[theme] ? `<button type="button" class="btn-link st-del" data-del>${t('Delete')}</button>` : ''}`,
    onOpen: (f, m) => { f.querySelector('[data-del]')?.addEventListener('click', async () => { await req('shop:catpic', { theme, remove: true }); m.close(); }); },
    onSubmit: async (f) => {
      const file = f.querySelector('[data-f-image]').files[0];
      if (!file) throw new Error(t('Choose a picture.'));
      const r = await req('shop:catpic', { theme, image: await readFile(file) });
      if (r.error) throw new Error(t(r.error));
    },
  });
}
function slideModal() {
  modal({
    title: t('Big picture at the top'), submit: t('Save'),
    body: `<label class="field-label">${t('Picture (GIF works too)')}</label><input class="input" type="file" accept="image/*" data-f-image>
      <label class="field-label">${t('Title')}</label><input class="input" data-f-title maxlength="60">
      <label class="field-label">${t('Theme it opens')}</label><input class="input" data-f-theme list="st-themes" maxlength="32"><datalist id="st-themes">${themes().map((th) => `<option value="${esc(th)}">`).join('')}</datalist>`,
    onSubmit: async (f) => {
      const file = f.querySelector('[data-f-image]').files[0];
      if (!file) throw new Error(t('Choose a picture.'));
      const r = await req('shop:slide', { image: await readFile(file), title: f.querySelector('[data-f-title]').value, theme: f.querySelector('[data-f-theme]').value });
      if (r.error) throw new Error(t(r.error));
    },
  });
}

const stuck = (msg) => { if (page?.isConnected) page.innerHTML = `<div class="st-page"><div class="nt-box dl-box dl-center st-stuck">${esc(t(msg))} <button type="button" class="btn btn-grey btn-sm" data-retry>${t('Try again')}</button></div></div>`; };
const skeleton = () => `<div class="st-page"><div class="st-skel st-skel-hero"></div><div class="sto-grid">${'<div class="st-skel st-skel-card"></div>'.repeat(8)}</div></div>`;
const savedKey = () => `accord.store.${S.me?.id}`;
async function load() {
  // (a server that doesn't know the store yet never answers, so don't wait the whole 20 seconds)
  const r = await Promise.race([req('shop:list'), new Promise((ok) => { setTimeout(() => ok({ error: 'The Store is not ready yet.' }), 8000); })]);
  if (r.error) { if (!D) stuck(r.error); return; } // (what is on screen stays)
  const same = D && JSON.stringify(D) === JSON.stringify(r);
  D = r;
  lsSet(savedKey(), r);
  if (same) return;
  try { draw(); } catch (e) {
    console.error('[store]', e);
    req('client:error', { app: 'web', where: 'store', message: e.message, stack: e.stack || '' });
    D = null;
    stuck('Something went wrong.');
  }
}
/** after signing in: fetched ahead, so the Store opens at once */
export function warmStore() { if (!D) { D = lsGet(savedKey(), null); load(); } }
let listening = false;
export async function storePage(el) {
  page = el;
  D ||= lsGet(savedKey(), null);
  if (D) draw(); else el.innerHTML = skeleton();
  if (!listening && socket) { listening = true; socket.on('shop:changed', () => { if (page?.isConnected) load(); }); }
  el.oninput = (e) => {
    if (!e.target.matches('[data-search]')) return;
    F.q = e.target.value;
    if (F.q) F.tab = 'browse';
    draw();
  };
  el.onchange = (e) => {
    const c = e.target;
    if (c.matches('[data-sort]')) { F.sort = c.value; F.shuffle = 0; }
    else if (c.matches('[data-kind]')) { if (c.checked) F.kinds.add(c.dataset.kind); else F.kinds.delete(c.dataset.kind); }
    else if (c.matches('[data-mine]')) F.mine = c.checked;
    else return;
    draw();
  };
  el.onclick = async (e) => {
    const o = (s) => e.target.closest(s);
    if (o('[data-retry]')) { el.innerHTML = skeleton(); return load(); }
    if (o('[data-cat-pic]')) { e.stopPropagation(); return catPicModal(o('[data-cat-pic]').dataset.catPic); }
    if (o('[data-edit]')) { e.stopPropagation(); return editModal(o('[data-edit]').dataset.edit); }
    if (o('[data-slide-x]')) { e.stopPropagation(); return req('shop:slide', { remove: o('[data-slide-x]').dataset.slideX }); }
    if (o('[data-next]')) { e.stopPropagation(); F.slide++; return draw(); }
    if (o('[data-tab]')) { F.tab = o('[data-tab]').dataset.tab; return draw(); }
    if (o('[data-item]')) return itemModal(o('[data-item]').dataset.item);
    if (o('[data-shuffle]')) { F.shuffle++; return draw(); }
    if (o('[data-filters]')) { F.hideFilters = !F.hideFilters; return draw(); }
    if (o('[data-color]')) { const c = o('[data-color]').dataset.color; F.color = F.color === c ? '' : c; return draw(); }
    if (o('[data-theme]')) { const c = o('[data-theme]').dataset.theme; F.theme = F.theme === c ? '' : c; return draw(); }
    if (o('[data-theme-go]')) { Object.assign(F, { tab: 'browse', theme: o('[data-theme-go]').dataset.themeGo }); return draw(); }
    if (o('[data-kind-go]')) { F.kinds = new Set([o('[data-kind-go]').dataset.kindGo]); Object.assign(F, { tab: 'browse', theme: '', color: '', mine: false }); return draw(); }
    if (o('[data-gen]')) return generator();
    if (o('[data-make-pack]')) return editModal(null, 'bundle');
    if (o('[data-add]')) return addMenu();
    if (o('[data-dalga]') && !NO_PAY) return import('./app.js').then((a) => a.openDalgaTab());
  };
  await load();
}
