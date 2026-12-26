/* SplitBook – Accounts, transfers between them and the screens for both. */
'use strict';

/* ───────────────────────── accounts ─────────────────────────
   "My money" is split into accounts. Each has one currency, and every personal entry belongs to one. A transfer moves money
   between two accounts and is neither income nor spending. Totals are kept per currency: nothing is ever converted. */
const ACC_TYPES = [['bank', 'bank'], ['cash', 'cash'], ['card', 'card'], ['wallet', 'wallet'], ['deposit', 'lock']];
const typeIcon = t => icon((ACC_TYPES.find(x => x[0] === t) || ACC_TYPES[0])[1]);
const typeLabel = t => ({ bank: T('Bank'), cash: T('Cash'), card: T('Credit card'), wallet: T('Wallet'), deposit: T('Deposit') })[t] || T('Bank');
const accountName = a => a.name || (a.type === 'bank' ? T('Main account') : typeLabel(a.type));
const baseCurrency = () => (personalBook() || {}).currency || localeCurrency();
const mainId = cur => 'acc-main-' + cur;
const newAccount = (id, cur, type = 'bank') => ({ id, name: '', type, currency: cur, opening: 0, openingDate: '', auto: true, createdAt: 1, updatedAt: 1 });
const accountById = id => { const a = id && S.doc.accounts[id]; return a && !a.deleted ? a : null; };
/* The account for entries in `cur` that name none. It may not be stored yet ("virtual"). */
function mainAccount(cur) {
  const m = accountById(mainId(cur));
  if (m && m.currency === cur) return m;
  return live('accounts').filter(a => a.currency === cur && !a.owing).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))[0]
    || { ...newAccount(m ? mainId(cur) + '.2' : mainId(cur), cur), virtual: true };
}
/* An entry without a live account (made before accounts existed, or by an older version) belongs to the default currency. */
const accountOf = e => accountById(e.accountId) || mainAccount(baseCurrency());
function storeAccount(a) { if (!a.virtual) return a; const { virtual, ...rec } = a; put('accounts', rec); return rec; }
const entryCur = e => e.bookId === PERSONAL_ID ? accountOf(e).currency : (S.doc.books[e.bookId] || {}).currency;
const touchesCur = (e, cur) => entryCur(e) === cur || (e.type === 'transfer' && (accountById(e.toAccountId) || {}).currency === cur);
const touchesAcc = (e, id) => accountOf(e).id === id || (e.type === 'transfer' && e.toAccountId === id);

function accountList() {
  const list = live('accounts').filter(a => !a.owing), have = new Set(list.map(a => a.id));
  for (const e of bookEntries(PERSONAL_ID)) { const a = accountOf(e); if (!a.owing && !have.has(a.id)) { have.add(a.id); list.push(a); } }
  if (!list.length) list.push(mainAccount(baseCurrency()));
  const base = baseCurrency(), order = ACC_TYPES.map(t => t[0]);
  return list.sort((a, b) => (b.currency === base) - (a.currency === base) || a.currency.localeCompare(b.currency) || order.indexOf(a.type) - order.indexOf(b.type) || accountName(a).localeCompare(accountName(b)) || a.id.localeCompare(b.id));
}
/* A closed bank account or card keeps its history, but what was left in it is out of reach: it counts in no total from that day. */
const CLOSABLE = ['bank', 'card', 'wallet', 'deposit'];
/* What kind of bank account it is, as banks name them (optional). */
const BANK_KINDS = [['savings', 'Savings'], ['salary', 'Salary'], ['current', 'Current'], ['nre', 'NRE'], ['nro', 'NRO']];
const ordinal = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
/* Closed is a switch (`closed`), with the day it was closed (`closedOn`) and an optional reason (`closeNote`). Older records have only the day, and count as closed. Looking back to a day, it is closed from that day. */
const isClosed = (a, asOf) => !!(a && (a.closed || a.closedOn) && CLOSABLE.includes(a.type) && (!asOf || (a.closedOn || '') <= asOf));
/* A tick box at the start of a row, for picking several entries one by one (never everything at once). */
const tickBox = on => `<span class="tick ${on ? 'on' : ''}" aria-hidden="true">${on ? icon('check') : ''}</span>`;
/* The button under a list of ticked entries. */
const tickedBtn = n => `<button class="cta" data-x="linkticked" ${n ? '' : 'disabled'}>${n ? Tn(n, 'Link {n} selected', 'Link {n} selected') : eT('Tick the ones to link')}</button>`;
/* The same three fields on anything that can end: a switch, then the day and an optional reason. `C` is { closed, on, why }; `p` makes the ids unique. */
const closeFields = (C, p) => `<label class="togrow check closerow"><input id="${p}-closed" type="checkbox" ${C.closed ? 'checked' : ''}><span>${eT('Closed')}</span></label>${C.closed ? `<div class="row2"><label class="field"><span>${eT('Closed on')}</span><input id="${p}-on" type="date" data-required max="${isoDay(Date.now())}" value="${esc(C.on)}"></label><label class="field"><span>${eT('Reason')}</span><input id="${p}-why" maxlength="120" autocomplete="off" placeholder="${eT('Optional')}" value="${esc(C.why)}"></label></div>` : ''}`;
const closePull = (root, C, p) => { const on = $('#' + p + '-on', root), why = $('#' + p + '-why', root); if (on) C.on = on.value || C.on; if (why) C.why = why.value; };
const closeWatch = (root, C, p, redraw) => root.addEventListener('change', e => { if (e.target.id !== p + '-closed') return; closePull(root, C, p); C.closed = e.target.checked; if (C.closed && !C.on) C.on = isoDay(Date.now()); redraw(); });
/* The accounts money can be moved in and out of; `keep` stays listed so an old entry on a closed account can still be edited. */
const openAccounts = keep => accountList().filter(a => !isClosed(a) || a.id === keep);
const everyAccount = () => [...accountList(), ...owingList()];                   // accounts, then people and loans
/* Every currency in use, in the order chosen in Settings → Home cards (any it does not know follow); every screen lists them this way. */
const currencies = () => {
  const all = [...new Set([...everyAccount(), ...assetList()].map(a => a.currency))], saved = Array.isArray(S.meta.cardOrder) ? S.meta.cardOrder.filter(c => all.includes(c)) : [];
  return [...saved, ...all.filter(c => !saved.includes(c))];
};
/* The currency the totals are shown in; chosen with the switch on Home, My money and Insights. */
function viewCurrency() {
  const all = currencies(), want = S.ui.cur || localStorage.getItem('sb.viewcur');
  return all.includes(want) ? want : all.includes(baseCurrency()) ? baseCurrency() : all[0];
}
function setViewCurrency(c) { S.ui.cur = c; S.ui.acc = null; S.ui.limit = 40; try { localStorage.setItem('sb.viewcur', c); } catch {} render(); }
const curSwitch = () => {
  const all = currencies(), on = viewCurrency();
  return all.length < 2 ? '' : `<div class="curswitch" role="group" aria-label="${eT('Currency')}">${all.map(c => `<button class="${c === on ? 'on' : ''}" data-act="view-cur" data-v="${esc(c)}" aria-pressed="${c === on}">${esc(c)}</button>`).join('')}</div>`;
};

