// The Store: things for your profile, bought with Dalga and kept for good. What is sold:
//   frames   the frames that already have a price or a tier (frames:rule; bought ones go in users[id].frames)
//   effects  the moving profile effects, once the founder prices them (they also come with Tide Pro)
//   banners  pictures for the top of the profile, added by the founder
//   bundles  a few of the above together for less, added by the founder
//   D.settings.shop = { items: { id: { id, kind, name, price, image, members, at } }, meta: { key: { theme, color, price } }, slides: [{ id, title, image, theme }] }
//   users[id].shopItems = [key]   a key is 'frame:gold', 'effect:snow', 'banner:<id>' or 'bundle:<id>'
//   meta[key].name: the founder's own name for it in the Store; meta[key].hidden: taken out of the Store (not sold any
//   more; whoever has it keeps it and can still wear it; only the founder still sees it, marked, to put it back)
// A theme is any words the founder types, so new ones need nothing else. Colours are a fixed set, for the filter.
const COLORS = ['purple', 'blue', 'green', 'brown', 'yellow', 'orange', 'red', 'pink', 'white', 'black'];
const PICTURE_MAX = 6 * 1024 * 1024;
const MAX_PRICE = 10000;
// (the same groups as the frame picker, settings.js; a shared frame has its own)
const FRAME_GROUPS = {
  Rings: ['gold', 'emerald', 'rosegold', 'ice', 'pixel', 'sunset', 'rainbow', 'neon', 'fire', 'galaxy', 'ocean', 'diamond', 'lava', 'aurora', 'void'],
  Around: ['hearts', 'stars', 'sakura', 'flowers', 'leaves', 'snow', 'butterflies', 'music', 'bubbles', 'roses', 'clovers', 'ghosts', 'lightning'],
  'On top': ['cat', 'bunny', 'fox', 'horns', 'headphones', 'moon', 'bow', 'partyhat', 'witchhat', 'santa', 'sprout', 'crown', 'halo', 'wings'],
  Requested: ['pastel', 'thorns', 'polka', 'gothic', 'angel', 'greenstars', 'pixelcat', 'cherry', 'whiteflowers'],
  Legendary: ['eclipse', 'nebula', 'phoenix', 'prism', 'frostfire', 'sapphire', 'amethyst', 'ruby', 'topaz', 'jade', 'obsidian', 'celestial', 'solstice', 'tidal', 'thunder', 'venom', 'bloodmoon', 'starlight', 'quasar', 'supernova', 'borealis', 'sakuranight', 'goldleaf', 'platinum', 'opal', 'abyss', 'inferno', 'glacier', 'cyber', 'synthwave', 'vaporwave', 'holo', 'plasma', 'ember', 'twilight', 'midnight', 'spectrum', 'mythic', 'divine', 'dragon', 'koi', 'lotus', 'orchid', 'candy', 'bubblegum', 'mint', 'lagoon', 'sandstorm', 'meteor', 'cosmos'],
  'Pride flags': ['pride', 'trans', 'bi', 'lesbian', 'pan', 'nonbinary', 'ace', 'genderfluid', 'aro', 'aroace', 'agender', 'omni', 'gay', 'demiboy', 'demigirl'],
};
const groupOf = (k) => Object.keys(FRAME_GROUPS).find((g) => FRAME_GROUPS[g].includes(k)) || '';

