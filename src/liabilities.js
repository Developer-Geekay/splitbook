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
    if (total > 0) out.push({ cur, loans, people, cards, book, total });
  }
  return out;
}

function liabilitiesSection() {
  const rep = liabilityReport(); if (!rep.length) return '';
  const many = rep.length > 1, head = t => `<div class="lbl liab-h">${esc(t)}</div>`;
  const cardRow = r => `<button class="mrow link-row owe" data-act="open-account" data-id="${esc(r.a.id)}"><span class="tx-ico sm">${typeIcon('card')}</span><div class="grow"><b>${esc(accountName(r.a))}</b><br><small class="muted">${esc(typeLabel('card'))}</small></div><span class="neg">${fmt(r.amount, r.a.currency)}</span></button>`;
  const body = c => `${many ? `<div class="sec-h">${esc(c.cur)} · ${fmt(c.total, c.cur)}</div>` : ''}
    ${c.loans.length ? head(T('Loans and EMIs')) + c.loans.map(owingRow).join('') : ''}
    ${c.people.length ? head(T('Borrowed')) + c.people.map(owingRow).join('') : ''}
    ${c.cards.length ? head(T('Credit card dues')) + c.cards.map(cardRow).join('') : ''}
    ${c.book ? head(T('Shared books')) + `<button class="mrow link-row" data-act="nav" data-v="books"><span class="tx-ico sm">${icon('settle')}</span><div class="grow"><b>${eT('Shared books')}</b></div><span class="neg">${fmt(c.book, c.cur)}</span></button>` : ''}`;
  return `<div class="sec-row"><h2>${eT('Liabilities')} <small class="muted">${rep.map(c => esc(fmt(c.total, c.cur))).join(' · ')}</small></h2></div><div class="card pad" id="liabs">${rep.map(body).join('')}</div>`;
}
