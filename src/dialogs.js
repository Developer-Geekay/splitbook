/* SplitBook – In-app dialogs and pickers, toast and routing. */
'use strict';

function pickLanguage() {
  const L = openLayer(`<div class="sheet picker" role="dialog" aria-modal="true" aria-label="${eT('Language')}"><div class="grab"></div>
    <div class="sh-head"><h2>${eT('Language')}</h2><button class="iconbtn" data-x="x" aria-label="${eT('Close')}">${icon('close')}</button></div>
    <div class="clist">${LANGS.map(([c, nat, eng]) => `<button class="cur-row ${c === LANG ? 'on' : ''}" data-v="${c}"><span class="cur-sym">${c.toUpperCase()}</span><span class="grow"><b>${esc(nat)}</b><small>${esc(eng)}</small></span>${c === LANG ? '<i>✓</i>' : ''}</button>`).join('')}</div></div>`, 'bottom');
  L.el.addEventListener('click', e => { const t = e.target.closest('[data-v],[data-x]'); if (t) L.close(t.dataset.v || null); });
  return L.done;
}
function setLang(c) {
  if (!LANGS.some(l => l[0] === c)) return;
  LANG = c; S.meta.lang = c; persist(); _curs = null; try { document.documentElement.lang = c; } catch {}
  render();
}

/* ───────────────────────── in-app dialogs (no native confirm/alert/prompt/select) ───────────────────────── */
/* Tapping the dimmed area does not close a sheet or a dialog: it is easy to do by accident, and it can lose what was typed. They close with their
   own Close or Cancel button, or the Escape key. The tap is taken here so it reaches nothing behind, and the sheet gives a small nudge to show it is still there. */
