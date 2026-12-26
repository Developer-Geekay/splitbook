/* SplitBook – Investments: shares with a live price, funds, SIPs and bonds.
   They are assets (see assets.js): money paid in is an expense in My money, money that comes back is income.
   A SIP is a fund with a schedule; an instalment is an ordinary payment into the fund, either recorded by the app on its
   date or linked to the bank entry that already shows it, so the same money is never counted twice. */
'use strict';

/* ───────────────────────── share prices (a free key) and fund prices (none) ───────────────────────── */
const STOCK_API = 'https://www.alphavantage.co/query';
/* The key is kept with your data, so it follows you to your other devices through Drive. Backup files leave it out. */
const KEY_PREF = 'stock-key';
const stockKey = () => { const r = S.doc.prefs && S.doc.prefs[KEY_PREF]; return r && !r.deleted ? r.value : ''; };
const setStockKey = k => { if (k) put('prefs', { id: KEY_PREF, value: k, createdAt: now() }); else if (S.doc.prefs[KEY_PREF]) del('prefs', KEY_PREF); };
function keyFromThisDevice() {                                           // a key saved here by an earlier version moves into the data once
  try { const k = localStorage.getItem('sb.avkey'); if (!k) return; if (!S.doc.prefs[KEY_PREF]) { S.doc.prefs[KEY_PREF] = { id: KEY_PREF, value: k.slice(0, 200), createdAt: now(), updatedAt: now() }; markDirty(); persist(); } localStorage.removeItem('sb.avkey'); } catch {}
}
const stockUrl = (fn, q) => `${STOCK_API}?function=${fn}&${q}&apikey=${encodeURIComponent(stockKey())}`;
async function fetchStockPrice(symbol) {
  const d = await getJson(stockUrl('GLOBAL_QUOTE', 'symbol=' + encodeURIComponent(symbol))), q = d && d['Global Quote'], p = q && +q['05. price'];
  return p > 0 ? { price: p, at: now(), asOf: /^\d{4}-\d\d-\d\d$/.test(q['07. latest trading day']) ? q['07. latest trading day'] : isoDay(Date.now()), change: parseFloat(q['10. change percent']) || 0 } : null;
}
async function searchStocks(text) {                                     // [{ symbol, name, region, currency }]; throws 'limit' when the day's allowance is used
  const d = await getJson(stockUrl('SYMBOL_SEARCH', 'keywords=' + encodeURIComponent(text)));
  if (!d || (!d.bestMatches && (d.Information || d.Note || d['Error Message']))) throw new Error('limit');
  return (d.bestMatches || []).map(m => ({ symbol: String(m['1. symbol']), name: String(m['2. name']), region: String(m['4. region']), currency: String(m['8. currency']) }))
    .filter(m => /^[A-Za-z0-9.\-]{1,24}$/.test(m.symbol) && /^[A-Z]{3}$/.test(m.currency));
}
/* Fund search. The service matches the words you type, so a name copied from a statement (“… FUND - SIP”) finds nothing:
   noise words are dropped, and if nothing matches, the last word is dropped, and so on (down to two words). */
async function searchFunds(text) {
  const words = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w && w !== 'sip');
  for (let n = words.length; n >= Math.min(2, words.length) && n > 0; n--) {
    const d = await getJson(FUND_API + 'search?q=' + encodeURIComponent(words.slice(0, n).join(' ')) + '&_=' + Math.random().toString(36).slice(2, 10));       // the throwaway word: see fundUrl
    const list = (Array.isArray(d) ? d : []).map(f => ({ code: String(f.schemeCode), name: String(f.schemeName) })).filter(f => /^\d{1,12}$/.test(f.code));
    if (list.length) return list;
  }
  return [];
}
/* The price of a fund on the day a payment was made (or the last day before it, up to ten days back); 0 when it is not known.
   Only a small window of days is asked for, and each answer is kept for this visit. */
const navKept = {};
async function navOn(code, day) {
  const key = code + ' ' + day; if (key in navKept) return navKept[key];
  if (!navigator.onLine) return 0;
  const today = isoDay(Date.now()), to = day > today ? today : addDays(day, 1);
  try {
    const d = await getJson(fundUrl(code, addDays(day, -12), to)); let best = null;
    for (const x of d.data || []) { const m = /^(\d\d)-(\d\d)-(\d{4})$/.exec(x.date); if (!m || !(+x.nav > 0)) continue; const dd = `${m[3]}-${m[2]}-${m[1]}`; if (dd <= day && (!best || dd > best.day)) best = { day: dd, nav: +x.nav }; }
    return (navKept[key] = best && daysBetween(best.day, day) <= 10 ? best.nav : 0);
  } catch { return 0; }                                                 // not kept: it may work next time
}

/* ───────────────────────── dates and money helpers ───────────────────────── */
const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
const monthsLater = (iso, n) => { const [y, m, d] = iso.split('-').map(Number), t = m - 1 + n, Y = y + Math.floor(t / 12), M = ((t % 12) + 12) % 12; return ymd(new Date(Y, M, Math.min(d, new Date(Y, M + 1, 0).getDate()))); };
const inAccounts = cur => openAccounts().filter(a => a.currency === cur);
const pickAccount = (cur, last) => { const l = inAccounts(cur); let saved = last; if (!saved) try { saved = localStorage.getItem('sb.acc'); } catch {} return (l.find(a => a.id === saved) || mainAccount(cur) || l[0] || {}).id || ''; };
const chipsFor = (cur, on) => { const l = inAccounts(cur); return l.length ? `<div class="pcs scroll" id="accs">${payerChips(l, on, true)}</div>` : `<p class="note">${eT('No account in {cur}. It is saved without spending.', { cur })}</p>`; };
const fieldH = (key, label, val = '', extra = '') => `<label class="field"><span>${label}</span><input id="i-${key}" value="${esc(val)}" ${extra}></label>`;
const numberH = (key, label, val = '', hint = '0') => fieldH(key, label, val, `inputmode="decimal" autocomplete="off" placeholder="${esc(hint)}"`);
const closeHead = (title, back) => `<div class="sh-head">${back ? `<button class="iconbtn" data-x="back" aria-label="${eT('Back')}">${icon('back')}</button>` : ''}<h2>${title}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>`;
const grab = root => { const g = {}; root.querySelectorAll('input[id^="i-"]').forEach(i => { g[i.id.slice(2)] = i.type === 'checkbox' ? i.checked : i.value; }); return g; };
const newAsset = (over) => ({ id: uid(), price: 0, priceAt: 0, value: 0, valueAt: 0, soldOn: '', createdAt: now(), karat: 24, code: '', live: false, qty: 0, cost: 0, boughtOn: '', note: '', ...over });

/* ───────────────────────── what to add ───────────────────────── */
function addAssetSheet() {
  const row = (go, ico, title, sub) => `<button class="cur-row" data-x="${go}"><span class="cur-sym">${icon(ico)}</span><span class="grow"><b>${esc(title)}</b><small>${esc(sub)}</small></span>${icon('next')}</button>`;
  const o = openSheet(`${closeHead(eT('Add asset'))}<div class="clist more-list">${row('stock', assetIcon('stocks'), T('Stock'), T('Buy and sell, with a live price'))}${row('fund', assetIcon('mf'), T('Mutual fund'), T('A one-time purchase, units from the price'))}
    ${row('sip', assetIcon('mf', true), T('SIP'), T('A fund you buy on a schedule'))}${row('bond', assetIcon('bonds'), T('Bond'), T('Interest, maturity date, what you get back'))}
    <div class="lbl" style="margin-top:12px">${eT('Other assets')}</div>${row('gold', assetIcon('gold'), T('Gold'), T('Grams and purity, market price'))}${row('others', assetIcon('house'), T('Property, vehicle, others'), T('One value that you type'))}${row('pf', assetIcon('pf'), T('Provident fund & pension'), T('EPF, PPF, NPS, APY'))}${row('lent', 'loan', T('Lent'), T('Money you gave to someone, to get back'))}</div>`);
  o.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x; closeSheet();
    if (x === 'stock') stockForm(); else if (x === 'fund') fundForm(); else if (x === 'sip') sipForm(); else if (x === 'bond') bondForm();
    else if (x === 'pf') pfKindSheet();
    else if (x === 'lent') owingForm(null, 'lent');
    else if (x !== 'close') assetForm(null, x);
  });
}

