/* SplitBook – Recurring entries and loans. */
'use strict';

/* ───────────────────────── recurring entries ───────────────────────── */
/* A template is an ordinary entry with `repeat`. Occurrences get deterministic ids (`<template>~<date>`) so every
   device that generates them produces the same record and merging never duplicates. */
function nthOccurrence(t, i) {
  const [y, m, d] = t.date.split('-').map(Number);
  if (t.repeat === 'weekly') return ymd(new Date(y, m - 1, d + 7 * i));
  let Y = y, M = m - 1;
  if (t.repeat === 'yearly') Y = y + i; else { M = m - 1 + i; Y = y + Math.floor(M / 12); M = ((M % 12) + 12) % 12; }
  return ymd(new Date(Y, M, Math.min(d, new Date(Y, M + 1, 0).getDate())));   // 31 Jan → 28/29 Feb → 31 Mar
}
function occurrences(t, until) {
  const out = []; for (let i = 1; i <= 800; i++) { const d = nthOccurrence(t, i); if (d > until) break; out.push(d); } return out;
}
/* A series has one occurrence per week / month / year. After its start date is edited, a period that already has a record
   (even a deleted one) is not filled a second time. `repeatFrom` stops a changed frequency from filling in the past. */
const samePeriod = (rep, a, b) => rep === 'weekly' ? Math.abs(daysBetween(a, b)) < 7 : a.slice(0, rep === 'yearly' ? 4 : 7) === b.slice(0, rep === 'yearly' ? 4 : 7);
function ruleIndex() {                                       // template id → dates that have an occurrence record
  if (memo && memo.rules) return memo.rules;
  const m = new Map();
  for (const k in S.doc.entries) { const i = k.lastIndexOf('~'); if (i < 0) continue; const r = k.slice(0, i); if (!m.has(r)) m.set(r, []); m.get(r).push(k.slice(i + 1)); }
  if (memo) memo.rules = m;
  return m;
}
const isFree = (t, date, taken) => date > (t.repeatFrom || '') && !taken.some(x => x !== date && samePeriod(t.repeat, x, date));
function nextDue(t, from = isoDay(Date.now())) {
  const taken = ruleIndex().get(t.id) || [];
  for (let i = 1; i <= 800; i++) { const d = nthOccurrence(t, i); if (d > from && isFree(t, d, taken)) return d; } return null;
}
const PERIOD = { weekly: 'week', monthly: 'month', yearly: 'year' };
const perMonth = t => t.amount * (t.repeat === 'weekly' ? 52 / 12 : t.repeat === 'yearly' ? 1 / 12 : 1);
function materializeRecurring() {
  const today = isoDay(Date.now()), index = ruleIndex(); let n = 0;
  for (const t of live('entries').filter(e => e.repeat && PERIOD[e.repeat])) {
    const taken = index.get(t.id) || [];
    for (const date of occurrences(t, today)) {
      const id = t.id + '~' + date;
      if (S.doc.entries[id] || !isFree(t, date, taken)) continue;     // exists, or was deleted (tombstone) → never resurrect
      const ms = occurrenceStamp(date), c = { ...t, id, date, fromRule: t.id, createdAt: ms, updatedAt: ms };
      delete c.repeat; delete c.repeatFrom; S.doc.entries[id] = c; n++;   // old updatedAt: any real edit elsewhere wins the merge
    }
  }
  n += materializeSips();                                          // SIP instalments that are recorded automatically
  if (n) { markDirty(); persist(); render(); }
  return n;
}
const occurrenceStamp = date => new Date(date + 'T00:00').getTime();    // also tells an untouched occurrence from an edited one
const untouched = o => o.updatedAt - occurrenceStamp(o.date) < 10;      // automatic upkeep moves the stamp by a millisecond or two

