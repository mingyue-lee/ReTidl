// Careers at ReTidl (server/careers.js): the page for everyone (open roles, search, a role's page, applying with your
// ReTidl account) and, for the founder, the tools to create / edit / close roles and read the applications.
// Signed in = the website's own login (localStorage accord.token), sent as a Bearer token.
const LANG = document.documentElement.lang === 'tr' ? 'tr' : 'en';
const TR = {
  'Careers at ReTidl': 'ReTidl’da Kariyer', 'Work at ReTidl': 'ReTidl’da Çalış', 'How we pay': 'Nasıl öderiz', 'Life at ReTidl': 'ReTidl’da Hayat',
  'Search roles': 'Rolleri ara', 'Create a role': 'Rol oluştur', 'Applications': 'Başvurular', 'Open ReTidl': 'ReTidl’ı aç', 'Privacy Policy': 'Gizlilik Politikası', 'Terms': 'Şartlar',
  'ReTidl is for everyone. We welcome applications from people of every background, identity and ability, and we judge applications only on the work and the person. Some roles have an age limit (shown on the role); paid roles in money are for 18 and over.':
    'ReTidl herkes içindir. Her geçmişten, kimlikten ve yetenekten insanın başvurusunu memnuniyetle karşılarız ve başvuruları yalnızca işe ve kişiye bakarak değerlendiririz. Bazı rollerin yaş sınırı vardır (rolde yazar); parayla ödenen roller 18 yaş ve üzeri içindir.',
  'We only ask for what we need to look at your application, and we keep it only while it is open. See the Privacy Policy.': 'Yalnızca başvuruna bakmak için gerekenleri isteriz ve yalnızca başvuru açıkken saklarız. Gizlilik Politikası’na bak.',
  'Build it with us.': 'Bizimle birlikte yap.', 'The place where friends talk, play and make things together is still being built. Come build it.': 'Arkadaşların konuştuğu, oynadığı ve birlikte bir şeyler yaptığı yer hâlâ yapılıyor. Gel, birlikte yapalım.',
  'See open roles': 'Açık rolleri gör', 'open roles': 'açık rol',
  'Join a team and': 'Bir ekibe katıl ve', 'shape what people use every day.': 'insanların her gün kullandığını şekillendir.',
  'Engineering, design, moderation, community, art and more. Small team, real impact: what you make ships to everyone, fast.': 'Mühendislik, tasarım, moderasyon, topluluk, sanat ve daha fazlası. Küçük ekip, gerçek etki: yaptığın şey hızla herkese ulaşır.',
  'Paid your way.': 'İstediğin gibi ödenir.', 'Every role says up front how it is paid. Some pay in money, some in Dalga or badges, and some are for people who simply want to help.': 'Her rol nasıl ödendiğini baştan söyler. Bazıları parayla, bazıları Dalga ya da rozetlerle öder, bazıları da sadece yardım etmek isteyenler içindir.',
  'Money': 'Para', 'A salary or a fee, paid to you. For 18 and over.': 'Sana ödenen maaş ya da ücret. 18 yaş ve üzeri için.',
  'Dalga': 'Dalga', 'ReTidl’s own currency, straight to your account. Spend it in the Store, on gifts and more.': 'ReTidl’ın kendi parası, doğrudan hesabına. Mağazada, hediyelerde ve daha fazlasında harca.',
  'Badges': 'Rozetler', 'A badge on your profile that shows you helped build ReTidl. Only people on the team get it.': 'Profilinde ReTidl’ı yapmaya yardım ettiğini gösteren bir rozet. Yalnızca ekiptekiler alır.',
  'Tide': 'Tide', 'Months of Tide, Tide Plus or Tide Pro, on us.': 'Bizden aylarca Tide, Tide Plus ya da Tide Pro.',
  'Volunteer': 'Gönüllü', 'Help because you love it: experience, credit, your name in the credits and a great team.': 'Sevdiğin için yardım et: deneyim, emeğinin tanınması, jenerikte adın ve harika bir ekip.',
  'Mixed': 'Karışık', 'Some roles combine them: money and a badge, Dalga and Tide.': 'Bazı roller bunları birleştirir: para ve rozet, Dalga ve Tide.',
  'Our values are': 'Değerlerimiz', 'part of everything': 'her şeyin bir parçası', 'we build, including this team.': 've bu ekip de öyle.',
  'Safety first': 'Önce güvenlik', 'Most of the people on ReTidl are young. Every decision starts with keeping them safe.': 'ReTidl’daki insanların çoğu genç. Her karar onları güvende tutmakla başlar.',
  'Privacy': 'Gizlilik', 'We keep as little as we can, and never sell anything about anyone.': 'Olabildiğince az şey saklarız ve kimseyle ilgili hiçbir şeyi satmayız.',
  'Made in Türkiye': 'Türkiye’de yapıldı', 'Built here, for everyone. Turkish and English from day one.': 'Burada, herkes için yapıldı. İlk günden Türkçe ve İngilizce.',
  'Creativity': 'Yaratıcılık', 'Clips, art, stickers, frames: we build tools for people who make things.': 'Klipler, sanat, çıkartmalar, çerçeveler: bir şeyler yapan insanlar için araçlar yaparız.',
  'Community': 'Topluluk', 'We listen. Many features started as a message from someone using ReTidl.': 'Dinleriz. Birçok özellik ReTidl kullanan birinin mesajıyla başladı.',
  'Learn by building': 'Yaparak öğren', 'You don’t need a diploma. Show us what you can do.': 'Diplomaya gerek yok. Ne yapabildiğini göster.',
  'Search for what you love to do.': 'Sevdiğin işi ara.', 'Search by role or keyword': 'Role ya da anahtar kelimeye göre ara',
  'Find your role.': 'Rolünü bul.', 'Filters': 'Filtreler', 'Clear all': 'Hepsini temizle', 'Team': 'Ekip', 'Type': 'Tür', 'Pay': 'Ödeme',
  '{n} result(s)': '{n} sonuç', 'No roles match. Try other filters.': 'Eşleşen rol yok. Başka filtreler dene.', 'No open roles right now. Check back soon.': 'Şu an açık rol yok. Yakında tekrar bak.',
  'See full role': 'Rolün tamamını gör', 'Apply': 'Başvur', 'Applied': 'Başvuruldu', 'Closed': 'Kapalı', 'Edit': 'Düzenle', 'Open it': 'Aç', 'Close it': 'Kapat', 'Delete': 'Sil',
  'Back to roles': 'Rollere dön', 'About the role': 'Rol hakkında', 'What you’ll do': 'Ne yapacaksın', 'What you’ll need': 'Neler gerekli', 'Nice to have': 'Olsa iyi olur',
  'Location': 'Konum', 'Hours a week': 'Haftalık saat', 'Age': 'Yaş', '{n}+': '{n}+', 'Posted': 'Yayınlandı', 'Languages': 'Diller',
  'Sign in to apply': 'Başvurmak için giriş yap', 'Sign in to ReTidl at untidl.com/app, then come back to this page.': 'untidl.com/app adresinden ReTidl’a giriş yap, sonra bu sayfaya geri dön.',
  'Apply for {title}': '{title} için başvur', 'Why do you want this role?': 'Bu rolü neden istiyorsun?', 'What have you done before? (projects, experience)': 'Daha önce ne yaptın? (projeler, deneyim)',
  'Links (portfolio, GitHub, art…), one per line': 'Bağlantılar (portfolyo, GitHub, sanat…), her satıra bir tane', 'Hours you can give a week': 'Haftada verebileceğin saat', 'Country / city': 'Ülke / şehir',
  'Send application': 'Başvuruyu gönder', 'How do you want to be paid?': 'Nasıl ödenmek istersin?', 'Question {n}': 'Soru {n}', 'Pick one: you get one of these, not all of them.': 'Birini seç: bunlardan biri ödenir, hepsi değil.', 'Choose how you want to be paid (one of the options).': 'Nasıl ödenmek istediğini seç (seçeneklerden biri).', 'or': 'ya da', 'Paid with': 'Ödeme', 'You pick one when you apply.': 'Başvururken birini seçersin.', 'Cancel': 'İptal', 'Sent! We’ll look at it and let you know in ReTidl.': 'Gönderildi! Bakıp ReTidl’da sana haber vereceğiz.',
  'Your applications': 'Başvuruların', 'Withdraw': 'Geri çek', 'new': 'yeni', 'reviewing': 'inceleniyor', 'interview': 'görüşme', 'accepted': 'kabul edildi', 'declined': 'kabul edilmedi', 'withdrawn': 'geri çekildi',
  'Signed in as {name}': '{name} olarak giriş yapıldı',
  'engineering': 'Mühendislik', 'design': 'Tasarım', 'moderation': 'Moderasyon', 'support': 'Destek', 'community': 'Topluluk', 'content': 'İçerik', 'marketing': 'Pazarlama', 'translation': 'Çeviri', 'art': 'Sanat', 'other': 'Diğer',
  'fulltime': 'Tam zamanlı', 'parttime': 'Yarı zamanlı', 'internship': 'Staj', 'volunteer': 'Gönüllü', 'project': 'Proje', 'ambassador': 'Elçi',
  'money': 'Para', 'dalga': 'Dalga', 'badge': 'Rozet', 'tier': 'Tide', 'per hour': 'saatlik', 'per week': 'haftalık', 'per month': 'aylık', 'per project': 'proje başına', 'once': 'bir kez', 'per active user you bring': 'getirdiğin aktif kişi başına',
  'Remote': 'Uzaktan', '{n} months of {tier}': '{n} ay {tier}', 'Unpaid, for the love of it': 'Ücretsiz, sevdiğin için',
  'New role': 'Yeni rol', 'Edit role': 'Rolü düzenle', 'Title': 'Başlık', 'Short summary (shown in the list)': 'Kısa özet (listede görünür)', 'About the role (full text)': 'Rol hakkında (tam metin)',
  'What they’ll do (one per line)': 'Ne yapacaklar (her satıra bir)', 'What they need (one per line)': 'Neler gerekli (her satıra bir)', 'Nice to have (one per line)': 'Olsa iyi olur (her satıra bir)',
  'Extra questions for applicants (one per line)': 'Başvuranlara ek sorular (her satıra bir)', 'Minimum age': 'En küçük yaş', 'Language of the role': 'Rolün dili', 'Both': 'İkisi de',
  'How it’s paid': 'Nasıl ödenir', 'Add a way of paying': 'Ödeme yolu ekle', 'Amount': 'Miktar', 'Currency': 'Para birimi', 'Period': 'Dönem', 'Which badge / what': 'Hangi rozet / ne', 'Months': 'Ay',
  'Open for applications': 'Başvurulara açık', 'Save role': 'Rolü kaydet', 'Saved.': 'Kaydedildi.', 'Delete this role and its applications?': 'Bu rol ve başvuruları silinsin mi?',
  'All roles': 'Tüm roller', 'No applications yet.': 'Henüz başvuru yok.', 'Note (only you see it)': 'Not (yalnızca sen görürsün)', 'Status': 'Durum', 'years old': 'yaşında',
  'Why': 'Neden', 'Experience': 'Deneyim', 'Links': 'Bağlantılar', 'Hours': 'Saat', 'Country': 'Ülke', 'Open their profile': 'Profilini aç', 'applications': 'başvuru',
};
// (team / type / pay keys: their English names; Turkish from TR)
const EN = { engineering: 'Engineering', design: 'Design', moderation: 'Moderation', support: 'Support', community: 'Community', content: 'Content', marketing: 'Marketing', translation: 'Translation', art: 'Art', other: 'Other', fulltime: 'Full-time', parttime: 'Part-time', internship: 'Internship', volunteer: 'Volunteer', project: 'Project', ambassador: 'Ambassador', money: 'Money', dalga: 'Dalga', badge: 'Badge', tier: 'Tide' };
const t = (s, v = {}) => (LANG === 'tr' ? TR[s] ?? s : EN[s] ?? s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (q, el = document) => el.querySelector(q);
const token = (() => { try { return JSON.parse(localStorage.getItem('accord.token') || 'null'); } catch { return null; } })();
async function api(path, body) {
  const r = await fetch('/api/careers' + path, { method: body ? 'POST' : 'GET', headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return r.json().catch(() => ({ error: 'Something went wrong.' }));
}
const base = LANG === 'tr' ? '/tr/careers' : '/careers';
const date = (ts) => new Date(ts).toLocaleDateString(LANG === 'tr' ? 'tr-TR' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' });
const PERIOD = { hour: 'per hour', week: 'per week', month: 'per month', project: 'per project', once: 'once', user: 'per active user you bring' };
const TIER = { tide: 'Tide', tideplus: 'Tide Plus', tidepro: 'Tide Pro' };
function payText(p) {
  if (p.kind === 'money') return `${p.amount ? new Intl.NumberFormat(LANG === 'tr' ? 'tr-TR' : 'en-US', { style: 'currency', currency: p.currency, maximumFractionDigits: 0 }).format(p.amount) : t('money')} ${t(PERIOD[p.period] || '')}`;
  if (p.kind === 'dalga') return `${p.amount || ''} Dalga ${t(PERIOD[p.period] || '')}`;
  if (p.kind === 'tier') return t('{n} months of {tier}', { n: p.amount, tier: TIER[p.label] || 'Tide' });
  if (p.kind === 'badge') return `${t('badge')}${p.label ? `: ${p.label}` : ''}`;
  if (p.kind === 'volunteer') return p.label || t('Unpaid, for the love of it');
  return p.label || t('other');
}
const PAY_ICON = { money: '💵', dalga: '🌊', badge: '🏅', tier: '💎', volunteer: '🤝', other: '✨' };
const payChip = (p) => `<span class="chip pay-${p.kind}">${PAY_ICON[p.kind] || ''} ${esc(payText(p))}</span>`;
// (several ways of paying are alternatives: "or" between them; the applicant picks one)
const payChips = (pay) => (pay || []).map(payChip).join(`<span class="chip-or">${esc(t('or'))}</span>`);

// ---------------------------------------------------------------- state
let me = { user: null, founder: false, applied: [] };
let roles = [], TEAMS = [], TYPES = [];
const filters = { q: '', team: new Set(), type: new Set(), pay: new Set() };

// fill the static text
for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
$('#year').textContent = new Date().getFullYear();
$('#langSwitch').textContent = LANG === 'tr' ? 'English' : 'Türkçe';
$('#langSwitch').onclick = (e) => { e.preventDefault(); location.href = (LANG === 'tr' ? '/en' : '/tr') + location.pathname.replace(/^\/(tr|en)/, ''); };
document.title = t('Careers at ReTidl');

// ---------------------------------------------------------------- the home page
function homeHTML() {
  const open = roles.filter((r) => r.open).length;
  return `
  <section class="hero" data-hero>
    <div class="hero-glow"></div>
    <div class="hero-in">
      <h1 class="hero-h"><span class="g-full">${esc(t('Build it with us.'))}</span></h1>
      <p class="hero-p">${esc(t('The place where friends talk, play and make things together is still being built. Come build it.'))}</p>
      <a class="btn-pill" href="#roles">${esc(t('See open roles'))} <b data-count="${open}">0</b></a>
      <div class="hero-scroll" aria-hidden="true"><span></span></div>
    </div>
  </section>

  <section class="lead" id="work">
    <h2 class="eyebrow" data-reveal>${esc(t('Work at ReTidl'))}</h2>
    <div class="words-stage" data-words><p class="big words">${words(t('Join a team and') + ' ' + t('shape what people use every day.'))}</p></div>
    <p class="body" data-reveal>${esc(t('Engineering, design, moderation, community, art and more. Small team, real impact: what you make ships to everyone, fast.'))}</p>
  </section>

  <section class="pay" id="pay">
    <h2 class="eyebrow" data-reveal>${esc(t('How we pay'))}</h2>
    <p class="big" data-reveal><span class="g-warm">${esc(t('Paid your way.'))}</span></p>
    <p class="body" data-reveal>${esc(t('Every role says up front how it is paid. Some pay in money, some in Dalga or badges, and some are for people who simply want to help.'))}</p>
    <div class="pay-grid">
      ${[['💵', 'Money', 'A salary or a fee, paid to you. For 18 and over.'], ['🌊', 'Dalga', 'ReTidl’s own currency, straight to your account. Spend it in the Store, on gifts and more.'], ['🏅', 'Badges', 'A badge on your profile that shows you helped build ReTidl. Only people on the team get it.'], ['💎', 'Tide', 'Months of Tide, Tide Plus or Tide Pro, on us.'], ['🤝', 'Volunteer', 'Help because you love it: experience, credit, your name in the credits and a great team.'], ['✨', 'Mixed', 'Some roles combine them: money and a badge, Dalga and Tide.']]
        .map(([i, h, p], n) => `<div class="pay-card" data-reveal data-tilt style="--d:${n * 80}ms"><span class="pay-ic">${i}</span><h3>${esc(t(h))}</h3><p>${esc(t(p))}</p></div>`).join('')}
    </div>
  </section>

  <section class="values" id="values" data-sideways>
    <div class="values-stick">
    <h2 class="values-h" data-reveal>${esc(t('Our values are'))} <span class="g-full">${esc(t('part of everything'))}</span> ${esc(t('we build, including this team.'))}</h2>
    <div class="values-row">
      ${[['🛡️', 'Safety first', 'Most of the people on ReTidl are young. Every decision starts with keeping them safe.'], ['🔒', 'Privacy', 'We keep as little as we can, and never sell anything about anyone.'], ['🎨', 'Creativity', 'Clips, art, stickers, frames: we build tools for people who make things.'], ['💬', 'Community', 'We listen. Many features started as a message from someone using ReTidl.'], ['🛠️', 'Learn by building', 'You don’t need a diploma. Show us what you can do.']]
        .map(([i, h, p]) => `<div class="value"><span class="value-ic">${i}</span><h3>${esc(t(h))}</h3><p>${esc(t(p))}</p></div>`).join('')}
    </div>
    </div>
  </section>

  <section class="search" id="roles">
    <h2 data-reveal>${esc(t('Search for what you love to do.'))}</h2>
    <div class="search-box" data-reveal data-zoom><span>⌕</span><input type="search" id="q" placeholder="${esc(t('Search by role or keyword'))}" value="${esc(filters.q)}" autocomplete="off"></div>
  </section>

  ${me.applied?.length ? `<section class="mine"><h3>${esc(t('Your applications'))}</h3>${me.applied.map((a) => `<div class="mine-row"><a href="${base}/${esc(a.roleId)}">${esc(a.role?.title || '?')}</a><span class="status s-${a.status}">${esc(t(a.status))}</span>${['new', 'reviewing', 'interview'].includes(a.status) ? `<button type="button" class="link" data-withdraw="${esc(a.id)}">${esc(t('Withdraw'))}</button>` : ''}</div>`).join('')}</section>` : ''}

  <section class="list">
    <h2 class="list-h" data-reveal>${esc(t('Find your role.'))}</h2>
    <div class="list-grid">
      <aside class="filters">
        <div class="f-head"><b>${esc(t('Filters'))}</b><button type="button" class="link" data-clear>${esc(t('Clear all'))}</button></div>
        ${filterGroup('team', 'Team', TEAMS)}${filterGroup('type', 'Type', TYPES)}${filterGroup('pay', 'Pay', ['money', 'dalga', 'badge', 'tier', 'volunteer'])}
      </aside>
      <div class="results" id="results"></div>
    </div>
  </section>`;
}
function filterGroup(key, label, items) {
  return `<details class="f-group" open><summary>${esc(t(label))}${filters[key].size ? ` <span class="count">${filters[key].size}</span>` : ''}</summary>
    ${items.map((v) => `<label class="f-check"><input type="checkbox" data-f="${key}" value="${esc(v)}" ${filters[key].has(v) ? 'checked' : ''}> ${esc(t(v))}</label>`).join('')}</details>`;
}
function matching() {
  const q = filters.q.trim().toLocaleLowerCase(LANG);
  return roles.filter((r) => (r.open || me.founder)
    && (!filters.team.size || filters.team.has(r.team)) && (!filters.type.size || filters.type.has(r.type))
    && (!filters.pay.size || r.pay.some((p) => filters.pay.has(p.kind)))
    && (!q || `${r.title} ${r.summary} ${t(r.team)} ${t(r.type)}`.toLocaleLowerCase(LANG).includes(q)));
}
function drawResults() {
  const box = $('#results');
  if (!box) return;
  const list = matching();
  setTimeout(motion, 0);
  box.innerHTML = `<p class="count-line">${esc(t('{n} result(s)', { n: list.length }))}</p>` + (list.length ? list.map((r, i) => {
    const applied = me.applied?.some((a) => a.roleId === r.id && a.status !== 'withdrawn');
    return `<details class="role${r.open ? '' : ' closed'}" data-reveal style="--d:${Math.min(i, 8) * 60}ms">
      <summary><div class="role-main"><a class="role-title" href="${base}/${esc(r.id)}" data-role="${esc(r.id)}">${esc(r.title)}</a><span class="role-team">${esc(t(r.team))} · ${esc(t(r.type))}${r.open ? '' : ` · ${esc(t('Closed'))}`}</span><span class="role-date">${esc(date(r.at))}</span></div>
        <div class="role-place">${esc(r.place === 'Remote' ? t('Remote') : r.place)}</div>${me.founder ? `<span class="role-apps">${r.apps || 0} ${esc(t('applications'))}</span>` : ''}<span class="plus">+</span></summary>
      <div class="role-body">
        <div class="chips">${payChips(r.pay)}${r.minAge ? `<span class="chip">${esc(t('Age'))} ${r.minAge}+</span>` : ''}${r.hours ? `<span class="chip">⏱ ${r.hours}h</span>` : ''}</div>
        ${r.summary ? `<p>${esc(r.summary)}</p>` : ''}
        <div class="role-acts"><a class="btn-pill sm" href="${base}/${esc(r.id)}" data-role="${esc(r.id)}">${esc(t('See full role'))}</a>
          ${applied ? `<span class="status s-new">${esc(t('Applied'))}</span>` : r.open ? `<button type="button" class="btn-ghost" data-apply="${esc(r.id)}">${esc(t('Apply'))}</button>` : ''}
          ${me.founder ? `<button type="button" class="link" data-edit="${esc(r.id)}">${esc(t('Edit'))}</button><button type="button" class="link" data-toggle="${esc(r.id)}">${esc(t(r.open ? 'Close it' : 'Open it'))}</button><button type="button" class="link" data-apps="${esc(r.id)}">${esc(t('Applications'))}</button>` : ''}</div>
      </div></details>`;
  }).join('') : `<p class="empty">${esc(t(roles.some((r) => r.open) ? 'No roles match. Try other filters.' : 'No open roles right now. Check back soon.'))}</p>`);
}

// ---------------------------------------------------------------- the motion (scroll-led, like a product page)
// - [data-reveal]: fades and rises in the first time it comes into view (--d: a delay, for one after another)
// - the hero: as you scroll away, its title shrinks, blurs and fades, and the glow drifts
// - [data-words]: a tall stage; the sentence stays in place and its words light up one by one as you scroll
// - [data-sideways]: a tall stage; scrolling down moves the values row sideways
// - [data-count]: counts up; [data-tilt]: leans toward the mouse; [data-zoom]: grows in as it arrives
// Nothing moves for people who asked their device for less motion.
const words = (text) => esc(text).split(/\s+/).map((w) => `<span class="w">${w}</span>`).join(' ');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let seen = null;
function motion() {
  if (still) { document.querySelectorAll('[data-reveal]').forEach((el) => el.classList.add('in')); document.querySelectorAll('[data-count]').forEach((el) => { el.textContent = el.dataset.count; }); return; }
  seen ||= new IntersectionObserver((list) => {
    for (const e of list) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('in');
      seen.unobserve(e.target);
    }
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.12 });
  document.querySelectorAll('[data-reveal]:not(.in)').forEach((el) => seen.observe(el));
  for (const el of document.querySelectorAll('[data-count]:not([data-counted])')) {
    el.dataset.counted = 1;
    const to = +el.dataset.count, t0 = performance.now();
    const step = (now) => { const k = Math.min(1, (now - t0) / 1200); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  onScroll();
}
let ticking = false;
function onScroll() {
  if (ticking || still) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    const vh = innerHeight;
    const hero = document.querySelector('[data-hero]');
    if (hero) {
      const p = Math.min(1, Math.max(0, scrollY / (hero.offsetHeight * 0.8)));
      hero.style.setProperty('--p', p.toFixed(3));
    }
    for (const stage of document.querySelectorAll('[data-words]')) {
      const r = stage.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (vh * 0.75 - r.top) / (r.height - vh * 0.35)));
      const ws = stage.querySelectorAll('.w');
      const lit = p * (ws.length + 1);
      ws.forEach((w, i) => w.style.setProperty('--o', Math.min(1, Math.max(0.15, lit - i)).toFixed(2)));
    }
    for (const stage of document.querySelectorAll('[data-sideways]')) {
      const row = stage.querySelector('.values-row');
      if (!row || innerWidth < 760) { if (row) row.style.transform = ''; continue; }
      const r = stage.getBoundingClientRect();
      const extra = row.scrollWidth - row.clientWidth;
      stage.style.setProperty('--extra', `${extra}px`);
      const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - vh)));
      row.style.transform = `translate3d(${-extra * p}px, 0, 0)`;
    }
    for (const el of document.querySelectorAll('[data-zoom]')) {
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.6)));
      el.style.setProperty('--z', (0.9 + 0.1 * p).toFixed(3));
    }
  });
}
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', onScroll);
// (cards lean a little toward the mouse)
document.addEventListener('pointermove', (e) => {
  const card = e.target.closest?.('[data-tilt]');
  if (!card || still || e.pointerType !== 'mouse') return;
  const r = card.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
  card.style.setProperty('--rx', `${(-y * 8).toFixed(2)}deg`);
  card.style.setProperty('--ry', `${(x * 10).toFixed(2)}deg`);
});
document.addEventListener('pointerout', (e) => { const card = e.target.closest?.('[data-tilt]'); if (card && !card.contains(e.relatedTarget)) { card.style.removeProperty('--rx'); card.style.removeProperty('--ry'); } });