/* Balance of every account: opening amount, income and spending, and transfers in and out. */
function accountBalances(asOf) {
  const bal = {};
  for (const a of everyAccount()) bal[a.id] = !asOf || !a.openingDate || a.openingDate <= asOf ? a.opening || 0 : 0;
  for (const e of bookEntries(PERSONAL_ID)) {
    if (asOf && e.date > asOf) continue;
    const id = accountOf(e).id;
    if (e.type === 'income') bal[id] += e.amount;
    else if (e.type === 'expense') bal[id] -= e.amount;
    else if (e.type === 'transfer' && e.with) bal[id] += e.dir === 'in' ? e.amount : -e.amount;
    else if (e.type === 'transfer') { bal[id] -= e.amount; const to = accountById(e.toAccountId); if (to) bal[to.id] += e.toAmount; }
  }
  return bal;
}
function balanceOf(cur, asOf, skipType) {
  const bal = accountBalances(asOf);
  return accountList().filter(a => a.currency === cur && a.type !== skipType && !isClosed(a, asOf)).reduce((s, a) => s + bal[a.id], 0);
}

/* Pins every personal entry to an account in the currency it was written in, so that joining two documents with different
   currencies can never relabel an amount. Deterministic, so every device reaches the same result. */
function adoptAccounts(doc) {
  const pb = doc && doc.books && doc.books[PERSONAL_ID]; if (!pb || pb.deleted) return false;
  doc.accounts = doc.accounts || {};
  let id = mainId(pb.currency), changed = false;
  while (doc.accounts[id] && !doc.accounts[id].deleted && doc.accounts[id].currency !== pb.currency) id += '.2';
  for (const e of Object.values(doc.entries || {})) {
    if (e.deleted || e.bookId !== PERSONAL_ID || e.accountId) continue;
    const a = doc.accounts[id];
    if (!a || a.deleted) doc.accounts[id] = { ...newAccount(id, pb.currency), updatedAt: ((a && a.updatedAt) || 0) + 1 };
    doc.entries[e.id] = { ...e, accountId: id, updatedAt: e.updatedAt + 1 }; changed = true;
  }
  return changed;
}
function ensureAccounts() {
  const pb = personalBook(); if (!pb || live('accounts').length) return;
  const id = mainId(pb.currency), old = S.doc.accounts[id];
  S.doc.accounts[id] = { ...newAccount(id, pb.currency), updatedAt: ((old && old.updatedAt) || 0) + 1 }; persist();
}
/* After an import brought real accounts, drop the untouched automatic one the empty app started with. */
function pruneAutoAccounts(ids) {
  for (const id of ids) {
    const a = accountById(id);
    if (a && a.auto && !a.name && !a.opening && live('accounts').filter(x => !x.owing).length > 1 && !bookEntries(PERSONAL_ID).some(e => touchesAcc(e, id)))
      S.doc.accounts[id] = { id, deleted: true, updatedAt: a.updatedAt + 1 };
  }
}
function changeAccountCurrency(id, cur) {
  const a = accountById(id); if (!a || a.currency === cur) return;
  const k = digits(cur) - digits(a.currency), conv = v => k >= 0 ? v * 10 ** k : Math.round(v / 10 ** -k);
  batchPuts(() => {
    for (const e of bookEntries(PERSONAL_ID)) {
      const out = accountOf(e).id === id, into = e.type === 'transfer' && e.toAccountId === id; if (!out && !into) continue;
      const n = { ...e, accountId: accountOf(e).id };
      if (out) { n.amount = conv(e.amount); n.split = Object.fromEntries(Object.entries(e.split || {}).map(([p, v]) => [p, conv(v)])); }
      if (into) n.toAmount = conv(e.toAmount);
      put('entries', n);
    }
    const w = a.owing, owing = w && { ...w, amount: conv(w.amount), before: conv(w.before), ...(w.emi ? { emi: { ...w.emi, amount: conv(w.emi.amount) } } : {}) };
    if (w) for (const e of bookEntries(PERSONAL_ID)) if (e.owe && e.owe.id === id) {      // what each entry counts for, in the new currency
      const cur0 = accountOf(e).currency, value = conv(e.owe.value || e.amount);
      const { value: _, ...link } = e.owe;
      put('entries', { ...S.doc.entries[e.id], owe: { ...link, ...(cur0 !== cur ? { value } : {}) } });
    }
    put('accounts', { ...a, currency: cur, opening: conv(a.opening || 0), ...(w ? { owing } : {}) });
  });
}
function cashAccount(cur) {
  const found = live('accounts').find(a => a.currency === cur && a.type === 'cash'); if (found) return found;
  const id = 'acc-cash-' + cur, { auto, ...rec } = { ...newAccount(accountById(id) ? uid() : id, cur, 'cash'), createdAt: now() };
  put('accounts', rec); return rec;
}

