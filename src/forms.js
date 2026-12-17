/* SplitBook – Bottom sheets: the book form and the entry form. */
'use strict';

/* ───────────────────────── UI: sheets ───────────────────────── */
let sheetCleanup = null;
const hideToast = () => { const t = $('#toast'); if (t) t.classList.remove('show'); };
function openSheet(html) {
  closeSheet(); hideToast();   // a lingering toast (e.g. Undo) must never cover the new sheet's buttons
  const o = document.createElement('div'); o.className = 'overlay';
  o.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  o.addEventListener('pointerdown', e => { if (e.target === o) closeSheet(); });
  document.body.appendChild(o); document.body.classList.add('noscroll'); return o;
}
function closeSheet() { if (sheetCleanup) { const f = sheetCleanup; sheetCleanup = null; f(); } const o = $('.overlay'); if (o) { o.remove(); document.body.classList.remove('noscroll'); } }
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; const top = [...document.querySelectorAll('.layer')].pop(); if (top) top._close(null); else closeSheet(); });

/* ---- book form ---- */
const REGION_CUR = { IN: 'INR', US: 'USD', GB: 'GBP', AU: 'AUD', CA: 'CAD', JP: 'JPY', SG: 'SGD', AE: 'AED', CH: 'CHF', CN: 'CNY', BR: 'BRL', ZA: 'ZAR', MX: 'MXN',
  DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', IE: 'EUR', PT: 'EUR', BE: 'EUR', AT: 'EUR', FI: 'EUR', GR: 'EUR', PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR',
  ID: 'IDR', MY: 'MYR', TH: 'THB', PH: 'PHP', VN: 'VND', KR: 'KRW', SA: 'SAR', QA: 'QAR', KW: 'KWD', OM: 'OMR', BH: 'BHD', NZ: 'NZD', SE: 'SEK', NO: 'NOK', DK: 'DKK',
  PL: 'PLN', TR: 'TRY', NG: 'NGN', KE: 'KES', EG: 'EGP', IL: 'ILS', RU: 'RUB', UA: 'UAH', CZ: 'CZK', HU: 'HUF', AR: 'ARS', CL: 'CLP', CO: 'COP', HK: 'HKD', TW: 'TWD' };
const localeCurrency = () => REGION_CUR[((navigator.language || '').split('-')[1] || '').toUpperCase()] || 'INR';
const EMOJIS = ['📒', '✈️', '🏠', '🍻', '🎉', '🏖️', '🚗', '🛒', '💼', '❤️'];
function bookSheet(id) {
  const ex = id && S.doc.books[id], m = me();
  const B = ex ? { ...ex, memberIds: [...ex.memberIds] } : { name: '', emoji: '📒', currency: viewCurrency(), memberIds: m ? [m.id] : [] };   // the currency being shown
  const o = openSheet('<div id="form"></div>'), root = $('#form', o);
  const keep = () => { if ($('#bn', o)) B.name = $('#bn', o).value; };
  const draw = () => {
    const people = live('people');
    root.innerHTML = `<div class="sh-head"><h2>${ex ? T("Edit book") : T("New book")}</h2><button class="iconbtn" data-x="close" aria-label="${eT("Close")}">${icon('close')}</button></div>
      <label class="field"><span>${eT("Name")}</span><input id="bn" value="${esc(B.name)}" placeholder="${eT("Goa trip, Flat 4B…")}" maxlength="60" autocomplete="off"></label>
      <div class="field"><span>${eT("Icon")}</span><div class="emojis">${EMOJIS.map(e => `<button data-x="emoji" data-v="${e}" class="${B.emoji === e ? 'on' : ''}">${e}</button>`).join('')}</div></div>
      <div class="field"><span>${eT("Currency")}</span><button class="curbtn" data-x="cur"><b>${esc(curTitle(B.currency))}</b><small>${esc(curName(B.currency))}</small>${icon('next')}</button>${ex ? '<p class="note">' + eT('Changing it keeps the same numbers — no exchange-rate conversion.') + '</p>' : ''}</div>
      <div class="field"><span>${eT("Who's in this book")}?</span><div class="pcs">${people.map(p => `<button class="pc ${B.memberIds.includes(p.id) ? 'on' : ''}" data-x="mem" data-v="${esc(p.id)}">${avatar(p.id, 'xs')}<span class="pn">${esc(p.isMe ? T('You') : p.name)}</span></button>`).join('')}</div>
      <div class="addrow"><input id="np" placeholder="${eT("Add someone new…")}" autocomplete="off"><button class="btn" data-x="addp">${eT("Add")}</button></div></div>
      <div class="btns"><button class="cta" data-x="save">${ex ? T("Save changes") : T("Create book")}</button>${ex ? `<button class="btn danger" data-x="del" aria-label="${eT('Delete')}">${icon('trash')}</button>` : ''}</div>`;
  };
  draw();
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'np') { e.preventDefault(); root.querySelector('[data-x=addp]').click(); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x; keep();
    if (x === 'close') closeSheet();
    else if (x === 'emoji') { B.emoji = t.dataset.v; draw(); }
    else if (x === 'cur') { pickCurrency(B.currency).then(c => { if (c) { B.currency = c; draw(); } }); }
    else if (x === 'mem') {
      const v = t.dataset.v, i = B.memberIds.indexOf(v), why = i >= 0 && ex && whyKeepMember(ex.id, v);
      if (why) return toast(why);
      i < 0 ? B.memberIds.push(v) : B.memberIds.splice(i, 1); draw();
    }
    else if (x === 'del') deleteBook(ex.id);
    else if (x === 'addp') { const n = $('#np', o).value.trim(); if (!n) return; const p = { id: uid(), name: n, createdAt: now() }; put('people', p); B.memberIds.push(p.id); draw(); $('#np', o).focus(); }
    else if (x === 'save') {
      if (!B.name.trim()) return toast(T('Give the book a name'));
      if (B.memberIds.length < 1) return toast(T('Add at least one person'));
      const book = { ...B, name: B.name.trim(), id: ex ? ex.id : uid(), createdAt: ex ? ex.createdAt : now() };
      if (ex && ex.currency !== book.currency) { changeCurrency(ex.id, book.currency); book.updatedAt = now(); }
      put('books', { ...book, ...(ex ? { currency: S.doc.books[ex.id].currency } : {}) }); closeSheet(); if (!ex) go('book/' + book.id); toast(T(ex ? 'Book updated' : 'Book created'));
    }
  });
  if (!ex) setTimeout(() => $('#bn', o) && $('#bn', o).focus(), 60);
}

