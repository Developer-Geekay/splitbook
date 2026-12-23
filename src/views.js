/* SplitBook – Screens: first-run setup, home, transactions, accounts, shared book and sharing. */
'use strict';

/* ───────────────────────── UI: views ───────────────────────── */

/* ───────────────────────── first-run setup (language · name · currency) ───────────────────────── */
function needsSetup() {
  if (S.meta.setup) return false;
  const used = live('entries').length || live('subs').length || live('assets').length || live('books').some(b => !b.personal) || (me() && me().name !== 'Me') || S.meta.wasSignedIn;
  if (used) { S.meta.setup = true; persist(); return false; }            // existing users never see it
  return true;
}
function setupView() {
  if (!S.ui.setupDraft) S.ui.setupDraft = { name: '', cur: (personalBook() || {}).currency || localeCurrency() };
  const d = S.ui.setupDraft;
  return `<main class="setup"><img class="setup-art" src="icons/icon-192.png" alt="" width="72" height="72">
    <h1>${eT('Welcome to SplitBook')}</h1>
    <div class="lbl">${eT('Language')}</div>
    <div class="lang-grid" role="group" aria-label="${eT('Language')}">${LANGS.map(([c, nat, eng]) => `<button class="lg ${c === LANG ? 'on' : ''}" data-act="setlang" data-v="${c}" aria-pressed="${c === LANG}"><b>${esc(nat)}</b><small>${esc(eng)}</small></button>`).join('')}</div>
    <label class="field"><span>${eT('Your name')}</span><input id="sn" value="${esc(d.name)}" maxlength="40" autocomplete="given-name" placeholder="${eT('Your name (optional)')}"></label>
    <div class="field"><span>${eT('Currency')}</span><button class="curbtn" data-act="setup-cur"><b>${esc(curTitle(d.cur))}</b><small>${esc(curName(d.cur))}</small>${icon('next')}</button></div>
    <button class="cta" data-act="setup-done">${eT('Get started')}</button></main>`;
}
function finishSetup() {
  const d = S.ui.setupDraft || {}, name = (d.name || '').trim(), m = me(), pb = personalBook();
  if (name && m) put('people', { ...m, name });
  if (pb && d.cur && pb.currency !== d.cur) changeCurrency(PERSONAL_ID, d.cur);
  S.meta.lang = LANG; S.meta.setup = true; persist(); S.ui.setupDraft = null; render(); toast(T("You're all set"));
}
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.id === 'sn') { e.preventDefault(); finishSetup(); } });
document.addEventListener('input', e => { if (e.target && e.target.id === 'sn') { if (!S.ui.setupDraft) S.ui.setupDraft = { name: '', cur: localeCurrency() }; S.ui.setupDraft.name = e.target.value; } });

function hideSplash() { const sp = $('#splash'); if (sp) { sp.classList.add('gone'); setTimeout(() => sp.remove(), 300); } }
let renderedDay = '';
function render() {
  const app = $('#app'); if (!app) return;
  if (!me()) ensureMe();
  if (needsSetup()) { app.innerHTML = setupView(); app.classList.remove('with-nav'); delete app.dataset.view; hideSplash(); return; }
  if (S.ui.view === 'book') {                       // book deleted here or on another device → go home
    const bk = S.doc.books[S.ui.bookId];
    if (!bk || bk.deleted) { S.ui.view = 'home'; S.ui.bookId = null; if (location.hash) history.replaceState(null, '', location.pathname + location.search); }
  }
  const old = $('#addm'), typing = old && old.dataset.book === S.ui.bookId     // a redraw must not eat half-typed text
    ? { value: old.value, focus: document.activeElement === old, from: old.selectionStart, to: old.selectionEnd } : null;
  renderedDay = isoDay(Date.now());
  cached(() => {
    try { app.innerHTML = S.ui.view === 'book' ? bookView() : ({ transactions: transactionsView, accounts: accountsView, assets: assetsView, liabilities: liabilitiesView, insights: insightsView, books: booksView, subscriptions: subscriptionsView, people: peopleView, budget: budgetView, guide: guideView, notifications: notificationsView, settings: settingsView }[S.ui.view] || homeView)(); }
    catch (e) { console.error('render', e); app.innerHTML = `<div class="empty"><div class="ico">${icon('alert')}</div><b>${eT("Something went wrong")}</b><p>${eT("Your data is safe on this device")}.</p><button class="btn sm" onclick="location.hash='';location.reload()">${eT("Reload")}</button></div>`; }
    app.classList.toggle('with-nav', !!app.querySelector('.nav')); app.dataset.view = S.ui.view;
    fitAmounts(); moveDock();
    if (['accounts', 'assets', 'insights'].includes(S.ui.view)) setTimeout(() => refreshPrices(), 0);      // does nothing while prices are fresh
  });
  hideSplash();
  const inp = typing && $('#addm');
  if (inp) { inp.value = typing.value; if (typing.focus) { inp.focus(); inp.setSelectionRange(typing.from, typing.to); } }
}
const money = (v, cur, signed) => (signed && v > 0 ? '+' : '') + fmt(v, cur).replace(/^-/, '−');
/* A screen title is not cut off to make room for controls: the action shrinks to its icon first, and then the title
   takes a second line. */
function fitTitle() {
  const top = $('.top'), h = top && top.querySelector('h1'); if (!h) return;
  top.classList.remove('tighter', 'wrap');
  for (const step of ['tighter', 'wrap']) { if (h.scrollWidth <= h.clientWidth && h.scrollHeight - h.clientHeight <= 8) return; top.classList.add(step); }
}
/* Amounts are never cut off: one still too wide for its box, after the layout has wrapped what it can, is drawn smaller. */
function fitAmounts() {
  fitTitle();
  for (const el of document.querySelectorAll('.hero-n, .hero-row b, .owes b, .loan-n b, .stat-grid b')) {
    el.style.fontSize = '';
    if (el.scrollWidth <= el.clientWidth) continue;
    let px = parseFloat(getComputedStyle(el).fontSize);
    while (el.scrollWidth > el.clientWidth && px > 10) el.style.fontSize = --px + 'px';
  }
}


const cap = x => x.charAt(0).toUpperCase() + x.slice(1);

/* ───────────────────────── frame: top bar and bottom navigation ───────────────────────── */
const backBtn = () => `<button class="iconbtn" data-act="back" aria-label="${eT("Back")}">${icon('back')}</button>`;
/* The bell opens the notifications (with a count of what is due). A shared book shows a gear instead, for that book's own settings. */
const topBar = (title, back, action = '', gear) => `<header class="top">${back ? backBtn() : ''}<div class="grow"><h1>${title}</h1></div>${action}
  ${gear === null ? '' : gear ? `<button class="iconbtn" data-act="${gear[0]}" aria-label="${esc(gear[1])}">${icon('gear')}</button>` : bellBtn()}</header>`;
