/* SplitBook – Insurance: policies, what they cover, their premiums and renewals. */
'use strict';

/* ───────────────────────── policies ─────────────────────────
   A register, like Subscriptions: it never creates money by itself. A premium is an ordinary expense that points to its
   policy with `pol`. A policy can cover assets (a car, a house) and people (family). Policies are not counted in net worth. */
const POL_TYPES = [['vehicle', 'Vehicle', 'car'], ['health', 'Health', 'health'], ['life', 'Life', 'heart'], ['home', 'Home', 'home'], ['travel', 'Travel', 'plane'], ['other', 'Other', 'shield']];
const POL_EVERY = [['month|1', 'Monthly', 'month', 1], ['month|3', 'Quarterly', 'month', 3], ['year|1', 'Yearly', 'year', 1], ['|1', 'One time', '', 1]];
const polType = p => POL_TYPES.find(t => t[0] === p.type) || POL_TYPES[POL_TYPES.length - 1];
const polList = () => live('policies');
const polById = id => { const p = id && S.doc.policies[id]; return p && !p.deleted ? p : null; };
const polOf = e => e && !e.deleted && e.pol && e.type === 'expense' && e.bookId === PERSONAL_ID ? polById(e.pol) || undefined : undefined;
function polPayments() {
  const m = new Map();
  for (const e of bookEntries(PERSONAL_ID)) { if (!polOf(e)) continue; if (!m.has(e.pol)) m.set(e.pol, []); m.get(e.pol).push(e); }
  return m;
}
const polYearly = p => !p.unit || !p.amount ? 0 : p.amount * (p.unit === 'year' ? 1 : 12) / p.every;
function polReport(asOf = isoDay(Date.now())) {
  const all = polPayments();
  return polList().map(p => {
    const paid = all.get(p.id) || [], next = subNext(p, paid.length ? paid[0].date : ''), daysLeft = next ? daysBetween(asOf, next) : null;
    const state = p.closedOn ? 'closed' : !next ? 'open' : daysLeft < 0 ? 'overdue' : daysLeft <= p.remind ? 'due' : daysLeft <= 30 ? 'soon' : 'ok';
    return { p, id: p.id, paid, next, daysLeft, state, total: paid.reduce((t, e) => t + (entryCur(e) === p.currency ? e.amount : 0), 0) };
  }).sort((a, b) => a.state === 'closed' && b.state === 'closed' ? b.p.closedOn.localeCompare(a.p.closedOn)
    : ((a.next || '9999') < (b.next || '9999') ? -1 : (a.next || '9999') > (b.next || '9999') ? 1 : 0) || a.p.name.localeCompare(b.p.name));
}
const polsFor = (k, id) => polReport().filter(r => r.state !== 'closed' && r.p.covers.some(c => c.k === k && c.id === id));
/* Expenses not yet linked to anything that look like a premium of this policy: the insurer, name or number in the text. */
function polMatches(p) {
  const keys = [p.insurer, p.name, p.number, p.match].map(x => (x || '').trim().toLowerCase()).filter(x => x.length > 2);
  return bookEntries(PERSONAL_ID).filter(e => {
    if (e.type !== 'expense' || e.owe || e.asset || e.repeat || subOf(e) || polOf(e) || !keys.length || entryCur(e) !== p.currency) return false;
    const words = entryText(e).toLowerCase();
    return keys.some(k => words.includes(k)) && (!p.amount || Math.abs(e.amount - p.amount) <= p.amount * 0.5);
  });
}
const polEveryText = p => !p.unit ? T('One time') : p.unit === 'year' ? Tn(p.every, 'Every year', 'Every {n} years') : p.every === 3 ? T('Quarterly') : p.every === 1 ? T('Monthly') : Tn(p.every, 'Every month', 'Every {n} months');
const polPremium = p => p.amount ? fmt(p.amount, p.currency) + (p.unit ? ' ' + (p.unit === 'year' ? T('a year') : p.every === 3 ? T('a quarter') : T('a month')) : '') : T('Varies');
const polDueText = r => r.state === 'overdue' ? Tn(-r.daysLeft, 'Overdue by {n} day', 'Overdue by {n} days') : r.daysLeft === 0 ? T('Due today') : T('Renews {date}', { date: shortDate(r.next) });
function polTitle(r) {
  const who = r.p.name;
  return r.state === 'overdue' ? Tn(-r.daysLeft, '{who} premium overdue by {n} day', '{who} premium overdue by {n} days', { who }) : r.daysLeft === 0 ? T('{who} premium due today', { who })
    : Tn(r.daysLeft, '{who} premium due in {n} day', '{who} premium due in {n} days', { who });
}
const polUrgent = () => polReport().filter(r => r.state === 'overdue' || r.state === 'due');
function polAlerts() {
  return polUrgent().map(r => ({ key: ['pol', r.id, r.next, r.state === 'overdue' ? 'late' + Math.floor((-r.daysLeft - 1) / 7) : r.daysLeft === 0 ? 'today' : 'soon'].join(':'), title: polTitle(r), body: polPremium(r.p) }));
}
/* What a policy covers, as names. */
function polCovers(p) {
  return p.covers.map(c => c.k === 'asset' ? (S.doc.assets[c.id] && !S.doc.assets[c.id].deleted ? { ...c, name: S.doc.assets[c.id].name } : null) : person(c.id) ? { ...c, name: pname(c.id) } : null).filter(Boolean);
}

