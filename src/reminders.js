/* SplitBook – The bell and the Notifications page: what is due (bills, subscriptions, loans, SIPs, bond interest, your own reminders),
   what you have dealt with, and the reminders you set yourself. */
'use strict';

/* ───────────────────────── your own reminders ─────────────────────────
   A reminder is { title, amount?, currency, accountId?, kind: 'rec' | 'fix', every, unit, start, ends, endDate, count, time, lead, push, note, pausedOn, done: [dates] }.
   A recurring one repeats from `start`; a fixed one happens once on `start`. `done` holds the dates that were marked done or skipped. */
const REM_UNITS = ['day', 'week', 'month', 'year'];
const remList = () => live('reminders');
const remAddTo = (base, unit, n) => {                                   // base plus n units, a month-end day stays on the month's last day
  const [y, m, d] = base.split('-').map(Number);
  if (unit === 'day') return ymd(new Date(y, m - 1, d + n));
  if (unit === 'week') return ymd(new Date(y, m - 1, d + 7 * n));
  const t = unit === 'year' ? new Date(y + n, m - 1, 1) : new Date(y, m - 1 + n, 1), last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  return ymd(new Date(t.getFullYear(), t.getMonth(), Math.min(d, last)));
};
/* The dates a reminder falls on between two days, both included. */
function remDates(r, from, to) {
  if (r.kind === 'fix') return r.start >= from && r.start <= to ? [r.start] : [];
  const out = [];
  for (let i = 0; i < 4000; i++) {
    if (r.ends === 'count' && i >= r.count) break;
    const d = remAddTo(r.start, r.unit, r.every * i);
    if (d > to || (r.ends === 'date' && r.endDate && d > r.endDate)) break;
    if (d >= from) out.push(d);
  }
  return out;
}
/* What is still to do: dates not yet done, from a month back (a missed one older than that is let go) to a month ahead. */
function remPending(r, today = isoDay(Date.now())) {
  if (r.pausedOn) return [];
  return remDates(r, addDays(today, -30), addDays(today, 30)).filter(d => !r.done.includes(d));
}
const unitName = u => T(u === 'day' ? 'day' : u === 'week' ? 'week' : u === 'month' ? 'month' : 'year');
const remEvery = r => r.every === 1 ? T(r.unit === 'day' ? 'Every day' : r.unit === 'week' ? 'Every week' : r.unit === 'month' ? 'Every month' : 'Every year')
  : r.unit === 'day' ? Tn(r.every, 'Every {n} day', 'Every {n} days') : r.unit === 'week' ? Tn(r.every, 'Every {n} week', 'Every {n} weeks') : r.unit === 'month' ? Tn(r.every, 'Every {n} month', 'Every {n} months') : Tn(r.every, 'Every {n} year', 'Every {n} years');
const remTimeText = t => { const [h, m] = t.split(':').map(Number), d = new Date(2000, 0, 1, h, m); return d.toLocaleTimeString(LOC(), { hour: 'numeric', minute: '2-digit' }); };
const remText = r => r.kind === 'fix' ? T('Fixed · {date}', { date: fullDate(r.start) }) : T('Recurring') + ' · ' + remEvery(r).toLowerCase() + ' · ' + remTimeText(r.time);
const remLeadText = n => n === 0 ? T('On the day') : n === 1 ? T('1 day before') : T('{n} days before', { n });
function remMark(r, date) { put('reminders', { ...r, done: [...new Set([...r.done, date])].sort().slice(-400) }); }