/* Asks first; the settings stay open unless the answer is yes. */
async function deleteBook(id) {
  const old = S.doc.books[id], ens = bookEntries(id);
  if (!(await askConfirm({ title: T('Delete “{name}”?', { name: old.name }), message: Tn(ens.length, 'This removes the book and its {n} entry on all your devices. You can undo right after.', 'This removes the book and its {n} entries on all your devices. You can undo right after.'), ok: T('Delete'), danger: true }))) return;
  closeSheet();
  const t = now();
  ens.forEach(en => { S.doc.entries[en.id] = { id: en.id, deleted: true, updatedAt: t, bookId: id }; });
  S.doc.books[id] = { id, deleted: true, updatedAt: t };
  S.ui.view = 'home'; S.ui.bookId = null; history.replaceState(null, '', location.pathname + location.search); touched();
  toast(T('Book deleted'), () => { put('books', old); ens.forEach(en => put('entries', en)); toast(T('Restored')); });
}

function whyKeepMember(bookId, id) {                // a reason this person cannot leave the book yet, or ''
  if (netBalances(bookId)[id]) return T('{name} still has a balance in this book. Settle up first.', { name: pname(id) });
  if (bookEntries(bookId).some(e => e.repeat && (e.paidBy === id || id in e.split))) return T('{name} is part of a repeating entry. Change or stop it first.', { name: pname(id) });
  return '';
}