/* ───────────────────────── transfer suggestions ─────────────────────────
   Money that left one account and arrived in another is usually recorded twice: once as spending, once as income.
   Nothing changes until the user confirms. Across currencies, only rates the user has already recorded are used. */
const MOVE_WORDS = /transfer|top.?up|payment|neft|imps|rtgs|beneficiary|sender name|sadad|withdraw|remit/i;
/* A withdrawal must say so: banks also print "ATM" on card purchases (the card's type) and on ATM fees. */
const CASH_WORDS = /cash\s*(withdrawal|wdl)|emergency withdrawal|withdrawal\b.{0,40}\batm\b|\batm\b.{0,40}\bwithdrawal|\batm\s*cash\b|^\s*(nwd|atw|eaw)\b/i;
const NOT_CASH = /purchase|refund|reversal|\bfees?\b|\bcharges?\b|\bchg\b|\bvat\b|deposit/i;
const isCashOut = e => CASH_WORDS.test(entryText(e)) && !NOT_CASH.test(entryText(e));
const entryText = e => (e.desc || '') + ' ' + (e.note || '');
const dayNo = d => Math.round(Date.parse(d) / 864e5);
const major = (v, cur) => v / factor(cur);
function learnedRates() {
  const seen = {};
  for (const e of bookEntries(PERSONAL_ID)) {
    if (e.type !== 'transfer') continue;
    const a = accountOf(e), b = accountById(e.toAccountId); if (!b || a.currency === b.currency || !e.amount || !e.toAmount) continue;
    const r = major(e.toAmount, b.currency) / major(e.amount, a.currency);
    (seen[a.currency + '>' + b.currency] = seen[a.currency + '>' + b.currency] || []).push(r);
    (seen[b.currency + '>' + a.currency] = seen[b.currency + '>' + a.currency] || []).push(1 / r);
  }
  return Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, v.sort((x, y) => x - y)[Math.floor(v.length / 2)]]));
}
function transferSuggestions() {
  if (memo && memo.moves) return memo.moves;
  const es = bookEntries(PERSONAL_ID).filter(e => !e.repeat && !e.fromRule && !e.owe && !e.asset).reverse(), rates = learnedRates(), byDay = new Map();
  for (const i of es) if (i.type === 'income') { const d = dayNo(i.date); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(i); }
  const used = new Set(), found = [];
  for (const o of es) {
    if (o.type !== 'expense') continue;
    const from = accountOf(o), day = dayNo(o.date), skip = o.skip || [];
    let best = null;
    for (let gap = 0; gap <= 3 && !best; gap++) for (const d of gap ? [day - gap, day + gap] : [day]) for (const i of byDay.get(d) || []) {
      if (best || used.has(i.id) || skip.includes(i.id)) continue;
      const to = accountOf(i); if (to.id === from.id) continue;
      const hinted = MOVE_WORDS.test(entryText(o)) || MOVE_WORDS.test(entryText(i));
      if (to.currency === from.currency) { if (hinted && i.amount === o.amount) best = i; }       // an equal refund on a card is not a transfer
      /* A rate alone matches unrelated amounts by chance: the sending side must say it moved money, and nothing arrives before it is sent. */
      else { const r = rates[from.currency + '>' + to.currency]; if (r && MOVE_WORDS.test(entryText(o)) && i.date >= o.date && Math.abs(major(i.amount, to.currency) / major(o.amount, from.currency) / r - 1) < 0.03) best = i; }
    }
    if (best) { used.add(best.id); found.push({ out: o, in: best }); }
    else if (from.type !== 'cash' && !skip.includes('cash') && isCashOut(o)) found.push({ out: o, cash: true });
  }
  found.reverse();
  if (memo) memo.moves = found;
  return found;
}
/* Turns a suggestion into one transfer entry. Returns a function that undoes it. */
function confirmTransfer(s) {
  const o = S.doc.entries[s.out.id], i = s.in && S.doc.entries[s.in.id];
  if (!o || o.deleted || o.type !== 'expense' || (s.in && (!i || i.deleted))) return null;
  const before = [{ ...o }, i && { ...i }].filter(Boolean);
  batchPuts(() => {
    const from = storeAccount(accountOf(o)), to = s.cash ? cashAccount(from.currency) : storeAccount(accountOf(i));
    const { repeat, loan, skip, vals, ...rest } = o;
    put('entries', { ...rest, type: 'transfer', accountId: from.id, toAccountId: to.id, toAmount: s.cash ? o.amount : i.amount, split: {}, cat: '🔁',
      note: [o.note, i && i.note].filter(Boolean).join(' · ').slice(0, 2000) });
    if (i) del('entries', i.id);
  });
  return () => batchPuts(() => before.forEach(e => put('entries', { ...e })));
}
function dismissTransfer(s) {
  const o = S.doc.entries[s.out.id]; if (!o) return;
  put('entries', { ...o, skip: [...(o.skip || []), s.cash ? 'cash' : s.in.id] });
}
/* Withdrawals before this year are long spent and cannot be recalled: confirming them records the spending on the day they were withdrawn, so cash and history tally. Later ones stay in cash until the user says what is left. */
const CASH_SPENT_BEFORE = '2025-01-01';
function confirmAllTransfers() {
  const undo = [], recent = [];
  batchPuts(() => {
    for (const s of transferSuggestions()) {
      const u = confirmTransfer(s); if (!u) continue;
      if (!s.cash) { undo.push(u); continue; }
      if (s.out.date >= CASH_SPENT_BEFORE) { recent.push(s); undo.push(u); continue; }
      const a = cashAccount(accountOf(s.out).currency), amount = s.out.amount, spent = { id: uid(), bookId: PERSONAL_ID, accountId: a.id, type: 'expense', desc: T('Cash spent'), amount, paidBy: me().id,
        split: { [me().id]: amount }, method: 'equal', date: s.out.date, cat: '🧾', note: '', createdAt: now() };
      put('entries', spent); undo.push(() => { u(); del('entries', spent.id); });
    }
  });
  return { n: undo.length, recent: recent.length, undo: () => batchPuts(() => undo.reverse().forEach(u => u())) };
}