function holdOnBackdrop(el) {
  el.addEventListener('click', e => {
    if (e.target !== el) return;
    e.preventDefault(); e.stopPropagation();
    const box = el.querySelector('.sheet, .dlg, .rview'); if (!box) return;
    box.classList.remove('nudge'); void box.offsetWidth; box.classList.add('nudge');
  });
}
function openLayer(html, cls = '') {
  hideToast(); let res; const done = new Promise(r => { res = r; });
  const el = document.createElement('div'); el.className = 'layer ' + cls; el.innerHTML = html;
  const close = v => { if (el.isConnected) { el.remove(); res(v); } };
  el._close = close; holdOnBackdrop(el);
  document.body.appendChild(el); return { el, done, close };
}
function askConfirm({ title, message = '', ok = T('OK'), cancel = T('Cancel'), danger = false }) {
  const L = openLayer(`<div class="dlg" role="alertdialog" aria-modal="true" aria-label="${esc(title)}"><h3>${esc(title)}</h3>${message ? `<p>${esc(message)}</p>` : ''}
    <div class="btns two"><button class="btn" data-x="no">${esc(cancel)}</button><button class="btn ${danger ? 'danger-fill' : 'primary'}" data-x="ok">${esc(ok)}</button></div></div>`, 'center');
  L.el.addEventListener('click', e => { const x = e.target.closest('[data-x]'); if (x) L.close(x.dataset.x === 'ok'); });
  setTimeout(() => { const n = L.el.querySelector('[data-x=no]'); n && n.focus(); }, 30);   // safe default
  return L.done.then(v => !!v);
}
const CUR_POPULAR = ['INR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'SGD', 'AED', 'JPY', 'CHF', 'CNY', 'NZD'];
let _curs = null;
function allCurrencies() {
  if (_curs) return _curs;
  let codes = []; try { codes = Intl.supportedValuesOf('currency'); } catch {}
  if (codes.length < 20) codes = [...CURRENCIES];
  let dn = null; try { dn = new Intl.DisplayNames([LANG === 'en' ? (navigator.language || 'en') : LANG, 'en'], { type: 'currency' }); } catch {}
  return (_curs = codes.map(c => { let name = c; try { name = (dn && dn.of(c)) || c; } catch {} return { code: c, name, sym: symbol(c) }; }));
}
const curName = c => (allCurrencies().find(x => x.code === c) || { name: c }).name;
function pickCurrency(current) {
  const L = openLayer(`<div class="sheet picker" role="dialog" aria-modal="true" aria-label="${eT("Choose currency")}"><div class="grab"></div>
    <div class="sh-head"><h2>${eT("Currency")}</h2><button class="iconbtn" data-x="x" aria-label="${eT("Close")}">${icon('close')}</button></div>
    <input id="cq" class="desc" placeholder="${eT("Search — rupee, EUR, dollar…")}" autocomplete="off" autocapitalize="off"><div id="cl" class="clist"></div></div>`, 'bottom');
  const list = $('#cl', L.el), row = c => `<button class="cur-row ${c.code === current ? 'on' : ''}" data-v="${c.code}"><span class="cur-sym">${esc(c.sym)}</span><span class="grow"><b>${c.code}</b><small>${esc(c.name)}</small></span>${c.code === current ? '<i>✓</i>' : ''}</button>`;
  const draw = q => {
    const all = allCurrencies(); q = q.trim().toLowerCase();
    if (q) { const score = c => { const code = c.code.toLowerCase(), name = c.name.toLowerCase();
        return code === q ? 0 : code.startsWith(q) ? 1 : name.split(/[\s()-]+/).some(w => w.startsWith(q)) ? 2 : c.sym.toLowerCase() === q ? 2 : (code.includes(q) || name.includes(q)) ? 3 : 9; };
      const r = all.map(c => [score(c), c]).filter(x => x[0] < 9).sort((x, y) => x[0] - y[0] || x[1].code.localeCompare(y[1].code)).map(x => x[1]); list.innerHTML = r.length ? r.map(row).join('') : `<div class="empty small"><b>${eT("No match")}</b><p>${eT("Try the 3-letter code, e.g. “CHF")}”.</p></div>`; return; }
    const pop = [...new Set([current, ...CUR_POPULAR])].map(c => all.find(x => x.code === c)).filter(Boolean);
    list.innerHTML = `<div class="lbl">${eT("Popular")}</div>${pop.map(row).join('')}<div class="lbl">${eT("All currencies")}</div>${all.map(row).join('')}`;
  };
  draw('');
  L.el.addEventListener('input', e => { if (e.target.id === 'cq') draw(e.target.value); });
  L.el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'cq') { const f = list.querySelector('.cur-row'); f && L.close(f.dataset.v); } });
  L.el.addEventListener('click', e => { const t = e.target.closest('[data-v],[data-x]'); if (!t) return; L.close(t.dataset.v || null); });
  setTimeout(() => { const q = $('#cq', L.el); q && q.focus(); }, 60);
  return L.done;
}
/* A plain list to pick one thing from: a bottom sheet on phones, a centred dialog on laptops. rows: [{ v, g (icon html), label, sub, on }] */
function pickOption({ title, rows }) {
  const L = openLayer(`<div class="sheet picker" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="grab"></div>
    <div class="sh-head"><h2>${esc(title)}</h2><button class="iconbtn" data-x="x" aria-label="${eT('Close')}">${icon('close')}</button></div>
    ${rows.length > 8 ? `<label class="search"><span class="g">${icon('search')}</span><input class="pk-q" type="search" placeholder="${eT('Search')}" aria-label="${eT('Search')}" autocomplete="off"></label>` : ''}
    <div class="clist">${rows.map(r => `<button class="cur-row ${r.on ? 'on' : ''} ${r.cls || ''}" data-v="${esc(r.v)}" data-s="${esc(r.label.toLowerCase())}"><span class="cur-sym">${r.g}</span><span class="grow"><b>${esc(r.label)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span>${r.on ? '<i>✓</i>' : ''}</button>`).join('')}</div></div>`, 'bottom');
  L.el.addEventListener('click', e => { const t = e.target.closest('[data-v],[data-x]'); if (t) L.close(t.dataset.v != null ? t.dataset.v : null); });
  L.el.addEventListener('input', e => { if (!e.target.classList.contains('pk-q')) return; const q = e.target.value.trim().toLowerCase(); L.el.querySelectorAll('.cur-row').forEach(r => { r.hidden = !!q && !r.dataset.s.includes(q); }); });
  setTimeout(() => { const o = L.el.querySelector('.cur-row.on') || L.el.querySelector('.cur-row'); if (o) { o.scrollIntoView({ block: 'center' }); o.focus({ preventScroll: true }); } }, 40);
  return L.done;
}
/* Changing a book's currency keeps the face value of every amount (₹100.00 → ¥100): no exchange-rate conversion. */
function changeCurrency(bookId, cur) {
  const b = S.doc.books[bookId]; if (!b) return;
  if (bookId === PERSONAL_ID) {                    // only when every account shares one currency: they all switch together
    if (currencies().length > 1) return;
    batchPuts(() => {
      if (adoptAccounts(S.doc)) touched();
      for (const x of assetList()) if (x.currency !== cur) {                    // numbers are kept, only written with the new currency's decimals
        const k = digits(cur) - digits(x.currency), conv = v => k >= 0 ? v * 10 ** k : Math.round(v / 10 ** -k);
        put('assets', { ...x, currency: cur, cost: conv(x.cost), value: conv(x.value) });
      }
      for (const a of everyAccount()) changeAccountCurrency(storeAccount(a).id, cur);
      if (b.currency !== cur) put('books', { ...S.doc.books[bookId], currency: cur });
    });
    return;
  }
  if (b.currency === cur) return;
  const k = digits(cur) - digits(b.currency), m = 10 ** Math.abs(k), conv = v => k >= 0 ? v * m : Math.round(v / m);
  batchPuts(() => {
  for (const e of bookEntries(bookId)) {
    const amount = conv(e.amount), keys = Object.keys(e.split), w = {}; keys.forEach(i => w[i] = e.split[i]);
    put('entries', { ...e, amount, split: keys.length ? (k >= 0 ? Object.fromEntries(keys.map(i => [i, e.split[i] * m])) : byWeights(amount, w)) : {} });
  }
  put('books', { ...b, currency: cur });
  });
}

/* ───────────────────────── UI: toast & routing ───────────────────────── */
let toastT;
function toast(msg, undo) {
  const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>' + eT('Undo') + '</button>' : ''}`;
  t.classList.toggle('act', !!undo); t.classList.add('show');
  if (undo) t.querySelector('button').onclick = () => { undo(); t.classList.remove('show'); };
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), undo ? 5500 : 2800);
}
function route() {
  if (location.hash === '#book/' + PERSONAL_ID) history.replaceState(null, '', '#transactions');     // old links to the My money screen
  const hash = location.hash.slice(1), m = hash.match(/^book\/(.+)$/), from = S.ui.view;
  S.ui.bookId = null;
  if (m && from !== 'book') S.ui.fromList = from === 'books';              // Back returns to the list a book was opened from
  const page = hash.match(/^(notifications|settings)(?:\/(\w+))?$/), guide = hash.match(/^guide(?:\/([a-z]+))?$/);
  if (page) {
    S.ui.view = page[1];
    if (page[1] === 'notifications') S.ui.ntab = ['done', 'reminders'].includes(page[2]) ? page[2] : 'due';
    else if (['account', 'appearance', 'notifications', 'common'].includes(page[2])) S.ui.fold = page[2];
  }
  else if (guide) { S.ui.view = 'guide'; S.ui.guide = guide[1] || null; }
  else if (['transactions', 'accounts', 'assets', 'liabilities', 'insights', 'books', 'subscriptions', 'insurance', 'people', 'budget'].includes(hash)) S.ui.view = hash;
  else if (m && S.doc.books[m[1]] && !S.doc.books[m[1]].deleted) { S.ui.view = 'book'; S.ui.bookId = m[1]; }
  else S.ui.view = 'home';
  window.scrollTo(0, 0); render();
}
const go = h => { location.hash = h; };
