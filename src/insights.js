/* SplitBook – Net worth and money check-up. */
'use strict';

/* ───────────────────────── insights: net worth & money check-up ───────────────────────── */
const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); return ymd(new Date(y, m - 1 + n, 1)).slice(0, 7); };
const monthShort = ym => new Date(ym + '-01T00:00').toLocaleDateString(LOC(), { month: 'short' });
const daysInMonth = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const sumBy = (a, f) => a.reduce((s, x) => s + f(x), 0);
function primaryCurrency() {
  if (personalBook()) return viewCurrency();
  const c = {}; live('books').forEach(b => c[b.currency] = (c[b.currency] || 0) + 1);
  return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || localeCurrency();
}
/* One row per entry that is income or a real cost to me (personal expense, or my share of a shared expense; loan principal is not a cost). */
function costRows(cur) {
  const m = me(), rows = [];
  for (const e of live('entries')) {
    const b = S.doc.books[e.bookId]; if (!b || b.deleted || entryCur(e) !== cur) continue;
    // transfers between own accounts are neither income nor cost
    if (b.personal) { if (e.type === 'income') rows.push({ e, b, date: e.date, cat: e.cat, inc: e.amount, cost: 0 }); else if (e.type === 'expense') rows.push({ e, b, date: e.date, cat: e.cat, inc: 0, cost: e.amount }); }
    else if (e.type === 'expense' && !isLoan(e)) { const c = (m && e.split[m.id]) || 0; if (c) rows.push({ e, b, date: e.date, cat: e.cat, inc: 0, cost: c, shared: true }); }
  }
  return rows;
}
function insightsData(asOf = isoDay(Date.now())) {
  const m = me(), cur = primaryCurrency(), ymNow = asOf.slice(0, 7), pb = personalBook(), rows = costRows(cur).filter(r => r.date <= asOf), f = factor(cur);
  const keys = Array.from({ length: 12 }, (_, i) => addMonths(ymNow, i - 11)), bucket = {};
  keys.forEach(k => bucket[k] = { k, inc: 0, exp: 0 });
  rows.forEach(r => { const b = bucket[r.date.slice(0, 7)]; if (b) { b.inc += r.inc; b.exp += r.cost; } });
  const months = keys.map(k => ({ ...bucket[k], net: bucket[k].inc - bucket[k].exp, label: monthShort(k) }));
  const first = rows.length ? rows.map(r => r.date.slice(0, 7)).sort()[0] : ymNow;
  const last3 = months.filter(x => x.k < ymNow && x.k >= first).slice(-3), inc3 = sumBy(last3, x => x.inc), exp3 = sumBy(last3, x => x.exp);
  const avgInc = last3.length ? inc3 / last3.length : 0, avgExp = last3.length ? exp3 / last3.length : 0;
  const savingsRate = inc3 > 0 ? (inc3 - exp3) / inc3 : null;
  const now = bucket[ymNow], dom = +asOf.slice(8, 10), dim = daysInMonth(ymNow), projected = dom ? Math.round(now.exp / dom * dim) : 0;
  const catSum = ks => { const o = {}; rows.filter(r => r.cost && ks.includes(r.date.slice(0, 7))).forEach(r => { const who = r.b.personal && owingOf(r.e), k = who ? owingParent(who) : r.b.personal && assetOf(r.e) ? T('Assets') : catName(r.cat) || 'Other'; (o[k] = o[k] || { v: 0, ico: r.cat || '🧾', plain: !who && !(r.b.personal && assetOf(r.e)) }).v += r.cost; }); return o; };
  const cn = catSum([ymNow]), c3 = catSum(last3.map(x => x.k));
  const cats = [...new Set([...Object.keys(cn), ...Object.keys(c3)])].map(name => ({ name, ico: (cn[name] || c3[name]).ico, plain: (cn[name] || c3[name]).plain, now: (cn[name] || { v: 0 }).v, avg: last3.length ? (c3[name] || { v: 0 }).v / last3.length : 0 })).sort((a, b) => b.now - a.now || b.avg - a.avg);
  // net worth = balances of all accounts + owed to you − you owe (the chosen currency); other currencies listed apart
  const cash = pb ? balanceOf(cur, asOf) : 0, liquid = pb ? balanceOf(cur, asOf, 'deposit') : 0;
  let owed = 0, owe = 0; const exposure = [], others = {};
  for (const b of live('books')) {
    if (b.personal) continue;
    const mine = m ? sumBy(bookEntries(b.id).filter(e => e.date <= asOf && e.type !== 'income'), e => (e.paidBy === m.id ? e.amount : 0) - (e.split[m.id] || 0)) : 0;
    if (b.currency === cur) { if (mine > 0) owed += mine; else owe += -mine; exposure.push({ book: b, mine }); }
    else { const o = others[b.currency] = others[b.currency] || { owed: 0, owe: 0 }; if (mine > 0) o.owed += mine; else o.owe += -mine; }
  }
  for (const c of pb ? currencies() : []) if (c !== cur) { const o = owingTotals(c), v = balanceOf(c, asOf) + assetsValue(c) + o.lent - o.borrowed + (heldWith(asOf).tot[c] || 0); if (v) (others[c] = others[c] || { owed: 0, owe: 0 }).cash = v; }   // account balances
  const people = pb ? owingReport(asOf) : [], mine = pb ? owingTotals(cur) : { lent: 0, borrowed: 0 };      // lent and borrowed
  const held = pb ? assetReport().filter(r => r.currency === cur) : [], assets = sumBy(held, r => r.value);
  const held_ = pb ? heldWith(asOf).tot[cur] || 0 : 0;            // sent to friends and family: still yours, so it counts
  const dues = pb ? cardDues(cur, asOf) : 0;                      // unpaid card balances are liabilities: they leave 'Bank & cash' and join 'Liabilities', the total is the same
  const netWorth = cash + assets + owed - owe + mine.lent - mine.borrowed + held_;
  const ledger = pb ? accountList().filter(a => a.currency === cur && a.opening).map(a => [a.openingDate || '0000-00-00', a.opening]) : [];
  if (pb) for (const a of accountList()) if (a.currency === cur && isClosed(a, asOf)) { const left = accountBalances(asOf)[a.id]; if (left) ledger.push([a.closedOn, -left]); }      // closed: what was left stops counting
  /* what was bought without an entry, from that day; and today the difference between worth and money put in */
  for (const r of held) {
    if (r.a.cost) ledger.push([r.a.boughtOn || '0000-00-00', r.a.cost]);
    const change = r.value - (r.bought - r.received); if (change) ledger.push([r.a.soldOn || asOf, change]);
  }
  for (const r of people) if (r.currency === cur) { const v = r.a.owing.amount - r.a.owing.before; if (v) ledger.push([r.a.openingDate || '0000-00-00', r.side === 'lent' ? v : -v]); }
  for (const e of live('entries')) {
    const b = S.doc.books[e.bookId]; if (!b || b.deleted || e.date > asOf) continue;
    if (b.personal) {
      const mineCur = entryCur(e) === cur, who = owingOf(e);
      const asset = assetOf(e);
      if (asset && asset.currency === cur) ledger.push([e.date, e.type === 'expense' ? assetValueOf(e) : -assetValueOf(e)]);      // the money is now in the asset
      if (who && who.currency === cur) ledger.push([e.date, e.type === 'expense' ? owingValue(e) : -owingValue(e)]);   // what is owed moves the other way
      if (e.type === 'income' && mineCur) ledger.push([e.date, e.amount]); else if (e.type === 'expense' && mineCur) ledger.push([e.date, -e.amount]);
      else if (e.type === 'transfer' && e.with) { /* money sent to a person or got back moves between what is in accounts and what is held: net worth does not change */ }
      else if (e.type === 'transfer') { if (mineCur) ledger.push([e.date, -e.amount]); const to = accountById(e.toAccountId); if (to && to.currency === cur) ledger.push([e.date, e.toAmount]); }
    } else if (b.currency === cur && m && e.type !== 'income') ledger.push([e.date, (e.paidBy === m.id ? e.amount : 0) - (e.split[m.id] || 0)]);
  }
  const series = keys.map(k => ({ k, label: monthShort(k), v: sumBy(ledger.filter(x => x[0] <= (k === ymNow ? asOf : k + '-31')), x => x[1]) }));
  // recurring commitments
  const rec = live('entries').filter(e => e.repeat && PERIOD[e.repeat] && e.type !== 'transfer').map(e => {
    const b = S.doc.books[e.bookId]; if (!b || b.deleted) return null;
    const mine = e.type === 'income' || b.personal ? e.amount : ((m && e.split[m.id]) || 0); if (!mine) return null;
    return { e, b, income: e.type === 'income', cur: entryCur(e), monthly: Math.round(perMonth({ amount: mine, repeat: e.repeat })), mine, next: nextDue(e, asOf) };
  }).filter(Boolean);
  const fixedOut = sumBy(rec.filter(x => !x.income && x.cur === cur), x => x.monthly), fixedIn = sumBy(rec.filter(x => x.income && x.cur === cur), x => x.monthly);
  const fixedRatio = avgInc > 0 ? fixedOut / avgInc : (fixedIn > 0 ? fixedOut / fixedIn : null);
  // loans I'm part of
  const loans = []; for (const b of live('books')) { if (b.personal) continue; for (const r of loanReport(b.id, asOf)) if (!r.settled && m && (r.lender === m.id || r.borrower === m.id)) loans.push({ r, b, lent: r.lender === m.id }); }
  const loanTotal = lent => sumBy(loans.filter(x => x.lent === lent && x.b.currency === cur), x => x.r.out + x.r.intDebt + x.r.pending);
  const lentOut = loanTotal(true) + mine.lent, borrowedOut = loanTotal(false) + mine.borrowed, overdue = loans.filter(x => x.r.overdue), late = people.filter(r => r.overdue && r.currency === cur);
  // unusual spends & duplicates (last 60 / 180 days)
  const ago = n => isoDay(new Date(asOf + 'T00:00').getTime() - n * 864e5);
  const base = rows.filter(r => r.cost && !r.e.fromRule && !r.e.repeat && !r.e.owe && !r.e.asset && r.date >= ago(180) && r.date <= asOf).map(r => r.cost);
  let outliers = [];
  if (base.length >= 8) {
    const mean = sumBy(base, x => x) / base.length, sd = Math.sqrt(sumBy(base, x => (x - mean) ** 2) / base.length), sorted = [...base].sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
    outliers = rows.filter(r => r.cost && !r.e.fromRule && !r.e.repeat && !r.e.owe && !r.e.asset && r.date >= ago(60) && r.date <= asOf && r.cost > mean + 2.5 * sd && r.cost >= 2 * med).sort((a, b) => b.cost - a.cost).slice(0, 3).map(r => ({ ...r, times: med ? r.cost / med : 0 }));
  }
  const dupMap = {};
  for (const e of live('entries')) { const b = S.doc.books[e.bookId]; if (!b || b.deleted || entryCur(e) !== cur || e.type !== 'expense' || e.fromRule || e.owe || e.asset || e.date < ago(60) || e.date > asOf) continue; (dupMap[b.id + '|' + (e.desc || '').trim().toLowerCase() + '|' + e.amount] = dupMap[b.id + '|' + (e.desc || '').trim().toLowerCase() + '|' + e.amount] || []).push(e); }
  const dups = Object.values(dupMap).map(g => g.sort((a, b) => a.date.localeCompare(b.date))).filter(g => g.length > 1 && daysBetween(g[0].date, g[g.length - 1].date) <= 1);
  const incomeDates = rows.filter(r => r.inc).map(r => r.date).sort(), lastIncome = incomeDates[incomeDates.length - 1] || null;
  const big = 1000 * f, noReceipt = rows.filter(r => r.cost && !r.e.owe && !r.e.asset && r.e.amount >= big && !(r.e.receipts && r.e.receipts.length) && r.date >= ago(90) && r.date <= asOf);
  const top = rows.filter(r => r.cost && r.date >= ago(90) && r.date <= asOf).sort((a, b) => b.cost - a.cost).slice(0, 5);
  const runway = avgExp > 0 && liquid > 0 ? liquid / avgExp : (avgExp > 0 ? 0 : null);     // money locked in deposits can't be spent

  // ---- findings (the "audit") ----
  const F = [], add = (level, icon, title, detail, act) => F.push({ level, icon, title, detail, act });
  const pct = x => Math.round(x * 100) + '%', money0 = v => fmt(Math.round(v), cur);
  if (rows.length) {
    if (savingsRate === null) add('info', '💡', T('Add your income'), T('Record your salary or other income in My money to see your savings rate.'));
    else if (savingsRate >= .2) add('good', '✅', T('Saving {p} of income', { p: pct(savingsRate) }), Tn(last3.length, 'Over the last {n} month you kept {a} of {b} earned. That beats the 20% rule of thumb.', 'Over the last {n} months you kept {a} of {b} earned. That beats the 20% rule of thumb.', { a: money0(inc3 - exp3), b: money0(inc3) }));
    else if (savingsRate >= .05) add('warn', '⚠️', T('Saving {p} of income', { p: pct(savingsRate) }), Tn(last3.length, 'Aim for 20%. You kept {a} of {b} over the last {n} month.', 'Aim for 20%. You kept {a} of {b} over the last {n} months.', { a: money0(inc3 - exp3), b: money0(inc3) }));
    else if (savingsRate >= 0) add('warn', '⚠️', T('Almost nothing left over'), T('You kept {p} of income over the last {n} months.', { p: pct(savingsRate), n: last3.length }));
    else add('bad', '🔴', T('Spending more than you earn'), T('Over the last {n} months you spent {a} more than you earned ({p}).', { n: last3.length, a: money0(exp3 - inc3), p: pct(savingsRate) }));
    if (last3.length && dom >= 5 && avgExp > 0) {
      const r = projected / avgExp;
      if (r > 1.2) add('warn', '📈', T('On pace to spend {amt} this month', { amt: money0(projected) }), T("That's {p} above your {n}-month average of {avg}.", { p: pct(r - 1), n: last3.length, avg: money0(avgExp) }));
      else if (r < .9) add('good', '📉', T('Spending is below your usual pace'), T('On track for {a} vs a usual {b}.', { a: money0(projected), b: money0(avgExp) }));
    }
    cats.filter(c => c.avg > 0 && c.now > c.avg * 1.5 && c.now - c.avg >= .05 * avgExp).slice(0, 2).forEach(c => add('warn', c.ico, T('{name} is up {p}', { name: c.name, p: pct(c.now / c.avg - 1) }), T('{a} so far this month vs {b} a month on average.', { a: money0(c.now), b: money0(c.avg) })));
    if (fixedRatio !== null && fixedOut > 0) {
      if (fixedRatio > .5) add('bad', '🔴', T('Fixed bills take {p} of income', { p: pct(fixedRatio) }), T('Rent, subscriptions and other recurring costs total {a} a month.', { a: money0(fixedOut) }));
      else if (fixedRatio > .35) add('warn', '⚠️', T('Fixed bills take {p} of income', { p: pct(fixedRatio) }), T('{a} a month is committed before you spend anything else.', { a: money0(fixedOut) }));
      else add('good', '✅', T('Fixed bills are {p} of income', { p: pct(fixedRatio) }), T('{a} a month in recurring costs — a healthy share.', { a: money0(fixedOut) }));
    }
    if (runway !== null) {
      if (runway < 1) add('bad', '🔴', T('Cash runway under a month'), T('Your My money balance covers about {n} months of average spending.', { n: runway.toFixed(1) }));
      else if (runway < 3) add('warn', '⚠️', T('Cash covers {n} months of spending', { n: runway.toFixed(1) }), T('An emergency fund of 3–6 months is a good target.'));
      else add('good', '✅', T('Cash covers {n} months of spending', { n: runway.toFixed(1) }), runway >= 6 ? T('A solid emergency cushion.') : T('You have a decent buffer.'));
    }
  }
  const bud = pb ? budgetData(asOf) : null;
  if (bud && bud.rows.length) {
    bud.over.slice(0, 2).forEach(r => add('bad', '🔴', T('{name} is over budget', { name: r.name }), T('{spent} spent of {limit}, {over} over.', { spent: money0(r.spent), limit: money0(r.limit), over: money0(-r.left) }), { label: T('Open budget'), act: 'open-budget', id: 'budget' }));
    bud.near.slice(0, 2).forEach(r => add('warn', '⚠️', T('{name} budget is {p} used', { name: r.name, p: pct(r.pct) }), bud.daysLeft ? T('{left} left for the {n} days to go.', { left: money0(r.left), n: bud.daysLeft }) : T('{left} left.', { left: money0(r.left) }), { label: T('Open budget'), act: 'open-budget', id: 'budget' }));
    if (!bud.over.length && !bud.near.length) add('good', '✅', T('Within budget'), T('{used} of {total} used so far this month.', { used: money0(bud.used), total: money0(bud.total) }));
  }
  if (overdue.length) add('bad', '⏰', Tn(overdue.length, '{n} overdue loan', '{n} overdue loans'), overdue.map(x => T(x.lent ? '{who} owes you {amt} ({n}d late)' : 'You owe {who} {amt} ({n}d late)', { who: x.lent ? pname(x.r.borrower) : pname(x.r.lender), amt: fmt(x.r.out + x.r.intDebt, x.b.currency), n: -x.r.daysLeft })).join(' · '), { label: T('Open loans'), act: 'open-loans', id: overdue[0].b.id });
  if (late.length) add('bad', '⏰', Tn(late.length, '{n} overdue payment', '{n} overdue payments'), late.map(r => owingTitle(r)).join(' · '), { label: T('View'), act: 'open-owing', id: late[0].id });
  if (lentOut > 0) add('info', '💸', T('{amt} lent out', { amt: money0(lentOut) }), T('Money others owe you from loans, including interest not yet added.'));
  if (borrowedOut > 0) add('warn', '💳', T('You owe {amt} in loans', { amt: money0(borrowedOut) }), T('Repay on time to avoid interest piling up.'));
  if (owe > 0) add(owe > (avgInc || 1) * .3 ? 'warn' : 'info', '🤝', T('You owe {amt} in shared books', { amt: money0(owe) }), T('Settle up to keep friendships (and your net worth) healthy.'));
  outliers.forEach(o => add('warn', '🔍', T('Unusual spend: {desc}', { desc: o.e.desc || T('expense') }), T('{amt} on {date} — about {x}× your typical spend. Worth a second look?', { amt: fmt(o.cost, cur), date: shortDate(o.date), x: o.times.toFixed(1) }), { label: T('View'), act: 'edit-entry', id: o.e.id }));
  dups.slice(0, 3).forEach(g => add('warn', '🧾', T('Possible duplicate: {desc}', { desc: g[0].desc }), T('{amt} recorded {n}× on {dates}.', { amt: fmt(g[0].amount, cur), n: g.length, dates: shortDate(g[0].date) + (g[1].date !== g[0].date ? ' / ' + shortDate(g[1].date) : '') }), { label: T('Review'), act: 'edit-entry', id: g[g.length - 1].id }));
  if (lastIncome && daysBetween(lastIncome, asOf) > 40 && !rec.some(x => x.income)) add('info', '💼', T('No income recorded lately'), T('Last income was on {date}. Forgot to log one?', { date: shortDate(lastIncome) }));
  if (noReceipt.length) add('info', '📎', Tn(noReceipt.length, '{n} big spend without a receipt', '{n} big spends without a receipt'), T('Attach receipts to expenses over {amt} so you can prove them later.', { amt: money0(big) }));
  // ---- health score ----
  let score = null;
  if (rows.length) {
    score = 100;
    if (savingsRate !== null) score -= savingsRate < 0 ? 30 : savingsRate < .05 ? 20 : savingsRate < .1 ? 12 : savingsRate < .2 ? 6 : 0;
    if (fixedRatio !== null) score -= fixedRatio > .5 ? 15 : fixedRatio > .35 ? 8 : 0;
    score -= Math.min(20, (overdue.length + late.length) * 10);
    if (runway !== null) score -= runway < 1 ? 15 : runway < 3 ? 8 : 0;
    if (last3.length && dom >= 5 && avgExp > 0 && projected / avgExp > 1.2) score -= 8;
    if (owe > 0) score -= 3;
    if (bud) score -= Math.min(10, bud.over.length * 5);
    score -= Math.min(6, dups.length * 3) + Math.min(6, outliers.length * 3);
    score = Math.max(0, Math.min(100, Math.round(score)));
  }
  const grade = score === null ? '' : T(score >= 80 ? 'Excellent' : score >= 60 ? 'Good' : score >= 40 ? 'Needs attention' : 'At risk');
  return { cur, asOf, months, last3, avgInc, avgExp, savingsRate, projected, now, cats, cash: cash + dues, liquid: liquid + dues, deposits: cash - liquid, held: held_, assets, owed: owed + mine.lent, owe: owe + mine.borrowed + dues, netWorth, series, exposure, others, rec, budget: bud, fixedOut, fixedIn, fixedRatio,
    loans, lentOut, borrowedOut, overdue, outliers, dups, noReceipt, top, runway, findings: F, score, grade, hasData: rows.length > 0 || exposure.length > 0 || cash !== 0 || people.length > 0 || held.length > 0 };
}

