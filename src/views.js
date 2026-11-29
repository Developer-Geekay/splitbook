/* SplitBook – Screens: first-run setup, home, My money, book view, dashboard slider and sharing. */
'use strict';

/* ───────────────────────── UI: views ───────────────────────── */
const statusPill = () => `<button class="pill" id="status" data-act="sync-now" aria-label="${eT("Sync status")}"></button>`;

/* ───────────────────────── first-run setup (language · name · currency) ───────────────────────── */
function needsSetup() {
  if (S.meta.setup) return false;
  const used = live('entries').length || live('books').some(b => !b.personal) || (me() && me().name !== 'Me') || S.meta.wasSignedIn;
  if (used) { S.meta.setup = true; persist(); return false; }            // existing users never see it
  return true;
}
function setupView() {
  if (!S.ui.setupDraft) S.ui.setupDraft = { name: '', cur: (personalBook() || {}).currency || localeCurrency() };
  const d = S.ui.setupDraft;
  return `<main class="setup"><div class="setup-art">${art('welcome')}</div>
    <h1>${eT('Welcome to SplitBook')}</h1><p class="setup-sub">${eT('Three quick things and you are ready.')}</p>
    <div class="lbl">${eT('Language')}</div>
    <div class="lang-grid" role="group" aria-label="${eT('Language')}">${LANGS.map(([c, nat, eng]) => `<button class="lg ${c === LANG ? 'on' : ''}" data-act="setlang" data-v="${c}" aria-pressed="${c === LANG}"><b>${esc(nat)}</b><small>${esc(eng)}</small></button>`).join('')}</div>
    <label class="field"><span>${eT('Your name')}</span><input id="sn" value="${esc(d.name)}" maxlength="40" autocomplete="given-name" placeholder="${eT('Your name (optional)')}"></label>
    <div class="field"><span>${eT('Currency')}</span><button class="curbtn" data-act="setup-cur"><b>${esc(symbol(d.cur))} ${d.cur}</b><small>${esc(curName(d.cur))}</small><i>›</i></button></div>
    <button class="cta" data-act="setup-done">${eT('Get started')}</button>
    <p class="note c">${eT('You can change all of this later in Settings.')}</p></main>`;
}
function finishSetup() {
  const d = S.ui.setupDraft || {}, name = (d.name || '').trim(), m = me(), pb = personalBook();
  if (name && m) put('people', { ...m, name });
  if (pb && d.cur && pb.currency !== d.cur) changeCurrency(PERSONAL_ID, d.cur);
  S.meta.lang = LANG; S.meta.setup = true; persist(); S.ui.setupDraft = null; render(); toast(T("You're all set"));
}
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.id === 'sn') { e.preventDefault(); finishSetup(); } });
document.addEventListener('input', e => { if (e.target && e.target.id === 'sn') { if (!S.ui.setupDraft) S.ui.setupDraft = { name: '', cur: localeCurrency() }; S.ui.setupDraft.name = e.target.value; } });

let renderedDay = '';
function render() {
  const app = $('#app'); if (!app) return;
  if (!me()) ensureMe();
  if (needsSetup()) { app.innerHTML = setupView(); return; }
  if (S.ui.view === 'book') {                       // book deleted here or on another device → go home
    const bk = S.doc.books[S.ui.bookId];
    if (!bk || bk.deleted) { S.ui.view = 'home'; S.ui.bookId = null; if (location.hash) history.replaceState(null, '', location.pathname + location.search); }
  }
  const old = $('#addm'), typing = old && old.dataset.book === S.ui.bookId     // a redraw must not eat half-typed text
    ? { value: old.value, focus: document.activeElement === old, from: old.selectionStart, to: old.selectionEnd } : null;
  renderedDay = isoDay(Date.now());
  cached(() => {
    try { const pb = S.ui.view === 'book' && S.doc.books[S.ui.bookId]; app.innerHTML = S.ui.view === 'insights' ? insightsView() : pb ? (pb.personal ? personalView(pb) : bookView()) : homeView(); }
    catch (e) { console.error('render', e); app.innerHTML = `<div class="empty"><div class="ico">⚠️</div><b>${eT("Something went wrong")}</b><p>${eT("Your data is safe on this device")}.</p><button class="btn sm" onclick="location.hash='';location.reload()">${eT("Reload")}</button></div>`; }
    paintStatus(); fitAmounts(); wireSlides();
  });
  const inp = typing && $('#addm');
  if (inp) { inp.value = typing.value; if (typing.focus) { inp.focus(); inp.setSelectionRange(typing.from, typing.to); } }
}
const money = (v, cur, signed) => (signed && v > 0 ? '+' : '') + fmt(v, cur).replace(/^-/, '−');
/* Amounts are never cut off: one still too wide for its box, after the layout has wrapped what it can, is drawn smaller. */
function fitAmounts() {
  for (const el of document.querySelectorAll('.hero-n, .hero-row b, .qm b, .loan-n b, .stat-grid b')) {
    el.style.fontSize = '';
    if (el.scrollWidth <= el.clientWidth) continue;
    let px = parseFloat(getComputedStyle(el).fontSize);
    while (el.scrollWidth > el.clientWidth && px > 10) el.style.fontSize = --px + 'px';
  }
}