/* On a phone: a floating dock for the four main screens, with Add beside it. On a wide screen the same markup is a side rail,
   with the name on top. `sub` is for screens that are not one of the four (a book, the books list): the rail shows there, the dock does not. */
const NAV_ORDER = ['home', 'transactions', 'insights', 'budget', 'accounts', 'assets', 'liabilities', 'subscriptions', 'people'];   // the side rail lists all of them; the phone dock has the first three and More
const MORE_PAGES = ['budget', 'accounts', 'assets', 'liabilities', 'subscriptions', 'people', 'guide', 'settings', 'notifications'];
const navAt = v => { const i = NAV_ORDER.indexOf(v), wide = window.matchMedia && matchMedia('(min-width:900px)').matches; return wide ? i : i >= 0 && i < 3 ? i : 3; };
let dockX = 0, dockW = 0;                                 // where the highlight was drawn last, so that it can glide from there
function navBar(on, sub) {
  const item = (view, ico, label, cls = '') => `<button class="nav-i ${cls} ${on === view ? 'on' : ''}" data-act="nav" data-v="${view}" ${on === view ? 'aria-current="page"' : ''}>${icon(ico)}<span>${esc(label)}</span></button>`;
  return `<nav class="nav${sub ? ' sub' : ''}" aria-label="SplitBook"><span class="nav-brand"><img src="icons/icon-192.png" alt="" width="32" height="32">SplitBook</span><div class="dock" data-at="${navAt(on)}" style="--x:${dockX}px;--w:${dockW}px"><i class="dock-ind" aria-hidden="true"></i>
    ${item('home', 'home', T('Home'))}${item('transactions', 'list', T('Transactions'))}${item('insights', 'chart', T('Insights'))}${item('budget', 'percent', T('Budget'), 'nav-d')}${item('accounts', 'wallet', T('Accounts'), 'nav-d')}${item('assets', 'trend', T('Assets'), 'nav-d')}${item('liabilities', 'loan', T('Liabilities'), 'nav-d')}${item('subscriptions', 'repeat', T('Subscriptions'), 'nav-d')}${item('people', 'user', T('Friends & family'), 'nav-d')}<button class="nav-i nav-m ${MORE_PAGES.includes(on) ? 'on' : ''}" data-act="more" aria-haspopup="dialog">${icon('more')}<span>${eT('More')}</span></button></div>
    <button class="nav-i nav-guide ${on === 'guide' ? 'on' : ''}" data-act="nav" data-v="guide" ${on === 'guide' ? 'aria-current="page"' : ''}>${icon('book')}<span>${eT('Guide')}</span></button>
    <button class="nav-i nav-set ${on === 'settings' ? 'on' : ''}" data-act="nav" data-v="settings" ${on === 'settings' ? 'aria-current="page"' : ''}>${icon('gear')}<span>${eT('Settings')}</span></button>
    ${sub ? '' : `<button class="fab" data-act="${on === 'transactions' || on === 'accounts' ? 'add-mine' : 'quick-add'}" aria-label="${eT('Add')}" title="${eT('Add')} (N)">${icon('plus')}<span class="fab-t">${eT('Add')}</span><kbd>N</kbd></button>`}</nav>${window.SB_VOICE_BUTTON && !sub ? `<div class="fabs"><button class="micfab" data-act="voice" aria-label="${eT('Add by voice')}">🎤</button></div>` : ''}`;
}
function dockSpot(d) { const b = [...d.querySelectorAll('.nav-i')].filter(e => e.offsetParent)[+d.dataset.at]; return b ? [b.offsetLeft, b.offsetWidth] : null; }
function moveDock() {
  const d = $('.dock'); if (!d) return; const s = dockSpot(d); if (!s || (s[0] === dockX && s[1] === dockW)) return;
  if (dockW) void d.firstElementChild.offsetWidth;        // draw at the old place first, so the move is animated (not on the very first draw)
  d.style.setProperty('--x', s[0] + 'px'); d.style.setProperty('--w', s[1] + 'px'); [dockX, dockW] = s;
}
window.addEventListener('resize', () => moveDock());
/* A labelled button for the top-right corner of a screen. */
/* A block of a page: on a wide screen blocks flow into columns, on a phone they simply follow one another. */
const blk = html => html ? `<section class="blk">${html}</section>` : '';
const toolBtn = (act, ico, label, aria = label) => `<button class="tool-btn" data-act="${act}" aria-label="${esc(aria)}">${icon(ico)}<span>${esc(label)}</span></button>`;
const emptyNote = title => `<div class="empty small"><b>${esc(title)}</b></div>`;
const whoName = id => (me() && id === me().id) ? T('you') : pname(id);
function recurringBlock(b) {
  const cur = b.personal ? viewCurrency() : b.currency;
  const ts = live('entries').filter(e => e.bookId === b.id && e.repeat && PERIOD[e.repeat] && (!b.personal || entryCur(e) === cur));
  if (!ts.length) return '';
  const sum = f => Math.round(ts.filter(f).reduce((s, t) => s + perMonth(t), 0)), inc = sum(t => t.type === 'income'), exp = sum(t => t.type !== 'income');
  const parts = []; if (inc) parts.push('+' + fmt(inc, cur)); if (exp || !inc) parts.push((inc ? '−' : '') + fmt(exp, cur));
  return `<div class="sec-h">${eT('Recurring · {amt}/mo', { amt: parts.join(' · ') })}</div>` + ts.map(t => `<button class="tx rec" data-act="edit-entry" data-id="${esc(t.id)}"><span class="tx-ico">${t.type === 'income' ? glyph(t.cat || '💼') : icon('repeat')}</span>
    <span class="tx-mid"><b>${esc(t.desc)}</b><small>${eT('Every {period} · next {date}', { period: T(PERIOD[t.repeat]), date: shortDate(nextDue(t)) })}</small></span><span class="tx-end">${t.type === 'income' ? `<b class="pos">+${fmt(t.amount, cur)}</b><small>${eT("income")}</small>` : `<b>${fmt(t.amount, cur)}</b><small>${b.personal ? eT('expense') : eT('{who} pays', { who: pname(t.paidBy) })}</small>`}</span></button>`).join('') + `<div class="sec-h">${eT("Activity")}</div>`;
}
function loansBlock(b) {
  const rs = loanReport(b.id), cur = b.currency; if (!rs.length) return '';
  const open = rs.filter(r => !r.settled), done = rs.filter(r => r.settled);
  const chip = r => !r.due ? '' : r.overdue ? `<span class="chip-b neg">${eT('Overdue {n}d', { n: -r.daysLeft })}</span>` : r.daysLeft <= 7 ? `<span class="chip-b warn">${esc(r.daysLeft === 0 ? T('Due today') : T('Due in {n}d', { n: r.daysLeft }))}</span>` : `<span class="chip-b zero">${eT('Due {date}', { date: shortDate(r.due) })}</span>`;
  const card = r => `<div class="loan"><div class="loan-h"><span class="tx-ico">${icon('loan')}</span><div class="grow"><b>${esc(r.entry.desc)}</b>
      <small>${eT('{lender} lent {borrower} {amt}', { lender: cap(whoName(r.lender)), borrower: whoName(r.borrower), amt: fmt(r.principal, cur) })}${r.rate ? eT(' · {n}% a year', { n: r.rate }) : ''}</small></div>${chip(r)}</div>
    <div class="loan-n"><div><small>${eT("Repaid")}</small><b>${fmt(r.repaid, cur)}</b></div><div><small>${eT("Outstanding")}</small><b class="${r.out ? 'neg' : 'pos'}">${fmt(r.out + r.intDebt, cur)}</b></div>${r.rate ? `<div><small>${eT("Interest so far")}</small><b>${fmt(r.accrued, cur)}</b></div>` : ''}</div>
    <div class="btns"><button class="btn sm" data-act="repay-loan" data-id="${esc(r.id)}">${eT("Record repayment")}</button>${r.pending > 0 ? `<button class="btn sm ghost" data-act="charge-interest" data-id="${esc(r.id)}">${eT('+ {amt} interest', { amt: fmt(r.pending, cur) })}</button>` : ''}</div></div>`;
  return `<div class="sec-h">${eT("Loans")}</div>` + open.map(card).join('') + done.map(r => `<div class="loan done">✓ ${esc(r.entry.desc)} <small>· ${eT("fully repaid")}</small></div>`).join('');
}
function loanTitle(r, m) {
  const who = r.lender === m.id ? pname(r.borrower) : null, d = r.daysLeft;
  return r.overdue ? (who ? Tn(-d, '{who}’s loan overdue by {n} day', '{who}’s loan overdue by {n} days', { who }) : Tn(-d, 'Your loan overdue by {n} day', 'Your loan overdue by {n} days'))
    : d === 0 ? (who ? T('{who}’s loan due today', { who }) : T('Your loan due today')) : (who ? Tn(d, '{who}’s loan due in {n} day', '{who}’s loan due in {n} days', { who }) : Tn(d, 'Your loan due in {n} day', 'Your loan due in {n} days'));
}
function dueBanner() {
  const m = me(); if (!m) return ''; let best = null;
  for (const b of live('books')) for (const r of loanReport(b.id)) {
    if (r.settled || !r.due || (r.lender !== m.id && r.borrower !== m.id)) continue;
    if (r.daysLeft <= 7 && (!best || r.daysLeft < best.r.daysLeft)) best = { r, b };
  }
  const mine = owingReport().filter(x => x.due && x.daysLeft <= 7).sort((x, y) => x.daysLeft - y.daysLeft)[0];
  if (mine && (!best || mine.daysLeft < best.r.daysLeft))
    return `<button class="banner due" data-act="open-owing" data-id="${esc(mine.id)}"><span>${icon('bell')}</span><span><b>${esc(owingTitle(mine))}</b><small>${fmt(mine.emi ? Math.min(mine.emi.amount, mine.outstanding) : mine.outstanding, mine.currency)}</small></span><i>${icon('next')}</i></button>`;
  if (!best) return '';
  const { r, b } = best, title = loanTitle(r, m);
  return `<button class="banner due" data-act="open-loans" data-id="${esc(b.id)}"><span>${icon('bell')}</span><span><b>${esc(title)}</b><small>${fmt(r.out + r.intDebt, b.currency)} · ${esc(b.name)}</small></span><i>${icon('next')}</i></button>`;
}


