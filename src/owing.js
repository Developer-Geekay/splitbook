/* SplitBook – Money lent and borrowed, including loans repaid in monthly instalments. */
'use strict';

/* ───────────────────────── lent and borrowed ─────────────────────────
   Each person or loan is tracked on its own, as a record among the accounts marked with `owing`. Money that changes hands
   is also an ordinary entry in My money, because it left or reached your hand that day: lending and repaying are
   expenses; borrowing and getting money back are income. The entry points to the person with `owe`.
   `owing.amount` and `owing.before` are what was given and repaid without an entry (it happened before it was recorded
   here, or it is the charges on an instalment loan). The record keeps an ordinary account type and no balance, so a
   device on an older version keeps it intact without counting it. */
const groupLabel = g => ({ friends: T('Friends'), family: T('Family'), loan: T('Loan'), emi: T('Loan'), others: T('Others') })[g] || T('Others');
const isOwing = a => !!(a && a.owing);
const owingList = () => live('accounts').filter(isOwing);
/* The person or loan an entry belongs to, if any. */
const owingOf = e => { const a = e && !e.deleted && e.owe && e.bookId === PERSONAL_ID ? accountById(e.owe.id) : null; return isOwing(a) ? a : undefined; };
/* The parent group an entry is reported under, beside its category (the group) and account. */
const owingParent = a => a.owing.side === 'lent' ? T('Lent') : a.owing.group === 'emi' || a.owing.group === 'loan' || a.owing.emi ? T('Loan') : T('Borrowed');
const owingLabel = a => [...new Set([owingParent(a), groupLabel(a.owing.group)])].join(' · ');
/* An entry's amount in the person's currency (it differs when another currency changed hands). */
const owingValue = e => e.owe.value || e.amount;
/* true: this entry repays; false: it lends or borrows */
const repays = (a, e) => (e.type === 'income') === (a.owing.side === 'lent');
function owingMoves() {                                          // person id → their entries, newest first
  const m = new Map();
  for (const e of bookEntries(PERSONAL_ID)) { const a = owingOf(e); if (!a) continue; if (!m.has(a.id)) m.set(a.id, []); m.get(a.id).push(e); }
  return m;
}
const addMonthsTo = (day, n) => nthOccurrence({ date: day, repeat: 'monthly' }, n);

/* Everything the screens show about each person or loan. */
function owingReport(asOf = isoDay(Date.now())) {
  const all = owingMoves();
  return owingList().map(a => {
    const w = a.owing, moves = all.get(a.id) || [];
    let given = w.amount, returned = w.before;
    for (const e of moves) if (repays(a, e)) returned += owingValue(e); else given += owingValue(e);
    const outstanding = given - returned, settled = !!w.closedOn || (given > 0 && outstanding <= 0);     // one with nothing yet is still open; one switched to Closed is done whatever is left
    let emi = null, due = w.due;
    if (w.emi) {
      const months = w.side === 'lent' ? Math.max(1, Math.ceil(given / w.emi.amount)) : w.emi.months;      // a plan of parts follows what was lent
      const paid = Math.min(months, Math.floor(returned / w.emi.amount));
      due = settled || paid >= months ? '' : addMonthsTo(w.emi.first, paid);
      emi = { ...w.emi, months, paid };
    }
    const daysLeft = due && !settled ? daysBetween(asOf, due) : null;
    return { a, id: a.id, side: w.side, group: w.group, name: a.name, currency: a.currency, moves, payments: moves.filter(e => repays(a, e)).length, given, returned, outstanding, settled, emi, due: settled ? '' : due, daysLeft, overdue: daysLeft !== null && daysLeft < 0 };
  }).sort((x, y) => (x.settled - y.settled) || ((x.due || '9999') < (y.due || '9999') ? -1 : (x.due || '9999') > (y.due || '9999') ? 1 : 0) || x.name.localeCompare(y.name));
}
/* What is outstanding in one currency, each way. */
function owingTotals(cur) {
  const t = { lent: 0, borrowed: 0 };
  for (const r of owingReport()) if (r.currency === cur && !r.settled) t[r.side] += r.outstanding;
  return t;
}
/* My position in shared books, per currency: above zero is owed to me. */
function sharedPosition() {
  const m = me(), out = {};
  for (const b of sharedBooks()) { const v = m ? (netBalances(b.id)[m.id] || 0) : 0; if (v) { const o = out[b.currency] = out[b.currency] || { owed: 0, owe: 0 }; if (v > 0) o.owed += v; else o.owe -= v; } }
  return out;
}