/* ───────────────────────── the page ───────────────────────── */
function polRow(r) {
  const p = r.p, ty = polType(p), cv = polCovers(p).map(c => c.name).join(', ');
  const line = r.state === 'closed' ? T('Closed {date}', { date: fullDate(p.closedOn) }) : [p.insurer, cv].filter(Boolean).join(' · ') || T(ty[1]);
  const when = r.state === 'closed' ? '' : r.next ? polDueText(r) : '';
  return `<button class="mrow link-row owe sub" data-act="open-policy" data-id="${esc(r.id)}"><span class="tx-ico sm">${icon(ty[2])}</span>
    <div class="grow"><b>${esc(p.name)}</b><br><small class="muted">${esc(line)}</small>${when ? `<br><small class="${r.state === 'overdue' ? 'neg' : 'muted'}">${esc(when)}</small>` : ''}</div><span>${esc(polPremium(p))}</span></button>`;
}
function insuranceView() {
  const all = polReport(), due = all.filter(r => ['overdue', 'due', 'soon'].includes(r.state)), active = all.filter(r => r.state === 'ok' || r.state === 'open'), closed = all.filter(r => r.state === 'closed');
  const sums = {};
  for (const r of all) if (r.state !== 'closed') { const s = sums[r.p.currency] = sums[r.p.currency] || { year: 0, cover: 0 }; s.year += polYearly(r.p); s.cover += r.p.cover; }
  const n = all.length - closed.length, cur = Object.entries(sums);
  const group = (label, rows) => rows.length ? blk(`<div class="sec-row"><h2>${label} <small class="muted">${rows.length}</small></h2></div><div class="card pad">${rows.map(polRow).join('')}</div>`) : '';
  return `${topBar(eT('Insurance'), false, toolBtn('add-policy', 'plus', T('Add'), T('Add policy')))}<main><div class="flow">
    ${cur.length ? `<section class="blk"><div class="card pad" id="polcost">${cur.map(([c, s]) => `<div class="worth"><div class="bal-top"><b>${esc(c)}</b><span>${eT('{amt} a year', { amt: fmt(Math.round(s.year), c) })}</span></div><small class="muted">${[s.year ? eT('{amt}/mo', { amt: fmt(Math.round(s.year / 12), c) }) : '', s.cover ? eT('Cover {amt}', { amt: fmt(s.cover, c) }) : '', Tn(n, '{n} policy', '{n} policies')].filter(Boolean).join(' · ')}</small></div>`).join('')}</div></section>` : ''}
    ${group(eT('Due soon'), due)}${group(eT('Active'), active)}${group(eT('Closed'), closed)}</div>${all.length ? '' : emptyNote(T('Nothing recorded'))}</main>${navBar('insurance')}`;
}

