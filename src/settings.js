/* SplitBook – Settings sheet and backup import. */
'use strict';

/* ---- settings ---- */
function settingsSheet() {
  const u = S.meta.user, st = statusInfo(), m = me();
  const o = openSheet(`<div class="sh-head"><h2>${eT("Settings")}</h2><button class="iconbtn" data-x="close" aria-label="${eT("Close")}">✕</button></div>
    <div class="card pad acct">${S.meta.wasSignedIn ? `<div class="acct-row">${u && u.picture ? `<img class="av" src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer">` : '<span class="av">☁️</span>'}
      <div><b>${esc((u && (u.name || u.email)) || T('Signed in'))}</b><small>${esc((u && u.email) || '')}</small></div></div>
      <div class="note"><span class="sync-dot ${st.cls}"></span>${st.text}${S.meta.lastSync ? ' · ' + esc(T('last sync')) + ' ' + new Date(S.meta.lastSync).toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' }) : ''}${S.sync.error ? '<br>' + esc(S.sync.error) : ''}</div>
      <div class="btns two"><button class="btn primary" data-x="sync">${eT("Sync now")}</button><button class="btn" data-x="out">${eT("Sign out")}</button></div>` :
    `<b>☁️ ${eT("Back up with Google Drive")}</b><p class="note">${hT('Your data stays on this device and is also saved to a private, hidden folder in {own} Google Drive. Works offline and syncs when you reconnect.', { own: '<i>' + eT('your own') + '</i>' })}</p>
      ${clientId() ? `<button class="cta" data-x="in">${eT("Continue with Google")}</button>` : `<p class="note">${eT("Google backup isn't enabled for this app yet. Everything still works and is saved on this device")}.</p>`}`}</div>
    <div class="lbl">${eT('Language')}</div><button class="curbtn" data-x="lang"><b>${esc(langInfo()[1])}</b><small>${esc(langInfo()[2])}</small><i>›</i></button>
    <div class="lbl">${eT("Your name")}</div>
    <div class="addrow"><input id="myname" value="${esc((m || {}).name || '')}"><button class="btn" data-x="savename">${eT("Save")}</button></div>
    <div class="lbl">${eT('Notifications')}</div>
    <div class="card pad">${[['on', T('Remind me about bills, dues and payments'), ''], ['bills', T('Bills'), T('Recurring bills due today or tomorrow')], ['loans', T('Loans & dues'), T('Loans due soon or overdue')], ['activity', T('Payments & activity'), T('When expenses or payments sync from another device')]].map(([k, t, d]) => { const nn = S.meta.notif || {}, on = k === 'on' ? nn.on && notifGranted() : nn.on && nn[k] !== false;
      return `<button class="togrow nrow ${k === 'on' ? '' : 'sub'}" data-x="n-${k}" ${k !== 'on' && !(nn.on && notifGranted()) ? 'disabled' : ''}><div class="grow"><b>${esc(t)}</b>${d ? `<small>${esc(d)}</small>` : ''}</div><span class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${!!on}"><i></i></span></button>`; }).join('')}
      <p class="note">${eT('Alerts show while SplitBook is open or was used recently — there is no server to send them when it is closed.')}</p>
      ${S.meta.notif && S.meta.notif.on && notifGranted() ? `<button class="btn" data-x="n-test">${eT('Send a test notification')}</button>` : ''}</div>
    <div class="lbl">${eT('Voice')}</div>
    <div class="card pad togrow"><div class="grow"><b>${eT('Auto-detect spoken language')}</b><small>${eT('Understands any language, online or offline')} · ${eT('Coming soon')}</small></div><span class="switch" role="switch" aria-checked="false" aria-disabled="true" aria-label="${eT('Auto-detect spoken language')}"><i></i></span></div>
    <p class="note">${eT('For now voice listens in your app language ({lang}).', { lang: langInfo()[1] })}</p>
    ${canInstall() ? `<div class="lbl">${eT("Install")}</div><div class="card pad acct"><b>📲 ${eT("Install SplitBook")}</b><p class="note">${eT("Add it to your home screen — opens full-screen and works offline")}.</p><button class="cta" data-x="install">${eT("Install app")}</button></div>` : ''}
    <div class="lbl">${eT('Accounts')}</div><button class="curbtn" data-x="accounts"><b>${esc(currencies().join(' · '))}</b><small>${esc(Tn(accountList().length, '{n} account', '{n} accounts'))}</small><i>›</i></button>
    ${personalBook() && currencies().length === 1 ? `<div class="lbl">${eT("My money currency")}</div><button class="curbtn" data-x="pcur"><b>${esc(symbol(personalBook().currency))} ${personalBook().currency}</b><small>${esc(curName(personalBook().currency))}</small><i>›</i></button><p class="note">${eT("Keeps the same numbers — no exchange-rate conversion")}.</p>` : ''}
    <div class="lbl">${eT('App updates')}</div>
    <div class="card pad"><p class="note" id="verline">${eT('Installed app not showing the latest changes? Check for an update, or reset the app cache. Your data stays safe.')}</p>
      <div class="btns two" style="flex-direction:column"><button class="btn" data-x="upd-check">${eT('Check for updates')}</button><button class="btn" data-x="upd-reset">${eT('Reset app cache')}</button></div></div>
    <div class="lbl">${eT("Backup")}</div><div class="btns two"><button class="btn" data-x="export">${eT("Export")}</button><button class="btn" data-x="import">${eT("Import")}</button></div>
    ${hasSample() ? `<div class="btns two"><button class="btn" data-x="sample-clear">${eT("Remove sample data")}</button></div>` : ''}
    <p class="note c">${eT("SplitBook · works offline · installable")}</p>`);
  o.addEventListener('click', async e => {
    const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return;
    if (x === 'close') closeSheet();
    else if (x === 'install') { closeSheet(); installSheet(true); }
    else if (x === 'lang') { const c = await pickLanguage(); if (c && c !== LANG) { setLang(c); settingsSheet(); toast(T('Language changed')); } }
    else if (x === 'accounts') { closeSheet(); openAccounts(); }
    else if (x === 'pcur') { const c = await pickCurrency(personalBook().currency); if (c && c !== personalBook().currency) { changeCurrency(PERSONAL_ID, c); toast(T('Currency updated')); settingsSheet(); } }
    else if (x === 'in') { closeSheet(); await signIn(); }
    else if (x === 'out') { closeSheet(); signOut(); }
    else if (x === 'sync') { closeSheet(); await sync(true); toast(S.sync.state === 'err' ? T('Sync failed: {e}', { e: S.sync.error }) : T('Synced ✓')); }
    else if (x === 'n-on') { await setNotif(!(S.meta.notif && S.meta.notif.on && notifGranted())); settingsSheet(); }
    else if (x === 'n-bills' || x === 'n-loans' || x === 'n-activity') { const k = x.slice(2); S.meta.notif = { ...S.meta.notif, [k]: S.meta.notif[k] === false }; persist(); checkAlerts(true); settingsSheet(); }
    else if (x === 'n-test') { showNote({ key: 'test:' + now(), title: T('Notifications are on'), body: T('You will be reminded about bills, dues and payments.') }); }
    else if (x === 'upd-check') { const r = await checkForUpdate(); if (r === 'found') closeSheet(); else toast(r === 'offline' ? T('You are offline') : T("You're on the latest version")); }
    else if (x === 'upd-reset') { if (await askConfirm({ title: T('Reset app cache?'), message: T('This clears the saved app files and reloads the latest version. Your books and entries are not deleted.'), ok: T('Reset') })) resetAppCache(); }
    else if (x === 'savename') { const n = $('#myname', o).value.trim(); if (m && n) { put('people', { ...m, name: n }); toast(T('Saved')); } }
    else if (x === 'sample-clear') { closeSheet(); clearSampleData(); go(''); toast(T('Sample data removed')); }
    else if (x === 'export') exportBackup();
    else if (x === 'import') {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json';
      inp.onchange = async () => { try { importBackup(JSON.parse(await inp.files[0].text())); closeSheet(); toast(T('Imported & merged')); } catch { toast(T('Not a valid SplitBook backup')); } };
      inp.click();
    }
  });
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