/* ───────────────────────── on the Money screen ───────────────────────── */
const dueText = r => r.overdue ? Tn(-r.daysLeft, 'Overdue by {n} day', 'Overdue by {n} days') : r.daysLeft === 0 ? T('Due today') : T('Due {date}', { date: shortDate(r.due) });
function owingRow(r) {
  const bought = r.side === 'borrowed' && assetList().find(a => a.loanId === r.id);
  const lent = r.side === 'lent', pct = r.given > 0 ? Math.min(100, Math.round(100 * r.returned / r.given)) : 0;
  const sub = [groupLabel(r.group), bought && T('On {name}', { name: bought.name }), r.emi && T(lent ? '{a} of {b} parts back' : '{a} of {b} paid', { a: r.emi.paid, b: r.emi.months }),
    lent && !r.emi && r.payments && Tn(r.payments, '{n} payment back', '{n} payments back')].filter(Boolean).map(esc).join(' · ');
  return `<button class="mrow link-row owe" data-name="${esc(r.name.toLowerCase())}" data-act="open-owing" data-id="${esc(r.id)}"><span class="tx-ico sm">${icon('loan')}</span>
    <div class="grow"><b>${esc(r.name)}</b><br><small class="muted">${sub}</small>${r.due ? `<br><small class="${r.overdue ? 'neg' : 'muted'}">${esc(dueText(r))}</small>` : ''}${pct && !r.settled ? `<div class="bar thin" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%;background:var(--brand)"></i></div>` : ''}</div>
    <span>${r.settled ? `<small class="muted">${eT('Settled')}</small>` : fmt(r.outstanding, r.currency)}</span></button>`;
}
/* Several lends to the same person ("Dilip", "Dilip (June 2025)") are shown together: what they owe you in all, and each lend inside. */
const personName = name => name.replace(/\s*\([^)]*\)\s*$/, '').trim() || name;
const personKey = name => personName(name).toLowerCase();
function personRow(list) {
  const cur = list[0].currency, given = list.reduce((s, r) => s + r.given, 0), back = list.reduce((s, r) => s + r.returned, 0), left = list.reduce((s, r) => s + r.outstanding, 0);
  const pct = given > 0 ? Math.min(100, Math.round(100 * back / given)) : 0, soon = list.filter(r => r.due).sort((a, b) => (a.due < b.due ? -1 : 1))[0];
  return `<button class="mrow link-row owe" data-name="${esc(list.map(r => r.name).join(' ').toLowerCase())}" data-act="open-lender" data-key="${esc(personKey(list[0].name))}" data-cur="${esc(cur)}"><span class="tx-ico sm">${icon('loan')}</span>
    <div class="grow"><b>${esc(personName(list[0].name))}</b><br><small class="muted">${esc([groupLabel(list[0].group), T('{n} lends', { n: list.length })].join(' · '))}</small>${soon ? `<br><small class="${soon.overdue ? 'neg' : 'muted'}">${esc(dueText(soon))}</small>` : ''}${pct ? `<div class="bar thin" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%;background:var(--brand)"></i></div>` : ''}</div>
    <span>${fmt(left, cur)}</span></button>`;
}
/* The open lends or loans as rows (several lends to one person share a row), each with where it belongs: overdue, coming up, or no date. */
function owingItems(open) {
  const m = new Map(); for (const r of open) { const k = r.side + '|' + r.currency + '|' + personKey(r.name); (m.get(k) || m.set(k, []).get(k)).push(r); }
  return [...m.values()].map(l => {
    const first = l.filter(r => r.due).sort((x, y) => (x.due < y.due ? -1 : 1))[0];
    return { html: l.length > 1 && l[0].side === 'lent' ? personRow(l) : l.map(owingRow).join(''), bucket: l.some(r => r.overdue) ? 'late' : first ? 'soon' : 'none', due: first ? first.due : '', left: l.reduce((n, r) => n + r.outstanding, 0) };
  });
}
/* The rows under headings (Overdue, Coming up, No due date) when there is more than one kind; the most pressing first. */
function owingGroups(items) {
  const parts = [['late', T('Overdue')], ['soon', T('Coming up')], ['none', T('No due date')]]
    .map(([k, t]) => [t, items.filter(x => x.bucket === k).sort(k === 'none' ? (x, y) => y.left - x.left : (x, y) => (x.due < y.due ? -1 : 1))]).filter(([, l]) => l.length);
  return parts.map(([t, l]) => `<div class="ogroup">${parts.length > 1 ? `<div class="lbl liab-h">${esc(t)} · ${l.length}</div>` : ''}${l.map(x => x.html).join('')}</div>`).join('');
}
/* Three figures above a long list. */
const owingStats = cells => `<div class="owe-stats">${cells.map(([l, v, cls]) => `<div><small>${esc(l)}</small><b class="${cls || ''}">${esc(v)}</b></div>`).join('')}</div>`;
/* Everything lent to one person: the total, and each lend to open. */
function lenderSheet(key, cur) {
  const o = openSheet('<div id="pview"></div>'), root = $('#pview', o);
  const list = owingReport().filter(r => r.side === 'lent' && r.currency === cur && personKey(r.name) === key); if (!list.length) return closeSheet();
  const given = list.reduce((s, r) => s + r.given, 0), back = list.reduce((s, r) => s + r.returned, 0), left = list.reduce((s, r) => s + r.outstanding, 0), pct = given > 0 ? Math.min(100, Math.round(100 * back / given)) : 0;
  root.innerHTML = `<div class="sh-head"><h2>${esc(personName(list[0].name))}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <div class="loan"><div class="loan-n" style="margin-top:0;padding-top:0;border-top:0"><div><small>${eT('Lent in all')}</small><b>${fmt(given, cur)}</b></div><div><small>${eT('Returned')}</small><b>${fmt(back, cur)}</b></div><div><small>${eT('Outstanding')}</small><b>${fmt(left, cur)}</b></div></div>
      ${pct ? `<div class="bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%;background:var(--brand)"></i></div>` : ''}</div>
    <div class="lbl">${eT('Lends')}</div><div class="card pad">${list.map(owingRow).join('')}</div>`;
  root.addEventListener('click', e => { if (e.target.closest('[data-x=close]')) closeSheet(); const r = e.target.closest('[data-act=open-owing]'); if (r) owingSheet(r.dataset.id); });
}
/* Everything that is not the one thing to do next: a list, each with a line that says what it does. */
async function owingMenu(id) {
  const r = owingReport().find(x => x.id === id); if (!r) return;
  const lent = r.side === 'lent', open = !r.settled && r.outstanding > 0;
  const v = await pickOption({ title: r.name, rows: [
    ...(lent || !r.emi ? [{ v: 'more', g: icon('plus'), label: lent ? T('Lend more') : T('Borrow more'), sub: lent ? T('Add to the amount lent') : T('Add to the amount borrowed') }] : []),
    { v: 'link', g: icon('clip'), label: T('Link recorded entries'), sub: T('Match entries you already made') },
    ...(lent && open ? [{ v: 'forgive', g: icon('heart'), label: T('Forgive the rest'), sub: T('Write off {amt}', { amt: fmt(r.outstanding, r.currency) }) }] : []),
    { v: 'edit', g: icon('edit'), label: T('Edit'), sub: T('Name, due date, plan') },
    { v: 'del', g: icon('trash'), label: T('Delete'), sub: T('Removes it and its payments'), cls: 'danger' }] });
  if (v === 'more') owingMove(id, 'more'); else if (v === 'link') owingLink(id); else if (v === 'forgive') forgiveRest(id); else if (v === 'edit') owingForm(id); else if (v === 'del') deleteOwing(id);
}
function owingSection(side) {
  const all = owingReport().filter(r => r.side === side), open = all.filter(r => !r.settled), done = all.filter(r => r.settled), lent = side === 'lent';
  const totals = [...new Set(open.map(r => r.currency))].map(c => fmt(open.filter(r => r.currency === c).reduce((s, r) => s + r.outstanding, 0), c));
  const books = Object.entries(sharedPosition()).filter(([, v]) => lent ? v.owed : v.owe).map(([c, v]) => fmt(lent ? v.owed : v.owe, c));
  const shared = books.length ? `<button class="mrow link-row" data-act="nav" data-v="books"><span class="tx-ico sm">${icon('settle')}</span><div class="grow"><b>${eT('Shared books')}</b></div><span>${books.map(esc).join('<br>')}</span></button>` : '';
  const cur = open[0] && open[0].currency, sum = l => l.reduce((n, r) => n + r.outstanding, 0), late = open.filter(r => r.overdue), soon = open.filter(r => !r.overdue && r.due && r.daysLeft <= 30);
  const stats = open.length >= 3 && open.every(r => r.currency === cur) ? owingStats([[lent ? T('Outstanding') : T('Total owed'), fmt(sum(open), cur)], [T('Overdue'), late.length ? fmt(sum(late), cur) : '—', late.length ? 'neg' : ''], [T('Due in 30 days'), soon.length ? fmt(sum(soon), cur) : '—']]) : '';
  const find = open.length > 8 ? `<label class="search"><span class="g">${icon('search')}</span><input id="oq" type="search" placeholder="${eT('Search')}" autocomplete="off" aria-label="${eT('Search')}"></label>` : '';
  return `<div class="sec-row"><h2>${lent ? eT('Lent') : eT('Borrowed')}${totals.length ? ` <small class="muted">${totals.map(esc).join(' · ')}</small>` : ''}</h2></div>
    ${stats ? `<div class="card pad">${stats}</div>` : ''}${find}
    ${open.length || shared ? `<div class="card pad" id="owelist">${owingGroups(owingItems(open))}${shared}</div><p class="note" id="onone" hidden>${eT('No one matches')}</p>` : done.length ? '' : emptyNote(T('Nothing recorded'))}
    ${done.length ? `<details class="settled"><summary>${eT('Settled')} · ${done.length}</summary><div class="card pad">${done.map(owingRow).join('')}</div></details>` : ''}`;
}

/* ───────────────────────── one person or loan ───────────────────────── */
/* Every instalment of an EMI, with the ones paid ticked and the next one marked. Paying one records it as spending. */
/* The payments that made each instalment, oldest first, when every one of them was a whole instalment (so the k-th payment is the k-th instalment); otherwise null. */
function scheduled(r) {
  if (r.side === 'lent') return null;
  const rep = r.moves.filter(e => repays(r.a, e)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || 0) - (b.createdAt || 0)));
  return rep.every(e => owingValue(e) === r.emi.amount) ? rep : null;
}
function schedule(r) {
  const p = r.emi, rows = [], lent = r.side === 'lent', rep = scheduled(r), gap = rep ? Math.max(0, p.paid - rep.length) : 0;      // instalments paid before they were recorded here have no entry
  for (let k = 0; k < p.months; k++) { const on = addMonthsTo(p.first, k), state = k < p.paid ? 'paid' : k === p.paid ? 'next' : 'later', e = rep && state === 'paid' && k >= gap ? rep[k - gap] : null;
    const tail = `<span>${esc(fmt(p.amount, r.currency))}</span><small class="muted">${esc(state === 'paid' ? (lent ? T('Returned') : T('Paid')) : state === 'next' ? T('Next') : T('Later'))}</small>`;
    rows.push(e ? `<button class="mrow link-row sch paid mv" data-x="mv" data-v="${esc(e.id)}"><span class="grow">${k + 1}. ${esc(fullDate(on))}<br><small class="muted">${esc(T('Paid on {date}', { date: shortDate(e.date) }))} · ${esc(accountName(accountOf(e)))}</small></span>${tail}</button>`
      : `<div class="mrow sch ${state}"><span class="grow">${k + 1}. ${esc(fullDate(on))}</span>${tail}</div>`); }
  return `<details class="settled" ${r.settled ? '' : 'open'}><summary>${lent ? eT('Expected parts') : eT('Instalments')} · ${p.paid} / ${p.months}</summary><div class="card pad">${rows.join('')}</div></details>`;
}
function owingSheet(id) {
  const o = openSheet('<div id="oview"></div>'), root = $('#oview', o);
  const draw = () => {
    const r = owingReport().find(x => x.id === id); if (!r) return closeSheet();
    const lent = r.side === 'lent', note = r.a.owing.note;
    const listed = r.emi && scheduled(r) ? r.moves.filter(e => !repays(r.a, e)) : r.moves;       // the instalments already show their payments
    const history = listed.map(e => `<button class="mrow link-row mv" data-x="mv" data-v="${esc(e.id)}"><div class="grow"><b>${esc(e.desc)}</b><br><small class="muted">${esc(shortDate(e.date))} · ${esc(accountName(accountOf(e)))} · ${esc(e.type === 'income' ? T('Income') : T('Expense'))}</small></div><span class="${e.type === 'income' ? 'pos' : 'neg'}">${fmt(owingValue(e), r.currency)}</span></button>`).join('');
    root.innerHTML = `<div class="sh-head"><h2>${esc(r.name)}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <p class="note">${[lent ? T('Lent') : T('Borrowed'), groupLabel(r.group), r.a.owing.lender, r.a.openingDate && fullDate(r.a.openingDate), r.a.owing.forgiven && T('Forgiven {amt}', { amt: fmt(r.a.owing.forgiven, r.currency) }), r.a.owing.closedOn && T('Closed {date}', { date: fullDate(r.a.owing.closedOn) }), r.a.owing.closeNote, note].filter(Boolean).map(esc).join(' · ')}</p>
      ${(r.a.owing.charges || []).length ? `<p class="note">${eT('Charges')}: ${r.a.owing.charges.map(c => `${esc(c.label)} ${esc(fmt(c.amount, r.currency))}`).join(' · ')}</p>` : ''}
      <div class="loan"><div class="loan-n"><div><small>${lent ? eT('Lent') : r.emi ? eT('To repay') : eT('Borrowed')}</small><b>${fmt(r.given, r.currency)}</b></div><div><small>${lent ? eT('Returned') : eT('Repaid')}</small><b>${fmt(r.returned, r.currency)}</b></div><div><small>${eT('Outstanding')}</small><b class="${r.settled ? 'pos' : lent ? '' : 'neg'}">${fmt(r.outstanding, r.currency)}</b></div></div>
      ${r.given > 0 && r.returned > 0 ? `<div class="bar" role="progressbar" aria-valuenow="${Math.min(100, Math.round(100 * r.returned / r.given))}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.min(100, Math.round(100 * r.returned / r.given))}%;background:var(--brand)"></i></div><p class="note">${esc(Tn(r.payments, '{n} payment back', '{n} payments back'))}</p>` : ''}
      ${(w_ => !lent && w_.principal ? `<p class="note">${esc(T('Loan amount {a}', { a: fmt(w_.principal, r.currency) }))} · ${esc(T('Interest and charges {a}', { a: fmt(Math.max(0, r.given - w_.principal), r.currency) }))}${w_.rate ? ' · ' + esc(T('{n}% a year', { n: w_.rate })) : ''}</p>` : w_.rate ? `<p class="note">${esc(T('{n}% a year', { n: w_.rate }))}</p>` : '')(r.a.owing)}
      ${(as => as.length ? `<p class="note">${esc(T('Taken for {name}', { name: as.map(x => x.name).join(', ') }))}</p>` : '')(assetList().filter(x => x.loanId === id))}
      ${r.emi ? `<p class="note">${lent ? eT('{amt} a part · {a} of {b} back', { amt: fmt(r.emi.amount, r.currency), a: r.emi.paid, b: r.emi.months }) : eT('{amt} a month · {a} of {b} paid', { amt: fmt(r.emi.amount, r.currency), a: r.emi.paid, b: r.emi.months })}</p>` : ''}${r.due ? `<p class="note ${r.overdue ? 'neg' : ''}">${esc(dueText(r))}</p>` : ''}</div>
      ${r.emi ? schedule(r) : ''}
      ${(r.a.receipts || []).length ? `<div class="lbl">${eT('Proof')}</div><div class="rcpts">${r.a.receipts.map(x => `<div class="rc"><button class="rc-th" data-x="rview" data-v="${esc(x.id)}" data-rid="${esc(x.id)}" data-rtype="${esc(x.type)}" aria-label="${eT('View {name}', { name: x.name })}">${x.type === 'application/pdf' ? icon('file') + '<small>' + eT('PDF') + '</small>' : ''}</button></div>`).join('')}</div>` : ''}
      ${history ? `<div class="lbl">${r.emi && scheduled(r) ? eT('Money received') : eT('Payments')}</div><div class="card pad">${history}</div>` : ''}
      <div class="btns act">${r.settled || r.outstanding <= 0 ? `<button class="cta" data-x="send" data-v="closure">${icon('file')} ${eT('Send closure statement')}</button>` : `<button class="cta" data-x="back">${r.emi && !lent ? eT('Pay instalment') : eT('Record repayment')}</button>${lent ? `<button class="btn" data-x="send" data-v="reminder">${icon('bell')} ${eT('Remind')}</button>` : ''}`}<button class="btn" data-x="menu" aria-label="${eT('More')}" aria-haspopup="dialog">${icon('more')}</button></div>`;
    fitAmounts(); hydrateReceipts(root);
  };
  draw();
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x;
    if (x === 'close') closeSheet();
    else if (x === 'rview') { const rc = ((accountById(id) || {}).receipts || []).find(z => z.id === t.dataset.v); rc && viewReceipt(rc); }
    else if (x === 'back' || x === 'more') owingMove(id, x);
    else if (x === 'mv') owingMove(id, null, t.dataset.v);
    else if (x === 'menu') owingMenu(id);
    else if (x === 'edit') owingForm(id);
    else if (x === 'del') deleteOwing(id);
    else if (x === 'link') owingLink(id);
    else if (x === 'forgive') forgiveRest(id);
    else if (x === 'send') sendSheet(id, t.dataset.v);
  });
}
/* Writes off what is still outstanding: it counts as returned, with nothing moving in your accounts. */
async function forgiveRest(id) {
  const r = owingReport().find(x => x.id === id); if (!r || r.side !== 'lent' || r.outstanding <= 0) return;
  if (!(await askConfirm({ title: T('Forgive the rest?'), message: T('{amt} still outstanding from {name} is written off. Nothing changes in your accounts.', { amt: fmt(r.outstanding, r.currency), name: r.name }), ok: T('Forgive') }))) return;
  const before = { ...r.a }, w = r.a.owing;
  put('accounts', { ...r.a, owing: { ...w, before: w.before + r.outstanding, forgiven: (w.forgiven || 0) + r.outstanding } });
  owingSheet(id); toast(T('Forgiven'), () => { put('accounts', before); if ($('#oview')) owingSheet(id); });
}
/* Entries the app made for this person go with them; ones you linked were already yours and stay, no longer linked. */
async function deleteOwing(id) {
  const a = accountById(id), moves = owingMoves().get(id) || []; if (!a) return;
  const made = moves.filter(e => !e.owe.linked), linked = moves.filter(e => e.owe.linked);
  const message = [made.length && Tn(made.length, 'This also removes its {n} entry from your income and spending, so account balances change back.', 'This also removes its {n} entries from your income and spending, so account balances change back.'),
    linked.length && T('Linked entries stay in your income and spending.'), !moves.length && T('No account balance changes.')].filter(Boolean).join(' ');
  if (!(await askConfirm({ title: T('Delete “{name}”?', { name: a.name }), message, ok: T('Delete'), danger: true }))) return;
  const before = [{ ...a }, ...moves.map(e => ({ ...e }))];
  batchPuts(() => { made.forEach(e => del('entries', e.id)); linked.forEach(e => put('entries', withoutLink(e, 'owe'))); del('accounts', id); });
  closeSheet(); toast(T('Deleted'), () => { batchPuts(() => { put('accounts', before[0]); before.slice(1).forEach(e => put('entries', e)); }); toast(T('Restored')); });
}
/* Before a new entry is made for money lent, borrowed or repaid, look for one already recorded (from a statement, say) with the same amount,
   in the same direction, near that date; the person can link it instead, so the money is not counted twice. Resolves to an entry id,
   'new' to add one, or null to go back. */
function sameMoney({ amount, income, cur, date }) {
  const day = d => Date.parse(d + 'T00:00:00Z') / 864e5, near = e => Math.abs(day(e.date) - day(date));
  return bookEntries(PERSONAL_ID).filter(e => e.type === (income ? 'income' : 'expense') && e.amount === amount && entryCur(e) === cur && !e.repeat && !owingOf(e) && !assetOf(e) && !subOf(e) && near(e) <= 7)
    .sort((a, b) => near(a) - near(b)).slice(0, 8);
}
async function askExisting(found) {
  const rows = [...found.map(e => ({ v: e.id, g: icon(e.type === 'income' ? 'trend' : 'trenddown'), label: e.desc, sub: [fullDate(e.date), accountName(accountOf(e)), fmt(e.amount, entryCur(e))].join(' · ') })),
    { v: 'new', g: icon('plus'), label: T('No, add it as new'), sub: T('Nothing is linked') }];
  return pickOption({ title: T('Already in your transactions?'), rows });
}
const withoutLink = (e, key) => { const { [key]: _, ...rest } = e; return rest; };

/* Ties entries recorded earlier (from a statement, say) to this person or loan, so nothing is counted twice. */
function owingLink(id) {
  const r = owingReport().find(x => x.id === id); if (!r) return;
  const cur = r.currency, lent = r.side === 'lent', o = openSheet('<div id="olink"></div>'), root = $('#olink', o);
  let q = '', asking = null; const sel = new Set();                // asking: an entry in another currency waiting for its value; sel: the ticked ones
  const words = r.name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3 && w !== 'loan');
  /* likely ones first: the instalment amount, or the name on the entry */
  const likely = e => (r.emi && entryCur(e) === cur && e.amount === r.emi.amount ? 2 : 0) + (words.some(w => entryText(e).toLowerCase().includes(w)) ? 1 : 0);
  const found = () => bookEntries(PERSONAL_ID).filter(e => (e.type === 'expense' || e.type === 'income') && !e.repeat && !owingOf(e) && !assetOf(e) && !subOf(e)
    && (!q || (entryText(e) + ' ' + toInput(e.amount, entryCur(e)) + ' ' + e.date).toLowerCase().includes(q))).map(e => [likely(e), e]).sort((x, y) => y[0] - x[0]).map(x => x[1]);
  const counts = e => repays(r.a, e) ? T('Counts as repaid') : lent ? T('Adds to what you lent') : T('Adds to what you borrowed');
  const list = () => {
    const all = found(), same = all.filter(e => entryCur(e) === cur);
    $('#ofound', root).innerHTML = (all.length ? `<div class="card pad">${all.slice(0, 30).map(e => `<button class="mrow link-row mv" data-x="pick" data-v="${esc(e.id)}" ${entryCur(e) === cur ? `aria-pressed="${sel.has(e.id)}"` : ''}>${entryCur(e) === cur ? tickBox(sel.has(e.id)) : ''}<div class="grow"><b>${esc(e.desc)}</b><br><small class="muted">${esc([fullDate(e.date), accountName(accountOf(e))].join(' · '))}</small><br><small class="muted">${esc(counts(e))}</small></div><span class="${e.type === 'income' ? 'pos' : 'neg'}">${fmt(e.amount, entryCur(e))}</span></button>${asking === e.id ? `<div class="addrow worthrow"><input id="ov" inputmode="decimal" autocomplete="off" placeholder="${eT('Amount')} (${esc(cur)})" aria-label="${eT('Amount')} (${esc(cur)})"><button class="btn" data-x="value" data-v="${esc(e.id)}">${eT('Link')}</button></div>` : ''}`).join('')}</div>` : `<p class="note">${eT('No match')}</p>`)
      + (same.length ? tickedBtn(sel.size) : '');
  };
  root.innerHTML = `<div class="sh-head"><h2>${eT('Link recorded entries')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <p class="note">${esc(r.name)} · ${eT('Outstanding')} ${esc(fmt(r.outstanding, cur))}</p><input id="oq" class="desc" placeholder="${eT('Search description, amount or date')}" autocomplete="off" autocapitalize="off"><div id="ofound"></div>`;
  const back = () => { closeSheet(); owingSheet(id); };
  /* `values`: what each counts for in the person's currency, when the entry is in another one */
  const link = (entries, value) => {
    const now_ = owingReport().find(x => x.id === id), counted = e => value || e.amount;
    const net = entries.reduce((s, e) => s + (repays(r.a, e) ? counted(e) : -counted(e)), 0);
    if (net > 0 && net > now_.outstanding) return toast(T('That is more than what is outstanding'));
    const before = entries.map(e => ({ ...e }));
    batchPuts(() => entries.forEach(e => put('entries', { ...e, owe: { id, linked: true, ...(value ? { value } : {}) } })));
    back(); toast(Tn(entries.length, '{n} entry linked', '{n} entries linked'), () => { batchPuts(() => before.forEach(e => put('entries', e))); if ($('#oview')) owingSheet(id); });
  };
  list();
  const linkValue = v => { const n = parseMoney($('#ov', root).value, cur); if (n <= 0) { toast(T('Enter an amount')); return $('#ov', root).focus(); } link([S.doc.entries[v]], n); };
  root.addEventListener('input', e => { if (e.target.id === 'oq') { q = e.target.value.trim().toLowerCase(); asking = null; list(); } });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'ov') { e.preventDefault(); linkValue(asking); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x, v = t.dataset.v;
    if (x === 'close') back();
    else if (x === 'pick') { const entry = S.doc.entries[v]; if (entryCur(entry) === cur) { sel.has(v) ? sel.delete(v) : sel.add(v); list(); } else { asking = v; list(); const i = $('#ov', root); i && i.focus(); } }
    else if (x === 'value') linkValue(v);
    else if (x === 'linkticked') { if (sel.size) link([...sel].map(i => S.doc.entries[i]).filter(Boolean)); }
  });
}

const payerChips = (list, on, none) => list.map(a => `<button class="pc ${a.id === on ? 'on' : ''}" data-x="acc" data-v="${esc(a.id)}">${typeIcon(a.type)} <span class="pn">${esc(accountLabel(a))}</span></button>`).join('')
  + (none ? `<button class="pc ${on ? '' : 'on'}" data-x="acc" data-v="">${eT('Don’t add an entry')}</button>` : '');
const inViewFirst = (list, cur) => list.slice().sort((a, b) => (b.currency === cur) - (a.currency === cur));
const keepChosenInSight = root => { const row = $('#accs', root), on = row && row.querySelector('.on'); if (on) row.scrollLeft = Math.max(0, on.offsetLeft - row.offsetLeft - 8); };

/* Adding a person or loan, or editing one. */
function owingForm(id, side = 'lent', group0) {
  const ex = id && accountById(id), w = ex && ex.owing, fresh = !ex, untouched0 = !!ex && !owingMoves().has(ex.id);
  const cur0 = ex ? ex.currency : viewCurrency(), show = (v, c = cur0) => v ? toInput(v, c) : '';
  const ofPeople = g => g === 'friends' || g === 'family';          // a lend or loan to a friend or family member is to someone in Friends & family
  const base0 = ex && ofPeople(w.group) ? personName(ex.name) : ex ? ex.name : '', what0 = ex && ofPeople(w.group) ? (ex.name.match(/\(([^)]*)\)\s*$/) || [])[1] || '' : '';
  const person0 = ex && ofPeople(w.group) ? ((w.person && person(w.person) && !person(w.person).deleted ? w.person : '') || (contacts().find(p => nameKey(p.name) === nameKey(base0)) || {}).id || '') : '';
  const F = ex
    ? { side: w.side, group: w.group === 'emi' ? 'loan' : w.group, instal: !!w.emi, name: base0, person: person0, what: what0, newPerson: false, accId: '', currency: ex.currency, date: ex.openingDate, due: w.due, note: w.note || '', amount: show(w.amount), before: show(w.before),
        lender: w.lender || '', plan: w.side === 'lent' ? (w.emi ? 'parts' : w.due ? 'one' : 'whenever') : 'one', each: w.emi && w.side === 'lent' ? show(w.emi.amount) : '', chg1: '', chg2: '', chg3: '', emiAmt: w.emi ? show(w.emi.amount) : '', principal: w.principal ? show(w.principal) : '', rate: w.rate ? String(w.rate) : '', months: w.emi ? String(w.emi.months) : '', first: w.emi ? w.emi.first : '', paid: w.emi && w.before ? String(Math.round(w.before / w.emi.amount)) : '', received: '' }
    : { side, group: group0 || 'friends', instal: group0 === 'loan', name: '', person: '', what: '', newPerson: !contacts().length, accId: mainAccount(cur0).id, currency: cur0, date: isoDay(Date.now()), due: '', note: '', amount: '', before: '', lender: '', plan: 'one', each: '', chg1: '', chg2: '', chg3: '', emiAmt: '', principal: '', rate: '', months: '', first: addMonthsTo(isoDay(Date.now()), 1), paid: '', received: '' };
  const o = openSheet('<div id="oform"></div>'), root = $('#oform', o);
  const R = { receipts: ex && ex.receipts ? ex.receipts.map(r => ({ ...r })) : [], fresh: [] };       // proof of the loan: papers and photos
  let saved = false; sheetCleanup = () => { if (!saved) R.fresh.forEach(id => rcDB.del(id).catch(() => {})); };
  const lent_ = () => F.side === 'lent';
  const isEmi = () => F.side === 'borrowed' && (ex ? !!w.emi : F.group === 'loan' && F.instal);
  const parts = () => F.side === 'lent' && F.plan === 'parts';
  const byPerson = () => ofPeople(F.group);
  /* what a plan of parts comes to: how many, and when the last one is expected */
  const partsHint = () => {
    const el = $('#o-parts', root); if (!el) return;
    const each = parseMoney(F.each, currency()), rep = ex && owingReport().find(x => x.id === ex.id), total = ex && !untouched0 ? (rep ? rep.given : 0) : parseMoney(F.amount, currency());
    el.textContent = each > 0 && total > 0 ? (n => T('{n} parts · the last on {date}', { n, date: fullDate(addMonthsTo(F.first || isoDay(Date.now()), n - 1)) }))(Math.max(1, Math.ceil(total / each))) : '';
  };
  const account = () => F.accId ? accountList().find(a => a.id === F.accId) : null;
  const currency = () => (account() || {}).currency || F.currency;
  const emiTotal = () => parseMoney(F.emiAmt, currency()) * (parseInt(F.months, 10) || 0);
  const field = (key, label, extra = '') => `<label class="field"><span>${label}</span><input id="o-${key}" value="${esc(F[key])}" ${extra}></label>`;
  const money_ = (key, label, hint = '0') => field(key, label, `inputmode="decimal" autocomplete="off" placeholder="${esc(hint)}"`);
  const C = { closed: !!(w && w.closedOn), on: w && w.closedOn || '', why: w && w.closeNote || '' };
  const pull = () => { root.querySelectorAll('input[id^="o-"]').forEach(i => { F[i.id.slice(2)] = i.value; }); closePull(root, C, 'oc'); };
  const totalHint = () => { const el = $('#o-total', root); if (el) el.textContent = emiTotal() > 0 ? T('{amt} to repay in all', { amt: fmt(emiTotal(), currency()) }) : ''; };
  /* Who it is with: one of the people in Friends & family (or a new one), and what for. */
  const personField = lent => {
    const p = F.person && person(F.person), label = lent ? eT('Who did you lend to?') : eT('Who did you borrow from?');
    const what = field('what', eT('What for?'), `maxlength="30" autocomplete="off" placeholder="${eT('Optional')}"`);
    if (F.newPerson) return field('name', label, 'maxlength="40" autocomplete="off"') + (contacts().length ? `<button class="link" data-x="choose">${eT('Choose from my people')}</button>` : '') + what;
    const shown = p ? p.name : F.name;
    return `<div class="lbl">${label}</div><button class="pick" data-x="person"><span class="g">${p ? avatar(p.id, 'xs') : icon('user')}</span><span class="grow"><b>${esc(shown || T('Choose a person'))}</b>${p ? `<small>${esc(groupLabel(groupOf(p)))}</small>` : shown ? `<small>${eT('Not in Friends & family yet')}</small>` : ''}</span><span class="ch" aria-hidden="true">▾</span></button>${what}`;
  };
  function draw() {
    const lent = F.side === 'lent', emi = isEmi(), cur = currency(), groups = OWE_GROUPS[F.side].filter(g => g !== 'emi');
    const amounts = emi
      ? `<div class="row2">${money_('emiAmt', eT('Monthly amount'))}${field('months', eT('Number of months'), 'inputmode="numeric" autocomplete="off" placeholder="12"')}</div><p class="hint" id="o-total" aria-live="polite"></p>
         <div class="row2">${money_('principal', eT('Loan amount'), T('Optional'))}${field('rate', eT('Interest % a year'), `inputmode="decimal" autocomplete="off" placeholder="${eT('Optional')}"`)}</div>
         ${field('first', eT('First payment date'), 'type="date"')}
         ${fresh && F.accId ? money_('received', eT('Amount received'), emiTotal() > 0 ? toInput(emiTotal(), cur) : '0') : ''}
         ${(fresh && !F.accId) || untouched0 ? field('paid', eT('Instalments already paid'), 'inputmode="numeric" autocomplete="off" placeholder="0"') : ''}`
      : `${fresh || untouched0 ? money_('amount', `${eT('Amount')} (${esc(cur)})`) : ''}${fresh && !F.accId ? `<p class="note">${eT('Leave the amount empty to link recorded entries next.')}</p>` : ''}${(fresh && !F.accId) || untouched0 ? money_('before', lent ? eT('Already returned') : eT('Already repaid')) : ''}`;
    root.innerHTML = `<div class="sh-head"><h2>${fresh ? (lent ? eT('Add money lent') : eT('Add money borrowed')) : eT('Edit')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <div class="pcs" id="o-groups">${groups.map(g => `<button class="pc ${F.group === g ? 'on' : ''}" data-x="group" data-v="${g}" aria-pressed="${F.group === g}">${esc(groupLabel(g))}</button>`).join('')}</div>
      ${fresh && !lent && F.group === 'loan' ? `<div class="lbl">${eT('How is it repaid?')}</div><div class="pcs" id="o-instal">${[[0, eT('Repay as you like')], [1, eT('Monthly instalments')]].map(([v, l]) => `<button class="pc ${!!F.instal === !!v ? 'on' : ''}" data-x="instal" data-v="${v}" aria-pressed="${!!F.instal === !!v}">${l}</button>`).join('')}</div>` : ''}
      ${byPerson() ? personField(lent) : field('name', lent ? eT('Who did you lend to?') : emi || F.group === 'loan' ? eT('Loan name') : eT('Who did you borrow from?'), 'maxlength="40" autocomplete="off"')}
      ${!lent && (emi || F.group === 'loan') ? field('lender', eT('Lender or provider'), `maxlength="60" autocomplete="off" placeholder="${eT('Bank or finance company')}"`) : ''}
      ${fresh ? `<div class="lbl">${lent ? eT('Paid from') : eT('Received in')}</div><div class="pcs scroll" id="accs">${payerChips(inViewFirst(openAccounts(F.accId), cur0), F.accId, true)}</div>${F.accId ? `<p class="note">${lent ? eT('It is added to your spending.') : eT('It is added to your income.')}</p>` : ''}` : ''}
      ${fresh && !F.accId ? `<div class="field"><span>${eT('Currency')}</span><button class="curbtn" data-x="cur"><b>${esc(curTitle(F.currency))}</b><small>${esc(curName(F.currency))}</small>${icon('next')}</button></div>` : ''}
      ${amounts}
      ${fresh && !lent && F.accId && (emi || F.group === 'loan') ? `<div class="lbl">${eT('Charges paid now')} <small>${eT('optional')}</small></div><div class="row2">${money_('chg1', eT('Processing fee'))}${money_('chg2', eT('Documentation fee'))}</div>${money_('chg3', eT('Other charges'))}<p class="note">${eT('Each one is added to your spending as a bank charge.')}</p>` : ''}
      ${!lent && (emi || F.group === 'loan') ? `<div class="lbl">${eT('Proof')} <small>${eT('optional')}</small></div><button class="pick" data-x="proof"><span class="g">${icon('clip')}</span><span class="grow"><b>${R.receipts.length ? Tn(R.receipts.length, '{n} file attached', '{n} files attached') : eT('Add a photo or PDF')}</b></span><span class="ch" aria-hidden="true">▾</span></button>` : ''}
      ${lent ? `<div class="lbl">${eT('How will it come back?')}</div><div class="pcs" id="o-plan">${[['one', eT('One time')], ['parts', eT('In parts')], ['whenever', eT('Whenever')]].map(([v, l]) => `<button class="pc ${F.plan === v ? 'on' : ''}" data-x="plan" data-v="${v}" aria-pressed="${F.plan === v}">${l}</button>`).join('')}</div>` : ''}
      ${parts() ? `<div class="row2">${money_('each', eT('Each part'))}${field('first', eT('First part on'), 'type="date"')}</div><p class="hint" id="o-parts" aria-live="polite"></p><p class="note">${eT('It is only a plan: record whatever really comes back, whenever it comes.')}</p>${field('date', eT('Lent on'), 'type="date"')}`
        : emi ? field('date', eT('Borrowed on'), 'type="date" data-required') : `<div class="row2">${field('date', lent ? eT('Lent on') : eT('Borrowed on'), 'type="date" data-required')}${lent && F.plan !== 'one' ? '' : field('due', eT('Due date'), 'type="date"')}</div>`}
      ${field('note', eT('Note'), `maxlength="300" placeholder="${eT('Optional')}"`)}
      ${ex ? closeFields(C, 'oc') : ''}
      <button class="cta" data-x="save">${eT('Save')}</button>`;
    totalHint(); partsHint(); keepChosenInSight(root);
  }
  if (ex) closeWatch(root, C, 'oc', () => { pull(); draw(); });
  let saving = false;
  async function save() {
    if (saving) return; saving = true; try { await save_(); } finally { saving = false; }
  }
  async function save_() {
    const cur = currency(), acc = fresh ? account() : null, lent = F.side === 'lent', emi = isEmi();
    const say = (msg, key) => { toast(msg); const i = key && $('#o-' + key, root); if (i) i.focus(); };
    let base = F.name.trim(), pid = '', newContact = false;
    if (byPerson()) {
      const pp = F.person && person(F.person);
      if (pp && !pp.deleted) { base = pp.name; pid = pp.id; }
      else if (F.newPerson || base) { if (!base) return say(T('Enter a name'), 'name'); const hit = contacts().find(p => nameKey(p.name) === nameKey(base)); if (hit) { base = hit.name; pid = hit.id; } else if (F.newPerson) { pid = uid(); newContact = true; } }
      else return say(T('Choose a person'));
    }
    const what = byPerson() ? F.what.trim().replace(/[()]/g, '') : '', name = what ? `${base} (${what})` : base;
    if (!name) return say(T('Enter a name'), 'name');
    const date = F.date || isoDay(Date.now()), changes = fresh || untouched0;
    /* given and repaid without an entry */
    let plan = null, untracked = ex ? w.amount : 0, before = ex ? w.before : 0, moved = 0;
    if (emi) {
      const amount = parseMoney(F.emiAmt, cur), months = parseInt(F.months, 10);
      if (amount <= 0) return say(T('Enter an amount'), 'emiAmt');
      if (!(months >= 1 && months <= 600)) return say(T('Enter the number of months'), 'months');
      plan = { amount, months, first: F.first || addMonthsTo(date, 1) };
      const total = amount * months;
      if (changes) {
        const paid = acc ? 0 : parseInt(F.paid, 10) || 0;
        if (paid < 0 || paid > months) return say(T('Instalments paid cannot be more than the number of months'), 'paid');
        moved = acc ? (F.received.trim() ? parseMoney(F.received, cur) : total) : 0;
        if (acc && (moved <= 0 || moved > total)) return say(T('The amount received cannot be more than what you repay'), 'received');
        before = paid * amount; untracked = total - moved;      // the charges, when the money arrives now
      } else {                                               // a changed plan changes what is still to be paid
        untracked = w.amount + total - w.emi.amount * w.emi.months;
        if (untracked < 0) return say(T('The amount received cannot be more than what you repay'), 'months');
      }
    } else if (changes) {
      const amount = parseMoney(F.amount, cur), later = !acc && !F.amount.trim();     // to be filled by linking entries
      if (amount <= 0 && !later) return say(T('Enter an amount'), 'amount');
      before = acc ? 0 : parseMoney(F.before, cur);
      if (before < 0 || before > amount) return say(T('That is more than the amount'), 'before');
      moved = acc ? amount : 0; untracked = amount - moved;
    }
    if (lent && parts()) {
      const each = parseMoney(F.each, cur), rep = ex && owingReport().find(x => x.id === ex.id), total = changes ? parseMoney(F.amount, cur) : rep ? rep.given : 0;
      if (each <= 0) return say(T('Enter an amount'), 'each');
      if (changes && total <= 0) return say(T('Enter an amount'), 'amount');
      plan = { amount: each, months: Math.max(1, Math.ceil(total / each)), first: F.first || addMonthsTo(date, 1) };
    }
    const item = { id: ex ? ex.id : uid(), name, type: 'bank', currency: cur, opening: 0, openingDate: date, createdAt: ex ? ex.createdAt : now(),
      owing: { side: F.side, group: F.group, due: emi || (lent && F.plan !== 'one') ? '' : F.due, amount: untracked, before, note: F.note.trim(), ...(plan ? { emi: plan } : {}),
        ...(!lent && F.lender.trim() ? { lender: F.lender.trim() } : {}), ...(!lent && (emi || F.group === 'loan') && parseMoney(F.principal, cur) > 0 ? { principal: parseMoney(F.principal, cur) } : {}), ...(!lent && (emi || F.group === 'loan') && toNumber(F.rate) > 0 ? { rate: toNumber(F.rate) } : {}), ...(pid ? { person: pid } : {}), ...(ex && w.charges ? { charges: w.charges } : {}), ...(ex && w.forgiven ? { forgiven: w.forgiven } : {}), ...(ex && C.closed ? { closedOn: C.on || isoDay(Date.now()), ...(C.why.trim() ? { closeNote: C.why.trim() } : {}) } : {}) },
      ...(R.receipts.length ? { receipts: R.receipts } : {}) };
    const charges = fresh && !lent && acc && (emi || F.group === 'loan') ? [[F.chg1, T('Processing fee')], [F.chg2, T('Documentation fee')], [F.chg3, T('Other charges')]].map(([v, l]) => [parseMoney(v, cur), l]).filter(([n]) => n > 0) : [];
    if (charges.length) item.owing.charges = charges.map(([amount, label]) => ({ label, amount }));
    let same = null;                                      // an entry that is already there for this money
    if (acc && moved) { const found = sameMoney({ amount: moved, income: !lent, cur, date }); if (found.length) { const pick = await askExisting(found); if (pick === null) return; same = pick === 'new' ? null : S.doc.entries[pick]; } }
    batchPuts(() => {
      if (newContact) put('people', { id: pid, name: base, group: F.group, createdAt: now() });
      put('accounts', item);
      if (same) put('entries', { ...same, owe: { id: item.id, linked: true } });
      else if (acc && moved) put('entries', owingEntry({ item: item.id, account: storeAccount(acc).id, income: !lent, amount: moved, desc: T(lent ? 'Lent to {who}' : 'Borrowed from {who}', { who: name }), date }));
      for (const [amount, label] of charges) put('entries', { id: uid(), bookId: PERSONAL_ID, type: 'expense', desc: label + ' · ' + name, accountId: storeAccount(acc).id, amount, paidBy: me().id, split: { [me().id]: amount }, method: 'equal', date, cat: '💳', note: '', createdAt: now() });
    });
    saved = true; closeSheet(); toast(T('Saved'));
    if (ex) owingSheet(ex.id); else if (!acc && !item.owing.amount && !plan) owingLink(item.id);
  }
  root.addEventListener('input', e => { if (['o-each', 'o-first', 'o-amount'].includes(e.target.id)) { pull(); partsHint(); }
    if (e.target.id === 'o-emiAmt' || e.target.id === 'o-months') { pull(); totalHint(); const r = $('#o-received', root); if (r && emiTotal() > 0) r.placeholder = toInput(emiTotal(), currency()); } });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); pull(); save(); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x, v = t.dataset.v; pull();
    if (x === 'close') { closeSheet(); if (ex) owingSheet(ex.id); }
    else if (x === 'group') { F.group = v; if (v !== 'loan') F.instal = false; draw(); }
    else if (x === 'instal') { F.instal = v === '1'; draw(); }
    else if (x === 'plan') { F.plan = v; if (v === 'parts' && !F.first) F.first = addMonthsTo(isoDay(Date.now()), 1); draw(); }
    else if (x === 'acc') { F.accId = v; draw(); }
    else if (x === 'cur') pickCurrency(F.currency).then(c => { if (c) { F.currency = c; draw(); } });
    else if (x === 'proof') receiptsSheet(R, draw);
    else if (x === 'choose') { F.newPerson = false; draw(); }
    else if (x === 'person') {
      const used = p => personOwing(p.id).length > 0;
      pickOption({ title: lent_() ? T('Who did you lend to?') : T('Who did you borrow from?'), rows: [{ v: '__new', g: icon('plus'), label: T('Add a new person') }, ...contacts().slice().sort((a, b) => used(b) - used(a) || a.name.localeCompare(b.name)).map(p => ({ v: p.id, g: avatar(p.id, 'xs'), label: p.name, sub: groupLabel(groupOf(p)), on: p.id === F.person }))] }).then(id => {
        if (!id) return;
        if (id === '__new') { F.newPerson = true; F.person = ''; F.name = ''; draw(); setTimeout(() => { const i = $('#o-name', root); i && i.focus(); }, 40); }
        else { F.person = id; F.newPerson = false; F.group = groupOf(person(id)); draw(); }
      });
    }
    else if (x === 'save') save();
  });
  draw();
  if (!ex) setTimeout(() => { const i = $('#o-name', root); i && i.focus(); }, 60);
}

/* The entry for money that changed hands. `value` is kept only when the account is in another currency. */
const owingEntry = ({ item, account, income, amount, value, desc, date, id, createdAt, note = '' }) => ({ id: id || uid(), bookId: PERSONAL_ID, type: income ? 'income' : 'expense', desc, accountId: account, amount,
  paidBy: me().id, split: income ? {} : { [me().id]: amount }, method: 'equal', date, cat: '💸', note, createdAt: createdAt || now(), owe: { id: item, ...(value ? { value } : {}) } });

/* A repayment, or more money lent or borrowed. Also edits one already recorded. */
function owingMove(itemId, kind, entryId) {
  const item = accountById(itemId); if (!item || !item.owing) return;
  const r = owingReport().find(x => x.id === itemId), lent = r.side === 'lent', ex = entryId && S.doc.entries[entryId];
  if (ex) kind = repays(item, ex) ? 'back' : 'more';
  const into = lent === (kind === 'back');                    // true when the money arrives in one of your accounts
  const cur = item.currency, oldItem = ex ? owingValue(ex) : 0;
  let accId = ex ? accountOf(ex).id : '';
  const choices = () => inViewFirst(openAccounts(accId), cur);
  /* Suggested: the account this person or loan last used, else the one last used for an entry, else the first in this currency. */
  const suggested = () => {
    let last = null; try { last = localStorage.getItem('sb.acc'); } catch {}
    const wanted = [...r.moves.map(e => accountOf(e).id), choices().some(a => a.id === last && a.currency === cur) ? last : null];
    return wanted.find(id => choices().some(a => a.id === id)) || (choices().find(a => a.currency === cur) || choices()[0]).id;
  };
  if (!ex) accId = suggested();
  const account = () => accountList().find(a => a.id === accId) || mainAccount(cur);
  const usual = kind === 'back' && r.emi ? Math.min(r.emi.amount, r.outstanding) : kind === 'back' ? r.outstanding : 0;
  const F = { amount: ex ? toInput(oldItem, cur) : usual > 0 ? toInput(usual, cur) : '', other: ex && account().currency !== cur ? toInput(ex.amount, account().currency) : '', date: ex ? ex.date : isoDay(Date.now()) };
  const title = ex ? T('Edit payment') : kind === 'back' ? (r.emi && !lent ? T('Pay instalment') : T('Record repayment')) : lent ? T('Lend more') : T('Borrow more');
  const o = openSheet('<div id="omove"></div>'), root = $('#omove', o);
  const pull = () => { const g = s => $(s, root); if (g('#m-amount')) F.amount = g('#m-amount').value; if (g('#m-other')) F.other = g('#m-other').value; if (g('#m-date')) F.date = g('#m-date').value || F.date; };
  function draw() {
    const acc = account(), abroad = acc.currency !== cur;
    root.innerHTML = `<div class="sh-head"><h2>${esc(title)}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <p class="note">${esc(r.name)} · ${eT('Outstanding')} ${esc(fmt(r.outstanding, cur))}</p>
      ${ex ? '' : `<button class="link already" data-x="link">${eT('Already recorded? Choose it')}</button>`}
      <label class="field"><span>${eT('Amount')} (${esc(cur)})</span><input id="m-amount" inputmode="decimal" autocomplete="off" value="${esc(F.amount)}" placeholder="0"></label>
      ${kind === 'back' && !ex && r.outstanding > 0 ? `<div class="pcs" id="m-quick"><button class="pc" data-x="fill" data-v="${r.outstanding}">${eT('Full')} ${esc(fmt(r.outstanding, cur))}</button><button class="pc" data-x="fill" data-v="${Math.round(r.outstanding / 2)}">${eT('Half')} ${esc(fmt(Math.round(r.outstanding / 2), cur))}</button></div>` : ''}
      <div class="lbl">${into ? eT('Received in') : eT('Paid from')}</div><div class="pcs scroll" id="accs">${payerChips(choices(), accId, false)}</div>
      <p class="note">${into ? eT('It is added to your income.') : eT('It is added to your spending.')}</p>
      ${abroad ? `<label class="field"><span>${into ? eT('Amount received') : eT('Amount paid')} (${esc(acc.currency)})</span><input id="m-other" inputmode="decimal" autocomplete="off" value="${esc(F.other)}" placeholder="0"></label>` : ''}
      <label class="field"><span>${eT('Date')}</span><input id="m-date" type="date" data-required value="${esc(F.date)}"></label>
      <div class="btns"><button class="cta" data-x="save">${eT('Save')}</button>${ex ? `<button class="btn danger" data-x="del" aria-label="${eT('Delete')}">${icon('trash')}</button>` : ''}</div>
      ${ex ? `<div class="btns two"><button class="btn" data-x="unlink">${eT('Unlink')}</button></div>` : ''}`;
    keepChosenInSight(root);
  }
  const back = () => { closeSheet(); owingSheet(itemId); };
  let saving = false;
  async function save() {
    if (saving) return; saving = true; try { await save_(); } finally { saving = false; }
  }
  async function save_() {
    const acc = account(), abroad = acc.currency !== cur, value = parseMoney(F.amount, cur), amount = abroad ? parseMoney(F.other, acc.currency) : value;
    if (value <= 0) { toast(T('Enter an amount')); return $('#m-amount', root).focus(); }
    if (amount <= 0) { toast(T('Enter an amount')); return $('#m-other', root).focus(); }
    if (kind === 'back' && value > r.outstanding + oldItem) return toast(T('That is more than what is outstanding'));
    const desc = ex ? ex.desc : T(kind === 'back' ? (r.emi ? 'EMI · {who}' : lent ? 'Returned by {who}' : 'Repaid {who}') : lent ? 'Lent to {who}' : 'Borrowed from {who}', { who: r.name });
    let same = null;
    if (!ex) { const found = sameMoney({ amount, income: into, cur: acc.currency, date: F.date }); if (found.length) { const pick = await askExisting(found); if (pick === null) return; same = pick === 'new' ? null : S.doc.entries[pick]; } }
    if (same) { put('entries', { ...same, owe: { id: itemId, linked: true, ...(abroad ? { value } : {}) } }); buzz(); back(); toast(T('Saved')); return; }
    batchPuts(() => {
      const entry = owingEntry({ item: itemId, account: storeAccount(acc).id, income: into, amount, value: abroad ? value : 0, desc, date: F.date, id: ex && ex.id, createdAt: ex && ex.createdAt, note: ex ? ex.note : '' });
      if (ex && ex.owe.linked) entry.owe.linked = true;
      put('entries', { ...(ex && ex.receipts ? { receipts: ex.receipts } : {}), ...entry });
    });
    buzz(); back(); toast(T('Saved'));
  }
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); pull(); save(); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x; pull();
    if (x === 'close') back();
    else if (x === 'acc') { accId = t.dataset.v; F.other = ''; draw(); }
    else if (x === 'fill') { F.amount = toInput(+t.dataset.v, cur); draw(); }
    else if (x === 'link') owingLink(itemId);
    else if (x === 'unlink') { const old = { ...ex }; put('entries', withoutLink(old, 'owe')); back(); toast(T('Payment unlinked'), () => { put('entries', old); if ($('#oview')) owingSheet(itemId); }); }
    else if (x === 'del') { const old = del('entries', ex.id); back(); toast(T('Entry deleted'), () => { put('entries', old); toast(T('Restored')); if ($('#oview')) owingSheet(itemId); }); }
    else if (x === 'save') save();
  });
  draw();
  if (!ex) setTimeout(() => { const i = $('#m-amount', root); i && i.focus(); }, 60);
}

/* ───────────────────────── reminders ───────────────────────── */
function owingTitle(r) {
  const who = r.name, d = r.daysLeft;
  if (r.side === 'lent') return r.overdue ? Tn(-d, '{who}’s loan overdue by {n} day', '{who}’s loan overdue by {n} days', { who }) : d === 0 ? T('{who}’s loan due today', { who }) : Tn(d, '{who}’s loan due in {n} day', '{who}’s loan due in {n} days', { who });
  return r.overdue ? Tn(-d, 'Payment to {who} overdue by {n} day', 'Payment to {who} overdue by {n} days', { who }) : d === 0 ? T('Payment to {who} due today', { who }) : Tn(d, 'Payment to {who} due in {n} day', 'Payment to {who} due in {n} days', { who });
}
