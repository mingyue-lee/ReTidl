// The Queen MingYue's Official Kingdom of ReTidl: a make-believe country's government website inside ReSpace
// (public/js/kingdom.js). It is not a real country: the site says so on every page. Nothing here is real money or
// real papers: a visa, citizenship (with its ReID card) and flights between its cities, paid in ReCoins (Ʀ), a play
// currency every visitor gets for free.
//   D.kingdom = {
//     visas:    { uid: { number, type, purpose, stay, city, at, until } },
//     citizens: { uid: { number, city, at } },
//     wallet:   { uid: ReCoins },
//     bookings: { pnr: { pnr, uid, flight, from, to, date, dep, arr, fare, seats, names, total, at, cancelled? } },
//     photos:   { official key: picture url }  (the Queen or staff put them)
//   }
module.exports = function kingdom({ D, store, fail, str, clips, safety }) {
  const K = (D.kingdom ||= {});
  for (const k of ['visas', 'citizens', 'wallet', 'bookings', 'photos']) K[k] ||= {};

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
  const STAYS = [7, 30, 90, 365];
  const QUIZ = [
    { q: 'Who is the Queen of the Motherland?', a: ['JiaFei', 'MingYue Li', 'Ellen Degeneres'], right: 1 },
    { q: 'What is the capital of the kingdom?', a: ['Clipton', 'Tide Port', 'ReTidl City'], right: 2 },
    { q: 'Who is the President of the Kingdom of ReTidl?', a: ['JiaFei', 'Shannon Debussy', 'CupcaKKe'], right: 0 },
  ];
  const START_COINS = 2500, CITIZEN_GRANT = 2500;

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

  const mine = (uid) => ({
    visa: K.visas[uid] || null,
    citizen: K.citizens[uid] || null,
    coins: wallet(uid),
    trips: Object.values(K.bookings).filter((b) => b.uid === uid).sort((a, b) => (a.date + pad(a.dep, 4)).localeCompare(b.date + pad(b.dep, 4))),
  });

  function attach(socket, on, uid) {
    on('kd:state', () => ({
      cities: CITIES, quiz: QUIZ.map(({ q, a }) => ({ q, a })), visaTypes: VISA_TYPES, stays: STAYS,
      officials: OFFICIALS.map((o) => ({ ...o, photo: K.photos[o.key] || null })),
      stats: { citizens: Object.keys(K.citizens).length, visas: Object.keys(K.visas).length, flights: Object.values(K.bookings).filter((b) => !b.cancelled).length },
      canEdit: staff(uid), me: mine(uid),
    }));
    on('kd:visa', (d) => {
      if (K.citizens[uid]) fail('You are already a citizen. Citizens don’t need a visa.');
      const type = VISA_TYPES.includes(d?.type) ? d.type : fail('Choose a visa type.');
      const stay = STAYS.includes(Number(d.stay)) ? Number(d.stay) : fail('Choose how long you will stay.');
      const city = CITY[d.city] ? d.city : fail('Choose the city you will arrive in.');
      const purpose = str(d.purpose, 300);
      if (purpose.length < 5) fail('Tell us why you are visiting (at least a few words).');
      if (!d.honest) fail('Please confirm that your answers are true.');
      const old = K.visas[uid];
      K.visas[uid] = { number: old?.number || 'KRV-' + pad(Object.keys(K.visas).length + 1, 6), type, purpose, stay, city, at: Date.now(), until: Date.now() + stay * 864e5 };
      store.save();
      return { me: mine(uid) };
    });
    on('kd:citizen', (d) => {
      if (K.citizens[uid]) fail('You are already a citizen of the Kingdom of ReTidl.');
      if (!K.visas[uid]) fail('You need a visa before you can apply for citizenship.');
      const city = CITY[d?.city] ? d.city : fail('Choose your home city.');
      if (!d.oath) fail('You have to take the Oath of Loyalty.');
      const answers = Array.isArray(d.answers) ? d.answers : [];
      const wrong = QUIZ.filter((q, i) => Number(answers[i]) !== q.right).length;
      if (wrong) fail(wrong === 1 ? 'One answer in the citizenship test is wrong. Read the Government page and try again.' : 'Some answers in the citizenship test are wrong. Read the Government page and try again.');
      K.citizens[uid] = { number: 'RT' + pad(100000000 + Object.keys(K.citizens).length * 7919 + Math.floor(Math.random() * 7000), 9), city, at: Date.now() };
      K.wallet[uid] = wallet(uid) + CITIZEN_GRANT;
      store.save();
      return { me: mine(uid), grant: CITIZEN_GRANT };
    });
    on('kd:official', (d) => {
      if (!staff(uid)) fail('Only the Queen and her staff can change the official photos.');
      const o = OFFICIALS.find((x) => x.key === d?.key) || fail('Official not found.');
      if (d.photo === null) delete K.photos[o.key];
      else {
        const url = String(d.photo || '');
        if (!clips.ownsPhoto(url, uid)) fail('Choose a picture first.');
        clips.takePhoto(url);
        K.photos[o.key] = url;
      }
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
      const total = f.fares[fare] * names.length + bags * 25 + names.length * 9; // (+ Ʀ25 a checked bag, + Ʀ9 royal airport tax each)
      if (wallet(uid) < total) fail('Not enough ReCoins in your Royal Treasury account.');
      K.wallet[uid] -= total;
      const pnr = newPnr();
      K.bookings[pnr] = { pnr, uid, flight: f.id, code: f.code, from: f.from, to: f.to, date: f.date, dep: f.dep, arr: f.arr, plane: f.plane, fare, seats, names, bags, total, at: Date.now(),
        gate: String.fromCharCode(65 + Math.floor(seeded('gate' + f.id)() * 4)) + (1 + Math.floor(seeded('g2' + f.id)() * 24)) };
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
  return { attach };
};
