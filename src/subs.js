/* SplitBook – Subscriptions and other regular payments: what they are, when they are next due, and their history. */
'use strict';

/* ───────────────────────── subscriptions ─────────────────────────
   A register, kept apart from the money itself: it never creates an entry on its own, so nothing is counted twice.
   A payment is an ordinary expense that points to its subscription with `sub` (chosen from those already recorded, or
   added by you). The next due date follows from the schedule and the latest payment. */
const subList = () => live('subs');
const subById = id => { const s = id && S.doc.subs[id]; return s && !s.deleted ? s : null; };
const subOf = e => e && !e.deleted && e.sub && e.type === 'expense' && e.bookId === PERSONAL_ID ? subById(e.sub) || undefined : undefined;
function subPayments() {                                         // subscription id → its payments, newest first
  const m = new Map();
  for (const e of bookEntries(PERSONAL_ID)) { if (!subOf(e)) continue; if (!m.has(e.sub)) m.set(e.sub, []); m.get(e.sub).push(e); }
  return m;
}
const plusDays = (day, n) => { const [y, m, d] = day.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
/* The i-th date of a schedule that starts on `day`. Month ends are handled as for repeating entries. */
const subStep = (day, s, i) => s.unit === 'week' ? plusDays(day, 7 * s.every * i) : addMonthsTo(day, (s.unit === 'year' ? 12 : 1) * s.every * i);
const subPeriodDays = s => ({ week: 7, month: 30, year: 365 })[s.unit] * s.every;
/* The first date on the schedule that the latest payment does not cover (one more than half a period after it). */
function subNext(s, paidOn) {
  if (s.closedOn || !s.unit || !s.next) return '';
  if (!paidOn) return s.next;
  const covered = plusDays(paidOn, Math.floor(subPeriodDays(s) / 2));
  for (let i = 0; i < 2000; i++) { const d = subStep(s.next, s, i); if (d > covered) return d; }
  return '';
}
const subMonthly = s => !s.unit ? 0 : s.unit === 'week' ? s.amount * 52 / 12 / s.every : s.amount / ((s.unit === 'year' ? 12 : 1) * s.every);
function subReport(asOf = isoDay(Date.now())) {
  const all = subPayments();
  return subList().map(s => {
    const paid = all.get(s.id) || [], next = subNext(s, paid.length ? paid[0].date : ''), daysLeft = next ? daysBetween(asOf, next) : null;
    const state = s.closedOn ? 'closed' : !next ? 'open' : daysLeft < 0 ? 'overdue' : daysLeft <= s.remind ? 'due' : 'ok';
    return { s, id: s.id, paid, next, daysLeft, state, total: paid.reduce((t, e) => t + (entryCur(e) === s.currency ? e.amount : 0), 0) };
  }).sort((a, b) => a.state === 'closed' && b.state === 'closed' ? b.s.closedOn.localeCompare(a.s.closedOn)
    : ((a.next || '9999') < (b.next || '9999') ? -1 : (a.next || '9999') > (b.next || '9999') ? 1 : 0) || a.s.name.localeCompare(b.s.name));
}
/* Expenses not yet linked to anything that look like a payment of this subscription: those carrying its statement text, or,
   without one, its exact amount or its name. Where there is a usual amount, the text or name must come with a similar one
   ("Apple" is also on every Apple Pay purchase). */
function subMatches(s) {
  const text = (s.match || '').trim().toLowerCase(), name = s.name.trim().toLowerCase();
  return bookEntries(PERSONAL_ID).filter(e => {
    if (e.type !== 'expense' || e.owe || e.asset || e.repeat || subOf(e) || polOf(e)) return false;
    const words = entryText(e).toLowerCase(), same = entryCur(e) === s.currency, near = !s.amount || !same || Math.abs(e.amount - s.amount) <= s.amount * 0.25;
    if (text) return near && words.includes(text);
    return same && ((s.amount > 0 && e.amount === s.amount) || (near && name.length > 2 && words.includes(name)));
  });
}
function everyText(s) {
  if (!s.unit) return T('No fixed date');
  const n = s.every;
  if (s.unit === 'week') return Tn(n, 'Every week', 'Every {n} weeks');
  if (s.unit === 'month') return Tn(n, 'Every month', 'Every {n} months');
  return Tn(n, 'Every year', 'Every {n} years');
}
const subAmount = s => s.amount ? fmt(s.amount, s.currency) : T('Varies');
const subDueText = r => r.state === 'overdue' ? Tn(-r.daysLeft, 'Overdue by {n} day', 'Overdue by {n} days') : r.daysLeft === 0 ? T('Due today') : T('Due {date}', { date: shortDate(r.next) });
function subTitle(r) {
  const who = r.s.name;
  return r.state === 'overdue' ? Tn(-r.daysLeft, '{who} payment overdue by {n} day', '{who} payment overdue by {n} days', { who }) : r.daysLeft === 0 ? T('{who} payment due today', { who })
    : Tn(r.daysLeft, '{who} payment due in {n} day', '{who} payment due in {n} days', { who });
}
const subUrgent = () => subReport().filter(r => r.state === 'overdue' || r.state === 'due');

/* ───────────────────────── screens ───────────────────────── */
const SUB_KINDS = [['entertainment', 'Entertainment'], ['software', 'Software & apps'], ['utilities', 'Bills & utilities'], ['insurance', 'Insurance'], ['health', 'Health & fitness'], ['other', 'Other']];
const subKind = s => (SUB_KINDS.find(k => k[0] === s.kind) || [])[1] || '';
function subRow(r) {
  const s = r.s, acc = accountById(s.accountId);
  const line = r.state === 'closed' ? T('Closed {date}', { date: fullDate(s.closedOn) }) : [everyText(s), subKind(s) && T(subKind(s)), acc && accountName(acc)].filter(Boolean).join(' · ');
  const last = r.state === 'closed' ? (s.history.length && s.history[s.history.length - 1].note) || '' : r.next ? subDueText(r) : '';
  return `<button class="mrow link-row owe sub" data-act="open-sub" data-id="${esc(r.id)}"><span class="tx-ico sm">${icon('repeat')}</span>
    <div class="grow"><b>${esc(s.name)}</b><br><small class="muted">${esc(line)}</small>${last ? `<br><small class="${r.state === 'overdue' ? 'neg' : 'muted'}">${esc(last)}</small>` : ''}</div><span>${esc(subAmount(s))}</span></button>`;
}
/* What the running subscriptions cost a month, in each currency. */
function subCosts(list) {
  const t = {};
  for (const r of list) if (r.state !== 'closed' && subMonthly(r.s)) t[r.s.currency] = (t[r.s.currency] || 0) + subMonthly(r.s);
  return Object.entries(t).map(([c, v]) => [c, Math.round(v)]);
}
const subCard = rows => `<div class="card pad">${rows.map(subRow).join('')}</div>`;
function subscriptionsView() {
  const all = subReport(), due = all.filter(r => r.state === 'overdue' || r.state === 'due'), active = all.filter(r => r.state === 'ok' || r.state === 'open'), closed = all.filter(r => r.state === 'closed');
  const costs = subCosts(all);
  const group = (label, rows) => rows.length ? blk(`<div class="sec-row"><h2>${label} <small class="muted">${rows.length}</small></h2></div>${subCard(rows)}`) : '';
  return `${topBar(eT('Subscriptions'), false, toolBtn('add-sub', 'plus', T('Add'), T('Add subscription')))}<main><div class="flow">
    ${costs.length ? `<section class="blk"><div class="card pad" id="subcost">${costs.map(([c, v]) => `<div class="worth"><div class="bal-top"><b>${esc(c)}</b><span>${eT('{amt}/mo', { amt: fmt(v, c) })}</span></div><small class="muted">${eT('{amt} a year', { amt: fmt(v * 12, c) })}</small></div>`).join('')}</div></section>` : ''}
    ${group(eT('Due'), due)}${group(eT('Active'), active)}${group(eT('Closed'), closed)}</div>${all.length ? '' : emptyNote(T('Nothing recorded'))}</main>${navBar('subscriptions')}`;
}

/* ───────────────────────── one subscription ───────────────────────── */
const SHOWN_PAYMENTS = 12;
function subSheet(id) {
  const o = openSheet('<div id="sview"></div>'), root = $('#sview', o);
  let every = false;
  const entryRow = (e, act, label, ico) => `<div class="acc-row"><button class="mrow link-row mv" data-x="entry" data-v="${esc(e.id)}"><div class="grow"><b>${esc(e.desc)}</b><br><small class="muted">${esc(fullDate(e.date))} · ${esc(accountName(accountOf(e)))}</small></div><span>${fmt(e.amount, entryCur(e))}</span></button><button class="acc-edit" data-x="${act}" data-v="${esc(e.id)}" aria-label="${label}: ${esc(e.desc)} ${esc(shortDate(e.date))}">${icon(ico)}</button></div>`;
  const draw = () => {
    const r = subReport().find(x => x.id === id); if (!r) return closeSheet();
    const s = r.s, closed = r.state === 'closed', acc = accountById(s.accountId), found = subMatches(s);
    const events = s.history.slice().reverse().map(h => `<div class="mrow"><div class="grow"><b>${esc(h.type === 'closed' ? T('Closed') : T('Reopened'))}</b><br><small class="muted">${esc(fullDate(h.on))}${h.note ? ' · ' + esc(h.note) : ''}</small></div></div>`).join('');
    root.innerHTML = `<div class="sh-head"><h2>${esc(s.name)}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <p class="note">${[subAmount(s), everyText(s), acc && accountName(acc), s.note].filter(Boolean).map(esc).join(' · ')}</p>
      ${closed ? `<p class="note">${eT('Closed {date}', { date: fullDate(s.closedOn) })}</p>` : r.next ? `<p class="note sub-due ${r.state === 'overdue' ? 'neg' : ''}">${esc(subDueText(r))}</p>` : ''}
      <button class="cta" data-x="${closed ? 'reopen' : 'pay'}">${closed ? eT('Reopen') : eT('Record payment')}</button>
      ${closed ? '' : `<div class="btns two">${r.next ? `<button class="btn" data-x="skip">${eT('Skip this one')}</button>` : ''}<button class="btn" data-x="stop">${eT('Close subscription')}</button></div>`}
      <div class="btns two"><button class="btn" data-x="edit">${icon('edit')} ${eT('Edit')}</button><button class="btn danger" data-x="del">${icon('trash')} ${eT('Delete')}</button></div>
      ${found.length ? `<div class="lbl">${eT('Possible payments')} · ${found.length}</div><div class="card pad" id="found">${found.slice(0, 30).map(e => entryRow(e, 'link', T('Link'), 'plus')).join('')}</div>` : ''}
      <div class="lbl">${eT('Payments')}${r.paid.length ? ` · ${r.paid.length}${r.total ? ' · ' + esc(fmt(r.total, s.currency)) : ''}` : ''}</div>
      ${r.paid.length ? `<div class="card pad" id="paid">${(every ? r.paid : r.paid.slice(0, SHOWN_PAYMENTS)).map(e => entryRow(e, 'unlink', T('Unlink'), 'close')).join('')}${!every && r.paid.length > SHOWN_PAYMENTS ? `<button class="btn more" data-x="all">${eT('Show older · {n} more', { n: r.paid.length - SHOWN_PAYMENTS })}</button>` : ''}</div>` : `<p class="note">${eT('Nothing recorded')}</p>`}
      ${events ? `<div class="lbl">${eT('History')}</div><div class="card pad" id="events">${events}</div>` : ''}`;
  };
  draw();
  /* Links or unlinks entries, and redraws; undo restores them. */
  const relink = (entries, to, message) => {
    const before = entries.map(e => ({ ...e }));
    batchPuts(() => entries.forEach(e => { const n = { ...e }; if (to) n.sub = to; else delete n.sub; put('entries', n); }));
    draw(); toast(message, () => { batchPuts(() => before.forEach(e => put('entries', e))); if (root.isConnected) draw(); });
  };
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x, v = t.dataset.v, s = subById(id);
    if (x === 'close') closeSheet();
    else if (x === 'pay') subPay(id);
    else if (x === 'stop' || x === 'reopen') subTurn(id, x === 'stop');
    else if (x === 'skip') { const r = subReport().find(y => y.id === id), old = { ...s }; put('subs', { ...s, next: subStep(r.next, s, 1) }); draw(); toast(T('Skipped'), () => { put('subs', old); if (root.isConnected) draw(); }); }
    else if (x === 'edit') subForm(id);
    else if (x === 'del') deleteSub(id);
    else if (x === 'all') { every = true; draw(); }
    else if (x === 'entry') entrySheet(v);
    else if (x === 'link') relink([S.doc.entries[v]], id, T('Payment linked'));
    else if (x === 'unlink') relink([S.doc.entries[v]], null, T('Payment unlinked'));
  });
}
async function deleteSub(id) {
  const s = subById(id); if (!s) return;
  if (!(await askConfirm({ title: T('Delete “{name}”?', { name: s.name }), message: T('Its payments stay in your spending. To keep the history, close it instead.'), ok: T('Delete'), danger: true }))) return;
  const old = { ...s }; del('subs', id); closeSheet(); toast(T('Deleted'), () => { put('subs', old); toast(T('Restored')); });
}