/* ───────────────────────── home ───────────────────────── */
/* The next repeating bill within a month, in the currency being shown. */
function nextBill() {
  const cur = primaryCurrency(), m = me(), horizon = isoDay(Date.now() + 30 * 864e5), from = isoDay(Date.now() - 864e5);
  let next = null;
  for (const e of live('entries')) {
    if (!e.repeat || !PERIOD[e.repeat] || e.type === 'income' || e.type === 'transfer') continue;
    const b = S.doc.books[e.bookId]; if (!b || b.deleted || entryCur(e) !== cur) continue;
    const mine = b.personal ? e.amount : ((m && e.split[m.id]) || 0); if (!mine) continue;
    const d = nextDue(e, from); if (d && d <= horizon && (!next || d < next.d)) next = { d, e, mine, cur };
  }
  return next;
}
/* The subscription most in need of paying. */
function subBanner() {
  const list = subUrgent(), r = list[0];
  return r ? `<button class="banner bill sub" data-act="open-sub" data-id="${esc(r.id)}"><span>${icon('bell')}</span><span><b>${esc(subTitle(r))}</b><small>${esc(list.length > 1 ? Tn(list.length - 1, '{n} more due', '{n} more due') : T('Subscription'))}</small></span><i class="go">${esc(subAmount(r.s))}</i></button>` : '';
}
function billBanner() {
  const n = nextBill();
  return n ? `<button class="banner bill" data-act="edit-entry" data-id="${esc(n.e.id)}"><span>${icon('bell')}</span><span><b>${esc(n.e.desc)}</b><small>${eT('Next bill')} · ${esc(shortDate(n.d))}</small></span><i class="go">${esc(fmt(n.mine, n.cur))}</i></button>` : '';
}

