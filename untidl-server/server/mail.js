// Outgoing email through Resend (https://resend.com). Configure in accord.config.json:
//   { "email": { "resendApiKey": "re_...", "from": "UnTidl <no-reply@untidl.com>" } }
// The "from" domain must be verified in Resend (Domains → Add Domain).
const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)
const fs = require('fs');
const path = require('path');

let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'accord.config.json'), 'utf8')).email || {}; } catch {}
const KEY = process.env.RESEND_API_KEY || cfg.resendApiKey;
const FROM = process.env.MAIL_FROM || cfg.from || `UnTidl <no-reply@${SITE_HOST}>`;
// Email apps block SVG and embedded images, so the logo is a PNG served by the site itself.
const LOGO = cfg.logoUrl || `${SITE_URL}/email-logo.png`;
// ACCORD_DEBUG_EMAIL=1 prints codes to the server console instead of failing when email can't be
// sent (only for local testing).
const DEBUG = process.env.ACCORD_DEBUG_EMAIL === '1';

const enabled = () => !!KEY || DEBUG;
const userError = (msg) => Object.assign(new Error(msg), { expose: true });

async function send({ to, subject, html, text, replyTo }) {
  if (/\.invalid$/i.test(String(to || '').trim())) return; // (an alt account's made-up address: never sent)
  if (DEBUG) {
    console.log(`[mail:debug] to=${to} subject="${subject}"\n${text}`);
    return;
  }
  if (!KEY) throw userError('Email is not configured on this server.');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ from: FROM, to, subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) {
    const body = await r.text().catch(() => '');
    console.error('[mail] send failed:', r.status, body.slice(0, 300));
    throw userError('We could not send the email. Please try again later.');
  }
}

/** an email Resend received (inbound): { from, subject, text, html, headers, attachments } */
async function received(id) {
  if (!KEY) throw new Error('Email is not configured on this server.');
  const r = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(id)}`, { headers: { Authorization: 'Bearer ' + KEY }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Resend ${r.status}`);
  return r.json();
}

const TEXT = {
  en: {
    signup: ['Verify your email', 'Welcome to UnTidl! Enter this code to finish creating your account.'],
    login: ['Your login code', 'Use this code to log in to UnTidl.'],
    pwreset: ['Reset your password', 'Someone (hopefully you) asked to reset the password of your UnTidl account. Enter this code to choose a new one.'],
    '2fa': ['Your login code', 'Someone (hopefully you) entered your password. Use this code to finish logging in.'],
    email: ['Verify your email', 'Enter this code to add this email address to your UnTidl account.'],
    parent: ['Your child wants to join UnTidl', 'Your child is trying to open an UnTidl account (username: <b>@{username}</b>) with your consent. UnTidl is a safe communication platform for teenagers. If you agree, please give them this code. It verifies this email address and confirms your consent.'],
    expires: 'This code expires in 10 minutes.',
    expiresParent: 'This code expires in 1 hour.',
    ignore: "If you didn't request this, you can safely ignore this email. Never share this code with anyone.",
    ignoreParent: `If you don't know about this or don't agree, don't share the code and no account will be created. This email address will be used for the account (login codes and password resets). You can ask us to delete the account at any time: support@${SITE_HOST}`,
  },
  tr: {
    signup: ['E-postanı doğrula', "UnTidl'a hoş geldin! Hesabını oluşturmayı bitirmek için bu kodu gir."],
    login: ['Giriş kodun', "UnTidl'a giriş yapmak için bu kodu kullan."],
    pwreset: ['Şifreni sıfırla', 'Biri (umarız sensin) UnTidl hesabının şifresini sıfırlamak istedi. Yeni bir şifre seçmek için bu kodu gir.'],
    '2fa': ['Giriş kodun', 'Biri (umarız sensin) şifreni girdi. Girişi tamamlamak için bu kodu kullan.'],
    email: ['E-postanı doğrula', 'Bu e-posta adresini UnTidl hesabına eklemek için bu kodu gir.'],
    parent: ["Çocuğunuz UnTidl'a katılmak istiyor", 'Çocuğunuz, sizin izninizle bir UnTidl hesabı açmaya çalışıyor (kullanıcı adı: <b>@{username}</b>). UnTidl, gençler için güvenli bir iletişim platformudur. Onay veriyorsanız lütfen bu kodu ona verin. Bu kod hem e-posta adresinizi doğrular hem de izninizi onaylar.'],
    expires: 'Bu kodun süresi 10 dakika içinde dolar.',
    expiresParent: 'Bu kodun süresi 1 saat içinde dolar.',
    ignore: 'Bunu sen istemediysen bu e-postayı görmezden gelebilirsin. Bu kodu asla kimseyle paylaşma.',
    ignoreParent: `Bundan haberiniz yoksa veya onay vermiyorsanız kodu paylaşmayın; hesap oluşturulmaz. Bu e-posta adresi hesap için kullanılacaktır (giriş kodları ve şifre sıfırlama). Hesabın silinmesini istediğiniz zaman support@${SITE_HOST} adresinden isteyebilirsiniz.`,
  },
};