/* ───────────────────────── one policy ───────────────────────── */
function polSheet(id) {
  const o = openSheet('<div id="pview"></div>'), root = $('#pview', o);
  const entryRow = (e, x, label, ico) => `<div class="acc-row"><button class="mrow link-row mv" data-x="entry" data-v="${esc(e.id)}"><div class="grow"><b>${esc(e.desc)}</b><br><small class="muted">${esc(fullDate(e.date))} · ${esc(accountName(accountOf(e)))}</small></div><span>${fmt(e.amount, entryCur(e))}</span></button><button class="iconbtn" data-x="${x}" data-v="${esc(e.id)}" aria-label="${esc(label)}" title="${esc(label)}">${icon(ico)}</button></div>`;
  const draw = () => {
    const r = polReport().find(x => x.id === id); if (!r) return closeSheet();
    const p = r.p, closed = r.state === 'closed', found = polMatches(p), ty = polType(p), covers = polCovers(p), acc = accountById(p.accountId);
    root.innerHTML = `<div class="sh-head"><h2>${esc(p.name)}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <p class="note">${[T(ty[1]), p.insurer, p.number, acc && accountName(acc), p.note].filter(Boolean).map(esc).join(' · ')}</p>
      <div class="loan"><div class="loan-n"><div><small>${eT('Cover')}</small><b>${p.cover ? fmt(p.cover, p.currency) : '—'}</b></div><div><small>${eT('Premium')}</small><b>${esc(p.amount ? fmt(p.amount, p.currency) : T('Varies'))}</b></div><div><small>${closed ? eT('Closed') : eT('Next')}</small><b class="${r.state === 'overdue' ? 'neg' : ''}">${closed ? esc(shortDate(p.closedOn)) : r.next ? esc(shortDate(r.next)) : '—'}</b></div></div>
        <p class="note">${esc([polEveryText(p), p.start && T('Since {date}', { date: fullDate(p.start) }), !closed && r.next && polDueText(r)].filter(Boolean).join(' · '))}</p></div>
      ${closed && p.closeNote ? `<p class="note">${esc(p.closeNote)}</p>` : ''}
      ${closed ? '' : `<button class="cta" data-x="pay">${eT('Record premium')}</button>`}
      <div class="btns two"><button class="btn" data-x="edit">${icon('edit')} ${eT('Edit')}</button><button class="btn danger" data-x="del">${icon('trash')} ${eT('Delete')}</button></div>
      ${covers.length ? `<div class="lbl">${eT('Covers')}</div><div class="card pad">${covers.map(c => `<button class="mrow link-row" data-x="cover" data-k="${c.k}" data-v="${esc(c.id)}"><span class="tx-ico sm">${icon(c.k === 'asset' ? (S.doc.assets[c.id].group === 'vehicle' ? 'car' : S.doc.assets[c.id].group === 'house' || S.doc.assets[c.id].group === 'land' ? 'home' : 'trend') : 'user')}</span><div class="grow"><b>${esc(c.name)}</b><br><small class="muted">${c.k === 'asset' ? eT('Asset') : eT('Person')}</small></div>${icon('next')}</button>`).join('')}</div>` : ''}
      <div class="lbl">${eT('Premiums paid')}${r.paid.length ? ` · ${r.paid.length}${r.total ? ' · ' + esc(fmt(r.total, p.currency)) : ''}` : ''}</div>
      ${r.paid.length ? `<div class="card pad">${r.paid.map(e => entryRow(e, 'unlink', T('Unlink'), 'close')).join('')}</div>` : `<p class="note">${eT('Premiums are ordinary expenses. Record one here, or link one you already have.')}</p>`}
      ${found.length ? `<div class="lbl">${eT('Possible payments')} · ${found.length}</div><div class="card pad">${found.slice(0, 30).map(e => entryRow(e, 'link', T('Link'), 'plus')).join('')}</div>` : ''}`;
  };
  draw();
  const relink = (e, to, message) => {
    const before = { ...e };
    batchPuts(() => { const n = { ...e }; if (to) n.pol = to; else delete n.pol; put('entries', n); });
    draw(); toast(message, () => { put('entries', before); if (root.isConnected) draw(); });
  };
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x, v = t.dataset.v;
    if (x === 'close') closeSheet();
    else if (x === 'pay') polPay(id);
    else if (x === 'edit') polForm(id);
    else if (x === 'del') deletePolicy(id);
    else if (x === 'entry') entrySheet(v);
    else if (x === 'link') relink(S.doc.entries[v], id, T('Premium linked'));
    else if (x === 'unlink') relink(S.doc.entries[v], null, T('Premium unlinked'));
    else if (x === 'cover') { closeSheet(); if (t.dataset.k === 'asset') assetSheet(v); else if (person(v)) { S.ui.with = v; S.ui.acc = null; S.ui.range = null; S.ui.limit = 40; go('transactions'); } }
  });
}
async function deletePolicy(id) {
  const p = polById(id); if (!p) return;
  if (!(await askConfirm({ title: T('Delete “{name}”?', { name: p.name }), message: T('Its premiums stay in your spending. To keep the history, close it instead.'), ok: T('Delete'), danger: true }))) return;
  const old = { ...p }; del('policies', id); closeSheet(); toast(T('Deleted'), () => { put('policies', old); toast(T('Restored')); });
}