/* One line of a transaction list, for My money and for shared books. */
function personalRow(e, cur) {
  if (e.type === 'transfer') {
    const a = transferAmount(e, cur);
    return `<button class="tx" data-act="edit-entry" data-id="${esc(e.id)}"><span class="tx-ico pay">${icon('transfer')}</span><span class="tx-mid"><b>${esc(e.desc || T('Transfer'))}</b><small>${esc(transferRoute(e))}${e.with ? ` · <span class="chip">${e.dir === 'in' ? '←' : '→'} ${esc(pname(e.with))}</span> ${esc(T((PURPOSES.find(p => p[0] === e.purpose) || PURPOSES[2])[1]))}` : ''}${rcMark(e)}</small></span>
      <span class="tx-end"><b class="muted">${a.main}</b>${a.other ? `<small class="muted">${a.other}</small>` : ''}</span></button>`;
  }
  const inc = e.type === 'income', who = owingOf(e), sub = subOf(e), held = assetOf(e);
  return `<button class="tx" data-act="edit-entry" data-id="${esc(e.id)}"><span class="tx-ico ${inc ? 'pay' : ''}">${glyph(e.cat || (inc ? '💼' : '🧾'))}</span>
    <span class="tx-mid"><b>${esc(e.desc || (inc ? T('Income') : T('Expense')))}</b><small>${esc(who ? owingLabel(who) : held ? T('Assets') + ' · ' + ASSET_LABEL(held.group) : sub ? T('Subscriptions') : catName(e.cat) || (inc ? T('Income') : T('Expense')))}${accountList().length > 1 ? ' · ' + esc(accountName(accountOf(e))) : ''}${e.fromRule || e.repeat ? ' · ' + icon('repeat') : ''}${rcMark(e)}</small></span>
    <span class="tx-end"><b class="${inc ? 'pos' : 'neg'}">${inc ? '+' : '−'}${fmt(e.amount, cur)}</b></span></button>`;
}
function sharedRow(e, withBook) {
  const m = me(), b = S.doc.books[e.bookId], cur = b.currency, isS = e.type === 'settle';
  const mn = m ? (e.paidBy === m.id ? e.amount : 0) - (e.split[m.id] || 0) : 0;
  const sub = isS ? eT('{a} paid {b}', { a: pname(e.paidBy), b: pname(Object.keys(e.split)[0]) }) : eT('{a} paid {b}', { a: pname(e.paidBy), b: fmt(e.amount, cur) });
  const right = mn === 0 ? `<small class="muted">${eT("not involved")}</small>` : `<b class="${mn > 0 ? 'pos' : 'neg'}">${mn > 0 ? '+' : '−'}${fmt(Math.abs(mn), cur)}</b><small>${esc(mn > 0 ? T('you lent') : T('you borrowed'))}</small>`;
  return `<button class="tx" data-act="edit-entry" data-id="${esc(e.id)}"><span class="tx-ico ${isS ? 'pay' : ''}">${isS ? icon('settle') : glyph(e.cat || '🧾')}</span>
    <span class="tx-mid"><b>${esc(isS ? T('Payment') : (e.desc || T('Expense')))}</b><small>${withBook ? esc(b.name) + ' · ' : ''}${sub}${rcMark(e)}</small></span><span class="tx-end">${right}</span></button>`;
}
/* Rows under a heading for each day. */
function dayList(list, row) {
  let last = '';
  return list.slice(0, S.ui.limit).map(e => {
    const day = dayLabel(e.date), head = day !== last ? `<div class="day">${day}</div>` : ''; last = day;
    return head + row(e);
  }).join('') + (list.length > S.ui.limit ? `<button class="btn more" data-act="older">${eT('Show older · {n} more', { n: list.length - S.ui.limit })}</button>` : '');
}
const anyRow = (e, cur) => e.bookId === PERSONAL_ID ? personalRow(e, cur) : sharedRow(e, true);

/* ---- shared books: the cards and the totals, used by Home and by the full list ---- */
const sharedBooks = () => live('books').filter(b => !b.personal).sort((a, b) => b.updatedAt - a.updatedAt);
function bookCard(b) {
  const m = me(), mine = m ? (netBalances(b.id)[m.id] || 0) : 0;
  const chip = Math.abs(mine) < 1 ? `<span class="chip-b zero">${eT("Settled")}</span>` : mine > 0 ? `<span class="chip-b pos">+${fmt(mine, b.currency)}</span>` : `<span class="chip-b neg">−${fmt(-mine, b.currency)}</span>`;
  return `<button class="bk" data-act="open-book" data-id="${esc(b.id)}"><span class="bk-ico">${esc(b.emoji || '📒')}</span>
    <span class="bk-mid"><b>${esc(b.name)}</b>${avStack(b.memberIds)}</span>${chip}</button>`;
}
/* What is owed each way across all books, per currency; nothing while everything is settled. */
function owedCard(books) {
  const m = me(), tot = {};
  for (const b of books) { const mine = m ? (netBalances(b.id)[m.id] || 0) : 0; (tot[b.currency] = tot[b.currency] || { owed: 0, owe: 0 })[mine > 0 ? 'owed' : 'owe'] += Math.abs(mine); }
  const curs = Object.keys(tot).filter(c => tot[c].owed >= 1 || tot[c].owe >= 1);
  return curs.length ? `<div class="card pad owes"><div><small>${eT('Owed to you')}</small>${curs.filter(c => tot[c].owed).map(c => `<b class="pos">${fmt(tot[c].owed, c)}</b>`).join('') || '<b>—</b>'}</div>
    <div><small>${eT('You owe')}</small>${curs.filter(c => tot[c].owe).map(c => `<b class="neg">${fmt(tot[c].owe, c)}</b>`).join('') || '<b>—</b>'}</div></div>` : '';
}
const HOME_BOOKS = 3;                                    // Home shows the latest few; "See all" lists the rest
function booksView() {
  const books = sharedBooks();
  return `${topBar(eT('Shared books'), true)}<main><div class="toolbar head">${toolBtn('new-book', 'plus', T('New book'), T('New shared book'))}</div>
    ${owedCard(books)}${books.length ? `<div class="list">${books.map(bookCard).join('')}</div>` : emptyNote(T('No shared books yet'))}</main>${navBar('home', true)}`;
}

function homeView() {
  const m = me(), books = sharedBooks();
  const cur = viewCurrency(), st = monthStats(PERSONAL_ID, isoDay(Date.now()).slice(0, 7), cur);
  const recent = live('entries').sort(newestFirst).slice(0, 5);
  const name = (m && m.name !== 'Me' && m.name) || '';
  return `${topBar(name ? esc(name) : 'SplitBook')}
    <main><div class="toolbar head">${toolBtn('new-book', 'plus', T('New book'), T('New shared book'))}</div>${homeCards()}
      <div class="flow"><section class="blk attn">${notifBanner()}</section>
      ${blk(`<div class="sec-row"><h2>${eT('Recent transactions')}</h2>${recent.length ? `<button class="link" data-act="nav" data-v="transactions">${eT('See all')}${icon('next')}</button>` : ''}</div>
      ${recent.length ? recent.map(e => anyRow(e, entryCur(e) || cur)).join('') : emptyNote(T('No transactions yet'))}`)}
      ${books.length ? blk(`<div class="sec-row"><h2>${eT("Shared books")}</h2><button class="link" data-act="nav" data-v="books">${eT('See all')}${icon('next')}</button></div>${owedCard(books)}<div class="list">${books.slice(0, HOME_BOOKS).map(bookCard).join('')}</div>`) : ''}</div></main>${navBar('home')}`;
}

