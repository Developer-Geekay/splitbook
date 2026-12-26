/* SplitBook – Assets: savings, investments and property, what they cost and what they are worth now. */
'use strict';

/* ───────────────────────── assets ─────────────────────────
   Money paid for an asset left your hand that day, so it is an ordinary expense in My money, pointing to the asset with
   `asset`; money it brings back (a sale, interest) is income. What the asset is worth is tracked here and counts in net
   worth. `cost` and `qty` on the record are what was bought without an entry.
   Gold, mutual funds and shares are priced per unit and can follow a public market price (shares need a free key, see
   invest.js); everything else has one value that you type. */
const ASSET_LABEL = g => ({ gold: T('Gold'), stocks: T('Stocks'), mf: T('Mutual funds'), bonds: T('Bonds'), pf: T('Provident fund'), land: T('Land'), house: T('House'), vehicle: T('Vehicle'), others: T('Others') })[g] || T('Others');
const KARATS = [24, 22, 18, 14];
const isPriced = g => g === 'gold' || g === 'mf' || g === 'stocks';
const qtyLabel = g => g === 'gold' ? T('Grams') : g === 'mf' ? T('Units') : T('Shares');
const unitPriceLabel = g => g === 'gold' ? T('Price per gram') : g === 'mf' ? T('Price per unit') : T('Price per share');
const fmtQty = q => String(Math.round(q * 10000) / 10000);
const qtyText = (a, q) => a.group === 'gold' ? T('{n} g', { n: fmtQty(q) }) + ' · ' + a.karat + 'K' : a.group === 'mf' ? T('{n} units', { n: fmtQty(q) }) : T('{n} shares', { n: fmtQty(q) });
const readQty = s => { const n = toNumber(s, 4); return n > 0 ? Math.round(n * 10000) / 10000 : 0; };

const assetList = () => live('assets');
const assetById = id => { const a = id && S.doc.assets[id]; return a && !a.deleted ? a : null; };
const assetOf = e => e && !e.deleted && e.asset && e.bookId === PERSONAL_ID && (e.type === 'expense' || e.type === 'income') ? assetById(e.asset.id) || undefined : undefined;
const assetValueOf = e => e.asset.value || e.amount;              // in the asset's currency
function assetMoves() {                                          // asset id → its entries, newest first
  const m = new Map();
  for (const e of bookEntries(PERSONAL_ID)) { const a = assetOf(e); if (!a) continue; if (!m.has(a.id)) m.set(a.id, []); m.get(a.id).push(e); }
  return m;
}

/* ───────────────────────── market prices ─────────────────────────
   Fetched only for assets that ask for it. Only a currency or a fund number is sent, never what you hold. The last price
   is kept on this device, so it still shows offline. */
const GOLD_API = 'https://api.gold-api.com/price/XAU', FUND_API = 'https://api.mfapi.in/mf/';
/* mfapi.in leaves the CORS header off answers it serves from its own cache, so a browser refuses them (it happens for popular funds).
   A throwaway query word makes each request a fresh one, and a date window keeps the answer small. */