/* ───────────────────────── screens ───────────────────────── */
const accountLabel = a => accountName(a) + (currencies().length > 1 ? ' · ' + a.currency : '');
const transferRoute = e => { if (e.with) return accountName(accountOf(e)); const to = accountById(e.toAccountId); return `${accountName(accountOf(e))} → ${to ? accountName(to) : '?'}`; };
/* How a transfer reads in a list: seen from the currency being shown. */
function transferAmount(e, cur) {
  if (e.with) return { main: (e.dir === 'in' ? '+' : '−') + fmt(e.amount, accountOf(e).currency), other: '' };
  const from = accountOf(e).currency, to = (accountById(e.toAccountId) || {}).currency;
  const main = from === to ? fmt(e.amount, from) : from === cur ? '−' + fmt(e.amount, from) : '+' + fmt(e.toAmount, to);
  const other = from === to ? '' : from === cur ? fmt(e.toAmount, to) : fmt(e.amount, from);
  return { main, other };
}
function transferBanner() {
  const n = transferSuggestions().length;
  return n ? `<button class="banner" data-act="review-transfers"><span>${icon('transfer')}</span><span><b>${esc(Tn(n, '{n} possible transfer', '{n} possible transfers'))}</b></span><i class="go">${eT('Review')}</i></button>` : '';
}
function accountsTab() {
  const bal = accountBalances(), list = accountList();
  const row = a => `<div class="acc-row ${a.type === 'cash' ? 'cash' : ''}"><button class="mrow link-row acc" data-act="open-account" data-id="${esc(a.id)}"><span class="tx-ico sm">${typeIcon(a.type)}</span>
    <div class="grow"><b>${esc(accountName(a))}</b><br><small class="muted">${esc(typeLabel(a.type))}${a.kind ? ' · ' + esc(T((BANK_KINDS.find(k => k[0] === a.kind) || [0, a.kind])[1])) : ''}${a.type === 'card' && a.dueDay ? ' · ' + esc(T('due on the {d}', { d: ordinal(a.dueDay) })) : ''}${isClosed(a) ? ' · ' + eT('Closed {date}', { date: fullDate(a.closedOn) }) + (a.closeNote ? ' · ' + esc(a.closeNote) : '') : ''}${a.rate ? ' · ' + eT('{n}% a year', { n: a.rate }) : ''}${a.maturity ? ' · ' + eT('matures {date}', { date: fullDate(a.maturity) }) : ''}${a.type === 'card' && a.limit ? ' · ' + eT('{amt} available', { amt: money(Math.max(0, a.limit + bal[a.id]), a.currency) }) : ''}</small></div>
    <span class="${bal[a.id] < 0 ? 'neg' : ''}">${money(bal[a.id], a.currency)}${a.type === 'card' && bal[a.id] < 0 ? `<small class="muted">${eT('Owed')}</small>` : ''}</span></button><button class="acc-edit" data-act="edit-account" data-id="${esc(a.id)}" aria-label="${eT('Edit account')}: ${esc(accountName(a))}">${icon('edit')}</button></div>${a.type === 'cash' ? `<div class="acc-sub"><button class="link" data-act="cash-count" data-id="${esc(a.id)}">${icon('cash')}${eT('Update cash in hand')}</button></div>` : ''}`;
  const open = list.filter(a => !isClosed(a)), closed = list.filter(a => isClosed(a));
  return currencies().map(c => `<div class="sec-h">${esc(c)} · ${money(open.filter(a => a.currency === c).reduce((s, a) => s + bal[a.id], 0), c)}</div>
    <div class="card pad">${open.filter(a => a.currency === c).map(row).join('')}</div>`).join('')
    + (closed.length ? `<div class="sec-h">${eT('Closed')}</div><div class="card pad">${closed.map(row).join('')}</div><p class="note">${eT('Money left in a closed account is not counted.')}</p>` : '');
}