/* ───────────────────────── prices: where they come from, and the key for shares ───────────────────────── */
function pricesSheet(after) {
  const o = openSheet('<div id="gprices"></div>'), root = $('#gprices', o), has = !!stockKey();
  root.innerHTML = `${closeHead(eT('Prices'), !!after)}
    <p class="note">${eT('Where live prices come from. They are fetched only while you are online. Only the symbol or fund number is sent, never your name or amounts.')}</p>
    <div class="card pad"><div class="mrow"><span class="tx-ico sm">${icon('chart')}</span><div class="grow"><b>${eT('Mutual funds')}</b><br><small class="muted">mfapi.in · ${eT('no key needed')}</small></div></div>
      <div class="mrow"><span class="tx-ico sm">${icon('trend')}</span><div class="grow"><b>${eT('Gold')}</b><br><small class="muted">gold-api.com · ${eT('no key needed')}</small></div></div>
      <div class="mrow"><span class="tx-ico sm">${icon('trend')}</span><div class="grow"><b>${eT('Stocks')}</b><br><small class="muted">Alpha Vantage · ${eT('needs a free key')}</small></div><span class="itag ${has ? 'brand' : 'warn'}">${has ? eT('Key saved') : eT('Key needed')}</span></div></div>
    <div class="lbl" style="margin-top:14px">${eT('Stock price key')}</div>
    <label class="field"><span>${eT('Key')}</span><input id="i-key" value="" placeholder="${has ? '••••••••' : eT('Paste your free key')}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    <p class="note">${eT('A free key takes about a minute and needs no card. It is saved with your data, so it follows you to your other devices, and backup files leave it out.')}</p>
    <div class="btns two"><button class="btn" data-x="save">${eT('Save key')}</button><button class="btn" data-x="test">${eT('Test it')}</button></div>
    <div class="btns two"><a class="btn" href="https://www.alphavantage.co/support/#api-key" target="_blank" rel="noopener noreferrer">${eT('Get a free key')}</a>${has ? `<button class="btn danger" data-x="forget">${eT('Remove key')}</button>` : ''}</div>
    <p class="note">${eT('The free plan allows only a few prices a day, so they are fetched for what you hold, not for every search. Prices can be delayed.')}</p>`;
  const done = () => { closeSheet(); if (after) after(); };
  root.addEventListener('click', async e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x, typed = ($('#i-key', root).value || '').trim();
    if (x === 'close' || x === 'back') done();
    else if (x === 'save') { if (!typed) return toast(T('Paste your free key')); setStockKey(typed); toast(T('Saved')); refreshPrices(true); done(); }
    else if (x === 'forget') { setStockKey(''); toast(T('Removed')); done(); }
    else if (x === 'test') {
      if (!typed && !stockKey()) return toast(T('Paste your free key'));
      if (typed) setStockKey(typed);
      if (!navigator.onLine) return toast(T('You are offline'));
      try { const p = await fetchStockPrice('IBM'); toast(p ? T('The key works') : T('The service did not accept the key')); } catch { toast(T('Could not reach the price service')); }
    }
  });
}

/* ───────────────────────── a share: find it, buy it ───────────────────────── */
function stockForm() {
  const F = { q: '', found: null, pick: null, manual: false, name: '', code: '', cur: viewCurrency(), qty: '', px: '', fee: '', date: isoDay(Date.now()), accId: '', note: '', quote: null };
  const o = openSheet('<div id="gstock"></div>'), root = $('#gstock', o);
  const total = () => { const q = readQty(F.qty), px = toNumber(F.px, 4) || 0, fee = parseMoney(F.fee, F.cur), gross = Math.round(q * px * factor(F.cur)); return { q, px, fee, gross, net: gross + fee }; };
  const keep = () => { const g = grab(root); for (const k of ['q', 'name', 'code', 'qty', 'px', 'fee', 'date', 'note']) if (k in g) F[k] = g[k]; };
  const sum = () => { const t = total(); return t.q ? `<div class="sum"><div><span>${esc(fmtQty(t.q))} × ${esc(fmt(Math.round(t.px * factor(F.cur)), F.cur))}</span><span>${esc(fmt(t.gross, F.cur))}</span></div><div><span>${eT('Fees and taxes')}</span><span>${t.fee ? esc(fmt(t.fee, F.cur)) : '—'}</span></div><div><span>${eT('You pay')}</span><span>${esc(fmt(t.net, F.cur))}</span></div></div>` : ''; };
  function draw() {
    if (!F.pick && !F.manual) {
      root.innerHTML = `${closeHead(eT('Add stock'), true)}
        ${stockKey() ? `<div class="addrow"><input id="i-q" value="${esc(F.q)}" placeholder="${eT('Name or symbol')}" autocomplete="off" autocapitalize="off"><button class="btn" data-x="find">${icon('search')} ${eT('Search')}</button></div>
          <p class="note">${eT('Prices come from a free service. Only the symbol you search for is sent, never your name or amounts.')} <button class="link" style="display:inline" data-x="prices">${eT('Prices')}</button></p>
          <div id="gfound">${F.found === null ? '' : F.found.length ? `<div class="card pad">${F.found.slice(0, 8).map((m, i) => `<button class="mrow link-row" data-x="pick" data-v="${i}"><span class="tx-ico sm">${esc((m.name || '?').slice(0, 2).toUpperCase())}</span><div class="grow"><b>${esc(m.symbol)}</b><br><small class="muted">${esc(m.name)} · ${esc(m.region)} · ${esc(m.currency)}</small></div></button>`).join('')}</div>` : `<p class="note">${eT('No match')}</p>`}</div>`
          : `<p class="note">${eT('A live price needs a free key from the price service.')}</p><button class="cta" data-x="prices">${eT('Set up prices')}</button>`}
        <div class="btns two"><button class="btn" data-x="manual">${eT('Enter it myself')}</button></div>`;
      return;
    }
    const accs = inAccounts(F.cur);
    if (!F.none && !accs.some(a => a.id === F.accId)) F.accId = (accs.find(a => a.id === pickAccount(F.cur)) || accs[0] || {}).id || '';
    root.innerHTML = `${closeHead(F.manual ? eT('Add stock') : eT('Buy {name}', { name: F.code }), true)}
      ${F.manual ? `${fieldH('name', eT('Name'), F.name, 'maxlength="80" autocomplete="off"')}${fieldH('code', eT('Symbol for the live price'), F.code, 'maxlength="24" autocomplete="off" autocapitalize="off" placeholder="' + eT('Optional') + '"')}
          <div class="field"><span>${eT('Currency')}</span><button class="curbtn" data-x="cur"><b>${esc(curTitle(F.cur))}</b><small>${esc(curName(F.cur))}</small>${icon('next')}</button></div>`
        : `<div class="loan"><div class="pickhead"><div class="grow"><b>${esc(F.name)}</b><br><small class="muted">${esc(F.code)} · ${esc(F.pick.region)}</small></div>${F.quote ? `<span class="live">${eT('Live')} · ${esc(shortDate(F.quote.asOf))}</span>` : ''}</div>
          ${F.quote ? `<div class="px"><b>${esc(fmt(Math.round(F.quote.price * factor(F.cur)), F.cur))}</b><span class="${F.quote.change >= 0 ? 'pos' : 'neg'}">${F.quote.change >= 0 ? '+' : '−'}${Math.abs(F.quote.change).toFixed(2)}%</span></div>` : `<p class="note">${eT('No price yet')}</p>`}</div>`}
      <div class="row2">${numberH('qty', eT('Shares'), F.qty)}${numberH('px', `${eT('Price per share')} (${esc(F.cur)})`, F.px)}</div>
      ${F.quote ? `<button class="link" data-x="live" style="margin:6px 2px 0">${eT('Use the live price')}</button>` : ''}
      ${numberH('fee', `${eT('Fees and taxes')} (${esc(F.cur)})`, F.fee, T('Optional'))}
      <div id="i-sum">${sum()}</div>
      <div class="lbl">${eT('Paid from')}</div>${chipsFor(F.cur, F.accId)}
      ${fieldH('date', eT('Bought on'), F.date, 'type="date" data-required')}${fieldH('note', eT('Note'), F.note, `maxlength="300" placeholder="${eT('Optional')}"`)}
      ${F.accId ? `<p class="note">${eT('It is added to your spending.')}</p>` : ''}
      <button class="cta" data-x="save">${eT('Record purchase')}</button>`;
    keepChosenInSight(root);
  }
  async function find() {
    keep(); const text = F.q.trim(); if (text.length < 2) return toast(T('Type at least two letters'));
    if (!navigator.onLine) return toast(T('You are offline'));
    try { F.found = await searchStocks(text); } catch (e) { return toast(e.message === 'limit' ? T('The price service has no more answers today, or the key is not accepted.') : T('Could not fetch the list')); }
    draw();
  }
  async function choose(m) {
    F.pick = m; F.name = m.name.slice(0, 80); F.code = m.symbol; F.cur = m.currency; F.quote = null; draw();
    if (navigator.onLine) { try { F.quote = await fetchStockPrice(m.symbol); } catch {} if (F.quote && root.isConnected) { F.px = String(Math.round(F.quote.price * 10000) / 10000); draw(); } }
  }
  function save() {
    keep(); const t = total(), name = (F.manual ? F.name : F.name).trim(), acc = inAccounts(F.cur).find(a => a.id === F.accId) || null;
    const say = (msg, key) => { toast(msg); const i = $('#i-' + key, root); if (i) i.focus(); };
    if (!name) return say(T('Enter a name'), 'name');
    if (!t.q) return say(T('Enter the quantity'), 'qty');
    if (!(t.px > 0)) return say(T('Enter an amount'), 'px');
    const rec = newAsset({ name, group: 'stocks', currency: F.cur, code: /^[A-Za-z0-9.\-]{1,24}$/.test(F.code.trim()) ? F.code.trim() : '', live: !!F.code.trim() && !!stockKey(), boughtOn: F.date, note: F.note.trim(), price: t.px, priceAt: now() });
    batchPuts(() => {
      if (acc) { put('assets', rec); put('entries', assetEntry({ asset: rec.id, account: storeAccount(acc).id, income: false, amount: t.net, qty: t.q, fee: t.fee, desc: T('Bought {name}', { name }), date: F.date || isoDay(Date.now()) })); }
      else put('assets', { ...rec, cost: t.net, qty: t.q });
    });
    closeSheet(); assetSheet(rec.id); toast(T('Saved')); refreshPrices();
  }
  root.addEventListener('input', e => { if (['i-qty', 'i-px', 'i-fee'].includes(e.target.id)) { keep(); const s = $('#i-sum', root); if (s) s.innerHTML = sum(); } });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); if (e.target.id === 'i-q') find(); else if (F.pick || F.manual) save(); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x; if (F.pick || F.manual || x === 'find') keep();
    if (x === 'close') closeSheet();
    else if (x === 'back') { if (F.pick || F.manual) { F.pick = null; F.manual = false; F.quote = null; draw(); } else { closeSheet(); addAssetSheet(); } }
    else if (x === 'find') find();
    else if (x === 'pick') choose(F.found[+t.dataset.v]);
    else if (x === 'manual') { F.manual = true; draw(); }
    else if (x === 'prices') { closeSheet(); pricesSheet(() => stockForm()); }
    else if (x === 'live') { F.px = String(Math.round(F.quote.price * 10000) / 10000); draw(); }
    else if (x === 'acc') { F.accId = t.dataset.v; F.none = !F.accId; F.cur = F.manual ? ((accountList().find(a => a.id === F.accId) || {}).currency || F.cur) : F.cur; draw(); }
    else if (x === 'cur') pickCurrency(F.cur).then(c => { if (c) { F.cur = c; draw(); } });
    else if (x === 'save') save();
  });
  draw();
  setTimeout(() => { const i = $('#i-q', root); i && i.focus(); }, 60);
}