const fundUrl = (code, from, to) => `${FUND_API}${encodeURIComponent(code)}?startDate=${from}&endDate=${to}&_=${Math.random().toString(36).slice(2, 10)}`;
const TROY_OUNCE = 31.1034768;
const USD_PEG = { SAR: 3.75, AED: 3.6725, QAR: 3.64, BHD: 0.376, OMR: 0.3845 };     // currencies the gold service does not quote
const PRICE_FRESH = 3600e3, PRICE_RETRY = 300e3, PRICE_WAIT = 8000;
const priceKey = a => a.group === 'gold' ? 'gold:' + a.currency : a.group === 'mf' && a.code && a.currency === 'INR' ? 'mf:' + a.code : a.group === 'stocks' && a.code && stockKey() ? 'st:' + a.code : '';
const priceCache = () => jget('sb.prices', {});
let priceTried = {};
const priceFlight = {};                                          // one request per price, however many ask
const fetchOnce = key => priceFlight[key] || (priceFlight[key] = fetchPrice(key).finally(() => { delete priceFlight[key]; }));
async function getJson(url) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), PRICE_WAIT);
  try { const r = await fetch(url, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error(r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
/* { price, at, asOf } or null. Gold is kept per gram of pure (24K) gold, a fund per unit. */
async function fetchPrice(key) {
  const [kind, what] = key.split(':');
  try {
    if (kind === 'gold') {
      const peg = USD_PEG[what], d = await getJson(what === 'USD' || peg ? GOLD_API : GOLD_API + '/' + encodeURIComponent(what)), ounce = +d.price * (peg || 1);
      return ounce > 0 ? { price: ounce / TROY_OUNCE, at: now(), asOf: isoDay(Date.now()) } : null;
    }
    if (kind === 'st') return await fetchStockPrice(what);
    const d = await getJson(fundUrl(what, addDays(isoDay(Date.now()), -12), isoDay(Date.now()))), last = d.data && d.data[0], nav = last && +last.nav, m = last && /^(\d\d)-(\d\d)-(\d{4})$/.exec(last.date);
    return nav > 0 ? { price: nav, at: now(), asOf: m ? `${m[3]}-${m[2]}-${m[1]}` : isoDay(Date.now()) } : null;
  } catch { return null; }
}
/* Fetches what is stale (or everything, when asked) and redraws if anything arrived. */
async function refreshPrices(force) {
  if (!navigator.onLine) return false;
  const cache = priceCache(), t = now();
  const due = [...new Set(assetList().filter(a => a.live && !a.soldOn).map(priceKey).filter(Boolean))]
    .filter(k => force || priceFlight[k] || (!(cache[k] && t - cache[k].at < PRICE_FRESH) && !(t - (priceTried[k] || 0) < PRICE_RETRY)));
  if (!due.length) return false;
  due.forEach(k => { priceTried[k] = t; });
  const got = await Promise.all(due.map(fetchOnce)), next = priceCache();
  let changed = false;
  got.forEach((p, i) => { if (p) { next[due[i]] = p; changed = true; } });
  if (changed) { jset('sb.prices', next); render(); }
  return changed;
}
/* The price in use: the market price when it is wanted and newer than the one typed, else the typed one. */
function unitPrice(a) {
  const key = a.live && priceKey(a), c = key && priceCache()[key];
  const market = c ? { price: a.group === 'gold' ? c.price * a.karat / 24 : c.price, at: c.at, asOf: c.asOf, market: true } : null;
  const own = a.price > 0 ? { price: a.price, at: a.priceAt, asOf: isoDay(a.priceAt || Date.now()), market: false } : null;
  return market && (!own || market.at >= own.at) ? market : own || market;
}

/* Everything the screens show about each asset. */
function assetReport() {
  const all = assetMoves();
  return assetList().map(a => {
    const moves = all.get(a.id) || [];
    let bought = a.cost, received = 0, qty = a.qty + (a.adj || 0), interest = 0, buyQty = a.qty, buyCost = a.cost, soldQty = 0;
    for (const e of moves) {
      const q = e.asset.qty || 0;
      if (e.asset.int) { interest += assetValueOf(e); continue; }          // interest is a return on the money, not money taken out of it
      if (e.type === 'expense') { bought += assetValueOf(e); qty += q; buyQty += q; buyCost += assetValueOf(e); } else { received += assetValueOf(e); qty -= q; soldQty += q; }
    }
    const avg = buyQty > 0 ? buyCost / buyQty : 0;                       // average cost of one unit, fees included
    qty = Math.max(0, Math.round(qty * 10000) / 10000);
    const basis = Math.max(0, bought - received);
    let value = basis, atCost = true, unit = null;
    if (a.soldOn) { value = 0; atCost = false; }
    else if (isPriced(a.group)) {
      unit = unitPrice(a);
      if (unit && qty) { value = Math.round(qty * unit.price * factor(a.currency)); atCost = false; }
    } else if (a.valueAt) {                                       // the typed value, plus what went in or came out since
      value = Math.max(0, moves.filter(e => e.createdAt > a.valueAt).reduce((s, e) => s + (e.type === 'expense' ? 1 : -1) * assetValueOf(e), a.value)); atCost = false;
    }
    return { a, id: a.id, group: a.group, name: a.name, currency: a.currency, moves, bought, received, interest, qty, value, atCost, unit, avg, realised: soldQty ? Math.round(received - soldQty * avg) : 0, sold: !!a.soldOn, gain: value + received + interest - bought };
  }).sort((x, y) => (x.sold - y.sold) || x.group.localeCompare(y.group) || x.name.localeCompare(y.name));
}
const assetsValue = cur => assetReport().filter(r => r.currency === cur).reduce((s, r) => s + r.value, 0);

/* ───────────────────────── on the Money screen ───────────────────────── */
/* The loan taken for an asset (a vehicle, a house), if one is linked and still open, with what is left to pay and what is really yours. */
const loanOnAsset = r => { const l = r.a.loanId && !r.sold ? owingReport().find(x => x.id === r.a.loanId && x.side === 'borrowed' && !x.settled && x.currency === r.currency) : null; return l ? { l, left: l.outstanding, own: r.value - l.outstanding } : null; };
/* The loan linked to an asset once it is paid off: nothing is left to pay, but it stays on the asset as part of its story. */
const paidLoanOf = r => { const l = r.a.loanId ? owingReport().find(x => x.id === r.a.loanId && x.side === 'borrowed' && x.settled) : null; return l || null; };
/* What a vehicle or house bought with a loan really cost: the price (paid up front plus what the loan financed), and on top of it the interest and charges. The price is what it is worth; the interest is the cost of borrowing. */
const costParts = r => {
  const l = r.a.loanId ? owingReport().find(x => x.id === r.a.loanId && x.side === 'borrowed' && x.currency === r.currency) : null;
  if (!l || !(r.a.cost > 0) || l.given <= r.a.cost) return null;
  const interest = l.given - r.a.cost;
  return { upfront: Math.max(0, r.bought - r.a.cost), financed: r.a.cost, interest, total: r.bought + interest, price: r.bought, repaid: l.returned, left: Math.max(0, l.outstanding) };
};
const gainText = r => r.atCost ? T('At cost') : (r.gain >= 0 ? '+' : '−') + fmt(Math.abs(r.gain), r.currency);
function assetRow(r) {
  const ln = loanOnAsset(r), line = investLine(r) || [ASSET_LABEL(r.group), !r.sold && r.qty && isPriced(r.group) && qtyText(r.a, r.qty), ln && T('Loan left') + ' ' + fmt(ln.left, r.currency)].filter(Boolean).join(' · ');
  return `<button class="mrow link-row owe asset" data-act="open-asset" data-id="${esc(r.id)}"><span class="tx-ico sm">${icon(assetIcon(r.group, r.a.sip))}</span>
    <div class="grow"><b>${esc(r.name)}</b><br><small class="muted">${esc(line)}</small></div>
    <span>${r.sold ? `<small class="muted">${eT('Sold')}</small>` : `${fmt(r.value, r.currency)}<br><small class="${r.atCost ? 'muted' : r.gain >= 0 ? 'pos' : 'neg'}">${esc(gainText(r))}</small>`}</span></button>`;
}
/* One icon for each kind, the same in the lists and in the picker, so no two look alike. */
const assetIcon = (group, sip) => ({ gold: 'coin', stocks: 'trend', mf: sip ? 'repeat' : 'chart', bonds: 'receipt', pf: 'shield', house: 'home', land: 'tag', vehicle: 'car', others: 'wallet' })[group] || 'wallet';
const isInvestment = g => g === 'stocks' || g === 'mf' || g === 'bonds';
function assetSection() {
  const all = assetReport(), held = all.filter(r => !r.sold), sold = all.filter(r => r.sold);
  const part = (rows, title) => {
    const totals = [...new Set(rows.map(r => r.currency))].map(c => fmt(rows.filter(r => r.currency === c).reduce((s, r) => s + r.value, 0), c));
    return `<div class="sec-row"><h2>${title}${totals.length ? ` <small class="muted">${totals.map(esc).join(' · ')}</small>` : ''}</h2></div>
      ${rows.length ? `<div class="card pad">${rows.map(assetRow).join('')}</div>` : sold.length ? '' : emptyNote(T('Nothing recorded'))}`;
  };
  const inv = held.filter(r => isInvestment(r.group)), other = held.filter(r => !isInvestment(r.group));
  return (inv.length ? part(inv, eT('Investments')) : '') + (other.length || !inv.length ? part(other, inv.length ? eT('Other assets') : eT('Assets')) : '') + `
    ${sold.length ? `<details class="settled"><summary>${eT('Sold')} · ${sold.length}</summary><div class="card pad">${sold.map(assetRow).join('')}</div></details>` : ''}`;
}

/* ───────────────────────── one asset ───────────────────────── */
function assetSheet(id) {
  const o = openSheet('<div id="gview"></div>'), root = $('#gview', o);
  const draw = () => {
    const r = assetReport().find(x => x.id === id); if (!r) return closeSheet();
    const a = r.a, priced = isPriced(r.group), u = r.unit;
    const priceLine = !priced || r.sold ? '' : u ? `${fmt(Math.round(u.price * factor(a.currency)), a.currency)} ${a.group === 'gold' ? T('per gram') : a.group === 'stocks' ? T('per share') : T('per unit')} · ${u.market ? T('market price, {date}', { date: shortDate(u.asOf) }) : T('your price, {date}', { date: shortDate(u.asOf) })}` : T('No price yet');
    const history = r.moves.map(e => `<button class="mrow link-row mv" data-x="mv" data-v="${esc(e.id)}"><div class="grow"><b>${esc(e.desc)}</b><br><small class="muted">${esc([shortDate(e.date), accountName(accountOf(e)), e.type === 'income' ? T('Income') : T('Expense'), e.asset.qty && (e.asset.est ? '≈' : '') + fmtQty(e.asset.qty)].filter(Boolean).join(' · '))}</small></div><span class="${e.type === 'income' ? 'pos' : 'neg'}">${fmt(assetValueOf(e), a.currency)}</span></button>`).join('');
    root.innerHTML = `<div class="sh-head"><h2>${esc(a.name)}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <p class="note">${[ASSET_LABEL(a.group), priced && r.qty && qtyText(a, r.qty), a.boughtOn && fullDate(a.boughtOn), a.place, a.reg, a.insured && T('Insured until {date}', { date: fullDate(a.insured) }), a.soldOn && T('Sold {date}', { date: fullDate(a.soldOn) }), a.note].filter(Boolean).map(esc).join(' · ')}</p>
      <div class="loan${a.pf ? ' pfcard' : ''}"><div class="loan-n"><div><small>${eT('Invested')}</small><b>${fmt(r.bought, a.currency)}</b></div>${r.received ? `<div><small>${eT('Received')}</small><b>${fmt(r.received, a.currency)}</b></div>` : ''}${r.interest ? `<div><small>${eT('Interest received')}</small><b class="pos">${fmt(r.interest, a.currency)}</b></div>` : ''}${r.sold ? '' : `<div><small>${eT('Value now')}</small><b>${fmt(r.value, a.currency)}</b></div>`}<div><small>${eT('Gain')}</small><b class="${r.atCost ? '' : r.gain >= 0 ? 'pos' : 'neg'}">${esc(r.atCost ? '—' : gainText(r))}</b></div></div>
        ${priceLine ? `<p class="note" id="price">${esc(priceLine)}</p>` : ''}${u && u.market && a.group === 'gold' ? `<p class="note">${eT('International market price. Shop prices add duty, tax and making charges.')}</p>` : ''}${r.realised && priced ? `<p class="note">${eT('Gain on what was sold')}: <b class="${r.realised >= 0 ? 'pos' : 'neg'}">${(r.realised >= 0 ? '+' : '−') + fmt(Math.abs(r.realised), a.currency)}</b></p>` : ''}</div>
      ${(ln => ln ? `<div class="loan"><div class="loan-n"><div><small>${eT('Loan left')}</small><b class="neg">${fmt(ln.left, a.currency)}</b></div><div><small>${eT('You own')}</small><b class="${ln.own < 0 ? 'neg' : ''}">${money(ln.own, a.currency)}</b></div></div>
        <button class="mrow link-row" data-x="loan-open" data-v="${esc(ln.l.id)}"><span class="tx-ico sm">${icon('loan')}</span><div class="grow"><b>${esc(ln.l.name)}</b><br><small class="muted">${esc([groupLabel(ln.l.group), ln.l.emi && T('{a} of {b} paid', { a: ln.l.emi.paid, b: ln.l.emi.months })].filter(Boolean).join(' · '))}</small></div>${icon('next')}</button></div>` : '')(loanOnAsset(r))}
      ${(pl => pl ? `<div class="loan"><button class="mrow link-row" data-x="loan-open" data-v="${esc(pl.id)}"><span class="tx-ico sm">${icon('loan')}</span><div class="grow"><b>${esc(pl.name)}</b><br><small class="muted">${esc([T('Loan paid off'), pl.emi && T('{a} of {b} paid', { a: pl.emi.paid, b: pl.emi.months }), fmt(pl.returned, pl.currency) + ' ' + T('repaid')].filter(Boolean).join(' · '))}</small></div>${icon('next')}</button></div>` : '')(paidLoanOf(r))}
      ${(c => c ? `<div class="lbl">${eT('What it cost')}</div><div class="card pad">${c.upfront ? `<div class="cost-row"><span>${eT('Paid up front')}</span><b>${fmt(c.upfront, a.currency)}</b></div>` : ''}<div class="cost-row"><span>${eT('Paid by the loan')}</span><b>${fmt(c.financed, a.currency)}</b></div><div class="cost-row"><span>${eT('Price')}</span><b>${fmt(c.price, a.currency)}</b></div><div class="cost-row"><span>${eT('Interest and charges')}</span><b class="neg">${fmt(c.interest, a.currency)}</b></div><div class="cost-row net"><span>${eT('Total it cost you')}</span><b>${fmt(c.total, a.currency)}</b></div></div><p class="note">${eT('The price is what the vehicle is counted at. Interest is the cost of borrowing and is not part of its value.')}</p>` : '')(costParts(r))}
      ${investExtras(r)}
      ${r.sold ? '' : investActions(r) || `<button class="cta" data-x="buy">${priced ? eT('Buy more') : eT('Add money')}</button>
      <div class="btns two"><button class="btn" data-x="value">${priced ? eT('Set price') : eT('Update value')}</button><button class="btn" data-x="sell">${priced ? eT('Sell') : eT('Money received')}</button></div>`}
      ${history ? `<div class="lbl">${eT('Payments')}</div><div class="card pad" id="gmoves">${history}</div>` : ''}
      <div class="btns two"><button class="btn" data-x="link">${eT('Link recorded entries')}</button></div>
      <div class="btns two"><button class="btn" data-x="edit">${icon('edit')} ${eT('Edit')}</button><button class="btn danger" data-x="del">${icon('trash')} ${eT('Delete')}</button></div>`;
    fitAmounts();
  };
  draw();
  refreshPrices().then(changed => { if (changed && root.isConnected) draw(); });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x;
    if (x === 'close') closeSheet();
    else if (x === 'buy' || x === 'sell') assetMove(id, x);
    else if (x === 'value') assetPrice(id);
    else if (x === 'mv') assetMove(id, null, t.dataset.v);
    else if (x === 'loan-open') { closeSheet(); owingSheet(t.dataset.v); }
    else if (x === 'link') assetLink(id);
    else if (x === 'edit') assetForm(id);
    else if (x === 'del') deleteAsset(id);
    else if (x.startsWith('inv-')) investClick(id, x, t);
    else if (x.startsWith('pf-')) pfClick(id, x);
  });
}
async function deleteAsset(id) {
  const a = assetById(id); if (!a) return;
  if (!(await askConfirm({ title: T('Delete “{name}”?', { name: a.name }), message: T('Its entries stay in your income and spending.'), ok: T('Delete'), danger: true }))) return;
  const old = { ...a }; del('assets', id); closeSheet(); toast(T('Deleted'), () => { put('assets', old); toast(T('Restored')); });
}

const assetEntry = ({ asset, account, income, amount, value, qty, desc, date, id, createdAt, note = '', fee = 0, est = false, sip = '', int = '' }) => ({ id: id || uid(), bookId: PERSONAL_ID, type: income ? 'income' : 'expense', desc, accountId: account, amount,
  paidBy: me().id, split: income ? {} : { [me().id]: amount }, method: 'equal', date, cat: income ? '📈' : '🧾', note, createdAt: createdAt || now(), asset: { id: asset, ...(qty ? { qty } : {}), ...(value ? { value } : {}), ...(fee ? { fee } : {}), ...(est ? { est: true } : {}), ...(sip ? { sip } : {}), ...(int ? { int } : {}) } });

/* Buying or paying in, selling or receiving. Also edits one already recorded. */
function assetMove(id, kind, entryId, pre = {}) {
  const a = assetById(id); if (!a) return;
  const r = assetReport().find(x => x.id === id), ex = entryId && S.doc.entries[entryId], priced = isPriced(a.group), stock = a.group === 'stocks';
  if (ex) kind = ex.type === 'income' ? 'sell' : 'buy';
  const buy = kind === 'buy', cur = a.currency;
  let accId = ex ? accountOf(ex).id : '';
  const choices = () => inViewFirst(openAccounts(accId), cur);
  let last = null; try { last = localStorage.getItem('sb.acc'); } catch {}
  if (!ex) accId = [r.moves[0] && accountOf(r.moves[0]).id, choices().some(x => x.id === last && x.currency === cur) && last].find(x => choices().some(c => c.id === x)) || (choices().find(c => c.currency === cur) || choices()[0]).id;
  const account = () => accountList().find(x => x.id === accId) || mainAccount(cur);
  const F = { amount: ex ? toInput(assetValueOf(ex), cur) : pre.amount ? toInput(pre.amount, cur) : '', other: ex && account().currency !== cur ? toInput(ex.amount, account().currency) : '', qty: ex && ex.asset.qty ? fmtQty(ex.asset.qty) : '', date: ex ? ex.date : isoDay(Date.now()), all: !!pre.all,
    fee: ex && ex.asset.fee ? toInput(ex.asset.fee, cur) : '', px: '' };
  if (stock) {
    if (ex && ex.asset.qty) F.px = String(Math.round((assetValueOf(ex) + (ex.type === 'income' ? ex.asset.fee || 0 : -(ex.asset.fee || 0))) / factor(cur) / ex.asset.qty * 10000) / 10000);
    else if (r.unit) F.px = String(Math.round(r.unit.price * 10000) / 10000);                     // the price in use, to be changed to what was really paid or got
  }
  const total = () => { const q = readQty(F.qty), px = toNumber(F.px, 4) || 0, fee = parseMoney(F.fee, cur), gross = Math.round(q * px * factor(cur)); return { q, px, fee, gross, net: buy ? gross + fee : Math.max(0, gross - fee) }; };
  const title = ex ? T('Edit payment') : buy ? (priced ? T('Buy more') : T('Add money')) : priced ? T('Sell') : T('Money received');
  const o = openSheet('<div id="gmove"></div>'), root = $('#gmove', o);
  const pull = () => { root.querySelectorAll('input[id^="g-"]').forEach(i => { F[i.id.slice(2)] = i.type === 'checkbox' ? i.checked : i.value; }); if (stock) F.amount = toInput(total().net, cur); };
  const sumHtml = () => { const t = total(); if (!stock || !t.q) return '';
    const gain = !buy ? t.net - Math.round(t.q * r.avg) : 0;
    return `<div class="sum"><div><span>${esc(fmtQty(t.q))} × ${esc(fmt(Math.round(t.px * factor(cur)), cur))}</span><span>${esc(fmt(t.gross, cur))}</span></div><div><span>${eT('Fees and taxes')}</span><span>${t.fee ? (buy ? '' : '− ') + esc(fmt(t.fee, cur)) : '—'}</span></div><div><span>${buy ? eT('You pay') : eT('You receive')}</span><span>${esc(fmt(t.net, cur))}</span></div>${!buy && r.avg ? `<div><span><small>${eT('Cost of these shares (average {price})', { price: fmt(Math.round(r.avg), cur) })}</small></span><span><small>${esc(fmt(Math.round(t.q * r.avg), cur))}</small></span></div><div><span>${eT('Gain')}</span><span class="${gain >= 0 ? 'pos' : 'neg'}">${gain >= 0 ? '+' : '−'}${esc(fmt(Math.abs(gain), cur))}</span></div>` : ''}</div>`; };
  function draw() {
    const acc = accId ? account() : null, abroad = acc && acc.currency !== cur;
    root.innerHTML = `<div class="sh-head"><h2>${esc(title)}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <p class="note">${esc(a.name)}</p>
      ${priced ? `<label class="field"><span>${esc(qtyLabel(a.group))}</span><input id="g-qty" inputmode="decimal" autocomplete="off" value="${esc(F.qty)}" placeholder="${buy && !ex && a.group === 'mf' && a.code ? eT('Optional') : '0'}"></label>` : ''}
      ${stock ? `<div class="row2"><label class="field"><span>${esc(unitPriceLabel(a.group))} (${esc(cur)})</span><input id="g-px" inputmode="decimal" autocomplete="off" value="${esc(F.px)}" placeholder="0"></label><label class="field"><span>${eT('Fees and taxes')} (${esc(cur)})</span><input id="g-fee" inputmode="decimal" autocomplete="off" value="${esc(F.fee)}" placeholder="${eT('Optional')}"></label></div><div id="g-sum">${sumHtml()}</div>`
        : `<label class="field"><span>${eT('Amount')} (${esc(cur)})</span><input id="g-amount" inputmode="decimal" autocomplete="off" value="${esc(F.amount)}" placeholder="0"></label>${buy && !ex && a.group === 'mf' && a.code ? `<p class="note">${eT('Units are worked out from the price of the day when left empty.')}</p>` : ''}`}
      <div class="lbl">${buy ? eT('Paid from') : eT('Received in')}</div><div class="pcs scroll" id="accs">${payerChips(choices(), accId, buy && !ex)}</div>
      ${acc ? `<p class="note">${buy ? eT('It is added to your spending.') : eT('It is added to your income.')}</p>` : ''}
      ${abroad ? `<label class="field"><span>${buy ? eT('Amount paid') : eT('Amount received')} (${esc(acc.currency)})</span><input id="g-other" inputmode="decimal" autocomplete="off" value="${esc(F.other)}" placeholder="0"></label>` : ''}
      <label class="field"><span>${eT('Date')}</span><input id="g-date" type="date" data-required value="${esc(F.date)}"></label>
      ${!buy && !ex ? `<label class="togrow check"><input id="g-all" type="checkbox" ${F.all ? 'checked' : ''}><span>${eT('Nothing is left of it')}</span></label>` : ''}
      <div class="btns"><button class="cta" data-x="save">${eT('Save')}</button>${ex ? `<button class="btn danger" data-x="del" aria-label="${eT('Delete')}">${icon('trash')}</button>` : ''}</div>
      ${ex ? `<div class="btns two"><button class="btn" data-x="unlink">${eT('Unlink')}</button></div>` : ''}`;
    keepChosenInSight(root);
  }
  const back = () => { closeSheet(); assetSheet(id); };
  async function save() {
    const acc = accId ? account() : null, abroad = acc && acc.currency !== cur, value = stock ? total().net : parseMoney(F.amount, cur), amount = abroad ? parseMoney(F.other, acc.currency) : value;
    let qty = priced ? readQty(F.qty) : 0, est = false;
    const say = (msg, key) => { toast(msg); const i = $('#g-' + key, root); if (i) i.focus(); };
    if (stock && priced && !(toNumber(F.px, 4) > 0)) return say(T('Enter an amount'), 'px');
    if (priced && buy && !qty && !ex && a.group === 'mf' && a.code && value > 0) {                // units left empty: price of that day
      const nav = (await navOn(a.code, F.date)) || (r.unit && r.unit.price);
      if (nav > 0) { qty = Math.round(value / factor(cur) / nav * 10000) / 10000; est = qty > 0; }
    }
    if (priced && buy && !qty) return say(T('Enter the quantity'), 'qty');
    if (value <= 0 && !(F.all && !buy)) return say(T('Enter an amount'), 'amount');
    if (abroad && amount <= 0 && value > 0) return say(T('Enter an amount'), 'other');
    const held = r.qty + (ex && !buy ? ex.asset.qty || 0 : 0);
    if (priced && !buy && qty > held) return say(T('That is more than you hold'), 'qty');
    const before = { ...a }, closes = !buy && !ex && (F.all || (priced && qty && qty >= held));
    let made = null;
    batchPuts(() => {
      if (!acc) put('assets', { ...a, cost: a.cost + value, qty: Math.round((a.qty + qty) * 10000) / 10000 });      // paid without an entry
      else if (value > 0) {
        const entry = assetEntry({ asset: id, account: storeAccount(acc).id, income: !buy, amount, value: abroad ? value : 0, qty, date: F.date, id: ex && ex.id, createdAt: ex && ex.createdAt, note: ex ? ex.note : '',
          desc: ex ? ex.desc : T(buy ? 'Bought {name}' : 'Received from {name}', { name: a.name }), fee: stock ? total().fee : 0, est });
        made = entry.id; put('entries', { ...(ex && ex.receipts ? { receipts: ex.receipts } : {}), ...entry });
      }
      if (closes) put('assets', { ...assetById(id), soldOn: F.date });
    });
    buzz(); back(); toast(T('Saved'), ex ? undefined : () => { batchPuts(() => { if (made) del('entries', made); put('assets', before); }); if ($('#gview')) assetSheet(id); });
  }
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); pull(); save(); } });
  root.addEventListener('input', e => { if (stock && /^g-(qty|px|fee)$/.test(e.target.id)) { pull(); const s = $('#g-sum', root); if (s) s.innerHTML = sumHtml(); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x; pull();
    if (x === 'close') back();
    else if (x === 'acc') { accId = t.dataset.v; F.other = ''; draw(); }
    else if (x === 'unlink') { const old = { ...ex }; put('entries', withoutLink(old, 'asset')); back(); toast(T('Payment unlinked'), () => { put('entries', old); if ($('#gview')) assetSheet(id); }); }
    else if (x === 'del') { const old = del('entries', ex.id); back(); toast(T('Entry deleted'), () => { put('entries', old); toast(T('Restored')); if ($('#gview')) assetSheet(id); }); }
    else if (x === 'save') save();
  });
  draw();
  if (!ex) setTimeout(() => { const i = $('#g-' + (priced ? 'qty' : 'amount'), root); i && i.focus(); }, 60);
}