function accountSheet(id) {
  const ex = id && (accountList().find(a => a.id === id));
  const A = ex ? { ...ex } : { id: uid(), name: '', type: 'bank', currency: viewCurrency(), opening: 0, openingDate: '', createdAt: now() };
  const shown = v => v ? toInput(A.type === 'card' ? -v : v, A.currency) : '';
  const F = { opening: shown(A.opening), rate: A.rate ? String(A.rate) : '', limit: A.limit ? toInput(A.limit, A.currency) : '', dueDay: A.dueDay ? String(A.dueDay) : '' };
  const C = { closed: !!(ex && (ex.closed || ex.closedOn)), on: ex && ex.closedOn || '', why: ex && ex.closeNote || '' };
  const o = openSheet('<div id="aform"></div>'), root = $('#aform', o);
  const pull = () => { const g = s => $(s, root); if (g('#an')) A.name = g('#an').value; if (g('#ab')) F.opening = g('#ab').value; if (g('#ad')) A.openingDate = g('#ad').value; if (g('#ar')) F.rate = g('#ar').value; if (g('#al')) F.limit = g('#al').value; if (g('#ad2')) F.dueDay = g('#ad2').value; if (g('#am')) A.maturity = g('#am').value; closePull(root, C, 'ac'); };
  const used = () => ex && bookEntries(PERSONAL_ID).some(e => touchesAcc(e, ex.id));
  const draw = () => {
    root.innerHTML = `<div class="sh-head"><h2>${ex ? eT('Edit account') : eT('Add account')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <label class="field"><span>${eT('Account name')}</span><input id="an" value="${esc(A.name)}" maxlength="40" autocomplete="off" placeholder="${esc(accountName({ ...A, name: '' }))}"></label>
      <div class="field"><span>${eT('Type')}</span><div class="pcs">${ACC_TYPES.map(([k, ico]) => `<button class="pc ${A.type === k ? 'on' : ''}" data-x="atype" data-v="${k}">${icon(ico)} ${esc(typeLabel(k))}</button>`).join('')}</div></div>
      <div class="field"><span>${eT('Currency')}</span><button class="curbtn" data-x="acur"><b>${esc(curTitle(A.currency))}</b><small>${esc(curName(A.currency))}</small>${icon('next')}</button></div>
      <div class="row2"><label class="field"><span>${A.type === 'card' ? eT('Owed at the start') : eT('Opening balance')}</span><input id="ab" inputmode="decimal" value="${esc(F.opening)}" placeholder="0"></label>
        <label class="field"><span>${eT('Opening date')}</span><input id="ad" type="date" value="${esc(A.openingDate || '')}"></label></div>
      ${A.type === 'bank' ? `<div class="lbl">${eT('Kind of account')} <small>${eT('optional')}</small></div><div class="pcs" id="akinds">${BANK_KINDS.map(([k, l]) => `<button class="pc ${A.kind === k ? 'on' : ''}" data-x="akind" data-v="${k}" aria-pressed="${A.kind === k}">${esc(T(l))}</button>`).join('')}</div>` : ''}
      ${A.type === 'card' ? `<label class="field"><span>${eT('Payment due on day')}</span><input id="ad2" inputmode="numeric" maxlength="2" autocomplete="off" value="${esc(F.dueDay)}" placeholder="${eT('Day of the month, optional')}"></label>` : ''}
      ${A.type === 'card' ? `<label class="field"><span>${eT('Credit limit')}</span><input id="al" inputmode="decimal" value="${esc(F.limit)}" placeholder="${eT('Maximum you can use')}"></label>` : ''}
      ${CLOSABLE.includes(A.type) ? `${closeFields(C, 'ac')}<p class="note">${eT('Money left in a closed account is not counted.')}</p>` : ''}
      ${A.type === 'deposit' ? `<div class="row2"><label class="field"><span>${eT('Interest % / yr')}</span><input id="ar" inputmode="decimal" value="${esc(F.rate)}" placeholder="0"></label><label class="field"><span>${eT('Matures on')}</span><input id="am" type="date" value="${esc(A.maturity || '')}"></label></div>` : ''}
      <div class="btns"><button class="cta" data-x="asave">${eT('Save')}</button>${ex ? `<button class="btn danger" data-x="adel" aria-label="${eT('Delete')}">${icon('trash')}</button>` : ''}</div>`;
  };
  draw(); closeWatch(root, C, 'ac', () => { pull(); draw(); });
  root.addEventListener('click', async e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x; pull();
    if (x === 'close') closeSheet();
    else if (x === 'atype') { A.type = t.dataset.v; draw(); }
    else if (x === 'akind') { A.kind = A.kind === t.dataset.v ? '' : t.dataset.v; draw(); }
    else if (x === 'acur') { const c = await pickCurrency(A.currency); if (c) { A.currency = c; draw(); } }
    else if (x === 'adel') {
      if (used()) return toast(T('This account has entries. Move or delete them first.'));
      if (accountList().length < 2) return toast(T('Keep at least one account.'));
      const old = del('accounts', ex.id); closeSheet(); if (old) toast(T('Account deleted'), () => put('accounts', old));
    } else if (x === 'asave') {
      const value = parseMoney(F.opening, A.currency);
      if (ex && ex.currency !== A.currency && used() && !(await askConfirm({ title: T('Change currency for “{name}”?', { name: accountName(A) }), message: T('All amounts in this account switch to {cur}. Numbers are kept, not converted.', { cur: A.currency }), ok: T('Change') }))) return;
      const { virtual, auto, ...rec } = A;
      rec.name = A.name.trim(); rec.opening = A.type === 'card' ? -value || 0 : value;
      if (A.type !== 'bank' || !rec.kind) delete rec.kind;
      { const d = parseInt(F.dueDay, 10); if (A.type === 'card' && d >= 1 && d <= 31) rec.dueDay = d; else delete rec.dueDay; }
      if (A.type === 'card') { const l = parseMoney(F.limit, A.currency); if (l > 0) rec.limit = l; else delete rec.limit; } else delete rec.limit;
      if (A.type === 'deposit') { rec.rate = Math.max(0, toNumber(F.rate) || 0); rec.maturity = A.maturity || ''; } else { delete rec.rate; delete rec.maturity; }
      delete rec.closed; delete rec.closedOn; delete rec.closeNote;
      if (CLOSABLE.includes(A.type) && C.closed) { rec.closed = true; rec.closedOn = C.on || isoDay(Date.now()); if (C.why.trim()) rec.closeNote = C.why.trim(); }
      batchPuts(() => {
        if (ex && ex.currency !== rec.currency) { storeAccount(ex); changeAccountCurrency(ex.id, rec.currency); }
        put('accounts', rec);
      });
      closeSheet(); toast(T(ex ? 'Account saved' : 'Account added'));
    }
  });
}

