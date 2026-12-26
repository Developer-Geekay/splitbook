/* SplitBook – Install prompt, global events, app updates and start-up. Loads last. */
'use strict';

/* ───────────────────────── install as an app (PWA) ───────────────────────── */
let deferredInstall = null;
const isStandalone = () => { try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch { return false; } };
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canInstall = () => !isStandalone() && !S.meta.installed;
function installSheet(manual) {
  if ($('.layer.install')) return;
  const ios = !deferredInstall && isIOS(), generic = !deferredInstall && !ios;
  const L = openLayer(`<div class="sheet" role="dialog" aria-modal="true" aria-label="${eT('Install SplitBook')}"><div class="grab"></div>
    <div class="inst-top"><img src="icons/icon-192.png" alt="" width="64" height="64"><div><h2>${eT("Install SplitBook")}</h2></div></div>
    ${ios ? `<ol class="inst-steps"><li>${hT('Tap the {share} button {icon} in Safari’s toolbar', { share: '<b>' + eT('Share') + '</b>', icon: '<span class="kbd">⎋</span>' })}</li><li>${hT('Scroll down and tap {x}', { x: '<b>' + eT('Add to Home Screen') + '</b>' })}</li><li>${hT('Tap {x}', { x: '<b>' + eT('Add') + '</b>' })}</li></ol>`
      : generic ? `<ol class="inst-steps"><li>${hT('Open your browser’s menu {icon}', { icon: '<span class="kbd">⋮</span>' })}</li><li>${hT('Choose {a} or {b}', { a: '<b>' + eT('Install app') + '</b>', b: '<b>' + eT('Add to Home screen') + '</b>' })}</li></ol>`
      : ''}
    <div class="btns two">${(ios || generic) ? '' : `<button class="btn" data-x="later">${eT("Not now")}</button>`}<button class="${(ios || generic) ? 'cta' : 'btn primary'}" data-x="${(ios || generic) ? 'later' : 'go'}">${(ios || generic) ? T("Got it") : T("Install")}</button></div></div>`, 'bottom install');
  L.el.addEventListener('click', async e => {
    const x = e.target.closest('[data-x]'); if (!x) return;
    if (x.dataset.x === 'go' && deferredInstall) {
      const ev = deferredInstall; deferredInstall = null; L.close(); try { await ev.prompt(); const r = await ev.userChoice; if (r && r.outcome === 'accepted') { S.meta.installed = true; persist(); } } catch {}
    } else L.close();
  });
  return L;
}
function maybeAskInstall() {
  if (S.meta.installAsked || !canInstall() || !(deferredInstall || isIOS())) return;
  if (needsSetup()) return setTimeout(maybeAskInstall, 6000);                     // not on top of the first-run screen
  if ($('.overlay') || $('.layer')) return setTimeout(maybeAskInstall, 6000);       // never interrupt a form
  S.meta.installAsked = now(); persist(); installSheet(false);
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; setTimeout(maybeAskInstall, 2500); });
window.addEventListener('appinstalled', () => { deferredInstall = null; S.meta.installed = true; persist(); const l = $('.layer.install'); l && l._close(null); toast(T('Installed — find SplitBook on your home screen 🎉')); });
if (isIOS()) setTimeout(maybeAskInstall, 4000);