/* The price of one unit, or the value of the whole thing, typed by hand. */
function assetPrice(id) {
  const a = assetById(id); if (!a) return;
  const r = assetReport().find(x => x.id === id), priced = isPriced(a.group), o = openSheet('<div id="gprice"></div>'), root = $('#gprice', o);
  const shown = priced ? (r.unit ? String(Math.round(r.unit.price * 10000) / 10000) : '') : toInput(r.value, a.currency);
  root.innerHTML = `<div class="sh-head"><h2>${priced ? eT('Set price') : eT('Update value')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <p class="note">${esc(a.name)}</p>
    <label class="field"><span>${priced ? esc(unitPriceLabel(a.group)) : eT('Value now')} (${esc(a.currency)})</span><input id="g-v" inputmode="decimal" autocomplete="off" value="${esc(shown)}" placeholder="0"></label>
    ${priced && a.live && priceKey(a) ? `<p class="note">${eT('The market price replaces this the next time it is fetched. Turn it off under Edit to keep your own.')}</p>` : ''}
    <button class="cta" data-x="save">${eT('Save')}</button>`;
  const back = () => { closeSheet(); assetSheet(id); };
  const save = () => {
    const typed = $('#g-v', root).value.trim(), n = toNumber(typed, priced ? 4 : digits(a.currency)), old = { ...a };
    if (!typed || !(n >= 0) || (priced && !n)) { toast(T('Enter an amount')); return $('#g-v', root).focus(); }
    put('assets', priced ? { ...a, price: n, priceAt: now() } : { ...a, value: parseMoney(typed, a.currency), valueAt: now() });
    back(); toast(T('Saved'), () => { put('assets', old); if ($('#gview')) assetSheet(id); });
  };
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'g-v') { e.preventDefault(); save(); } });
  root.addEventListener('click', e => { const t = e.target.closest('[data-x]'); if (!t) return; if (t.dataset.x === 'close') back(); else if (t.dataset.x === 'save') save(); });
  setTimeout(() => { const i = $('#g-v', root); i && i.focus(); }, 60);
}

