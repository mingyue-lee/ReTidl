// The founder's switches for pausing parts of ReTidl (0.320.0). Flip a value to false, upload, restart: it comes back.
//   noSales      nothing can be bought with money: the Dalga packs and the Tide / supporter page are closed, every
//                new Stripe payment is refused (cancelling or managing a subscription still works)
//   englishOnly  the website, the app and the emails are in English only (/tr pages go to /en)
// The website and the phone app read these from the server (me.salesPaused) or keep their own copy of englishOnly
// (public/js/i18n.js ENGLISH_ONLY, mobile/src/lib/config.js ENGLISH_ONLY): change those too.
//   maintenance  the whole site and app show "Bakım Modu" (only the payment, email and age-check webhooks stay
//                open). The founder gets in with the bypass link the server writes in its log at start
//                ([bakım] bypass: …), which leaves a cookie for 30 days
//   freeForever  (ReTidl) everything is free, for everyone, forever: every perk of the top tier (Tide Pro) without a
//                subscription, and everything in the Store (frames, effects, packs, boosts, more stickers) costs nothing.
//                The Tide page, the Dalga packs and the Paid Services Terms are gone with it
//   noWave       (ReTidl) no Wave (Dalga) in the app: its page, its menu entries, tips, gifts and commissions are hidden
module.exports = {
  freeForever: true,
  noWave: true, // (ReTidl: no Wave page, tips, gifts or commissions in the app)
  noSales: true,
  englishOnly: false, // (ReTidl: every language is on)
  maintenance: false,
};