const cap = x => x.charAt(0).toUpperCase() + x.slice(1);
const whoName = id => (me() && id === me().id) ? T('you') : pname(id);
function recurringBlock(b) {
  const cur = b.personal ? viewCurrency() : b.currency;
  const ts = live('entries').filter(e => e.bookId === b.id && e.repeat && PERIOD[e.repeat] && (!b.personal || entryCur(e) === cur));
  if (!ts.length) return '';
  const sum = f => Math.round(ts.filter(f).reduce((s, t) => s + perMonth(t), 0)), inc = sum(t => t.type === 'income'), exp = sum(t => t.type !== 'income');
  const parts = []; if (inc) parts.push('+' + fmt(inc, cur)); if (exp || !inc) parts.push((inc ? '−' : '') + fmt(exp, cur));
  return `<div class="sec-h">${eT('Recurring · {amt}/mo', { amt: parts.join(' · ') })}</div>` + ts.map(t => `<button class="tx rec" data-act="edit-entry" data-id="${esc(t.id)}"><span class="tx-ico">${t.type === 'income' ? esc(t.cat || '💼') : '🔁'}</span>
    <span class="tx-mid"><b>${esc(t.desc)}</b><small>${eT('Every {period} · next {date}', { period: T(PERIOD[t.repeat]), date: shortDate(nextDue(t)) })}</small></span><span class="tx-end">${t.type === 'income' ? `<b class="pos">+${fmt(t.amount, cur)}</b><small>${eT("income")}</small>` : `<b>${fmt(t.amount, cur)}</b><small>${b.personal ? eT('expense') : eT('{who} pays', { who: pname(t.paidBy) })}</small>`}</span></button>`).join('') + `<div class="sec-h">${eT("Activity")}</div>`;
}
function loansBlock(b) {
  const rs = loanReport(b.id), cur = b.currency; if (!rs.length) return '';
  const open = rs.filter(r => !r.settled), done = rs.filter(r => r.settled);
  const chip = r => !r.due ? '' : r.overdue ? `<span class="chip-b neg">${eT('Overdue {n}d', { n: -r.daysLeft })}</span>` : r.daysLeft <= 7 ? `<span class="chip-b warn">${esc(r.daysLeft === 0 ? T('Due today') : T('Due in {n}d', { n: r.daysLeft }))}</span>` : `<span class="chip-b zero">${eT('Due {date}', { date: shortDate(r.due) })}</span>`;
  const card = r => `<div class="loan"><div class="loan-h"><span class="tx-ico">💸</span><div class="grow"><b>${esc(r.entry.desc)}</b>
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
  if (!best) return '';
  const { r, b } = best, title = loanTitle(r, m);
  return `<button class="banner due" data-act="open-loans" data-id="${esc(b.id)}"><span>⏰</span><span><b>${esc(title)}</b><small>${fmt(r.out + r.intDebt, b.currency)} · ${esc(b.name)}</small></span><i>›</i></button>`;
}


/* ───────────────────────── dashboard: quick info + recent activity ───────────────────────── */
function dashData() {
  const today = isoDay(Date.now()), wk = isoDay(Date.now() - 6 * 864e5), cur = primaryCurrency(), m = me();
  let t = 0, w = 0;
  for (const r of costRows(cur)) { if (!r.cost) continue; if (r.date === today) t += r.cost; if (r.date >= wk && r.date <= today) w += r.cost; }
  let next = null; const horizon = isoDay(Date.now() + 30 * 864e5), from = isoDay(Date.now() - 864e5);
  for (const e of live('entries')) {
    if (!e.repeat || !PERIOD[e.repeat] || e.type === 'income' || e.type === 'transfer') continue;
    const b = S.doc.books[e.bookId]; if (!b || b.deleted || entryCur(e) !== cur) continue;
    const mine = b.personal ? e.amount : ((m && e.split[m.id]) || 0); if (!mine) continue;
    const d = nextDue(e, from); if (d && d <= horizon && (!next || d < next.d)) next = { d, e, mine, cur };
  }
  const any = live('entries').length > 0 || live('books').some(b => !b.personal);
  return { cur, t, w, next, any, nw: any ? insightsData().netWorth : null };
}
function quickView() {
  const D = dashData(), cur = D.cur;
  const tile = (ico, label, val, sub, attrs, ph) => `<${attrs ? 'button' : 'div'} class="qt ${ph ? 'ph' : ''}" ${attrs || ''}><span class="qi">${ICONS[ico]}</span><span class="qm"><small>${esc(label)}</small><b>${val}</b><em>${esc(sub)}</em></span></${attrs ? 'button' : 'div'}>`;
  const none = !D.any;
  return `<div class="sec-h">${eT('At a glance')}</div><div class="qgrid">
    ${tile('today', T('Today'), none ? '—' : esc(fmt(D.t, cur)), D.t ? T('spent so far') : T('Nothing spent yet'), 'data-act="open-personal"', none)}
    ${tile('week', T('This week'), none ? '—' : esc(fmt(D.w, cur)), T('last 7 days'), 'data-act="open-personal"', none)}
    ${tile('bill', T('Next bill'), D.next ? esc(fmt(D.next.mine, D.next.cur)) : '—', D.next ? D.next.e.desc + ' · ' + shortDate(D.next.d) : T('No bills coming up'), D.next ? `data-act="edit-entry" data-id="${esc(D.next.e.id)}"` : '', !D.next)}
    ${tile('worth', T('Net worth'), D.nw === null ? '—' : esc(money(D.nw, cur)), T('My money + shared books'), 'data-act="open-insights"', none)}</div>`;
}
function recentView() {
  const m = me(), list = live('entries').sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 5);
  if (!list.length) return `<div class="sec-h">${eT('Recent activity')}</div><div class="card empty-art">${art('receipt')}<b>${eT('Your latest entries will show up here')}</b><p>${eT(window.SB_VOICE_BUTTON ? 'Tap Add or the mic to start' : 'Tap Add to start')}</p></div>`;
  return `<div class="sec-h">${eT('Recent activity')}</div><div class="card pad recent">` + list.map(e => {
    const b = S.doc.books[e.bookId] || {}, cur = entryCur(e) || primaryCurrency(), isS = e.type === 'settle', inc = e.type === 'income', isT = e.type === 'transfer';
    const mn = b.personal ? (inc ? e.amount : -e.amount) : (m ? (e.paidBy === m.id ? e.amount : 0) - (e.split[m.id] || 0) : 0);
    const right = isT ? `<b class="muted">${fmt(e.amount, cur)}</b>` : mn === 0 ? `<span class="muted">—</span>` : `<b class="${mn > 0 ? 'pos' : 'neg'}">${mn > 0 ? '+' : '−'}${fmt(Math.abs(mn), cur)}</b>`;
    const where = isT ? transferRoute(e) : b.personal ? (accountList().length > 1 ? accountName(accountOf(e)) : T('My money')) : (b.name || '');
    return `<button class="mrow link-row" data-act="edit-entry" data-id="${esc(e.id)}"><span class="tx-ico sm ${isS || inc || isT ? 'pay' : ''}">${isS ? '🤝' : isT ? '🔁' : esc(e.cat || (inc ? '💼' : '🧾'))}</span>
      <div class="grow"><b>${esc(isS ? T('Payment') : (e.desc || (isT ? T('Transfer') : T(inc ? 'Income' : 'Expense'))))}</b><br><small class="muted">${esc(where)} · ${esc(dayLabel(e.date))}</small></div><span>${right}</span></button>`;
  }).join('') + `</div>`;
}

function mySlide(pb) {
  if (!pb) return '';
  const cur = viewCurrency(), ym = isoDay(Date.now()).slice(0, 7), st = monthStats(pb.id, ym, cur);
  return `<section class="hero alt"><div class="hero-l">${eT('My money')} · ${new Date().toLocaleDateString(LOC(), { month: 'long' })}</div>
    <div class="hero-n ${st.net < 0 ? 'neg' : ''}">${money(st.net, cur, true)}</div><div class="hero-s">${eT("left this month")}</div>
    <div class="hero-row"><div><span class="dot pos"></span>${eT("Income")}<b>${fmt(st.inc, cur)}</b></div><div><span class="dot neg"></span>${eT("Spent")}<b>${fmt(st.exp, cur)}</b></div></div>
    ${bookEntries(pb.id).length ? '' : `<div class="hero-ph">${art('spark')}<span>${eT('Add your first income or expense')}</span></div>`}
    <div class="hero-links"><button data-act="open-personal">${eT("Activity")} ›</button><button data-act="open-insights">${eT("Net worth & insights")} ›</button></div></section>`;
}
function homeView() {
  const m = me(), books = live('books').filter(b => !b.personal).sort((a, b) => b.updatedAt - a.updatedAt), tot = {}, pb = personalBook();
  const cards = books.map(b => {
    const net = netBalances(b.id), mine = m ? (net[m.id] || 0) : 0;
    (tot[b.currency] = tot[b.currency] || { owed: 0, owe: 0 })[mine > 0 ? 'owed' : 'owe'] += Math.abs(mine);
    const chip = Math.abs(mine) < 1 ? `<span class="chip-b zero">${eT("Settled")}</span>` : mine > 0 ? `<span class="chip-b pos">+${fmt(mine, b.currency)}</span>` : `<span class="chip-b neg">−${fmt(-mine, b.currency)}</span>`;
    return `<button class="bk" data-act="open-book" data-id="${esc(b.id)}"><span class="bk-ico">${esc(b.emoji || '📒')}</span>
      <span class="bk-mid"><b>${esc(b.name)}</b>${avStack(b.memberIds)}</span>${chip}</button>`;
  }).join('');
  const si = S.ui.slide == null ? ((!books.length && pb && bookEntries(PERSONAL_ID).length) ? 1 : 0) : S.ui.slide;
  const cnt = {}; books.forEach(b => cnt[b.currency] = (cnt[b.currency] || 0) + 1);
  const cur = Object.keys(tot).sort((x, y) => cnt[y] - cnt[x]);   // most-used currency leads
  const hero = cur.length ? (() => {
    const netOf = c => tot[c].owed - tot[c].owe, c0 = cur[0], n0 = netOf(c0);
    return `<section class="hero"><div class="hero-l">${eT("Overall balance")}</div>
      <div class="hero-n ${n0 < 0 ? 'neg' : ''}">${money(n0, c0, true)}</div>
      <div class="hero-s">${n0 === 0 ? T("You are all settled up") : n0 > 0 ? T('in your favour across all books') : T('you owe across all books')}${cur.slice(1).map(c => ` · ${money(netOf(c), c, true)}`).join('')}</div>
      <div class="hero-row"><div><span class="dot pos"></span>${eT('Owed to you')}${cur.filter(c => tot[c].owed).map(c => `<b>${fmt(tot[c].owed, c)}</b>`).join('') || '<b>—</b>'}</div>
      <div><span class="dot neg"></span>${eT('You owe')}${cur.filter(c => tot[c].owe).map(c => `<b>${fmt(tot[c].owe, c)}</b>`).join('') || '<b>—</b>'}</div></div>
      <div class="hero-links"><button data-act="open-insights">${eT("Net worth & insights")} ›</button></div></section>`;
  })() : (pb && bookEntries(PERSONAL_ID).length) ? `<section class="hero soft"><div class="hero-art">${art('split')}</div><div class="hero-l">${eT("Shared balances")}</div><div class="hero-t">${eT("Split costs with friends")}</div>
      <p class="hero-p">${eT("Make a book for a trip, your flat or a group — add expenses and see who owes who")}.</p><div class="hero-links"><button data-act="new-book">＋ ${eT("New shared book")}</button><button data-act="open-insights">${eT("Net worth & insights")} ›</button></div></section>` : `<section class="hero welcome"><div class="hero-l">${eT("Welcome to SplitBook")}</div><div class="hero-t">${eT("Your money")},<br>${eT("on your own terms")}.</div>
      <ol class="steps"><li><i>1</i>${hT('Add income & expenses to {mm}', { mm: '<b>' + eT('My money') + '</b>' })}</li><li><i>2</i>${eT("Make a book to split costs with others")}</li><li><i>3</i>${eT("See who owes who and settle up")}</li></ol>
      <div class="hero-links"><button data-act="quick-add">＋ ${eT("Add")}</button><button data-act="new-book">＋ ${eT("New shared book")}</button></div>
</section>`;
  const backup = (S.meta.wasSignedIn || !clientId()) ? '' : `<button class="banner" data-act="settings"><span>☁️</span><span><b>${eT("Back up to Google Drive")}</b><small>${eT("Sync across devices. Works offline")}.</small></span><i>›</i></button>`;
  const name = (m && m.name !== 'Me' && m.name) || '';
  return `<header class="top"><div>${name ? `<small>${eT("Hi")},</small><h1>${esc(name)} 👋</h1>` : `<h1>${eT("Welcome")} 👋</h1>`}</div>${statusPill()}
      <button class="iconbtn" data-act="open-insights" aria-label="${eT("Net worth and insights")}">📊</button><button class="iconbtn" data-act="settings" aria-label="${eT("Settings")}">${m ? avatar(m.id) : '⚙️'}</button></header>
    <main><div class="sl-tabs" role="tablist"><button data-act="slide" data-i="0" class="${si === 0 ? 'on' : ''}">${eT("Overall")}</button><button data-act="slide" data-i="1" class="${si === 1 ? 'on' : ''}">${eT("My money")}</button></div>
      <div class="slides" id="slides"><div class="slide">${hero}</div><div class="slide">${mySlide(pb)}</div></div>${curSwitch()}${dueBanner()}${backup}${quickView()}${recentView()}<div class="sec-h">${eT("Shared books")}</div><div class="list">${cards}<button class="bk new" data-act="new-book"><span class="bk-ico">＋</span><span class="bk-mid"><b>${books.length ? T("New book") : T("New shared book")}</b>${books.length ? '' : '<small class="muted">' + eT('Split costs with friends, a trip, your flat…') + '</small>'}</span></button></div></main>
    <div class="fabs">${window.SB_VOICE_BUTTON ? `<button class="micfab" data-act="voice" aria-label="${eT('Add by voice')}">🎤</button>` : ''}<button class="fab" data-act="quick-add" aria-label="${eT("Add")}"><i>＋</i><span>${eT("Add")}</span></button></div>`;
}

function openAccounts() { S.ui.tab = 'accounts'; if (location.hash === '#book/' + PERSONAL_ID) render(); else go('book/' + PERSONAL_ID); }
function personalRow(e, cur) {
  if (e.type === 'transfer') {
    const a = transferAmount(e, cur);
    return `<button class="tx" data-act="edit-entry" data-id="${esc(e.id)}"><span class="tx-ico pay">🔁</span><span class="tx-mid"><b>${esc(e.desc || T('Transfer'))}</b><small>${esc(transferRoute(e))}${rcMark(e)}</small></span>
      <span class="tx-end"><b class="muted">${a.main}</b>${a.other ? `<small class="muted">${a.other}</small>` : ''}</span></button>`;
  }
  const inc = e.type === 'income';
  return `<button class="tx" data-act="edit-entry" data-id="${esc(e.id)}"><span class="tx-ico ${inc ? 'pay' : ''}">${esc(e.cat || (inc ? '💼' : '🧾'))}</span>
    <span class="tx-mid"><b>${esc(e.desc || (inc ? T('Income') : T('Expense')))}</b><small>${esc(catName(e.cat) || (inc ? T('Income') : T('Expense')))}${accountList().length > 1 ? ' · ' + esc(accountName(accountOf(e))) : ''}${e.fromRule || e.repeat ? ' · 🔁' : ''}${rcMark(e)}</small></span>
    <span class="tx-end"><b class="${inc ? 'pos' : 'neg'}">${inc ? '+' : '−'}${fmt(e.amount, cur)}</b></span></button>`;
}
function personalView(b) {
  const cur = viewCurrency(), tab = ['summary', 'accounts'].includes(S.ui.tab) ? S.ui.tab : 'entries';
  const only = accountById(S.ui.acc), es = bookEntries(b.id).filter(e => only ? touchesAcc(e, only.id) : touchesCur(e, cur));
  const ym = isoDay(Date.now()).slice(0, 7), st = monthStats(b.id, ym, cur);
  const hero = `<section class="hero compact"><div class="hero-l">${new Date().toLocaleDateString(LOC(), { month: 'long', year: 'numeric' })}</div>
    <div class="hero-n ${st.net < 0 ? 'neg' : ''}">${money(st.net, cur, true)}</div><div class="hero-s">${eT("income minus spending this month")}</div>
    <div class="hero-row"><div><span class="dot pos"></span>${eT("Income")}<b>${fmt(st.inc, cur)}</b></div><div><span class="dot neg"></span>${eT("Spent")}<b>${fmt(st.exp, cur)}</b></div><div>${eT("Balance")}<b>${money(balanceOf(cur), cur)}</b></div></div></section>`;
  const tabs = [['entries', T("Activity")], ['accounts', T("Accounts")], ['summary', T("Summary")]].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}">${l}</button>`).join('');
  let body = '';
  if (tab === 'accounts') body = accountsTab();
  else if (tab === 'entries') {
    let last = '';
    body = es.length ? es.slice(0, S.ui.limit).map(e => {
      const day = dayLabel(e.date), head = day !== last ? `<div class="day">${day}</div>` : ''; last = day;
      return head + personalRow(e, cur);
    }).join('') + (es.length > S.ui.limit ? `<button class="btn more" data-act="more">${eT('Show older · {n} more', { n: es.length - S.ui.limit })}</button>` : '')
      : `<div class="empty"><div class="ico">👛</div><b>${eT("Nothing here yet")}</b><p>${hT('Tap {add} to record your first income or expense.', { add: '<b>' + eT('Add') + '</b>' })}</p></div>`;
    const filter = only ? `<button class="banner" data-act="clear-acc"><span>${typeIcon(only.type)}</span><span><b>${esc(accountName(only))}</b><small>${money(accountBalances()[only.id], only.currency)}</small></span><i>✕</i></button>` : '';
    body = filter + transferBanner() + (only ? '' : recurringBlock(b)) + body;
  } else {
    const months = [];
    for (let i = 5; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); const k = ymd(d).slice(0, 7); months.push({ k, label: d.toLocaleDateString(LOC(), { month: 'short' }), ...monthStats(b.id, k, cur) }); }
    const max = Math.max(1, ...months.flatMap(m => [m.inc, m.exp]));
    const cats = {}; bookEntries(b.id).filter(e => e.type === 'expense' && e.date.startsWith(ym) && entryCur(e) === cur).forEach(e => { const k = catName(e.cat) || 'Other'; (cats[k] = cats[k] || { v: 0, ico: e.cat || '🧾' }).v += e.amount; });
    const top = Object.entries(cats).sort((a, c) => c[1].v - a[1].v), tot = top.reduce((s, [, c]) => s + c.v, 0) || 1;
    body = `<div class="sec-h">${eT("Last 6 months")}</div><div class="card pad">${months.map(m => `<div class="mrow"><b>${m.label}</b><div class="bars"><i class="pos" style="width:${m.inc / max * 100}%"></i><i class="neg" style="width:${m.exp / max * 100}%"></i></div><span class="${m.net < 0 ? 'neg' : m.net > 0 ? 'pos' : 'muted'}">${m.net ? money(m.net, cur, true) : '—'}</span></div>`).join('')}</div>
      <div class="sec-h">${eT("Where it went this month")}</div>` + (top.length ? `<div class="card pad">${top.map(([name, c]) => `<div class="mrow cat"><span class="ci">${esc(c.ico)}</span><div class="grow"><div class="bal-top"><b>${esc(name)}</b><span>${fmt(c.v, cur)}</span></div><div class="bar"><i class="neg" style="width:${c.v / tot * 100}%"></i></div></div><small class="muted">${Math.round(c.v / tot * 100)}%</small></div>`).join('')}</div>`
      : `<div class="empty small"><b>${eT("No spending yet this month")}</b></div>`);
  }
  return `<header class="top"><button class="iconbtn" data-act="back" aria-label="${eT("Back")}">‹</button><div class="grow"><h1>👛 ${eT("My money")}</h1></div>${statusPill()}
    <button class="iconbtn" data-act="settings" aria-label="${eT("Settings")}">⚙️</button></header>
    <main>${curSwitch()}${hero}<div class="tabs" role="tablist">${tabs}</div>${body}</main>
    <div class="fabs">${window.SB_VOICE_BUTTON ? `<button class="micfab" data-act="voice" aria-label="${eT('Add by voice')}">🎤</button>` : ''}<button class="fab" data-act="new-entry" aria-label="${eT("Add")}"><i>＋</i><span>${eT("Add")}</span></button></div>`;
}

