// Show the policy in the app's language (Settings → Language), else the browser's; EN/TR buttons switch.
(function () {
  let lang = null;
  try { lang = new URLSearchParams(location.search).get('lang') || (JSON.parse(localStorage.getItem('accord.prefs')) || {}).lang; } catch (e) {}
  if (lang !== 'tr' && lang !== 'en') lang = (navigator.language || '').toLowerCase().startsWith('tr') ? 'tr' : 'en';
  const set = (l) => {
    document.body.dataset.lang = l;
    document.documentElement.lang = l;
    const h1 = document.querySelector(`article[lang="${l}"] h1`);
    if (h1) document.title = h1.textContent + ' · ReTidl';
    document.querySelectorAll('[data-set]').forEach((b) => b.classList.toggle('on', b.dataset.set === l));
    document.querySelectorAll('nav [data-en]').forEach((a) => (a.textContent = a.dataset[l]));
  };
  document.querySelectorAll('[data-set]').forEach((b) => (b.onclick = () => set(b.dataset.set)));
  set(lang);
  // (/terms#unreads: the heading in the article being shown; both languages have the same data-anchor)
  const jump = () => {
    const id = decodeURIComponent(location.hash.slice(1));
    const el = id && document.querySelector(`article[lang="${document.body.dataset.lang}"] [data-anchor="${CSS.escape(id)}"]`);
    if (el) el.scrollIntoView();
  };
  jump();
  window.addEventListener('hashchange', jump);
})();