/* Closing or reopening, kept in the history. */
function subTurn(id, closing) {
  const s = subById(id); if (!s) return;
  const today = isoDay(Date.now()), o = openSheet('<div id="sturn"></div>'), root = $('#sturn', o);
  root.innerHTML = `<div class="sh-head"><h2>${closing ? eT('Close subscription') : eT('Reopen')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <p class="note">${esc(s.name)}</p>
    ${closing ? `<label class="field"><span>${eT('Closed on')}</span><input id="t-on" type="date" value="${today}"></label><label class="field"><span>${eT('Reason')}</span><input id="t-note" maxlength="200" autocomplete="off" placeholder="${eT('Optional')}"></label>`
      : s.unit ? `<label class="field"><span>${eT('Next due date')}</span><input id="t-on" type="date" value="${today}"></label>` : ''}
    <button class="cta" data-x="save">${eT('Save')}</button>`;
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return;
    if (t.dataset.x === 'save') {
      const on = ($('#t-on', root) || {}).value || today, note = closing ? $('#t-note', root).value.trim() : '', old = { ...s };
      put('subs', { ...s, closedOn: closing ? on : '', next: closing ? s.next : s.unit ? on : '', history: [...s.history, { type: closing ? 'closed' : 'reopened', on: closing ? on : today, note }] });
      closeSheet(); subSheet(id); toast(closing ? T('Subscription closed') : T('Subscription reopened'), () => { put('subs', old); if ($('#sview')) subSheet(id); });
    } else if (t.dataset.x === 'close') { closeSheet(); subSheet(id); }
  });
}

