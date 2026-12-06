// DM streaks and the streak pet.
//
// A streak counts the days in a row on which BOTH people of a DM sent at least one message (days are Türkiye
// days, like the awards). Miss a day and it starts again from 1.
//   channel.streak = { count, day, best, sent: { uid: day } }
//     day   the last day both wrote ("2026-10-13"); the streak is alive while that is today or yesterday
//     sent  the last day each of them wrote, so the app can say who is still missing today
// The two also share a pet that grows with the streak. Either of them can change how it looks and what it is
// called; both see the same pet.
//   channel.pet = { kind, name, color, hat }
// Both live on the channel, which the app already receives, so there is nothing extra to load.
// Things worth telling the other person are also written into the chat as small notices (like "X joined"):
//   pet_name (content = the new name), pet_look, streak (content = the day reached), streak_end (content = how long it was),
//   streak_freeze (content = the streak that was saved; the author is whose freeze was used)
//   streak_lost (content = the streak that was lost: either of them can use a streak freeze on it for 24 hours)
// A streak freeze is never spent by itself: when a streak of 3 days or more dies (a whole day missed), the chat says
// so with a button, and whichever of the two taps it within 24 hours spends one of THEIR freezes on it:
//   channel.streak.lost = { count, at, until }   (count: the streak that was lost; after `until` it's over for good)
// Saved, the days come back (and any days they kept writing meanwhile are added). Not saved: "the streak ended".
const dayKey = (ts = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(ts));

const KINDS = ['cat', 'dog', 'fox', 'bunny', 'panda', 'frog', 'penguin', 'dragon', 'unicorn', 'hamster', 'bear', 'tiger'];
const HATS = ['', 'crown', 'tophat', 'cap', 'bow', 'glasses', 'party'];
const GOLD_HATS = ['gem', 'headphones', 'grad', 'halo', 'rainbow', 'fire']; // only someone on the Tide Pro tier can put these on

const MILESTONES = new Set([3, 7, 14, 30, 50, 100, 200, 365, 500, 1000]); // days that get a notice (3, 7, 14, 30, 100: the pet grows)

module.exports = function streaks({ D, store, toUsers, fail, str, safety, addMessage, useFreeze, perks }) {
  const tell = (c) => toUsers(c.recipients, 'channel', { channel: c });

  /** a real message was sent in a DM by `uid` */
  function onMessage(c, uid) {
    if (c?.type !== 'dm') return;
    const today = dayKey();
    const s = (c.streak ||= { count: 0, day: null, best: 0, sent: {} });
    if (check(c)) { store.save(); tell(c); }
    if (s.sent[uid] === today && s.day === today) return; // already counted today
    const first = s.sent[uid] !== today;
    s.sent[uid] = today;
    const both = c.recipients.every((id) => s.sent[id] === today);
    if (both && s.day !== today) {
      const kept = s.day === dayKey(Date.now() - 86400e3);
      s.count = (kept ? s.count : 0) + 1;
      s.day = today;
      s.best = Math.max(s.best || 0, s.count);
      if (MILESTONES.has(s.count)) addMessage?.(c.id, { authorId: uid, type: 'streak', content: String(s.count) });
    }
    if (first || both) { store.save(); tell(c); }
  }

  /**
   * a streak that died: lost (3 days or more: 24 hours to save it with a freeze), or just over (shorter); a lost one
   * whose 24 hours ran out: over for good. True when something changed.
   */
  function check(c, now = Date.now()) {
    const s = c.streak;
    if (!s) return false;
    let changed = false;
    if (s.count >= 1 && s.day && s.day < dayKey(now - 86400e3) && !s.lost) {
      if (s.count >= 3) {
        s.lost = { count: s.count, at: now, until: now + 24 * 3600e3 };
        addMessage?.(c.id, { authorId: c.recipients[0], type: 'streak_lost', content: String(s.count) });
      }
      s.count = 0;
      changed = true;
    }
    if (s.lost && now > s.lost.until) {
      addMessage?.(c.id, { authorId: c.recipients[0], type: 'streak_end', content: String(s.lost.count) });
      delete s.lost;
      changed = true;
    }
    return changed;
  }
  // (streaks die at midnight, Türkiye time, whether anyone writes or not: looked at every 10 minutes)
  setInterval(() => {
    let any = false;
    for (const c of Object.values(D.channels)) if (c.type === 'dm' && c.streak && check(c)) { any = true; tell(c); }
    if (any) store.save();
  }, 10 * 60e3).unref();

  function attach(socket, on, uid) {
    // "Use your streak freeze" on a lost streak: one of MY freezes, within its 24 hours
    on('streak:freeze', (d) => {
      const c = D.channels[d.channelId];
      if (c?.type !== 'dm' || !c.recipients.includes(uid)) fail('Channel not found.');
      if (check(c)) { store.save(); tell(c); }
      const s = c.streak;
      if (!s?.lost) fail('The time to save this streak has run out.');
      if (!useFreeze?.([uid])) fail('You have no streak freezes left this month.');
      const total = s.lost.count + (s.count || 0);
      if (!s.count) s.day = dayKey(Date.now() - 86400e3); // (alive again: write today to keep it going)
      s.count = total;
      s.best = Math.max(s.best || 0, total);
      delete s.lost;
      store.save();
      tell(c);
      addMessage?.(c.id, { authorId: uid, type: 'streak_freeze', content: String(total) });
      return { ok: true, count: total };
    });
    on('pet:set', (d) => {
      const c = D.channels[d.channelId];
      if (c?.type !== 'dm' || !c.recipients.includes(uid)) fail('Channel not found.');
      safety.checkNotMuted(uid);
      const name = str(d.name, 20).replace(/\s+/g, ' ');
      const old = c.pet || {};
      c.pet = {
        kind: KINDS.includes(d.kind) ? d.kind : c.pet?.kind || 'cat',
        name,
        color: /^#[0-9a-f]{6}$/i.test(d.color || '') ? d.color.toLowerCase() : c.pet?.color || '#8b5cf6',
        hat: HATS.includes(d.hat) ? d.hat : GOLD_HATS.includes(d.hat) && (d.hat === old.hat || perks?.(uid)?.font) ? d.hat : '', // (an Tide Pro accessory stays on when the other person saves the pet)
        by: uid, at: Date.now(),
      };
      store.save();
      tell(c);
      // tell the other person in the chat what changed
      if (name !== (old.name || '')) addMessage?.(c.id, { authorId: uid, type: 'pet_name', content: name });
      if (c.pet.kind !== (old.kind || 'cat') || c.pet.hat !== (old.hat || '') || c.pet.color !== (old.color || '#8b5cf6')) addMessage?.(c.id, { authorId: uid, type: 'pet_look' });
    });
  }

  return { onMessage, attach };
};
