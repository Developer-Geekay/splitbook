/* SplitBook – Liabilities: everything you owe, in one place.
   Four kinds, none of them new money: loans and instalments, money borrowed from people, what is unpaid on credit cards, and your share of
   shared books. Each row opens the screen it already has. Net worth is unchanged: this only gathers what was already taken off it. */
'use strict';

/* What is unpaid on cards that are still open (a card in credit is money, and stays in the balance). */
function cardDueRows(cur, asOf) {
  const bal = accountBalances(asOf);
  return accountList().filter(a => a.currency === cur && a.type === 'card' && !isClosed(a, asOf) && bal[a.id] < 0).map(a => ({ a, amount: -bal[a.id] }));
}
const cardDues = (cur, asOf) => cardDueRows(cur, asOf).reduce((s, r) => s + r.amount, 0);

/* Per currency: loans, people, cards, shared books and the total. Only currencies that owe something are returned. */
function liabilityReport() {
  const owing = owingReport().filter(r => r.side === 'borrowed' && !r.settled), shared = sharedPosition(), out = [];
  for (const cur of currencies()) {
    const loans = owing.filter(r => r.currency === cur && (r.group === 'emi' || r.group === 'loan')), people = owing.filter(r => r.currency === cur && r.group !== 'emi' && r.group !== 'loan');
    const cards = cardDueRows(cur), book = (shared[cur] || {}).owe || 0;
    const total = loans.concat(people).reduce((s, r) => s + r.outstanding, 0) + cards.reduce((s, r) => s + r.amount, 0) + book;
    if (total > 0 || loans.length || people.length) out.push({ cur, loans, people, cards, book, total });     // one with nothing taken yet is still open, so it is listed
  }
  return out;
}

/* Overdue first, then the nearest date, then the ones with no date. */
const urgent = (x, y) => (y.overdue - x.overdue) || ((x.due || '9999') < (y.due || '9999') ? -1 : (x.due || '9999') > (y.due || '9999') ? 1 : 0);
function liabilitiesSection() {
  const rep = liabilityReport(), done = owingReport().filter(r => r.side === 'borrowed' && r.settled); if (!rep.length && !done.length) return '';
  const many = rep.length > 1, head = t => `<div class="lbl liab-h">${esc(t)}</div>`;
  const cardRow = r => `<button class="mrow link-row owe" data-act="open-account" data-id="${esc(r.a.id)}"><span class="tx-ico sm">${typeIcon('card')}</span><div class="grow"><b>${esc(accountName(r.a))}</b><br><small class="muted">${esc(typeLabel('card'))}</small></div><span class="neg">${fmt(r.amount, r.a.currency)}</span></button>`;
  const stats = c => { const open = c.loans.concat(c.people), late = open.filter(r => r.overdue), month = c.loans.reduce((n, r) => n + (r.emi ? Math.min(r.emi.amount, r.outstanding) : 0), 0);
    return open.length + c.cards.length >= 3 ? owingStats([[T('Total owed'), fmt(c.total, c.cur)], [T('Monthly EMIs'), month ? fmt(month, c.cur) : '—'], [T('Overdue'), late.length ? fmt(late.reduce((n, r) => n + r.outstanding, 0), c.cur) : '—', late.length ? 'neg' : '']]) : ''; };
  const body = c => `${many ? `<div class="sec-h">${esc(c.cur)} · ${fmt(c.total, c.cur)}</div>` : ''}${stats(c)}
    ${c.loans.length ? head(T('Loans')) + c.loans.slice().sort(urgent).map(owingRow).join('') : ''}
    ${c.people.length ? head(T('Borrowed')) + c.people.slice().sort(urgent).map(owingRow).join('') : ''}
    ${c.cards.length ? head(T('Credit card dues')) + c.cards.map(cardRow).join('') : ''}
    ${c.book ? head(T('Shared books')) + `<button class="mrow link-row" data-act="nav" data-v="books"><span class="tx-ico sm">${icon('settle')}</span><div class="grow"><b>${eT('Shared books')}</b></div><span class="neg">${fmt(c.book, c.cur)}</span></button>` : ''}`;
  const settled = done.length ? `<details class="settled"><summary>${eT('Settled')} · ${done.length}</summary><div class="card pad">${done.map(owingRow).join('')}</div></details>` : '';
  return `<div class="sec-row"><h2>${eT('Liabilities')} <small class="muted">${rep.map(c => esc(fmt(c.total, c.cur))).join(' · ')}</small></h2></div>${rep.length ? `<div class="card pad" id="liabs">${rep.map(body).join('')}</div>` : ''}${settled}`;
}