/* ───────────────────────── transactions: every entry, or those of one account ───────────────────────── */
/* The days a date filter covers, or null for all of them. `range` is { kind, from, to }. */
function rangeDays(range, today = isoDay(Date.now())) {
  if (!range) return null;
  const month = today.slice(0, 7), year = today.slice(0, 4);
  if (range.kind === 'month') return [month + '-01', month + '-31'];
  if (range.kind === 'last') { const m = addMonths(month, -1); return [m + '-01', m + '-31']; }
  if (range.kind === 'year') return [year + '-01-01', year + '-12-31'];
  return range.from || range.to ? [range.from || '0000-00-00', range.to || '9999-99-99'] : null;
}
function rangeLabel(range) {
  const days = rangeDays(range); if (!days) return '';
  if (range.kind === 'month' || range.kind === 'last') return new Date(days[0] + 'T00:00').toLocaleDateString(LOC(), { month: 'long', year: 'numeric' });
  if (range.kind === 'year') return days[0].slice(0, 4);
  return range.from && range.to ? (range.from === range.to ? fullDate(range.from) : fullDate(range.from) + ' – ' + fullDate(range.to)) : range.from ? T('From {date}', { date: fullDate(range.from) }) : T('Until {date}', { date: fullDate(range.to) });
}
/* Free text, an amount range and "all currencies" for the Transactions screen. Words must all be found in the description, note, account, category,
   who paid, the amount or the date. Amounts are typed in whole units (1,500) and compared in each entry's own currency. */
const txFiltered = () => !!(S.ui.q || S.ui.min || S.ui.max || (S.ui.cats && S.ui.cats.length));
function txMatches(e, u = S.ui) {
  const major = e.amount / factor(entryCur(e) || 'INR');
  if (u.min && major < u.min - 1e-9) return false;
  if (u.max && major > u.max + 1e-9) return false;
  if (u.cats && u.cats.length && !u.cats.includes(e.cat)) return false;
  if (!u.q) return true;
  const cur = entryCur(e), to = e.toAccountId && accountById(e.toAccountId), b = S.doc.books[e.bookId];
  const text = [entryText(e), e.bookId === PERSONAL_ID ? accountName(accountOf(e)) : b && b.name, to && accountName(to), catName(e.cat), pname(e.paidBy), e.with && pname(e.with), cur && toInput(e.amount, cur), fmt(e.amount, cur || 'INR'), e.date, fullDate(e.date)].filter(Boolean).join(' ').toLowerCase();
  return u.q.toLowerCase().split(/\s+/).filter(Boolean).every(w => text.includes(w));
}
const amountTag = (cur, all) => { const f = n => all ? n.toLocaleString(LOC(), { maximumFractionDigits: 2 }) : fmt(Math.round(n * factor(cur)), cur); return S.ui.min && S.ui.max ? f(S.ui.min) + ' – ' + f(S.ui.max) : S.ui.min ? T('from {amt}', { amt: f(S.ui.min) }) : T('up to {amt}', { amt: f(S.ui.max) }); };
/* The entries a set of choices shows (S.ui, or a draft of it while the filter is open), and the scope they were read in. */
function txScope(u = S.ui) {
  const only = accountById(u.acc), offered = currencies(), cur = only ? only.currency : u.cur && offered.includes(u.cur) ? u.cur : viewCurrency(), every = !u.oneCur && !only && offered.length > 1;       // every currency together, until one is picked
  const days = rangeDays(u.range);
  const who = u.with && person(u.with) && !person(u.with).deleted ? u.with : null, kin = new Set(who ? entriesWith(who).map(e => e.id) : []);      // a person's transfers, and what was lent to or borrowed from them
  const list = live('entries').filter(e => !days || (e.date >= days[0] && e.date <= days[1])).filter(e => !who || kin.has(e.id)).filter(e => txMatches(e, u)).filter(e => e.bookId === PERSONAL_ID ? (only ? touchesAcc(e, only.id) : every || touchesCur(e, cur))
    : !only && (every || entryCur(e) === cur || !offered.includes(entryCur(e)))).sort(newestFirst);    // a book in a currency without its own tab shows in every one
  return { list, only, cur, every, days, who, offered };
}
function transactionsView() {
  const { list, only, cur, every, days, who } = txScope();
  /* What is being shown, with one button to change it. */
  const choice = currencies().length > 1 || accountList().length > 1 || live('entries').length > 0 || !!days || !!who || txFiltered();
  const showing = (currencies().length > 1 ? `<span class="tag">${every ? eT('All currencies') : esc(cur)}</span>` : '') + (only
    ? `<button class="tag on" data-act="filter-acc" data-v="" aria-label="${eT('Clear')}: ${esc(accountName(only))}">${typeIcon(only.type)}<span>${esc(accountName(only))}</span>${icon('close')}</button>`
    : accountList().length > 1 ? `<span class="tag">${eT('All accounts')}</span>` : '')
    + (who ? `<button class="tag on" data-act="clear-with" aria-label="${eT('Clear')}: ${esc(pname(who))}"><span>↔ ${esc(pname(who))}</span>${icon('close')}</button>` : '')
    + (S.ui.q ? `<button class="tag on" data-act="clear-q" aria-label="${eT('Clear')}: ${esc(S.ui.q)}"><span>${icon('search')} “${esc(S.ui.q)}”</span>${icon('close')}</button>` : '')
    + (S.ui.cats && S.ui.cats.length ? `<button class="tag on" data-act="clear-cats" aria-label="${eT('Clear')}: ${esc(S.ui.cats.map(catName).join(', '))}"><span>${S.ui.cats.length === 1 ? glyph(S.ui.cats[0]) + ' ' + esc(catName(S.ui.cats[0])) : esc(Tn(S.ui.cats.length, '{n} category', '{n} categories'))}</span>${icon('close')}</button>` : '')
    + (S.ui.min || S.ui.max ? `<button class="tag on" data-act="clear-amt" aria-label="${eT('Clear')}: ${esc(amountTag(cur, every))}"><span>${esc(amountTag(cur, every))}</span>${icon('close')}</button>` : '')
    + (days ? `<button class="tag on" data-act="clear-range" aria-label="${eT('Clear')}: ${esc(rangeLabel(S.ui.range))}"><span>${esc(rangeLabel(S.ui.range))}</span>${icon('close')}</button>` : '');
  const bar = choice ? `<div class="toolbar"><div class="tags">${showing}</div>${toolBtn('filter', 'filter', T('Filter'))}</div>` : '';
  const extra = only || days || who || txFiltered() ? '' : transferBanner() + recurringBlock(personalBook());
  return `${topBar(eT('Transactions'))}<main class="txpage"><div class="txmain">${bar}${who ? personCard(who, list, cur) : ''}${extra}${list.length ? dayList(list, e => anyRow(e, every ? entryCur(e) || cur : cur)) : emptyNote(txFiltered() ? T('Nothing matches this search') : days ? T('No transactions in these dates') : T('No transactions yet'))}</div>${who || every ? '' : txSummary(list, cur, only, days)}</main>${navBar('transactions')}`;
}
/* What the entries shown come to: income, spending, and where the spending went. Wide screens only. */
function txSummary(list, cur, only, days) {
  if (!list.length) return '';
  const ids = new Set(list.map(e => e.id)), rows = costRows(cur).filter(r => ids.has(r.e.id)), exp = rows.filter(r => r.cost);
  const inc = sumBy(rows, r => r.inc), out = sumBy(rows, r => r.cost), by = new Map();
  for (const r of exp) { const who = r.b.personal && owingOf(r.e), k = who ? owingParent(who) : r.b.personal && assetOf(r.e) ? T('Assets') : r.b.personal && subOf(r.e) ? T('Subscriptions') : catName(r.cat) || T('Other'); by.set(k, (by.get(k) || 0) + r.cost); }
  const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 6), max = Math.max(1, ...top.map(x => x[1]));
  const what = [days && rangeLabel(S.ui.range), only && accountName(only)].filter(Boolean).join(' · ') || T('Everything shown');
  return `<aside class="summary" aria-label="${eT('Summary')}"><div class="card pad"><div class="lbl">${esc(what)}</div>
    <div class="sum-row"><span>${eT('Income')}</span><b class="pos">${fmt(inc, cur)}</b></div><div class="sum-row"><span>${eT('Spent')}</span><b>${fmt(out, cur)}</b></div>
    <div class="sum-row net"><span>${eT('Net')}</span><b class="${inc - out < 0 ? 'neg' : 'pos'}">${money(inc - out, cur, true)}</b></div>
    <small class="muted">${esc(Tn(list.length, '{n} entry', '{n} entries'))}</small></div>
    ${top.length ? `<div class="card pad"><div class="lbl">${eT('Where it went')}</div>${top.map(([k, v]) => `<div class="sum-cat"><div class="bal-top"><b>${esc(k)}</b><span>${fmt(v, cur)}</span></div><div class="bar"><i class="neg" style="width:${v / max * 100}%"></i></div></div>`).join('')}</div>` : ''}</aside>`;
}

