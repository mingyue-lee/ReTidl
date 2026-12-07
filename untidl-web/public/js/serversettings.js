// Server Settings: overview, roles & permissions, members, bans.
import { plainEmoji } from './markdown.js';
import { voiceMutedIn, voiceMute } from './actions.js';
import { S, user, uname, staffCan, nameHTML, tickHTML } from './state.js';
import { req } from './net.js';
import { $, esc, avatar, toast, pickFile, readImage, initials } from './util.js';
import { icon } from './icons.js';
import { confirmModal, menu, modal } from './ui.js';
import { t } from './i18n.js';
import { openLayer } from './layer.js';
import { banned } from './banfire.js';
import { PERMS, can, rank, roleRank, rolesOf, hoisted, outranks, timeoutUntil } from './perms.js';
import { LOCALE } from './i18n.js';
import { vanityHTML, onVanityClick } from './qr.js';

const COLORS = ['#1abc9c', '#2ecc71', '#3498db', '#9b59b6', '#e91e63', '#f1c40f', '#e67e22', '#e74c3c', '#95a5a6', '#607d8b',
  '#11806a', '#1f8b4c', '#206694', '#71368a', '#ad1457', '#c27c0e', '#a84300', '#992d22', '#979c9f', '#546e7a'];

let current = null;