/* ───────────────────────── a mutual fund, bought once ───────────────────────── */
function fundForm(assetId) {
  const ex = assetId && assetById(assetId);
  const F = { q: '', found: null, code: ex ? ex.code : '', name: ex ? ex.name : '', amt: '', date: isoDay(Date.now()), units: '', accId: '', nav: 0 };
  const o = openSheet('<div id="gfund"></div>'), root = $('#gfund', o);
  const keep = () => { const g = grab(root); for (const k of ['q', 'amt', 'date', 'units']) if (k in g) F[k] = g[k]; };
  const est = () => { const a = parseMoney(F.amt, 'INR') / 100, u = readQty(F.units); return F.nav > 0 && a > 0 ? `<div class="sum"><div><span>${eT('Price of one unit on that day')}</span><span>${esc(fmt(Math.round(F.nav * 100), 'INR'))}</span></div><div><span>${eT('Units (amount ÷ price)')}</span><span>≈ ${esc(fmtQty(a / F.nav))}</span></div>${u ? `<div><span>${eT('Units you entered')}</span><span>${esc(fmtQty(u))}</span></div>` : ''}</div>` : ''; };
  let navFor = '';
  async function loadNav() { if (!F.code) return; const key = F.code + F.date; navFor = key; const n = await navOn(F.code, F.date); if (navFor === key && root.isConnected) { F.nav = n; const s = $('#i-est', root); if (s) s.innerHTML = est(); } }
  function draw() {
    if (!F.code) {
      root.innerHTML = `${closeHead(eT('Add mutual fund'), true)}<div class="addrow"><input id="i-q" value="${esc(F.q)}" placeholder="${eT('Search funds by name')}" autocomplete="off"><button class="btn" data-x="find">${icon('search')} ${eT('Search')}</button></div>
        <div id="gfunds">${F.found === null ? '' : F.found.length ? `<div class="card pad">${F.found.slice(0, 8).map(f => `<button class="mrow link-row" data-x="pick" data-v="${esc(f.code)}"><div class="grow">${esc(f.name)}</div></button>`).join('')}</div>` : `<p class="note">${eT('No match')}</p>`}</div>
        <p class="note">${eT('Funds come from mfapi.in. The price of one unit is published each evening.')}</p><div class="btns two"><button class="btn" data-x="manual">${eT('Enter it myself')}</button></div>`;
      return;
    }
    const accs = inAccounts('INR'); if (!F.none && !accs.some(a => a.id === F.accId)) F.accId = pickAccount('INR');
    root.innerHTML = `${closeHead(eT('Buy fund'), !ex)}<div class="loan"><b>${esc(F.name)}</b><p class="note" style="margin:6px 0 0">${eT('Fund number {n}', { n: F.code })}</p></div>
      ${numberH('amt', `${eT('Amount paid')} (INR)`, F.amt)}${fieldH('date', eT('Bought on'), F.date, 'type="date" data-required')}
      <div id="i-est">${est()}</div><p class="note">${eT('Units are worked out from the price of the day. Type the units from your statement only if you want them exact.')}</p>
      ${numberH('units', eT('Units on your statement'), F.units, T('Optional'))}
      <div class="lbl" style="margin-top:14px">${eT('Paid from')}</div>${chipsFor('INR', F.accId)}${F.accId ? `<p class="note">${eT('It is added to your spending.')}</p>` : ''}
      <button class="cta" data-x="save">${eT('Record purchase')}</button>`;
    keepChosenInSight(root); loadNav();
  }
  async function find() {
    keep(); const text = F.q.trim(); if (text.length < 3) return toast(T('Type at least three letters'));
    if (!navigator.onLine) return toast(T('You are offline'));
    try { F.found = await searchFunds(text); }
    catch { return toast(T('Could not fetch the list')); }
    draw();
  }
  async function save() {
    keep(); const amount = parseMoney(F.amt, 'INR'), acc = inAccounts('INR').find(a => a.id === F.accId) || null, say = (m, k) => { toast(m); const i = $('#i-' + k, root); if (i) i.focus(); };
    if (amount <= 0) return say(T('Enter an amount'), 'amt');
    let qty = readQty(F.units), est = false;
    if (!qty) { const nav = F.nav || (await navOn(F.code, F.date)) || (ex ? (unitPrice(ex) || {}).price : 0); if (nav > 0) { qty = Math.round(amount / 100 / nav * 10000) / 10000; est = qty > 0; } }
    if (!qty) return say(T('Enter the quantity'), 'units');
    const rec = ex || newAsset({ name: F.name.slice(0, 80), group: 'mf', currency: 'INR', code: F.code, live: true, boughtOn: F.date });
    batchPuts(() => {
      if (acc) { if (!ex) put('assets', rec); put('entries', assetEntry({ asset: rec.id, account: storeAccount(acc).id, income: false, amount, qty, est, desc: T('Bought {name}', { name: rec.name }), date: F.date || isoDay(Date.now()) })); }
      else put('assets', { ...rec, cost: rec.cost + amount, qty: Math.round((rec.qty + qty) * 10000) / 10000 });
    });
    closeSheet(); assetSheet(rec.id); toast(T('Saved')); refreshPrices();
  }
  root.addEventListener('input', e => { if (['i-amt', 'i-units'].includes(e.target.id)) { keep(); const s = $('#i-est', root); if (s) s.innerHTML = est(); } });
  root.addEventListener('change', e => { if (e.target.id === 'i-date') { keep(); loadNav(); } });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); if (e.target.id === 'i-q') find(); else if (F.code) save(); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x; if (F.code || x === 'find') keep();
    if (x === 'close') closeSheet();
    else if (x === 'back') { if (F.code && !ex) { F.code = ''; F.name = ''; draw(); } else { closeSheet(); addAssetSheet(); } }
    else if (x === 'find') find();
    else if (x === 'pick') { const f = F.found.find(y => y.code === t.dataset.v); F.code = f.code; F.name = f.name; draw(); }
    else if (x === 'manual') { closeSheet(); assetForm(null, 'mf'); }
    else if (x === 'acc') { F.accId = t.dataset.v; F.none = !F.accId; draw(); }
    else if (x === 'save') save();
  });
  draw();
  setTimeout(() => { const i = $('#i-q', root) || $('#i-amt', root); i && i.focus(); }, 60);
}

/* ───────────────────────── SIP: the schedule ─────────────────────────
   The amount can change on a date (a new amount, counted from that date), and rise every N months by a fixed amount or a
   percentage, up to a limit. The rise is counted from the last change, or from the start when there is none. */