/* The categories that entries actually use, most used first (so the filter lists a few chips, not the whole catalogue). */
function usedCats() {
  const n = {}; for (const e of live('entries')) if (e.cat && catName(e.cat)) n[e.cat] = (n[e.cat] || 0) + 1;
  for (const c of S.ui.cats || []) n[c] = n[c] || 0;
  return Object.keys(n).sort((a, b) => n[b] - n[a]).map(c => [c, catName(c)]);
}
/* Everything the Transactions screen can be narrowed by, in one form. Choices are drafts until Apply; Clear removes them all. */
function filterSheet() {
  const o = openSheet('<div id="flt"></div>'), root = $('#flt', o);
  const only0 = accountById(S.ui.acc), r0 = S.ui.range || null, every0 = !S.ui.oneCur && !only0 && currencies().length > 1;
  const D = { cur: every0 ? '' : only0 ? only0.currency : viewCurrency(), acc: only0 ? only0.id : '', who: S.ui.with || '', kind: r0 ? r0.kind : '', from: r0 && r0.kind === 'custom' ? r0.from || '' : '', to: r0 && r0.kind === 'custom' ? r0.to || '' : '',
    q: S.ui.q || '', min: S.ui.min ? String(S.ui.min) : '', max: S.ui.max ? String(S.ui.max) : '', cats: [...(S.ui.cats || [])] };            // cur '' means every currency
  const pull = () => { for (const [k, id] of [['q', 'fq'], ['min', 'fmin'], ['max', 'fmax'], ['from', 'ff'], ['to', 'ft']]) { const i = $('#' + id, root); if (i) D[k] = i.value; } };
  /* The choices as the screen would hold them, so that the button can say how many entries they show. */
  const draftUI = () => {
    pull();
    let lo = toNumber(D.min) || 0, hi = toNumber(D.max) || 0; if (lo && hi && lo > hi) [lo, hi] = [hi, lo];           // either way round means the amounts between
    let range = null;
    if (D.kind === 'custom') { let from = D.from, to = D.to; if (from && to && from > to) [from, to] = [to, from]; if (from || to) range = { kind: 'custom', from, to }; }
    else if (D.kind) range = { kind: D.kind };
    return { acc: D.acc || null, with: D.who || null, range, q: D.q.trim(), cats: D.cats, min: lo || null, max: hi || null, oneCur: !!D.cur || !!D.acc, cur: D.cur };
  };
  const shown = () => { const n = txScope(draftUI()).list.length; return n ? Tn(n, 'Show {n} entry', 'Show {n} entries') : T('No entries match'); };
  let page = '';                                                 // '' is the form; 'cat', 'acc' or 'who' is a list to choose from
  const draw = () => {
    const cur = D.cur, curs = currencies(), RANGES = [['', T('All time')], ['month', T('This month')], ['last', T('Last month')], ['year', T('This year')], ['custom', T('Choose dates')]];
    const accs = accountList().filter(a => !cur || a.currency === cur), who = peopleWithMoney(), used = usedCats();
    const accName = id => { const a = accountById(id); return a ? accountName(a) : ''; };
    const catSum = D.cats.length ? (D.cats.length === 1 ? catName(D.cats[0]) : Tn(D.cats.length, '{n} category', '{n} categories')) : '', accSum = D.acc ? accName(D.acc) : '', whoSum = D.who ? pname(D.who) : '';
    const active = [D.q.trim(), D.kind, D.cats.length, D.min || D.max, D.acc, D.who, cur && curs.length > 1].filter(Boolean).length;
    if (page) {                                                  // a list of one kind of choice, with a search box when it is long
      const rows = page === 'cat' ? used.map(([c, l]) => ({ x: 'fcat', v: c, g: glyph(c), label: l, on: D.cats.includes(c) }))
        : page === 'acc' ? [{ x: 'facc', v: '', g: icon('wallet'), label: T('All accounts'), on: !D.acc }, ...accs.map(a => ({ x: 'facc', v: a.id, g: typeIcon(a.type), label: cur ? accountName(a) : accountLabel(a), on: D.acc === a.id }))]
        : [{ x: 'fwith', v: '', g: icon('user'), label: T('Everyone'), on: !D.who }, ...who.map(p => ({ x: 'fwith', v: p.id, g: avatar(p.id, 'xs'), label: p.name, on: D.who === p.id }))];
      const title = page === 'cat' ? T('Category') : page === 'acc' ? T('Accounts') : T('With');
      root.innerHTML = `<div class="sh-head"><button class="iconbtn" data-x="fback" aria-label="${eT('Back')}">${icon('back')}</button><h2>${esc(title)}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
        ${rows.length > 7 ? `<label class="search fsearch"><span class="g">${icon('search')}</span><input id="fps" type="search" placeholder="${eT('Search')}" aria-label="${eT('Search')}" autocomplete="off" autocapitalize="off"></label>` : ''}
        <div class="clist fpick">${rows.map(r => `<button class="cur-row ${r.on ? 'on' : ''}" data-x="${r.x}" data-v="${esc(r.v)}" data-s="${esc(r.label.toLowerCase())}" aria-pressed="${r.on}"><span class="cur-sym">${r.g}</span><span class="grow"><b>${esc(r.label)}</b></span>${r.on ? '<i>✓</i>' : ''}</button>`).join('')}</div>
        <p class="note fnone" hidden>${eT('No one matches')}</p>
        <div class="fbar">${page === 'cat' ? `<button class="btn" data-x="fcatclear">${eT('Clear')}</button>` : ''}<button class="cta" data-x="fback">${eT('Done')}</button></div>`;
      return;
    }
    const sec = (label, sum, body) => `<div class="fsec"><div class="fsec-h"><span>${esc(label)}</span>${sum ? `<small>${esc(sum)}</small>` : ''}</div>${body}</div>`;
    const opt = (k, ico, label, sum) => `<button class="cur-row fopt" data-x="fpick" data-v="${k}"><span class="cur-sym">${icon(ico)}</span><span class="grow"><b>${esc(label)}</b></span><small class="${sum ? 'set' : ''}">${esc(sum || T('All'))}</small>${icon('next')}</button>`;
    root.innerHTML = `<div class="sh-head"><h2>${eT('Filter')}${active ? ` <span class="fcount">${active}</span>` : ''}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <label class="search fsearch"><span class="g">${icon('search')}</span><input id="fq" type="search" value="${esc(D.q)}" placeholder="${eT('Description, note, account or amount')}" aria-label="${eT('Search')}" autocomplete="off" autocapitalize="off"></label>
      ${sec(T('Dates'), (RANGES.find(r => r[0] === D.kind) || [])[0] ? (RANGES.find(r => r[0] === D.kind) || [])[1] : '', `<div class="pcs" id="franges">${RANGES.map(([k, l]) => `<button class="pc ${D.kind === k ? 'on' : ''}" data-x="frange" data-v="${k}" aria-pressed="${D.kind === k}">${esc(l)}</button>`).join('')}</div>
        ${D.kind === 'custom' ? `<div class="row2"><label class="field"><span>${eT('From')}</span><input id="ff" type="date" value="${esc(D.from)}"></label><label class="field"><span>${eT('To')}</span><input id="ft" type="date" value="${esc(D.to)}"></label></div>` : ''}`)}
      ${curs.length > 1 ? sec(T('Currency'), '', `<div class="pcs">${[['', T('All')], ...curs.map(c => [c, c])].map(([c, l]) => `<button class="pc ${c === cur ? 'on' : ''}" data-x="fcur" data-v="${c}" aria-pressed="${c === cur}">${esc(l)}</button>`).join('')}</div>`) : ''}
      ${sec(T('Amount'), '', `<div class="famt"><label class="field"><input id="fmin" inputmode="decimal" autocomplete="off" value="${esc(D.min)}" placeholder="0" aria-label="${eT('From')}"></label><i aria-hidden="true">–</i><label class="field"><input id="fmax" inputmode="decimal" autocomplete="off" value="${esc(D.max)}" placeholder="${eT('No limit')}" aria-label="${eT('To')}"></label></div>`)}
      <div class="clist fopts">${used.length ? opt('cat', 'tag', T('Category'), catSum) : ''}${opt('acc', 'wallet', T('Accounts'), accSum)}${hasPersonMoney() ? opt('who', 'user', T('With'), whoSum) : ''}</div>
      <div class="fbar"><button class="btn" data-x="fclear">${eT('Clear')}</button><button class="cta" data-x="fapply" id="fshow">${esc(shown())}</button></div>`;
  };
  const recount = () => { const b = $('#fshow', root); if (b) b.textContent = shown(); };
  const leave = () => { S.ui.limit = 40; closeSheet(); render(); window.scrollTo(0, 0); };
  const apply = () => {
    const u = draftUI();
    S.ui.oneCur = u.oneCur;
    if (D.cur && D.cur !== viewCurrency()) setViewCurrency(D.cur);
    S.ui.acc = u.acc; S.ui.with = u.with; S.ui.range = u.range; S.ui.q = u.q; S.ui.cats = u.cats; S.ui.min = u.min; S.ui.max = u.max; leave();
  };
  draw();
  root.addEventListener('input', e => {
    if (e.target.id === 'fps') { const q = e.target.value.trim().toLowerCase(); let n = 0; root.querySelectorAll('.fpick .cur-row').forEach(r => { const hit = !q || r.dataset.s.includes(q); r.hidden = !hit; if (hit) n++; }); const none = $('.fnone', root); if (none) none.hidden = n > 0; return; }
    recount();
  });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && ['fq', 'fmin', 'fmax', 'ff', 'ft'].includes(e.target.id)) { e.preventDefault(); apply(); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x, v = t.dataset.v;
    if (x === 'close') return closeSheet();
    if (x === 'fapply') return apply();
    if (x === 'fclear') { S.ui.acc = null; S.ui.with = null; S.ui.range = null; S.ui.q = ''; S.ui.cats = []; S.ui.min = S.ui.max = null; S.ui.oneCur = false; return leave(); }
    pull();
    if (x === 'fpick') { page = v; return draw(); }
    if (x === 'fback') { page = ''; return draw(); }
    if (x === 'fcatclear') { D.cats = []; return draw(); }
    if (x === 'fcur') { D.cur = v; if (D.acc && v && (accountById(D.acc) || {}).currency !== v) D.acc = ''; }
    else if (x === 'facc') { D.acc = v; if (v && !D.cur) D.cur = (accountById(v) || {}).currency || ''; page = ''; }
    else if (x === 'fwith') { D.who = v; page = ''; }
    else if (x === 'fcat') {                                      // ticked in place, so the list keeps its place and its search
      D.cats = D.cats.includes(v) ? D.cats.filter(c => c !== v) : [...D.cats, v];
      const on = D.cats.includes(v); t.classList.toggle('on', on); t.setAttribute('aria-pressed', on); const mark = t.querySelector('i'); if (on && !mark) t.insertAdjacentHTML('beforeend', '<i>✓</i>'); else if (!on && mark) mark.remove();
      return;
    }
    else if (x === 'frange') D.kind = v;
    draw();
  });
}