/* Cash spending is rarely written down one by one: say what is really there, and the difference is recorded. */
function cashSheet(id) {
  const a = accountById(id); if (!a) return;
  const shown = accountBalances()[a.id];
  let cat = '🧾';
  const o = openSheet('<div id="cform"></div>'), root = $('#cform', o);
  root.innerHTML = `<div class="sh-head"><h2>${eT('Cash in hand')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <p class="note">${esc(accountName(a))} · ${eT('The app shows {amt}', { amt: money(shown, a.currency) })}</p>
    <label class="field"><span>${eT('Cash in hand')} (${esc(a.currency)})</span><input id="cv" inputmode="decimal" autocomplete="off" placeholder="0"></label>
    <p class="hint" id="chint" aria-live="polite"></p>
    <div class="cats" id="ccats" hidden>${CATS.filter(([c]) => c !== '💸' && c !== '🔁').map(([c, l]) => `<button data-x="ccat" data-v="${c}" class="${c === cat ? 'on' : ''}">${glyph(c)}${esc(T(l))}</button>`).join('')}</div>
    <label class="field"><span>${eT('Date')}</span><input id="cd" type="date" data-required value="${isoDay(Date.now())}"></label>
    <div class="btns"><button class="cta" data-x="csave">${eT('Save')}</button></div>`;
  /* what would be recorded: negative = spent, positive = received, null = nothing typed that makes sense */
  const change = () => { const typed = $('#cv', root).value.trim(), n = toNumber(typed, digits(a.currency)); return !typed || !(n >= 0) ? null : parseMoney(typed, a.currency) - shown; };
  const preview = () => {
    const d = change(), amt = fmt(Math.abs(d || 0), a.currency);
    $('#chint', root).textContent = d === null ? '' : d < 0 ? T('{amt} will be recorded as spent', { amt }) : d > 0 ? T('{amt} will be recorded as received', { amt }) : T('Matches what the app shows');
    $('#ccats', root).hidden = !(d < 0);
  };
  const save = () => {
    const d = change();
    if (d === null) { toast(T('Enter an amount')); return $('#cv', root).focus(); }
    if (!d) { closeSheet(); return toast(T('Matches what the app shows')); }
    const spent = d < 0, amount = Math.abs(d), entry = { id: uid(), bookId: PERSONAL_ID, accountId: a.id, type: spent ? 'expense' : 'income',
      desc: T(spent ? 'Cash spent' : 'Cash received'), amount, paidBy: me().id, split: spent ? { [me().id]: amount } : {}, method: 'equal',
      date: $('#cd', root).value || isoDay(Date.now()), cat: spent ? cat : '➕', note: '', createdAt: now() };
    put('entries', entry); buzz(); closeSheet(); toast(T('Cash updated'), () => del('entries', entry.id));
  };
  root.addEventListener('input', e => { if (e.target.id === 'cv') preview(); });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'cv') { e.preventDefault(); save(); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x;
    if (x === 'close') closeSheet();
    else if (x === 'ccat') { cat = t.dataset.v; root.querySelectorAll('[data-x=ccat]').forEach(b => b.classList.toggle('on', b === t)); }
    else if (x === 'csave') save();
  });
  setTimeout(() => { const i = $('#cv', root); i && i.focus(); }, 60);
}