/* Ties entries recorded earlier (from a statement, say) to this asset, so nothing is counted twice. */
function assetLink(id) {
  const a = assetById(id); if (!a) return;
  const o = openSheet('<div id="glink"></div>'), root = $('#glink', o);
  let q = ''; const sel = new Set();
  const found = () => bookEntries(PERSONAL_ID).filter(e => (e.type === 'expense' || e.type === 'income') && !e.owe && !e.repeat && !assetOf(e) && !subOf(e) && entryCur(e) === a.currency
    && (!q || (entryText(e) + ' ' + toInput(e.amount, a.currency) + ' ' + e.date).toLowerCase().includes(q)));
  const list = () => {
    const all = found();
    $('#gfound', root).innerHTML = (all.length ? `<div class="card pad">${all.slice(0, 30).map(e => `<button class="mrow link-row mv" data-x="tick" data-v="${esc(e.id)}" aria-pressed="${sel.has(e.id)}">${tickBox(sel.has(e.id))}<div class="grow"><b>${esc(e.desc)}</b><br><small class="muted">${esc([fullDate(e.date), accountName(accountOf(e)), e.type === 'income' ? T('Income') : T('Expense')].join(' · '))}</small></div><span class="${e.type === 'income' ? 'pos' : 'neg'}">${fmt(e.amount, a.currency)}</span></button>`).join('')}</div>` : `<p class="note">${eT('No match')}</p>`)
      + (all.length ? tickedBtn(sel.size) : '');
  };
  root.innerHTML = `<div class="sh-head"><h2>${eT('Link recorded entries')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <p class="note">${esc(a.name)}</p><input id="gq" class="desc" placeholder="${eT('Search description, amount or date')}" autocomplete="off" autocapitalize="off"><div id="gfound"></div>`;
  const back = () => { closeSheet(); assetSheet(id); };
  const link = entries => {
    const before = entries.map(e => ({ ...e }));
    batchPuts(() => entries.forEach(e => put('entries', { ...e, asset: { id } })));
    back(); toast(Tn(entries.length, '{n} entry linked', '{n} entries linked'), () => { batchPuts(() => before.forEach(e => put('entries', e))); if ($('#gview')) assetSheet(id); });
  };
  list();
  root.addEventListener('input', e => { if (e.target.id === 'gq') { q = e.target.value.trim().toLowerCase(); list(); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x;
    if (x === 'close') back();
    else if (x === 'tick') { const v = t.dataset.v; sel.has(v) ? sel.delete(v) : sel.add(v); list(); }
    else if (x === 'linkticked') { if (sel.size) link([...sel].map(i => S.doc.entries[i]).filter(Boolean)); }
  });
}

function assetForm(id, group, pre = {}) {
  if (!id && group === 'vehicle') return vehicleForm(pre);                 // a vehicle is bought in parts, from several places: its own form
  const ex = assetById(id), today = isoDay(Date.now()), cur0 = ex ? ex.currency : viewCurrency();
  const untouched = !!ex && !assetMoves().has(ex.id);
  const F = ex ? { group: ex.group, name: ex.name, currency: ex.currency, qty: ex.qty ? fmtQty(ex.qty) : '', karat: ex.karat, code: ex.code, live: ex.live, cost: ex.cost ? toInput(ex.cost, ex.currency) : '', date: ex.boughtOn, note: ex.note, 'c-closed': !!ex.soldOn, 'c-on': ex.soldOn || '', 'c-why': ex.closeNote || '', reg: ex.reg || '', insured: ex.insured || '', place: ex.place || '', loanId: ex.loanId || '', accId: '', value: '', price: '', find: '' }
    : { group: group || 'gold', name: '', currency: cur0, qty: '', karat: 22, code: '', live: true, cost: '', date: today, note: '', reg: '', insured: '', place: '', loanId: '', accId: mainAccount(cur0).id, value: '', price: '', find: '' };
  if (!ex && pre.name) F.name = pre.name;
  const o = openSheet('<div id="gform"></div>'), root = $('#gform', o);
  let funds = null;
  const account = () => F.accId ? accountList().find(a => a.id === F.accId) : null;
  const currency = () => (account() || {}).currency || F.currency;
  const pull = () => root.querySelectorAll('input[id^="g-"]').forEach(i => { F[i.id.slice(2)] = i.type === 'checkbox' ? i.checked : i.value; });
  const field = (key, label, extra = '') => `<label class="field"><span>${label}</span><input id="g-${key}" value="${esc(F[key])}" ${extra}></label>`;
  const number = (key, label, hint = '0') => field(key, label, `inputmode="decimal" autocomplete="off" placeholder="${esc(hint)}"`);
  const fundList = () => funds === null ? '' : funds.length ? `<div class="card pad">${funds.slice(0, 8).map(f => `<button class="mrow link-row" data-x="fund" data-v="${esc(f.code)}"><div class="grow">${esc(f.name)}</div></button>`).join('')}</div>` : `<p class="note">${eT('No match')}</p>`;
  function draw() {
    const cur = currency(), g = F.group, priced = isPriced(g), market = g === 'gold' || (g === 'mf' && cur === 'INR');
    const money_ = fresh => fresh || untouched;
    root.innerHTML = `<div class="sh-head"><h2>${ex ? eT('Edit') : eT('Add asset')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <div class="pcs" id="g-groups">${(ex ? ['gold', 'stocks', 'mf', 'bonds', 'pf', 'land', 'house', 'vehicle', 'others'] : ['gold', 'pf', 'land', 'house', 'vehicle', 'others']).map(k => `<button class="pc ${g === k ? 'on' : ''}" data-x="group" data-v="${k}" aria-pressed="${g === k}">${esc(ASSET_LABEL(k))}</button>`).join('')}</div>
      ${g === 'mf' ? `<div class="addrow"><input id="g-find" value="${esc(F.find)}" placeholder="${eT('Search funds by name')}" autocomplete="off"><button class="btn" data-x="find">${eT('Search')}</button></div><div id="gfunds">${fundList()}</div>${F.code ? `<p class="note">${eT('Fund number {n}', { n: F.code })}</p>` : ''}` : ''}
      ${field('name', eT('Name'), 'maxlength="80" autocomplete="off"')}
      ${g === 'gold' ? `<div class="lbl">${eT('Purity')}</div><div class="pcs" id="g-karats">${KARATS.map(k => `<button class="pc ${+F.karat === k ? 'on' : ''}" data-x="karat" data-v="${k}" aria-pressed="${+F.karat === k}">${k}K</button>`).join('')}</div>` : ''}
      ${ex ? '' : `<div class="lbl">${eT('Paid from')}</div><div class="pcs scroll" id="accs">${payerChips(inViewFirst(openAccounts(F.accId), cur0), F.accId, true)}</div>${F.accId ? `<p class="note">${eT('It is added to your spending.')}</p>` : ''}`}
      ${!ex && !F.accId ? `<div class="field"><span>${eT('Currency')}</span><button class="curbtn" data-x="cur"><b>${esc(curTitle(F.currency))}</b><small>${esc(curName(F.currency))}</small>${icon('next')}</button></div>` : ''}
      ${priced && money_(!ex) ? number('qty', esc(qtyLabel(g))) : ''}
      ${money_(!ex) ? number('cost', `${eT('Amount paid')} (${esc(cur)})`) : ''}
      ${field('date', eT('Bought on'), 'type="date" data-required')}
      ${market ? `<label class="togrow check"><input id="g-live" type="checkbox" ${F.live ? 'checked' : ''}><span>${eT('Show the market price when online')}</span></label>` : ''}
      ${!ex ? (priced ? number('price', `${esc(unitPriceLabel(g))} (${esc(cur)})`, T('Optional')) : number('value', `${eT('Value now')} (${esc(cur)})`, T('Optional'))) : ''}
      ${(loans => loans.length ? `<div class="lbl">${eT('Loan on it')}</div><div class="pcs" id="g-loans"><button class="pc ${F.loanId ? '' : 'on'}" data-x="loan" data-v="">${eT('No loan')}</button>${loans.map(l => `<button class="pc ${F.loanId === l.id ? 'on' : ''}" data-x="loan" data-v="${esc(l.id)}" aria-pressed="${F.loanId === l.id}"><span class="pn">${esc(l.name)} · ${l.settled ? eT('Paid off') : fmt(l.outstanding, l.currency)}</span></button>`).join('')}</div>` : '')(owingReport().filter(l => l.side === 'borrowed' && l.currency === cur && true))}
      ${g === 'house' || g === 'land' ? field('place', eT('Where it is'), `maxlength="80" autocomplete="off" placeholder="${eT('Place or address, optional')}"`) : ''}
      ${g === 'vehicle' ? `${field('reg', eT('Registration number'), `maxlength="20" autocomplete="off" placeholder="${eT('Optional')}"`)}${field('insured', eT('Insurance renews on'), 'type="date"')}` : ''}
      ${field('note', eT('Note'), `maxlength="300" placeholder="${eT('Optional')}"`)}
      ${ex ? closeFields({ closed: F['c-closed'], on: F['c-on'], why: F['c-why'] }, 'g-c') : ''}
      <button class="cta" data-x="save">${eT('Save')}</button>`;
    keepChosenInSight(root);
  }
  async function findFunds() {
    const text = F.find.trim(); if (text.length < 3) return toast(T('Type at least three letters'));
    if (!navigator.onLine) return toast(T('You are offline'));
    try { funds = await searchFunds(text); }
    catch { return toast(T('Could not fetch the list')); }
    const box = $('#gfunds', root); if (box) box.innerHTML = fundList();
  }
  const back = () => { closeSheet(); if (ex) assetSheet(ex.id); };
  function save() {
    const name = F.name.trim(), cur = currency(), g = F.group, priced = isPriced(g), acc = ex ? null : account(), changes = !ex || untouched;
    const say = (msg, key) => { toast(msg); const i = $('#g-' + key, root); if (i) i.focus(); };
    if (!name) return say(T('Enter a name'), 'name');
    const qty = changes && priced ? readQty(F.qty) : ex ? ex.qty : 0, cost = changes ? parseMoney(F.cost, cur) : ex.cost;
    if (changes && priced && !qty) return say(T('Enter the quantity'), 'qty');
    if (cost < 0 || (acc && cost <= 0)) return say(T('Enter an amount'), 'cost');
    const typedPrice = !ex && priced && F.price.trim() ? toNumber(F.price, 4) : 0, typedValue = !ex && !priced && F.value.trim() ? parseMoney(F.value, cur) : null;
    const rec = { ...(ex || { price: 0, priceAt: 0, value: 0, valueAt: 0, soldOn: '', createdAt: now() }), id: ex ? ex.id : uid(), name, group: g, currency: cur, karat: g === 'gold' ? +F.karat : 24, code: g === 'mf' ? F.code : g === 'stocks' && ex ? ex.code : '',
      live: g === 'stocks' ? !!(ex && ex.live) : (g === 'gold' || (g === 'mf' && cur === 'INR')) && !!F.live, boughtOn: F.date, note: F.note.trim(), qty: acc ? 0 : qty, cost: acc ? 0 : cost };
    if (F.loanId) rec.loanId = F.loanId; else delete rec.loanId;
    if ((g === 'house' || g === 'land') && F.place.trim()) rec.place = F.place.trim(); else delete rec.place;
    if (g === 'vehicle' && F.reg.trim()) rec.reg = F.reg.trim(); else delete rec.reg;
    if (g === 'vehicle' && /^\d{4}-\d{2}-\d{2}$/.test(F.insured)) rec.insured = F.insured; else delete rec.insured;
    if (ex) { rec.soldOn = F['c-closed'] ? (F['c-on'] || today) : ''; if (F['c-closed'] && String(F['c-why']).trim()) rec.closeNote = String(F['c-why']).trim(); else delete rec.closeNote; }
    if (typedPrice > 0) { rec.price = typedPrice; rec.priceAt = now(); }
    if (typedValue !== null) { rec.value = typedValue; rec.valueAt = now(); }
    batchPuts(() => {
      put('assets', rec);
      if (acc) put('entries', { ...assetEntry({ asset: rec.id, account: storeAccount(acc).id, income: false, amount: cost, qty: priced ? qty : 0, desc: T('Bought {name}', { name }), date: F.date || today }), createdAt: typedValue !== null ? rec.valueAt - 1 : now() });
    });
    closeSheet(); assetSheet(rec.id); toast(T('Saved'));
  }
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); pull(); if (e.target.id === 'g-find') findFunds(); else save(); } });
  root.addEventListener('change', e => { if (e.target.id === 'g-live') pull(); else if (e.target.id === 'g-c-closed') { pull(); if (F['c-closed'] && !F['c-on']) F['c-on'] = today; draw(); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x, v = t.dataset.v; pull();
    if (x === 'close') back();
    else if (x === 'group') { if (v === 'vehicle' && !ex) { closeSheet(); vehicleForm({ name: F.name }); } else { F.group = v; draw(); } }
    else if (x === 'karat') { F.karat = +v; draw(); }
    else if (x === 'loan') { F.loanId = v; draw(); }
    else if (x === 'acc') { F.accId = v; draw(); }
    else if (x === 'cur') pickCurrency(F.currency).then(c => { if (c) { F.currency = c; draw(); } });
    else if (x === 'find') findFunds();
    else if (x === 'fund') { const f = funds.find(y => y.code === v); F.code = f.code; F.name = f.name.slice(0, 80); funds = null; F.currency = 'INR'; draw(); }
    else if (x === 'save') save();
  });
  draw();
}