/* A payment: pick the expense already recorded, or add it. */
function subPay(id) {
  const s = subById(id); if (!s) return;
  const matches = subMatches(s), today = isoDay(Date.now()), since = plusDays(today, -45), seen = new Set(matches.map(e => e.id));
  const near = bookEntries(PERSONAL_ID).filter(e => e.type === 'expense' && !e.owe && !e.asset && !e.repeat && !subOf(e) && !seen.has(e.id) && e.date >= since && entryCur(e) === s.currency && s.amount && Math.abs(e.amount - s.amount) <= s.amount * 0.2);
  const choices = [...matches, ...near].slice(0, 8);
  const accounts = openAccounts(s.accountId).slice().sort((a, b) => (b.currency === s.currency) - (a.currency === s.currency));
  /* Suggested: its usual account, else the one that paid it last, else the one last used for an entry in this currency. */
  let last = null; try { last = localStorage.getItem('sb.acc'); } catch {}
  const latest = (subPayments().get(id) || [])[0];
  let accId = [s.accountId, latest && accountOf(latest).id, accounts.some(a => a.id === last && a.currency === s.currency) && last].find(x => accounts.some(a => a.id === x))
    || (accounts.find(a => a.currency === s.currency) || accounts[0]).id;
  const F = { amount: '', date: today };
  const account = () => accountList().find(a => a.id === accId) || mainAccount(s.currency);
  const o = openSheet('<div id="spay"></div>'), root = $('#spay', o);
  const pull = () => { const g = k => $(k, root); if (g('#p-amount')) F.amount = g('#p-amount').value; if (g('#p-date')) F.date = g('#p-date').value || F.date; };
  const usual = () => s.amount && account().currency === s.currency ? toInput(s.amount, s.currency) : '';
  F.amount = usual();
  function draw() {
    const acc = account();
    root.innerHTML = `<div class="sh-head"><h2>${eT('Record payment')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <p class="note">${esc(s.name)} · ${esc(subAmount(s))}</p>
      ${choices.length ? `<div class="lbl">${eT('Already recorded? Choose it')}</div><div class="card pad" id="choices">${choices.map(e => `<button class="mrow link-row mv" data-x="pick" data-v="${esc(e.id)}"><div class="grow"><b>${esc(e.desc)}</b><br><small class="muted">${esc(fullDate(e.date))} · ${esc(accountName(accountOf(e)))}</small></div><span>${fmt(e.amount, entryCur(e))}</span></button>`).join('')}</div><div class="lbl">${eT('Not recorded yet? Add it')}</div>` : ''}
      <div class="lbl">${eT('Paid from')}</div><div class="pcs scroll" id="accs">${payerChips(accounts, accId, false)}</div>
      <label class="field"><span>${eT('Amount')} (${esc(acc.currency)})</span><input id="p-amount" inputmode="decimal" autocomplete="off" value="${esc(F.amount)}" placeholder="0"></label>
      <label class="field"><span>${eT('Date')}</span><input id="p-date" type="date" data-required value="${esc(F.date)}"></label>
      <button class="cta" data-x="add">${eT('Add expense')}</button>`;
    keepChosenInSight(root);
  }
  const done = (undo) => { closeSheet(); subSheet(id); toast(T('Payment recorded'), () => { undo(); if ($('#sview')) subSheet(id); }); };
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x; pull();
    if (x === 'close') { closeSheet(); subSheet(id); }
    else if (x === 'acc') { const was = usual(); accId = t.dataset.v; if (F.amount === was) F.amount = usual(); draw(); }
    else if (x === 'pick') { const old = { ...S.doc.entries[t.dataset.v] }; put('entries', { ...old, sub: id }); done(() => put('entries', old)); }
    else if (x === 'add') {
      const acc = account(), amount = parseMoney(F.amount, acc.currency);
      if (amount <= 0) { toast(T('Enter an amount')); return $('#p-amount', root).focus(); }
      const entry = { id: uid(), bookId: PERSONAL_ID, type: 'expense', desc: s.name, amount, paidBy: me().id, split: { [me().id]: amount }, method: 'equal', date: F.date, cat: '🔁', note: '', createdAt: now(), sub: id };
      batchPuts(() => { entry.accountId = storeAccount(acc).id; put('entries', entry); });
      buzz(); done(() => del('entries', entry.id));
    }
  });
  draw();
}