/* ---- add / edit entry (quick-add) ---- */
function entrySheet(entryId, preset, bookId) {
  const ex = entryId && S.doc.entries[entryId];
  const linked = owingOf(ex); if (linked) return owingMove(linked.id, null, ex.id);      // money to or from a person has its own form
  const held = assetOf(ex); if (held) return assetMove(held.id, null, ex.id);             // so does money to or from an asset
  let bid = ex ? ex.bookId : (bookId || S.ui.bookId || (live('books')[0] || {}).id);
  const found = bid && S.doc.books[bid];
  if (!found || found.deleted || (ex && ex.deleted)) return toast(T('Create a book first'));
  let b, cur, members;
  /* In "My money" the account being used decides the currency. */
  const accOf = id => accountList().find(a => a.id === id) || mainAccount(viewCurrency());
  const startAccount = () => {
    if (ex && ex.bookId === PERSONAL_ID) return accountOf(ex).id;
    const wanted = accountById((preset && preset.accountId) || S.ui.acc); if (wanted && !isClosed(wanted)) return wanted.id;
    let last = null; try { last = accountById(localStorage.getItem('sb.acc')); } catch {}
    if (last && !isClosed(last) && last.currency === viewCurrency()) return last.id;
    const main = mainAccount(viewCurrency()); return (isClosed(main) && openAccounts().find(a => a.currency === main.currency) || main).id;
  };
  let accId = startAccount();
  const pickTo = from => { const list = openAccounts().filter(a => a.id !== from), same = list.filter(a => a.currency === accOf(from).currency); return (same[0] || list[0] || {}).id || ''; };
  const setBook = id => {
    bid = id; b = S.doc.books[id]; cur = b.personal ? accOf(accId).currency : b.currency;
    const used = ex && ex.bookId === id ? [ex.paidBy, ...Object.keys(ex.split)] : [];       // people on this entry stay editable
    members = b.personal ? [me().id] : [...new Set([...b.memberIds, ...used])].filter(i => person(i) && !person(i).deleted);
  };
  setBook(bid);
  const m = me();
  const defPayer = () => (m && members.includes(m.id)) ? m.id : members[0];
  const E = ex ? { type: ex.type, desc: ex.desc, amount: toInput(ex.amount, cur), paidBy: ex.paidBy, date: ex.date, cat: ex.cat || '🧾', note: ex.note || '',
      method: ex.method || 'exact', sel: Object.keys(ex.split), vals: {}, custom: (ex.method || 'exact') !== 'equal' }
    : { type: 'expense', desc: '', amount: '', paidBy: defPayer(), date: isoDay(Date.now()), cat: '🧾', note: '', method: 'equal', sel: [...members], vals: {}, custom: false };
  if (ex) for (const [p, c] of Object.entries(ex.split)) E.vals[p] = (ex.method === 'percent' || ex.method === 'shares') ? ((ex.vals && ex.vals[p]) ?? '') : toInput(c, cur);
  if (ex && ex.type === 'expense' && ex.method === 'equal') E.custom = false;
  E.receipts = ex && ex.receipts ? ex.receipts.map(r => ({ ...r })) : []; E.fresh = [];
  const wasTransfer = !!ex && ex.type === 'transfer';
  E.toAccountId = wasTransfer ? ex.toAccountId : ''; E.toAmount = wasTransfer ? toInput(ex.toAmount, accOf(ex.toAccountId).currency) : ''; E.matchId = '';
  const toAcc = () => E.toAccountId ? accOf(E.toAccountId) : null;
  const received = () => { const to = toAcc(); return !to ? 0 : to.currency === cur ? amt() : parseMoney(E.toAmount, to.currency); };
  /* Entries that look like the other half of this one: money moving the opposite way, in another account, within a few days. */
  const matches = () => !ex || wasTransfer || ex.bookId !== PERSONAL_ID ? [] : bookEntries(PERSONAL_ID)
    .filter(o => !o.owe && !o.asset && o.type === (ex.type === 'income' ? 'expense' : 'income') && accountOf(o).id !== accountOf(ex).id && Math.abs(daysBetween(o.date, ex.date)) <= 5)
    .sort((x, y) => Math.abs(daysBetween(x.date, ex.date)) - Math.abs(daysBetween(y.date, ex.date)) || Math.abs(x.amount - ex.amount) - Math.abs(y.amount - ex.amount)).slice(0, 6);
  let saved = false;
  E.repeat = ex ? (ex.repeat || '') : ''; E.rate = ex && ex.loan && ex.loan.rate ? String(ex.loan.rate) : ''; E.due = ex && ex.loan ? (ex.loan.due || '') : '';
  E.kind = ex && ex.with ? 'person' : 'own'; E.dir = ex && ex.with ? ex.dir : 'out'; E.personId = ex && ex.with ? ex.with : ''; E.purpose = ex && ex.with ? ex.purpose : 'backup';
  if (preset) Object.assign(E, preset);
  E.catTouched = !!ex || !!(preset && preset.cat && preset.cat !== '🧾'); E.catSuggested = false; E.asked = false;
  if (!E.catTouched && E.desc) { const g = guessCat(E.desc, E.type); if (g) { E.cat = g.cat; E.catSuggested = true; } }       // a category you chose is never changed by a guess
  E.more = !!(E.note || E.repeat || E.rate || E.due || E.custom || (ex && ex.fromRule));      // the quiet extras open by themselves when this entry already uses them
  const o = openSheet('<div id="form"></div>'), root = $('#form', o);
  sheetCleanup = () => { if (!saved) E.fresh.forEach(id => rcDB.del(id).catch(() => {})); };   // after openSheet, which runs the previous form's cleanup
  const amt = () => parseMoney(E.amount, cur);

  function compute() {
    const total = amt();
    if (b.personal && E.type === 'transfer' && E.kind === 'person') return { split: {}, ok: total > 0 && !!E.personId };
    if (b.personal && E.type === 'transfer') return { split: {}, ok: total > 0 && !!E.toAccountId && E.toAccountId !== accId && received() > 0 };
    if (b.personal) return { split: E.type === 'income' ? {} : { [members[0]]: total }, ok: total > 0 };
    if (E.type === 'settle') return { split: { [E.sel[0]]: total }, ok: !!E.sel[0] && E.sel[0] !== E.paidBy && total > 0 };
    if (!E.sel.length) return { split: {}, ok: false, msg: T('Pick at least one person') };
    if (E.method === 'equal') { const w = {}; E.sel.forEach(i => w[i] = 1); return { split: byWeights(total, w), ok: total > 0 }; }
    const negative = { split: {}, ok: false, msg: T('Amounts can’t be negative') };
    if (E.method === 'shares' || E.method === 'percent') {
      const w = {}; E.sel.forEach(i => w[i] = toNumber(E.vals[i]) || 0);
      if (Object.values(w).some(v => v < 0)) return negative;
      const s = Object.values(w).reduce((a, c) => a + c, 0);
      if (s <= 0) return { split: {}, ok: false, msg: T('Enter a value for each person') };
      if (E.method === 'percent' && Math.abs(s - 100) > 0.001) return { split: byWeights(total, w), ok: false, msg: T('Percentages add up to {n}% — need 100%', { n: +s.toFixed(2) }) };
      return { split: byWeights(total, w), ok: total > 0 };
    }
    const split = {}; let s = 0; E.sel.forEach(i => { split[i] = parseMoney(E.vals[i] || 0, cur); s += split[i]; });
    if (Object.values(split).some(v => v < 0)) return negative;
    const diff = total - s;
    return { split, ok: total > 0 && diff === 0, msg: diff === 0 ? '' : T(diff > 0 ? '{amt} left to assign' : '{amt} over the total', { amt: fmt(Math.abs(diff), cur) }) };
  }
  function updateCalc() {
    const c = compute(), total = amt();
    root.querySelectorAll('[data-calc]').forEach(el => { const i = el.dataset.calc; el.textContent = E.sel.includes(i) && total ? fmt(c.split[i] || 0, cur) : ''; });
    const h = $('#hint', root);
    if (h) {
      if (c.msg) { h.textContent = c.msg; h.className = 'hint bad'; }
      else if (isLoanForm() && total) { h.textContent = T('Lent {amt} to {who}', { amt: fmt(total, cur), who: pname(E.sel[0]) }); h.className = 'hint'; }
      else if (E.method === 'equal' && E.sel.length && total) { h.textContent = Tn(E.sel.length, '{amt} each · {n} person', '{amt} each · {n} people', { amt: fmt(Math.round(total / E.sel.length), cur) }); h.className = 'hint'; }
      else { h.textContent = ''; h.className = 'hint'; }
    }
    const rate = $('#rate', root), to = toAcc();
    if (rate) rate.textContent = total && received() > 0 ? T('1 {a} = {b}', { a: cur, b: new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }).format(major(received(), to.currency) / major(total, cur)) + ' ' + to.currency }) : '';
    const sb = $('#savebtn', root); if (sb) sb.textContent = (ex ? T("Save") : E.type === 'settle' ? T("Record payment") : E.type === 'transfer' ? T('Add transfer') : E.type === 'income' ? T("Add income") : isLoanForm() ? T("Add loan") : T("Add expense")) + (total ? ` · ${fmt(total, cur)}` : '');
  }
  const attachBtn = () => `<button class="attach" data-x="attach" aria-label="${eT('Receipts')}" aria-haspopup="dialog">${icon('clip')}${E.receipts.length ? `<em>${E.receipts.length}</em>` : ''}</button>`;
  const attachRow = () => `<button class="pick" data-x="attach" aria-haspopup="dialog"><span class="g">${icon('clip')}</span><span class="grow"><small>${eT('Receipts')}</small><b>${E.receipts.length ? esc(Tn(E.receipts.length, '{n} attached', '{n} attached')) : eT('Add photo or PDF')}</b></span><span class="ch" aria-hidden="true">+</span></button>`;
  const catRow = () => pickRow('pickcat', glyph(E.cat), T('Category'), (catName(E.cat) || T('Other')) + (E.catSuggested ? ' · ' + T('Suggested') : ''));
  const pickRow = (x, g, label, value, att) => { const btn = `<button class="pick${att ? ' flex1' : ''}" data-x="${x}" aria-haspopup="dialog"><span class="g">${g}</span><span class="grow"><small>${esc(label)}</small><b>${esc(value)}</b></span><span class="ch" aria-hidden="true">▾</span></button>`; return att ? `<div class="withicon">${btn}${attachBtn()}</div>` : btn; };
  const personGlyph = id => person(id) ? esc((person(id).name || '?')[0].toUpperCase()) : icon('user');
  const accountChips = (list, on, x) => list.slice().sort((a, b) => (b.currency === cur) - (a.currency === cur)).map(a => `<button class="pc ${a.id === on ? 'on' : ''}" data-x="${x}" data-v="${esc(a.id)}">${typeIcon(a.type)} <span class="pn">${esc(accountLabel(a))}</span></button>`).join('');
  function accountFields() {
    const list = openAccounts(accId);
    if (E.type !== 'transfer') return list.length > 1 ? pickRow('pickacc', typeIcon(accOf(accId).type), E.type === 'income' ? T('Received in') : T('Paid from'), accountLabel(accOf(accId)), true) : attachRow();
    if (E.kind === 'person') return `${pickRow('pickacc', typeIcon(accOf(accId).type), E.dir === 'in' ? T('Into my account') : T('From my account'), accountLabel(accOf(accId)), true)}
      ${pickRow('pickperson', personGlyph(E.personId), E.dir === 'in' ? T('From person') : T('To person'), E.personId && person(E.personId) ? pname(E.personId) : T('Choose'))}`;
    const to = toAcc(), cash = list.some(a => a.type === 'cash' && a.currency === cur), found = matches();
    return `${pickRow('pickacc', typeIcon(accOf(accId).type), T('From'), accountLabel(accOf(accId)), true)}
      ${pickRow('picktoacc', to ? typeIcon(to.type) : icon('wallet'), T('To'), to ? accountLabel(to) : T('Choose'))}
      ${to && to.currency !== cur ? `<label class="field"><span>${eT('Amount received')} (${esc(to.currency)})</span><input id="eta" inputmode="decimal" autocomplete="off" value="${esc(E.toAmount)}" placeholder="0"></label><p class="note" id="rate"></p>` : ''}
      ${found.length ? `<div class="lbl">${eT('Matching entry')}</div><div class="card pad">${found.map(o => `<button class="mrow link-row match ${E.matchId === o.id ? 'on' : ''}" data-x="match" data-v="${esc(o.id)}" aria-pressed="${E.matchId === o.id}"><div class="grow"><b>${esc(o.desc)}</b><br><small class="muted">${esc(accountName(accountOf(o)))} · ${esc(shortDate(o.date))}</small></div><span>${fmt(o.amount, accountOf(o).currency)}${E.matchId === o.id ? ' ✓' : ''}</span></button>`).join('')}</div>` : ''}`;
  }
  const pc =(id, on, x) => `<button class="pc ${on ? 'on' : ''}" data-x="${x}" data-v="${esc(id)}">${avatar(id, 'xs')}<span class="pn">${esc(pname(id))}</span></button>`;

  /* An EMI paid from the entry form: pick the loan, and the payment is ticked off it. */
  const emiLoans = () => owingReport().filter(r => r.side === 'borrowed' && r.a.owing.emi && !r.settled && (r.currency === (b.personal ? accOf(accId).currency : cur) || r.id === E.emi));
  E.emi = ex && ex.owe && ex.cat === '🏦' ? ex.owe.id : '';
  const emiAuto = () => { const loans = emiLoans(); if (E.type === 'expense' && E.cat === '🏦' && !E.emiTouched && !E.emi && loans.length === 1) { E.emi = loans[0].id; if (!E.amount) E.amount = toInput(loans[0].a.owing.emi.amount, loans[0].currency); } };
  const emiRow = () => {
    const loans = emiLoans();
    if (E.type !== 'expense' || E.cat !== '🏦') return '';
    return `<div class="field" id="emirow"><span>${eT('Which EMI?')}</span><div class="tags">${loans.map(r => `<button class="pc ${E.emi === r.id ? 'on' : ''}" data-x="emi" data-v="${esc(r.id)}">${esc(r.name)}</button>`).join('')}<button class="pc" data-x="emi-new">${icon('plus')} ${eT('New EMI')}</button></div>${loans.length ? '' : `<small class="muted">${eT('No EMI yet. Add one to tick its payments off.')}</small>`}</div>`;
  };
  const isLoanForm = () => !b.personal && E.type === 'expense' && E.cat === '💸' && E.sel.length === 1 && E.sel[0] !== E.paidBy && !(ex && ex.interestFor);
  function draw() {
    emiAuto();
    const isS = E.type === 'settle', isP = !!b.personal, isI = E.type === 'income', isT = E.type === 'transfer', unit = E.method === 'percent' ? '%' : E.method === 'shares' ? '×' : cur;
    const books = live('books').sort((x, y) => (y.personal ? 1 : 0) - (x.personal ? 1 : 0));
    const fixedCur = !!ex || (isP && (isT || currencies().length > 1));          // the account sets it, or the entry already has one
    const kindBar = `<div class="seg2 full">${[['own', T('My accounts')], ['person', T('Friends & family')]].map(([k, l]) => `<button data-x="tkind" data-v="${k}" class="${E.kind === k ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>${E.kind === 'person' ? `<div class="seg2 full">${[['out', T('I sent')], ['in', T('I received')]].map(([k, l]) => `<button data-x="tdir" data-v="${k}" class="${E.dir === k ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>` : ''}`;
    const dateField = `<label class="pick datepick"><span class="g">${icon('calendar')}</span><span class="grow"><small>${eT('Date')}</small><input id="edt" type="date" value="${E.date}"></span></label>`;
    const pair = `<div class="pair">${isS || isT ? '' : catRow()}${dateField}${isT && E.kind === 'person' ? pickRow('pickpurpose', icon('tag'), T('Purpose'), T((PURPOSES.find(p => p[0] === E.purpose) || PURPOSES[2])[1])) : ''}</div>`;
    root.innerHTML = `<div class="sh-head"><div class="seg2"><button data-x="type" data-v="expense" class="${E.type === 'expense' ? 'on' : ''}">${eT("Expense")}</button><button data-x="type" data-v="${isP ? 'income' : 'settle'}" class="${E.type === (isP ? 'income' : 'settle') ? 'on' : ''}">${esc(isP ? T('Income') : T('Payment'))}</button>${isP ? `<button data-x="type" data-v="transfer" class="${isT ? 'on' : ''}">${eT('Transfer')}</button>` : ''}</div>
        <button class="iconbtn" data-x="close" aria-label="${eT("Close")}">${icon('close')}</button></div>
      ${!ex && books.length > 1 ? `<div class="pcs scroll">${books.map(k => `<button class="pc ${k.id === bid ? 'on' : ''}" data-x="book" data-v="${esc(k.id)}">${esc(k.emoji || '📒')} ${esc(k.personal ? T('My money') : k.name)}</button>`).join('')}</div>` : ''}
      ${isP && isT ? kindBar : ''}
      <div class="amt">${fixedCur ? `<span class="cur">${esc(symbol(cur))}</span>` : `<button class="curchip" data-x="cur" aria-label="${eT('Currency')}: ${cur}"><b>${esc(symbol(cur))}</b><small>${cur} ▾</small></button>`}<input id="ea" inputmode="decimal" autocomplete="off" value="${esc(E.amount)}" placeholder="0"></div>
      ${isS ? '' : `<input id="ed" class="desc" value="${esc(E.desc)}" placeholder="${isI ? T("Where from?") : T("What was it for?")}" maxlength="80" autocomplete="off">`}
      ${isT ? '' : pair}
      ${isP ? accountFields() + emiRow() + (isT ? pair : '') : `      ${pickRow('pickpaid', avatar(E.paidBy, 'xs'), isS ? T("Who paid?") : T("Paid by"), pname(E.paidBy), !isS)}
      ${isS ? pickRow('pickto', E.sel[0] ? avatar(E.sel[0], 'xs') : icon('user'), T("Paid to"), E.sel[0] ? pname(E.sel[0]) : T('Choose')) :
      `<div class="lbl">${E.cat === '💸' ? T("Lent to") : T("Split between")} <button class="link" data-x="all">${E.sel.length === members.length ? T("Clear") : T("Everyone")}</button></div>
      ${E.custom ? `<div class="seg">${[['equal', T("Equal")], ['exact', T("Exact")], ['percent', '%'], ['shares', T("Shares")]].map(([k, l]) => `<button data-x="method" data-v="${k}" class="${E.method === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="card pad">${members.map(i => `<div class="who"><input type="checkbox" id="ck-${esc(i)}" data-x="sel" data-v="${esc(i)}" ${E.sel.includes(i) ? 'checked' : ''}><label for="ck-${esc(i)}">${avatar(i, 'xs')}<span>${esc(pname(i))}</span></label><span class="calc" data-calc="${esc(i)}"></span>
          ${E.method !== 'equal' && E.sel.includes(i) ? `<input class="val" data-val="${esc(i)}" inputmode="decimal" value="${esc(E.vals[i] ?? '')}" placeholder="${unit}" aria-label="${eT('{name} amount', { name: pname(i) })}">` : ''}</div>`).join('')}</div>` :
        `<div class="pcs">${members.map(i => pc(i, E.sel.includes(i), 'tog')).join('')}</div>`}
      <div class="split-foot"><span id="hint" class="hint"></span></div>`}`}
      ${isS ? '' : `<button class="more-t ${E.more ? 'open' : ''}" data-x="more" aria-expanded="${E.more}">${E.more ? T("Fewer details") : T("More details")}<span aria-hidden="true">▾</span></button>
      ${E.more ? `<div class="more">
        <label class="field"><span>${eT("Note")}</span><textarea id="en" rows="3" maxlength="300" placeholder="${eT("Optional")}">${esc(E.note)}</textarea></label>
        ${!isP && !isT ? `<button class="link" data-x="custom">${E.custom ? T("Simple split") : T("Customize split")}</button>` : ''}
      ${isS || isT ? '' : `${isLoanForm() ? `<div class="loanbox"><div class="lbl">${eT("Loan terms")} <small>${eT("optional")}</small></div><div class="row2"><label class="field"><span>${eT("Interest % / yr")}</span><input id="elr" inputmode="decimal" value="${esc(E.rate)}" placeholder="0"></label>
        <label class="field"><span>${eT("Due date")}</span><input id="eld" type="date" value="${E.due}"></label></div></div>` : ''}
        ${ex && ex.fromRule ? `<p class="note">${icon('repeat')} ${eT("Part of a recurring series. Edit the original to change future ones")}.</p>` : `<div class="field"><span>${eT("Repeat")}</span><div class="tags">${[['', T("Never")], ['weekly', T("Weekly")], ['monthly', T("Monthly")], ['yearly', T("Yearly")]].map(([k, l]) => `<button class="pc ${E.repeat === k ? 'on' : ''}" data-x="rep" data-v="${k}">${l}</button>`).join('')}</div></div>`}`}
      </div>` : ''}`}
      <div class="btns"><button class="cta" id="savebtn" data-x="save"></button>${ex ? `<button class="btn danger" data-x="del" aria-label="${eT("Delete")}">${icon('trash')}</button>` : ''}</div>`;
    updateCalc(); if (typeof fitAmount === 'function') fitAmount(); hydrateReceipts(root);
    for (const row of root.querySelectorAll('#accs, #toaccs')) { const on = row.querySelector('.on'); if (on) row.scrollLeft = Math.max(0, on.offsetLeft - row.offsetLeft - 8); }   // the chosen account stays in sight
  }
  const fitAmount = () => { const a = $('#ea', root); if (!a) return; a.style.fontSize = ''; let px = parseFloat(getComputedStyle(a).fontSize); while (a.scrollWidth > a.clientWidth + 1 && px > 16) { px -= 2; a.style.fontSize = px + 'px'; } };
  const pull = () => {
    const g = id => root.querySelector(id);
    if (g('#ed')) E.desc = g('#ed').value; if (g('#ea')) E.amount = g('#ea').value; if (g('#edt')) E.date = g('#edt').value || E.date; if (g('#en')) E.note = g('#en').value;
    if (g('#elr')) E.rate = g('#elr').value; if (g('#eld')) E.due = g('#eld').value; if (g('#eta')) E.toAmount = g('#eta').value;
  };
  root.addEventListener('input', e => {
    if (e.target.dataset.val) { E.vals[e.target.dataset.val] = e.target.value; updateCalc(); }
    else if (e.target.id === 'ea') { E.amount = e.target.value; fitAmount(); updateCalc(); }
    else if (e.target.id === 'eta') { E.toAmount = e.target.value; updateCalc(); }
    else if (e.target.id === 'ed') { E.desc = e.target.value; suggestCat(); }
  });
  const defCat = () => E.type === 'income' ? '💼' : '🧾';
  /* While typing: name the category from the words, until you pick one yourself. */
  function suggestCat() {
    if (E.catTouched || (E.type !== 'expense' && E.type !== 'income')) return;
    const g = guessCat(E.desc, E.type), next = g ? g.cat : defCat(), was = E.cat, wasS = E.catSuggested;
    E.cat = next; E.catSuggested = !!g;
    if (next === was && E.catSuggested === wasS) return;
    if (next === '🏦' || was === '🏦') { const d = $('#ed', root), p = d.selectionStart; draw(); const n = $('#ed', root); n.focus(); n.setSelectionRange(p, p); return; }   // the EMI row comes or goes
    const btn = $('[data-x=pickcat]', root); if (btn) btn.outerHTML = catRow();
  }
  function setType(v) {
    const from = E.type; E.type = v;
    if (v === 'transfer' && E.desc.trim() === catName(E.cat)) E.desc = '';           // a description made from the category does not describe a transfer
    E.sel = v === 'settle' ? [members.find(i => i !== E.paidBy)].filter(Boolean) : [...members];
    if (v === 'income') E.cat = '💼'; else if (INCOME_CATS.some(([k]) => k === E.cat) && E.cat !== '🎁') E.cat = '🧾';
    if (!b.personal) return;
    E.matchId = '';
    if (v === 'transfer') {
      if (ex && ex.type === 'income') {                          // this entry is the receiving side
        const into = accountOf(ex).id, other = pickTo(into);
        if (other) { accId = other; setBook(bid); E.toAccountId = into; E.toAmount = toInput(ex.amount, accOf(into).currency); if (accOf(into).currency !== cur) E.amount = ''; }
      } else E.toAccountId = pickTo(accId);
    } else if (from === 'transfer' && ex) { accId = accountOf(ex).id; setBook(bid); E.amount = toInput(ex.amount, cur); E.toAccountId = ''; }
  }
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'ea') { e.preventDefault(); const d = $('#ed', root); d ? d.focus() : $('#savebtn', root).click(); }
    else if (e.key === 'Enter' && e.target.id === 'ed') { e.preventDefault(); $('#savebtn', root).click(); } });
  root.addEventListener('change', async e => {
    if (e.target.id === 'rcam' || e.target.id === 'rfile') {
      const files = [...e.target.files]; e.target.value = ''; pull();
      for (const f of files) {
        if (E.receipts.length >= RC_MAX) { toast(T('Up to {n} receipts per entry', { n: RC_MAX })); break; }
        try { const m = await addReceiptFile(f); E.receipts.push(m); E.fresh.push(m.id); } catch (err) { toast(err.message || T('Could not add that file')); }
      }
      draw(); return;
    }
    if (e.target.dataset.x === 'sel') { pull(); const v = e.target.dataset.v, i = E.sel.indexOf(v); i < 0 ? E.sel.push(v) : E.sel.splice(i, 1); draw(); }
  });
  const cashRow = () => ({ v: '__cash', g: icon('plus'), label: T('Cash'), sub: '', on: false });
  const PICKS = {
    pickperson: () => { const held = heldWith().per, order = { friends: 0, family: 1 };
      return pickOption({ title: T('Choose a person'), rows: [...contacts().sort((a, c) => order[groupOf(a)] - order[groupOf(c)] || a.name.localeCompare(c.name)).map(p => ({ v: p.id, g: esc((p.name || '?')[0].toUpperCase()), label: p.name, sub: T(GROUPS.find(g => g[0] === groupOf(p))[1]) + (held[p.id] && held[p.id][cur] ? ' · ' + T('holding {amt}', { amt: fmt(held[p.id][cur], cur) }) : ''), on: p.id === E.personId })), { v: '__new', g: icon('plus'), label: T('New person'), sub: '', on: false }] })
        .then(async v => { if (!v) return; const id = v === '__new' ? await newPerson() : v; if (id) act('person', id); }); },
    pickpurpose: () => pickOption({ title: T('Purpose'), rows: PURPOSES.map(([k, l]) => ({ v: k, g: icon('tag'), label: T(l), on: k === E.purpose })) }).then(v => { if (v) act('purpose', v); }),
    pickcat: () => { const list = E.type === 'income' ? INCOME_CATS : CATS; return pickOption({ title: T('Category'), rows: list.map(([c, l]) => ({ v: c, g: glyph(c), label: T(l), on: c === E.cat })) }).then(v => { const r = v != null && list.find(([c]) => c === v); if (r) act('cat', v, { dataset: { l: r[1] } }); }); },
    pickacc: () => { const bal = accountBalances(); return pickOption({ title: E.type === 'income' ? T('Received in') : E.type === 'transfer' ? T('From') : T('Paid from'), rows: openAccounts(accId).slice().sort((a, c) => (c.currency === cur) - (a.currency === cur)).map(a => ({ v: a.id, g: typeIcon(a.type), label: accountLabel(a), sub: fmt(bal[a.id] || 0, a.currency), on: a.id === accId })) }).then(v => { if (v) act('acc', v); }); },
    picktoacc: () => { const bal = accountBalances(), list = openAccounts(E.toAccountId).filter(a => a.id !== accId), noCash = list.some(a => a.type === 'cash' && a.currency === cur) || accOf(accId).type === 'cash';
      return pickOption({ title: T('To'), rows: [...list.slice().sort((a, c) => (c.currency === cur) - (a.currency === cur)).map(a => ({ v: a.id, g: typeIcon(a.type), label: accountLabel(a), sub: fmt(bal[a.id] || 0, a.currency), on: a.id === E.toAccountId })), ...(noCash ? [] : [cashRow()])] }).then(v => { if (v) act(v === '__cash' ? 'newcash' : 'toacc', v); }); },
    pickpaid: () => pickOption({ title: E.type === 'settle' ? T('Who paid?') : T('Paid by'), rows: members.map(i => ({ v: i, g: avatar(i, 'xs'), label: pname(i), on: i === E.paidBy })) }).then(v => { if (v) act('paid', v); }),
    pickto: () => pickOption({ title: T('Paid to'), rows: members.filter(i => i !== E.paidBy).map(i => ({ v: i, g: avatar(i, 'xs'), label: pname(i), on: i === E.sel[0] })) }).then(v => { if (v) act('to', v); }),
  };
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t || t.tagName === 'INPUT') return;
    pull(); if (PICKS[t.dataset.x]) return PICKS[t.dataset.x]();
    act(t.dataset.x, t.dataset.v, t);
  });
  function act(x, v, t) {
    if (x === 'close') closeSheet();
    else if (x === 'type') { setType(v); draw(); }
    else if (x === 'book') { setBook(v); E.paidBy = defPayer(); E.sel = [...members]; E.vals = {}; if (b.personal && E.type === 'settle') E.type = 'expense'; if (!b.personal && (E.type === 'income' || E.type === 'transfer')) { E.type = 'expense'; E.cat = '🧾'; } draw(); }
    else if (x === 'acc') { accId = v; setBook(bid); E.matchId = ''; if (E.type === 'transfer' && E.toAccountId === v) E.toAccountId = pickTo(v); draw(); }
    else if (x === 'toacc') { E.toAccountId = v; E.toAmount = ''; E.matchId = ''; draw(); }
    else if (x === 'newcash') { E.toAccountId = cashAccount(cur).id; E.toAmount = ''; E.matchId = ''; draw(); }
    else if (x === 'match') {
      const o = S.doc.entries[v];
      if (E.matchId === v) E.matchId = '';
      else if (ex.type === 'income') { accId = accountOf(o).id; setBook(bid); E.matchId = v; E.amount = toInput(o.amount, cur); E.toAccountId = accountOf(ex).id; E.toAmount = toInput(ex.amount, accOf(E.toAccountId).currency); }
      else { E.matchId = v; E.toAccountId = accountOf(o).id; E.toAmount = toInput(o.amount, accOf(E.toAccountId).currency); }
      draw();
    }
    else if (x === 'cur') { pickCurrency(cur).then(async c => {
      if (!c || c === cur) return;
      if (bookEntries(bid).length && !(await askConfirm({ title: T('Change currency for “{name}”?', { name: b.personal ? T('My money') : b.name }), message: T('All amounts in this book switch to {cur}. Numbers are kept, not converted.', { cur: c }), ok: T('Change') }))) return;
      pull(); changeCurrency(bid, c); setBook(bid); draw();
    }); }
    else if (x === 'emi') { E.emiTouched = true; E.emi = E.emi === v ? '' : v; draw(); }
    else if (x === 'emi-new') { closeSheet(); owingForm(null, 'borrowed', 'emi'); }
    else if (x === 'rep') { E.repeat = v; draw(); }
    else if (x === 'rview') { const r = E.receipts.find(z => z.id === v); r && viewReceipt(r); }
    else if (x === 'rdel') { E.receipts = E.receipts.filter(z => z.id !== v); if (E.fresh.includes(v)) { E.fresh = E.fresh.filter(z => z !== v); rcDB.del(v).catch(() => {}); } draw(); }
    else if (x === 'cat') { E.cat = v; E.catTouched = true; E.catSuggested = false; if (!E.desc.trim()) E.desc = t.dataset.l === 'Other' ? '' : T(t.dataset.l); if (v === '💸' && !ex && E.sel.length !== 1) E.sel = [members.find(i => i !== E.paidBy)].filter(Boolean); draw(); $('#ed', root).focus(); }
    else if (x === 'paid') { E.paidBy = v; if (E.type === 'settle' && E.sel[0] === v) E.sel = [members.find(i => i !== v)]; draw(); }
    else if (x === 'to') { E.sel = [v]; draw(); }
    else if (x === 'tog') { const i = E.sel.indexOf(v); i < 0 ? E.sel.push(v) : E.sel.splice(i, 1); draw(); }
    else if (x === 'all') { E.sel = E.sel.length === members.length ? [] : [...members]; draw(); }
    else if (x === 'tkind') { E.kind = v; E.matchId = ''; draw(); }
    else if (x === 'tdir') { E.dir = v; draw(); }
    else if (x === 'attach') attachSheet();
    else if (x === 'person') { E.personId = v; draw(); }
    else if (x === 'purpose') { E.purpose = v; draw(); }
    else if (x === 'more') { pull(); E.more = !E.more; draw(); }
    else if (x === 'custom') { E.custom = !E.custom; if (!E.custom) { E.method = 'equal'; E.vals = {}; } draw(); }
    else if (x === 'method') { E.method = v; if (v === 'shares') E.sel.forEach(i => E.vals[i] = E.vals[i] || 1); else E.vals = {}; draw(); }
    else if (x === 'del') { const old = del('entries', ex.id); closeSheet(); toast(T('Entry deleted'), () => { put('entries', old); toast(T('Restored')); }); }
    else if (x === 'save') {
      if (!window.SB_NO_ASK && !E.asked && !E.catTouched && !E.catSuggested && !ex && (E.type === 'expense' || E.type === 'income') && E.cat === defCat() && E.desc.trim().length >= 3) {
        E.asked = true;                                      // a description with no known category: ask once, and remember the answer
        const list = (E.type === 'income' ? INCOME_CATS : CATS).filter(([c]) => c !== defCat());
        pickOption({ title: T('What for?'), rows: list.map(([c, l]) => ({ v: c, g: glyph(c), label: T(l) })) }).then(v => { const r = v != null && list.find(([c]) => c === v); if (r) act('cat', v, { dataset: { l: r[1] } }); const sb = $('#savebtn', root); if (sb) sb.click(); });
        return;
      }
      const c = compute(), total = amt();
      if (total <= 0) { toast(T('Enter an amount')); return $('#ea', root).focus(); }
      if (E.type === 'transfer' && E.kind === 'person') {
        if (!E.personId) return toast(T('Choose a person'));
        saved = true; savePersonTransfer(ex, { bid, acc: accOf(accId), total, E }); buzz(); closeSheet();
        return;
      }
      if (E.type === 'transfer') {
        if (!E.toAccountId || E.toAccountId === accId) return toast(T('Choose two different accounts'));
        if (received() <= 0) { toast(T('Enter the amount received')); const i = $('#eta', root); return i && i.focus(); }
        saved = true; saveTransfer(ex, { bid, from: accOf(accId), to: toAcc(), total, toAmount: received(), E }); buzz(); closeSheet();
        return;
      }
      if (E.type === 'settle' && !c.ok) return toast(T('Choose who paid whom'));
      if (!c.ok) return toast(c.msg || T('Check the split'));
      const vals = (E.method === 'percent' || E.method === 'shares') ? Object.fromEntries(E.sel.map(i => [i, E.vals[i]])) : undefined;
      const isS = E.type === 'settle', catLabel = catName(E.cat);
      const entry = { id: ex ? ex.id : uid(), bookId: bid, type: E.type, desc: isS ? 'Payment' : (E.desc.trim() || catLabel || T(E.type === 'income' ? T("Income") : T("Expense"))), amount: total, paidBy: E.paidBy,
        split: Object.fromEntries(Object.entries(c.split).filter(([, n]) => n > 0 || isS)), method: isS ? 'exact' : E.method, vals,
        date: E.date, cat: E.cat, note: E.note.trim(), createdAt: ex ? ex.createdAt : now() };
      if (!isS) {
        if (E.repeat) entry.repeat = E.repeat;
        const only = Object.keys(entry.split);
        if (E.cat === '💸' && only.length === 1 && only[0] !== E.paidBy && !(ex && ex.interestFor)) entry.loan = { rate: Math.max(0, toNumber(E.rate) || 0), due: E.due || '' };
      }
      if (b.personal && E.type === 'expense' && E.cat === '🏦' && E.emi) entry.owe = { id: E.emi, linked: true };
      if (E.receipts.length && !isS) entry.receipts = E.receipts;
      if (ex && ex.fromRule) entry.fromRule = ex.fromRule;
      if (ex && ex.interestFor) entry.interestFor = ex.interestFor;
      if (ex && ex.sub && b.personal && entry.type === 'expense') entry.sub = ex.sub;
      if (b.personal) { entry.accountId = storeAccount(accOf(accId)).id; if (ex && ex.skip) entry.skip = ex.skip; try { localStorage.setItem('sb.acc', entry.accountId); } catch {} }
      if (E.catTouched && E.desc.trim() && E.cat !== defCat() && (!ex || E.cat !== ex.cat) && (E.type === 'expense' || E.type === 'income')) rememberCat(E.desc, E.cat);
      saved = true; saveEntry(entry, ex); materializeRecurring(); buzz(); closeSheet();
      try { localStorage.setItem('sb.last', bid); } catch {}
      if (S.ui.view === 'book' && S.ui.bookId !== bid) go('book/' + bid);
      toast(T(ex ? 'Entry updated' : isS ? 'Payment recorded' : E.type === 'income' ? 'Income added' : 'Expense added'));
    }
  }
  /* Receipts: a small sheet of their own, opened from the paperclip beside the account. */
  function attachSheet() {
    const L = openLayer('<div class="sheet picker" role="dialog" aria-modal="true" aria-label="' + eT('Receipts') + '"><div id="rcsheet"></div></div>', 'bottom'), box = $('#rcsheet', L.el);
    const paint = () => { box.innerHTML = `<div class="grab"></div><div class="sh-head"><h2>${eT('Receipts')} · ${E.receipts.length} / ${RC_MAX}</h2><button class="iconbtn" data-x="x" aria-label="${eT('Close')}">${icon('close')}</button></div>
      ${E.receipts.length ? `<div class="rcpts">${E.receipts.map(r => `<div class="rc"><button class="rc-th" data-x="rview" data-v="${esc(r.id)}" data-rid="${esc(r.id)}" data-rtype="${esc(r.type)}" aria-label="${eT('View {name}', { name: r.name })}">${r.type === 'application/pdf' ? icon('file') + '<small>' + eT('PDF') + '</small>' : ''}</button><button class="rc-x" data-x="rdel" data-v="${esc(r.id)}" aria-label="${eT("Remove receipt")}">×</button></div>`).join('')}</div>` : ''}
      ${E.receipts.length < RC_MAX ? `<label class="cur-row"><input type="file" id="rcam" accept="image/*" capture="environment" hidden><span class="cur-sym">${icon('camera')}</span><span class="grow"><b>${eT('Take a photo')}</b></span></label><label class="cur-row"><input type="file" id="rfile" accept="image/*,application/pdf" multiple hidden><span class="cur-sym">${icon('plus')}</span><span class="grow"><b>${eT('Upload image or PDF')}</b></span></label>` : ''}`; hydrateReceipts(box); };
    paint();
    L.el.addEventListener('change', async e => {
      if (e.target.id !== 'rcam' && e.target.id !== 'rfile') return;
      const files = [...e.target.files]; e.target.value = '';
      for (const f of files) {
        if (E.receipts.length >= RC_MAX) { toast(T('Up to {n} receipts per entry', { n: RC_MAX })); break; }
        try { const m = await addReceiptFile(f); E.receipts.push(m); E.fresh.push(m.id); } catch (err) { toast(err.message || T('Could not add that file')); }
      }
      paint();
    });
    L.el.addEventListener('click', e => {
      const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x, v = t.dataset.v;
      if (x === 'x') L.close();
      else if (x === 'rview') { const r = E.receipts.find(z => z.id === v); r && viewReceipt(r); }
      else if (x === 'rdel') { E.receipts = E.receipts.filter(z => z.id !== v); if (E.fresh.includes(v)) { E.fresh = E.fresh.filter(z => z !== v); rcDB.del(v).catch(() => {}); } paint(); }
    });
    L.done.then(() => draw());
  }
  draw();
  if (!ex && !(preset && preset.type === 'settle')) setTimeout(() => { const a = $('#ea', root); a && a.focus(); }, 80);
}

/* A friend or family member to move money to or from. Resolves to the new person's id, or null. */
function newPerson() {
  let group = 'friends';
  const L = openLayer(`<div class="dlg" role="dialog" aria-modal="true" aria-label="${eT('New person')}"><h3>${eT('New person')}</h3>
    <input id="npn" class="desc" placeholder="${eT('Name')}" maxlength="60" autocomplete="off">
    <div class="seg2 full" style="margin:12px 0">${GROUPS.map(([k, l]) => `<button data-g="${k}" class="${k === group ? 'on' : ''}">${esc(T(l))}</button>`).join('')}</div>
    <div class="btns two"><button class="btn" data-x="no">${eT('Cancel')}</button><button class="btn primary" data-x="ok">${eT('Add')}</button></div></div>`, 'center');
  const ok = () => { const name = $('#npn', L.el).value.trim(); if (!name) return $('#npn', L.el).focus(); const id = uid(); put('people', { id, name, group, createdAt: now() }); L.close(id); };
  L.el.addEventListener('click', e => { const g = e.target.closest('[data-g]'), x = e.target.closest('[data-x]');
    if (g) { group = g.dataset.g; L.el.querySelectorAll('[data-g]').forEach(b => b.classList.toggle('on', b === g)); }
    else if (x) { x.dataset.x === 'ok' ? ok() : L.close(null); } });
  L.el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'npn') { e.preventDefault(); ok(); } });
  setTimeout(() => { const n = $('#npn', L.el); n && n.focus(); }, 30);
  return L.done;
}
/* Money moved to or from a person: it changes the account, but is neither spending nor a loan. */
function savePersonTransfer(ex, { bid, acc, total, E }) {
  const name = pname(E.personId);
  const entry = { id: ex ? ex.id : uid(), bookId: bid, type: 'transfer', desc: E.desc.trim() || T(E.dir === 'in' ? 'From {name}' : 'To {name}', { name }), amount: total, toAmount: total, paidBy: me().id, split: {}, method: 'equal',
    date: E.date, cat: '🔁', note: E.note.trim(), createdAt: ex ? ex.createdAt : now(), with: E.personId, dir: E.dir, purpose: E.purpose };
  if (E.receipts.length) entry.receipts = E.receipts;
  batchPuts(() => { entry.accountId = storeAccount(acc).id; put('entries', entry); });
  toast(T(ex ? 'Entry updated' : 'Transfer added'));
}

/* Saves a transfer. When the other half was already recorded as its own entry, that one is folded in. */
function saveTransfer(ex, { bid, from, to, total, toAmount, E }) {
  const match = E.matchId && S.doc.entries[E.matchId], before = [ex, match].filter(Boolean).map(e => ({ ...e }));
  const entry = { id: ex ? ex.id : uid(), bookId: bid, type: 'transfer', desc: E.desc.trim() || T('Transfer'), amount: total, toAmount, paidBy: me().id, split: {}, method: 'equal',
    date: match && ex.type === 'income' ? match.date : E.date, cat: '🔁', note: [E.note.trim(), match && match.note].filter(Boolean).join(' · '), createdAt: ex ? ex.createdAt : now() };
  if (E.receipts.length) entry.receipts = E.receipts;
  batchPuts(() => { entry.accountId = storeAccount(from).id; entry.toAccountId = storeAccount(to).id; put('entries', entry); if (match) del('entries', match.id); });
  const undo = !match ? undefined : () => { batchPuts(() => before.forEach(e => put('entries', { ...e }))); toast(T('Restored')); };
  toast(T(ex ? 'Entry updated' : 'Transfer added'), undo);
}

/* Saving an edited recurring original must not duplicate its history. */
function saveEntry(entry, ex) {
  const rep = entry.repeat;
  if (ex && rep) {
    if (ex.repeatFrom) entry.repeatFrom = ex.repeatFrom;
    // frequency changed, or a stopped series resumed: carry on from today instead of filling in the past
    if (ex.repeat ? ex.repeat !== rep : (ruleIndex().get(ex.id) || []).length) entry.repeatFrom = isoDay(Date.now());
  }
  batchPuts(() => {
    if (ex && ex.repeat && rep && ex.date !== entry.date)       // the original now covers this period: drop the untouched automatic copy
      for (const o of live('entries')) if (o.fromRule === ex.id && samePeriod(rep, o.date, entry.date) && untouched(o)) del('entries', o.id);
    put('entries', entry);
  });
}