module.exports = function shop({ D, store, fail, str, safety, imageData, releaseMedia, dalga, subs, FRAMES, EFFECTS, sharedOf, frameRule, frameOk, changed, io }) {
  const data = () => (D.settings.shop ||= { items: {}, meta: {}, slides: [] });
  const priceOf = (v) => Math.max(0, Math.min(MAX_PRICE, Math.round(Number(v)) || 0));
  const told = () => io.emit('shop:changed');

  /** everything, as one list */
  function all() {
    const { items, meta } = data();
    const frame = (k) => {
      const sh = sharedOf(k), r = frameRule(k);
      return { key: 'frame:' + k, kind: 'frame', frame: k, name: sh?.name || k.charAt(0).toUpperCase() + k.slice(1), group: sh?.group || groupOf(k), price: r.price, tier: r.tier, at: sh?.createdAt || 0, ...(sh ? { frameImg: sh.image, frameFit: sh.fit } : {}) };
    };
    const list = [
      ...FRAMES.map(frame),
      ...Object.keys(D.sharedFrames || {}).map((id) => frame('x:' + id)),
      ...EFFECTS.map((e) => ({ key: 'effect:' + e, kind: 'effect', effect: e, name: e.charAt(0).toUpperCase() + e.slice(1), group: 'Profile Effects', price: meta['effect:' + e]?.price || 0, tier: meta['effect:' + e]?.tier ?? 3, at: 0 })),
      ...Object.values(items).map((x) => ({ key: `${x.kind}:${x.id}`, kind: x.kind, name: x.name, price: x.price, tier: 0, at: x.at, image: x.image, members: x.members })),
    ];
    return list.map((x) => ({
      ...x, theme: meta[x.key]?.theme || x.group || '', tagline: meta[x.key]?.tagline || '', color: meta[x.key]?.color || '',
      ...(meta[x.key]?.name ? { name: meta[x.key].name, renamed: true } : {}), ...(meta[x.key]?.hidden ? { hidden: true } : {}),
    }));
  }
  const find = (key) => all().find((x) => x.key === key);
  const has = (uid, key) => {
    const u = D.users[uid];
    if (require('./lockdown').freeForever && u) return true; // (ReTidl: everything in the Store is everyone's, free)
    if (key.startsWith('frame:')) return !!u.frames?.includes(key.slice(6));
    return !!u.shopItems?.includes(key);
  };
  const give = (uid, key) => {
    const u = D.users[uid];
    if (has(uid, key)) return;
    if (key.startsWith('frame:')) (u.frames ||= []).push(key.slice(6)); else (u.shopItems ||= []).push(key);
  };
  const owned = (uid, list) => list.filter((x) => (x.kind === 'bundle' ? x.members.length && x.members.every((k) => has(uid, k)) : has(uid, x.key))).map((x) => x.key);

  subs.onEffectRule((e) => { const m = data().meta['effect:' + e]; return { tier: m?.tier ?? 3, price: m?.price || 0 }; });

  /** a gift code for something from the Store: what it gives is written in the code, so it works even if the thing stops being sold */
  const codeOf = (x) => (x.kind === 'frame' ? { frame: x.frame, frameName: x.name, frameImg: x.frameImg, frameFit: x.frameFit }
    : { shop: x.key, shopName: x.name, shopKind: x.kind, shopKeys: x.kind === 'bundle' ? x.members : [x.key] });
  dalga.onShopItem((uid, g) => {
    if (g.shopKeys.every((k) => has(uid, k))) fail('You already have this.');
    for (const k of g.shopKeys) give(uid, k);
    return { shop: g.shop, shopName: g.shopName };
  });

  /** what someone has, for staff: frames, things from the store, what they wear, their Dalga */
  const holdings = (target) => {
    const u = D.users[target], list = all();
    const named = (key) => list.find((x) => x.key === key)?.name || key.split(':').slice(1).join(':');
    return {
      items: [...(u.frames || []).map((k) => 'frame:' + k), ...(u.shopItems || [])].map((key) => ({ key, name: named(key), kind: key.split(':')[0] })),
      wearing: { frame: u.frame || '', banner: u.banner || '', effect: u.profileEffect || '' }, balance: dalga.balance(target),
    };
  };

  function attach(socket, on, uid) {
    const founder = (ev, fn) => on(ev, (d) => { if (!safety.isFounder(uid)) fail("You don't have permission to do that."); return fn(d); });

    on('shop:list', () => {
      const boss = safety.isFounder(uid), list = all();
      const u = D.users[uid];
      // (taken out of the Store: only the founder sees it; whoever has it still sees it as theirs)
      const shown = boss ? list : list.filter((x) => !x.hidden || has(uid, x.key));
      return {
        items: shown, owned: owned(uid, list), slides: data().slides, catPics: data().cats || {}, groups: Object.keys(FRAME_GROUPS), colors: COLORS, founder: boss,
        balance: dalga.balance(uid), dalga: dalga.allowed(uid), tier: subs.tierOf(uid),
        wearing: { frame: u.frame || '', banner: u.banner || '', effect: u.profileEffect || '' },
      };
    });
    on('shop:buy', (d) => {
      const key = str(d.key, 80), x = find(key);
      // (a free frame is "bought" for nothing: then it is yours, and in your frame picker)
      const free = !!x && x.kind === 'frame' && !x.price && !x.tier;
      if (x?.hidden) fail('This is not for sale.');
      if (!free && !dalga.allowed(uid)) fail('Dalga is not open yet.');
      if (!x || (!x.price && !free)) fail('This is not for sale.');
      const list = all();
      if (owned(uid, list).includes(key)) fail('You already have this.');
      if (x.price) dalga.spend(uid, x.price * dalga.UNIT, 'shop');
      for (const k of x.kind === 'bundle' ? x.members : [key]) give(uid, k);
      store.save();
      safety.log(uid, 'shop_buy', 'user', uid, '', `${x.name}, ${x.price} Dalga`);
      changed(uid);
      return { owned: owned(uid, all()), balance: dalga.balance(uid) };
    });
    // a code to give someone else, paid with Dalga
    on('shop:gift', (d) => {
      const key = str(d.key, 80), x = find(key);
      if (!dalga.allowed(uid)) fail('Dalga is not open yet.');
      if (!x || !x.price || x.hidden) fail('This is not for sale.');
      dalga.spend(uid, x.price * dalga.UNIT, 'shop_gift');
      safety.log(uid, 'shop_gift', 'user', uid, '', `${x.name}, ${x.price} Dalga`);
      changed(uid);
      return { ...subs.makeItem(uid, codeOf(x)), balance: dalga.balance(uid) };
    });
    // put something on, or take it off
    on('shop:use', (d) => {
      const key = str(d.key, 80), x = find(key), u = D.users[uid];
      if (!x || x.kind === 'bundle') fail('Choose something to wear.');
      if (x.kind === 'frame') {
        if (d.off) delete u.frame;
        else { if (!frameOk(uid, x.frame)) fail('This is not yours yet.'); u.frame = x.frame; }
      } else if (x.kind === 'effect') {
        if (d.off) delete u.profileEffect;
        else { if (!subs.effectOk(u, x.effect)) fail('This is not yours yet.'); u.profileEffect = x.effect; }
      } else {
        const old = u.banner;
        if (d.off) u.banner = null;
        else { if (!has(uid, key)) fail('This is not yours yet.'); u.banner = x.image; }
        if (old !== u.banner) releaseMedia(old); // (a picture the store still sells stays: it goes only when nothing mentions it)
      }
      store.save();
      changed(uid);
      return { wearing: { frame: u.frame || '', banner: u.banner || '', effect: u.profileEffect || '' } };
    });

    // the founder: add or change a banner or a bundle
    founder('shop:save', (d) => {
      const kind = d.kind === 'bundle' ? 'bundle' : 'banner', { items } = data();
      const id = str(d.id, 40), old = id ? items[id] : null;
      if (id && !old) fail('That is not in the store any more.');
      const name = str(d.name, 40);
      if (!name) fail('Give it a name.');
      const x = old || { id: store.id(), kind, at: Date.now() };
      x.name = name;
      x.price = priceOf(d.price);
      if (!x.price) fail('Give it a price.');
      if (d.image) { const was = x.image; x.image = imageData(d.image, PICTURE_MAX, uid); if (was !== x.image) releaseMedia(was); }
      if (kind === 'banner' && !x.image) fail('Choose a picture.');
      if (kind === 'bundle') {
        const known = new Set(all().filter((y) => y.kind !== 'bundle').map((y) => y.key));
        x.members = [...new Set(Array.isArray(d.members) ? d.members : [])].filter((k) => known.has(k)).slice(0, 8);
        if (x.members.length < 2) fail('A bundle needs at least 2 things.');
      }
      items[x.id] = x;
      setMeta(`${kind}:${x.id}`, d);
      store.save();
      safety.log(uid, 'shop_save', 'shop', x.id, '', `${x.name}, ${x.price} Dalga`);
      told();
      return { key: `${kind}:${x.id}` };
    });
    const setMeta = (key, d) => {
      const { meta } = data();
      const m = (meta[key] ||= {});
      m.theme = str(d.theme, 32);
      m.tagline = str(d.tagline, 60);
      m.color = COLORS.includes(d.color) ? d.color : '';
    };
    // the founder: the theme and colour of anything; the price of an effect (a frame's goes through frames:rule)
    founder('shop:meta', (d) => {
      const key = str(d.key, 80), x = find(key);
      if (!x) fail('That is not in the store any more.');
      setMeta(key, d);
      if (x.kind === 'effect') Object.assign(data().meta[key], { price: priceOf(d.price), tier: Math.max(0, Math.min(3, Math.round(Number(d.tier)) || 0)) });
      // (a frame's or an effect's name in the Store: empty = its own name again)
      if ('name' in d && (x.kind === 'frame' || x.kind === 'effect')) {
        const name = str(d.name, 40), m = data().meta[key];
        if (name) m.name = name; else delete m.name;
      }
      store.save();
      told();
      return {};
    });
    // the founder: take anything out of the Store (or put it back); nobody loses what they have
    founder('shop:hide', (d) => {
      const key = str(d.key, 80), x = find(key);
      if (!x) fail('That is not in the store any more.');
      const m = (data().meta[key] ||= {});
      if (d.hidden) m.hidden = true; else delete m.hidden;
      store.save();
      safety.log(uid, d.hidden ? 'shop_hide' : 'shop_unhide', 'shop', key, '', x.name);
      told();
      return {};
    });
    // the founder: gift cards for free, for anything in the store
    founder('shop:code', (d) => {
      const x = find(str(d.key, 80)), n = Math.max(1, Math.min(50, Math.round(Number(d.count)) || 1));
      if (!x) fail('That is not in the store any more.');
      const codes = Array.from({ length: n }, () => subs.makeItem(uid, codeOf(x)));
      safety.log(uid, 'shop_code', 'shop', x.key, '', `${n} × ${x.name}`);
      return { codes };
    });
    // staff: take things or Dalga away from someone (a scam, a chargeback, a mistake)
    const staffOnly = (ev, fn) => on(ev, (d) => { if (!safety.can(uid, 'cosmetics')) fail("You don't have permission to do that."); return fn(d); });
    const target = (d) => { const u = D.users[str(d.userId, 40)]; if (!u || u.deleted) fail('User not found.'); if (safety.isFounder(u.id) && !safety.isFounder(uid)) fail("You don't have permission to do that."); return u; };
    staffOnly('admin:cosmetics', (d) => holdings(target(d).id));
    // (taking things or Dalga away: only the founder; admins with "cosmetics" can look)
    staffOnly('admin:cosmetics:remove', (d) => {
      if (!safety.isFounder(uid)) fail('Only the founder can take things away.');
      const u = target(d), reason = str(d.reason, 300);
      const keys = new Set((Array.isArray(d.keys) ? d.keys : []).map((k) => str(k, 80)));
      const took = [];
      if (d.all) { for (const k of u.frames || []) keys.add('frame:' + k); for (const k of u.shopItems || []) keys.add(k); }
      for (const key of keys) {
        if (key.startsWith('frame:')) {
          const k = key.slice(6);
          if (!u.frames?.includes(k)) continue;
          u.frames = u.frames.filter((x) => x !== k);
          if (u.frame === k) delete u.frame;
        } else {
          if (!u.shopItems?.includes(key)) continue;
          u.shopItems = u.shopItems.filter((x) => x !== key);
          const x = find(key);
          if (key.startsWith('effect:') && u.profileEffect === key.slice(7) && !subs.effectOk(u, u.profileEffect)) delete u.profileEffect;
          if (key.startsWith('banner:') && x && u.banner === x.image) u.banner = null;
        }
        took.push(key);
      }
      // (worn things that came with nothing they still have: also off)
      if (d.wearing) { delete u.frame; delete u.profileEffect; }
      const n = Math.max(0, Math.round(Number(d.dalga)) || 0);
      const units = Math.min(n * dalga.UNIT, dalga.balance(u.id));
      if (units) dalga.spend(u.id, units, 'staff_remove');
      if (!took.length && !units && !d.wearing) fail('Choose what to take away.');
      store.save();
      safety.log(uid, 'cosmetics_remove', 'user', u.id, reason, [took.length ? `${took.length} item(s): ${took.join(', ')}` : '', units ? `${units / dalga.UNIT} Dalga` : '', d.wearing ? 'took off what they wore' : ''].filter(Boolean).join('; ').slice(0, 500));
      changed(u.id);
      return holdings(u.id);
    });
    founder('shop:delete', (d) => {
      const key = str(d.key, 80), { items, meta } = data(), id = key.split(':')[1], x = items[id];
      if (!x) fail('That is not in the store any more.');
      delete items[id];
      delete meta[key];
      for (const b of Object.values(items)) if (b.kind === 'bundle') b.members = b.members.filter((k) => k !== key);
      store.save();
      releaseMedia(x.image);
      safety.log(uid, 'shop_delete', 'shop', id, '', x.name);
      told(); // (people who bought it keep it: wearing it stays, it just is not sold any more)
      return {};
    });
    // the founder: a picture for the banner of a category (without one it is drawn)
    founder('shop:catpic', (d) => {
      const s = data(), theme = str(d.theme, 32), was = (s.cats ||= {})[theme];
      if (!theme) fail('Choose a category.');
      if (d.remove) delete s.cats[theme];
      else {
        s.cats[theme] = imageData(d.image, PICTURE_MAX, uid);
        if (!s.cats[theme]) fail('Choose a picture.');
      }
      store.save();
      if (was !== s.cats[theme]) releaseMedia(was);
      told();
      return {};
    });
    founder('shop:slide', (d) => {
      const s = data();
      if (d.remove) {
        const gone = s.slides.find((x) => x.id === d.remove);
        s.slides = s.slides.filter((x) => x !== gone);
        store.save();
        if (gone) releaseMedia(gone.image);
      } else {
        if (s.slides.length >= 6) fail('The store can show up to 6 of these.');
        const image = imageData(d.image, PICTURE_MAX, uid);
        if (!image) fail('Choose a picture.');
        s.slides.push({ id: store.id(), title: str(d.title, 60), image, theme: str(d.theme, 32) });
        store.save();
      }
      told();
      return {};
    });
  }
  return { attach };
};