/* One month's income and spending: parent group, then category (or person), with the accounts used. */
function monthBreakdown(ym, cur) {
  const sides = { inc: new Map(), exp: new Map() };
  const add = (map, key, make) => { if (!map.has(key)) map.set(key, make()); return map.get(key); };
  for (const r of costRows(cur)) {
    if (!r.date.startsWith(ym)) continue;
    const v = r.inc || r.cost, who = r.b.personal ? owingOf(r.e) : null;
    const sub = r.b.personal ? subOf(r.e) : null, held = r.b.personal ? assetOf(r.e) : null;
    const parent = who ? owingParent(who) : held ? T('Assets') : sub ? T('Subscriptions') : r.shared ? T('Shared books') : r.inc ? T('Earnings') : T('Everyday');
    const name = who ? who.name : held ? held.name : sub ? sub.name : r.shared ? r.b.name : catName(r.cat) || T('Other');
    const group = add(sides[r.inc ? 'inc' : 'exp'], parent, () => ({ name: parent, v: 0, rows: new Map() }));
    const row = add(group.rows, who ? who.id : held ? held.id : sub ? sub.id : name, () => ({ name, sub: held ? ASSET_LABEL(held.group) : who && groupLabel(who.owing.group) !== parent ? groupLabel(who.owing.group) : '', v: 0, accounts: new Map() }));
    group.v += v; row.v += v;
    if (r.b.personal) { const acc = accountName(accountOf(r.e)); row.accounts.set(acc, (row.accounts.get(acc) || 0) + v); }
  }
  const list = map => [...map.values()].map(g => ({ ...g, rows: [...g.rows.values()].sort((a, b) => b.v - a.v).map(x => ({ ...x, accounts: [...x.accounts] })) })).sort((a, b) => b.v - a.v);
  return { inc: list(sides.inc), exp: list(sides.exp) };
}
function monthCard(cur) {
  const latest = isoDay(Date.now()).slice(0, 7), ym = S.ui.month && S.ui.month < latest ? S.ui.month : latest, D = monthBreakdown(ym, cur);
  const title = new Date(ym + '-01T00:00').toLocaleDateString(LOC(), { month: 'long', year: 'numeric' });
  const side = (label, groups, cls) => `<div class="mb-side"><div class="bal-top"><b>${label}</b><span class="${cls}">${fmt(sumBy(groups, g => g.v), cur)}</span></div>
    ${groups.map(g => `<div class="mb-group"><div class="bal-top"><small>${esc(g.name)}</small><small>${fmt(g.v, cur)}</small></div>${g.rows.map(x => `<div class="mrow"><div class="grow"><b>${esc(x.name)}</b>${x.sub ? ` <small class="muted">${esc(x.sub)}</small>` : ''}${x.accounts.length ? `<br><small class="muted mb-acc">${x.accounts.length === 1 ? esc(x.accounts[0][0]) : x.accounts.map(([a, v]) => `<span>${esc(a)} ${esc(fmt(v, cur))}</span>`).join(' · ')}</small>` : ''}</div><span>${fmt(x.v, cur)}</span></div>`).join('')}</div>`).join('')}</div>`;
  return `<div class="sec-h">${eT('Month by month')}</div><div class="card pad" id="month"><div class="mb-nav"><button class="iconbtn" data-act="month" data-v="-1" data-m="${ym}" aria-label="${eT('Previous month')}">${icon('back')}</button><b>${esc(title)}</b><button class="iconbtn flip" data-act="month" data-v="1" data-m="${ym}" aria-label="${eT('Next month')}" ${ym >= latest ? 'disabled' : ''}>${icon('back')}</button></div>
    ${D.inc.length || D.exp.length ? side(eT('Income'), D.inc, 'pos') + side(eT('Spending'), D.exp, 'neg') : `<p class="note">${eT('Nothing recorded')}</p>`}</div>`;
}