/* ───────────────────────── a vehicle ─────────────────────────
   A vehicle is bought in parts, often from different places: some in cash, some from a bank, the rest by a loan.
   Each payment source is its own entry linked to the vehicle; whatever is not paid from an account (the loan's share) is the vehicle's own `cost`,
   so the price is everything together and the loan's interest stays apart from it (see costParts). */
function vehicleForm(pre = {}) {
  const today = isoDay(Date.now()), cur0 = viewCurrency();
  const V = { name: pre.name || '', reg: '', price: '', date: today, currency: cur0, sources: [{ acc: '', amt: '' }], loanId: '', insured: '', value: '', note: '' };
  const o = openSheet('<div id="vform"></div>'), root = $('#vform', o);
  const pool = () => openAccounts().filter(a => a.currency === V.currency);
  const taken = i => V.sources.map((s, k) => k !== i && s.acc).filter(Boolean);
  const pull = () => { root.querySelectorAll('input[id^="v-"]').forEach(i => { const m = i.id.match(/^v-(amt)(\d+)$/); if (m) V.sources[+m[2]].amt = i.value; else V[i.id.slice(2)] = i.value; }); };
  const paid = () => V.sources.reduce((s, x) => s + (x.acc ? parseMoney(x.amt, V.currency) : 0), 0);
  const sumLine = () => { const price = parseMoney(V.price, V.currency), left = Math.max(0, price - paid());
    return price > 0 ? (paid() > price ? `<span class="neg">${esc(T('The parts add up to more than the price'))}</span>` : esc(T('Paid now {a} · the rest {b}', { a: fmt(paid(), V.currency), b: fmt(left, V.currency) }))) : ''; };
  const loans = () => owingReport().filter(l => l.side === 'borrowed' && l.currency === V.currency);
  const field = (key, label, extra = '') => `<label class="field"><span>${label}</span><input id="v-${key}" value="${esc(V[key])}" ${extra}></label>`;
  function draw() {
    const price = parseMoney(V.price, V.currency), rest = Math.max(0, price - paid());
    root.innerHTML = `<div class="sh-head"><h2>${eT('Add vehicle')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      ${field('name', eT('Name'), `maxlength="80" autocomplete="off" placeholder="${eT('Bike, car, scooter')}"`)}
      ${field('reg', eT('Registration number'), `maxlength="20" autocomplete="off" placeholder="${eT('Optional')}"`)}
      <div class="field"><span>${eT('Currency')}</span><button class="curbtn" data-x="cur"><b>${esc(curTitle(V.currency))}</b><small>${esc(curName(V.currency))}</small>${icon('next')}</button></div>
      ${field('price', `${eT('Price')} (${esc(V.currency)})`, `inputmode="decimal" autocomplete="off" placeholder="${eT('On-road, what the vehicle cost')}"`)}
      ${field('date', eT('Bought on'), 'type="date" data-required')}
      <div class="lbl">${eT('Paid now, from')}</div>
      ${V.sources.map((s, i) => { const a = s.acc && accountById(s.acc); return `<div class="addrow vsrc"><button class="pick" data-x="vsrc" data-v="${i}"><span class="g">${a ? typeIcon(a.type) : icon('wallet')}</span><span class="grow"><b>${esc(a ? accountLabel(a) : T('Choose an account'))}</b></span>${icon('next')}</button><input id="v-amt${i}" inputmode="decimal" autocomplete="off" value="${esc(s.amt)}" placeholder="0" aria-label="${eT('Amount')}">${V.sources.length > 1 ? `<button class="iconbtn" data-x="vdrop" data-v="${i}" aria-label="${eT('Remove')}">${icon('close')}</button>` : ''}</div>`; }).join('')}
      <button class="btn" data-x="vadd" ${pool().length > taken(-1).length ? '' : 'disabled'}>${icon('plus')} ${eT('Another source')}</button>
      <p class="note" id="v-sum" aria-live="polite">${sumLine()}</p>
      ${(ls => `<div class="lbl">${eT('Loan on it')}</div><div class="pcs" id="v-loans"><button class="pc ${V.loanId ? '' : 'on'}" data-x="vloan" data-v="">${eT('No loan')}</button>${ls.map(l => `<button class="pc ${V.loanId === l.id ? 'on' : ''}" data-x="vloan" data-v="${esc(l.id)}" aria-pressed="${V.loanId === l.id}"><span class="pn">${esc(l.name)} · ${l.settled ? eT('Paid off') : fmt(l.outstanding, l.currency)}</span></button>`).join('')}</div>`)(loans())}
      ${price > 0 && rest > 0 ? `<p class="note">${V.loanId ? esc(T('The rest, {amt}, was paid by the loan.', { amt: fmt(rest, V.currency) })) : esc(T('The rest, {amt}, has no entry: it was paid some other way.', { amt: fmt(rest, V.currency) }))}</p>` : ''}
      ${field('insured', eT('Insurance renews on'), 'type="date"')}
      ${field('value', `${eT('Value now')} (${esc(V.currency)})`, `inputmode="decimal" autocomplete="off" placeholder="${eT('Optional')}"`)}
      ${field('note', eT('Note'), `maxlength="300" placeholder="${eT('Optional')}"`)}
      <button class="cta" data-x="save">${eT('Save')}</button>`;
  }
  function save() {
    const say = (msg, key) => { toast(msg); const i = $('#v-' + key, root); if (i) i.focus(); };
    const name = V.name.trim(), price = parseMoney(V.price, V.currency);
    if (!name) return say(T('Enter a name'), 'name');
    if (price <= 0) return say(T('Enter an amount'), 'price');
    const parts = V.sources.filter(s => s.acc || String(s.amt).trim());
    for (let i = 0; i < parts.length; i++) { if (!parts[i].acc) return toast(T('Choose an account')); if (parseMoney(parts[i].amt, V.currency) <= 0) return say(T('Enter an amount'), 'amt' + V.sources.indexOf(parts[i])); }
    const total = parts.reduce((s, x) => s + parseMoney(x.amt, V.currency), 0);
    if (total > price) return toast(T('The parts add up to more than the price'));
    const rec = { id: uid(), name, group: 'vehicle', currency: V.currency, qty: 0, karat: 24, code: '', live: false, price: 0, priceAt: 0, value: 0, valueAt: 0, soldOn: '', createdAt: now(),
      cost: price - total, boughtOn: V.date || today, note: V.note.trim() };
    if (V.loanId) rec.loanId = V.loanId; if (V.reg.trim()) rec.reg = V.reg.trim(); if (/^\d{4}-\d{2}-\d{2}$/.test(V.insured)) rec.insured = V.insured;
    if (V.value.trim()) { rec.value = parseMoney(V.value, V.currency); rec.valueAt = now(); }
    batchPuts(() => {
      put('assets', rec);
      parts.forEach((s, i) => put('entries', { ...assetEntry({ asset: rec.id, account: storeAccount(accountById(s.acc)).id, income: false, amount: parseMoney(s.amt, V.currency), desc: T('Bought {name}', { name }), date: rec.boughtOn }), createdAt: rec.valueAt ? rec.valueAt - 1 - i : now() }));
    });
    closeSheet(); assetSheet(rec.id); toast(T('Saved'));
  }
  root.addEventListener('input', e => { if (/^v-(price|amt\d+)$/.test(e.target.id)) { pull(); const s = $('#v-sum', root); if (s) s.innerHTML = sumLine(); } });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); pull(); save(); } });
  root.addEventListener('click', async e => {
    const t = e.target.closest('[data-x]'); if (!t || t.disabled) return; const x = t.dataset.x, v = t.dataset.v; pull();
    if (x === 'close') closeSheet();
    else if (x === 'cur') { const c = await pickCurrency(V.currency); if (c && c !== V.currency) { V.currency = c; V.sources = [{ acc: '', amt: '' }]; V.loanId = ''; draw(); } }
    else if (x === 'vsrc') { const i = +v, used = taken(i), pick = await pickOption({ title: T('Paid from'), rows: pool().filter(a => !used.includes(a.id)).map(a => ({ v: a.id, g: typeIcon(a.type), label: accountLabel(a), on: a.id === V.sources[i].acc })) }); if (pick) { V.sources[i].acc = pick; draw(); } }
    else if (x === 'vadd') { V.sources.push({ acc: '', amt: '' }); draw(); }
    else if (x === 'vdrop') { V.sources.splice(+v, 1); draw(); }
    else if (x === 'vloan') { V.loanId = v; draw(); }
    else if (x === 'save') save();
  });
  draw();
  setTimeout(() => { const i = $('#v-name', root); i && i.focus(); }, 60);
}