const sipDate = (s, i) => s.freq === 'w' ? addDays(s.start, 7 * i) : monthsLater(s.start, (s.freq === 'q' ? 3 : 1) * i);
function sipAmount(s, i) {                                              // the amount of the i-th instalment counted from s.start, with s.amount as the first
  if (!s.every) return s.amount;
  const months = s.freq === 'w' ? i * 7 / 30.4375 : i * (s.freq === 'q' ? 3 : 1), steps = Math.floor(months / s.every + 1e-9);
  let amount = s.amount; for (let k = 0; k < steps; k++) amount = s.byType === 'pct' ? Math.round(amount * (1 + s.by / 100)) : amount + s.by;
  return s.cap ? Math.min(amount, Math.max(s.cap, s.amount)) : amount;
}
const sipStages = s => [{ from: s.start, amount: s.amount }, ...(s.changes || []).filter(c => c.from > s.start).sort((a, b) => a.from < b.from ? -1 : 1)];
/* Calls fn({ date, amount }) for every instalment in date order, until fn says false. Each change starts a new run of dates from its own day. */
function sipEach(s, fn) {
  const stages = sipStages(s);
  for (let k = 0; k < stages.length; k++) {
    const st = stages[k], next = stages[k + 1], last = !next, run = { ...s, start: st.from, amount: st.amount, every: last ? s.every : 0 };
    for (let i = 0; i < 800; i++) {
      const date = sipDate(run, i); if (next && date >= next.from) break; if (s.end && date > s.end) return;
      if (fn({ date, amount: sipAmount(run, i) }) === false) return;
    }
  }
}
/* Every instalment up to the next one that is still to come. state: done (a payment is linked), skipped, paused, due, upcoming. */
function sipInstalments(a) {
  const s = a.sip; if (!s) return [];
  const today = isoDay(Date.now()), linked = new Map(), out = []; let ahead = false, n = 0;
  for (const e of assetMoves().get(a.id) || []) if (e.asset.sip) linked.set(e.asset.sip, e);
  sipEach(s, ({ date, amount }) => {
    const entry = linked.get(date), state = entry ? 'done' : s.skip.includes(date) ? 'skipped' : s.pausedOn && date > s.pausedOn ? 'paused' : date > today ? 'upcoming' : 'due';
    if (state === 'upcoming' || state === 'paused') { if (ahead) return false; ahead = true; }
    out.push({ i: n++, date, amount, state, entry });
  });
  return out;
}
const sipNext = a => sipInstalments(a).find(x => x.state === 'due' || x.state === 'upcoming');
const sipFreqText = s => s.freq === 'w' ? T('Weekly') : s.freq === 'q' ? T('Quarterly') : T('Monthly');
const sipStepText = (s, cur) => !s.every ? '' : (s.byType === 'pct' ? T('+{pct}% every {n} months', { pct: s.by, n: s.every }) : T('+{amt} every {n} months', { amt: fmt(s.by, cur), n: s.every })) + (s.cap ? ' · ' + T('up to {amt}', { amt: fmt(s.cap, cur) }) : '');
const sipEntryFor = (a, inst) => ({ id: 'sip~' + a.id + '~' + inst.date, bookId: PERSONAL_ID, type: 'expense', desc: T('SIP {name}', { name: a.name }), accountId: a.sip.accId || mainAccount(a.currency).id, amount: inst.amount,
  paidBy: me().id, split: { [me().id]: inst.amount }, method: 'equal', date: inst.date, cat: '🧾', note: '', createdAt: new Date(inst.date + 'T00:00').getTime(), updatedAt: new Date(inst.date + 'T00:00').getTime(), asset: { id: a.id, sip: inst.date } });
/* Instalments that fell due on a SIP that records itself. A deleted one is never brought back. */
function materializeSips() {
  let n = 0;
  for (const a of assetList().filter(x => x.sip && x.sip.mode === 'auto' && !x.soldOn)) {
    for (const inst of sipInstalments(a).filter(x => x.state === 'due' && (!a.sip.since || x.date >= a.sip.since))) {
      const e = sipEntryFor(a, inst); if (S.doc.entries[e.id]) continue;
      if (!accountById(e.accountId)) e.accountId = storeAccount(mainAccount(a.currency)).id;
      S.doc.entries[e.id] = e; n++;
    }
  }
  if (n) fillUnits();
  return n;
}
/* Units for instalments recorded without them: the fund's price on the day, marked as an estimate. */
let fillingUnits = false;
async function fillUnits() {
  if (fillingUnits || !navigator.onLine) return; fillingUnits = true;
  try {
    for (const e of live('entries')) {
      const a = e.asset && e.asset.sip && !e.asset.qty && assetById(e.asset.id); if (!a || !a.code) continue;
      const nav = await navOn(a.code, e.date); if (!nav) continue;
      const cur = S.doc.entries[e.id]; if (!cur || cur.deleted || (cur.asset && cur.asset.qty)) continue;
      put('entries', { ...cur, asset: { ...cur.asset, qty: Math.round(assetValueOf(cur) / factor(a.currency) / nav * 10000) / 10000, est: true } });
    }
  } finally { fillingUnits = false; }
}