/* ───────────────────────── what is due ───────────────────────── */
const dueState = (d, today) => d < today ? 'late' : d === today ? 'today' : d <= addDays(today, 7) ? 'week' : 'later';
function whenText(d, today = isoDay(Date.now())) {
  const n = daysBetween(today, d);
  return n < 0 ? T('Overdue {n}d', { n: -n }) : n === 0 ? T('Due today') : n <= 7 ? T('Due in {n}d', { n }) : T('Due {date}', { date: shortDate(d) });
}
const noteLog = () => S.meta.ndone = S.meta.ndone || {};
const noteSnz = () => S.meta.snz = S.meta.snz || {};
/* Everything you could pay or do soon, nearest first. A snoozed or skipped one is left out. */
function dueItems() {
  const today = isoDay(Date.now()), horizon = addDays(today, 30), m = me(), out = [];
  const add = it => { if (!it.date || it.date > horizon) return; if (noteLog()[it.key] || (noteSnz()[it.key] || 0) > now()) return; out.push({ ...it, state: dueState(it.date, today) }); };
  for (const r of subReport()) if (r.next && r.state !== 'closed') add({ key: 'sub:' + r.id + ':' + r.next, kind: 'sub', id: r.id, title: r.s.name, label: T('Subscription'), amount: r.s.amount, cur: r.s.currency, date: r.next, icon: 'repeat' });
  for (const r of polReport()) if (r.next && r.state !== 'closed') add({ key: 'pol:' + r.id + ':' + r.next, kind: 'pol', id: r.id, title: r.p.name, label: T('Insurance'), amount: r.p.amount, cur: r.p.currency, date: r.next, icon: 'shield' });
  for (const e of live('entries')) {
    if (!e.repeat || !PERIOD[e.repeat] || e.type === 'income' || e.type === 'transfer') continue;
    const b = S.doc.books[e.bookId]; if (!b || b.deleted) continue;
    const mine = b.personal ? e.amount : ((m && e.split[m.id]) || 0); if (!mine) continue;
    const d = nextDue(e, addDays(today, -1)); if (d) add({ key: 'bill:' + e.id + ':' + d, kind: 'bill', id: e.id, title: e.desc || T('Expense'), label: T('Bill'), amount: mine, cur: entryCur(e), date: d, icon: 'repeat' });
  }
  if (m) for (const b of live('books')) for (const r of loanReport(b.id)) {
    if (r.settled || !r.due || (r.lender !== m.id && r.borrower !== m.id)) continue;
    add({ key: 'loan:' + r.id + ':' + r.due, kind: 'loan', id: b.id, title: r.entry.desc || T('Loan'), label: r.lender === m.id ? T('Lent') : T('Borrowed'), amount: r.out + r.intDebt, cur: b.currency, date: r.due, icon: 'loan' });
  }
  for (const r of owingReport()) if (r.due && !r.settled) add({ key: 'owe:' + r.id + ':' + r.due, kind: 'owe', id: r.id, title: r.name, label: r.side === 'lent' ? T('Lent') : T('Borrowed'), amount: r.emi ? Math.min(r.emi.amount, r.outstanding) : r.outstanding, cur: r.currency, date: r.due, icon: 'loan' });
  for (const x of investDue()) add({ key: 'inv:' + x.a.id + ':' + x.kind + ':' + x.date, kind: x.kind, id: x.a.id, title: x.a.name, label: x.kind === 'sip' ? T('SIP instalment') : T('Bond interest'), amount: x.amount, cur: x.a.currency, date: x.date, icon: x.kind === 'sip' ? 'repeat' : 'lock' });
  for (const r of remList()) for (const d of remPending(r, today)) add({ key: 'rem:' + r.id + ':' + d, kind: 'rem', id: r.id, title: r.title, label: T('My reminder'), amount: r.amount, cur: r.currency, date: d, icon: r.kind === 'fix' ? 'calendar' : 'bell' });
  return out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.title.localeCompare(b.title));
}
/* How many are overdue and how many fall in the next seven days: the bell and the Home banner. */
function dueCounts() {
  const items = cached(dueItems); let late = 0, week = 0;
  for (const it of items) { if (it.state === 'late') late++; else if (it.state === 'today' || it.state === 'week') week++; }
  return { late, week, n: late + week };
}
function notifBanner() {
  const c = dueCounts(); if (!c.n) return '';
  const title = c.late && c.week ? T('{a} overdue · {b} due this week', { a: c.late, b: c.week }) : c.late ? T('{n} overdue', { n: c.late }) : T('{n} due this week', { n: c.week });
  return `<button class="banner bill sub ${c.late ? 'due' : ''}" data-act="notifs"><span>${icon('alert')}</span><span><b>${esc(title)}</b><small>${eT('Open your notifications')}</small></span><i class="go">${icon('next')}</i></button>`;
}
/* The bell for the top of a screen. */
function bellBtn() {
  const n = dueCounts().n;
  return `<button class="iconbtn bell" data-act="notifs" aria-label="${esc(n ? T('Notifications') + ' · ' + n : T('Notifications'))}">${icon('bell')}${n ? `<span class="badge">${n > 99 ? '99+' : n}</span>` : ''}</button>`;
}

