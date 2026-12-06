// The founder's switches for pausing parts of ReTidl (0.320.0). Flip a value to false, upload, restart: it comes back.
//   noSales      nothing can be bought with money: the Dalga packs and the Tide / supporter page are closed, every
//                new Stripe payment is refused (cancelling or managing a subscription still works)
//   englishOnly  the website, the app and the emails are in English only (/tr pages go to /en)
// The website and the phone app read these from the server (me.salesPaused) or keep their own copy of englishOnly
// (public/js/i18n.js ENGLISH_ONLY, mobile/src/lib/config.js ENGLISH_ONLY): change those too.
//   maintenance  the whole site and app show "Bakım Modu" (only the payment, email and age-check webhooks stay
//                open). The founder gets in with the bypass link the server writes in its log at start
//                ([bakım] bypass: …), which leaves a cookie for 30 days
module.exports = {
  noSales: true,
  englishOnly: false, // (ReTidl: every language is on)
  maintenance: false,
};