function bookView() {
  const b = S.doc.books[S.ui.bookId], m = me(), cur = b.currency, tab = ['entries', 'balances', 'members'].includes(S.ui.tab) ? S.ui.tab : 'entries';
  const net = netBalances(b.id), mine = m ? (net[m.id] || 0) : 0, es = bookEntries(b.id);
  const spent = es.filter(e => e.type !== 'settle').reduce((s, e) => s + e.amount, 0);
  const myShare = m ? es.filter(e => e.type !== 'settle').reduce((s, e) => s + (e.split[m.id] || 0), 0) : 0;
  const hero = `<section class="hero compact"><div class="hero-l">${eT("Your balance")}</div>
    <div class="hero-n ${mine < 0 ? 'neg' : ''}">${Math.abs(mine) < 1 ? T("Settled up ✓") : money(mine, cur, true)}</div>
    <div class="hero-s">${Math.abs(mine) < 1 ? T("Nobody owes anything") : mine > 0 ? T('you are owed') : T('you owe')}</div>
    <div class="hero-row"><div>${eT("Group spending")}<b>${fmt(spent, cur)}</b></div><div>${eT("Your share")}<b>${fmt(myShare, cur)}</b></div></div></section>`;
  const tabs = [['entries', T("Activity")], ['balances', T("Balances")], ['members', T("People")]].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}">${l}</button>`).join('');
  let body = '';
  if (tab === 'entries') {
    let last = '';
    body = es.length ? es.slice(0, S.ui.limit).map(e => {
      const day = dayLabel(e.date), head = day !== last ? `<div class="day">${day}</div>` : ''; last = day;
      const mn = m ? (e.paidBy === m.id ? e.amount : 0) - (e.split[m.id] || 0) : 0;
      const isS = e.type === 'settle';
      const sub = isS ? eT('{a} paid {b}', { a: pname(e.paidBy), b: pname(Object.keys(e.split)[0]) }) : eT('{a} paid {b}', { a: pname(e.paidBy), b: fmt(e.amount, cur) });
      const right = mn === 0 ? `<small class="muted">${eT("not involved")}</small>` : `<b class="${mn > 0 ? 'pos' : 'neg'}">${mn > 0 ? '+' : '−'}${fmt(Math.abs(mn), cur)}</b><small>${esc(mn > 0 ? T('you lent') : T('you borrowed'))}</small>`;
      return head + `<button class="tx" data-act="edit-entry" data-id="${esc(e.id)}"><span class="tx-ico ${isS ? 'pay' : ''}">${isS ? '🤝' : esc(e.cat || '🧾')}</span>
        <span class="tx-mid"><b>${esc(isS ? T('Payment') : (e.desc || T('Expense')))}</b><small>${sub}${rcMark(e)}</small></span><span class="tx-end">${right}</span></button>`;
    }).join('') + (es.length > S.ui.limit ? `<button class="btn more" data-act="more">${eT('Show older · {n} more', { n: es.length - S.ui.limit })}</button>` : '') : `<div class="empty"><div class="ico">🧾</div><b>${eT("Nothing here yet")}</b><p>${eT("Record the first shared expense")}.</p><button class="btn sm" data-act="new-entry">＋ ${eT("Add expense")}</button></div>`;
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
      `<div class="empty small"><div class="ico">🎉</div><b>${eT("All settled up")}</b></div>`);
  } else {
    const ids = b.memberIds.filter(i => person(i) && !person(i).deleted);
    body = `<div class="card pad">${ids.map(i => `<div class="bal">${avatar(i)}<div class="bal-mid"><b>${esc(pname(i))}</b></div></div>`).join('')}</div>
      <div class="addrow"><input id="addm" data-book="${esc(b.id)}" placeholder="${eT("Add someone to this book…")}" maxlength="40" autocomplete="off"><button class="btn" data-act="add-member">${eT("Add")}</button></div>
      <div class="btns two"><button class="btn" data-act="edit-book">✏️ ${eT("Edit book")}</button><button class="btn danger" data-act="del-book">🗑 ${eT("Delete")}</button></div>`;
  }
  if (tab === 'entries') body = recurringBlock(b) + body;
  return `<header class="top"><button class="iconbtn" data-act="back" aria-label="${eT("Back")}">‹</button><div class="grow"><h1>${esc(b.emoji || '📒')} ${esc(b.name)}</h1></div>${statusPill()}
    <button class="iconbtn" data-act="settings" aria-label="${eT("Settings")}">⚙️</button></header>
    <main>${hero}<div class="tabs" role="tablist">${tabs}</div>${body}</main>
    ${tab === 'entries' || tab === 'balances' ? `<div class="fabs">${window.SB_VOICE_BUTTON ? `<button class="micfab" data-act="voice" aria-label="${eT('Add by voice')}">🎤</button>` : ''}<button class="fab" data-act="new-entry" aria-label="${eT("Add expense")}"><i>＋</i><span>${eT("Add expense")}</span></button></div>` : ''}`;
}

