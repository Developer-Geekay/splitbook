/* SplitBook – The More menu, and the Friends & family screen (people to move money to or from, kept apart from loans). */
'use strict';

/* The fourth tab on a phone: the screens and settings that are not used every day. */
function moreSheet() {
  const rows = [['budget', 'percent', T('Budget'), T('Monthly limits for your spending')], ['accounts', 'wallet', T('Accounts'), T('Banks, cards, cash and net worth')], ['assets', 'trend', T('Assets'), T('What you own, investments and money lent')],
    ['liabilities', 'loan', T('Liabilities'), T('Loans, EMIs, borrowed money and card dues')], ['subscriptions', 'repeat', T('Subscriptions'), T('Recurring payments')],
    ['people', 'user', T('Friends & family'), T('Money held with people')],
    ['guide', 'book', T('Guide'), T('Step by step help')], ['settings', 'gear', T('Settings'), T('Account, appearance, notifications, backup')]];
  const o = openSheet(`<div class="sh-head"><h2>${eT('More')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <div class="clist more-list">${rows.map(([k, ico, t, s]) => `<button class="cur-row" data-x="${k}"><span class="cur-sym">${icon(ico)}</span><span class="grow"><b>${esc(t)}</b><small>${esc(s)}</small></span>${icon('next')}</button>`).join('')}</div>`);
  o.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x; closeSheet();
    go(x);
  });
}

function peopleView() {
  const { per, tot } = heldWith(), list = contacts(), all = bookEntries(PERSONAL_ID), report = owingReport();
  const held = Object.entries(tot).filter(([, v]) => v > 0), owed = Object.entries(tot).filter(([, v]) => v < 0);
  const summary = held.length || owed.length ? `<div class="loan"><div class="loan-n" style="margin-top:0;padding-top:0;border-top:0"><div><small>${eT('They are holding')}</small>${held.length ? held.map(([c, x]) => `<b>${money(x, c)}</b>`).join('') : '<b>—</b>'}</div>
      <div><small>${eT('You are holding')}</small>${owed.length ? owed.map(([c, x]) => `<b class="neg">${money(-x, c)}</b>`).join('') : '<b>—</b>'}</div></div></div>` : '';
  const row = p => {
    const v = Object.entries(per[p.id] || {}).filter(([, n]) => n), es = all.filter(e => e.with === p.id), n = es.length, last = es.reduce((m, e) => e.date > m ? e.date : m, '');
    const loans = personOwing(p.id), sides = [...new Set(loans.map(a => a.owing.side))], ch = channelsOf(p), late = report.filter(r => !r.settled && r.overdue && loans.some(a => a.id === r.id))[0];
    const line = [n && Tn(n, '{n} transfer', '{n} transfers') + ' · ' + shortDate(last), ...sides.map(s => s === 'lent' ? T('Lent') : T('Borrowed'))].filter(Boolean).join(' · ') || T('No transfers yet');
    const owed = Object.entries(report.filter(r => !r.settled && r.outstanding > 0 && loans.some(a => a.id === r.id)).reduce((m, r) => { const o = m[r.currency] = m[r.currency] || { sum: 0, side: r.side }; o.sum += r.outstanding; return m; }, {}));
    const reach = ch.length ? `<span class="reach" aria-label="${esc(ch.map(c => c.kind === 'wa' ? T('WhatsApp') : T('Email')).filter((x, i, a) => a.indexOf(x) === i).join(', '))}">${ch.some(c => c.kind === 'wa') ? icon('chat') : ''}${ch.some(c => c.kind === 'mail') ? icon('mail') : ''}</span>` : '';
    const tag = !n ? '' : !v.length ? `<span class="itag ok">${eT('Settled')}</span>` : v.some(([, x]) => x > 0) ? `<span class="itag">${eT('With them')}</span>` : `<span class="itag warn">${eT('With you')}</span>`;
    return `<div class="prow" data-name="${esc((p.name + ' ' + [p.phone, p.phone2, p.email, p.email2].filter(Boolean).join(' ')).toLowerCase())}"><button class="pmain" data-act="open-person" data-id="${esc(p.id)}">${avatar(p.id)}
      <span class="t"><b>${esc(p.name)}${reach}</b><small>${esc(line)}</small>${late ? `<small class="neg">${esc(dueText(late))}</small>` : ''}</span>
      <span class="end">${v.length ? v.map(([c, x]) => `<b class="${x < 0 ? 'neg' : ''}">${money(x, c)}</b>`).join('') + tag : owed.map(([c, x]) => `<b class="${x.side === 'lent' ? '' : 'neg'}">${fmt(x.sum, c)}</b>`).join('') + (owed.length ? `<span class="itag ${owed.some(([, x]) => x.side === 'lent') ? '' : 'warn'}">${owed.some(([, x]) => x.side === 'lent') ? eT('Lent') : eT('Borrowed')}</span>` : '')}</span></button>
      <button class="acc-edit" data-act="edit-person" data-id="${esc(p.id)}" aria-label="${eT('Edit person')}">${icon('edit')}</button></div>`;
  };
  const group = (g, label) => { const used = p => all.some(e => e.with === p.id) || personOwing(p.id).length > 0, ps = list.filter(p => groupOf(p) === g).sort((a, b) => used(b) - used(a) || a.name.localeCompare(b.name)); return ps.length ? `<div><div class="gl">${esc(label)} · ${ps.length}</div><div class="gcard">${ps.map(row).join('')}</div></div>` : ''; };
  const body = list.length ? `${summary}<div class="br one"><button class="bt s" data-act="add-person-transfer">${icon('transfer')} ${eT('Record a transfer')}</button></div>
      ${list.length > 6 ? `<label class="search"><span class="g">${icon('search')}</span><input id="pq" type="search" placeholder="${eT('Search people')}" autocomplete="off" aria-label="${eT('Search people')}"></label>` : ''}
      ${(gs => gs.length > 1 ? `<div class="cols" style="margin-top:6px">${gs.join('')}</div>` : gs.join(''))([group('friends', T('Friends')), group('family', T('Family'))].filter(Boolean))}
      <div class="callout">${icon('alert')}<span>${eT('Held with others is not spending and not a loan.')}</span></div>`
    : `<div class="empty"><div class="ico">${icon('user')}</div><b>${eT('No one yet')}</b><p>${eT('Add someone to record money moved to or from them.')}</p><button class="bt p" data-act="add-person">${icon('plus')} ${eT('Add person')}</button></div>`;
  return `${topBar(eT('Friends & family'), false, list.length ? `<button class="bt p sm" data-act="add-person">${icon('plus')} ${eT('Add person')}</button>` : '')}<main><div class="pg">${body}</div></main>${navBar('people')}`;
}

