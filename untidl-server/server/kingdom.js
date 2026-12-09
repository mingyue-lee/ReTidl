// The Queen MingYue's Official Kingdom of ReTidl: a make-believe country's government website inside ReSpace
// (public/js/kingdom.js). It is not a real country: the site says so on every page. Nothing here is real money or
// real papers: a visa, citizenship (with its ReID card) and flights between its cities, paid in ReCoins (Ʀ), a play
// currency every visitor gets for free.
//   D.kingdom = {
//     visas:    { uid: { number, type, purpose, stay, city, at, until } },
//     citizens: { uid: { number, cid, city, at, by, allowanceAt? } }   (cid: the Citizenship ID, typed in to use citizen services)
//     apps:     { id: { id, uid, kind: 'visa'|'citizen', data, note, at, status: 'pending'|'approved'|'rejected', by?, decidedAt?, reason? } }
//               (every visa and citizenship is an application: staff stamp it in the Admin Panel → Kingdom Applications)
//     wallet:   { uid: ReCoins },
//     bookings: { pnr: { pnr, uid, flight, from, to, date, dep, arr, fare, seats, names, total, at, cancelled? } },
//     marriages: { id: { id, a, b, note, at, status: 'proposed'|'pending'|'married'|'ended', number?, marriedAt?, stampedBy?, endedAt? } }
//               (a proposes to b; b says yes; staff stamp it in Kingdom Applications; either one can end it)
//     children: { id: { id, name?, age?, user?, parents: [uid, uid?], number, at, stampedBy } }
//               a make-believe child (name, age) or a ReTidl user (user: their id), adopted with a stamp.
//               A ReTidl user is asked first (apps status 'asked'), says yes, then staff stamp it. They can leave later.
//     homes:    { uid: city id }   (where they live in the kingdom: shown on their ReTidl profile)
//     hidden:   { uid: true }      (they chose not to show their Kingdom status on their profile)
//     photos:   { official key: picture url }  (the Queen's account sets each one once; then it is locked for everyone)
//     school:   { uid: { college, program, number, at } }   (their admission letter: needed for a student visa)
//     jobs:     { uid: { company, job, number, at } }        (their work contract: needed for a work visa)
//     invites:  { uid: { by, at } }   (the Queen invited them: needed for a Royal guest visa)
//     schoolServers: { college id: server id }   (each college's own server, made the first time someone joins it)
//   A tourist visa never leads to citizenship: they need a student, work or royal guest visa for that.
//   }
module.exports = function kingdom({ D, store, fail, str, clips, safety, pub, toUser, changed, notify, schoolServers }) {
  const K = (D.kingdom ||= {});
  for (const k of ['visas', 'citizens', 'wallet', 'bookings', 'photos', 'apps', 'homes', 'hidden', 'marriages', 'children', 'school', 'jobs', 'invites', 'schoolServers']) K[k] ||= {};

  const CITIES = [
    { id: 'RTC', name: 'ReTidl City', x: 492, y: 330, capital: true, region: 'Crown Province', pop: 2400000, emoji: '👑', desc: 'The capital. Home of the Moonlight Palace, the Royal Parliament and the Ministry of Pins.' },
    { id: 'MYH', name: 'MingYue Harbor', x: 300, y: 205, region: 'Moonlit Coast', pop: 910000, emoji: '🌙', desc: 'The Queen’s favourite port, named after her. Famous for its silver lanterns and night markets.' },
    { id: 'JFS', name: 'JiaFei Springs', x: 650, y: 210, region: 'Lilac Highlands', pop: 640000, emoji: '♨️', desc: 'Hot springs, spas and the official JiaFei Products headquarters.' },
    { id: 'CKB', name: 'Cupcakke Bay', x: 760, y: 450, region: 'Sugar Coast', pop: 580000, emoji: '🧁', desc: 'Beaches, bakeries and the loudest festivals in the kingdom.' },
    { id: 'VLP', name: 'Violet Peaks', x: 560, y: 120, region: 'Lilac Highlands', pop: 120000, emoji: '🏔️', desc: 'Snowy purple mountains. The kingdom’s ski resort and observatory.' },
    { id: 'TDP', name: 'Tide Port', x: 215, y: 400, region: 'Moonlit Coast', pop: 450000, emoji: '⚓', desc: 'The kingdom’s biggest cargo port, where the tides were named.' },
    { id: 'PNW', name: 'Pinwood', x: 395, y: 470, region: 'Crown Province', pop: 310000, emoji: '📌', desc: 'A forest town where every tree has a board of ideas pinned to it.' },
    { id: 'CLP', name: 'Clipton', x: 620, y: 360, region: 'Crown Province', pop: 870000, emoji: '🎬', desc: 'Film studios and the Clips Walk of Fame.' },
    { id: 'ELV', name: 'Kindness Valley', x: 405, y: 290, region: 'Crown Province', pop: 260000, emoji: '🎓', desc: 'University town of the Ministry of Education. Be kind to one another.' },
    { id: 'DBC', name: 'Debussy Coast', x: 840, y: 300, region: 'Sugar Coast', pop: 190000, emoji: '🎹', desc: 'Cliffs, piano bars and the Ministry of State’s summer embassy.' },
    { id: 'LLK', name: 'Lilac Lake', x: 545, y: 525, region: 'Sugar Coast', pop: 150000, emoji: '🪻', desc: 'A calm lake surrounded by lilac fields that bloom all year.' },
    { id: 'URI', name: 'UnRead Isles', x: 880, y: 560, region: 'Outer Isles', pop: 42000, emoji: '🏝️', desc: 'Quiet islands for reading everything you left unread.' },
  ];
  const CITY = Object.fromEntries(CITIES.map((c) => [c.id, c]));
  const OFFICIALS = [
    { key: 'queen', name: 'MingYue Li', title: 'Queen of the Motherland', bio: 'Founder and Queen of the Kingdom of ReTidl. Rules from the Moonlight Palace with grace and a purple crown.' },
    { key: 'president', name: 'JiaFei', title: 'President of the Kingdom of ReTidl', bio: 'Leads the government, opens every Parliament session and personally approves all JiaFei Products.' },
    { key: 'vice', name: 'CupcaKKe · Elizabeth Harris', title: 'Vice President of the Kingdom of ReTidl', bio: 'Second in command, keeper of the Sugar Coast and patron of every festival.' },
    { key: 'education', name: 'Ellen Degeneres', title: 'Secretary of Education', bio: 'Runs the schools and universities of Kindness Valley. Motto: “Be kind to one another.”' },
    { key: 'state', name: 'Shannon Debussy', title: 'Secretary of State', bio: 'Handles visas, embassies and the kingdom’s friendships with other (also imaginary) countries.' },
  ];
  const VISA_TYPES = ['tourist', 'student', 'work', 'royal'];
  // the colleges and companies of the kingdom (all make-believe): a student visa needs an admission letter, a work visa a contract
  const COLLEGES = [
    { id: 'RUR', photo: '1772418028359-823f2eb333d4', name: 'Royal University of ReTidl', city: 'RTC', motto: 'Knowledge serves the Crown.', programs: ['Royal Law', 'Kingdom History', 'Pinning Arts'] },
    { id: 'KVU', photo: '1783644581553-eb95ffe8742b', name: 'Kindness Valley University', city: 'ELV', motto: 'Be kind to one another.', programs: ['Kindness Studies', 'Teaching', 'Psychology'] },
    { id: 'JIT', photo: '1763615834709-cd4b196980db', name: 'JiaFei Institute of Technology', city: 'JFS', motto: 'Every product, perfected.', programs: ['Computer Science', 'Product Design', 'Spa Engineering'] },
    { id: 'SCM', photo: '1509782642997-4befdc4b21c9', name: 'Sugar Coast Conservatory of Music', city: 'CKB', motto: 'Loud, sweet and on key.', programs: ['Singing', 'Music Production', 'Dance'] },
    { id: 'CFA', photo: '1612544409025-e1f6a56c1152', name: 'Clipton Film Academy', city: 'CLP', motto: 'Lights, camera, clip.', programs: ['Film Making', 'Acting', 'Video Editing'] },
    { id: 'LSF', photo: '1699570048476-bc4bc0e959f0', name: 'Lilac School of Fashion', city: 'LLK', motto: 'Serve looks, serve the Queen.', programs: ['Fashion Design', 'Makeup Artistry', 'Diva Studies'] },
  ];
  const COMPANIES = [
    { id: 'JFP', photo: '1496247749665-49cf5b1022e9', name: 'JiaFei Products', city: 'JFS', about: 'The kingdom’s most famous products, approved by the President herself.', jobs: ['Product Tester', 'Marketing Manager', 'Factory Worker'] },
    { id: 'RMA', photo: '1436491865332-7a61a109cc05', name: 'Royal Moon Airlines', city: 'RTC', about: 'The official airline of the Kingdom of ReTidl.', jobs: ['Pilot', 'Flight Attendant', 'Airport Agent'] },
    { id: 'RTB', photo: '1764983255241-3768b4df0c57', name: 'Royal Treasury Bank', city: 'RTC', about: 'Keeps every ReCoin of the kingdom safe.', jobs: ['Bank Teller', 'Accountant', 'ReCoin Counter'] },
    { id: 'SCR', photo: '1598488035139-bdbb2231ce04', name: 'Sugar Coast Records', city: 'CKB', about: 'The record label behind every festival hit.', jobs: ['Singer', 'Sound Engineer', 'Music Producer'] },
    { id: 'CLS', photo: '1782889187454-a568fe1f20e2', name: 'Clipton Studios', city: 'CLP', about: 'Films, series and the Clips Walk of Fame.', jobs: ['Video Editor', 'Actor', 'Camera Operator'] },
    { id: 'PWC', photo: '1761864293839-95dcd7d2a6b3', name: 'Pinwood Pin Company', city: 'PNW', about: 'Every beautiful pin of the kingdom starts here.', jobs: ['Pin Curator', 'Board Designer', 'Delivery Driver'] },
  ];
  // (photo: a real photo on Unsplash, free to use: https://images.unsplash.com/photo-<photo>)
  const photoUrl = (p, w, h) => `https://images.unsplash.com/photo-${p}?w=${w}&h=${h}&fit=crop&auto=format&q=70`;
  /** the college's server: made the first time someone joins the college, owned by the Queen's account */
  const queenId = () => Object.keys(D.users).find((id) => safety.isFounder?.(id));
  function schoolServer(c) {
    if (!schoolServers) return null;
    const have = K.schoolServers[c.id];
    if (have && schoolServers.exists(have)) return have;
    const owner = queenId();
    if (!owner) return null;
    K.schoolServers[c.id] = schoolServers.make({ name: c.name, icon: photoUrl(c.photo, 256, 256), description: c.motto, ownerId: owner,
      welcome: `Welcome to ${c.name}! 🎓 This is the server for every student of the college. Say hi in #general, ask for help in #homework and study together in the Study Hall. ${c.motto}` });
    store.save();
    return K.schoolServers[c.id];
  }
  const COLLEGE = Object.fromEntries(COLLEGES.map((c) => [c.id, c])), COMPANY = Object.fromEntries(COMPANIES.map((c) => [c.id, c]));
  const STAYS = [7, 30, 90, 365];
  const QUIZ = [
    { q: 'Who is the Queen of the Motherland?', a: ['JiaFei', 'MingYue Li', 'Ellen Degeneres'], right: 1 },
    { q: 'What is the capital of the kingdom?', a: ['Clipton', 'Tide Port', 'ReTidl City'], right: 2 },
    { q: 'Who is the President of the Kingdom of ReTidl?', a: ['JiaFei', 'Shannon Debussy', 'CupcaKKe'], right: 0 },
    // the Royal March (the national anthem, on the Government page)
    { q: 'In the Royal March, whom do our voices shake?', a: ['The mountains', 'The homophobes', 'The palace walls'], right: 1 },
    { q: 'In the land of divas, what never disconnects?', a: ['The phone lines', 'The royal post', 'The Wi-Fi'], right: 2 },
    { q: 'In the Royal March, what will the Queen bless us with?', a: ['Her horn', 'Her crown', 'Free ReCoins'], right: 0 },
    { q: 'What happens to those who cross the crown, says the Royal March?', a: ['They lose their visa', 'They face the royal jail', 'They sing the march twice'], right: 1 },
  ];
  const START_COINS = 2500, CITIZEN_GRANT = 2500, ALLOWANCE = 300, ALLOWANCE_EVERY = 7 * 864e5, CITIZEN_OFF = 0.2, NOTE_MIN = 30;

  const staff = (uid) => !!(safety.isFounder?.(uid) || safety.can?.(uid, 'ban'));
  const wallet = (uid) => (K.wallet[uid] ??= START_COINS);
  const pad = (n, l) => String(n).padStart(l, '0');
  /** a number from a text, the same every time (for flight schedules and seat maps) */
  function seeded(seed) {
    let h = 2166136261;
    for (const c of String(seed)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1e6) / 1e6; };
  }
  const km = (a, b) => Math.round(Math.hypot(a.x - b.x, a.y - b.y) * 1.6);
  const today = () => new Date().toISOString().slice(0, 10);
  function dayOk(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return false;
    const d = Date.parse(date + 'T00:00:00Z'), t = Date.parse(today() + 'T00:00:00Z');
    return d >= t && d <= t + 330 * 864e5;
  }

  // ---------------------------------------------------------------- flights (Royal Moon Airlines)
  const PLANES = ['Airbus A320neo “Lilac”', 'Boeing 737 “Moonbeam”', 'Crown Dash 8', 'Airbus A321 “Purple Reign”'];
  function flightsOn(from, to, date) {
    const a = CITY[from], b = CITY[to];
    if (!a || !b || a === b || !dayOk(date)) return [];
    const r = seeded(from + to + date), base = seeded(from + to);
    const d = km(a, b), mins = Math.round(40 + d / 11);
    const n = 3 + Math.floor(r() * 3), num = 100 + Math.floor(base() * 400) * 2;
    const out = [];
    for (let i = 0; i < n; i++) {
      const dep = 6 * 60 + Math.round(((i + r() * 0.8) / n) * 16 * 60 / 5) * 5;
      const basic = Math.round(29 + d * 0.22 + r() * 45);
      out.push({ id: `${from}${to}${date.replace(/-/g, '')}${i}`, code: `RM ${num + i * 2}`, from, to, date, dep, arr: dep + mins, mins, km: d,
        plane: PLANES[Math.floor(r() * PLANES.length)], fares: { basic, classic: Math.round(basic * 1.45), royal: Math.round(basic * 3.2) } });
    }
    return out.sort((x, y) => x.dep - y.dep);
  }
  function flightById(id) {
    const m = /^([A-Z]{3})([A-Z]{3})(\d{4})(\d{2})(\d{2})(\d)$/.exec(String(id || ''));
    if (!m) return null;
    return flightsOn(m[1], m[2], `${m[3]}-${m[4]}-${m[5]}`).find((f) => f.id === id) || null;
  }
  // seats: rows 1-4 Royal (A C D F), 5-30 Economy (A-F); some are taken already (the same for everyone)
  const ROYAL_ROWS = 4, ROWS = 30;
  const seatOk = (s, fare) => {
    const m = /^(\d{1,2})([A-F])$/.exec(String(s || ''));
    if (!m) return false;
    const row = +m[1];
    if (row < 1 || row > ROWS) return false;
    return fare === 'royal' ? row <= ROYAL_ROWS && 'ACDF'.includes(m[2]) : row > ROYAL_ROWS;
  };
  function taken(f) {
    const r = seeded('seats' + f.id), out = new Set();
    for (let row = 1; row <= ROWS; row++) for (const L of 'ABCDEF') {
      if (row <= ROYAL_ROWS && !'ACDF'.includes(L)) continue;
      if (r() < (row <= ROYAL_ROWS ? 0.3 : 0.42)) out.add(row + L);
    }
    for (const b of Object.values(K.bookings)) if (b.flight === f.id && !b.cancelled) for (const s of b.seats) out.add(s);
    return out;
  }
  const newPnr = () => { let p; do p = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join(''); while (K.bookings[p]); return p; };

  const newCid = () => { let c; do c = 'RC-' + pad(Math.floor(Math.random() * 1e4), 4) + '-' + pad(Math.floor(Math.random() * 1e4), 4); while (Object.values(K.citizens).some((x) => x.cid === c)); return c; };
  const citizen = (uid) => { const c = K.citizens[uid]; if (c && !c.cid) { c.cid = newCid(); store.save(); } return c || null; };
  /** citizen services need the Citizenship ID typed in, the way a real government site asks for your ID number */
  const cidOk = (uid, typed) => { const c = citizen(uid); return !!c && String(typed || '').trim().toUpperCase().replace(/\s+/g, '') === c.cid; };
  const appsOf = (uid) => Object.values(K.apps).filter((a) => a.uid === uid).sort((a, b) => b.at - a.at);
  const lastApp = (uid, kind) => appsOf(uid).find((a) => a.kind === kind) || null;
  const pubApp = (a) => a && { id: a.id, kind: a.kind, status: a.status, at: a.at, note: a.note, data: a.data, reason: a.reason || '', decidedAt: a.decidedAt || null, by: a.by ? (D.users[a.by]?.username || '') : '' };
  const newApp = (uid, kind, data, note) => {
    if (lastApp(uid, kind)?.status === 'pending') fail('Your application is already waiting for the royal stamp.');
    const id = ({ visa: 'VA-', citizen: 'CA-', adoption: 'AA-' }[kind] || 'XA-') + pad(Object.keys(K.apps).length + 1, 6);
    K.apps[id] = { id, uid, kind, data, note, at: Date.now(), status: 'pending' };
    store.save();
    return K.apps[id];
  };
  const noteOf = (d) => {
    const note = str(d?.note, 1000).trim();
    if (note.length < NOTE_MIN) fail('Write your note to the Crown (at least {n} characters).'.replace('{n}', NOTE_MIN));
    return note;
  };
  const MAX_CHILDREN = 8;
  const byName = (name) => { const n = String(name || '').trim().replace(/^@/, '').toLowerCase(); return Object.values(D.users).find((u) => !u.deleted && u.username?.toLowerCase() === n) || null; };
  /** their marriage that is still going: proposed, waiting for the stamp, or married */
  const marriageOf = (uid) => Object.values(K.marriages).find((m) => (m.a === uid || m.b === uid) && m.status !== 'ended' && m.status !== 'refused') || null;
  const spouse = (uid) => { const m = marriageOf(uid); return m?.status === 'married' ? (m.a === uid ? m.b : m.a) : null; };
  const pubMarriage = (m, uid) => m && { id: m.id, status: m.status, note: m.note, at: m.at, number: m.number || null, marriedAt: m.marriedAt || null, stampedBy: m.stampedBy || '',
    mine: m.a === uid, partner: pub(m.a === uid ? m.b : m.a), a: pub(m.a), b: pub(m.b), city: m.city || 'RTC' };
  const pubChild = (c) => ({ id: c.id, name: c.user ? (D.users[c.user]?.displayName || D.users[c.user]?.username || '?') : c.name, age: c.age ?? null, number: c.number, at: c.at, stampedBy: c.stampedBy || '',
    user: c.user ? pub(c.user) : null, parents: c.parents.map((p) => pub(p)) });
  const childrenOf = (uid) => Object.values(K.children).filter((c) => c.parents.includes(uid) && (!c.user || D.users[c.user])).sort((a, b) => a.at - b.at);
  /** the parents of a ReTidl user who was adopted (or none) */
  const adoptionOf = (uid) => Object.values(K.children).find((c) => c.user === uid) || null;
  const parentsOf = (uid) => (adoptionOf(uid)?.parents || []).filter((p) => D.users[p]);
  /** is a anywhere above b in the family, however many generations up */
  const ancestorOf = (a, b) => {
    const seen = new Set(), todo = [b];
    while (todo.length) {
      for (const p of parentsOf(todo.pop())) {
        if (p === a) return true;
        if (!seen.has(p)) { seen.add(p); todo.push(p); }
      }
    }
    return false;
  };
  const tell = (to, kind, from = null) => { try { notify?.add(to, kind, from); } catch { /* */ } };
  const lite = (id) => (D.users[id] ? { id, username: D.users[id].username, displayName: D.users[id].displayName || null } : null);
  const mine = (uid) => ({
    marriage: pubMarriage(marriageOf(uid), uid),
    proposals: Object.values(K.marriages).filter((m) => m.b === uid && m.status === 'proposed').map((m) => pubMarriage(m, uid)),
    children: childrenOf(uid).map(pubChild),
    adoption: pubApp(appsOf(uid).find((a) => a.kind === 'adoption' && a.status !== 'asked' && a.status !== 'declined') || null),
    asking: pubApp(appsOf(uid).find((a) => a.kind === 'adoption' && a.status === 'asked') || null),
    adoptAsks: Object.values(K.apps).filter((a) => a.kind === 'adoption' && a.status === 'asked' && a.data.user === uid).map((a) => ({ ...pubApp(a), from: pub(a.uid), parents: a.data.parents.map((p) => pub(p)) })),
    parents: parentsOf(uid).map((p) => pub(p)), adoptedAs: adoptionOf(uid) ? pubChild(adoptionOf(uid)) : null,
    visa: K.visas[uid] || null,
    school: K.school[uid] ? { ...K.school[uid], serverId: K.schoolServers[K.school[uid].college] || null } : null, job: K.jobs[uid] || null, invite: K.invites[uid] ? { by: pub(K.invites[uid].by), at: K.invites[uid].at } : null,
    citizen: citizen(uid),
    apps: { visa: pubApp(lastApp(uid, 'visa')), citizen: pubApp(lastApp(uid, 'citizen')) },
    home: K.homes[uid] || K.citizens[uid]?.city || K.visas[uid]?.city || null, showOnProfile: !K.hidden[uid],
    allowance: { amount: ALLOWANCE, next: K.citizens[uid]?.allowanceAt ? K.citizens[uid].allowanceAt + ALLOWANCE_EVERY : 0 },
    coins: wallet(uid),
    trips: Object.values(K.bookings).filter((b) => b.uid === uid).sort((a, b) => (a.date + pad(a.dep, 4)).localeCompare(b.date + pad(b.dep, 4))),
  });

  function attach(socket, on, uid) {
    on('kd:state', () => ({
      cities: CITIES, quiz: QUIZ.map(({ q, a }) => ({ q, a })), visaTypes: VISA_TYPES, stays: STAYS,
      officials: OFFICIALS.map((o) => ({ ...o, photo: K.photos[o.key] || null })),
      stats: { citizens: Object.keys(K.citizens).length, visas: Object.keys(K.visas).length, flights: Object.values(K.bookings).filter((b) => !b.cancelled).length },
      colleges: COLLEGES, companies: COMPANIES,
      invited: safety.isFounder?.(uid) ? Object.entries(K.invites).filter(([id]) => D.users[id]).map(([id, x]) => ({ user: pub(id), at: x.at })) : [],
      canEdit: !!safety.isFounder?.(uid), me: mine(uid),
    }));
    on('kd:visa', (d) => {
      if (K.citizens[uid]) fail('You are already a citizen. Citizens don’t need a visa.');
      const type = VISA_TYPES.includes(d?.type) ? d.type : fail('Choose a visa type.');
      const stay = STAYS.includes(Number(d.stay)) ? Number(d.stay) : fail('Choose how long you will stay.');
      const city = CITY[d.city] ? d.city : fail('Choose the city you will arrive in.');
      const purpose = str(d.purpose, 300);
      if (purpose.length < 5) fail('Tell us why you are visiting (at least a few words).');
      if (!d.honest) fail('Please confirm that your answers are true.');
      // a student visa needs an admission letter, a work visa a contract, a royal guest visa the Queen's invitation
      const extra = {};
      if (type === 'student') { const x = K.school[uid] || fail('Apply to a college first. A student visa needs an admission letter.'); Object.assign(extra, { place: COLLEGE[x.college]?.name || '', role: x.program }); }
      if (type === 'work') { const x = K.jobs[uid] || fail('Get a job at a company first. A work visa needs a work contract.'); Object.assign(extra, { place: COMPANY[x.company]?.name || '', role: x.job }); }
      if (type === 'royal' && !K.invites[uid]) fail('The Royal guest visa is given only by invitation of the Queen.');
      newApp(uid, 'visa', { type, purpose, stay, city, ...extra }, noteOf(d));
      return { me: mine(uid) };
    });
    on('kd:citizen', (d) => {
      if (K.citizens[uid]) fail('You are already a citizen of the Kingdom of ReTidl.');
      if (!K.visas[uid]) fail('You need a visa before you can apply for citizenship.');
      if (K.visas[uid].type === 'tourist') fail('A tourist visa can’t lead to citizenship. Get a student, work or royal guest visa first.');
      const note = noteOf(d);
      const city = CITY[d?.city] ? d.city : fail('Choose your home city.');
      if (!d.oath) fail('You have to take the Oath of Loyalty.');
      const answers = Array.isArray(d.answers) ? d.answers : [];
      const wrong = QUIZ.filter((q, i) => Number(answers[i]) !== q.right).length;
      if (wrong) fail(wrong === 1 ? 'One answer in the citizenship test is wrong. Read the Government page and try again.' : 'Some answers in the citizenship test are wrong. Read the Government page and try again.');
      newApp(uid, 'citizen', { city }, note);
      return { me: mine(uid) };
    });
    // colleges: apply with a letter, and the admissions office answers with an admission letter
    on('kd:enroll', (d) => {
      if (K.school[uid]) fail('You already study at a college. Leave it first.');
      const c = COLLEGE[d?.college] || fail('Choose a college.');
      const program = c.programs.includes(d.program) ? d.program : fail('Choose what you want to study.');
      if (str(d.letter, 1000).trim().length < NOTE_MIN) fail('Write your letter (at least {n} characters).'.replace('{n}', NOTE_MIN));
      K.school[uid] = { college: c.id, program, number: 'ST-' + c.id + '-' + pad(Object.keys(K.school).length + 1, 5), at: Date.now() };
      store.save();
      const sid = schoolServer(c);
      if (sid) schoolServers.join(sid, uid);
      return { me: mine(uid), serverId: sid };
    });
    on('kd:leaveSchool', () => {
      if (!K.school[uid]) fail('You don’t study at a college.');
      if (!K.citizens[uid] && (K.visas[uid]?.type === 'student' || (lastApp(uid, 'visa')?.status === 'pending' && lastApp(uid, 'visa').data.type === 'student'))) fail('Your student visa depends on this college. You can leave it once you are a citizen or have another visa.');
      const sid = K.schoolServers[K.school[uid].college];
      delete K.school[uid];
      store.save();
      if (sid) schoolServers?.leave(sid, uid);
      return { me: mine(uid) };
    });
    // companies: apply with a cover letter, and the company answers with a work contract
    on('kd:hire', (d) => {
      if (K.jobs[uid]) fail('You already work at a company. Quit first.');
      const c = COMPANY[d?.company] || fail('Choose a company.');
      const job = c.jobs.includes(d.job) ? d.job : fail('Choose a job.');
      if (str(d.letter, 1000).trim().length < NOTE_MIN) fail('Write your letter (at least {n} characters).'.replace('{n}', NOTE_MIN));
      K.jobs[uid] = { company: c.id, job, number: 'WC-' + c.id + '-' + pad(Object.keys(K.jobs).length + 1, 5), at: Date.now() };
      store.save();
      return { me: mine(uid) };
    });
    on('kd:quitJob', () => {
      if (!K.jobs[uid]) fail('You don’t work at a company.');
      if (!K.citizens[uid] && (K.visas[uid]?.type === 'work' || (lastApp(uid, 'visa')?.status === 'pending' && lastApp(uid, 'visa').data.type === 'work'))) fail('Your work visa depends on this job. You can quit once you are a citizen or have another visa.');
      delete K.jobs[uid];
      store.save();
      return { me: mine(uid) };
    });
    // only the Queen's account invites someone for a Royal guest visa
    on('kd:invite', (d) => {
      if (!safety.isFounder?.(uid)) fail('Only the Queen can give royal invitations.');
      const u = byName(d?.username) || fail('Nobody has that username.');
      if (u.bot) fail('Bots can’t be invited.');
      if (K.citizens[u.id]) fail('They are already a citizen.');
      if (K.invites[u.id]) fail('They are already invited.');
      K.invites[u.id] = { by: uid, at: Date.now() };
      store.save();
      if (u.id !== uid) tell(u.id, 'kd_invite', uid);
      changed?.(u.id);
      return { invited: Object.entries(K.invites).filter(([id]) => D.users[id]).map(([id, x]) => ({ user: pub(id), at: x.at })) };
    });
    on('kd:uninvite', (d) => {
      if (!safety.isFounder?.(uid)) fail('Only the Queen can give royal invitations.');
      delete K.invites[String(d?.id || '')];
      store.save();
      return { invited: Object.entries(K.invites).filter(([id]) => D.users[id]).map(([id, x]) => ({ user: pub(id), at: x.at })) };
    });
    on('kd:home', (d) => {
      const c = K.citizens[uid], v = K.visas[uid];
      if (!c && !v) fail('Only citizens and visa holders live in the kingdom.');
      const city = CITY[d?.city] ? d.city : fail('Choose a city.');
      K.homes[uid] = city;
      if (c) c.city = city; // (the address on the ReID moves too)
      if (d.show === false) K.hidden[uid] = true; else delete K.hidden[uid];
      store.save();
      changed?.(uid);
      return { me: mine(uid) };
    });
    // ---- marriage: propose, answer, end
    on('kd:propose', (d) => {
      if (!K.citizens[uid]) fail('Only citizens can marry in the Kingdom of ReTidl.');
      if (marriageOf(uid)) fail('You are already engaged or married.');
      const u = byName(d?.username) || fail('Nobody on ReTidl has that username.');
      if (u.id === uid) fail('You cannot marry yourself.');
      if (!K.citizens[u.id]) fail('They have to be a citizen of the Kingdom of ReTidl too.');
      if (marriageOf(u.id)) fail('They are already engaged or married.');
      const note = noteOf(d);
      const city = CITY[d?.city] ? d.city : 'RTC';
      const id = 'MR-' + pad(Object.keys(K.marriages).length + 1, 6);
      K.marriages[id] = { id, a: uid, b: u.id, note, city, at: Date.now(), status: 'proposed' };
      store.save();
      toUser?.(u.id, 'kd:update', { kind: 'proposal', status: 'proposed', from: D.users[uid]?.username || '' });
      tell(u.id, 'kd_propose', uid);
      return { me: mine(uid) };
    });
    on('kd:answer', (d) => {
      const m = K.marriages[String(d?.id || '')];
      if (!m || m.b !== uid || m.status !== 'proposed') fail('That proposal was not found.');
      if (!d.yes) { m.status = 'refused'; store.save(); toUser?.(m.a, 'kd:update', { kind: 'proposal', status: 'declined' }); tell(m.a, 'kd_no', uid); return { me: mine(uid) }; }
      if (Object.values(K.marriages).some((x) => x !== m && (x.a === uid || x.b === uid) && ['pending', 'married'].includes(x.status))) fail('You are already engaged or married.');
      for (const x of Object.values(K.marriages)) if (x !== m && x.status === 'proposed' && [x.a, x.b].some((p) => p === m.a || p === m.b)) x.status = 'refused';
      m.status = 'pending';
      const app = 'MA-' + pad(Object.keys(K.apps).length + 1, 6);
      K.apps[app] = { id: app, uid: m.a, kind: 'marriage', data: { marriage: m.id, with: m.b, city: m.city }, note: m.note, at: Date.now(), status: 'pending' };
      store.save();
      toUser?.(m.a, 'kd:update', { kind: 'proposal', status: 'accepted' });
      tell(m.a, 'kd_yes', uid);
      return { me: mine(uid) };
    });
    on('kd:unpropose', () => {
      const m = marriageOf(uid);
      if (!m || m.status !== 'proposed' || m.a !== uid) fail('That proposal was not found.');
      delete K.marriages[m.id];
      store.save();
      return { me: mine(uid) };
    });
    on('kd:divorce', () => {
      const m = marriageOf(uid);
      if (!m || m.status !== 'married') fail('You are not married.');
      m.status = 'ended';
      m.endedAt = Date.now();
      store.save();
      const other = m.a === uid ? m.b : m.a;
      changed?.(uid); changed?.(other);
      toUser?.(other, 'kd:update', { kind: 'marriage', status: 'ended' });
      tell(other, 'kd_divorce', uid);
      return { me: mine(uid) };
    });
    // ---- adoption: a make-believe child, with a note, for the royal stamp
    on('kd:adopt', (d) => {
      if (!K.citizens[uid]) fail('Only citizens can adopt in the Kingdom of ReTidl.');
      if (appsOf(uid).some((a) => a.kind === 'adoption' && (a.status === 'pending' || a.status === 'asked'))) fail('Your application is already waiting for the royal stamp.');
      if (d?.username != null) {
        const u = byName(d.username) || fail('Nobody on ReTidl has that username.');
        if (u.id === uid) fail('You cannot adopt yourself.');
        if (u.bot) fail('You cannot adopt a bot.');
        const sp = spouse(uid);
        if (u.id === sp) fail('You cannot adopt the person you are married to.');
        if (adoptionOf(u.id)) fail('They already have parents in the Kingdom of ReTidl.');
        if (ancestorOf(u.id, uid) || (sp && ancestorOf(u.id, sp))) fail('They are already in your family, above you.');
        if (childrenOf(uid).length >= MAX_CHILDREN) fail('A family can adopt up to 8 children.');
        const note = noteOf(d);
        const a = newApp(uid, 'adoption', { user: u.id, username: u.username, parents: sp ? [uid, sp] : [uid] }, note);
        a.status = 'asked';
        store.save();
        toUser?.(u.id, 'kd:update', { kind: 'adoptask', status: 'asked', from: D.users[uid]?.username || '' });
        tell(u.id, 'kd_adopt_ask', uid);
        return { me: mine(uid) };
      }
      const name = str(d?.name, 40).trim().replace(/\s+/g, ' ');
      if (name.length < 2) fail('Write the child’s name.');
      const age = Math.round(Number(d?.age));
      if (!(age >= 0 && age <= 17)) fail('Choose the child’s age.');
      if (childrenOf(uid).length >= MAX_CHILDREN) fail('A family can adopt up to 8 children.');
      const note = noteOf(d);
      const sp = spouse(uid);
      newApp(uid, 'adoption', { name, age, parents: sp ? [uid, sp] : [uid] }, note);
      return { me: mine(uid) };
    });
    on('kd:adoptAnswer', (d) => {
      const a = K.apps[String(d?.id || '')];
      if (!a || a.kind !== 'adoption' || a.status !== 'asked' || a.data.user !== uid) fail('That request was not found.');
      if (!d.yes) { a.status = 'declined'; store.save(); tell(a.uid, 'kd_adopt_no', uid); return { me: mine(uid) }; }
      if (adoptionOf(uid)) fail('You already have parents in the Kingdom of ReTidl.');
      a.status = 'pending';
      a.at = Date.now();
      for (const x of Object.values(K.apps)) if (x !== a && x.kind === 'adoption' && x.status === 'asked' && x.data.user === uid) x.status = 'declined';
      store.save();
      toUser?.(a.uid, 'kd:update', { kind: 'adoptask', status: 'accepted' });
      tell(a.uid, 'kd_adopt_yes', uid);
      return { me: mine(uid) };
    });
    // an adopted ReTidl user can always leave their family
    on('kd:leaveFamily', () => {
      const c = adoptionOf(uid) || fail('You were not adopted.');
      delete K.children[c.id];
      store.save();
      for (const p of c.parents) { tell(p, 'kd_left', uid); changed?.(p); }
      changed?.(uid);
      return { me: mine(uid) };
    });
    // the family tree of anyone (unless they keep it private): every generation up and down, as far as it goes
    on('kd:tree', (d) => {
      const id = d?.id && D.users[d.id] && !D.users[d.id].deleted ? d.id : uid;
      if (id !== uid && K.hidden[id]) fail('They keep their family private.');
      // a family can't loop (adoption refuses it), but `seen` makes sure, and `room` keeps a huge tree from freezing the app
      const seen = new Set([id]);
      let room = 300, cut = false;
      const take = (who) => { if (seen.has(who)) return false; if (room <= 0) { cut = true; return false; } seen.add(who); room--; return true; };
      const up = (who) => ({ user: pub(who), parents: parentsOf(who).filter(take).map(up) });
      const down = (c) => {
        if (c.user && !take(c.user)) return null;
        const sp = c.user ? spouse(c.user) : null;
        const { parents, stampedBy, ...card } = pubChild(c);
        return { ...card, spouse: sp ? pub(sp) : null, kids: c.user ? childrenOf(c.user).map(down).filter(Boolean) : [] };
      };
      const ps = parentsOf(id).filter(take);
      const sib = new Map();
      for (const p of ps) for (const c of childrenOf(p)) if (c.user !== id) sib.set(c.id, pubChild(c));
      const sp = spouse(id);
      if (sp) seen.add(sp);
      return { tree: {
        me: pub(id), spouse: sp ? pub(sp) : null, citizen: !!K.citizens[id],
        parents: ps.map(up),
        siblings: [...sib.values()],
        children: childrenOf(id).map(down).filter(Boolean),
        cut,
      } };
    });
    // the marriage register: every married couple, newest first (not people who keep their Kingdom status private)
    on('kd:married', () => {
      const ok = (id) => D.users[id] && !D.users[id].deleted && !K.hidden[id];
      const shared = (m) => Object.values(K.children).filter((c) => c.parents.includes(m.a) && c.parents.includes(m.b) && (!c.user || D.users[c.user])).length;
      const all = Object.values(K.marriages).filter((m) => m.status === 'married' && ok(m.a) && ok(m.b));
      return { couples: all.sort((x, y) => (y.marriedAt || 0) - (x.marriedAt || 0)).slice(0, 500)
        .map((m) => ({ id: m.id, a: pub(m.a), b: pub(m.b), marriedAt: m.marriedAt || m.at, number: m.number || '', city: m.city || 'RTC', kids: shared(m) })),
        total: all.length };
    });
    on('kd:withdraw', (d) => {
      const a = K.apps[String(d?.id || '')];
      if (!a || a.uid !== uid || (a.status !== 'pending' && a.status !== 'asked')) fail('That application was not found.');
      if (a.kind === 'marriage') { const m = K.marriages[a.data.marriage]; if (m) m.status = 'refused'; }
      delete K.apps[a.id];
      store.save();
      return { me: mine(uid) };
    });
    // citizen services: each one asks for the Citizenship ID
    on('kd:allowance', (d) => {
      if (!K.citizens[uid]) fail('Only citizens can do this.');
      if (!cidOk(uid, d?.cid)) fail('That Citizenship ID is not yours. It is on the back of your ReID.');
      const c = K.citizens[uid];
      if (c.allowanceAt && Date.now() < c.allowanceAt + ALLOWANCE_EVERY) fail('You already collected this week’s Royal Allowance.');
      c.allowanceAt = Date.now();
      K.wallet[uid] = wallet(uid) + ALLOWANCE;
      store.save();
      return { amount: ALLOWANCE, me: mine(uid) };
    });
    on('kd:cidcheck', (d) => ({ ok: cidOk(uid, d?.cid) }));
    // the Admin Panel: staff read the notes and stamp (or refuse) each application
    on('kd:apps', () => {
      if (!staff(uid)) fail("You don't have permission to do that.");
      const rows = Object.values(K.apps).filter((a) => a.status !== 'asked' && a.status !== 'declined').sort((a, b) => b.at - a.at).slice(0, 200).map((a) => ({ ...pubApp(a), user: pub(a.uid), visa: K.visas[a.uid] ? K.visas[a.uid].number : null,
        ...(a.kind === 'marriage' ? { partner: pub(a.data.with) } : {}), ...(a.kind === 'adoption' ? { parents: a.data.parents.map((p) => pub(p)), child: a.data.user ? pub(a.data.user) : null } : {}) }));
      return { apps: rows, cities: Object.fromEntries(CITIES.map((c) => [c.id, c.name])) };
    });
    on('kd:decide', (d) => {
      if (!staff(uid)) fail("You don't have permission to do that.");
      const a = K.apps[String(d?.id || '')];
      if (!a || a.status !== 'pending') fail('That application was already answered.');
      a.status = d.ok ? 'approved' : 'rejected';
      a.by = uid;
      a.decidedAt = Date.now();
      if (!d.ok) a.reason = str(d.reason, 300).trim() || 'Your application was not accepted.';
      const who = a.uid;
      if (d.ok && a.kind === 'visa') {
        const old = K.visas[who], x = a.data;
        K.visas[who] = { number: old?.number || 'KRV-' + pad(Object.keys(K.visas).length + 1, 6), type: x.type, purpose: x.purpose, stay: x.stay, city: x.city, at: Date.now(), until: Date.now() + x.stay * 864e5, stampedBy: D.users[uid]?.username || '', ...(x.place ? { place: x.place, role: x.role } : {}) };
        if (x.type === 'royal') delete K.invites[who];
      }
      if (d.ok && a.kind === 'citizen') {
        if (K.citizens[who]) fail('They are already a citizen.');
        K.citizens[who] = { number: 'RT' + pad(100000000 + Object.keys(K.citizens).length * 7919 + Math.floor(Math.random() * 7000), 9), cid: newCid(), city: a.data.city, at: Date.now(), stampedBy: D.users[uid]?.username || '' };
        K.wallet[who] = wallet(who) + CITIZEN_GRANT;
      }
      if (a.kind === 'marriage') {
        const m = K.marriages[a.data.marriage];
        if (m && d.ok) { m.status = 'married'; m.marriedAt = Date.now(); m.number = 'RM-' + pad(Object.values(K.marriages).filter((x) => x.number).length + 1, 6); m.stampedBy = D.users[uid]?.username || ''; }
        if (m && !d.ok) m.status = 'refused';
        if (m) { changed?.(m.b); toUser?.(m.b, 'kd:update', { kind: 'marriage', status: a.status }); }
      }
      if (a.kind === 'adoption' && d.ok) {
        if (childrenOf(who).length >= MAX_CHILDREN) { a.status = 'pending'; fail('A family can adopt up to 8 children.'); }
        if (a.data.user && (adoptionOf(a.data.user) || !D.users[a.data.user])) { a.status = 'pending'; fail('They already have parents in the Kingdom of ReTidl.'); }
        const id = 'RA-' + pad(Object.keys(K.children).length + 1, 6);
        const parents = a.data.parents.filter((p) => K.citizens[p]);
        K.children[id] = { id, ...(a.data.user ? { user: a.data.user } : { name: a.data.name, age: a.data.age }), parents: parents.length ? parents : [who], number: id, at: Date.now(), stampedBy: D.users[uid]?.username || '' };
        for (const p of K.children[id].parents) if (p !== who) { changed?.(p); toUser?.(p, 'kd:update', { kind: 'adoption', status: 'approved' }); }
        if (a.data.user) {
          changed?.(a.data.user);
          toUser?.(a.data.user, 'kd:update', { kind: 'adopted', status: 'approved' });
          for (const p of K.children[id].parents) { tell(a.data.user, 'kd_parent', p); tell(p, 'kd_child', a.data.user); }
        } else for (const p of K.children[id].parents) tell(p, 'kd_adoption_ok');
      }
      if (!d.ok) tell(who, 'kd_' + a.kind + '_no');
      if (d.ok && (a.kind === 'visa' || a.kind === 'citizen')) tell(who, 'kd_' + a.kind + '_ok');
      if (d.ok && a.kind === 'marriage') { const m = K.marriages[a.data.marriage]; if (m) { tell(m.a, 'kd_married', m.b); tell(m.b, 'kd_married', m.a); } }
      store.save();
      safety.log?.(uid, d.ok ? 'kingdom_approve' : 'kingdom_reject', 'user', who, a.id + (a.reason ? ' · ' + a.reason : ''));
      changed?.(who);
      toUser?.(who, 'kd:update', { kind: a.kind, status: a.status, grant: d.ok && a.kind === 'citizen' ? CITIZEN_GRANT : 0 });
      return { ok: true };
    });
    on('kd:official', (d) => {
      // only the Queen's account (the founder) sets an official's photo, once: after that it is saved for everyone and locked
      if (!safety.isFounder?.(uid)) fail('Only the Queen can add the official photos.');
      const o = OFFICIALS.find((x) => x.key === d?.key) || fail('Official not found.');
      if (K.photos[o.key]) fail('This official photo is final and cannot be changed.');
      const url = String(d.photo || '');
      if (!clips.ownsPhoto(url, uid)) fail('Choose a picture first.');
      clips.takePhoto(url);
      K.photos[o.key] = url;
      store.save();
      return { photo: K.photos[o.key] || null };
    });
    on('kd:flights', (d) => {
      if (!CITY[d?.from] || !CITY[d?.to]) fail('Choose where you fly from and to.');
      if (d.from === d.to) fail('Choose two different cities.');
      if (!dayOk(d.date)) fail('Choose a date between today and 11 months from now.');
      const now = new Date(), mins = now.getUTCHours() * 60 + now.getUTCMinutes() + 180; // (the kingdom's clock: UTC+3)
      return { flights: flightsOn(d.from, d.to, d.date).map((f) => ({ ...f, gone: d.date === today() && f.dep < mins + 30, left: ROYAL_ROWS * 4 + (ROWS - ROYAL_ROWS) * 6 - taken(f).size })) };
    });
    on('kd:seats', (d) => {
      const f = flightById(d?.flight) || fail('That flight was not found.');
      return { taken: [...taken(f)], rows: ROWS, royalRows: ROYAL_ROWS };
    });
    on('kd:book', (d) => {
      const f = flightById(d?.flight) || fail('That flight was not found.');
      if (!K.visas[uid] && !K.citizens[uid]) fail('You need a visa or citizenship (ReID) to fly in the Kingdom of ReTidl.');
      if (K.visas[uid] && !K.citizens[uid] && K.visas[uid].until < Date.parse(f.date)) fail('Your visa ends before this flight. Apply for a new one first.');
      const fare = ['basic', 'classic', 'royal'].includes(d.fare) ? d.fare : fail('Choose a fare.');
      const names = (Array.isArray(d.names) ? d.names : []).slice(0, 4).map((n) => str(n, 60).replace(/\s+/g, ' '));
      if (!names.length || names.some((n) => n.length < 2)) fail('Write the name of every passenger.');
      const seats = (Array.isArray(d.seats) ? d.seats : []).map(String);
      if (seats.length !== names.length || new Set(seats).size !== seats.length || !seats.every((s) => seatOk(s, fare))) fail('Choose one seat for every passenger.');
      const busy = taken(f);
      if (seats.some((s) => busy.has(s))) fail('One of those seats was just taken. Choose another one.');
      const bags = Math.max(0, Math.min(names.length * 2, Math.round(Number(d.bags) || 0)));
      let total = f.fares[fare] * names.length + bags * 25 + names.length * 9; // (+ Ʀ25 a checked bag, + Ʀ9 royal airport tax each)
      if (d.cid) { if (!cidOk(uid, d.cid)) fail('That Citizenship ID is not yours. It is on the back of your ReID.'); total = Math.round(total * (1 - CITIZEN_OFF)); }
      if (wallet(uid) < total) fail('Not enough ReCoins in your Royal Treasury account.');
      K.wallet[uid] -= total;
      const pnr = newPnr();
      K.bookings[pnr] = { pnr, uid, flight: f.id, code: f.code, from: f.from, to: f.to, date: f.date, dep: f.dep, arr: f.arr, plane: f.plane, fare, seats, names, bags, total, at: Date.now(),
        citizenFare: !!d.cid, gate: String.fromCharCode(65 + Math.floor(seeded('gate' + f.id)() * 4)) + (1 + Math.floor(seeded('g2' + f.id)() * 24)) };
      store.save();
      return { booking: K.bookings[pnr], me: mine(uid) };
    });
    on('kd:cancel', (d) => {
      const b = K.bookings[String(d?.pnr || '')];
      if (!b || b.uid !== uid) fail('Booking not found.');
      if (b.cancelled) fail('This booking is already cancelled.');
      b.cancelled = Date.now();
      const back = b.fare === 'basic' ? Math.round(b.total * 0.5) : b.total;
      K.wallet[uid] = wallet(uid) + back;
      store.save();
      return { refund: back, me: mine(uid) };
    });
  }
  /** what their ReTidl profile shows: citizen or visa holder, and where they live */
  function profile(id) {
    if (K.hidden[id]) return null;
    const c = K.citizens[id], v = K.visas[id];
    const sp = spouse(id), kids = childrenOf(id), ps = parentsOf(id);
    const fam = { ...(sp && D.users[sp] ? { spouse: lite(sp) } : {}), ...(kids.length ? { children: kids.map((k) => (k.user ? lite(k.user) : { name: k.name })).filter(Boolean) } : {}), ...(ps.length ? { parents: ps.map(lite) } : {}) };
    if (c) return { status: 'citizen', city: CITY[K.homes[id] || c.city]?.name || '', ...fam };
    if (v && v.until > Date.now()) return { status: 'visa', city: CITY[K.homes[id] || v.city]?.name || '', ...fam };
    return Object.keys(fam).length ? { status: null, ...fam } : null;
  }
  return { attach, profile, pending: () => Object.values(K.apps).filter((a) => a.status === 'pending').length };
};