function subForm(id) {
  const ex = subById(id), today = isoDay(Date.now()), cur0 = ex ? ex.currency : viewCurrency();
  const F = ex ? { name: ex.name, amount: ex.amount ? toInput(ex.amount, ex.currency) : '', currency: ex.currency, unit: ex.unit, every: String(ex.every), next: '', accId: ex.accountId || '', remind: ex.remind, kind: ex.kind || '', match: ex.match, note: ex.note }
    : { name: '', amount: '', currency: cur0, unit: 'month', every: '1', next: today, accId: '', remind: 3, kind: '', match: '', note: '' };
  const shownNext = ex ? (subReport().find(r => r.id === ex.id) || {}).next || ex.next : today;
  if (ex) F.next = shownNext;
  const lastClose = ex ? ex.history.slice().reverse().find(h => h.type === 'closed') : null, C = { closed: !!(ex && ex.closedOn), on: ex && ex.closedOn || '', why: ex && ex.closedOn && lastClose ? lastClose.note || '' : '' };
  const o = openSheet('<div id="sform"></div>'), root = $('#sform', o);
  const pull = () => { root.querySelectorAll('input[id^="s-"]').forEach(i => { F[i.id.slice(2)] = i.value; }); closePull(root, C, 'sc'); };
  const field = (key, label, extra = '') => `<label class="field"><span>${label}</span><input id="s-${key}" value="${esc(F[key])}" ${extra}></label>`;
  const chips = (x, list, on) => list.map(([v, label]) => `<button class="pc ${String(on) === String(v) ? 'on' : ''}" data-x="${x}" data-v="${v}" aria-pressed="${String(on) === String(v)}">${esc(label)}</button>`).join('');
  function draw() {
    root.innerHTML = `<div class="sh-head"><h2>${ex ? eT('Edit') : eT('Add subscription')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      ${field('name', eT('Name'), 'maxlength="60" autocomplete="off"')}
      ${field('amount', `${eT('Amount')} (${esc(F.currency)})`, `inputmode="decimal" autocomplete="off" placeholder="${eT('Leave empty if it varies')}"`)}
      <div class="field"><span>${eT('Currency')}</span><button class="curbtn" data-x="cur"><b>${esc(curTitle(F.currency))}</b><small>${esc(curName(F.currency))}</small>${icon('next')}</button></div>
      <div class="lbl">${eT('Repeats')}</div><div class="pcs" id="units">${chips('unit', [['week', T('Weeks')], ['month', T('Months')], ['year', T('Years')], ['', T('No fixed date')]], F.unit)}</div>
      ${F.unit ? `<div class="row2">${field('every', eT('Every how many'), 'inputmode="numeric" autocomplete="off"')}${field('next', eT('Next due date'), 'type="date"')}</div>
        <div class="lbl">${eT('Remind me')}</div><div class="pcs">${chips('remind', [[0, T('On the day')], ...[1, 3, 7].map(n => [n, Tn(n, '{n} day before', '{n} days before')])], F.remind)}</div>` : ''}
      <div class="lbl">${eT('Kind')} <small>${eT('optional')}</small></div><div class="pcs" id="skinds">${SUB_KINDS.map(([k, l]) => `<button class="pc ${F.kind === k ? 'on' : ''}" data-x="skind" data-v="${k}" aria-pressed="${F.kind === k}">${esc(T(l))}</button>`).join('')}</div>
      <div class="lbl">${eT('Usually paid from')}</div><div class="pcs scroll" id="accs">${payerChips(inViewFirst(openAccounts(F.accId), F.currency), F.accId, false)}<button class="pc ${F.accId ? '' : 'on'}" data-x="acc" data-v="">${eT('Any account')}</button></div>
      ${field('match', eT('Text on your statement'), `maxlength="60" autocomplete="off" placeholder="${eT('Helps find its payments')}"`)}
      ${field('note', eT('Note'), `maxlength="300" placeholder="${eT('Optional')}"`)}
      ${ex ? closeFields(C, 'sc') : ''}
      <button class="cta" data-x="save">${eT('Save')}</button>`;
    keepChosenInSight(root);
  }
  if (ex) closeWatch(root, C, 'sc', () => { pull(); draw(); });
  const back = () => { closeSheet(); if (ex) subSheet(ex.id); };
  function save() {
    const name = F.name.trim(), say = (msg, key) => { toast(msg); const i = $('#s-' + key, root); if (i) i.focus(); };
    if (!name) return say(T('Enter a name'), 'name');
    const amount = F.amount.trim() ? parseMoney(F.amount, F.currency) : 0, every = F.unit ? parseInt(F.every, 10) : 1;
    if (amount < 0 || (F.amount.trim() && !amount)) return say(T('Enter an amount'), 'amount');
    if (F.unit && !(every >= 1 && every <= 120)) return say(T('Enter a number from 1 to 120'), 'every');
    /* The schedule is restarted from the date shown only when it, or the frequency, was changed. */
    const same = ex && F.unit === ex.unit && every === ex.every && F.next === shownNext;
    const rec = { id: ex ? ex.id : uid(), name, currency: F.currency, amount, unit: F.unit, every, next: !F.unit ? '' : same ? ex.next : F.next || today, accountId: F.accId, remind: F.remind, kind: F.kind || undefined,
      match: F.match.trim(), note: F.note.trim(), closedOn: ex ? ex.closedOn : '', history: ex ? ex.history : [], createdAt: ex ? ex.createdAt : now() };
    if (ex) {                                                       // the Closed switch: closing or reopening is kept in the history, with its reason
      const on = C.on || today, why = C.why.trim();
      if (C.closed && !ex.closedOn) { rec.closedOn = on; rec.history = [...ex.history, { type: 'closed', on, note: why }]; }
      else if (C.closed) { rec.closedOn = on; rec.history = ex.history.map(h => h === lastClose ? { ...h, on, note: why } : h); }
      else if (ex.closedOn) { rec.closedOn = ''; rec.history = [...ex.history, { type: 'reopened', on: today, note: '' }]; if (rec.unit && !rec.next) rec.next = today; }
    }
    batchPuts(() => { if (rec.accountId) { const a = accountList().find(x => x.id === rec.accountId); if (a) rec.accountId = storeAccount(a).id; } put('subs', rec); });
    closeSheet(); subSheet(rec.id); toast(T('Saved'));
  }
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); pull(); save(); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x, v = t.dataset.v; pull();
    if (x === 'close') back();
    else if (x === 'unit') { F.unit = v; if (v && !F.next) F.next = today; draw(); }
    else if (x === 'remind') { F.remind = +v; draw(); }
    else if (x === 'skind') { F.kind = F.kind === v ? '' : v; draw(); }
    else if (x === 'acc') { F.accId = v; draw(); }
    else if (x === 'cur') pickCurrency(F.currency).then(c => { if (c) { F.currency = c; draw(); } });
    else if (x === 'save') save();
  });
  draw();
  if (!ex) setTimeout(() => { const i = $('#s-name', root); i && i.focus(); }, 60);
}

/* ───────────────────────── reminders ───────────────────────── */
/* Once when it enters the reminder window, once on the day, then once a week while it stays unpaid. */
function subAlerts() {
  return subUrgent().map(r => ({ key: ['sub', r.id, r.next, r.state === 'overdue' ? 'late' + Math.floor((-r.daysLeft - 1) / 7) : r.daysLeft === 0 ? 'today' : 'soon'].join(':'), title: subTitle(r), body: subAmount(r.s) }));
}