/* ───────────────────────── SIP: start or change one ───────────────────────── */
function sipForm(assetId) {
  const ex = assetId && assetById(assetId), s0 = ex && ex.sip;
  const F = { q: '', found: null, search: !ex && !assetId, code: ex ? ex.code : '', name: ex ? ex.name : '', amt: s0 ? toInput(s0.amount, 'INR') : '', start: s0 ? s0.start : isoDay(Date.now()), freq: s0 ? s0.freq : 'm', accId: s0 ? s0.accId : '', mode: s0 ? s0.mode : 'match',
    su: s0 ? !!s0.every : false, every: s0 && s0.every ? String(s0.every) : '12', byType: s0 ? s0.byType : 'amt', by: s0 && s0.every ? (s0.byType === 'pct' ? String(s0.by) : toInput(s0.by, 'INR')) : '', cap: s0 && s0.cap ? toInput(s0.cap, 'INR') : '', end: s0 ? s0.end : '', endOn: !!(s0 && s0.end),
    changes: s0 ? s0.changes.map(c => ({ from: c.from, amt: toInput(c.amount, 'INR') })) : [] };
  const o = openSheet('<div id="gsip"></div>'), root = $('#gsip', o);
  const keep = () => { const g = grab(root); for (const k of ['q', 'amt', 'start', 'every', 'by', 'cap', 'end']) if (k in g) F[k] = g[k]; if ('su' in g) F.su = g.su; F.changes.forEach((c, i) => { if ('cf' + i in g) c.from = g['cf' + i]; if ('ca' + i in g) c.amt = g['ca' + i]; }); };
  const build = () => ({ amount: parseMoney(F.amt, 'INR'), freq: F.freq, start: F.start, accId: F.accId, mode: F.mode, every: F.su ? Math.max(1, Math.round(toNumber(F.every) || 0)) : 0, byType: F.byType,
    by: F.byType === 'pct' ? toNumber(F.by, 2) || 0 : parseMoney(F.by, 'INR'), cap: F.su ? parseMoney(F.cap, 'INR') : 0, end: F.endOn ? F.end : '', pausedOn: s0 ? s0.pausedOn : '', skip: s0 ? s0.skip : [],
    since: F.mode === 'auto' ? (s0 && s0.mode === 'auto' && s0.since) || isoDay(Date.now()) : '',        // recording on its own starts the day it is set up: earlier payments are matched, not added
    changes: F.changes.filter(c => isDay(c.from) && parseMoney(c.amt, 'INR') > 0).map(c => ({ from: c.from, amount: parseMoney(c.amt, 'INR') })).sort((a, b) => a.from < b.from ? -1 : 1) });
  const preview = () => {
    const s = build(); if (!s.amount || !isDay(s.start)) return '';
    const rows = []; let last = 0, i = 0;
    sipEach(s, ({ date, amount }) => { if (i < 14) rows.push(`<div class="step ${amount !== last && i ? 'up' : ''}"><i>·</i><div><b>${esc(fullDate(date))}</b>${amount > last && i ? `<br><small class="muted">${eT('Stepped up')}</small>` : ''}</div><b>${esc(fmt(amount, 'INR'))}</b></div>`); last = amount; return ++i < 14; });
    return `<div class="lbl" style="margin-top:14px">${eT('Next instalments')}</div><div class="card pad">${rows.join('')}</div>`;
  };
  function draw() {
    if (F.search) {
      const mine = assetList().filter(a => a.group === 'mf' && !a.sip && !a.soldOn && a.currency === 'INR');
      root.innerHTML = `${closeHead(eT('Start an SIP'), true)}${mine.length && !F.found ? `<div class="lbl">${eT('Your investments')}</div><div class="card pad">${mine.slice(0, 6).map(a => `<button class="mrow link-row" data-x="own" data-v="${esc(a.id)}"><span class="tx-ico sm">${icon('chart')}</span><div class="grow"><b>${esc(a.name)}</b></div></button>`).join('')}</div><div class="lbl" style="margin-top:14px">${eT('Or find a fund')}</div>` : ''}
        <div class="addrow"><input id="i-q" value="${esc(F.q)}" placeholder="${eT('Search funds by name')}" autocomplete="off"><button class="btn" data-x="find">${icon('search')} ${eT('Search')}</button></div>
        <div id="gfunds">${F.found === null ? '' : F.found.length ? `<div class="card pad">${F.found.slice(0, 8).map(f => `<button class="mrow link-row" data-x="pick" data-v="${esc(f.code)}"><div class="grow">${esc(f.name)}</div></button>`).join('')}</div>` : `<p class="note">${eT('No match')}</p>`}</div>`;
      return;
    }
    const accs = inAccounts('INR'); if (F.accId && !accs.some(a => a.id === F.accId)) F.accId = ''; if (!F.accId && accs.length) F.accId = pickAccount('INR');
    const noteChange = F.changes.length ? eT('Counted from the last change') : '';
    root.innerHTML = `${closeHead(ex && ex.sip ? eT('Edit SIP') : eT('Start an SIP'), !ex || !ex.sip)}<div class="loan"><div class="pickhead"><div class="grow"><b>${esc(F.name)}</b>${F.code ? '' : `<p class="note" style="margin:6px 0 0">${eT('No fund linked, so no prices or units.')}</p>`}</div><button class="link" data-x="relink">${F.code ? eT('Change') : eT('Link a fund')}</button></div></div>
      <div class="row2">${numberH('amt', `${eT('Instalment')} (INR)`, F.amt)}${fieldH('start', eT('First instalment'), F.start, 'type="date"')}</div>
      <div class="lbl" style="margin-top:14px">${eT('Amount changes')}</div>
      ${F.changes.map((c, i) => `<div class="row2" style="align-items:end">${fieldH('cf' + i, eT('From'), c.from, 'type="date"')}${numberH('ca' + i, `${eT('New instalment')} (INR)`, c.amt)}<button class="iconbtn" data-x="delchange" data-v="${i}" aria-label="${eT('Delete')}">${icon('trash')}</button></div>`).join('')}
      <button class="btn" data-x="addchange" style="margin-top:8px">${icon('plus')} ${eT('Add a change')}</button><p class="note">${eT('When the amount you pay changed on a date, add it. The new amount runs from that date.')}</p>
      <div class="lbl" style="margin-top:14px">${eT('Every')}</div><div class="pcs">${[['m', T('Month')], ['w', T('Week')], ['q', T('Quarter')]].map(([k, l]) => `<button class="pc ${F.freq === k ? 'on' : ''}" data-x="freq" data-v="${k}" style="padding-left:14px">${esc(l)}</button>`).join('')}</div>
      <div class="lbl" style="margin-top:14px">${eT('How is each instalment recorded?')}</div>
      <div class="seg2 full"><button class="${F.mode === 'match' ? 'on' : ''}" data-x="mode" data-v="match">${eT('Match my bank entry')}</button><button class="${F.mode === 'auto' ? 'on' : ''}" data-x="mode" data-v="auto">${eT('Add it for me')}</button></div>
      <p class="note">${F.mode === 'match' ? eT('Nothing is added. When the debit shows up in your bank statement, you link it to the instalment, so it is never counted twice.') : eT('Each instalment is added as a payment on its date. Use this when you do not import bank statements.')}</p>
      <div class="lbl" style="margin-top:14px">${eT('Paid from')}</div>${chipsFor('INR', F.accId)}
      <div class="card pad" style="margin-top:14px"><label class="togrow check"><input id="i-su" type="checkbox" ${F.su ? 'checked' : ''}><span><b>${eT('Raise the instalment over time')}</b><br><small class="muted">${eT('Your fund house steps it up on a schedule')}${noteChange ? ' · ' + noteChange : ''}</small></span></label>
        ${F.su ? `<div class="row2">${numberH('every', eT('Every (months)'), F.every, '12')}${numberH('by', F.byType === 'pct' ? eT('Raise by (%)') : `${eT('Raise by')} (INR)`, F.by)}</div>
          <div class="seg2 full" style="margin-top:10px"><button class="${F.byType === 'amt' ? 'on' : ''}" data-x="bytype" data-v="amt">${eT('A fixed amount')}</button><button class="${F.byType === 'pct' ? 'on' : ''}" data-x="bytype" data-v="pct">${eT('A percentage')}</button></div>
          ${numberH('cap', `${eT('Up to')} (INR)`, F.cap, T('No limit'))}` : ''}</div>
      <div id="i-prev">${preview()}</div>
      <label class="togrow check" style="margin-top:14px"><input id="i-endon" type="checkbox" ${F.endOn ? 'checked' : ''}><span>${eT('It ends on a date')}</span></label>${F.endOn ? fieldH('end', eT('Last instalment by'), F.end, 'type="date"') : ''}
      <button class="cta" data-x="save" style="margin-top:14px">${ex && ex.sip ? eT('Save') : eT('Start SIP')}</button>`;
    keepChosenInSight(root);
  }
  async function find() {
    keep(); const text = F.q.trim(); if (text.length < 3) return toast(T('Type at least three letters'));
    if (!navigator.onLine) return toast(T('You are offline'));
    try { F.found = await searchFunds(text); }
    catch { return toast(T('Could not fetch the list')); }
    draw();
  }
  function save() {
    keep(); const s = build(), say = (m, k) => { toast(m); const i = $('#i-' + k, root); if (i) i.focus(); };
    if (s.amount <= 0) return say(T('Enter an amount'), 'amt');
    if (!isDay(s.start)) return say(T('Enter a date'), 'start');
    const bad = F.changes.findIndex(c => !isDay(c.from) || !(parseMoney(c.amt, 'INR') > 0) || c.from <= s.start);
    if (bad >= 0) return say(T('Enter a date'), 'cf' + bad);
    if (F.su && !(s.by > 0)) return say(T('Enter an amount'), 'by');
    if (F.endOn && !isDay(F.end)) return say(T('Enter a date'), 'end');
    const rec = ex ? { ...ex, sip: s, ...(F.code && F.code !== ex.code ? { code: F.code, live: true } : {}) } : newAsset({ name: F.name.slice(0, 80), group: 'mf', currency: 'INR', code: F.code, live: !!F.code, boughtOn: s.start, sip: s });
    put('assets', rec); closeSheet(); refreshPrices();
    if (sipInstalments(rec).some(x => x.state === 'due')) sipPastSheet(rec.id, true); else { assetSheet(rec.id); toast(T('Saved')); }                // payments already made: see which are in the bank entries
  }
  root.addEventListener('input', e => { if (/^i-(amt|start|every|by|cap|end|cf\d+|ca\d+)$/.test(e.target.id)) { keep(); const p = $('#i-prev', root); if (p) p.innerHTML = preview(); } });
  root.addEventListener('change', e => { if (e.target.id === 'i-su') { keep(); F.su = e.target.checked; draw(); } else if (e.target.id === 'i-endon') { keep(); F.endOn = e.target.checked; if (F.endOn && !F.end) F.end = monthsLater(F.start, 12); draw(); } });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'i-q') { e.preventDefault(); find(); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x; if (!F.search || x === 'find') keep();
    if (x === 'close') closeSheet();
    else if (x === 'back') { if (F.search && (F.code || ex)) { F.search = false; draw(); } else if (F.code && !ex) { F.search = true; F.code = ''; F.name = ''; draw(); } else { closeSheet(); if (ex) assetSheet(ex.id); else addAssetSheet(); } }
    else if (x === 'find') find();
    else if (x === 'own') { closeSheet(); sipForm(t.dataset.v); }
    else if (x === 'relink') { F.search = true; F.found = null; draw(); }
    else if (x === 'pick') { const f = F.found.find(y => y.code === t.dataset.v); F.code = f.code; if (!ex) F.name = f.name; F.search = false; draw(); }
    else if (x === 'addchange') { F.changes.push({ from: '', amt: '' }); draw(); }
    else if (x === 'delchange') { F.changes.splice(+t.dataset.v, 1); draw(); }
    else if (x === 'freq') { F.freq = t.dataset.v; draw(); }
    else if (x === 'mode') { F.mode = t.dataset.v; draw(); }
    else if (x === 'bytype') { F.byType = t.dataset.v; draw(); }
    else if (x === 'acc') { F.accId = t.dataset.v; draw(); }
    else if (x === 'save') save();
  });
  draw();
  setTimeout(() => { const i = $('#i-q', root) || (!ex && $('#i-amt', root)); i && i.focus(); }, 60);
}

/* ───────────────────────── SIP: payments already made ─────────────────────────
   An instalment that is due and has no payment yet: look for a bank entry of that amount around its date (an entry already tied to
   this investment, without an instalment, counts too). Nothing changes until you link. */
function sipPastMatches(a) {
  const due = sipInstalments(a).filter(x => x.state === 'due'), taken = new Set();
  const pool = bookEntries(PERSONAL_ID).filter(e => e.type === 'expense' && !e.owe && !e.repeat && !subOf(e) && entryCur(e) === a.currency && (!assetOf(e) || (e.asset.id === a.id && !e.asset.sip)));
  return due.map(x => {
    const hit = pool.filter(e => !taken.has(e.id) && e.amount === x.amount && Math.abs(daysBetween(e.date, x.date)) <= 5).sort((p, q) => Math.abs(daysBetween(p.date, x.date)) - Math.abs(daysBetween(q.date, x.date)))[0];
    if (hit) taken.add(hit.id);
    return { ...x, hit };
  });
}
function sipPastSheet(id, fresh) {
  const a = assetById(id); if (!a || !a.sip) return;
  const o = openSheet('<div id="gpast"></div>'), root = $('#gpast', o), rows = sipPastMatches(a), found = rows.filter(r => r.hit);
  root.innerHTML = `${closeHead(eT('Past payments'), false)}<p class="note">${esc(a.name)} · ${esc(Tn(found.length, 'Found {n} payment in your bank entries', 'Found {n} payments in your bank entries'))} · ${esc(T('{n} instalments were due', { n: rows.length }))}</p>
    <div class="card pad">${rows.slice(-40).map(r => `<div class="step"><i class="${r.hit ? 'ok' : ''}">${r.hit ? '✓' : '·'}</i><div><b>${esc(fullDate(r.date))} · ${esc(fmt(r.amount, a.currency))}</b><br><small class="muted">${r.hit ? esc([r.hit.desc, fullDate(r.hit.date), accountName(accountOf(r.hit))].join(' · ')) : esc(T('No payment found'))}</small></div><span class="itag ${r.hit ? 'brand' : ''}">${r.hit ? eT('Found') : ''}</span></div>`).join('') || `<p class="note">${eT('Nothing is due.')}</p>`}</div>
    ${rows.length > 40 ? `<p class="note">${esc(T('Showing the last 40 of {n}.', { n: rows.length }))}</p>` : ''}
    <button class="cta" data-x="link" ${found.length ? '' : 'disabled'} style="margin-top:12px">${esc(Tn(found.length, 'Link {n} payment', 'Link {n} payments'))}</button>
    <div class="btns two"><button class="btn" data-x="skip" ${rows.length > found.length ? '' : 'disabled'}>${eT('Link, and skip the rest')}</button><button class="btn" data-x="later">${eT('Decide later')}</button></div>`;
  const done = msg => { closeSheet(); assetSheet(id); if (msg) toast(msg); };
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t || t.disabled) return; const x = t.dataset.x;
    if (x === 'close' || x === 'later') done();
    else if (x === 'link') {
      batchPuts(() => found.forEach(r => put('entries', { ...r.hit, asset: { ...(r.hit.asset || {}), id, sip: r.date } })));
      fillUnits(); done(Tn(found.length, '{n} payment linked', '{n} payments linked'));
    } else if (x === 'skip') {
      const skip = [...new Set([...a.sip.skip, ...rows.filter(r => !r.hit).map(r => r.date)])];
      batchPuts(() => { put('assets', { ...a, sip: { ...a.sip, skip } }); found.forEach(r => put('entries', { ...r.hit, asset: { ...(r.hit.asset || {}), id, sip: r.date } })); });
      fillUnits(); done(T('Saved'));
    }
  });
}

