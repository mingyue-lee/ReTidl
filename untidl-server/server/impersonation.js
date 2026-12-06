// Nobody but the ReTidl team may look like the ReTidl team: names (display name, username, profile tag, a bot's
// name) that claim to be staff — "MOD", "Admin", "Kurucu", "Yetkili", "ReTidl Destek"… — are refused, and ones that
// slipped in are cleared. Written in any case, with Turkish letters, spaces or symbols between the letters, or with
// numbers for letters (m0d, 4dmin) they still count.
const fold = (s) => String(s || '').toLocaleLowerCase('tr-TR').normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/ı/g, 'i').replace(/[0@4]/g, (c) => ({ 0: 'o', '@': 'a', 4: 'a' })[c]).replace(/1/g, 'i').replace(/3/g, 'e').replace(/5|\$/g, 's').replace(/7/g, 't');
// anywhere in the name (letters only, so "M.O.D" or "a d m i n" count too)
const PARTS = ['moderator', 'moderatör', 'admin', 'yonetici', 'yetkili', 'kurucu', 'founder', 'untidlofficial', 'officialuntidl', 'resmiuntidl', 'untidlekibi', 'staff', 'mee7', 'automod', 'dinasour', 'turtlebot', 'tiketci', 'probot', 'carlbot'];
// starting with it ("ReTidl Destek", "untidll", "untidlbot"); a fan name like "MorluInUntidl" is fine
const STARTS = ['untidl'];
// as a word of its own (so "model", "modern" or "destekçi" are fine)
const WORDS = ['mod', 'mods', 'moderatr', 'ekip', 'destek', 'support', 'sistem', 'system', 'owner', 'yetki', 'admn', 'adm', 'kurcu', 'resmi'];

/** does this name claim to be (or speak for) the ReTidl team? */
function reserved(name) {
  const f = fold(name);
  const letters = f.replace(/[^a-z]/g, '');
  if (PARTS.some((p) => letters.includes(fold(p).replace(/[^a-z]/g, '')))) return true;
  if (STARTS.some((p) => letters.startsWith(p))) return true;
  const words = f.split(/[^a-z]+/).filter(Boolean);
  if (words.some((w) => WORDS.includes(w))) return true;
  // "m o d" with gaps: single letters next to each other joined back
  const joined = f.replace(/\b([a-z])[^a-z]+(?=[a-z]\b)/g, '$1').split(/[^a-z]+/);
  return joined.some((w) => WORDS.includes(w));
}
module.exports = { reserved };
