/* SplitBook – Settings sheet and backup import. */
'use strict';

/* ---- settings ---- */
const accent = () => ACCENTS.includes(S.meta.accent) ? S.meta.accent : 'indigo';
const accentName = a => ({ indigo: T('Indigo'), blue: T('Blue'), teal: T('Teal'), green: T('Green'), orange: T('Orange'), pink: T('Pink'), graphite: T('Graphite') })[a];
function applyAccent() {
  const a = accent(), root = document.documentElement, bar = document.querySelector('meta[name=theme-color]');
  if (a === 'indigo') delete root.dataset.accent; else root.dataset.accent = a;
  if (bar) bar.content = ACCENT_BAR[a] || ACCENT_BAR.indigo;
}
function setAccent(a) { S.meta.accent = a; persist(); applyAccent(); }
function settingsSheet() {
  const u = S.meta.user, st = statusInfo(), m = me();
  const o = openSheet(`<div class="sh-head"><h2>${eT("Settings")}</h2><button class="iconbtn" data-x="close" aria-label="${eT("Close")}">${icon('close')}</button></div>
    <div class="card pad acct">${S.meta.wasSignedIn ? `<div class="acct-row">${u && u.picture ? `<img class="av" src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer">` : `<span class="av">${icon('cloud')}</span>`}
      <div><b>${esc((u && (u.name || u.email)) || T('Signed in'))}</b><small>${esc((u && u.email) || '')}</small></div></div>
      <div class="note"><span class="sync-dot ${st.cls}"></span>${st.text}${S.meta.lastSync ? ' · ' + esc(T('last sync')) + ' ' + new Date(S.meta.lastSync).toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' }) : ''}${S.sync.error ? '<br>' + esc(S.sync.error) : ''}</div>
      <div class="btns two"><button class="btn primary" data-x="sync">${eT("Sync now")}</button><button class="btn" data-x="out">${eT("Sign out")}</button></div>` :
    `<b>${icon('cloud')} ${eT("Back up with Google Drive")}</b>
      ${clientId() ? `<button class="cta" data-x="in">${eT("Continue with Google")}</button>` : `<p class="note">${eT("Google backup isn't enabled for this app yet. Everything still works and is saved on this device")}.</p>`}`}</div>
    <div class="lbl">${eT('Language')}</div><button class="curbtn" data-x="lang"><b>${esc(langInfo()[1])}</b><small>${esc(langInfo()[2])}</small>${icon('next')}</button>
    <div class="lbl">${eT("Your name")}</div>
    <div class="addrow"><input id="myname" value="${esc((m || {}).name || '')}"><button class="btn" data-x="savename">${eT("Save")}</button></div>
    ${canInstall() ? `<div class="lbl">${eT("Install")}</div><div class="btns two"><button class="btn" data-x="install">${eT("Install app")}</button></div>` : ''}
    ${personalBook() && currencies().length === 1 ? `<div class="lbl">${eT("My money currency")}</div><button class="curbtn" data-x="pcur"><b>${esc(curTitle(personalBook().currency))}</b><small>${esc(curName(personalBook().currency))}</small>${icon('next')}</button>` : ''}
    <div class="lbl">${eT('Prices')}</div><button class="curbtn" data-x="prices"><b>${eT('Stock price key')}</b><small>${stockKey() ? eT('Key saved') : eT('Key needed')}</small>${icon('next')}</button>
    <div class="lbl">${eT('App updates')}</div>
    <div class="btns two"><button class="btn" data-x="upd-check">${eT('Check for updates')}</button><button class="btn" data-x="upd-reset">${eT('Reset app cache')}</button></div>
    <div class="lbl">${eT("Backup")}</div><div class="btns two"><button class="btn" data-x="export">${eT("Export")}</button><button class="btn" data-x="import">${eT("Import")}</button></div>
    ${hasSample() ? `<div class="btns two"><button class="btn" data-x="sample-clear">${eT("Remove sample data")}</button></div>` : ''}
    <div class="btns two"><button class="btn danger" data-x="erase">${icon('trash')} ${eT('Erase all data')}</button></div>
    <p class="note legal"><a class="link" href="about.html" target="_blank" rel="noopener">${eT('About SplitBook')}</a> · <a class="link" href="privacy.html" target="_blank" rel="noopener">${eT('Privacy policy')}</a></p>`);
  o.addEventListener('click', async e => {
    const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return;
    if (x === 'close') closeSheet();
    else if (x === 'install') { closeSheet(); installSheet(true); }
    else if (x === 'prices') { closeSheet(); pricesSheet(() => settingsSheet()); }
    else if (x === 'lang') { const c = await pickLanguage(); if (c && c !== LANG) { setLang(c); settingsSheet(); toast(T('Language changed')); } }
    else if (x === 'pcur') { const c = await pickCurrency(personalBook().currency); if (c && c !== personalBook().currency) { changeCurrency(PERSONAL_ID, c); toast(T('Currency updated')); settingsSheet(); } }
    else if (x === 'in') { closeSheet(); await signIn(); }
    else if (x === 'out') { closeSheet(); signOut(); }
    else if (x === 'sync') {
      const btn = e.target.closest('[data-x=sync]'); btn.disabled = true; btn.textContent = T('Syncing…');       // stay here until it is done
      await sync(true);
      if ($('.overlay') === o) settingsSheet();                                                              // the account card shows the new status
      toast(S.sync.state === 'err' ? T('Sync failed: {e}', { e: S.sync.error }) : T('Synced ✓'));
    }
    else if (x === 'upd-check') { const r = await checkForUpdate(); if (r === 'found') closeSheet(); else toast(r === 'offline' ? T('You are offline') : T("You're on the latest version")); }
    else if (x === 'upd-reset') { if (await askConfirm({ title: T('Reset app cache?'), message: T('This clears the saved app files and reloads the latest version. Your books and entries are not deleted.'), ok: T('Reset') })) resetAppCache(); }
    else if (x === 'savename') { const n = $('#myname', o).value.trim(); if (m && n) { put('people', { ...m, name: n }); toast(T('Saved')); } }
    else if (x === 'sample-clear') { closeSheet(); clearSampleData(); go(''); toast(T('Sample data removed')); }
    else if (x === 'export') exportBackup();
    else if (x === 'erase') eraseSheet();
    else if (x === 'import') {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json';
      inp.onchange = async () => { try { importBackup(JSON.parse(await inp.files[0].text())); closeSheet(); toast(T('Imported & merged')); } catch { toast(T('Not a valid SplitBook backup')); } };
      inp.click();
    }
  });
}

/* ---- erase everything ---- */
function eraseSheet() {
  const signed = S.meta.wasSignedIn, o = openSheet('<div id="erase"></div>'), root = $('#erase', o);
  let drive = signed, busy = false;
  const draw = () => {
    root.innerHTML = `<div class="sh-head"><h2>${eT('Erase all data')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <p class="note">${eT('Removes every book, account, entry, receipt and setting. This cannot be undone.')}</p>
      ${signed ? `<div class="pcs" id="escope">${[[true, T('This device and Google Drive')], [false, T('Only this device')]].map(([v, l]) => `<button class="pc ${drive === v ? 'on' : ''}" data-x="scope" data-v="${v}" aria-pressed="${drive === v}">${esc(l)}</button>`).join('')}</div>
        <p class="note" id="ehint">${drive ? eT('Sign out on your other devices first, or they will upload their copy again.') : eT('You will be signed out here. The copy in Google Drive stays, and returns if you sign in again.')}</p>` : ''}
      <div class="btns two"><button class="btn" data-x="export">${eT('Export a backup first')}</button></div>
      <div class="btns two"><button class="btn danger-fill" data-x="go">${icon('trash')} ${eT('Erase all data')}</button></div>`;
  };
  draw();
  root.addEventListener('click', async e => {
    const t = e.target.closest('[data-x]'); if (!t || busy) return; const x = t.dataset.x;
    if (x === 'close') closeSheet();
    else if (x === 'scope') { drive = t.dataset.v === 'true'; draw(); }
    else if (x === 'export') exportBackup();
    else if (x === 'go') {
      if (drive && !navigator.onLine) return toast(T('You are offline'));
      if (!(await askConfirm({ title: T('Erase everything now?'), message: drive ? T('The data on this device and in your Google Drive is deleted for good.') : T('The data on this device is deleted for good.'), ok: T('Erase'), danger: true }))) return;
      busy = true;
      if (drive) {
        try {
          if (!haveToken()) await requestToken(true);
          erasing = true;                                                     // nothing new starts; what is running would write files again
          while (syncing || rcSyncing) await new Promise(r => setTimeout(r, 100));
          await driveEraseAll();
        } catch (err) { erasing = false; busy = false; return toast(T('Could not erase the Google Drive copy: {e} The data on this device is unchanged.', { e: err.message })); }
      }
      await eraseDevice();
    }
  });
}
async function eraseDevice() {
  erasing = true; revokeToken();
  try { await Promise.race([rcDB.clear(), new Promise(r => setTimeout(r, 3000))]); } catch (e) { console.warn('erase receipts', e); }
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('sb.')) localStorage.removeItem(k);
    localStorage.setItem('sb.erased', String(now()));                        // other open tabs see this and start again too
  } catch (e) { console.warn('erase', e); }
  history.replaceState(null, '', location.pathname + location.search); location.reload();
}

