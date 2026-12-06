// FriendTidl: is this a real first name? (server/friendtidl.js)
// check(name) → 'ok' (a known first name: shown at once), 'review' (unknown: ReTidl staff look at it first, Admin Panel
// → FriendTidl Names; once approved, the same name is known for everyone), or 'bad' with why (clearly not a name:
// keyboard mashing, repeated letters, words that aren't names).
// The list: common first names in Türkiye and around the world, written without accents (ş → s, ı → i…), as fold() does.
const NAMES = `
ahmet mehmet mustafa ali huseyin hasan ibrahim ismail osman yusuf murat omer ramazan halil suleyman abdullah mahmut recep fatih kemal salih kadir emre
hakan orhan yasar bayram adem burak serkan cem can deniz efe ege emir eren kerem baris berk berkay arda alp alper alperen batuhan bora tolga taha yigit
yasin enes furkan kaan kagan oguz oguzhan onur ozan sinan tuna umut ugur volkan yunus zeki selim sefa semih serhat tarik tayfun tuncay ufuk ilker ilkay
erkan ercan erdem erhan ersin ertan ertugrul cagri cagatay cihan cenk bulent bilal berat batu aras atakan atilla aydin ayhan baran bekir cengiz dogan
dogukan ekrem emin engin erol eyup faruk ferhat fikret gokhan gokay goktug gurkan hamza harun hikmet ilyas irfan kenan koray levent metin mert mirac
mirza muhammed muhammet musa nail necati nihat nuri okan oktay ozgur ozgun polat rasim rifat sabri sadik sait samet sami sedat selcuk sercan sezer
sukru suat tamer taner tekin timur turgay turgut utku vedat veli yahya yavuz yilmaz yuksel zafer zekeriya kubilay kuzey poyraz ayaz cinar miran mete
aybars alparslan aksel atlas bartu demir egehan eymen kayra rüzgar ruzgar toprak yagiz yagmur asaf aziz berkan bugra cihangir dorukhan doruk egemen
ayse fatma emine hatice zeynep elif meryem sultan zehra hulya merve esra busra seda sevgi derya deniz ebru ozlem gul gulsen gulay songul nur nuray
nurcan nurhan aylin aysel aysun ayten ayla aynur bahar banu basak belgin berna betul beyza burcu buse cansu canan ceren cigdem damla dilek dilara
duygu ece ecem eda ela elcin elcin emel esin esma eylul feride filiz gamze gizem gonul gozde gulcan gulsah hande havva ilknur ipek irem kader kubra
lale leyla mine melek melike melis meltem neslihan nesrin nihan nilay nilufer oya ozge pinar rabia reyhan sena serap sevda sevim sibel sinem simge
sude sumeyye tugba tulay tuba yasemin yeliz yesim yildiz zuhal asli ayca aysenur azra bengisu berra beren besra beste bilge cemre defne deren dila
dilay dolunay ecrin elanur elif elifnaz eliz ezgi gokce hazal ilayda inci irmak lara lina mira miray naz nazli nehir nil nisa nisanur ozlem pelin
pelinsu selin sila simay su sudenaz tuana tugce yaren yagmur zeren zumra almila asel asya ayse aysegul azra bade buket cagla cemile defne ece eflin
ela elvan esila hira ilgin itir kumsal masal medine mina nehir oyku rana rumeysa sare sedef selen serra sevval sudem tuana umay yade zeynepsu
james john robert michael william david richard joseph thomas charles christopher daniel matthew anthony mark donald steven paul andrew joshua kenneth
kevin brian george timothy ronald edward jason jeffrey ryan jacob gary nicholas eric jonathan stephen larry justin scott brandon benjamin samuel
gregory alexander frank patrick raymond jack dennis jerry tyler aaron jose adam nathan henry douglas zachary peter kyle noah ethan jeremy walter
christian keith roger terry austin sean gerald carl harold dylan arthur lawrence jordan jesse bryan billy bruce gabriel joe logan alan juan albert
willie elijah wayne randy vincent mason roy ralph bobby russell bradley philip eugene liam lucas oliver leo max jake luke owen caleb isaac connor
evan hunter cameron adrian dominic ian jayden aiden leon felix hugo oscar theo finn louis jasper miles toby harry alfie charlie archie freddie
mary patricia jennifer linda elizabeth barbara susan jessica sarah karen lisa nancy betty margaret sandra ashley kimberly emily donna michelle carol
amanda dorothy melissa deborah stephanie rebecca sharon laura cynthia kathleen amy angela shirley anna brenda pamela emma nicole helen samantha
katherine christine debra rachel carolyn janet catherine maria heather diane ruth julie olivia joyce virginia victoria kelly lauren christina joan
evelyn judith megan andrea cheryl hannah jacqueline martha gloria teresa ann sara madison frances kathryn janice jean abigail alice judy sophia grace
denise amber doris marilyn danielle beverly isabella theresa diana natalie brittany charlotte marie kayla alexis lori ava mia ella chloe lily zoe
ruby ivy luna aria nora layla stella hazel violet aurora scarlett penelope riley camila sofia sophie eva isla poppy freya daisy evie millie rosie
alex sam jamie taylor morgan casey jordan avery quinn rowan skyler sky robin river ash kai remi noa
mohammed muhammad ahmed mahmoud karim omar amir hassan hussein khaled said tariq yasmin yasmine fatima aisha amina leila layla noor nour sara salma
mariam maryam zainab hana hanna rania dina nadia lina reem farah malik hamid rashid samir nabil walid jamal adil anas ayman bilal idris ismael
anna maria elena olga natalia irina svetlana tatiana ekaterina anastasia daria polina alina sofia viktoria ivan dmitri dmitry sergei alexei andrei
nikolai mikhail pavel artem maxim egor kirill roman igor oleg yuri vlad vladislav nikita boris denis stanislav
hans peter klaus jurgen stefan andreas thomas michael wolfgang uwe lukas jonas leon finn paul felix ben elias julian tim jan niklas moritz emil
anja katrin sabine julia lena laura lea hannah johanna mila marie clara emilia nina jana franziska
jean pierre louis lucas hugo theo nathan arthur jules raphael gabriel adam enzo leo antoine nicolas julien thomas maxime camille manon chloe lea emma
ines jade louise alice juliette lucie zoe clara marie pauline amelie
giuseppe giovanni antonio mario luigi francesco marco andrea luca matteo alessandro lorenzo leonardo riccardo davide simone federico giulia chiara
francesca sara martina alessia valentina giorgia aurora beatrice
jose juan carlos luis miguel javier antonio manuel francisco david pedro alejandro diego pablo sergio jorge andres fernando ricardo eduardo raul
mateo santiago sebastian nicolas daniel gabriel lucia sofia valeria camila isabella daniela gabriela mariana paula carmen ana laura elena andrea
hiroshi takashi kenji yuki haruto sota ren yuto hana yui sakura aoi mei rin akira kenta daiki ryo kaito
min jun seo ji yeon hyun woo jin soo jae eun hye young sung kim lee park
wei jun hao yu xin li ming lin chen yang
arjun aarav rahul rohan vikram amit raj ravi priya ananya aditi anjali pooja neha riya sita divya kavya
`;
const fold = (s) => String(s || '').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z' -]/g, '');
const KNOWN = new Set(NAMES.split(/\s+/).filter(Boolean).map(fold));