function transferSheet() {
  const o = openSheet('<div id="tform"></div>'), root = $('#tform', o);
  const draw = () => {
    const all = transferSuggestions(), list = all.slice(0, 30);
    root.innerHTML = `<div class="sh-head"><h2>${eT('Possible transfers')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      ${list.map((s, n) => { const from = accountOf(s.out), to = s.cash ? null : accountOf(s.in);
        return `<div class="card pad move"><div class="bal-top"><b>${esc(accountName(from))} → ${esc(s.cash ? typeLabel('cash') : accountName(to))}</b><span>${fmt(s.out.amount, from.currency)}${to && to.currency !== from.currency ? ' → ' + fmt(s.in.amount, to.currency) : ''}</span></div>
          <small class="muted">${esc(fullDate(s.out.date))} · ${esc(s.out.desc)}${s.in ? ' ↔ ' + esc(s.in.desc) : ''}</small>
          <div class="btns two"><button class="btn sm ghost" data-x="no" data-v="${n}">${eT('Not a transfer')}</button><button class="btn sm" data-x="yes" data-v="${n}">${eT('Confirm')}</button></div></div>`; }).join('')
        || `<div class="empty small"><b>${eT('No more suggestions')}</b></div>`}
      ${all.length > 1 ? `<button class="cta" data-x="allyes">${eT('Confirm all')} · ${all.length}</button>` : ''}`;
    root.querySelectorAll('[data-x=yes],[data-x=no]').forEach(btn => { btn._s = list[+btn.dataset.v]; });
  };
  draw();
  root.addEventListener('click', async e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x;
    if (x === 'close') closeSheet();
    else if (x === 'yes') { const undo = confirmTransfer(t._s); draw(); if (undo) toast(T('Marked as transfer'), () => { undo(); if (root.isConnected) draw(); }); }
    else if (x === 'no') { dismissTransfer(t._s); draw(); }
    else if (x === 'allyes') {
      const n = transferSuggestions().length;
      if (!(await askConfirm({ title: Tn(n, 'Confirm {n} suggestion?', 'Confirm all {n} suggestions?'), message: T('They become transfers and leave your income and spending totals.'), ok: T('Confirm') }))) return;
      const cur = (transferSuggestions().find(x => x.cash) || {}).out, done = confirmAllTransfers(); closeSheet(); toast(Tn(done.n, '{n} transfer confirmed', '{n} transfers confirmed'), done.undo);
      if (done.recent && cur) cashSheet(cashAccount(accountOf(cur).currency).id);      // withdrawals from 2025 on sit in cash: say what is really left, and the rest is recorded as spent
    }
  });
}