/* tiny SVG charts */
function lineChart(vals, labels, cur) {
  const W = 320, H = 130, P = 8, lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), span = (hi - lo) || 1;
  const x = i => P + i * (W - 2 * P) / (vals.length - 1 || 1), y = v => H - 22 - (v - lo) / span * (H - 40);
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${eT('Net worth over 12 months, now {amt}', { amt: fmt(vals[vals.length - 1], cur) })}">
    <line class="ax" x1="${P}" x2="${W - P}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/><polygon class="area" points="${x(0)},${y(0).toFixed(1)} ${pts} ${x(vals.length - 1)},${y(0).toFixed(1)}"/>
    <polyline class="ln" points="${pts}"/><circle class="dot" cx="${x(vals.length - 1).toFixed(1)}" cy="${y(vals[vals.length - 1]).toFixed(1)}" r="4"/>
    ${[0, 5, 11].filter(i => i < labels.length).map(i => `<text class="tx" x="${x(i).toFixed(1)}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : i === 11 ? 'end' : 'middle'}">${esc(labels[i])}</text>`).join('')}</svg>`;
}
function barChart(months) {
  const W = 320, H = 130, P = 6, max = Math.max(1, ...months.flatMap(m => [m.inc, m.exp])), gw = (W - 2 * P) / months.length, bw = Math.min(10, gw / 2 - 2), h = v => v / max * (H - 36);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${eT('Income and spending, last 12 months')}">${months.map((m, i) => { const cx = P + gw * i + gw / 2;
    return `<rect class="bi" x="${(cx - bw - 1).toFixed(1)}" y="${(H - 22 - h(m.inc)).toFixed(1)}" width="${bw}" height="${Math.max(0, h(m.inc)).toFixed(1)}" rx="2"/><rect class="be" x="${(cx + 1).toFixed(1)}" y="${(H - 22 - h(m.exp)).toFixed(1)}" width="${bw}" height="${Math.max(0, h(m.exp)).toFixed(1)}" rx="2"/>${i % 3 === 0 || i === months.length - 1 ? `<text class="tx" x="${cx.toFixed(1)}" y="${H - 5}" text-anchor="middle">${esc(m.label)}</text>` : ''}`; }).join('')}</svg>`;
}
function scoreRing(score) {
  const r = 38, c = 2 * Math.PI * r, col = score >= 80 ? 'var(--pos)' : score >= 60 ? 'var(--brand)' : score >= 40 ? '#d97706' : 'var(--neg)';
  return `<svg class="ring" viewBox="0 0 100 100" role="img" aria-label="${eT('Money health score {n} out of 100', { n: score })}"><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--soft)" stroke-width="10"/><circle cx="50" cy="50" r="${r}" fill="none" stroke="${col}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${(c * score / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 50 50)"/><text x="50" y="56" text-anchor="middle" class="rt">${score}</text></svg>`;
}
function insightsView() {
  const D = insightsData(), cur = D.cur, prev = D.series[D.series.length - 2], delta = prev ? D.netWorth - prev.v : 0;
  const hdr = topBar(eT('Insights'));
  if (!D.hasData) return hdr + `<main>${curSwitch()}${emptyNote(T('Nothing to analyse yet'))}</main>${navBar('insights')}`;
  const otherCur = Object.entries(D.others);
  /* What the net worth is made of: the parts that are yours (each with its colour, which the bar and the list share), and what is owed. */
  const own = [[T('Bank & cash'), D.liquid], [T('Deposits'), D.deposits], [T('Assets'), D.assets], [T('Held with friends and family'), D.held], [T('Owed to you'), D.owed]].filter(p => p[1]).map(([l, v], i) => ({ l, v, i })), have = sumBy(own.filter(p => p.v > 0), p => p.v);
  const up = delta >= 0, hero = `<section class="hero nwhero"><div class="nw-top"><div class="hero-l">${eT("Net worth")}</div>${prev ? `<span class="nw-delta ${up ? 'up' : 'down'}">${up ? '▲' : '▼'} ${esc(fmt(Math.abs(delta), cur))}</span>` : ''}</div><div class="hero-n ${D.netWorth < 0 ? 'neg' : ''}" id="nw">${money(D.netWorth, cur)}</div>
    <div class="hero-s">${prev ? eT('vs end of last month') : eT('What you own and are owed, minus what you owe')}</div>
    ${have > 0 ? `<div class="nw-bar" role="img" aria-label="${eT('What your net worth is made of')}">${own.filter(p => p.v > 0).map(p => `<i class="seg${p.i}" style="flex:${p.v}"></i>`).join('')}</div>` : ''}
    <div class="hero-row"><div>${eT('You have')}<b>${fmt(have, cur)}</b></div><div>${eT("You owe")}<b>${fmt(D.owe, cur)}</b></div></div>
    ${otherCur.length ? `<div class="hero-oth">${eT('Other currencies (not added in): {list}', { list: otherCur.map(([c, o]) => money(o.owed - o.owe + (o.cash || 0), c, true)).join(' · ') })}</div>` : ''}</section>`;
  const row = (label, v, cls, i) => `<div class="mrow nwrow"><i class="sw ${i === undefined ? 'segneg' : 'seg' + i}"></i><div class="grow"><b>${esc(label)}</b></div>${cls === 'neg' || !have ? '' : `<small class="muted">${Math.round(Math.abs(v) / have * 100)}%</small>`}<span class="${cls}">${cls === 'neg' && v ? '−' : ''}${fmt(Math.abs(v), cur)}</span></div>`;
  const made = `<div class="sec-h">${eT("What your net worth is made of")}</div><div class="card pad nwcard"><small class="muted nw-cap">${eT('Net worth · 12 months')}</small><div class="chartcard">${lineChart(D.series.map(x => x.v), D.series.map(x => x.label), cur)}</div>
    ${own.map(p => row(p.l, p.v, p.v < 0 ? 'neg' : 'pos', p.i)).join('')}${D.owe ? row(T('Liabilities'), D.owe, 'neg') : ''}
    <div class="mrow tot"><b>${eT("Net worth")}</b><span class="${D.netWorth < 0 ? 'neg' : ''}">${money(D.netWorth, cur)}</span></div></div>`;
  const check = D.score === null ? '' : `<div class="sec-h">${eT("Money check-up")}</div><div class="card pad check"><div class="check-h">${scoreRing(D.score)}<div><b class="grade">${esc(D.grade)}</b><p class="note">${eT('{a} to fix · {b} to watch · {c} going well', { a: D.findings.filter(f => f.level === 'bad').length, b: D.findings.filter(f => f.level === 'warn').length, c: D.findings.filter(f => f.level === 'good').length })}</p></div></div>
    <div class="finds">${D.findings.map(f => `<div class="find ${f.level}"><span class="fi">${glyph(f.icon)}</span><div class="grow"><b>${esc(f.title)}</b><p>${esc(f.detail)}</p>${f.act ? `<button class="link" data-act="${f.act.act}" data-id="${esc(f.act.id)}">${esc(f.act.label)}${icon('next')}</button>` : ''}</div></div>`).join('') || '<p class="note">' + eT('Nothing to flag. Nice work.') + '</p>'}</div></div>`;
  const stats = `<div class="stat-grid"><div><small>${eT("Avg income")}</small><b>${fmt(Math.round(D.avgInc), cur)}</b></div><div><small>${eT("Avg spending")}</small><b>${fmt(Math.round(D.avgExp), cur)}</b></div>
    <div><small>${eT("Savings rate")}</small><b class="${D.savingsRate === null ? '' : D.savingsRate >= 0 ? 'pos' : 'neg'}">${D.savingsRate === null ? '—' : Math.round(D.savingsRate * 100) + '%'}</b></div><div><small>${eT("Cash runway")}</small><b>${D.runway === null ? '—' : eT('{n} mo', { n: D.runway.toFixed(1) })}</b></div></div>`;
  const bd = D.budget, plan = !bd ? '' : bd.rows.length ? `<div class="sec-h">${eT('Budget · this month')}</div><div class="card pad"><div class="bal-top"><b>${eT('{spent} of {limit} used', { spent: fmt(bd.used, cur), limit: fmt(bd.total, cur) })}</b><span class="${bd.left < 0 ? 'neg' : 'pos'}">${bd.left < 0 ? eT('{amt} over', { amt: fmt(-bd.left, cur) }) : eT('{amt} left', { amt: fmt(bd.left, cur) })}</span></div><div class="bar"><i class="${budgetTone(bd.total ? bd.used / bd.total : 0)}" style="width:${Math.min(100, bd.total ? bd.used / bd.total * 100 : 0)}%"></i></div>
    ${bd.rows.slice(0, 3).map(r => `<div class="mrow cat"><span class="ci">${glyph(r.cat)}</span><div class="grow"><div class="bal-top"><b>${esc(r.name)}</b><span>${fmt(r.spent, cur)} <small class="muted">/ ${fmt(r.limit, cur)}</small></span></div><div class="bar"><i class="${budgetTone(r.pct)}" style="width:${Math.min(100, r.pct * 100)}%"></i></div></div></div>`).join('')}
    <button class="link" data-act="open-budget">${eT('Open budget')}${icon('next')}</button></div>` : `<div class="sec-h">${eT('Budget')}</div><div class="card pad"><p class="note">${eT('Set a monthly limit for the things you spend on and see how much is left.')}</p><button class="link" data-act="open-budget">${eT('Plan your month')}${icon('next')}</button></div>`;
  const catRows = D.cats.filter(c => c.now || c.avg).slice(0, 8), cmax = Math.max(1, ...catRows.flatMap(c => [c.now, c.avg]));
  const cats = `<div class="sec-h">${eT("Where it goes · this month vs average")}</div><div class="card pad">${catRows.length ? catRows.map(c => { const d = c.avg ? c.now / c.avg - 1 : null;
    return `<${c.plain ? 'button' : 'div'} class="mrow cat${c.plain ? ' link-row' : ''}"${c.plain ? ` data-act="see-cat" data-v="${esc(c.ico)}"` : ''}><span class="ci">${glyph(c.ico)}</span><div class="grow"><div class="bal-top"><b>${esc(c.name)}</b><span>${fmt(c.now, cur)}</span></div><div class="bar"><i class="neg" style="width:${c.now / cmax * 100}%"></i></div><div class="bar thin"><i style="width:${c.avg / cmax * 100}%"></i></div></div>
      <small class="${d === null ? 'muted' : d > .15 ? 'neg' : d < -.15 ? 'pos' : 'muted'}">${d === null ? T('new') : (d > 0 ? '+' : '') + Math.round(d * 100) + '%'}</small></${c.plain ? 'button' : 'div'}>`; }).join('') + `<div class="legend"><span><i class="be"></i>${eT('This month')}</span><span><i class="av3"></i>${eT('{n}-month average', { n: D.last3.length || 3 })}</span></div>` : '<p class="note">' + eT('No spending recorded this month.') + '</p>'}</div>`;
  const rec = D.rec.length ? `<div class="sec-h">${eT('Repeating entries')}</div><div class="card pad">${D.rec.map(x => `<div class="mrow"><span class="tx-ico sm">${x.income ? glyph(x.e.cat || '💼') : icon('repeat')}</span><div class="grow"><b>${esc(x.e.desc)}</b><br><small class="muted">${esc(x.b.personal ? T('My money') : x.b.name)} · ${eT('next {date}', { date: x.next ? shortDate(x.next) : '—' })}</small></div><span class="${x.income ? 'pos' : ''}">${x.income ? '+' : ''}${fmt(x.monthly, x.cur)}<small class="muted">/${eT("mo")}</small></span></div>`).join('')}
    <div class="mrow tot"><b>${eT("Committed outgoings")}</b><span>${fmt(D.fixedOut, cur)}<small class="muted">/${eT("mo")}</small> · ${fmt(D.fixedOut * 12, cur)}<small class="muted">/${eT("yr")}</small></span></div></div>` : '';
  const exp = D.exposure.length ? `<div class="sec-h">${eT("Shared books · your position")}</div><div class="card pad">${D.exposure.map(x => `<button class="mrow link-row" data-act="open-book" data-id="${esc(x.book.id)}"><span class="tx-ico sm">${esc(x.book.emoji || '📒')}</span><div class="grow"><b>${esc(x.book.name)}</b></div><span class="${x.mine > 0 ? 'pos' : x.mine < 0 ? 'neg' : 'muted'}">${Math.abs(x.mine) < 1 ? eT('settled') : money(x.mine, cur, true)}</span></button>`).join('')}</div>` : '';
  const top = D.top.length ? `<div class="sec-h">${eT("Biggest spends · last 90 days")}</div><div class="card pad">${D.top.map(r => `<button class="mrow link-row" data-act="edit-entry" data-id="${esc(r.e.id)}"><span class="tx-ico sm">${glyph(r.e.cat || '🧾')}</span><div class="grow"><b>${esc(r.e.desc)}</b><br><small class="muted">${shortDate(r.date)}${r.shared ? ' · ' + esc(T('your share')) : ''}${r.e.receipts && r.e.receipts.length ? ' · ' + icon('clip') : ''}</small></div><span>${fmt(r.cost, cur)}</span></button>`).join('')}</div>` : '';
  const flow = `<div class="sec-h">${eT("Cash flow · 12 months")}</div><div class="card pad chartcard">${barChart(D.months)}<div class="legend"><span><i class="bi"></i>${eT("Income")}</span><span><i class="be"></i>${eT("Spending")}</span></div>${stats}</div>`;
  return hdr + `<main>${curSwitch()}${hero}<div class="flow">${blk(check)}${blk(plan)}${blk(made)}${blk(cats)}${blk(flow)}${blk(monthCard(cur))}${blk(rec)}${blk(exp)}${blk(top)}</div></main>${navBar('insights')}`;
}