function accountsView() {
  return `${topBar(eT('Accounts'), false, toolBtn('add-account', 'plus', T('Add account')))}<main><div class="flow">${blk(`<div class="sec-row"><h2>${eT('Accounts')}</h2></div>${accountsTab()}`)}</div></main>${navBar('accounts')}`;
}
function assetsView() {
  return `${topBar(eT('Assets'), false, toolBtn('add-asset', 'plus', T('Add asset')))}<main><div class="flow">${!assetReport().length && owingReport().some(r => r.side === 'lent') ? '' : blk(assetSection())}${blk(owingSection('lent'))}</div></main>${navBar('assets')}`;
}
function liabilitiesView() {
  return `${topBar(eT('Liabilities'), false, toolBtn('add-liability', 'plus', T('Add liability')))}<main><div class="flow">${blk(liabilitiesSection()) || blk(emptyNote(T('Nothing recorded')))}</div></main>${navBar('liabilities')}`;
}

function bookView() {
  const b = S.doc.books[S.ui.bookId], m = me(), cur = b.currency, tab = ['entries', 'balances', 'members'].includes(S.ui.tab) ? S.ui.tab : 'entries';
  const net = netBalances(b.id), mine = m ? (net[m.id] || 0) : 0, es = bookEntries(b.id);
  const spent = es.filter(e => e.type !== 'settle').reduce((s, e) => s + e.amount, 0);
  const myShare = m ? es.filter(e => e.type !== 'settle').reduce((s, e) => s + (e.split[m.id] || 0), 0) : 0;
  const hero = `<section class="hero compact"><div class="hero-l">${eT("Your balance")}</div>
    <div class="hero-n ${mine < 0 ? 'neg' : ''}">${Math.abs(mine) < 1 ? T("Settled up ✓") : money(mine, cur, true)}</div>
    ${Math.abs(mine) < 1 ? '' : `<div class="hero-s">${mine > 0 ? eT('you are owed') : eT('you owe')}</div>`}
    <div class="hero-row"><div>${eT("Group spending")}<b>${fmt(spent, cur)}</b></div><div>${eT("Your share")}<b>${fmt(myShare, cur)}</b></div></div></section>`;
  const tabs = [['entries', T("Activity")], ['balances', T("Balances")], ['members', T("People")]].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}">${l}</button>`).join('');
  let body = '';
  if (tab === 'entries') {
    body = es.length ? dayList(es, e => sharedRow(e)) : `<div class="empty"><b>${eT("No transactions yet")}</b><button class="btn sm" data-act="new-entry">${eT("Add expense")}</button></div>`;
  } else if (tab === 'balances') {
    // anyone who still owes or is owed stays visible, even if no longer listed as a member
    const ids = [...new Set([...b.memberIds, ...Object.keys(net).filter(i => net[i])])].filter(i => person(i) && !person(i).deleted), debts = simplify(net);
    const max = Math.max(1, ...ids.map(i => Math.abs(net[i] || 0)));
    body = `<div class="card pad">` + ids.map(i => { const v = net[i] || 0;
      return `<div class="bal">${avatar(i)}<div class="bal-mid"><div class="bal-top"><b>${esc(pname(i))}</b><span class="${v > 0 ? 'pos' : v < 0 ? 'neg' : 'muted'}">${Math.abs(v) < 1 ? eT('settled') : money(v, cur, true)}</span></div>
        <div class="bar"><i class="${v >= 0 ? 'pos' : 'neg'}" style="width:${Math.abs(v) / max * 100}%"></i></div></div></div>`; }).join('') + `</div>
      ${loansBlock(b)}<div class="sec-h">${eT("Settle up")} <button class="link" data-act="share">${eT("Share summary")}</button></div>` + (debts.length ? debts.map(d => `<div class="settle"><div class="settle-who">${avatar(d.from, 'sm')}<span class="arrow">→</span>${avatar(d.to, 'sm')}</div>
        <div class="settle-t"><b>${eT('{a} pays {b}', { a: pname(d.from), b: pname(d.to) })}</b><small>${fmt(d.amt, cur)}</small></div>
        <button class="btn sm" data-act="settle" data-from="${esc(d.from)}" data-to="${esc(d.to)}" data-amt="${d.amt}">${eT("Settle")}</button></div>`).join('') :
      emptyNote(T('All settled up')));
  } else {
    const ids = b.memberIds.filter(i => person(i) && !person(i).deleted);
    body = `<div class="card pad">${ids.map(i => `<div class="bal">${avatar(i)}<div class="bal-mid"><b>${esc(pname(i))}</b></div></div>`).join('')}</div>
      <div class="addrow"><input id="addm" data-book="${esc(b.id)}" placeholder="${eT("Add someone to this book…")}" maxlength="40" autocomplete="off"><button class="btn" data-act="add-member">${eT("Add")}</button></div>`;
  }
  if (tab === 'entries') body = recurringBlock(b) + body;
  return `${topBar(esc(b.emoji || '📒') + ' ' + esc(b.name), true, '', ['edit-book', T('Edit book')])}
    <main class="narrow">${hero}<div class="tabs" role="tablist">${tabs}</div>${body}</main>${navBar('home', true)}
    ${tab === 'entries' || tab === 'balances' ? `<div class="fabs">${window.SB_VOICE_BUTTON ? `<button class="micfab" data-act="voice" aria-label="${eT('Add by voice')}">🎤</button>` : ''}<button class="fab" data-act="new-entry" aria-label="${eT("Add expense")}"><i>${icon('plus')}</i><span>${eT("Add expense")}</span></button></div>` : ''}`;
}

/* ---- share balances ---- */
const buzz = () => { try { navigator.vibrate && navigator.vibrate(12); } catch {} };
async function shareSummary() {
  const b = S.doc.books[S.ui.bookId], debts = simplify(netBalances(b.id));
  const m = me(), line = d => '• ' + (m && d.from === m.id ? T('I owe {b} {amt}', { b: pname(d.to), amt: fmt(d.amt, b.currency) }) : m && d.to === m.id ? T('{a} owes me {amt}', { a: pname(d.from), amt: fmt(d.amt, b.currency) }) : T('{a} owes {b} {amt}', { a: pname(d.from), b: pname(d.to), amt: fmt(d.amt, b.currency) }));
  const text = `${b.emoji || '📒'} ${T('{book} — who owes who', { book: b.name })}\n` + (debts.length ? debts.map(line).join('\n') : T('All settled up 🎉'));
  try { if (navigator.share) { await navigator.share({ text }); return; } await navigator.clipboard.writeText(text); toast(T('Summary copied')); } catch { /* cancelled */ }
}