/* ───────────────────────── money held with friends and family ───────────────────────── */
/* Money moved to (or back from) a person for safekeeping: not spending, not a loan. Sent counts up, received back counts down. */
const PURPOSES = [['backup', 'Backup'], ['holding', 'Holding'], ['other', 'Other']];
const GROUPS = [['friends', 'Friends'], ['family', 'Family']];
const contacts = () => live('people').filter(p => !p.isMe);
const groupOf = p => (p && p.group) || 'friends';
/* The currency and amount a transfer to or from a person counts for: normally what moved, but money returned in another currency can settle what was held in the first (the entry says which and how much). */
const heldPart = e => e.heldCur && e.heldAmt > 0 ? [e.heldCur, e.heldAmt] : [accountOf(e).currency, e.amount];
function heldWith(asOf) {
  const per = {}, tot = {};
  for (const e of bookEntries(PERSONAL_ID)) {
    if (e.type !== 'transfer' || !e.with || (asOf && e.date > asOf)) continue;
    const [c, n] = heldPart(e), v = e.dir === 'in' ? -n : n, p = per[e.with] = per[e.with] || {};
    p[c] = (p[c] || 0) + v; tot[c] = (tot[c] || 0) + v;
  }
  return { per, tot };
}
const hasPersonTransfers = () => bookEntries(PERSONAL_ID).some(e => e.type === 'transfer' && e.with);
/* Lent and borrowed records are kept apart from people (a loan can be to someone who is not in your list); one belongs to a person when it carries their name, alone or followed by a note in brackets. */
const nameKey = s => String(s || '').trim().toLowerCase();
const personOwing = id => { const p = person(id), k = p && !p.deleted ? nameKey(p.name) : ''; return k ? owingList().filter(a => { if (a.owing.person) return a.owing.person === id; const n = nameKey(a.name); return n === k || (n.startsWith(k) && /^[\s(\-–,]/.test(n.slice(k.length))); }) : []; };      // “Dilip” also owns “Dilip (HDFC loan)”
/* The entries of one person: what moved to or from them, and what was lent to them or borrowed from them. */
function entriesWith(id) { const kin = new Set(personOwing(id).map(a => a.id)); return bookEntries(PERSONAL_ID).filter(e => e.with === id || (e.owe && kin.has(e.owe.id))); }
const hasPersonMoney = () => hasPersonTransfers() || contacts().some(p => personOwing(p.id).length);
const peopleWithMoney = () => contacts().filter(p => !p.deleted && (personOwing(p.id).length || bookEntries(PERSONAL_ID).some(e => e.with === p.id)));
/* How to reach someone: a chip for each way that works. Opening a chat or a new email starts nothing by itself. */
const contactChips = p => {
  const ch = channelsOf(p), wa = ch.find(c => c.kind === 'wa'), em = ch.find(c => c.kind === 'mail');
  const chip = (href, ico, label, tab) => `<a class="cchip" href="${esc(href)}"${tab ? ' target="_blank" rel="noopener"' : ''}>${icon(ico)}${esc(label)}</a>`;
  return [wa && chip('https://wa.me/' + wa.to, 'chat', T('WhatsApp'), true), em && chip('mailto:' + em.to, 'mail', T('Email'), false)].filter(Boolean).join('');
};
/* The Transactions summary when one person is chosen: what went out, what came back, what is still with them. */
function personCard(id, list, cur) {
  const per = {};                                                       // what went and came back, in each currency the person has been dealt in
  for (const e of list) if (e.with === id && e.type === 'transfer') { const [c, n] = heldPart(e), o = per[c] = per[c] || { sent: 0, back: 0 }; if (e.dir === 'in') o.back += n; else o.sent += n; }
  const curs = Object.keys(per).sort((a, b) => (a === cur ? -1 : b === cur ? 1 : a < b ? -1 : 1)), loans = owingReport().filter(r => personOwing(id).some(a => a.id === r.id));
  if (!curs.length && !loans.length) curs.push(cur), per[cur] = { sent: 0, back: 0 };
  const block = c => { const { sent, back } = per[c]; return `${curs.length > 1 ? `<div class="lbl">${esc(c)}</div>` : ''}<div class="sum-row"><span>${eT('Sent')}</span><b>${fmt(sent, c)}</b></div><div class="sum-row"><span>${eT('Received back')}</span><b>${fmt(back, c)}</b></div>
    <div class="sum-row net"><span>${eT('Held with them')}</span><b class="${sent - back < 0 ? 'neg' : 'pos'}">${money(sent - back, c)}</b></div>`; };
  const loan = r => { const lent = r.side === 'lent', open = !r.settled && r.outstanding > 0;
    return `<div class="loanrow"><button class="mrow link-row" data-act="open-owing" data-id="${esc(r.id)}"><div class="grow"><b>${esc(r.name)}</b><br><small class="${r.overdue ? 'neg' : 'muted'}">${esc([lent ? T('Lent') : T('Borrowed'), r.settled ? T('Settled') : r.due ? dueText(r) : ''].filter(Boolean).join(' · '))}</small></div>
      <span><b class="${lent ? 'pos' : 'neg'}">${r.settled ? '—' : fmt(r.outstanding, r.currency)}</b></span></button>
      ${lent && open ? `<button class="btn sm ghost" data-act="send-reminder" data-id="${esc(r.id)}">${icon('bell')} ${eT('Send reminder')}</button>` : r.settled ? `<button class="btn sm ghost" data-act="send-closure" data-id="${esc(r.id)}">${icon('file')} ${eT('Send closure statement')}</button>` : ''}</div>`; };
  const p = person(id), chips = p ? contactChips(p) : '';
  const head = `<div class="phead">${avatar(id)}<div class="t"><b>${esc(pname(id))}</b><small>${esc(p ? T(GROUPS.find(g => g[0] === groupOf(p))[1]) : '')}</small></div><button class="acc-edit" data-act="edit-person" data-id="${esc(id)}" aria-label="${eT('Edit person')}">${icon('edit')}</button></div>
    <div class="cchips">${chips || ''}${chips ? '' : `<button class="cchip add" data-act="edit-person" data-id="${esc(id)}">${icon('plus')}${eT('Add contact details')}</button>`}</div>`;
  return `<div class="card pad person-card">${head}${curs.map(block).join('')}${loans.length ? `<div class="lbl">${eT('Lent and borrowed')}</div>${loans.map(loan).join('')}` : ''}${personInsurance(id)}</div>`;
}