/* ───────────────────────── SIP: matching an instalment, units held ───────────────────────── */
function sipMatchSheet(id, date) {
  const a = assetById(id); if (!a || !a.sip) return;
  const inst = sipInstalments(a).find(x => x.date === date); if (!inst) return;
  const o = openSheet('<div id="gmatch"></div>'), root = $('#gmatch', o);
  const found = bookEntries(PERSONAL_ID).filter(e => e.type === 'expense' && !e.owe && !e.repeat && !assetOf(e) && !subOf(e) && entryCur(e) === a.currency && e.amount === inst.amount && Math.abs(daysBetween(e.date, date)) <= 5);
  root.innerHTML = `${closeHead(eT('Match instalment'), true)}<p class="note">${esc(fullDate(date))} · ${esc(fmt(inst.amount, a.currency))} · ${esc(a.name)}</p>
    <div class="lbl">${eT('Found in your bank entries')}</div>${found.length ? `<div class="card pad">${found.map(e => `<button class="mrow link-row mv" data-x="link" data-v="${esc(e.id)}"><span class="tx-ico sm">${icon('bank')}</span><div class="grow"><b>${esc(e.desc)}</b><br><small class="muted">${esc([fullDate(e.date), accountName(accountOf(e))].join(' · '))}</small></div><span class="neg">${fmt(e.amount, a.currency)}</span></button>`).join('')}</div><p class="note">${eT('Linking marks that entry as the instalment. Nothing is added to your spending twice.')}</p>` : `<p class="note">${eT('No bank entry of that amount was found near that date.')}</p>`}
    <div class="btns two"><button class="btn" data-x="add">${eT('Add it')}</button><button class="btn" data-x="skip">${eT('Skip this one')}</button></div>`;
  const back = () => { closeSheet(); assetSheet(id); };
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x;
    if (x === 'close' || x === 'back') back();
    else if (x === 'link') { const en = S.doc.entries[t.dataset.v]; put('entries', { ...en, asset: { id, sip: date } }); back(); toast(T('Linked')); fillUnits(); }
    else if (x === 'add') { const en = sipEntryFor(a, inst); if (!accountById(en.accountId)) en.accountId = storeAccount(mainAccount(a.currency)).id; put('entries', { ...en, createdAt: now(), updatedAt: now() }); back(); toast(T('Saved')); fillUnits(); }
    else if (x === 'skip') { put('assets', { ...a, sip: { ...a.sip, skip: [...a.sip.skip, date] } }); back(); toast(T('Skipped')); }
  });
}
function unitsSheet(id) {
  const a = assetById(id), r = assetReport().find(x => x.id === id); if (!a || !r) return;
  const o = openSheet('<div id="gunits"></div>'), root = $('#gunits', o), u = r.unit ? r.unit.price : 0;
  const body = typed => { const n = readQty(typed), d = Math.round((n - r.qty) * 10000) / 10000; return `<div class="sum"><div><span>${eT('Units now')}</span><span>${esc(fmtQty(r.qty))}</span></div>${n ? `<div><span>${eT('Difference')}</span><span>${d >= 0 ? '+' : '−'}${esc(fmtQty(Math.abs(d)))}</span></div>${u ? `<div><span>${eT('Value now')}</span><span>${esc(fmt(Math.round(n * u * factor(a.currency)), a.currency))}</span></div>` : ''}` : ''}</div>`; };
  root.innerHTML = `${closeHead(eT('Units I hold'), true)}<p class="note">${esc(a.name)}</p><p class="note">${eT('Your fund statement shows the real number. This replaces the estimate from the prices, once.')}</p>
    ${numberH('u', eT('Units on your statement'), fmtQty(r.qty))}<div id="i-sum">${body(fmtQty(r.qty))}</div><button class="cta" data-x="save">${eT('Save')}</button>`;
  const back = () => { closeSheet(); assetSheet(id); };
  root.addEventListener('input', e => { if (e.target.id === 'i-u') $('#i-sum', root).innerHTML = body(e.target.value); });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x;
    if (x === 'close' || x === 'back') back();
    else if (x === 'save') { const n = readQty($('#i-u', root).value); if (!n) { toast(T('Enter the quantity')); return $('#i-u', root).focus(); } const old = { ...a }; put('assets', { ...a, adj: Math.round(((a.adj || 0) + n - r.qty) * 10000) / 10000 }); back(); toast(T('Saved'), () => { put('assets', old); if ($('#gview')) assetSheet(id); }); }
  });
  setTimeout(() => { const i = $('#i-u', root); i && i.select(); }, 60);
}