/* A premium: pick the expense already recorded, or add it. */
function polPay(id) {
  const p = polById(id); if (!p) return;
  const matches = polMatches(p), today = isoDay(Date.now());
  const accounts = openAccounts(p.accountId).slice().sort((a, b) => (b.currency === p.currency) - (a.currency === p.currency));
  let accId = accounts.some(a => a.id === p.accountId) ? p.accountId : (accounts.find(a => a.currency === p.currency) || accounts[0]).id;
  const F = { amount: p.amount && (accounts.find(a => a.id === accId) || {}).currency === p.currency ? toInput(p.amount, p.currency) : '', date: today };
  const account = () => accountList().find(a => a.id === accId) || mainAccount(p.currency);
  const o = openSheet('<div id="ppay"></div>'), root = $('#ppay', o);
  const pull = () => { const g = k => $(k, root); if (g('#p-amount')) F.amount = g('#p-amount').value; if (g('#p-date')) F.date = g('#p-date').value || F.date; };
  function draw() {
    const acc = account();
    root.innerHTML = `<div class="sh-head"><h2>${eT('Record premium')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <p class="note">${esc(p.name)} · ${esc(polPremium(p))}</p>
      ${matches.length ? `<div class="lbl">${eT('Already recorded? Choose it')}</div><div class="card pad" id="choices">${matches.slice(0, 8).map(e => `<button class="mrow link-row mv" data-x="pick" data-v="${esc(e.id)}"><div class="grow"><b>${esc(e.desc)}</b><br><small class="muted">${esc(fullDate(e.date))} · ${esc(accountName(accountOf(e)))}</small></div><span>${fmt(e.amount, entryCur(e))}</span></button>`).join('')}</div>` : ''}
      <div class="lbl">${eT('Paid from')}</div><div class="pcs scroll" id="accs">${payerChips(accounts, accId, false)}</div>
      <label class="field"><span>${eT('Amount')} (${esc(acc.currency)})</span><input id="p-amount" inputmode="decimal" autocomplete="off" value="${esc(F.amount)}" placeholder="0"></label>
      <label class="field"><span>${eT('Date')}</span><input id="p-date" type="date" data-required value="${esc(F.date)}"></label>
      <button class="cta" data-x="add">${eT('Add expense')}</button>`;
    keepChosenInSight(root);
  }
  const done = undo => { closeSheet(); polSheet(id); toast(T('Premium recorded'), () => { undo(); if ($('#pview')) polSheet(id); }); };
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x; pull();
    if (x === 'close') { closeSheet(); polSheet(id); }
    else if (x === 'acc') { accId = t.dataset.v; draw(); }
    else if (x === 'pick') { const old = { ...S.doc.entries[t.dataset.v] }; put('entries', { ...old, pol: id }); done(() => put('entries', old)); }
    else if (x === 'add') {
      const acc = account(), amount = parseMoney(F.amount, acc.currency);
      if (amount <= 0) { toast(T('Enter an amount')); return $('#p-amount', root).focus(); }
      const entry = { id: uid(), bookId: PERSONAL_ID, type: 'expense', desc: p.name, amount, paidBy: me().id, split: { [me().id]: amount }, method: 'equal', date: F.date, cat: '🛡️', note: '', createdAt: now(), pol: id };
      batchPuts(() => { entry.accountId = storeAccount(acc).id; put('entries', entry); });
      buzz(); done(() => del('entries', entry.id));
    }
  });
  draw();
}