/* Add a person, or change their name and group. A person already used in a book or a transfer cannot be removed. */
function personSheet(id, preset = {}) {
  const p = id && person(id); if (id && (!p || p.deleted)) return;
  let group = p ? groupOf(p) : preset.group || 'friends';
  const o = openSheet(`<div class="sh-head"><h2>${p ? eT('Edit person') : eT('Add person')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <label class="field"><span>${eT('Name')}</span><input id="pn" value="${esc(p ? p.name : preset.name || '')}" maxlength="60" autocomplete="off"></label>
    <div class="row2"><label class="field"><span>${eT('WhatsApp mobile')}</span><input id="pph" type="tel" inputmode="tel" value="${esc(p && p.phone || '')}" maxlength="40" autocomplete="off" placeholder="+91…"></label>
    <label class="field"><span>${eT('Alternate WhatsApp mobile')}</span><input id="pph2" type="tel" inputmode="tel" value="${esc(p && p.phone2 || '')}" maxlength="40" autocomplete="off" placeholder="${eT('Optional')}"></label></div>
    <div class="row2"><label class="field"><span>${eT('Email')}</span><input id="pem" type="email" inputmode="email" value="${esc(p && p.email || '')}" maxlength="120" autocomplete="off" autocapitalize="off" placeholder="${eT('Optional')}"></label>
    <label class="field"><span>${eT('Alternate email')}</span><input id="pem2" type="email" inputmode="email" value="${esc(p && p.email2 || '')}" maxlength="120" autocomplete="off" autocapitalize="off" placeholder="${eT('Optional')}"></label></div>
    <p class="fhint">${eT('Used to send reminders and statements. Add the country code if it is not {code}.', { code: '+' + (DIAL[(LOC().split('-')[1] || 'IN').toUpperCase()] || '91') })}</p>
    <div class="lbl">${eT('Group')}</div><div class="seg2 full">${GROUPS.map(([k, l]) => `<button data-x="pgroup" data-v="${k}" class="${k === group ? 'on' : ''}">${esc(T(l))}</button>`).join('')}</div>
    <div class="btns"><button class="cta" data-x="psave">${eT('Save')}</button>${p ? `<button class="btn danger" data-x="pdel" aria-label="${eT('Delete')}">${icon('trash')}</button>` : ''}</div>`);
  const save = () => {
    const name = $('#pn', o).value.trim(); if (!name) { toast(T('Enter a name')); return $('#pn', o).focus(); }
    const v = k => $('#' + k, o).value.trim(), phone = v('pph'), phone2 = v('pph2'), email = v('pem'), email2 = v('pem2');
    for (const [k, n] of [['pph', phone], ['pph2', phone2]]) if (n && !waNumber(n)) { toast(T('Enter the number with its country code, like +91…')); return $('#' + k, o).focus(); }
    for (const [k, m] of [['pem', email], ['pem2', email2]]) if (m && !mailOk(m)) { toast(T('Enter a valid email')); return $('#' + k, o).focus(); }
    const { phone: _p, phone2: _p2, email: _e, email2: _e2, ...rest } = p || {};
    put('people', { ...(p ? rest : { id: uid(), createdAt: now() }), name, group, ...(phone ? { phone } : {}), ...(phone2 ? { phone2 } : {}), ...(email ? { email } : {}), ...(email2 ? { email2 } : {}) });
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
  o.addEventListener('keydown', e => { if (e.key === 'Enter' && ['pn', 'pph', 'pph2', 'pem', 'pem2'].includes(e.target.id)) { e.preventDefault(); save(); } });
  setTimeout(() => { const n = $('#pn', o); n && !p && n.focus(); }, 80);
}