/* ───────────────────────── events ───────────────────────── */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t || t.closest('.overlay')) return;
  const a = t.dataset.act, d = t.dataset;
  if (a === 'back') { S.ui.acc = null; go(S.ui.view === 'book' && S.ui.fromList ? 'books' : S.ui.view === 'guide' ? 'guide' : ''); }
  else if (a === 'open-guide') go('guide/' + d.v);
  else if (a === 'view-cur') setViewCurrency(d.v);
  else if (a === 'card-go' || a === 'card-prev' || a === 'card-next') { const rail = t.closest('.cardrail'); if (rail) cardGo(rail, a === 'card-go' ? +d.v : null, a === 'card-prev' ? -1 : 1); }
  else if (a === 'filter') filterSheet();
  else if (a === 'filter-acc') { S.ui.acc = d.v || null; S.ui.limit = 40; render(); }
  else if (a === 'more') moreSheet();
  else if (a === 'add-person') personSheet(null);
  else if (a === 'edit-person') personSheet(d.id);
  else if (a === 'clear-q') { S.ui.q = ''; S.ui.limit = 40; render(); }
  else if (a === 'add-budget') addBudget();
  else if (a === 'edit-budget') budgetSheet(d.v);
  else if (a === 'budget-suggest') suggestBudgets();
  else if (a === 'bmonth') { S.ui.bmonth = addMonths(d.m, +d.v); render(); }
  else if (a === 'open-budget') go('budget');
  else if (a === 'see-cat') seeCategory(d.v, isoDay(Date.now()).slice(0, 7));
  else if (a === 'clear-cats') { S.ui.cats = []; S.ui.limit = 40; render(); }
  else if (a === 'clear-amt') { S.ui.min = S.ui.max = null; S.ui.limit = 40; render(); }
  else if (a === 'clear-with') { S.ui.with = null; S.ui.limit = 40; render(); }
  else if (a === 'open-person') { if (!person(d.id)) return; S.ui.with = d.id; S.ui.acc = null; S.ui.range = null; S.ui.limit = 40; go('transactions'); }
  else if (a === 'add-person-transfer') entrySheet(null, { type: 'transfer', kind: 'person' }, PERSONAL_ID);
  else if (a === 'clear-range') { S.ui.range = null; S.ui.limit = 40; render(); }
  else if (a === 'open-account') { const acc = accountById(d.id); if (!acc) return; setViewCurrency(acc.currency); S.ui.acc = acc.id; S.ui.range = null; go('transactions'); }
  else if (a === 'nav') { S.ui.acc = null; S.ui.with = null; S.ui.range = null; S.ui.q = ''; S.ui.cats = []; S.ui.min = S.ui.max = null; S.ui.oneCur = false; S.ui.limit = 40; go(d.v === 'home' ? '' : d.v); }
  else if (a === 'add-mine') entrySheet(null, null, PERSONAL_ID);
  else if (a === 'add-account') accountSheet();
  else if (a === 'cash-count') cashSheet(d.id);
  else if (a === 'month') { S.ui.month = addMonths(d.m, +d.v); render(); }
  else if (a === 'add-asset') addAssetSheet();
  else if (a === 'open-asset') assetSheet(d.id);
  else if (a === 'add-sub') subForm();
  else if (a === 'open-sub') subSheet(d.id);
  else if (a === 'add-policy') polForm();
  else if (a === 'open-policy') polSheet(d.id);
  else if (a === 'add-owing') owingForm(null, d.v);
  else if (a === 'add-liability') owingForm(null, 'borrowed', 'loan');
  else if (a === 'open-owing') owingSheet(d.id);
  else if (a === 'open-lender') lenderSheet(d.key, d.cur);
  else if (a === 'send-reminder') sendSheet(d.id, 'reminder');
  else if (a === 'send-closure') sendSheet(d.id, 'closure');
  else if (a === 'edit-account') accountSheet(d.id);
  else if (a === 'review-transfers') transferSheet();
  else if (a === 'setlang') setLang(d.v);
  else if (a === 'settings') go('settings');
  else if (a === 'notifs') go('notifications');
  else if (a === 'ntab') go(d.v === 'due' ? 'notifications' : 'notifications/' + d.v);
  else if (a === 'notif-item') noteItemSheet(d.key);
  else if (a === 'rem-add') remForm();
  else if (a === 'rem-open') remSheet(d.id);
  else if (a === 'settings-open') go('settings/' + d.v);
  else if (a.startsWith('set-')) settingsAct(a.slice(4), t, d);
  else if (a === 'new-book') bookSheet();
  else if (a === 'setup-cur') pickCurrency(S.ui.setupDraft.cur).then(c => { if (c) { S.ui.setupDraft.cur = c; render(); } });
  else if (a === 'setup-done') finishSetup();
  else if (a === 'open-book') { S.ui.tab = 'entries'; S.ui.limit = 40; go('book/' + d.id); }
  else if (a === 'older') { S.ui.limit += 40; render(); }
  else if (a === 'tab') { S.ui.tab = d.tab; render(); }
  else if (a === 'new-entry') entrySheet();
  else if (a === 'quick-add') { let last = null; try { last = localStorage.getItem('sb.last'); } catch {} const lb = last && S.doc.books[last]; entrySheet(null, null, lb && !lb.deleted ? last : PERSONAL_ID); }
  else if (a === 'voice') voiceSheet();

  else if (a === 'edit-entry') entrySheet(d.id);
  else if (a === 'edit-book') bookSheet(S.ui.bookId);
  else if (a === 'settle') {
    const id = uid(), bk = S.doc.books[S.ui.bookId];
    put('entries', { id, bookId: bk.id, type: 'settle', desc: 'Payment', amount: +d.amt, paidBy: d.from, split: { [d.to]: +d.amt }, method: 'exact', date: isoDay(Date.now()), cat: '🤝', note: '', createdAt: now() });
    buzz(); toast(T('{a} paid {b} {amt}', { a: pname(d.from), b: pname(d.to), amt: fmt(+d.amt, bk.currency) }), () => { del('entries', id); toast(T('Payment removed')); });
  }
  else if (a === 'repay-loan') {
    const r = loanReport(S.ui.bookId).find(x => x.id === d.id), bk = S.doc.books[S.ui.bookId];
    entrySheet(null, { type: 'settle', paidBy: r.borrower, sel: [r.lender], amount: toInput(r.out + r.intDebt, bk.currency) });
  }
  else if (a === 'charge-interest') { const id = chargeInterest(d.id); if (id) { buzz(); toast(T('Interest added to balance'), () => { del('entries', id); toast(T('Interest removed')); }); } }
  else if (a === 'open-loans') { S.ui.tab = 'balances'; go('book/' + d.id); }
  else if (a === 'share') shareSummary();
  else if (a === 'add-member') {
    const inp = $('#addm'), n = inp && inp.value.trim(), bk = S.doc.books[S.ui.bookId]; if (!n) return;
    inp.value = '';                                          // cleared first: a redraw keeps whatever is still typed
    const p = { id: uid(), name: n, createdAt: now() }; batchPuts(() => { put('people', p); put('books', { ...bk, memberIds: [...bk.memberIds, p.id] }); }); toast(T('{name} added', { name: n }));
    setTimeout(() => { const i = $('#addm'); i && i.focus(); }, 30);
  }
});
/* The search box on Friends & family hides the rows (and the groups left empty) that do not match. */
document.addEventListener('input', e => {
  if (e.target.id !== 'pq') return; const q = e.target.value.trim().toLowerCase(); let any = false;
  document.querySelectorAll('.pg .prow').forEach(r => { const hit = !q || r.dataset.name.includes(q); r.hidden = !hit; any = any || hit; });
  document.querySelectorAll('.pg .gl').forEach(g => { const box = g.parentElement; box.hidden = !!q && ![...box.querySelectorAll('.prow')].some(r => !r.hidden); });
  let n = document.getElementById('pnone'); if (!any && q) { if (!n) { n = document.createElement('p'); n.id = 'pnone'; n.className = 'empty'; e.target.closest('.search').after(n); } n.textContent = T('No one matches'); } else if (n) n.remove();
});
/* The search box above a long list of lends. */
document.addEventListener('input', e => {
  if (e.target.id !== 'oq') return; const q = e.target.value.trim().toLowerCase(); let any = false;
  document.querySelectorAll('#owelist .owe').forEach(r => { const hit = !q || r.dataset.name.includes(q); r.hidden = !hit; any = any || hit; });
  document.querySelectorAll('#owelist .ogroup').forEach(g => { g.hidden = !!q && ![...g.querySelectorAll('.owe')].some(r => !r.hidden); });
  const none = document.getElementById('onone'); if (none) none.hidden = any || !q;
});
document.addEventListener('keydown', e => {
  if ((e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest('input,textarea,select,[contenteditable]') && !$('.overlay') && !$('.layer') && !needsSetup()) {
    const add = $('.nav:not(.sub) .fab') || $('.fabs .fab'); if (add) { e.preventDefault(); add.click(); }       // the Add button of the screen being shown
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'addm') { e.preventDefault(); $('[data-act=add-member]').click(); } });
window.addEventListener('hashchange', route);
window.addEventListener('online', () => { render(); priceTried = {}; refreshPrices(); });
window.addEventListener('offline', () => { render(); toast(T('Offline — everything is saved on this device')); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { materializeRecurring(); checkAlerts(); } });
setInterval(() => { if (!document.hidden) { if (renderedDay && renderedDay !== isoDay(Date.now())) render(); materializeRecurring(); checkAlerts(); } }, 15000);
window.addEventListener('storage', e => { if (e.key === 'sb.erased' && e.newValue) { erasing = true; location.reload(); } else if (e.key === 'sb.doc' && e.newValue && !erasing && !docBig) { S.doc = sanitizeDoc(jget('sb.doc', S.doc)); render(); } else if (e.key === BIG && e.newValue && !erasing) { docBig = true; getBigDoc().then(d => { if (d) { S.doc = sanitizeDoc(d); render(); } }).catch(() => {}); } });
for (const g of ['gesturestart', 'gesturechange']) document.addEventListener(g, e => e.preventDefault(), { passive: false });   // iPhone pinch: Safari ignores the viewport setting
window.addEventListener('resize', fitAmounts);
if (document.fonts) document.fonts.addEventListener('loadingdone', fitAmounts);     // a late font changes text widths

/* ───────────────────────── boot ───────────────────────── */
let swReg = null, updating = false;
function showUpdate(worker) {
  if ($('#upd')) return;
  const d = document.createElement('div'); d.id = 'upd'; d.setAttribute('role', 'status');
  d.innerHTML = `<span>${icon('refresh')}</span><div class="grow"><b>${eT('A new version is ready')}</b><small>${eT('Update to get the latest changes. Your data is not affected.')}</small></div><button class="btn" data-x="later">${eT('Later')}</button><button class="btn primary" data-x="go">${eT('Update')}</button>`;
  d.addEventListener('click', e => { const x = e.target.closest('[data-x]'); if (!x) return; if (x.dataset.x === 'later') d.remove(); else { updating = true; d.querySelector('[data-x=go]').disabled = true; (worker || (swReg && swReg.waiting)).postMessage('SKIP_WAITING'); setTimeout(() => { if (updating) location.reload(); }, 4000); } });
  document.body.appendChild(d);
}
async function checkForUpdate() {
  if (!swReg) return 'none';
  try { await swReg.update(); } catch { return 'offline'; }
  if (swReg.waiting) { showUpdate(swReg.waiting); return 'found'; }
  return swReg.installing ? 'found' : 'latest';
}
async function resetAppCache() {
  try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch {}
  try { for (const k of await caches.keys()) await caches.delete(k); } catch {}
  updating = true; location.reload();
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });
  navigator.serviceWorker.register('sw.js').then(reg => {
    swReg = reg; reg.update().catch(() => {});
    const watch = w => w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdate(w); });
    if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    setInterval(() => reg.update().catch(() => {}), 30 * 60e3);
  }).catch(e => console.warn('sw', e));
}
function startApp() {
keyFromThisDevice();
S.doc = sanitizeDoc(S.doc); ensureMe(); if ([unifyMe(), adoptAccounts(S.doc)].some(Boolean)) { markDirty(); persist(); } ensurePersonal();
if (!S.meta.owner && S.meta.user && S.meta.user.email) S.meta.owner = S.meta.user.email;    // signed in before accounts were tracked
if (isStandalone()) document.documentElement.classList.add('standalone');       // pull to refresh replaces the browser's own
applyAccent(); applyTheme();
route(); materializeRecurring(); checkAlerts(true);
}
if (docLoading) loadDoc().then(() => { if (!docLoading) startApp(); }); else startApp();