/* ───────────────────────── add or edit ───────────────────────── */
function polForm(id, pre = {}) {
  const ex = polById(id), today = isoDay(Date.now());
  const shown = ex ? (polReport().find(r => r.id === ex.id) || {}).next || ex.next : '';
  const F = ex ? { type: ex.type, name: ex.name, insurer: ex.insurer, number: ex.number, covers: ex.covers.map(c => ({ ...c })), cover: ex.cover ? toInput(ex.cover, ex.currency) : '', currency: ex.currency, amount: ex.amount ? toInput(ex.amount, ex.currency) : '',
      every: ex.unit ? ex.unit + '|' + ex.every : '|1', next: shown, start: ex.start, accId: ex.accountId || '', remind: ex.remind, note: ex.note }
    : { type: pre.type || 'vehicle', name: pre.name || '', insurer: '', number: '', covers: pre.covers || [], cover: '', currency: pre.currency || viewCurrency(), amount: '', every: 'year|1', next: '', start: today, accId: '', remind: 15, note: '' };
  const lastClose = ex && ex.closedOn, C = { closed: !!(ex && ex.closedOn), on: ex && ex.closedOn || '', why: ex && ex.closeNote || '' };
  const o = openSheet('<div id="pform"></div>'), root = $('#pform', o);
  const pull = () => { root.querySelectorAll('input[id^="pf-"]').forEach(i => { F[i.id.slice(3)] = i.value; }); closePull(root, C, 'pc'); };
  const field = (key, label, extra = '') => `<label class="field"><span>${label}</span><input id="pf-${key}" value="${esc(F[key])}" ${extra}></label>`;
  const chips = (x, list, on) => list.map(([v, label]) => `<button class="pc ${String(on) === String(v) ? 'on' : ''}" data-x="${x}" data-v="${v}" aria-pressed="${String(on) === String(v)}">${esc(label)}</button>`).join('');
  const targets = () => [...live('assets').filter(a => !a.soldOn && !a.closedOn).map(a => ({ k: 'asset', id: a.id, name: a.name, sub: ASSET_LABEL(a.group) })), ...contacts().map(c => ({ k: 'person', id: c.id, name: c.name, sub: T('Person') }))];
  const has = (k, i) => F.covers.some(c => c.k === k && c.id === i);
  function draw() {
    const list = targets();
    root.innerHTML = `<div class="sh-head"><h2>${ex ? eT('Edit') : eT('Add policy')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <div class="lbl">${eT('Type')}</div><div class="pcs" id="ptypes">${chips('ptype', POL_TYPES.map(t => [t[0], T(t[1])]), F.type)}</div>
      ${field('name', eT('Name'), `maxlength="60" autocomplete="off" placeholder="${eT('For example, Car comprehensive')}"`)}
      ${field('insurer', eT('Insurer'), 'maxlength="60" autocomplete="off"')}
      ${field('number', eT('Policy number'), `maxlength="40" autocomplete="off" placeholder="${eT('Optional')}"`)}
      ${list.length ? `<div class="lbl">${eT('Covers')} <small>${eT('optional')}</small></div><div class="card pad" id="pcovers">${list.map(c => `<button class="mrow link-row mv" data-x="ptick" data-k="${c.k}" data-v="${esc(c.id)}" aria-pressed="${has(c.k, c.id)}">${tickBox(has(c.k, c.id))}<div class="grow"><b>${esc(c.name)}</b><br><small class="muted">${esc(c.sub)}</small></div></button>`).join('')}</div>` : ''}
      <div class="field"><span>${eT('Currency')}</span><button class="curbtn" data-x="cur"><b>${esc(curTitle(F.currency))}</b><small>${esc(curName(F.currency))}</small>${icon('next')}</button></div>
      ${field('cover', `${eT('Cover amount')} (${esc(F.currency)})`, `inputmode="decimal" autocomplete="off" placeholder="${eT('Optional')}"`)}
      ${field('amount', `${eT('Premium')} (${esc(F.currency)})`, `inputmode="decimal" autocomplete="off" placeholder="${eT('Leave empty if it varies')}"`)}
      <div class="lbl">${eT('Premium every')}</div><div class="pcs" id="pevery">${chips('pevery', POL_EVERY.map(t => [t[0], T(t[1])]), F.every)}</div>
      <div class="row2">${field('start', eT('Starts on'), 'type="date"')}${F.every !== '|1' ? field('next', eT('Renews on'), 'type="date"') : ''}</div>
      ${F.every !== '|1' ? `<div class="lbl">${eT('Remind me')}</div><div class="pcs">${chips('premind', [[0, T('On the day')], ...[7, 15, 30].map(n => [n, Tn(n, '{n} day before', '{n} days before')])], F.remind)}</div>` : ''}
      <div class="lbl">${eT('Usually paid from')}</div><div class="pcs scroll" id="accs">${payerChips(inViewFirst(openAccounts(F.accId), F.currency), F.accId, false)}<button class="pc ${F.accId ? '' : 'on'}" data-x="acc" data-v="">${eT('Any account')}</button></div>
      ${field('note', eT('Note'), `maxlength="300" placeholder="${eT('Optional')}"`)}
      ${ex ? closeFields(C, 'pc') : ''}
      <button class="cta" data-x="save">${eT('Save')}</button>`;
    keepChosenInSight(root);
  }
  if (ex) closeWatch(root, C, 'pc', () => { pull(); draw(); });
  const back = () => { closeSheet(); if (ex) polSheet(ex.id); };
  function save() {
    const name = F.name.trim(), say = (msg, key) => { toast(msg); const i = $('#pf-' + key, root); if (i) i.focus(); };
    if (!name) return say(T('Enter a name'), 'name');
    const money = k => F[k].trim() ? parseMoney(F[k], F.currency) : 0, amount = money('amount'), cover = money('cover');
    if (amount < 0 || (F.amount.trim() && !amount)) return say(T('Enter an amount'), 'amount');
    if (cover < 0 || (F.cover.trim() && !cover)) return say(T('Enter an amount'), 'cover');
    const [, , unit, every] = POL_EVERY.find(t => t[0] === F.every) || POL_EVERY[2];
    const same = ex && unit === ex.unit && every === ex.every && F.next === shown;
    const rec = { id: ex ? ex.id : uid(), name, type: F.type, insurer: F.insurer.trim(), number: F.number.trim(), currency: F.currency, cover, amount, unit, every, next: !unit ? '' : same ? ex.next : F.next || F.start || today,
      start: F.start || '', remind: F.remind, accountId: F.accId, covers: F.covers, note: F.note.trim(), match: ex ? ex.match : '', closedOn: ex ? ex.closedOn : '', closeNote: ex ? ex.closeNote : '', createdAt: ex ? ex.createdAt : now() };
    if (ex) { if (C.closed) { rec.closedOn = C.on || today; rec.closeNote = C.why.trim(); } else { rec.closedOn = ''; rec.closeNote = ''; if (ex.closedOn && unit && !rec.next) rec.next = today; } }
    batchPuts(() => { if (rec.accountId) { const a = accountList().find(x => x.id === rec.accountId); if (a) rec.accountId = storeAccount(a).id; } put('policies', rec); });
    closeSheet(); polSheet(rec.id); toast(T('Saved'));
  }
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); pull(); save(); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x, v = t.dataset.v; pull();
    if (x === 'close') back();
    else if (x === 'ptype') { F.type = v; draw(); }
    else if (x === 'pevery') { F.every = v; if (v !== '|1' && !F.next) F.next = today; draw(); }
    else if (x === 'premind') { F.remind = +v; draw(); }
    else if (x === 'ptick') { const k = t.dataset.k; F.covers = has(k, v) ? F.covers.filter(c => !(c.k === k && c.id === v)) : [...F.covers, { k, id: v }]; draw(); }
    else if (x === 'acc') { F.accId = v; draw(); }
    else if (x === 'cur') pickCurrency(F.currency).then(c => { if (c) { F.currency = c; draw(); } });
    else if (x === 'save') save();
  });
  draw();
  if (!ex) setTimeout(() => { const i = $('#pf-name', root); i && i.focus(); }, 60);
}

