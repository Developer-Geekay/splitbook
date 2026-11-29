/* SplitBook – Illustrations, in-app dialogs and pickers, toast and routing. */
'use strict';

function pickLanguage() {
  const L = openLayer(`<div class="sheet picker" role="dialog" aria-modal="true" aria-label="${eT('Language')}"><div class="grab"></div>
    <div class="sh-head"><h2>${eT('Language')}</h2><button class="iconbtn" data-x="x" aria-label="${eT('Close')}">✕</button></div>
    <div class="clist">${LANGS.map(([c, nat, eng]) => `<button class="cur-row ${c === LANG ? 'on' : ''}" data-v="${c}"><span class="cur-sym">${c.toUpperCase()}</span><span class="grow"><b>${esc(nat)}</b><small>${esc(eng)}</small></span>${c === LANG ? '<i>✓</i>' : ''}</button>`).join('')}</div></div>`, 'bottom');
  L.el.addEventListener('click', e => { const t = e.target.closest('[data-v],[data-x]'); if (t) L.close(t.dataset.v || null); });
  return L.done;
}
function setLang(c) {
  if (!LANGS.some(l => l[0] === c)) return;
  LANG = c; S.meta.lang = c; persist(); _curs = null; try { document.documentElement.lang = c; } catch {}
  render();
}

/* ───────────────────────── small vector illustrations (inline SVG, theme-coloured) ───────────────────────── */
function art(kind) {
  const W = (inner, vb = '0 0 120 90') => `<svg class="art" viewBox="${vb}" aria-hidden="true" focusable="false">${inner}</svg>`;
  switch (kind) {
    case 'welcome': return W(`<ellipse class="a-soft" cx="60" cy="80" rx="42" ry="6"/><rect class="a-b" x="22" y="26" width="76" height="48" rx="12"/><path class="a-c" d="M22 40h76v-6a8 8 0 0 0-8-8H30a8 8 0 0 0-8 8z"/><rect class="a-w" x="68" y="46" width="30" height="16" rx="8"/><circle class="a-b" cx="79" cy="54" r="3.5"/><circle class="a-y" cx="36" cy="16" r="9"/><circle class="a-y2" cx="36" cy="16" r="4.5"/><circle class="a-y" cx="86" cy="12" r="6"/><path class="a-l" d="M50 56h10M50 64h18"/>`);
    case 'split': return W(`<ellipse class="a-soft" cx="60" cy="80" rx="40" ry="6"/><circle class="a-b" cx="38" cy="38" r="20"/><circle class="a-c" cx="82" cy="38" r="20"/><path class="a-w" d="M54 38h12m-5-5 5 5-5 5" fill="none" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path class="a-b" d="M24 70q14-14 28 0z"/><path class="a-c" d="M68 70q14-14 28 0z"/>`);
    case 'receipt': return W(`<ellipse class="a-soft" cx="60" cy="82" rx="36" ry="5"/><path class="a-w2" d="M34 10h52v62l-6.5-5-6.5 5-6.5-5-6.5 5-6.5-5-6.5 5-6.5-5-6.5 5z"/><path class="a-l" d="M44 26h32M44 38h32M44 50h18"/><circle class="a-y" cx="86" cy="62" r="11"/><circle class="a-y2" cx="86" cy="62" r="5"/>`);
    case 'spark': return W(`<path class="a-dash" d="M6 62q14-4 24-14t22-4 24-18 22 4 14-8"/><circle class="a-b" cx="112" cy="26" r="4"/><path class="a-soft" d="M6 80h108"/>`, '0 0 120 90');
    default: return '';
  }
}
const ICONS = {
  today: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/></svg>',
  week: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  bill: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.6 2H4.4z"/><path d="M10 21a2.2 2.2 0 0 0 4 0"/></svg>',
  worth: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 17l5-5.5 4 3.5 7.5-8.5"/><path d="M15 6.5h5v5"/></svg>',
};

/* ───────────────────────── in-app dialogs (no native confirm/alert/prompt/select) ───────────────────────── */
function openLayer(html, cls = '') {
  hideToast(); let res; const done = new Promise(r => { res = r; });
  const el = document.createElement('div'); el.className = 'layer ' + cls; el.innerHTML = html;
  const close = v => { if (el.isConnected) { el.remove(); res(v); } };
  el._close = close; el.addEventListener('pointerdown', e => { if (e.target === el) close(null); });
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
    <div class="sh-head"><h2>${eT("Currency")}</h2><button class="iconbtn" data-x="x" aria-label="${eT("Close")}">✕</button></div>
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
/* Changing a book's currency keeps the face value of every amount (₹100.00 → ¥100): no exchange-rate conversion. */
function changeCurrency(bookId, cur) {
  const b = S.doc.books[bookId]; if (!b) return;
  if (bookId === PERSONAL_ID) {                    // only when every account shares one currency: they all switch together
    if (currencies().length > 1) return;
    batchPuts(() => {
      if (adoptAccounts(S.doc)) touched();
      for (const a of accountList()) changeAccountCurrency(storeAccount(a).id, cur);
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
  const m = location.hash.slice(1).match(/^book\/(.+)$/);
  if (location.hash === '#insights') { S.ui.view = 'insights'; S.ui.bookId = null; }
  else if (m && S.doc.books[m[1]] && !S.doc.books[m[1]].deleted) { S.ui.view = 'book'; S.ui.bookId = m[1]; }
  else { S.ui.view = 'home'; S.ui.bookId = null; }
  window.scrollTo(0, 0); render();
}
const go = h => { location.hash = h; };