/* ───────────────────────── the page ───────────────────────── */
const NTABS = [['due', 'Due'], ['done', 'Done'], ['reminders', 'My reminders']];                     // the test reads the second words as strings to translate
const itemEnd = it => `<span class="end">${it.amount ? `<b>${esc(fmt(it.amount, it.cur))}</b>` : ''}${it.state === 'late' ? `<span class="itag late">${eT('Overdue')}</span>` : it.state === 'today' ? `<span class="itag brand">${eT('Today')}</span>` : it.state === 'week' ? `<span class="itag">${esc(daysBetween(isoDay(Date.now()), it.date) === 1 ? T('Tomorrow') : shortDate(it.date))}</span>` : `<span class="itag">${esc(shortDate(it.date))}</span>`}</span>`;
const itemRow = it => `<button class="ir" data-act="notif-item" data-key="${esc(it.key)}"><span class="tile">${icon(it.icon)}</span><span class="t"><b>${esc(it.title)}</b><small>${esc(it.label + ' · ' + whenText(it.date))}</small></span>${itemEnd(it)}</button>`;
function dueTab() {
  const items = cached(dueItems), on = notifGranted() && S.meta.notif && S.meta.notif.on;
  const groups = [['late', T('Overdue'), 'late'], ['today', T('Today'), ''], ['week', T('Next 7 days'), ''], ['later', T('Later'), '']];
  const push = on ? '' : `<div class="banner" style="margin:12px 0 0"><span>${icon('bell')}</span><span><b>${eT('Push is off on this device')}</b><small>${eT('Turn it on to be reminded when the app is closed')}</small></span><button class="bt i sm" data-act="settings-open" data-v="notifications">${eT('Turn on')}</button></div>`;
  if (!items.length) return push + `<div class="empty small"><b>${eT('Nothing is due')}</b><p>${eT('Bills, loans, SIPs and your reminders show here when they are near.')}</p></div>`;
  return push + groups.map(([k, label, cls]) => { const l = items.filter(i => i.state === k); return l.length ? `<div class="gl ${cls}">${esc(label)} · ${l.length}</div><div class="gcard">${l.map(itemRow).join('')}</div>` : ''; }).join('');
}
function doneItems() {
  const today = isoDay(Date.now()), since = addDays(today, -60), out = [];
  for (const [key, x] of Object.entries(noteLog())) if (x.day >= since) out.push({ key, title: x.title, label: x.how === 'skipped' ? T('Skipped') : T('Done'), amount: x.amount, cur: x.cur, date: x.day, icon: x.icon || 'check' });
  for (const [id, list] of subPayments()) { const s = S.doc.subs[id]; if (!s || s.deleted) continue; for (const e of list) if (e.date >= since) out.push({ key: 'subpaid:' + e.id, title: s.name, label: T('Subscription') + ' · ' + T('paid'), amount: e.amount, cur: entryCur(e), date: e.date, icon: 'repeat' }); }
  for (const r of remList()) for (const d of r.done) if (d >= since) out.push({ key: 'remdone:' + r.id + ':' + d, title: r.title, label: T('My reminder') + ' · ' + T('done'), amount: r.amount, cur: r.currency, date: d, icon: r.kind === 'fix' ? 'calendar' : 'bell' });
  return out.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : a.title.localeCompare(b.title));
}
function doneTab() {
  const items = doneItems(), week = addDays(isoDay(Date.now()), -7);
  if (!items.length) return `<div class="empty small"><b>${eT('Nothing yet')}</b><p>${eT('What you mark done, or skip, shows here.')}</p></div>`;
  const row = it => `<div class="ir"><span class="tile">${icon(it.icon)}</span><span class="t"><b>${esc(it.title)}</b><small>${esc(it.label + ' · ' + shortDate(it.date))}</small></span><span class="end">${it.amount ? `<b>${esc(fmt(it.amount, it.cur))}</b>` : ''}<span class="itag ok">${eT('Done')}</span></span></div>`;
  return [[T('This week'), items.filter(i => i.date > week)], [T('Earlier'), items.filter(i => i.date <= week)]].map(([label, l]) => l.length ? `<div class="gl">${esc(label)} · ${l.length}</div><div class="gcard">${l.map(row).join('')}</div>` : '').join('');
}
function remTab() {
  const list = remList().sort((a, b) => a.title.localeCompare(b.title)), on = (S.meta.notif || {}).on && notifGranted();
  const row = r => `<button class="ir" data-act="rem-open" data-id="${esc(r.id)}"><span class="tile">${icon(r.kind === 'fix' ? 'calendar' : 'repeat')}</span><span class="t"><b>${esc(r.title)}</b><small>${esc(remText(r) + (r.kind === 'rec' ? ' · ' + remLeadText(r.lead).toLowerCase() : '') + (r.pausedOn ? ' · ' + T('Paused') : ''))}</small></span><span class="end">${r.amount ? `<b>${esc(fmt(r.amount, r.currency))}</b>` : ''}<span class="itag ${r.push && on ? 'ok' : ''}">${r.push ? eT('Push') : eT('In app only')}</span></span></button>`;
  return `<div style="height:12px"></div>${list.length ? `<div class="gcard">${list.map(row).join('')}</div>` : `<div class="empty small"><b>${eT('No reminders yet')}</b><p>${eT('Set one for something that is not a bill, like renewing a policy.')}</p></div>`}
    <button class="bt p block" data-act="rem-add" style="margin-top:14px">${icon('plus')} ${eT('Add a reminder')}</button>
    <p class="note">${eT('Push, what you are told about and how early are in')} <a class="link" data-act="settings-open" data-v="notifications" style="display:inline">${eT('Settings')} → ${eT('Notifications')}</a>.</p>`;
}
function notificationsView() {
  const tab = ['due', 'done', 'reminders'].includes(S.ui.ntab) ? S.ui.ntab : 'due', c = dueCounts();
  return `${topBar(eT('Notifications'), false, '', null)}<main><div class="settings">
    <div class="seg2 full tabs3" role="tablist">${NTABS.map(([k, l]) => `<button role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}" data-act="ntab" data-v="${k}">${esc(l === 'Due' ? T('Due') : l === 'Done' ? T('Done') : T('My reminders'))}${k === 'due' && c.n ? `<span class="itag brand">${c.n}</span>` : ''}</button>`).join('')}</div>
    ${tab === 'due' ? dueTab() : tab === 'done' ? doneTab() : remTab()}</div></main>${navBar('notifications')}`;
}

/* ───────────────────────── an item, snooze, skip ───────────────────────── */
const NOTE_ACT = { sub: 'Record payment', pol: 'Record premium', bill: 'Open bill', loan: 'Open', owe: 'Open', sip: 'Match the bank entry', bond: 'Record interest', rem: 'Mark as done' };
const itemByKey = key => cached(dueItems).find(i => i.key === key);
function openItem(it) {
  if (it.kind === 'sub') subSheet(it.id);
  else if (it.kind === 'pol') polSheet(it.id);
  else if (it.kind === 'bill') entrySheet(it.id);
  else if (it.kind === 'loan') { S.ui.tab = 'balances'; go('book/' + it.id); }
  else if (it.kind === 'owe') owingSheet(it.id);
  else if (it.kind === 'sip' || it.kind === 'bond') assetSheet(it.id);
  else if (it.kind === 'rem') remSheet(it.id);
}
function noteItemSheet(key) {
  const it = itemByKey(key); if (!it) return;
  const o = openSheet(`<div class="sh-head"><h2>${esc(it.label)}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <div class="loan"><div style="display:flex;justify-content:space-between;gap:10px"><div><b>${esc(it.title)}</b><br><small class="muted">${esc(it.label + ' · ' + whenText(it.date) + ' · ' + fullDate(it.date))}</small></div>${it.amount ? `<b>${esc(fmt(it.amount, it.cur))}</b>` : ''}</div></div>
    <button class="bt p block" data-x="go" style="margin-top:12px">${eT(NOTE_ACT[it.kind])}</button>
    <div class="br"><button class="bt" data-x="snooze">${icon('bell')} ${eT('Snooze')}</button><button class="bt w" data-x="skip">${eT('Skip this one')}</button></div>`);
  o.addEventListener('click', e => {
    const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return;
    if (x === 'close') closeSheet();
    else if (x === 'go') { closeSheet(); if (it.kind === 'rem') { const r = S.doc.reminders[it.id]; if (r) { remMark(r, it.date); toast(T('Marked done')); } } else openItem(it); }
    else if (x === 'snooze') snoozeSheet(key);
    else if (x === 'skip') { closeSheet(); skipItem(it); }
  });
}
function skipItem(it) {
  if (it.kind === 'rem') { const r = S.doc.reminders[it.id], old = { ...r }; remMark(r, it.date); return toast(T('Skipped'), () => { put('reminders', old); }); }
  noteLog()[it.key] = { day: isoDay(Date.now()), how: 'skipped', title: it.title, amount: it.amount, cur: it.cur, icon: it.icon };
  persist(); toast(T('Skipped'), () => { delete noteLog()[it.key]; persist(); render(); }); render();
}
function snoozeSheet(key) {
  const d = new Date(), at = (days, h) => { const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, h, 0, 0).getTime(); return t; };
  const opts = [[T('In 1 hour'), now() + 36e5], [T('This evening, {time}', { time: remTimeText('18:00') }), at(0, 18) > now() ? at(0, 18) : at(1, 18)], [T('Tomorrow, {time}', { time: remTimeText('09:00') }), at(1, 9)], [T('Next week'), at(7, 9)]];
  const o = openSheet(`<div class="sh-head"><button class="iconbtn" data-x="back" aria-label="${eT('Back')}">${icon('back')}</button><h2>${eT('Snooze')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <div class="clist">${opts.map(([t], i) => `<button class="cur-row" data-x="at" data-i="${i}"><span class="cur-sym">${icon('bell')}</span><span class="grow"><b>${esc(t)}</b></span></button>`).join('')}</div>`);
  o.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x;
    if (x === 'close') closeSheet(); else if (x === 'back') noteItemSheet(key);
    else if (x === 'at') { noteSnz()[key] = opts[+t.dataset.i][1]; persist(); closeSheet(); toast(T('Snoozed')); render(); }
  });
}

/* ───────────────────────── a reminder: form and detail ───────────────────────── */
function remForm(id) {
  const ex = id && S.doc.reminders[id]; if (id && (!ex || ex.deleted)) return;
  const pb = personalBook(), cur = (pb && pb.currency) || viewCurrency();
  const F = ex ? { ...ex, amountText: ex.amount ? toInput(ex.amount, ex.currency) : '' }
    : { title: '', amountText: '', currency: cur, accountId: '', kind: 'rec', every: 1, unit: 'month', start: addDays(isoDay(Date.now()), 1), ends: 'never', endDate: '', count: 12, time: '09:00', lead: 1, push: true, note: '', done: [] };
  const o = openSheet('<div id="rf"></div>'), root = $('#rf', o), q = s => $(s, root);
  const keep = () => {
    if (!q('#r-title')) return; F.title = q('#r-title').value; F.amountText = q('#r-amt').value;
    F.time = q('#r-time').value || '09:00'; F.note = q('#r-note').value;
    if (F.kind === 'rec') { F.every = Math.max(1, Math.min(120, Math.round(+q('#r-n').value || 1))); F.start = q('#r-start').value || F.start; if (q('#r-end')) F.endDate = q('#r-end').value; if (q('#r-cnt')) F.count = Math.max(1, Math.min(999, Math.round(+q('#r-cnt').value || 1))); }
    else F.start = q('#r-start').value || F.start;
  };
  const preview = () => {
    const r = { ...F, done: [], pausedOn: '' }, ds = F.kind === 'fix' ? [F.start] : remDates(r, F.start, remAddTo(F.start, F.unit, F.every * 3 + 1)).slice(0, 3);
    return ds.map((d, i) => `<div><span>${esc(fullDate(d))}</span><span>${i ? '' : eT('next')}</span></div>`).join('') + (F.kind === 'rec' ? `<div><small>${esc(T('then') + ' ' + remEvery(F).toLowerCase())}</small><span></span></div>` : `<div><small>${eT('once, then it moves to Done')}</small><span></span></div>`);
  };
  const draw = () => {
    const accs = openAccounts(F.accountId).filter(a => a.currency === F.currency);
    root.innerHTML = `<div class="sh-head"><h2>${ex ? eT('Edit reminder') : eT('Add a reminder')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <label class="field"><span>${eT('What for')}</span><input id="r-title" value="${esc(F.title)}" maxlength="80" autocomplete="off" placeholder="${esc(T('Pay credit card bill'))}"></label>
      <div class="row2"><label class="field"><span>${eT('Amount (optional)')}</span><div class="pre"><i>${esc(symbol(F.currency))}</i><input id="r-amt" inputmode="decimal" value="${esc(F.amountText)}" placeholder="0"></div></label>
        ${accs.length > 1 ? `<div class="field"><span>${eT('Account (optional)')}</span><button class="curbtn" data-x="acc"><b>${esc(F.accountId && accs.find(a => a.id === F.accountId) ? accountName(accs.find(a => a.id === F.accountId)) : '—')}</b>${icon('next')}</button></div>` : ''}</div>
      <div class="lbl">${eT('When')}</div><div class="seg2 full">${[['rec', T('Recurring')], ['fix', T('Fixed date')]].map(([k, l]) => `<button class="${F.kind === k ? 'on' : ''}" data-x="kind" data-v="${k}">${esc(l)}</button>`).join('')}</div>
      ${F.kind === 'rec' ? `<div class="row2"><label class="field"><span>${eT('Repeat every')}</span><input id="r-n" value="${F.every}" inputmode="numeric"></label>
          <label class="field"><span>${eT('Starting')}</span><input id="r-start" type="date" value="${esc(F.start)}"></label></div>
        <div class="pcs" style="margin-top:10px">${REM_UNITS.map(u => `<button class="pc ${F.unit === u ? 'on' : ''}" data-x="unit" data-v="${u}" style="padding-left:14px">${esc(unitName(u))}</button>`).join('')}</div>
        <div class="lbl">${eT('Ends')}</div><div class="pcs">${[['never', T('Never')], ['date', T('On a date')], ['count', T('After a number of times')]].map(([k, l]) => `<button class="pc ${F.ends === k ? 'on' : ''}" data-x="ends" data-v="${k}" style="padding-left:14px">${esc(l)}</button>`).join('')}</div>
        ${F.ends === 'date' ? `<label class="field" style="margin-top:10px"><span>${eT('Last date')}</span><input id="r-end" type="date" value="${esc(F.endDate)}"></label>` : F.ends === 'count' ? `<label class="field" style="margin-top:10px"><span>${eT('Times')}</span><input id="r-cnt" inputmode="numeric" value="${F.count}"></label>` : ''}`
        : `<label class="field" style="margin-top:10px"><span>${eT('Date')}</span><input id="r-start" type="date" value="${esc(F.start)}"></label>`}
      <div class="row2"><label class="field"><span>${eT('At')}</span><input id="r-time" type="time" value="${esc(F.time)}"></label>
        <div class="field"><span>${eT('Remind me')}</span><div class="seg2 full">${[0, 1, 3].map(n => `<button class="${n === F.lead ? 'on' : ''}" data-x="lead" data-v="${n}">${esc(n === 0 ? T('On the day') : n === 1 ? T('1 day before') : T('3 days before'))}</button>`).join('')}</div></div></div>
      <div class="gcard" style="margin-top:14px"><div class="ir"><div class="t"><b>${eT('Push notification')}</b><small>${eT('Also when the app is closed, where the device allows')}</small></div><button class="tog ${F.push ? 'on' : ''}" data-x="push" role="switch" aria-checked="${F.push}" aria-label="${eT('Push notification')}"></button></div></div>
      <div class="lbl">${eT('Next')}</div><div class="sum" id="r-next">${preview()}</div>
      <label class="field"><span>${eT('Note')}</span><input id="r-note" value="${esc(F.note)}" maxlength="300" placeholder="${eT('Optional')}"></label>
      <div class="btns"><button class="bt p lg" style="flex:1" data-x="save">${ex ? eT('Save changes') : eT('Save reminder')}</button></div>`;
  };
  const save = () => {
    keep(); const title = F.title.trim(); if (!title) { toast(T('Enter what the reminder is for')); return q('#r-title').focus(); }
    if (!isDay(F.start)) return toast(T('Pick a date'));
    if (F.kind === 'rec' && F.ends === 'date' && !(isDay(F.endDate) && F.endDate >= F.start)) return toast(T('Pick a last date after the first'));
    const amount = F.amountText ? parseMoney(F.amountText, F.currency) : 0;
    const rec = { id: ex ? ex.id : uid(), title, amount, currency: F.currency, accountId: F.accountId || '', kind: F.kind, every: F.every, unit: F.unit, start: F.start, ends: F.kind === 'rec' ? F.ends : 'never', endDate: F.endDate || '', count: F.count,
      time: F.time, lead: F.lead, push: F.push, note: F.note.trim(), pausedOn: ex ? ex.pausedOn || '' : '', done: ex ? ex.done : [], createdAt: ex ? ex.createdAt : now() };
    put('reminders', rec); closeSheet(); toast(ex ? T('Saved') : T('Reminder added'));
  };
  draw();
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x;
    if (x === 'close') closeSheet(); else if (x === 'save') save();
    else if (x === 'kind') { keep(); F.kind = t.dataset.v; draw(); }
    else if (x === 'ends') { keep(); F.ends = t.dataset.v; if (F.ends === 'date' && !F.endDate) F.endDate = remAddTo(F.start, F.unit, F.every * 11); draw(); }
    else if (x === 'push') { keep(); F.push = !F.push; draw(); }
    else if (x === 'unit') { keep(); F.unit = t.dataset.v; draw(); }
    else if (x === 'lead') { keep(); F.lead = +t.dataset.v; draw(); }
    else if (x === 'acc') { keep(); const accs = openAccounts(F.accountId).filter(a => a.currency === F.currency); pickOption({ title: T('Account'), rows: [{ v: '', g: icon('wallet'), label: '—', on: !F.accountId }, ...accs.map(a => ({ v: a.id, g: icon('wallet'), label: accountName(a), on: a.id === F.accountId }))] }).then(c => { if (c !== null && c !== undefined) { F.accountId = c; draw(); } }); }
  });
  root.addEventListener('input', () => { keep(); const n = q('#r-next'); if (n) n.innerHTML = preview(); });
  root.addEventListener('change', () => { keep(); const n = q('#r-next'); if (n) n.innerHTML = preview(); });
  setTimeout(() => { const i = q('#r-title'); i && !ex && i.focus(); }, 80);
}
function remSheet(id) {
  const r = S.doc.reminders[id]; if (!r || r.deleted) return;
  const today = isoDay(Date.now()), pend = remPending(r, today), next = r.kind === 'fix' ? remDates(r, today, addDays(today, 3650)).slice(0, 1) : remDates(r, today, addDays(today, 3650)).filter(d => !r.done.includes(d)).slice(0, 3);
  const o = openSheet(`<div class="sh-head"><button class="iconbtn" data-x="back" aria-label="${eT('Back')}">${icon('back')}</button><h2>${esc(r.title)}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <div class="loan"><div style="display:flex;justify-content:space-between;gap:10px"><div><b>${esc(remText(r))}</b><br><small class="muted">${esc((r.push ? T('push on') : T('in app only')) + ' · ' + remLeadText(r.lead).toLowerCase())}${r.pausedOn ? ' · ' + esc(T('Paused')) : ''}</small></div>${r.amount ? `<b>${esc(fmt(r.amount, r.currency))}</b>` : ''}</div></div>
    ${next.length ? `<div class="lbl">${eT('Coming up')}</div><div class="timeline">${next.map(d => `<div><b>${esc(fullDate(d))}</b> ${d === today ? `<small>${eT('today')}</small>` : ''}</div>`).join('')}</div>` : ''}
    ${r.done.length ? `<div class="lbl">${eT('Done so far')}</div><div class="timeline">${[...r.done].reverse().slice(0, 5).map(d => `<div><b>${esc(fullDate(d))}</b> <small>${eT('marked done')}</small></div>`).join('')}</div>` : ''}
    ${pend.length ? `<button class="bt p block" data-x="done" style="margin-top:12px">${eT('Mark {date} as done', { date: pend[0] === today ? T('today’s') : fullDate(pend[0]) })}</button>` : ''}
    <div class="br"><button class="bt s" data-x="edit">${icon('edit')} ${eT('Edit')}</button><button class="bt w" data-x="pause">${icon('repeat')} ${r.pausedOn ? eT('Resume') : eT('Pause')}</button></div>
    <div class="br one"><button class="bt dg" data-x="del">${icon('trash')} ${eT('Delete')}</button></div>`);
  o.addEventListener('click', async e => {
    const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return;
    if (x === 'close') closeSheet(); else if (x === 'back') { closeSheet(); go('notifications/reminders'); }
    else if (x === 'edit') remForm(id);
    else if (x === 'done') { remMark(r, pend[0]); closeSheet(); toast(T('Marked done')); }
    else if (x === 'pause') { put('reminders', { ...r, pausedOn: r.pausedOn ? '' : today }); remSheet(id); }
    else if (x === 'del') { const old = { ...r }; del('reminders', id); closeSheet(); toast(T('Deleted'), () => { put('reminders', old); toast(T('Restored')); }); }
  });
}

/* ───────────────────────── push that cannot reach you when the app is shut ───────────────────────── */
function pushInfoSheet() {
  openSheet(`<div class="sh-head"><h2>${eT('Push, honestly')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <p class="note">${eT('What each device can do, without a server of our own:')}</p>
    <div class="gcard">${[[T('App open or in a tab'), T('✓ Instant')], [T('Installed on the phone, in the background'), T('✓ About daily')], [T('App fully closed, exact time'), T('✗ Needs a push server')]].map(([a, b]) => `<div class="ir"><div class="t"><b style="font-weight:600">${esc(a)}</b></div><b>${esc(b)}</b></div>`).join('')}</div>
    <p class="note" style="margin-top:12px">${eT('Everything due is also waiting in the bell the next time you open the app, so nothing is lost.')}</p>`).addEventListener('click', e => { if (e.target.closest('[data-x=close]')) closeSheet(); });
}
/* Alerts for your own reminders: on the day, or the days before it, from the time you set. */
function remAlerts() {
  const today = isoDay(Date.now()), t = new Date(), hhmm = String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'), out = [];
  for (const r of remList()) {
    if (!r.push) continue;
    for (const d of remPending(r, today)) {
      const from = addDays(d, -r.lead); if (today < from || (today === from && hhmm < r.time)) continue;
      const n = daysBetween(today, d);
      out.push({ key: 'rem:' + r.id + ':' + d + (d < today ? ':late' : ''), title: r.title, body: [n < 0 ? T('Overdue {n}d', { n: -n }) : n === 0 ? T('Due today') : T('Due in {n}d', { n }), r.amount ? fmt(r.amount, r.currency) : ''].filter(Boolean).join(' · ') });
    }
  }
  return out;
}