/* "Insurance" on an asset's sheet: the policies that cover it, and a way to add one. */
function assetInsurance(a) {
  const rows = polsFor('asset', a.id);
  return `<div class="lbl">${eT('Insurance')}</div>${rows.length ? `<div class="card pad">${rows.map(r => `<button class="mrow link-row" data-x="pol-open" data-v="${esc(r.id)}"><span class="tx-ico sm">${icon(polType(r.p)[2])}</span><div class="grow"><b>${esc(r.p.name)}</b><br><small class="${r.state === 'overdue' ? 'neg' : 'muted'}">${esc([r.p.insurer, r.next && polDueText(r)].filter(Boolean).join(' · '))}</small></div>${icon('next')}</button>`).join('')}</div>` : ''}
    <div class="btns two"><button class="btn" data-x="pol-add">${icon('shield')} ${eT('Add insurance')}</button></div>`;
}
/* "Covered by" on a person's card. */
function personInsurance(id) {
  const rows = polsFor('person', id); if (!rows.length) return '';
  return `<div class="lbl">${eT('Covered by')}</div>${rows.map(r => `<button class="mrow link-row" data-act="open-policy" data-id="${esc(r.id)}"><span class="tx-ico sm">${icon(polType(r.p)[2])}</span><div class="grow"><b>${esc(r.p.name)}</b><br><small class="muted">${esc([r.p.insurer, r.next && polDueText(r)].filter(Boolean).join(' · '))}</small></div>${icon('next')}</button>`).join('')}`;
}