function codeEmail(kind, code, lang, vars = {}) {
  const L = TEXT[lang === 'tr' ? 'tr' : 'en'];
  const [title, rawIntro] = L[kind] || L.login;
  // usernames are only letters, numbers, _ and . so they are safe in HTML
  const intro = rawIntro.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? '').replace(/[^\w.]/g, ''));
  const expires = kind === 'parent' ? L.expiresParent : L.expires;
  const ignore = kind === 'parent' ? L.ignoreParent : L.ignore;
  const subject = `${code} — ${title} · UnTidl`;
  const text = `${title}\n\n${intro.replace(/<\/?b>/g, '')}\n\n${code}\n\n${expires}\n${ignore}`;
  const html = `<!doctype html><html><body style="margin:0;background:#0c0a14;padding:32px 12px;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-style:normal">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:460px;background:#181525;border-radius:12px;overflow:hidden">
      <tr><td style="background:#12101c;padding:20px 28px;font-size:20px;font-weight:800;color:#f1eef5">
        <img src="${LOGO}" width="32" height="32" alt="" style="display:inline-block;width:32px;height:32px;border:0;vertical-align:middle;margin-right:10px"><span style="vertical-align:middle">UnTidl</span>
      </td></tr>
      <tr><td style="padding:28px">
        <h1 style="margin:0 0 10px;font-style:normal;font-weight:700;font-size:22px;color:#f1eef5">${title}</h1>
        <p style="margin:0 0 22px;font-size:15px;line-height:1.5;color:#dbd6e3">${intro}</p>
        <div style="background:#0c0a14;border-radius:10px;padding:18px;text-align:center;font-size:34px;font-weight:800;letter-spacing:10px;color:#a78bfa;font-family:Consolas,Menlo,monospace">${code}</div>
        <p style="margin:18px 0 0;font-size:13px;color:#9ca191">${expires}</p>
        <p style="margin:8px 0 0;font-size:13px;color:#80857a">${ignore}</p>
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
  return { subject, html, text };
}

// Staff reply to a ticket sent from the website support page (the sender has no account to read it in).
function ticketReplyEmail(number, subject, reply, lang) {
  const tr = lang === 'tr';
  const e = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const title = tr ? `Destek talebin #${number} yanıtlandı` : `Your support ticket #${number} has a reply`;
  const note = tr
    ? `Yanıt vermek için bu e-postayı yanıtlaman yeterli (konu satırındaki #${number} kalsın).`
    : `To answer, just reply to this email (keep #${number} in the subject).`;
  const text = `${title}\n${subject}\n\n${reply}\n\n— UnTidl\n\n${note}`;
  const html = `<!doctype html><html><body style="margin:0;background:#0c0a14;padding:32px 12px;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#181525;border-radius:12px;overflow:hidden">
      <tr><td style="background:#12101c;padding:20px 28px;font-size:20px;font-weight:800;color:#f1eef5">
        <img src="${LOGO}" width="32" height="32" alt="" style="display:inline-block;width:32px;height:32px;border:0;vertical-align:middle;margin-right:10px"><span style="vertical-align:middle">UnTidl</span>
      </td></tr>
      <tr><td style="padding:28px">
        <h1 style="margin:0 0 6px;font-weight:700;font-size:20px;color:#f1eef5">${e(title)}</h1>
        <p style="margin:0 0 18px;font-size:14px;color:#9ca191">${e(subject)}</p>
        <div style="background:#0c0a14;border-radius:10px;padding:16px 18px;font-size:15px;line-height:1.55;color:#dbd6e3;white-space:pre-wrap">${e(reply)}</div>
        <p style="margin:18px 0 0;font-size:13px;color:#80857a">${e(note)}</p>
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
  return { subject: `${title} · UnTidl`, html, text, replyTo: `support@${SITE_HOST}` };
}

// A plain notice email (title + paragraphs) in the same look as the code emails.
function noticeEmail(title, paras) {
  const e = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const text = `${title}\n\n${paras.join('\n\n')}\n\n— UnTidl`;
  const html = `<!doctype html><html><body style="margin:0;background:#0c0a14;padding:32px 12px;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#181525;border-radius:12px;overflow:hidden">
      <tr><td style="background:#12101c;padding:20px 28px;font-size:20px;font-weight:800;color:#f1eef5">
        <img src="${LOGO}" width="32" height="32" alt="" style="display:inline-block;width:32px;height:32px;border:0;vertical-align:middle;margin-right:10px"><span style="vertical-align:middle">UnTidl</span>
      </td></tr>
      <tr><td style="padding:28px">
        <h1 style="margin:0 0 14px;font-weight:700;font-size:20px;color:#f1eef5">${e(title)}</h1>
        ${paras.map((p, i) => `<p style="margin:0 0 12px;font-size:${i === paras.length - 1 ? 13 : 15}px;line-height:1.55;color:${i === paras.length - 1 ? '#9ca191' : '#dbd6e3'}">${e(p)}</p>`).join('')}
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
  return { subject: `${title} · UnTidl`, html, text };
}