/* ───────────────────────── bonds ───────────────────────── */
const BOND_KINDS = () => [['corporate', T('Corporate')], ['government', T('Government')], ['gold', T('Gold bond (SGB)')], ['taxfree', T('Tax-free')], ['other', T('Other')]];
const BOND_PER = { y: 1, h: 2, q: 4, m: 0 };
const bondFreqText = f => ({ y: T('Yearly'), h: T('Half-yearly'), q: T('Quarterly'), m: T('At maturity') })[f];
const bondCoupon = b => BOND_PER[b.freq] ? Math.round(b.count * b.face * b.rate / 100 / BOND_PER[b.freq]) : 0;
/* Interest dates from the first one to maturity, with the ones already received marked. */
function bondSchedule(a) {
  const b = a.bond; if (!b) return [];
  const got = new Set((assetMoves().get(a.id) || []).filter(e => e.asset.int).map(e => e.asset.int)), per = BOND_PER[b.freq], out = [];
  if (per && b.next) for (let i = 0; i < 400; i++) { const d = monthsLater(b.next, i * 12 / per); if (b.maturity && d > b.maturity) break; out.push({ date: d, amount: bondCoupon(b), got: got.has(d) }); }
  return out;
}
function bondMaturityAmount(a) {
  const b = a.bond, per = BOND_PER[b.freq], face = Math.round(b.count * b.face);
  if (per) { const last = bondSchedule(a).find(x => x.date === b.maturity); return face + (last ? (last.got ? 0 : last.amount) : bondCoupon(b)); }      // the face value, and the last interest unless it was already received
  const years = a.boughtOn && b.maturity ? Math.max(0, daysBetween(a.boughtOn, b.maturity) / 365.25) : 0;               // paid only at the end: simple interest for the years held
  return face + Math.round(face * b.rate / 100 * years);
}
const bondNext = a => bondSchedule(a).find(x => !x.got);
function bondForm() {
  const cur = viewCurrency();
  const F = { kind: 'corporate', name: '', cnt: '', face: '', price: '', date: isoDay(Date.now()), rate: '', freq: 'y', next: '', mat: '', accId: '', cur };
  const o = openSheet('<div id="gbond"></div>'), root = $('#gbond', o);
  const keep = () => { const g = grab(root); for (const k of ['name', 'cnt', 'face', 'price', 'date', 'rate', 'next', 'mat']) if (k in g) F[k] = g[k]; };
  const mk = () => ({ count: readQty(F.cnt), face: parseMoney(F.face, F.cur), rate: toNumber(F.rate, 3) || 0, freq: F.freq, next: F.next, maturity: F.mat, kind: F.kind, remind: true });
  const sum = () => { const b = mk(), paid = Math.round(b.count * (toNumber(F.price, 4) || 0) * factor(F.cur)); if (!b.count || !b.face) return ''; const each = bondCoupon(b), per = BOND_PER[b.freq], year = Math.round(b.count * b.face * b.rate / 100);
    return `<div class="sum"><div><span>${eT('You pay')}</span><span>${esc(fmt(paid, F.cur))}</span></div><div><span>${eT('Face value in all')}</span><span>${esc(fmt(Math.round(b.count * b.face), F.cur))}</span></div><div><span>${eT('Interest a year')}</span><span>${esc(fmt(year, F.cur))}</span></div>${per ? `<div><span>${eT('Each payment')}</span><span>${esc(fmt(each, F.cur))}</span></div>` : ''}</div>`; };
  function draw() {
    const accs = inAccounts(F.cur); if (!F.none && !accs.some(a => a.id === F.accId)) F.accId = pickAccount(F.cur);
    root.innerHTML = `${closeHead(eT('Add bond'), true)}<div class="pcs" style="margin-bottom:12px">${BOND_KINDS().map(([k, l]) => `<button class="pc ${F.kind === k ? 'on' : ''}" data-x="kind" data-v="${k}" style="padding-left:14px">${esc(l)}</button>`).join('')}</div>
      ${fieldH('name', eT('Name'), F.name, 'maxlength="80" autocomplete="off"')}
      <div class="row2">${numberH('cnt', eT('Bonds'), F.cnt)}${numberH('face', `${eT('Face value each')} (${esc(F.cur)})`, F.face)}</div>
      <div class="row2">${numberH('price', `${eT('Price paid each')} (${esc(F.cur)})`, F.price)}${fieldH('date', eT('Bought on'), F.date, 'type="date" data-required')}</div>
      <div class="row2">${numberH('rate', eT('Interest a year (%)'), F.rate)}${fieldH('mat', eT('Matures on'), F.mat, 'type="date"')}</div>
      <div class="lbl" style="margin-top:14px">${eT('Interest is paid')}</div><div class="pcs">${['y', 'h', 'q', 'm'].map(k => `<button class="pc ${F.freq === k ? 'on' : ''}" data-x="freq" data-v="${k}" style="padding-left:14px">${esc(bondFreqText(k))}</button>`).join('')}</div>
      ${F.freq === 'm' ? '' : fieldH('next', eT('Next interest date'), F.next, 'type="date"')}
      <div id="i-sum">${sum()}</div>
      <div class="lbl">${eT('Paid from')}</div>${chipsFor(F.cur, F.accId)}
      <p class="note">${eT('Bonds have no live price: the value stays at cost until you type one.')}${F.accId ? ' ' + eT('It is added to your spending.') : ''}</p>
      <button class="cta" data-x="save">${eT('Save')}</button>`;
    keepChosenInSight(root);
  }
  function save() {
    keep(); const b = mk(), say = (m, k) => { toast(m); const i = $('#i-' + k, root); if (i) i.focus(); }, paid = Math.round(b.count * (toNumber(F.price, 4) || 0) * factor(F.cur)), acc = inAccounts(F.cur).find(a => a.id === F.accId) || null;
    if (!F.name.trim()) return say(T('Enter a name'), 'name');
    if (!b.count) return say(T('Enter the quantity'), 'cnt');
    if (!b.face) return say(T('Enter an amount'), 'face');
    if (paid <= 0) return say(T('Enter an amount'), 'price');
    if (!isDay(F.mat)) return say(T('Enter a date'), 'mat');
    if (F.freq !== 'm' && !isDay(F.next)) return say(T('Enter a date'), 'next');
    const rec = newAsset({ name: F.name.trim().slice(0, 80), group: 'bonds', currency: F.cur, boughtOn: F.date, bond: { ...b, next: F.freq === 'm' ? '' : F.next } });
    batchPuts(() => {
      if (acc) { put('assets', rec); put('entries', assetEntry({ asset: rec.id, account: storeAccount(acc).id, income: false, amount: paid, desc: T('Bought {name}', { name: rec.name }), date: F.date || isoDay(Date.now()) })); }
      else put('assets', { ...rec, cost: paid });
    });
    closeSheet(); assetSheet(rec.id); toast(T('Saved'));
  }
  root.addEventListener('input', e => { if (['i-cnt', 'i-face', 'i-price', 'i-rate'].includes(e.target.id)) { keep(); const s = $('#i-sum', root); if (s) s.innerHTML = sum(); } });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); save(); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x; keep();
    if (x === 'close') closeSheet(); else if (x === 'back') { closeSheet(); addAssetSheet(); }
    else if (x === 'kind') { F.kind = t.dataset.v; draw(); } else if (x === 'freq') { F.freq = t.dataset.v; draw(); }
    else if (x === 'acc') { F.accId = t.dataset.v; F.none = !F.accId; F.cur = (accountList().find(a => a.id === F.accId) || {}).currency || F.cur; draw(); }
    else if (x === 'save') save();
  });
  draw();
  setTimeout(() => { const i = $('#i-name', root); i && i.focus(); }, 60);
}
/* Interest received on a bond: income, linked to the bond, tagged with the date it was due. */
function bondInterest(id) {
  const a = assetById(id); if (!a || !a.bond) return;
  const next = bondNext(a), due = next ? next.date : isoDay(Date.now()), today = isoDay(Date.now()), cur = a.currency;
  const F = { amt: toInput(next ? next.amount : bondCoupon(a.bond), cur), date: due <= today ? due : today, accId: pickAccount(cur) };
  const o = openSheet('<div id="gint"></div>'), root = $('#gint', o);
  const draw = () => { root.innerHTML = `${closeHead(eT('Interest received'), true)}<p class="note">${esc(a.name)} · ${esc(fullDate(due))}</p>
    ${numberH('amt', `${eT('Amount received')} (${esc(cur)})`, F.amt)}<p class="note">${eT('Change it if tax was cut before you were paid.')}</p>
    <div class="lbl">${eT('Received in')}</div>${chipsFor(cur, F.accId)}${fieldH('date', eT('Received on'), F.date, 'type="date" data-required')}
    <p class="note">${eT('It is added to your income as interest.')}</p><button class="cta" data-x="save">${eT('Record interest')}</button>`; keepChosenInSight(root); };
  const back = () => { closeSheet(); assetSheet(id); };
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-x]'); if (!t) return; const x = t.dataset.x; const g = grab(root); F.amt = g.amt ?? F.amt; F.date = g.date ?? F.date;
    if (x === 'close' || x === 'back') back();
    else if (x === 'acc') { F.accId = t.dataset.v; draw(); }
    else if (x === 'save') {
      const amount = parseMoney(F.amt, cur), acc = inAccounts(cur).find(y => y.id === F.accId);
      if (amount <= 0) { toast(T('Enter an amount')); return $('#i-amt', root).focus(); }
      if (!acc) return toast(T('Choose an account'));
      const entry = assetEntry({ asset: id, account: storeAccount(acc).id, income: true, amount, int: due, desc: T('Interest from {name}', { name: a.name }), date: F.date || today });
      put('entries', entry); back(); toast(T('Saved'), () => { del('entries', entry.id); if ($('#gview')) assetSheet(id); });
    }
  });
  draw();
}