/** Overview → System messages: "… joined the server" and "… boosted the server", each on or off and where it goes */
function sysMsgsHTML(s) {
  const o = s.sysMsgs || {};
  const chans = s.channels.map((id) => S.channels[id]).filter((c) => c?.type === 'text');
  const first = chans[0];
  const row = (k, label, desc) => {
    const on = o[k] !== false;
    const cur = o[k + 'Channel'] && chans.some((c) => c.id === o[k + 'Channel']) ? o[k + 'Channel'] : '';
    return `<div class="sys-row">
      <label class="toggle-row"><div><div class="tr-label">${esc(t(label))}</div><div class="tr-desc">${esc(t(desc))}</div></div><input type="checkbox" data-sys="${k}" ${on ? 'checked' : ''}><span class="switch"></span></label>
      <select class="input" data-sys="${k}Channel" ${on ? '' : 'disabled'}>
        <option value="">${esc(t('The first text channel'))}${first ? ` (#${esc(first.name)})` : ''}</option>
        ${chans.map((c) => `<option value="${esc(c.id)}" ${c.id === cur ? 'selected' : ''}>#${esc(c.name)}</option>`).join('')}
      </select>
    </div>`;
  };
  return `<div class="settings-divider"></div>
    <h3>${esc(t('System Messages'))}</h3>
    ${row('join', 'Send a message when someone joins', '"… joined the server." in the channel you pick.')}
    ${row('boost', 'Send a message when someone boosts this server', '"… boosted the server!" in the channel you pick, and the new level when it goes up.')}`;
}

export function openServerSettings(serverId, initial) {
  current?.close();
  const srv = () => S.servers[serverId];
  let selectedRole = null;
  let memberQuery = '';

  const L = (current = openLayer({
    title: 'Server Settings',
    initial: initial || (can(srv(), 'manageServer') ? 'overview' : can(srv(), 'manageRoles') ? 'roles' : 'members'),
    sections: () => {
      const s = srv();
      if (!s) { setTimeout(() => L.close()); return []; }
      const items = [
        (can(s, 'manageServer') || staffCan('vanity')) && ['overview', 'Overview'],
        can(s, 'manageRoles') && ['roles', 'Roles'],
        can(s, 'manageServer') && ['onboarding', 'Onboarding'],
        (can(s, 'manageRoles') || can(s, 'kickMembers') || can(s, 'banMembers')) && ['members', 'Members'],
        can(s, 'banMembers') && ['bans', 'Bans', { badge: s.inbox?.appeals || 0 }],
        can(s, 'manageServer') && ['emoji', 'Emoji'],
        can(s, 'manageServer') && ['stickers', 'Stickers'],
        can(s, 'manageServer') && ['sounds', 'Sounds'],
        can(s, 'manageServer') && ['whitelist', 'Whitelist', { badge: s.inbox?.requests || 0 }],
        can(s, 'manageServer') && ['bots', 'Bots'],
        ['boost', 'Server Boost'],
      ].filter(Boolean);
      const groups = [[esc(s.name), items]];
      if (s.ownerId === S.me.id) groups.push(['', [['delete', 'Delete Server', { danger: true }]]]);
      return groups;
    },
    onNav: (id) => {
      if (id !== 'delete') return true;
      import('./actions.js').then((m) => m.deleteServer(serverId));
      return false;
    },
    pages: {
      bots(page) { import('./bots.js').then((m) => m.serverBotsPage(page, serverId)); },
      onboarding(page) { import('./serveronboard.js').then((m) => m.onboardingPage(page, serverId)); },
      boost(page) { import('./boosts.js').then((m) => m.boostPage(page, serverId)); },
      overview(page) {
        const s = srv();
        let newIcon, newBanner;
        page.innerHTML = `<h2>${t('Server Overview')}</h2>
          <div class="settings-row">
            <div class="upload-circle big" data-act="icon">${s.icon ? `<img src="${esc(s.icon)}">` : `<div class="upload-inner"><span class="big-initials">${esc(initials(s.name))}</span></div>`}<span class="upload-plus">${icon('image', 14)}</span></div>
            <div class="grow">
              <p class="field-hint">${t('We recommend an image of at least 512x512 for the server.')}</p>
              <button type="button" class="btn btn-grey btn-sm" data-act="upload">${t('Upload Image')}</button>
              ${s.icon ? `<button type="button" class="btn-link" data-act="remove">${t('Remove')}</button>` : ''}
            </div>
          </div>
          ${can(s, 'manageServer') ? `<label class="field-label">${t('Server Banner')}</label>
          <div class="srv-banner-edit" data-act="banner">${s.banner ? `<img src="${esc(s.banner)}" alt="">` : `<span>${icon('image', 22)} ${t('Add a banner')}</span>`}</div>
          <p class="field-hint">${t('A wide picture shown behind the server name above the channels, and on the server card in Discover. About 960x540 works well.')}</p>
          <div class="row-gap"><button type="button" class="btn btn-grey btn-sm" data-act="banner">${t('Upload Image')}</button><button type="button" class="btn-link" data-act="rm-banner" ${s.banner ? '' : 'hidden'}>${t('Remove Banner')}</button></div>` : ''}
          <label class="field-label">${t('Server Name')}</label>
          <input class="input" name="name" maxlength="100" value="${esc(s.name)}">
          ${can(s, 'manageServer') ? `<div class="settings-divider"></div>
          <label class="toggle-row ${s.noPublic ? 'disabled' : ''}"><div><div class="tr-label">${t('Public server')}</div><div class="tr-desc">${t('Show this server in Discover (the compass on the left). Anyone can find it there and join without an invite.')}</div></div><input type="checkbox" name="public" ${s.public ? 'checked' : ''} ${s.noPublic ? 'disabled' : ''}><span class="switch"></span></label>
          ${s.noPublic ? `<p class="field-hint danger-text">${icon('warning', 14)} ${t('ReTidl has turned off public listing for this server.')}</p>` : ''}
          <label class="field-label">${t('Description')}</label>
          <textarea class="input" name="description" rows="2" maxlength="200" data-custom-emoji placeholder="${esc(t('What is this server about? Shown in Discover.'))}">${esc(plainEmoji(s.description || ''))}</textarea>
          <p class="field-hint">${t('A server with its whitelist on is not listed, even when it is public.')}</p>` : ''}
          <div class="ss-save"><button class="btn btn-brand btn-sm" data-act="save">${t('Save Changes')}</button></div>
          ${can(s, 'manageServer') ? sysMsgsHTML(s) : ''}
          ${staffCan('vanity') || (can(s, 'manageServer') && s.boost?.perks?.vanity) ? `<div class="settings-divider"></div>${vanityHTML(s, { boost: !staffCan('vanity') })}` : ''}`;
        // the public switch works the moment it is flipped (no "Save" needed)
        page.onchange = async (e) => {
          // system messages: saved the moment they change
          const sm = e.target.dataset.sys;
          if (sm) {
            const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
            const r = await req('server:update', { serverId, sysMsgs: { [sm]: v } });
            if (r.error) { if (e.target.type === 'checkbox') e.target.checked = !v; return toast(t(r.error), 'error'); }
            if (e.target.type === 'checkbox') e.target.closest('.sys-row')?.querySelector('select')?.toggleAttribute('disabled', !v);
            return toast(t('Saved'));
          }
          if (!e.target.matches('[name=public]')) return;
          const r = await req('server:update', { serverId, public: e.target.checked });
          if (r.error) { e.target.checked = !e.target.checked; return toast(r.error, 'error'); }
          toast(t(e.target.checked ? 'This server is now public: it shows in Discover.' : 'This server is no longer public.'));
        };
        page.oninput = (e) => { if (e.target.matches('[data-vanity]')) e.target.value = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''); };
        page.onclick = async (e) => {
          if (await onVanityClick(e, serverId, () => setTimeout(() => L.render(), 150))) return;
          const act = e.target.closest('[data-act]')?.dataset.act;
          if (act === 'icon' || act === 'upload') {
            const anim = !!s.boost?.perks?.animatedIcon;
            const [file] = await pickFile('image/*', false, anim ? null : { aspect: 1, title: 'Crop Server Icon' });
            if (!file) return;
            newIcon = (await readImage(file, 256, { square: true, ...(anim ? { keepGifUnder: 1.5e6, gifSquare: true } : {}) })).url;
            $('[data-act=icon]', page).innerHTML = `<img src="${newIcon}">`;
          }
          if (act === 'banner') {
            const anim = !!s.boost?.perks?.animatedBanner;
            const [file] = await pickFile('image/*', false, anim ? null : { aspect: 16 / 9, title: 'Crop Banner' });
            if (!file) return;
            newBanner = (await readImage(file, 1920, { keepGifUnder: anim ? 2.5e6 : 0, quality: 0.92 })).url;
            $('.srv-banner-edit', page).innerHTML = `<img src="${newBanner}" alt="">`;
            $('[data-act=rm-banner]', page).hidden = false;
            return toast(t('Press "Save Changes" to keep the new banner.'));
          }
          if (act === 'rm-banner') { newBanner = null; $('.srv-banner-edit', page).innerHTML = `<span>${icon('image', 22)} ${t('Add a banner')}</span>`; $('[data-act=rm-banner]', page).hidden = true; }
          if (act === 'remove') { newIcon = null; $('[data-act=icon]', page).innerHTML = `<div class="upload-inner"><span class="big-initials">${esc(initials(s.name))}</span></div>`; }
          if (act === 'save') {
            const pub = $('[name=public]', page);
            const r = await req('server:update', { serverId, name: $('[name=name]', page).value, ...(newIcon !== undefined ? { icon: newIcon } : {}), ...(newBanner !== undefined ? { banner: newBanner } : {}), ...(pub ? { public: pub.checked, description: $('[name=description]', page).value } : {}) });
            if (r.error) return toast(r.error, 'error');
            toast(t('Changes saved'));
            L.render();
          }
        };
      },

      roles(page) {
        const s = srv();
        const myRank = rank(s, S.me.id);
        const roles = s.roles || [];
        if (selectedRole !== 'everyone' && !roles.some((r) => r.id === selectedRole)) selectedRole = roles[0]?.id || 'everyone';
        const role = selectedRole === 'everyone' ? { id: 'everyone', name: '@everyone', color: null, perms: s.everyonePerms || [] } : roles.find((r) => r.id === selectedRole);
        const editable = role.id === 'everyone' ? can(s, 'manageRoles') : roleRank(s, role.id) < myRank;
        const count = (rid) => s.members.filter((m) => (s.memberRoles?.[m] || []).includes(rid)).length;
        page.innerHTML = `<h2>${t('Roles')}</h2>
          <p class="field-hint" style="margin:-8px 0 16px">${t('Use roles to group your server members and give them permissions. Roles higher in the list can manage the ones below them.')}</p>
          <div class="roles-wrap">
            <div class="roles-list">
              <button class="btn btn-brand btn-sm btn-block" data-act="create">${icon('plus', 16)} ${t('Create Role')}</button>
              ${roles.map((r, i) => `<div class="role-item ${r.id === selectedRole ? 'active' : ''}" data-role="${r.id}">
                <span class="role-dot" style="background:${r.color || 'var(--muted)'}"></span><span class="role-name" data-nt>${esc(r.name)}</span><small>${count(r.id)}</small>
                ${roleRank(s, r.id) < myRank ? `<span class="role-move"><button data-move="up" data-rid="${r.id}" ${i === 0 || roleRank(s, roles[i - 1].id) >= myRank ? 'disabled' : ''} aria-label="Move up">${icon('chevronDown', 14, 'flip-y')}</button><button data-move="down" data-rid="${r.id}" ${i === roles.length - 1 ? 'disabled' : ''} aria-label="Move down">${icon('chevronDown', 14)}</button></span>` : `<span class="role-lock" data-tip="${t('This role is above or equal to your highest role')}">${icon('lock', 14)}</span>`}
              </div>`).join('')}
              <div class="role-item ${selectedRole === 'everyone' ? 'active' : ''}" data-role="everyone"><span class="role-dot" style="background:var(--muted)"></span><span class="role-name">@everyone</span><small>${s.members.length}</small></div>
            </div>
            <div class="role-edit">
              ${role.id === 'everyone' ? `<h3>@everyone</h3><p class="field-hint">${t('These permissions apply to every member of the server.')}</p>` : `
                <label class="field-label">${t('Role Name')}</label>
                <input class="input" name="rname" maxlength="50" value="${esc(role.name)}" ${editable ? '' : 'disabled'}>
                <label class="field-label">${t('Role Color')}</label>
                <div class="role-colors">
                  <button class="rc ${!role.color ? 'active' : ''}" data-color="" style="background:var(--muted)" ${editable ? '' : 'disabled'} data-tip="${t('Default')}"></button>
                  ${COLORS.map((c) => `<button class="rc ${role.color === c ? 'active' : ''}" data-color="${c}" style="background:${c}" ${editable ? '' : 'disabled'}></button>`).join('')}
                  <label class="rc custom" data-tip="${t('Custom color')}" style="background:${role.color && !COLORS.includes(role.color) ? role.color : 'transparent'}">${icon('edit', 14)}<input type="color" value="${role.color || '#99aab5'}" ${editable ? '' : 'disabled'}></label>
                </div>`}
              ${role.id === 'everyone' ? '' : `<label class="field-label">${t('Role Icon')} ${s.boost?.perks?.roleIcons ? '' : `<span class="bst-need">${icon('gem', 12)} ${t('Level 2')}</span>`}</label>
                <div class="role-icon-row">${role.icon ? `<img class="role-ic big" src="${esc(role.icon)}" alt="">` : ''}<button type="button" class="btn btn-grey btn-sm" data-act="role-icon" ${editable && s.boost?.perks?.roleIcons ? '' : 'disabled'}>${t(role.icon ? 'Change' : 'Upload Image')}</button>${role.icon && editable ? `<button type="button" class="btn-link" data-act="role-icon-rm">${t('Remove')}</button>` : ''}</div>`}
              ${role.id === 'everyone' ? '' : `<label class="toggle-row ${editable ? '' : 'disabled'}" style="margin-top:12px"><div><div class="tr-label">${t('Display role members separately from online members')}</div><div class="tr-desc">${t('Online members with this role get their own group in the member list.')}</div></div><input type="checkbox" data-hoist ${hoisted(role) ? 'checked' : ''} ${editable ? '' : 'disabled'}><span class="switch"></span></label>`}
              ${role.id === 'everyone' ? '' : `<label class="toggle-row ${editable ? '' : 'disabled'}" style="margin-top:12px"><div><div class="tr-label">${t('Allow anyone to @mention this role')}</div><div class="tr-desc">${t('Members can tag @{name} to notify everyone who has it. People allowed to use @everyone can always tag it.', { name: esc(role.name) })}</div></div><input type="checkbox" data-mentionable ${role.mentionable ? 'checked' : ''} ${editable ? '' : 'disabled'}><span class="switch"></span></label>`}
              <h3 class="perm-h">${t('Permissions')}</h3>
              ${PERMS.filter(([k]) => !(role.id === 'everyone' && k === 'administrator')).map(([k, label, desc]) => {
                const mine = can(s, k);
                return `<label class="toggle-row ${editable && mine ? '' : 'disabled'}"><div><div class="tr-label">${t(label)}</div><div class="tr-desc">${t(desc)}</div></div><input type="checkbox" data-perm="${k}" ${role.perms.includes(k) ? 'checked' : ''} ${editable && mine ? '' : 'disabled'}><span class="switch"></span></label>`;
              }).join('')}
              ${role.id !== 'everyone' && editable ? `<div class="settings-divider"></div><button class="btn btn-red-outline btn-sm" data-act="delete-role">${t('Delete Role')}</button>` : ''}
            </div>
          </div>`;
        const update = async (patch) => {
          const r = await req('role:update', { serverId, roleId: role.id, ...patch });
          if (r.error) toast(r.error, 'error');
          L.render();
        };
        page.onclick = async (e) => {
          const mv = e.target.closest('[data-move]');
          if (mv) {
            const r = await req('role:move', { serverId, roleId: mv.dataset.rid, dir: mv.dataset.move });
            if (r.error) toast(r.error, 'error');
            return L.render();
          }
          const ri = e.target.closest('[data-role]');
          if (ri) { selectedRole = ri.dataset.role; return L.render(); }
          const act = e.target.closest('[data-act]')?.dataset.act;
          if (act === 'create') {
            const r = await req('role:create', { serverId, name: t('new role') });
            if (r.error) return toast(r.error, 'error');
            selectedRole = r.roleId;
            return L.render();
          }
          if (act === 'delete-role') {
            if (!(await confirmModal({ title: t('Delete Role'), body: t('Are you sure you want to delete the {name} role? Members will lose it.', { name: `<b>${esc(role.name)}</b>` }), submit: 'Delete', danger: true }))) return;
            const r = await req('role:delete', { serverId, roleId: role.id });
            if (r.error) toast(r.error, 'error');
            selectedRole = null;
            return L.render();
          }
          const c = e.target.closest('[data-color]');
          if (c && !c.disabled) update({ color: c.dataset.color || null });
          if (act === 'role-icon') {
            const [file] = await pickFile('image/*', false, { aspect: 1, title: t('Role Icon') });
            if (!file) return;
            const img = await readImage(file, 64, { square: true }).catch(() => null);
            if (!img) return toast(t('That file is not a picture we can read.'), 'error');
            return update({ icon: img.url });
          }
          if (act === 'role-icon-rm') return update({ icon: null });
        };
        page.onchange = (e) => {
          if (e.target.name === 'rname') update({ name: e.target.value });
          if (e.target.type === 'color') update({ color: e.target.value });
          if (e.target.matches('[data-mentionable]')) update({ mentionable: e.target.checked });
          if (e.target.matches('[data-hoist]')) update({ hoist: e.target.checked });
          const p = e.target.dataset.perm;
          if (p) {
            const set = new Set(role.perms);
            e.target.checked ? set.add(p) : set.delete(p);
            update({ perms: [...set] });
          }
        };
      },

      members(page) {
        const s = srv();
        const draw = () => {
          const q = memberQuery.toLowerCase();
          const list = s.members.map(user).filter((u) => !q || uname(u).toLowerCase().includes(q) || u.username.includes(q))
            .sort((a, b) => rank(s, b.id) - rank(s, a.id) || uname(a).localeCompare(uname(b)));
          $('.mem-list', page).innerHTML = list.map((u) => {
            const roles = rolesOf(s, u.id);
            const canRoles = can(s, 'manageRoles') && (u.id === S.me.id || outranks(s, S.me.id, u.id));
            const canMod = u.id !== S.me.id && outranks(s, S.me.id, u.id) && (can(s, 'kickMembers') || can(s, 'banMembers'));
            return `<div class="mem-row" data-uid="${u.id}">
              ${avatar(u, 36)}
              <div class="mem-info"><b data-nt>${nameHTML(u)}${u.id === s.ownerId ? ` <span class="crown" data-tip="${t('Server Owner')}">${icon('crown', 14)}</span>` : ''}</b><small data-nt>${esc(u.username)}</small></div>
              <div class="mem-roles">${roles.map((r) => `<span class="role-chip" style="--rc:${r.color || 'var(--muted)'}"><i></i><span data-nt>${esc(r.name)}</span>${canRoles && roleRank(s, r.id) < rank(s, S.me.id) ? `<button data-unrole="${r.id}" aria-label="Remove role">${icon('close', 12)}</button>` : ''}</span>`).join('')}
                ${canRoles ? `<button class="role-add" data-addrole data-tip="${t('Add Role')}">${icon('plus', 14)}</button>` : ''}</div>
              ${canMod ? `<button class="mem-more" data-memmenu aria-label="More">${icon('more', 18)}</button>` : '<span class="mem-more"></span>'}
            </div>`;
          }).join('') || `<div class="field-hint">${t('No members match your search.')}</div>`;
        };
        page.innerHTML = `<h2>${t('Server Members')}</h2>
          <input class="input mem-search" placeholder="${t('Search members')}" value="${esc(memberQuery)}">
          <div class="mem-list"></div>`;
        draw();
        page.oninput = (e) => { if (e.target.classList.contains('mem-search')) { memberQuery = e.target.value; draw(); } };
        const setRoles = async (uid, ids) => {
          const r = await req('member:roles', { serverId, userId: uid, roleIds: ids });
          if (r.error) toast(r.error, 'error');
          draw();
        };
        page.onclick = (e) => {
          const row = e.target.closest('[data-uid]');
          if (!row) return;
          const uid = row.dataset.uid;
          const current = s.memberRoles?.[uid] || [];
          const un = e.target.closest('[data-unrole]');
          if (un) return setRoles(uid, current.filter((id) => id !== un.dataset.unrole));
          const add = e.target.closest('[data-addrole]');
          if (add) {
            const r = add.getBoundingClientRect();
            const opts = (s.roles || []).filter((x) => !current.includes(x.id) && roleRank(s, x.id) < rank(s, S.me.id));
            if (!opts.length) return toast(t('There are no roles you can give.'));
            return menu(r.left, r.bottom + 4, opts.map((x) => ({ html: `<div class="ctx-item"><span class="role-dot" style="background:${x.color || 'var(--muted)'}"></span><span data-nt>${esc(x.name)}</span></div>`, bind: (n) => (n.onclick = () => { n.closest('.ctx-menu')?.remove(); setRoles(uid, [...current, x.id]); }) })));
          }
          if (e.target.closest('[data-memmenu]')) {
            const r = e.target.closest('[data-memmenu]').getBoundingClientRect();
            menu(r.left - 150, r.bottom + 4, [
              can(s, 'voiceMute') && { label: voiceMutedIn(s, uid) ? t('Unmute in Voice') : t('Mute in Voice'), action: () => voiceMute(s, uid, !voiceMutedIn(s, uid)).then(draw) },
              can(s, 'muteMembers') && { label: timeoutUntil(s, uid) ? t('Remove timeout') : t('Timeout {name}', { name: uname(user(uid)) }), action: () => timeout(s, uid).then(draw) },
              can(s, 'kickMembers') && { label: t('Kick {name}', { name: uname(user(uid)) }), danger: true, action: () => kick(s, uid).then(draw) },
              can(s, 'banMembers') && { label: t('Ban {name} from the server', { name: uname(user(uid)) }), danger: true, action: () => ban(s, uid).then(draw) },
            ].filter(Boolean));
          }
        };
      },

      async bans(page) {
        page.innerHTML = `<h2>${t('Server Bans')}</h2><div class="field-hint">${t('Loading…')}</div>`;
        const r = await req('server:bans', { serverId });
        if (r.error) return (page.innerHTML = `<h2>${t('Server Bans')}</h2><div class="field-hint">${esc(r.error)}</div>`);
        const appealHTML = (b) => (b.appeal ? `<div class="inbox-note ${b.appeal.status}"><div class="in-head">${t(b.appeal.status === 'pending' ? 'Appeal' : 'Appeal (rejected)')} · ${when(b.appeal.at)}</div><p data-nt>${esc(b.appeal.text)}</p>${b.appeal.status === 'pending' ? `<div class="in-acts"><button class="btn btn-brand btn-sm" data-unban="${b.user.id}">${t('Accept and Unban')}</button><button class="btn btn-grey btn-sm" data-reject="${b.user.id}">${t('Reject')}</button></div>` : ''}</div>` : '');
        page.innerHTML = `<h2>${t('Server Bans')}</h2>
          <p class="field-hint" style="margin:-8px 0 16px">${t('Banned members cannot rejoin this server, even with an invite.')}</p>
          <label class="toggle-row"><div><div class="tr-label">${t('Allow ban appeals')}</div><div class="tr-desc">${t('Banned people can write one appeal when they try the invite link. You decide here: unban them or reject it.')}</div></div><input type="checkbox" data-appeals ${r.appeals ? 'checked' : ''}><span class="switch"></span></label>
          <div class="wl-list">${r.bans.length ? r.bans.map((b) => `<div class="ban-item"><div class="mem-row">${avatar(b.user, 36)}<div class="mem-info"><b data-nt>${esc(uname(b.user))}${tickHTML(b.user)}</b><small>${b.until ? t('Until {date}', { date: when(b.until) }) : t('Permanent')} · ${b.reason ? esc(b.reason) : `<i>${t('No reason given')}</i>`}</small></div>${b.appeal?.status === 'pending' ? '' : `<button class="btn btn-grey btn-sm" data-unban="${b.user.id}">${t('Unban')}</button>`}</div>${appealHTML(b)}</div>`).join('') : `<div class="empty-note">${icon('shield', 40)}<p>${t('No bans yet.')}</p></div>`}</div>`;
        page.onchange = async (e) => {
          if (!e.target.matches('[data-appeals]')) return;
          const x = await req('server:appeals:set', { serverId, on: e.target.checked });
          if (x.error) { toast(x.error, 'error'); L.render(); }
        };
        page.onclick = async (e) => {
          const u = e.target.closest('[data-unban]'), rj = e.target.closest('[data-reject]');
          if (!u && !rj) return;
          const x = u ? await req('server:unban', { serverId, userId: u.dataset.unban }) : await req('server:appeal:reject', { serverId, userId: rj.dataset.reject });
          if (x.error) return toast(x.error, 'error');
          setTimeout(() => L.render(), 150); // (after the server's new waiting count has arrived)
        };
      },

      // the server's sounds, for its voice channels (public/js/sounds.js)
      sounds(page) { import('./sounds.js').then((m) => m.serverSoundsPage(page, serverId)); },
      // the server's stickers: like its emoji, but big and sent as a message of their own
      stickers(page) {
        const s = srv();
        const list = s.stickers || [];
        const max = s.official ? Infinity : 30;
        page.innerHTML = `<h2>${t('Stickers')}</h2>
          <p class="field-hint">${t('Stickers are like emoji, but big, and each one is sent as its own message. Members pick them from the sticker button next to GIF, in any chat.')} ${s.official ? t('Official servers have no sticker limit.') : t('Up to {n} stickers.', { n: 30 })}</p>
          <div class="row-gap"><button type="button" class="btn btn-brand btn-sm" data-act="add-sticker" ${list.length >= max ? 'disabled' : ''}>${icon('upload', 16)} ${t('Upload Sticker')}</button><span class="field-hint">${s.official ? `${list.length} · ${t('no limit')}` : `${list.length}/30`}</span></div>
          <div class="emo-list stk-list">${list.length ? list.map((e) => `<div class="emo-row" data-sticker="${e.id}"><img src="${esc(e.url)}" alt=""><input class="input" maxlength="32" value="${esc(e.name)}" data-sticker-name spellcheck="false" data-no-emoji><button type="button" class="btn-link danger" data-act="del-sticker" aria-label="${t('Delete')}">${icon('trash', 18)}</button></div>`).join('') : `<div class="cm-empty">${t('No stickers yet.')}</div>`}</div>`;
        page.onchange = async (e) => {
          const inp = e.target.closest('[data-sticker-name]');
          if (!inp) return;
          const r = await req('sticker:rename', { serverId, id: inp.closest('[data-sticker]').dataset.sticker, name: inp.value });
          if (r.error) { toast(t(r.error), 'error'); return L.render(); }
          inp.value = r.sticker.name;
          toast(t('Changes saved'));
        };
        page.onclick = async (e) => {
          const act = e.target.closest('[data-act]')?.dataset.act;
          if (act === 'add-sticker') {
            const files = await pickFile('image/*', true, { title: 'Crop Sticker' });
            const { uploadSticker } = await import('./stickers.js');
            for (const file of files.slice(0, max - list.length)) {
              const r = await uploadSticker(file, serverId);
              if (r.cancelled) continue;
              if (r.error) { toast(t(r.error), 'error'); break; }
            }
            if (files.length) setTimeout(() => L.render(), 200);
          }
          if (act === 'del-sticker') {
            const r = await req('sticker:delete', { serverId, id: e.target.closest('[data-sticker]').dataset.sticker });
            if (r.error) return toast(t(r.error), 'error');
            setTimeout(() => L.render(), 200);
          }
        };
      },

      // the server's own emoji: upload, rename (type in the box), delete
      emoji(page) {
        const s = srv();
        const list = s.emojis || [];
        const cap = s.emojiMax || 50; // (50, more when the server's owner has a supporter tier)
        const max = s.official ? Infinity : cap; // (official servers, the ones with the blue tick, have no limit)
        page.innerHTML = `<h2>${t('Emoji')}</h2>
          <p class="field-hint">${s.official ? t('Add your own emoji for this server. Members write them as :name: or pick them from the emoji button. Official servers have no emoji limit; square pictures look best.') : t('Add your own emoji for this server. Members write them as :name: or pick them from the emoji button. Up to {n} emoji; square pictures look best.', { n: cap })}</p>
          <div class="row-gap"><button type="button" class="btn btn-brand btn-sm" data-act="add-emoji" ${list.length >= max ? 'disabled' : ''}>${icon('upload', 16)} ${t('Upload Emoji')}</button><span class="field-hint">${s.official ? `${list.length} · ${t('no limit')}` : `${list.length}/${cap}`}</span></div>
          <div class="emo-list">${list.length ? list.map((e) => `<div class="emo-row" data-emoji="${e.id}"><img src="${esc(e.url)}" alt=""><span class="emo-colon">:</span><input class="input" maxlength="32" value="${esc(e.name)}" data-emoji-name spellcheck="false" data-no-emoji><span class="emo-colon">:</span><button type="button" class="btn-link danger" data-act="del-emoji" aria-label="${t('Delete')}">${icon('trash', 18)}</button></div>`).join('') : `<div class="cm-empty">${t('No emoji yet.')}</div>`}</div>`;
        page.onchange = async (e) => {
          const inp = e.target.closest('[data-emoji-name]');
          if (!inp) return;
          const r = await req('emoji:rename', { serverId, id: inp.closest('[data-emoji]').dataset.emoji, name: inp.value });
          if (r.error) { toast(t(r.error), 'error'); return L.render(); }
          inp.value = r.emoji.name;
          toast(t('Changes saved'));
        };
        page.onclick = async (e) => {
          const act = e.target.closest('[data-act]')?.dataset.act;
          if (act === 'add-emoji') {
            const files = await pickFile('image/*', true, { aspect: 1, title: 'Crop Emoji' }); // (one photo: crop it; several: they go as they are)
            for (const file of files.slice(0, max - list.length)) {
              const img = await readImage(file, 128, { keepGifUnder: 400e3 }).catch(() => null);
              const r = img ? await req('emoji:add', { serverId, name: file.name.replace(/\.\w+$/, ''), image: img.url }) : { error: 'That file is not a picture we can read.' };
              if (r.error) { toast(t(r.error), 'error'); break; }
            }
            if (files.length) setTimeout(() => L.render(), 200);
          }
          if (act === 'del-emoji') {
            const r = await req('emoji:delete', { serverId, id: e.target.closest('[data-emoji]').dataset.emoji });
            if (r.error) return toast(t(r.error), 'error');
            setTimeout(() => L.render(), 200);
          }
        };
      },

      async whitelist(page) {
        page.innerHTML = `<h2>${t('Whitelist')}</h2><div class="field-hint">${t('Loading…')}</div>`;
        let w = await req('server:whitelist', { serverId });
        if (w.error) return (page.innerHTML = `<h2>${t('Whitelist')}</h2><div class="field-hint">${esc(w.error)}</div>`);
        const draw = () => {
          page.innerHTML = `<h2>${t('Whitelist')}</h2>
            <label class="toggle-row"><div><div class="tr-label">${t('Enable whitelist')}</div><div class="tr-desc">${t('Only the people on this list can join with an invite link. Everyone already in the server stays.')}</div></div><input type="checkbox" data-wl-on ${w.on ? 'checked' : ''}><span class="switch"></span></label>
            <label class="toggle-row"><div><div class="tr-label">${t('Let people ask to be whitelisted')}</div><div class="tr-desc">${t('Someone the whitelist turns away can leave one message here asking to be added. They never see who runs the server.')}</div></div><input type="checkbox" data-wl-msg ${w.messages ? 'checked' : ''}><span class="switch"></span></label>
            ${w.requests.length ? `<label class="field-label">${t('Messages from people who want to join')}</label>
            ${w.requests.map((q) => `<div class="ban-item"><div class="mem-row">${avatar(q.user, 36)}<div class="mem-info"><b data-nt>${esc(uname(q.user))}${tickHTML(q.user)}</b><small data-nt>${esc(q.user.username)} · ${when(q.at)}</small></div></div>
              <div class="inbox-note pending"><p data-nt>${esc(q.text)}</p><div class="in-acts"><button class="btn btn-brand btn-sm" data-wl-answer="${q.id}" data-accept="1">${t('Add to Whitelist')}</button><button class="btn btn-grey btn-sm" data-wl-answer="${q.id}">${t('Dismiss')}</button></div></div></div>`).join('')}` : ''}
            <label class="field-label">${t('Add usernames')}</label>
            <form class="wl-add"><input class="input" name="names" maxlength="2000" autocomplete="off" placeholder="${t('username, another_username')}"><button class="btn btn-brand btn-sm">${t('Add')}</button></form>
            <p class="field-hint">${t('Write one or more usernames, separated by commas or spaces.')}</p>
            <div class="wl-list">${w.users.length ? w.users.map((u) => `<div class="mem-row">${avatar(u, 36)}<div class="mem-info"><b data-nt>${esc(uname(u))}${tickHTML(u)}</b><small data-nt>${esc(u.username)}${srv()?.members.includes(u.id) ? ` · ${t('Already a member')}` : ''}</small></div><button class="btn btn-grey btn-sm" data-wl-remove="${u.id}">${t('Remove')}</button></div>`).join('') : `<div class="empty-note">${icon('shield', 40)}<p>${t(w.on ? 'The whitelist is empty, so nobody new can join.' : 'Nobody is on the whitelist yet.')}</p></div>`}</div>`;
        };
        const apply = (r) => { if (r.error) { toast(r.error, 'error'); return false; } w = r; draw(); return true; };
        draw();
        page.onchange = async (e) => {
          if (e.target.matches('[data-wl-on]')) apply(await req('server:whitelist:set', { serverId, on: e.target.checked }));
          if (e.target.matches('[data-wl-msg]')) apply(await req('server:whitelist:set', { serverId, messages: e.target.checked }));
        };
        page.onsubmit = async (e) => {
          if (!e.target.matches('.wl-add')) return;
          e.preventDefault();
          const names = e.target.names.value.trim();
          if (!names) return;
          const r = await req('server:whitelist:add', { serverId, usernames: names });
          if (apply(r) && r.missing.length) {
            toast(t('No user found with this username: {names}', { names: r.missing.join(', ') }), 'error');
            $('[name=names]', page).value = r.missing.join(', ');
          }
          $('[name=names]', page).focus();
        };
        page.onclick = async (e) => {
          const b = e.target.closest('[data-wl-remove]');
          if (b) return apply(await req('server:whitelist:remove', { serverId, userId: b.dataset.wlRemove }));
          const a = e.target.closest('[data-wl-answer]');
          if (a && apply(await req('server:request:answer', { serverId, id: a.dataset.wlAnswer, accept: !!a.dataset.accept }))) setTimeout(() => L.render(), 150); // (the menu's waiting count too)
        };
      },
    },
  }));
  return L;
}

export async function kick(s, uid) {
  const name = uname(user(uid));
  if (!(await confirmModal({ title: t("Kick '{name}' from Server", { name }), body: t('Are you sure you want to kick {name} from the server? They will be able to rejoin again with a new invite.', { name: `<b>${esc(name)}</b>` }), submit: 'Kick', danger: true }))) return;
  const r = await req('server:kick', { serverId: s.id, userId: uid });
  if (r.error) toast(r.error, 'error');
}
const when = (ts) => new Date(ts).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
/** Timeout (mute for a while): can read, can't write, react or join voice. Opens "remove" when already timed out. */
export function timeout(s, uid) {
  const name = uname(user(uid));
  const until = timeoutUntil(s, uid);
  if (until) {
    return confirmModal({ title: t('Remove timeout'), body: t('{name} is timed out until {date}. Remove the timeout now?', { name: `<b>${esc(name)}</b>`, date: when(until) }), submit: 'Remove' })
      .then(async (ok) => { if (ok) { const r = await req('server:timeout', { serverId: s.id, userId: uid, minutes: 0 }); if (r.error) toast(r.error, 'error'); } });
  }
  return new Promise((resolve) => modal({
    title: t("Timeout '{name}'", { name }),
    desc: t("They can still read, but can't write, react or join voice until the timeout ends."),
    submit: 'Timeout',
    danger: true,
    body: `<label class="field-label">${t('Duration')}</label>
      <select class="input" name="minutes">${[[1, '60 seconds'], [5, '5 minutes'], [10, '10 minutes'], [60, '1 hour'], [1440, '1 day'], [10080, '1 week']].map(([m, l]) => `<option value="${m}" ${m === 10 ? 'selected' : ''}>${t(l)}</option>`).join('')}<option value="custom">${t('Custom…')}</option></select>
      <div class="dur-row" data-custom hidden><input class="input" type="number" name="amount" min="1" max="40320" step="1" value="30"><select class="input" name="unit"><option value="1">${t('minutes')}</option><option value="60">${t('hours')}</option><option value="1440">${t('days')}</option></select></div>
      <p class="field-hint" data-custom hidden>${t('Any length from 1 minute to 28 days.')}</p>
      <label class="field-label">${t('Reason')}</label><textarea class="input" name="reason" rows="2" maxlength="300"></textarea>`,
    onOpen: (f) => { f.minutes.onchange = () => { for (const x of f.querySelectorAll('[data-custom]')) x.hidden = f.minutes.value !== 'custom'; if (f.minutes.value === 'custom') f.amount.focus(); }; },
    onSubmit: async (f) => {
      const minutes = f.minutes.value === 'custom' ? Math.round(Number(f.amount.value) * Number(f.unit.value)) : +f.minutes.value;
      if (!(minutes >= 1)) return { error: t('Choose how long the timeout lasts.') };
      if (minutes > 40320) return { error: t('A timeout can last up to 28 days.') };
      const r = await req('server:timeout', { serverId: s.id, userId: uid, minutes, reason: f.reason.value });
      if (!r.error) { toast(t('{name} is timed out.', { name })); resolve(); }
      return r;
    },
    onClose: resolve,
  }));
}

export function ban(s, uid) {
  const name = uname(user(uid));
  return new Promise((resolve) => modal({
    title: t("Ban '{name}' from {server}", { name, server: s.name }),
    desc: t('They will be removed and cannot rejoin this server. This is not a ban from ReTidl: they can still use the rest of the app.'),
    submit: 'Ban', danger: true,
    body: `<label class="field-label">${t('Ban length')}</label>
      <select class="input" name="hours">${[[0, 'Permanent'], [1, '1 hour'], [24, '1 day'], [168, '1 week'], [720, '30 days']].map(([h, l]) => `<option value="${h}">${t(l)}</option>`).join('')}</select>
      <label class="field-label">${t('Reason for ban')} <span class="req-star">*</span></label><textarea class="input" name="reason" rows="3" maxlength="300" required placeholder="${esc(t('What did they do? (required, the person sees it)'))}"></textarea>`,
    onSubmit: async (f) => {
      const r = await req('server:ban', { serverId: s.id, userId: uid, reason: f.reason.value, hours: +f.hours.value });
      if (!r.error) { banned(user(uid), uid, s.id); resolve(); }
      return r;
    },
    onClose: resolve,
  }));
}