// ---------------------------------------------------------------- one role
async function rolePage(id) {
  const r = await api('/role/' + encodeURIComponent(id));
  const main = $('#main');
  if (r.error) { main.innerHTML = `<section class="role-page"><p class="empty">${esc(r.error)}</p><a class="link" href="${base}" data-go="home">← ${esc(t('Back to roles'))}</a></section>`; return; }
  const x = r.role;
  document.title = `${x.title} · ${t('Careers at ReTidl')}`;
  const applied = me.applied?.some((a) => a.roleId === x.id && a.status !== 'withdrawn');
  const list = (h, items) => (items?.length ? `<h2>${esc(t(h))}</h2><ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '');
  main.innerHTML = `<section class="role-page rp-in">
    <a class="link back" href="${base}" data-go="home">← ${esc(t('Back to roles'))}</a>
    <p class="eyebrow">${esc(t(x.team))} · ${esc(t(x.type))}</p>
    <h1 class="role-h">${esc(x.title)}</h1>
    ${x.summary ? `<p class="role-sum">${esc(x.summary)}</p>` : ''}
    <div class="meta">
      <div><small>${esc(t('Location'))}</small><b>${esc(x.place === 'Remote' ? t('Remote') : x.place)}</b></div>
      ${x.hours ? `<div><small>${esc(t('Hours a week'))}</small><b>${x.hours}</b></div>` : ''}
      <div><small>${esc(t('Age'))}</small><b>${x.minAge}+</b></div>
      <div><small>${esc(t('Posted'))}</small><b>${esc(date(x.at))}</b></div>
    </div>
    <div class="chips big">${payChips(x.pay)}</div>${(x.pay || []).length > 1 ? `<p class="pay-note">${esc(t('You pick one when you apply.'))}</p>` : ''}
    ${x.about ? `<h2>${esc(t('About the role'))}</h2><div class="about">${esc(x.about).replace(/\n/g, '<br>')}</div>` : ''}
    ${list('What you’ll do', x.doing)}${list('What you’ll need', x.need)}${list('Nice to have', x.nice)}
    <div class="apply-bar">${applied ? `<span class="status s-new">${esc(t('Applied'))}</span>` : x.open ? `<button type="button" class="btn-pill" data-apply="${esc(x.id)}">${esc(t('Apply'))}</button>` : `<span class="status s-declined">${esc(t('Closed'))}</span>`}
      ${me.founder ? `<button type="button" class="btn-ghost" data-edit="${esc(x.id)}">${esc(t('Edit'))}</button><button type="button" class="btn-ghost" data-apps="${esc(x.id)}">${esc(t('Applications'))}</button>` : ''}</div>
  </section>`;
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------- modals
function modal(html, onReady) {
  const layer = $('#layer');
  layer.innerHTML = `<div class="m-back"></div><div class="m-card" role="dialog" aria-modal="true"><button type="button" class="m-x" aria-label="Close">×</button>${html}</div>`;
  layer.hidden = false;
  document.body.classList.add('m-open');
  const close = () => { layer.hidden = true; layer.innerHTML = ''; document.body.classList.remove('m-open'); };
  layer.querySelector('.m-back').onclick = close;
  layer.querySelector('.m-x').onclick = close;
  onReady?.(layer.querySelector('.m-card'), close);
  return close;
}
const errBox = (card, m) => { const b = card.querySelector('.m-err'); b.hidden = !m; b.textContent = m || ''; };

async function applyTo(id) {
  if (!me.user) {
    return modal(`<h2>${esc(t('Sign in to apply'))}</h2><p>${esc(t('Sign in to ReTidl at untidl.com/app, then come back to this page.'))}</p><a class="btn-pill" href="/app">${esc(t('Open ReTidl'))}</a>`);
  }
  const r = await api('/role/' + encodeURIComponent(id));
  if (r.error) return alert(r.error);
  const x = r.role;
  modal(`<h2>${esc(t('Apply for {title}', { title: x.title }))}</h2>
    <p class="muted">${esc(t('Signed in as {name}', { name: me.user.displayName || me.user.username }))}</p>
    <form class="m-form">
      <label>${esc(t('Why do you want this role?'))}<textarea name="why" rows="4" maxlength="3000" required></textarea></label>
      <label>${esc(t('What have you done before? (projects, experience)'))}<textarea name="experience" rows="4" maxlength="3000"></textarea></label>
      <label>${esc(t('Links (portfolio, GitHub, art…), one per line'))}<textarea name="links" rows="2" maxlength="1500" placeholder="https://"></textarea></label>
      <div class="m-row"><label>${esc(t('Hours you can give a week'))}<input name="hours" type="number" min="0" max="80"></label><label>${esc(t('Country / city'))}<input name="country" maxlength="60"></label></div>
      ${(x.questions || []).map((q, i) => `<label>${esc(q)}<textarea name="extra${i}" rows="2" maxlength="2000"></textarea></label>`).join('')}
      ${(x.pay || []).length > 1 ? `<fieldset class="pay-pick"><legend>${esc(t('How do you want to be paid?'))}</legend><p class="muted">${esc(t('Pick one: you get one of these, not all of them.'))}</p>${x.pay.map((p, i) => `<label class="pay-opt"><input type="radio" name="pay" value="${i}"><span class="pay-opt-ic">${PAY_ICON[p.kind] || ''}</span><span>${esc(payText(p))}</span></label>`).join('')}</fieldset>` : ''}
      <p class="m-err" hidden></p>
      <div class="m-acts"><button type="button" class="btn-ghost" data-cancel>${esc(t('Cancel'))}</button><button type="submit" class="btn-pill">${esc(t('Send application'))}</button></div>
    </form>`, (card, close) => {
    const f = card.querySelector('form');
    card.querySelector('[data-cancel]').onclick = close;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const many = (x.pay || []).length > 1;
      const picked = f.querySelector('input[name=pay]:checked');
      if (many && !picked) return errBox(card, t('Choose how you want to be paid (one of the options).'));
      const btn = f.querySelector('[type=submit]');
      btn.disabled = true;
      const res = await api(`/role/${encodeURIComponent(x.id)}/apply`, { why: f.why.value, experience: f.experience.value, links: f.links.value.split('\n'), hours: f.hours.value, country: f.country.value, pay: many ? +picked.value : 0, extra: (x.questions || []).map((_, i) => f['extra' + i].value) });
      btn.disabled = false;
      if (res.error) return errBox(card, res.error);
      card.innerHTML = `<div class="done"><span>✓</span><h2>${esc(t('Sent! We’ll look at it and let you know in ReTidl.'))}</h2></div>`;
      setTimeout(close, 2200);
      await loadMe();
      route();
    };
  });
}

// the founder: a role
function roleEditor(x = null) {
  const v = x || { team: 'engineering', type: 'parttime', place: 'Remote', minAge: 13, lang: 'both', open: true, pay: [{ kind: 'volunteer' }] };
  const opt = (list, cur) => list.map((o) => `<option value="${esc(o)}" ${o === cur ? 'selected' : ''}>${esc(t(o))}</option>`).join('');
  const payRow = (p = { kind: 'money' }) => `<div class="pay-row">
      <select data-k="kind">${['money', 'dalga', 'badge', 'tier', 'volunteer', 'other'].map((k) => `<option value="${k}" ${k === p.kind ? 'selected' : ''}>${esc(t(k))}</option>`).join('')}</select>
      <input data-k="amount" type="number" min="0" placeholder="${esc(t('Amount'))}" value="${esc(p.amount ?? '')}">
      <select data-k="currency">${['TRY', 'USD', 'EUR', 'GBP'].map((c) => `<option ${c === p.currency ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <select data-k="period">${Object.keys(PERIOD).map((k) => `<option value="${k}" ${k === p.period ? 'selected' : ''}>${esc(t(PERIOD[k]))}</option>`).join('')}</select>
      <input data-k="label" maxlength="80" placeholder="${esc(t('Which badge / what'))}" value="${esc(p.label ?? '')}">
      <button type="button" class="link" data-rm>×</button></div>`;
  modal(`<h2>${esc(t(x ? 'Edit role' : 'New role'))}</h2>
    <form class="m-form">
      <label>${esc(t('Title'))}<input name="title" maxlength="120" required value="${esc(v.title || '')}"></label>
      <div class="m-row"><label>${esc(t('Team'))}<select name="team">${opt(TEAMS, v.team)}</select></label><label>${esc(t('Type'))}<select name="type">${opt(TYPES, v.type)}</select></label></div>
      <div class="m-row"><label>${esc(t('Location'))}<input name="place" maxlength="80" value="${esc(v.place || '')}"></label><label>${esc(t('Hours a week'))}<input name="hours" type="number" min="0" max="80" value="${esc(v.hours ?? '')}"></label></div>
      <div class="m-row"><label>${esc(t('Minimum age'))}<select name="minAge">${[13, 16, 18].map((a) => `<option ${a === v.minAge ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
        <label>${esc(t('Language of the role'))}<select name="lang"><option value="both" ${v.lang === 'both' ? 'selected' : ''}>${esc(t('Both'))}</option><option value="tr" ${v.lang === 'tr' ? 'selected' : ''}>Türkçe</option><option value="en" ${v.lang === 'en' ? 'selected' : ''}>English</option></select></label></div>
      <fieldset><legend>${esc(t('How it’s paid'))}</legend><div class="pay-rows">${(v.pay || []).map(payRow).join('')}</div><button type="button" class="link" data-addpay>+ ${esc(t('Add a way of paying'))}</button></fieldset>
      <label>${esc(t('Short summary (shown in the list)'))}<textarea name="summary" rows="2" maxlength="400">${esc(v.summary || '')}</textarea></label>
      <label>${esc(t('About the role (full text)'))}<textarea name="about" rows="6" maxlength="6000">${esc(v.about || '')}</textarea></label>
      <label>${esc(t('What they’ll do (one per line)'))}<textarea name="doing" rows="4">${esc((v.doing || []).join('\n'))}</textarea></label>
      <label>${esc(t('What they need (one per line)'))}<textarea name="need" rows="4">${esc((v.need || []).join('\n'))}</textarea></label>
      <label>${esc(t('Nice to have (one per line)'))}<textarea name="nice" rows="3">${esc((v.nice || []).join('\n'))}</textarea></label>
      <label>${esc(t('Extra questions for applicants (one per line)'))}<textarea name="questions" rows="3">${esc((v.questions || []).join('\n'))}</textarea></label>
      <label class="check"><input type="checkbox" name="open" ${v.open ? 'checked' : ''}> ${esc(t('Open for applications'))}</label>
      <p class="m-err" hidden></p>
      <div class="m-acts">${x ? `<button type="button" class="btn-ghost danger" data-del>${esc(t('Delete'))}</button>` : ''}<span class="grow"></span><button type="submit" class="btn-pill">${esc(t('Save role'))}</button></div>
    </form>`, (card, close) => {
    const f = card.querySelector('form');
    const rows = card.querySelector('.pay-rows');
    const sync = () => rows.querySelectorAll('.pay-row').forEach((row) => {
      const k = row.querySelector('[data-k=kind]').value;
      row.querySelector('[data-k=amount]').hidden = !['money', 'dalga', 'tier'].includes(k);
      row.querySelector('[data-k=amount]').placeholder = t(k === 'tier' ? 'Months' : 'Amount');
      row.querySelector('[data-k=currency]').hidden = k !== 'money';
      row.querySelector('[data-k=period]').hidden = !['money', 'dalga'].includes(k);
      const lab = row.querySelector('[data-k=label]');
      lab.hidden = !['badge', 'other', 'volunteer', 'tier'].includes(k);
      if (k === 'tier') { lab.outerHTML = `<select data-k="label">${Object.entries(TIER).map(([a, b]) => `<option value="${a}" ${a === lab.value ? 'selected' : ''}>${b}</option>`).join('')}</select>`; }
    });
    sync();
    rows.addEventListener('change', sync);
    rows.addEventListener('click', (e) => { if (e.target.closest('[data-rm]')) { e.target.closest('.pay-row').remove(); } });
    card.querySelector('[data-addpay]').onclick = () => { rows.insertAdjacentHTML('beforeend', payRow()); sync(); };
    card.querySelector('[data-del]')?.addEventListener('click', async () => {
      if (!confirm(t('Delete this role and its applications?'))) return;
      const r = await api(`/role/${encodeURIComponent(x.id)}/delete`, {});
      if (r.error) return errBox(card, r.error);
      close(); await loadRoles(); history.pushState(null, '', base); route();
    });
    f.onsubmit = async (e) => {
      e.preventDefault();
      const pay = [...rows.querySelectorAll('.pay-row')].map((row) => Object.fromEntries([...row.querySelectorAll('[data-k]')].map((i) => [i.dataset.k, i.value])));
      const lines = (n) => f[n].value.split('\n');
      const r = await api('/role', { id: x?.id, title: f.title.value, team: f.team.value, type: f.type.value, place: f.place.value, hours: f.hours.value, minAge: f.minAge.value, lang: f.lang.value,
        summary: f.summary.value, about: f.about.value, doing: lines('doing'), need: lines('need'), nice: lines('nice'), questions: lines('questions'), pay, open: f.open.checked });
      if (r.error) return errBox(card, r.error);
      close(); await loadRoles(); route();
    };
  });
}

// the founder: applications (all, or one role's)
async function appsView(roleId = '') {
  const r = await api('/apps' + (roleId ? '?role=' + encodeURIComponent(roleId) : ''));
  if (r.error) return alert(r.error);
  modal(`<h2>${esc(t('Applications'))}</h2>
    <select class="m-pick">${[`<option value="">${esc(t('All roles'))}</option>`, ...roles.map((x) => `<option value="${esc(x.id)}" ${x.id === roleId ? 'selected' : ''}>${esc(x.title)}</option>`)].join('')}</select>
    <div class="apps">${r.apps.length ? r.apps.map((a) => `<details class="app" data-app="${esc(a.id)}">
      <summary><img src="${esc(a.user?.avatar ? a.user.avatar : '/avatars/default-0.png')}" alt=""><b>${esc(a.user?.displayName || a.user?.username || '?')}</b><span class="muted">@${esc(a.user?.username || '')}${a.age != null ? ` · ${a.age} ${esc(t('years old'))}` : ''}</span><span class="muted">${esc(a.role?.title || '')} · ${esc(date(a.at))}</span><span class="status s-${a.status}">${esc(t(a.status))}</span></summary>
      <div class="app-body">
        <p><b>${esc(t('Why'))}</b><br>${esc(a.answers.why).replace(/\n/g, '<br>')}</p>
        ${a.answers.experience ? `<p><b>${esc(t('Experience'))}</b><br>${esc(a.answers.experience).replace(/\n/g, '<br>')}</p>` : ''}
        ${a.answers.links?.length ? `<p><b>${esc(t('Links'))}</b><br>${a.answers.links.map((l) => `<a href="${esc(l)}" target="_blank" rel="noopener noreferrer">${esc(l)}</a>`).join('<br>')}</p>` : ''}
        ${a.answers.pay ? `<p><b>${esc(t('Paid with'))}</b><br>${payChip(a.answers.pay)}</p>` : ''}
        <p class="muted">${a.answers.hours != null ? `${esc(t('Hours'))}: ${a.answers.hours} · ` : ''}${a.answers.country ? `${esc(t('Country'))}: ${esc(a.answers.country)} · ` : ''}${a.email ? esc(a.email) : ''}</p>
        ${(a.answers.extra || []).map((v, i) => (v ? `<p><b>${esc((a.questions || [])[i] || t('Question {n}', { n: i + 1 }))}</b><br>${esc(v).replace(/\n/g, '<br>')}</p>` : '')).join('')}
        <div class="m-row"><label>${esc(t('Status'))}<select data-status>${['new', 'reviewing', 'interview', 'accepted', 'declined'].map((s) => `<option value="${s}" ${s === a.status ? 'selected' : ''}>${esc(t(s))}</option>`).join('')}</select></label>
          <label>${esc(t('Note (only you see it)'))}<input data-note maxlength="1000" value="${esc(a.note)}"></label></div>
        <a class="link" href="/app" target="_blank" rel="noopener">${esc(t('Open their profile'))}: @${esc(a.user?.username || '')}</a>
      </div></details>`).join('') : `<p class="empty">${esc(t('No applications yet.'))}</p>`}</div>`, (card, close) => {
    card.querySelector('.m-pick').onchange = (e) => { close(); appsView(e.target.value); };
    card.addEventListener('change', async (e) => {
      const box = e.target.closest('[data-app]');
      if (!box || !(e.target.matches('[data-status]') || e.target.matches('[data-note]'))) return;
      const res = await api(`/app/${encodeURIComponent(box.dataset.app)}/status`, { status: box.querySelector('[data-status]').value, note: box.querySelector('[data-note]').value });
      if (res.error) return alert(res.error);
      const s = box.querySelector('summary .status');
      s.className = `status s-${res.application.status}`;
      s.textContent = t(res.application.status);
    });
  });
}

// ---------------------------------------------------------------- loading, routing, clicks
async function loadMe() { me = await api('/me'); if (me.error) me = { user: null }; document.querySelector('.cn-founder').hidden = !me.founder; }
async function loadRoles() { const r = await api(''); roles = r.roles || []; TEAMS = r.teams || []; TYPES = r.types || []; }
function route() {
  const m = /\/careers\/([a-z0-9]+)$/i.exec(location.pathname);
  if (m) return rolePage(m[1]);
  document.title = t('Careers at ReTidl');
  $('#main').innerHTML = homeHTML();
  drawResults();
  motion();
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
}
document.addEventListener('click', async (e) => {
  const a = e.target.closest('[data-role], [data-go]');
  if (a && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    history.pushState(null, '', a.dataset.role ? `${base}/${a.dataset.role}` : base);
    return route();
  }
  const b = e.target.closest('[data-apply], [data-edit], [data-toggle], [data-apps], [data-act], [data-clear], [data-withdraw]');
  if (!b) return;
  if (b.dataset.apply) applyTo(b.dataset.apply);
  if (b.dataset.edit) { const r = await api('/role/' + encodeURIComponent(b.dataset.edit)); if (!r.error) roleEditor(r.role); }
  if (b.dataset.toggle) { const x = roles.find((r) => r.id === b.dataset.toggle); await api(`/role/${encodeURIComponent(x.id)}/open`, { open: !x.open }); await loadRoles(); drawResults(); }
  if (b.dataset.apps !== undefined && b.matches('[data-apps]')) appsView(b.dataset.apps);
  if (b.dataset.act === 'new') roleEditor();
  if (b.dataset.act === 'apps') appsView();
  if (b.matches('[data-clear]')) { filters.q = ''; for (const k of ['team', 'type', 'pay']) filters[k].clear(); route(); }
  if (b.dataset.withdraw) { await api(`/app/${encodeURIComponent(b.dataset.withdraw)}/withdraw`, {}); await loadMe(); route(); }
});
document.addEventListener('change', (e) => {
  const c = e.target.closest('[data-f]');
  if (!c) return;
  filters[c.dataset.f][c.checked ? 'add' : 'delete'](c.value);
  drawResults();
});
document.addEventListener('input', (e) => { if (e.target.id === 'q') { filters.q = e.target.value; drawResults(); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#layer').hidden) $('#layer .m-x')?.click(); });
window.addEventListener('popstate', route);
// (the nav gets a background once the page scrolls)
window.addEventListener('scroll', () => document.getElementById('cn').classList.toggle('scrolled', scrollY > 10), { passive: true });

await Promise.all([loadMe(), loadRoles()]);
route();