// A 10-12 account was converted to a 13+ account. who: 'parent' (the email the account was made with) or 'new'.
/** "we got your email": the ticket's number, so answers find it again */
function ticketReceivedEmail(number, subject, lang) {
  const tr = lang === 'tr';
  const e = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const title = tr ? `Talebin alındı: #${number}` : `We got your message: #${number}`;
  const body = tr
    ? 'Mesajın UnTidl destek ekibine ulaştı ve bir destek talebi açıldı. Ekibimiz en kısa sürede bu adrese yanıt verecek. Bir şey eklemek istersen bu e-postayı yanıtlaman yeterli.'
    : 'Your message reached the UnTidl support team and a support ticket was opened. We will answer you at this address as soon as we can. To add something, just reply to this email.';
  const text = `${title}\n${subject}\n\n${body}\n\n— UnTidl`;
  const html = `<!doctype html><html><body style="margin:0;background:#0c0a14;padding:32px 12px;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#181525;border-radius:12px;overflow:hidden">
      <tr><td style="background:#12101c;padding:20px 28px;font-size:20px;font-weight:800;color:#f1eef5">
        <img src="${LOGO}" width="32" height="32" alt="" style="display:inline-block;width:32px;height:32px;border:0;vertical-align:middle;margin-right:10px"><span style="vertical-align:middle">UnTidl</span>
      </td></tr>
      <tr><td style="padding:28px">
        <h1 style="margin:0 0 6px;font-weight:700;font-size:20px;color:#f1eef5">${e(title)}</h1>
        <p style="margin:0 0 18px;font-size:14px;color:#9ca191">${e(subject)}</p>
        <p style="margin:0;font-size:15px;line-height:1.55;color:#dbd6e3">${e(body)}</p>
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
  return { subject: `${title} · ${subject}`.slice(0, 150), html, text };
}

function convertedEmail(who, username, newEmailMasked, lang) {
  const tr = lang === 'tr';
  if (who === 'new') {
    return tr
      ? noticeEmail('UnTidl hesabın artık bu e-posta adresini kullanıyor', [`@${username} hesabın 13 yaş ve üzeri hesaba dönüştürüldü ve artık bu e-posta adresini kullanıyor. Giriş kodları ve şifre sıfırlama e-postaları buraya gelecek.`, `Bunu sen yapmadıysan support@${SITE_HOST} adresine yaz.`])
      : noticeEmail('Your UnTidl account now uses this email', [`Your account @${username} was converted to a 13+ account and now uses this email address. Login codes and password resets will come here.`, `If you didn't do this, write to support@${SITE_HOST}.`]);
  }
  return tr
    ? noticeEmail('Çocuğunuzun UnTidl hesabı 13+ hesabına dönüştürüldü', [
      `@${username} kullanıcı adlı UnTidl hesabı, veli izniyle açılan 10–12 yaş hesabından 13 yaş ve üzeri hesaba dönüştürüldü.`,
      newEmailMasked ? `Hesap artık ${newEmailMasked} adresini kullanıyor; giriş kodları ve şifre sıfırlama e-postaları artık oraya gidecek.` : 'Hesap bu e-posta adresini kullanmaya devam ediyor; giriş kodları ve şifre sıfırlama e-postaları buraya gelmeye devam edecek.',
      `Bunu siz ya da çocuğunuz yapmadıysanız veya çocuğunuz henüz 13 yaşında değilse support@${SITE_HOST} adresine yazın.`])
    : noticeEmail("Your child's UnTidl account was converted to a 13+ account", [
      `The UnTidl account @${username}, made as a 10–12 account with your consent, was converted to a 13+ account.`,
      newEmailMasked ? `The account now uses ${newEmailMasked}; login codes and password resets will go there from now on.` : 'The account keeps using this email address; login codes and password resets will keep coming here.',
      `If you or your child didn't do this, or your child isn't 13 yet, write to support@${SITE_HOST}.`]);
}

module.exports = { send, received, codeEmail, ticketReplyEmail, ticketReceivedEmail, convertedEmail, enabled };
