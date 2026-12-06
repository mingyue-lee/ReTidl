// Announcements from the ReTidl team (Home → Announcements). Staff write them in the Admin Panel.
//   D.announcements = [{ id, title, body, image, pinned, by, at, editedAt }]
//   users[id].annSeen = time of the newest announcement they've seen (pop-ups on login show the ones after it)

module.exports = function announcements(ctx) {
  const { D, store, io, fail, str, imageData, safety } = ctx;
  D.announcements ||= [];

  const sorted = () => D.announcements.slice().sort((a, b) => (b.pinned - a.pinned) || b.at - a.at);
  const shape = (a) => ({ id: a.id, title: a.title, body: a.body, image: a.image || null, pinned: !!a.pinned, at: a.at, editedAt: a.editedAt || null });
  const announce = () => io.emit('announcements', { latest: latest() });
  const latest = () => Math.max(0, ...D.announcements.map((a) => a.at));

  function attach(socket, on, uid) {
    on('announcements:list', () => ({ announcements: sorted().map(shape) }));
    // pop-ups on login: the ones you haven't seen yet, oldest first. New accounts only get the last 2 weeks.
    on('announcements:unseen', (d) => {
      const u = D.users[uid];
      const since = Math.max(u.annSeen ?? Date.now() - 14 * 86400e3, Number(d?.since) || 0);
      return { announcements: D.announcements.filter((a) => a.at > since).sort((a, b) => a.at - b.at).slice(-5).map(shape) };
    });
    on('announcements:seen', (d) => {
      const u = D.users[uid];
      const at = Math.min(Number(d?.at) || 0, Date.now());
      if (at > (u.annSeen || 0)) { u.annSeen = at; store.save(); }
    });

    const staff = (ev, fn) => on(ev, (d) => {
      if (!safety.can(uid, 'announcements')) fail("You don't have permission to do that.");
      return fn(d);
    });
    staff('announcements:save', (d) => {
      const old = d.id ? D.announcements.find((a) => a.id === d.id) : null;
      if (d.id && !old) fail('Announcement not found.');
      const title = str(d.title, 150);
      const body = typeof d.body === 'string' ? d.body.slice(0, 5000).trim() : '';
      if (!title) fail('Please add a title.');
      const fields = { title, body, pinned: !!d.pinned, image: 'image' in d ? imageData(d.image, 3 * 1024 * 1024, uid) : old?.image || null };
      if (old) Object.assign(old, fields, { editedAt: Date.now() });
      else D.announcements.push({ id: store.id(), ...fields, by: uid, at: Date.now() });
      if (D.announcements.length > 200) D.announcements.splice(0, D.announcements.length - 200);
      store.save();
      safety.log(uid, old ? 'announcement_edit' : 'announcement_create', 'announcement', old?.id || D.announcements[D.announcements.length - 1].id, '', title);
      announce();
    });
    staff('announcements:delete', (d) => {
      const a = D.announcements.find((x) => x.id === d.id);
      if (!a) fail('Announcement not found.');
      D.announcements = D.announcements.filter((x) => x !== a);
      store.save();
      safety.log(uid, 'announcement_delete', 'announcement', a.id, '', a.title);
      announce();
    });
  }
  return { attach, latest };
};