function importBackup(d) {
  if (!d || !d.books || !d.entries || !d.people) throw new Error('not a backup');
  const doc = sanitizeDoc(d), mine = live('accounts').map(a => a.id);
  adoptAccounts(S.doc); adoptAccounts(doc);                  // each side's amounts keep the currency they were written in
  S.doc = mergeDocs(S.doc, doc).doc; ensureMe(); unifyMe(); ensurePersonal();
  if (Object.keys(doc.accounts).length) pruneAutoAccounts(mine.filter(id => !doc.accounts[id]));
  touched();
}

/* ---- demo data left over from earlier versions (ids start with "smp-") ---- */
const isSample = id => String(id).startsWith('smp-');
const hasSample = () => Object.values(S.doc.books).some(b => !b.deleted && isSample(b.id)) || Object.values(S.doc.entries).some(e => !e.deleted && isSample(e.id));
function clearSampleData() {
  for (const c of COLL) for (const id of Object.keys(S.doc[c])) if (isSample(id) && !S.doc[c][id].deleted)
    S.doc[c][id] = { id, deleted: true, updatedAt: now(), bookId: S.doc[c][id].bookId };
  touched();
}

/* ---- appearance and notifications: their own sheets, opened from More ---- */
function appearanceSheet(fromMore) {
  const o = openSheet(`<div class="sh-head">${fromMore ? `<button class="iconbtn" data-x="back" aria-label="${eT('Back')}">${icon('back')}</button>` : ''}<h2>${eT('Appearance')}</h2><button class="iconbtn" data-x="close" aria-label="${eT("Close")}">${icon('close')}</button></div>
    <div class="swatches" id="accents">${ACCENTS.map(a => `<button class="pc ${accent() === a ? 'on' : ''}" data-x="accent" data-v="${a}" aria-pressed="${accent() === a}"><i class="swatch" data-c="${a}"></i> ${esc(accentName(a))}</button>`).join('')}</div>`);
  o.addEventListener('click', e => {
    const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return;
    if (x === 'close') closeSheet();
    else if (x === 'back') { closeSheet(); moreSheet(); }
    else if (x === 'accent') {
      const t = e.target.closest('[data-x]'); setAccent(t.dataset.v);
      o.querySelectorAll('[data-x=accent]').forEach(b => { const on = b === t; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    }
  });
}
function notificationsSheet(fromMore) {
  const o = openSheet(`<div class="sh-head">${fromMore ? `<button class="iconbtn" data-x="back" aria-label="${eT('Back')}">${icon('back')}</button>` : ''}<h2>${eT('Notifications')}</h2><button class="iconbtn" data-x="close" aria-label="${eT("Close")}">${icon('close')}</button></div>
    <div class="card pad">${[['on', T('Remind me about bills, dues and payments')], ['bills', T('Bills')], ['loans', T('Loans & dues')], ['activity', T('Payments & activity')]].map(([k, t]) => { const nn = S.meta.notif || {}, on = k === 'on' ? nn.on && notifGranted() : nn.on && nn[k] !== false;
      return `<button class="togrow nrow ${k === 'on' ? '' : 'sub'}" data-x="n-${k}" ${k !== 'on' && !(nn.on && notifGranted()) ? 'disabled' : ''}><div class="grow"><b>${esc(t)}</b></div><span class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${!!on}"><i></i></span></button>`; }).join('')}
      ${S.meta.notif && S.meta.notif.on && notifGranted() ? `<button class="btn" data-x="n-test">${eT('Send a test notification')}</button>` : ''}</div>`);
  o.addEventListener('click', async e => {
    const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return;
    if (x === 'close') closeSheet();
    else if (x === 'back') { closeSheet(); moreSheet(); }
    else if (x === 'n-on') { await setNotif(!(S.meta.notif && S.meta.notif.on && notifGranted())); notificationsSheet(fromMore); }
    else if (x === 'n-bills' || x === 'n-loans' || x === 'n-activity') { const k = x.slice(2); S.meta.notif = { ...S.meta.notif, [k]: S.meta.notif[k] === false }; persist(); checkAlerts(true); notificationsSheet(fromMore); }
    else if (x === 'n-test') { showNote({ key: 'test:' + now(), title: T('Notifications are on'), body: T('You will be reminded about bills, dues and payments.') }); }
  });
}
