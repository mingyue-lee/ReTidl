// Which email addresses can be used: only big, real email providers (Gmail, Outlook, iCloud, Yahoo, Yandex…) and
// school addresses. Throwaway inboxes (temp-mail and the like) keep making new domains, so a list of bad domains
// never kept up; a list of good ones does. Sign-up, adding or changing an email, and turning a 10-12 account into a
// 13+ one use it. Accounts that already have another address keep working.
//
// A domain counts when it, or the domain it is under, is in the list (so "students.example.edu.tr" counts too).
// accord.config.json → "disposableEmails": { "allow": ["company.example"], "extra": ["blocked.example"] }
const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)
const PROVIDERS = `
gmail.com googlemail.com
outlook.com outlook.com.tr outlook.fr outlook.de outlook.it outlook.es outlook.co.uk hotmail.com hotmail.com.tr hotmail.co.uk
hotmail.fr hotmail.de hotmail.it hotmail.es hotmail.nl hotmail.be live.com live.co.uk live.fr live.de live.it live.nl msn.com windowslive.com
icloud.com me.com mac.com
yahoo.com yahoo.com.tr yahoo.co.uk yahoo.fr yahoo.de yahoo.it yahoo.es yahoo.ca yahoo.com.au yahoo.co.jp yahoo.co.in ymail.com rocketmail.com
aol.com aim.com
proton.me protonmail.com protonmail.ch pm.me
yandex.com yandex.com.tr yandex.ru yandex.ua yandex.kz yandex.by ya.ru narod.ru
mail.ru bk.ru list.ru inbox.ru internet.ru
gmx.com gmx.net gmx.de gmx.at gmx.ch gmx.fr gmx.us web.de t-online.de freenet.de posteo.de posteo.net mailbox.org
zoho.com zohomail.com zohomail.eu tutanota.com tutanota.de tuta.io tuta.com fastmail.com fastmail.fm hey.com mail.com email.com
orange.fr free.fr laposte.net sfr.fr wanadoo.fr libero.it virgilio.it tiscali.it seznam.cz wp.pl o2.pl onet.pl interia.pl
qq.com 163.com 126.com sina.com naver.com daum.net hanmail.net
mynet.com superonline.com ttmail.com turk.net ${SITE_HOST} retidl.tech mail.de
`;
// schools and public institutions: any address under these
const SUFFIXES = ['edu', 'edu.tr', 'k12.tr', 'gov.tr', 'ac.uk', 'edu.au', 'ac.jp'];

module.exports = function emailCheck(config = {}) {
  const words = (v) => (Array.isArray(v) ? v : []).map((d) => String(d).trim().toLowerCase()).filter(Boolean);
  const allowed = new Set([...PROVIDERS.split(/\s+/).filter(Boolean), ...SUFFIXES, ...words(config.allow)]);
  const blocked = new Set(words(config.extra));
  /** is this address NOT allowed (a throwaway, or a provider we don't know)? */
  return (email) => {
    const parts = String(email || '').toLowerCase().split('@').pop().replace(/\.$/, '').split('.');
    for (let i = 0; i < parts.length; i++) {
      const d = parts.slice(i).join('.');
      if (blocked.has(d)) return true;
      if (allowed.has(d)) return false;
    }
    return true;
  };
};