/* ───────────────────────── loans: principal, repayments, simple interest ───────────────────────── */
const isLoan = e => e.type === 'expense' && e.cat === '💸' && !e.interestFor && Object.keys(e.split).length === 1 && Object.keys(e.split)[0] !== e.paidBy;
/* Repayments (payments borrower→lender) clear charged interest first, then principal, oldest loan first.
   Interest is simple, per year, on the outstanding principal; it only changes balances once you "add it". */
function loanReport(bookId, asOf = isoDay(Date.now())) {
  const es = bookEntries(bookId), loans = es.filter(isLoan), pairs = {}, out = [];
  loans.forEach(l => (pairs[l.paidBy + '>' + Object.keys(l.split)[0]] = pairs[l.paidBy + '>' + Object.keys(l.split)[0]] || []).push(l));
  for (const [k, ls] of Object.entries(pairs)) {
    const [lender, borrower] = k.split('>'), ev = [];
    ls.forEach(l => ev.push({ t: 'loan', date: l.date, o: 0, e: l }));
    es.filter(e => e.interestFor && ls.some(l => l.id === e.interestFor)).forEach(e => ev.push({ t: 'charge', date: e.date, o: 1, e }));
    es.filter(e => e.type === 'settle' && e.paidBy === borrower && Object.keys(e.split).length === 1 && e.split[lender] !== undefined).forEach(e => ev.push({ t: 'repay', date: e.date, o: 2, e }));
    ev.sort((a, b) => a.date.localeCompare(b.date) || a.o - b.o || a.e.createdAt - b.e.createdAt);
    const st = {}, order = [];
    const accrue = date => { for (const id of order) { const s = st[id]; if (date > s.last) { s.acc += s.out * (s.rate / 100) * daysBetween(s.last, date) / 365; s.last = date; } } };
    for (const x of ev) {
      accrue(x.date);
      if (x.t === 'loan') { st[x.e.id] = { l: x.e, out: x.e.amount, intDebt: 0, charged: 0, repaid: 0, acc: 0, last: x.date, rate: (x.e.loan && +x.e.loan.rate) || 0 }; order.push(x.e.id); }
      else if (x.t === 'charge') { const s = st[x.e.interestFor]; if (s) { s.charged += x.e.amount; s.intDebt += x.e.amount; } }
      else { let amt = x.e.amount; for (const id of order) { const s = st[id]; if (!amt) break;
        const pi = Math.min(s.intDebt, amt); s.intDebt -= pi; amt -= pi; const pp = Math.min(s.out, amt); s.out -= pp; amt -= pp; s.repaid += pi + pp; } }
    }
    accrue(asOf);
    for (const id of order) {
      const s = st[id], due = (s.l.loan && s.l.loan.due) || '', accrued = Math.round(s.acc), pending = Math.max(0, accrued - s.charged);
      const daysLeft = due ? daysBetween(asOf, due) : null, settled = s.out === 0 && s.intDebt === 0 && pending === 0;
      out.push({ id, entry: s.l, lender, borrower, principal: s.l.amount, repaid: s.repaid, out: s.out, rate: s.rate, accrued, charged: s.charged, pending, intDebt: s.intDebt,
        due, daysLeft, overdue: !!due && daysLeft < 0 && !settled, settled });
    }
  }
  return out.sort((a, b) => (a.settled - b.settled) || (b.entry.date.localeCompare(a.entry.date)));
}
function chargeInterest(loanId) {
  const l = S.doc.entries[loanId], r = loanReport(l.bookId).find(x => x.id === loanId);
  if (!r || r.pending <= 0) return null;
  const id = uid(); put('entries', { id, bookId: l.bookId, type: 'expense', desc: 'Interest · ' + l.desc, amount: r.pending, paidBy: l.paidBy, split: { [r.borrower]: r.pending },
    method: 'exact', date: isoDay(Date.now()), cat: '💸', note: `${r.rate}% p.a.`, interestFor: loanId, createdAt: now() });
  return id;
}