/* ───────────────────────── dashboard slider ───────────────────────── */
function slideStep(el) { const f = el.firstElementChild; return f ? f.getBoundingClientRect().width + 12 : 0; }
function wireSlides() {
  const el = $('#slides'); if (!el) return;
  const si = S.ui.slide == null ? ((!live('books').filter(b => !b.personal).length && personalBook() && bookEntries(PERSONAL_ID).length) ? 1 : 0) : S.ui.slide;
  el.scrollLeft = si * slideStep(el);
  let raf = 0;
  el.addEventListener('scroll', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const i = Math.round(el.scrollLeft / (slideStep(el) || 1));
      document.querySelectorAll('.sl-tabs button').forEach((b, k) => b.classList.toggle('on', k === i));
      if (S.ui.slide !== i) { S.ui.slide = i; try { localStorage.setItem('sb.slide', JSON.stringify(i)); } catch {} }
    });
  }, { passive: true });
}

/* ---- share balances ---- */
const buzz = () => { try { navigator.vibrate && navigator.vibrate(12); } catch {} };
async function shareSummary() {
  const b = S.doc.books[S.ui.bookId], debts = simplify(netBalances(b.id));
  const m = me(), line = d => '• ' + (m && d.from === m.id ? T('I owe {b} {amt}', { b: pname(d.to), amt: fmt(d.amt, b.currency) }) : m && d.to === m.id ? T('{a} owes me {amt}', { a: pname(d.from), amt: fmt(d.amt, b.currency) }) : T('{a} owes {b} {amt}', { a: pname(d.from), b: pname(d.to), amt: fmt(d.amt, b.currency) }));
  const text = `${b.emoji || '📒'} ${T('{book} — who owes who', { book: b.name })}\n` + (debts.length ? debts.map(line).join('\n') : T('All settled up 🎉'));
  try { if (navigator.share) { await navigator.share({ text }); return; } await navigator.clipboard.writeText(text); toast(T('Summary copied')); } catch { /* cancelled */ }
}