// words that are never a first name (nicknames, titles, "anonymous"…)
const NOT_NAMES = new Set(['anon', 'anonim', 'anonymous', 'user', 'kullanici', 'admin', 'test', 'deneme', 'yok', 'none', 'nobody', 'kimse', 'ben', 'sen', 'biri', 'birisi', 'someone', 'king', 'queen', 'kral', 'kralice', 'bro', 'kanka', 'asdf', 'qwerty', 'lol', 'lolol', 'lmao', 'haha', 'hahaha', 'hehe', 'xoxo', 'uwu', 'owo', 'yo', 'sus', 'idk', 'nope', 'xd', 'hi', 'hello', 'selam', 'merhaba', 'name', 'isim', 'ad', 'adim', 'gizli', 'secret', 'private', 'friend', 'arkadas', 'gamer', 'pro', 'noob', 'bot', 'untidl', 'friendtidl', 'baby', 'bebek', 'sexy', 'boss', 'patron', 'sigma', 'alpha', 'beta', 'god', 'tanri', 'allah', 'jesus', 'satan', 'seytan', 'hitler', 'atam']);
const VOWELS = /[aeiouy]/;

/** 'ok' | 'review' | { bad: why } */
function check(name, learned = new Set()) {
  const words = fold(name).split(/[\s-]+/).filter(Boolean);
  if (!words.length || words.length > 2) return { bad: 'Write just your first name.' };
  for (const w of words) {
    const bare = w.replace(/'/g, '');
    if (bare.length < 2) return { bad: "That doesn't look like a real first name." };
    if (NOT_NAMES.has(bare)) return { bad: "That isn't a first name. Write your real first name." };
    if (/(.)\1\1/.test(bare)) return { bad: "That doesn't look like a real first name." }; // (aaa, lll)
    if (!VOWELS.test(bare)) return { bad: "That doesn't look like a real first name." }; // (keyboard mashing)
    if (/[bcdfghjklmnpqrstvwxz]{4,}/.test(bare)) return { bad: "That doesn't look like a real first name." };
    if (/(qwe|asd|zxc|wer|sdf|xcv|jkl|ghj)/.test(bare) && !KNOWN.has(bare)) return { bad: "That doesn't look like a real first name." };
  }
  return words.every((w) => { const b = w.replace(/'/g, ''); return KNOWN.has(b) || learned.has(b) || nameLike(b); }) ? 'ok' : 'review';
}
/** not on the list, but shaped like a first name (most real names are): 3-12 letters, vowels and consonants mixed as in
 * names, no three vowels in a row ("…eue"), not more than three consonants in a row. Anything else waits for staff */
function nameLike(w) {
  if (w.length < 3 || w.length > 12) return false;
  // (y counts as a consonant here: Rüya, Aleyna, Arya)
  if (/[aeiou]{3}/.test(w)) return false;
  if (/[^aeiou]{4}/.test(w)) return false;
  const v = (w.match(/[aeiou]/g) || []).length / w.length;
  if (v < 0.2 || v > 0.7) return false;
  if (/^(lo|ha|he|hi|xd|ky|uw)/.test(w)) return false; // (lolol, hahaha, hehe)
  if (/(gamer|boy|girl|king|queen|lord|master|official|player|noob|killer|sniper|bot$|tv$|xx|yt$|prens|kral|kanka|baba)/.test(w)) return false; // (nicknames: staff look)
  if (/(.)/.test(w.slice(-2))) return false; // (ends in a doubled letter: "Annn", "Alii")
  if (/[qx]/.test(w) && !/^(max|alex|felix|rex|xena|xavier|quinn|qasim)/.test(w)) return false;
  return true;
}
/** "aYşE" → "Ayşe" (each part starts with a capital) */
const tidy = (name) => name.trim().replace(/\s+/g, ' ').split(/([ -])/).map((p) => (p === ' ' || p === '-' ? p : p.charAt(0).toLocaleUpperCase('tr-TR') + p.slice(1).toLocaleLowerCase('tr-TR'))).join('');

module.exports = { check, fold, tidy };