/* ───────────────────────── on the asset sheet ───────────────────────── */
function investLine(r) {
  const a = r.a; if (r.sold) return '';
  if (a.pf) return pfLine(r);
  if (a.group === 'stocks') return [T('Stock'), r.qty && T('{n} shares', { n: fmtQty(r.qty) })].filter(Boolean).join(' · ');
  if (a.group === 'mf' && a.sip) { const n = sipNext(a); return [T('SIP'), fmt(n ? n.amount : a.sip.amount, a.currency), sipFreqText(a.sip), n && T('next {date}', { date: fullDate(n.date) })].filter(Boolean).join(' · '); }
  if (a.group === 'mf') return [T('Fund'), r.qty && T('{n} units', { n: fmtQty(r.qty) })].filter(Boolean).join(' · ');
  if (a.group === 'bonds' && a.bond) return [T('Bond'), a.bond.maturity && T('matures {date}', { date: fullDate(a.bond.maturity) })].filter(Boolean).join(' · ');
  return '';
}
const stateMark = { done: ['ok', '✓'], skipped: ['', '–'], paused: ['', '‖'], due: ['due', '!'], upcoming: ['', '·'] };
function investExtras(r) {
  const a = r.a; if (r.sold) return '';
  if (a.pf) return pfExtras(r);
  if (a.group === 'stocks') {
    const u = r.unit, q = u && u.market ? priceCache()['st:' + a.code] : null;
    return `${a.code && !stockKey() ? `<div class="banner" style="margin-bottom:10px"><span>${icon('alert')}</span><span><b>${eT('A live price needs a free key')}</b><small>${eT('Set it up once under Prices.')}</small></span><button class="btn sm" data-x="inv-prices">${eT('Prices')}</button></div>` : ''}${r.avg ? `<div class="card pad" style="margin-bottom:12px"><div class="srow"><span>${eT('Average cost per share')}</span><b>${esc(fmt(Math.round(r.avg), a.currency))}</b></div></div>` : ''}${a.code && stockKey() ? `<div class="btns two" style="margin-bottom:10px"><button class="btn" data-x="inv-prices">${eT('Prices')} · ${eT('Key saved')}</button></div>` : ''}`;
  }
  if (a.group === 'mf' && a.sip) {
    const s = a.sip, list = sipInstalments(a), next = list.find(x => x.state === 'due' || x.state === 'upcoming'), shown = list.slice(-7).reverse();
    return `<div class="card pad" style="margin-bottom:12px"><div class="srow"><span>${eT('Instalment')}</span><b>${esc(fmt(next ? next.amount : s.amount, a.currency))} · ${esc(sipFreqText(s))}</b></div>
        <div class="srow"><span>${eT('Next')}</span><b>${s.pausedOn ? eT('Paused') : next ? esc(fullDate(next.date)) : '—'}</b></div>
        ${s.every ? `<div class="srow"><span>${eT('Step-up')}</span><b>${esc(sipStepText(s, a.currency))}</b></div>` : ''}
        <div class="srow"><span>${eT('Recorded by')}</span><b>${s.mode === 'auto' ? eT('the app, on the date') : eT('matching bank entries')}</b></div></div>
      ${s.pausedOn ? `<div class="btns two"><button class="btn" data-x="inv-resume">${eT('Resume')}</button><button class="btn" data-x="inv-units">${eT('I hold … units')}</button></div>`
        : `<div class="btns two"><button class="btn" data-x="inv-skip"${next ? '' : ' disabled'}>${eT('Skip next')}</button><button class="btn" data-x="inv-pause">${eT('Pause')}</button></div><div class="btns two"><button class="btn" data-x="inv-units">${eT('I hold … units')}</button><button class="btn" data-x="inv-sip">${icon('edit')} ${eT('Edit SIP')}</button></div>`}
      ${list.some(x => x.state === 'due') ? `<div class="btns two"><button class="btn" data-x="inv-past">${eT('Find past payments')}</button></div>` : ''}
      <div class="lbl">${eT('Instalments')}</div><div class="card pad">${shown.map(x => { const [c, m] = stateMark[x.state], e = x.entry;
        return `<button class="step" ${x.state === 'due' ? `data-x="inv-match" data-v="${x.date}"` : ''}><i class="${c}">${m}</i><div><b>${esc(fullDate(x.date))} · ${esc(fmt(e ? assetValueOf(e) : x.amount, a.currency))}</b><br><small class="muted">${esc(x.state === 'done' ? [e.asset.qty && (e.asset.est ? '≈' : '') + T('{n} units', { n: fmtQty(e.asset.qty) }), accountName(accountOf(e))].filter(Boolean).join(' · ') : x.state === 'due' ? T('Due. Tap to match a bank entry') : x.state === 'skipped' ? T('Skipped') : x.state === 'paused' ? T('Paused') : T('Coming up'))}</small></div><span class="itag ${x.state === 'due' ? 'brand' : ''}">${esc(x.state === 'done' ? T('Recorded') : x.state === 'due' ? T('Match') : x.state === 'skipped' ? T('Skipped') : '')}</span></button>`; }).join('')}</div>
      <div class="btns two" style="margin-top:12px"><button class="btn danger" data-x="inv-stop">${eT('Stop SIP')}</button></div>`;
  }
  if (a.group === 'bonds' && a.bond) {
    const b = a.bond, sch = bondSchedule(a), next = sch.find(x => !x.got), left = b.maturity ? daysBetween(isoDay(Date.now()), b.maturity) : 0;
    return `<div class="card pad" style="margin-bottom:12px"><div class="srow"><span>${eT('Interest')}</span><b>${b.rate}% ${esc(bondFreqText(b.freq).toLowerCase())}</b></div>
        ${next ? `<div class="srow"><span>${eT('Next interest')}</span><b>${esc(fullDate(next.date))} · ${esc(fmt(next.amount, a.currency))}</b></div>` : ''}
        <div class="srow"><span>${eT('Matures')}</span><b>${b.maturity ? esc(fullDate(b.maturity)) + (left > 0 ? ' · ' + esc(T('in {n} days', { n: left })) : '') : '—'}</b></div>
        <div class="srow"><span>${eT('You get at maturity')}</span><b>${esc(fmt(bondMaturityAmount(a), a.currency))}</b></div>
        <label class="togrow check" style="margin-top:6px"><input type="checkbox" data-x="inv-remind" ${b.remind ? 'checked' : ''}><span>${eT('Remind me when interest is due')}</span></label></div>
      ${sch.length ? `<div class="lbl">${eT('Interest schedule')}</div><div class="card pad">${sch.filter((x, i) => x.got || i < sch.findIndex(y => !y.got) + 3 || i === sch.length - 1).slice(-8).map(x => `<div class="step ${next && x.date === next.date ? 'up' : ''}"><i class="${x.got ? 'ok' : next && x.date === next.date ? 'due' : ''}">${x.got ? '✓' : next && x.date === next.date ? '→' : '·'}</i><div><b>${esc(fullDate(x.date))} · ${esc(fmt(x.amount + (x.date === b.maturity ? Math.round(b.count * b.face) : 0), a.currency))}</b>${x.date === b.maturity ? `<br><small class="muted">${eT('Face value and last interest')}</small>` : ''}</div><span class="itag">${x.got ? eT('Received') : next && x.date === next.date ? eT('Next') : ''}</span></div>`).join('')}</div>` : ''}`;
  }
  return '';
}
function investActions(r) {
  const a = r.a;
  if (a.pf) return pfActions() + pfHistory(a);
  if (a.group === 'bonds' && a.bond) return `<button class="cta" data-x="inv-int">${eT('Interest received')}</button><div class="btns two"><button class="btn" data-x="inv-mature">${eT('Matured or sold')}</button><button class="btn" data-x="value">${eT('Update value')}</button></div>`;
  if (a.group === 'mf') return `<button class="cta" data-x="inv-fund">${eT('Buy more')}</button><div class="btns two"><button class="btn" data-x="value">${eT('Set price')}</button><button class="btn" data-x="sell">${eT('Sell')}</button></div>`;
  return '';
}
async function investClick(id, x, t) {
  const a = assetById(id); if (!a) return;
  const again = () => { closeSheet(); assetSheet(id); };                                  // the sheet shows what just changed
  if (x === 'inv-prices') { closeSheet(); pricesSheet(() => assetSheet(id)); }
  else if (x === 'inv-fund') { closeSheet(); fundForm(id); }
  else if (x === 'inv-sip') { closeSheet(); sipForm(id); }
  else if (x === 'inv-units') { closeSheet(); unitsSheet(id); }
  else if (x === 'inv-match') { closeSheet(); sipMatchSheet(id, t.dataset.v); }
  else if (x === 'inv-past') { closeSheet(); sipPastSheet(id); }
  else if (x === 'inv-skip') {
    const n = sipNext(a); if (!n) return;
    if (await askConfirm({ title: T('Skip {date}?', { date: fullDate(n.date) }), message: T('No instalment is expected then. The schedule carries on, and the step-up still follows the dates.'), ok: T('Skip') })) { put('assets', { ...a, sip: { ...a.sip, skip: [...a.sip.skip, n.date] } }); again(); toast(T('Skipped')); }
  }
  else if (x === 'inv-pause') { put('assets', { ...a, sip: { ...a.sip, pausedOn: isoDay(Date.now()) } }); again(); toast(T('Paused')); }
  else if (x === 'inv-resume') {
    const today = isoDay(Date.now()), skip = [...a.sip.skip]; for (let i = 0; i < 800; i++) { const d = sipDate(a.sip, i); if (d > today) break; if (d > a.sip.pausedOn && !skip.includes(d)) skip.push(d); }
    put('assets', { ...a, sip: { ...a.sip, pausedOn: '', skip } }); again(); toast(T('Resumed'));                      // the dates in between are not expected
  }
  else if (x === 'inv-stop') {
    if (!(await askConfirm({ title: T('Stop this SIP?'), message: T('The instalments already recorded stay. No more are expected.'), ok: T('Stop'), danger: true }))) return;
    const { sip, ...rest } = a; put('assets', rest); again(); toast(T('SIP stopped'));
  }
  else if (x === 'inv-int') { closeSheet(); bondInterest(id); }
  else if (x === 'inv-mature') { closeSheet(); assetMove(id, 'sell', null, { amount: a.bond ? bondMaturityAmount(a) : 0, all: true }); }
  else if (x === 'inv-remind') { put('assets', { ...a, bond: { ...a.bond, remind: !!t.checked } }); }
}

/* ───────────────────────── on Home: what is due ───────────────────────── */
function investDue() {
  const today = isoDay(Date.now()), soon = addDays(today, 7), out = [];
  for (const a of assetList().filter(x => !x.soldOn)) {
    if (a.sip && a.sip.mode === 'match') for (const x of sipInstalments(a)) { if (x.state === 'due' || (x.state === 'upcoming' && x.date <= soon)) out.push({ a, date: x.date, amount: x.amount, kind: 'sip', late: x.state === 'due' }); }
    if (a.bond && a.bond.remind) { const n = bondNext(a); if (n && n.date <= soon) out.push({ a, date: n.date, amount: n.amount, kind: 'bond', late: n.date < today }); }
  }
  return out.sort((x, y) => x.date < y.date ? -1 : 1);
}
function investBanner() {
  const list = investDue(), x = list[0]; if (!x) return '';
  const title = x.kind === 'sip' ? T('SIP due {date}', { date: fullDate(x.date) }) : T('Interest due {date}', { date: fullDate(x.date) });
  return `<button class="banner bill sub ${x.late ? 'due' : ''}" data-act="open-asset" data-id="${esc(x.a.id)}"><span>${icon(x.kind === 'sip' ? 'repeat' : 'lock')}</span><span><b>${esc(title)}</b><small>${esc(x.a.name)}${list.length > 1 ? ' · ' + esc(Tn(list.length - 1, '{n} more due', '{n} more due')) : ''}</small></span><i class="go">${esc(fmt(x.amount, x.a.currency))}</i></button>`;
}
