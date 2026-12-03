/* SplitBook – The More menu, and the Friends & family screen (people to move money to or from, kept apart from loans). */
'use strict';

/* The fourth tab on a phone: the screens and settings that are not used every day. */
function moreSheet() {
  const on = S.meta.notif && S.meta.notif.on && notifGranted();
  const rows = [['insights', 'chart', T('Insights'), T('Net worth, spending and trends')], ['people', 'user', T('Friends & family'), T('Money held with people')],
    ['appearance', 'sun', T('Appearance'), accentName(accent())], ['notifications', 'bell', T('Notifications'), on ? T('On') : T('Off')], ['settings', 'gear', T('Settings'), T('Backup, language and data')]];
  const o = openSheet(`<div class="sh-head"><h2>${eT('More')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <div class="clist more-list">${rows.map(([k, ico, t, s]) => `<button class="cur-row" data-x="${k}"><span class="cur-sym">${icon(ico)}</span><span class="grow"><b>${esc(t)}</b><small>${esc(s)}</small></span>${icon('next')}</button>`).join('')}</div>`);
  o.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x; closeSheet();
    if (x === 'insights' || x === 'people') go(x);
    else if (x === 'appearance') appearanceSheet();
    else if (x === 'notifications') notificationsSheet();
    else if (x === 'settings') settingsSheet();
  });
}

function peopleView() {
  const { per } = heldWith(), list = contacts(), count = id => bookEntries(PERSONAL_ID).filter(e => e.with === id).length;
  const row = p => { const v = Object.entries(per[p.id] || {}).filter(([, n]) => n), n = count(p.id);
    return `<div class="prow"><button class="pmain" data-act="open-person" data-id="${esc(p.id)}"><span class="tx-ico sm">${esc((p.name || '?')[0].toUpperCase())}</span>
      <span class="grow"><b>${esc(p.name)}</b><br><small class="muted">${n ? esc(Tn(n, '{n} transfer', '{n} transfers')) : eT('No transfers yet')}</small></span>
      <span>${v.length ? v.map(([c, x]) => `<b class="${x < 0 ? 'neg' : ''}">${money(x, c)}</b>`).join('<br>') : ''}</span></button>
      <button class="acc-edit" data-act="edit-person" data-id="${esc(p.id)}" aria-label="${eT('Edit person')}">${icon('edit')}</button></div>`; };
  const group = (g, label) => { const ps = list.filter(p => groupOf(p) === g).sort((a, b) => a.name.localeCompare(b.name)); return ps.length ? `<div class="sec-row"><h2>${esc(label)}</h2></div><div class="card pad">${ps.map(row).join('')}</div>` : ''; };
  const body = list.length ? `<div class="flow">${blk(group('friends', T('Friends')))}${blk(group('family', T('Family')))}</div><p class="note">${eT('Held with others is not spending and not a loan.')}</p>`
    : `<div class="empty"><b>${eT('No one yet')}</b><p>${eT('Add someone to record money moved to or from them.')}</p><button class="btn sm" data-act="add-person">${eT('Add person')}</button></div>`;
  return `${topBar(eT('Friends & family'), false, toolBtn('add-person', 'plus', T('Add person')))}<main>${body}</main>${navBar('people')}`;
}

/* Add a person, or change their name and group. A person already used in a book or a transfer cannot be removed. */
function personSheet(id) {
  const p = id && person(id); if (id && (!p || p.deleted)) return;
  let group = p ? groupOf(p) : 'friends';
  const o = openSheet(`<div class="sh-head"><h2>${p ? eT('Edit person') : eT('Add person')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <label class="field"><span>${eT('Name')}</span><input id="pn" value="${esc(p ? p.name : '')}" maxlength="60" autocomplete="off"></label>
    <div class="lbl">${eT('Group')}</div><div class="seg2 full">${GROUPS.map(([k, l]) => `<button data-x="pgroup" data-v="${k}" class="${k === group ? 'on' : ''}">${esc(T(l))}</button>`).join('')}</div>
    <div class="btns"><button class="cta" data-x="psave">${eT('Save')}</button>${p ? `<button class="btn danger" data-x="pdel" aria-label="${eT('Delete')}">${icon('trash')}</button>` : ''}</div>`);
  const save = () => {
    const name = $('#pn', o).value.trim(); if (!name) { toast(T('Enter a name')); return $('#pn', o).focus(); }
    put('people', p ? { ...p, name, group } : { id: uid(), name, group, createdAt: now() });
    closeSheet(); toast(T('Saved'));
  };
  o.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x;
    if (x === 'close') closeSheet();
    else if (x === 'pgroup') { group = t.dataset.v; o.querySelectorAll('[data-x=pgroup]').forEach(b => b.classList.toggle('on', b === t)); }
    else if (x === 'psave') save();
    else if (x === 'pdel') {
      const used = live('books').some(b => b.memberIds.includes(id)) || live('entries').some(en => en.with === id || en.paidBy === id || (en.split && en.split[id] !== undefined));
      if (used) return toast(T('Used in a book or a transfer, so it cannot be removed'));
      del('people', id); closeSheet(); toast(T('Removed'));
    }
  });
  o.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'pn') { e.preventDefault(); save(); } });
  setTimeout(() => { const n = $('#pn', o); n && !p && n.focus(); }, 80);
}
