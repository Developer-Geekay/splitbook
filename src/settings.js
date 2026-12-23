/* SplitBook – The Settings page, and backup import. */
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
const THEME_NAMES = () => ({ light: T('Light'), dark: T('Dark'), system: T('System') });
const theme = () => ['light', 'dark'].includes(S.meta.theme) ? S.meta.theme : 'system';
function applyTheme() { const root = document.documentElement; if (theme() === 'system') delete root.dataset.theme; else root.dataset.theme = theme(); }
function setTheme(t) { S.meta.theme = t; persist(); applyTheme(); }

/* ---- the Settings page: four sections that fold, About and Privacy underneath ---- */
const setRow = (title, sub, end, cls = '') => `<div class="ir ${cls}"><div class="t"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>${end}</div>`;
const setTog = (act, on, label, off) => `<button class="tog ${on ? 'on' : ''}" data-act="${act}" role="switch" aria-checked="${!!on}" aria-label="${esc(label)}" ${off ? 'disabled' : ''}></button>`;
const setLink = (act, title, sub, ico, v = '') => `<button class="ir" data-act="${act}" ${v ? `data-v="${esc(v)}"` : ''}>${ico ? `<span class="tile">${icon(ico)}</span>` : ''}<span class="t"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>${icon('next')}</button>`;
const NOTE_KINDS = () => [['bills', T('Bills and subscriptions'), T('Repeating payments')], ['loans', T('Loans and EMI'), T('Lent, borrowed, instalments')], ['invest', T('SIP and bond interest'), T('Instalments to match, interest due')],
  ['reminders', T('My reminders'), T('The ones you set')]];
function settingsBody(k) {
  const u = S.meta.user, m = me(), nn = S.meta.notif || {}, pushOn = !!(nn.on && notifGranted());
  if (k === 'account') {
    const name = (u && (u.name || u.email)) || T('Signed in');
    return (S.meta.wasSignedIn
      ? `<div class="prof">${u && u.picture ? `<img class="av" src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer">` : `<span class="av">${esc(name[0].toUpperCase())}</span>`}<div class="t"><b>${esc(name)}</b><small>${esc((u && u.email) || '')}</small></div></div>
        <div class="gl">${eT('Backup')}</div><div class="il"><div class="ir"><span class="tile">${icon('cloud')}</span><span class="t"><b>${esc(S.meta.deviceName || deviceLabel())}${backupTag()}</b><small>${esc(backupInfo())}</small></span></div>${backupStats()}</div>
        <div class="br"><button class="bt p" data-act="set-backup">${icon('cloud')} ${eT('Backup')}</button><button class="bt" data-act="set-restore">${icon('refresh')} ${eT('Restore')}</button></div>
        <div id="bkprog">${backupProgressHtml()}</div>
        <p class="fhint">${eT('Each device keeps its own backup, up to {n} devices. Nothing is backed up by itself.', { n: BACKUP_MAX })}</p>
        <div class="br one"><button class="bt dg" data-act="set-out">${eT('Sign out')}</button></div>`
      : `<div class="prof"><span class="av">${icon('cloud')}</span><div class="t"><b>${eT('Back up with Google Drive')}</b><small>${eT('For now your data is only on this device.')}</small></div></div>
        ${clientId() ? `<button class="bt p block" data-act="set-in" style="margin-top:16px">${eT('Continue with Google')}</button>` : `<p class="fhint">${eT("Google backup isn't enabled for this app yet. Everything still works and is saved on this device")}.</p>`}`)
      + `<div class="gl">${eT('Your name')}</div><div class="inl"><label class="fl"><input id="myname" value="${esc((m || {}).name || '')}" aria-label="${eT('Your name')}" autocomplete="off"></label><button class="bt" data-act="set-savename">${eT('Save')}</button></div>`;
  }
  if (k === 'appearance') {
    return `<div class="gl">${eT('Theme')}</div><div class="seg2 full" role="radiogroup" aria-label="${eT('Theme')}">${Object.entries(THEME_NAMES()).map(([v, l]) => `<button class="${theme() === v ? 'on' : ''}" data-act="set-theme" data-v="${v}" role="radio" aria-checked="${theme() === v}">${esc(l)}</button>`).join('')}</div>
      <p class="fhint">${eT('System follows your phone or computer.')}</p>
      <div class="gl">${eT('Colour')}</div><div class="sws" role="radiogroup" aria-label="${eT('Colour')}">${ACCENTS.map(a => `<button class="${accent() === a ? 'on' : ''}" data-act="set-accent" data-v="${a}" role="radio" aria-checked="${accent() === a}" aria-label="${esc(accentName(a))}"><i class="swatch" data-c="${a}"></i>${icon('check')}</button>`).join('')}</div>
      <div class="gl">${eT('Language')}</div><div class="il">${setLink('set-lang', langInfo()[1], langInfo()[2], 'tag')}</div>${currencies().length > 1 ? `<div class="gl">${eT('Home cards')}</div><div class="il">${setLink('set-cards', cardOrder().join(' · '), T('Which one is on top'), 'wallet')}</div>` : ''}`;
  }
  if (k === 'notifications') {
    const blocked = notifSupported() && Notification.permission === 'denied', lead = leadDays();
    return `<div class="il">${setRow(T('Push notifications'), blocked ? T('Blocked in this browser. Allow it in the site settings.') : pushOn ? T('On for this device') : T('Off on this device'), setTog('set-n-on', pushOn, T('Push notifications')))}</div>
      <div class="callout">${icon('alert')}<span>${eT('Push arrives while SplitBook is open, or installed on the phone. When it is fully closed, an exact-time message needs a server that sends it.')} <a class="link" data-act="set-push-info" role="button" tabindex="0">${eT('What this means')}</a></span></div>
      <div class="cols" style="margin-top:22px"><div><div class="gl">${eT('What you are told about')}</div><div class="il">${NOTE_KINDS().map(([id, t, s]) => setRow(t, s, setTog('set-n-' + id, pushOn && nn[id] !== false, t, !pushOn))).join('')}</div></div>
        <div><div class="gl">${eT('Remind me')}</div><div class="seg2 full">${[[0, T('On the day')], [1, T('1 day before')], [3, T('3 days before')]].map(([n, l]) => `<button class="${lead === n ? 'on' : ''}" data-act="set-n-lead" data-v="${n}">${esc(l)}</button>`).join('')}</div>
          <label class="fl" style="margin-top:14px"><span>${eT('Not before')}</span><input id="n-at" type="time" value="${esc(nn.at || '')}"></label><span class="fhint">${eT('Leave it empty to be told at any time.')}</span>
          <div class="gl">${eT('Try it')}</div><button class="bt i block" data-act="set-n-test" ${pushOn ? '' : 'disabled'}>${icon('bell')} ${eT('Send a test notification')}</button>
          <div class="il" style="margin-top:12px">${setLink('ntab', T('My reminders'), Tn(remList().length, '{n} reminder · recurring or fixed', '{n} reminders · recurring or fixed'), '', 'reminders')}</div></div></div>`;
  }
  return `<div class="cols"><div><div class="gl">${eT('App')}</div><div class="il">${canInstall() ? setLink('set-install', T('Install app'), T('Add SplitBook to your home screen'), 'plus') : ''}${setLink('set-upd-check', T('Check for updates'), T('Looks for a newer version'), 'refresh')}${setLink('set-upd-reset', T('Reset app cache'), T('Reloads the latest files. Your data stays.'), 'repeat')}</div>
      <div class="gl">${eT('Categories')}</div><div class="il">${setLink('set-sortcats', T('Sort uncategorised entries'), T('Name a category for entries marked Other, such as imported statements'), 'tag')}</div>
      <div class="gl">${eT('Prices')}</div><div class="il">${setLink('set-prices', T('Stock price key'), stockKey() ? T('Key saved · follows you through Drive') : T('Key needed'), 'lock')}</div>
      ${personalBook() && currencies().length === 1 ? `<div class="gl">${eT('My money currency')}</div><div class="il">${setLink('set-pcur', curTitle(personalBook().currency), curName(personalBook().currency), 'cash')}</div>` : ''}</div>
    <div><div class="gl">${eT('Backup')}</div><div class="br" style="margin-top:0"><button class="bt s" data-act="set-export">${icon('file')} ${eT('Export')}</button><button class="bt" data-act="set-import">${eT('Import')}</button></div><p class="fhint">${eT('An exported file leaves out the stock price key.')}</p>
      ${hasSample() ? `<div class="br one"><button class="bt" data-act="set-sample-clear">${eT('Remove sample data')}</button></div>` : ''}
      <div class="gl">${eT('Danger zone')}</div><div class="il danger"><button class="ir danger" data-act="set-erase"><span class="tile">${icon('trash')}</span><span class="t"><b>${eT('Erase all data')}</b><small>${eT('Removes everything you saved. You choose whether Google Drive goes too.')}</small></span></button></div></div></div>`;
}
function settingsView() {
  const fold = S.ui.fold === '' ? '' : ['account', 'appearance', 'notifications', 'common'].includes(S.ui.fold) ? S.ui.fold : 'account';
  const nn = S.meta.notif || {}, pushOn = !!(nn.on && notifGranted()), kinds = NOTE_KINDS().filter(([id]) => nn[id] !== false).length, u = S.meta.user;
  const sections = [['account', 'user', T('Account'), S.meta.wasSignedIn ? ((u && (u.name || u.email)) || T('Signed in')) + ' · ' + backupInfo() : T('Local only')],
    ['appearance', 'sun', T('Appearance'), THEME_NAMES()[theme()] + ' · ' + accentName(accent()) + ' · ' + langInfo()[1]],
    ['notifications', 'bell', T('Notifications'), (pushOn ? T('Push on') : T('Push off')) + ' · ' + Tn(kinds, '{n} kind on', '{n} kinds on')],
    ['common', 'gear', T('Common'), T('Updates, prices, backup, erase')]];
  return `${topBar(eT('Settings'))}<main><div class="settings">${sections.map(([k, ico, t, s]) => `<section class="fold ${fold === k ? 'open' : ''}"><button class="fold-h" data-act="set-fold" data-v="${k}" aria-expanded="${fold === k}"><span class="aico">${icon(ico)}</span><span class="grow"><b>${esc(t)}</b><small>${esc(s)}</small></span>${icon('next')}</button>${fold === k ? `<div class="fold-b">${settingsBody(k)}</div>` : ''}</section>`).join('')}
    <section class="fold"><button class="fold-h" data-act="nav" data-v="guide"><span class="aico">${icon('book')}</span><span class="grow"><b>${esc(T('Guide'))}</b><small>${esc(T('Step by step help'))}</small></span>${icon('next')}</button></section>
    <p class="foot"><a href="about.html" target="_blank" rel="noopener">${eT('About SplitBook')}</a><a href="privacy.html" target="_blank" rel="noopener">${eT('Privacy policy')}</a></p></div></main>${navBar('settings')}`;
}
async function settingsAct(x, t, d) {
  const nn = () => S.meta.notif = S.meta.notif || {};
  if (x === 'fold') { S.ui.fold = S.ui.fold === d.v ? '' : d.v; render(); }
  else if (x === 'theme') { setTheme(d.v); render(); }
  else if (x === 'accent') { setAccent(d.v); render(); }
  else if (x === 'cards') cardsSheet();
  else if (x === 'lang') { const c = await pickLanguage(); if (c && c !== LANG) { setLang(c); toast(T('Language changed')); } }
  else if (x === 'pcur') { const c = await pickCurrency(personalBook().currency); if (c && c !== personalBook().currency) { changeCurrency(PERSONAL_ID, c); toast(T('Currency updated')); } }
  else if (x === 'in') await signIn();
  else if (x === 'out') signOut();
  else if (x === 'backup') await backupAction(t);
  else if (x === 'cancel') cancelBackup();
  else if (x === 'restore') await restoreAction(t);
  else if (x === 'install') installSheet(true);
  else if (x === 'prices') pricesSheet(() => render());
  else if (x === 'sortcats') sortUncategorised();
  else if (x === 'upd-check') { const r = await checkForUpdate(); toast(r === 'found' ? T('A new version is ready') : r === 'offline' ? T('You are offline') : T("You're on the latest version")); }
  else if (x === 'upd-reset') { if (await askConfirm({ title: T('Reset app cache?'), message: T('This clears the saved app files and reloads the latest version. Your books and entries are not deleted.'), ok: T('Reset') })) resetAppCache(); }
  else if (x === 'savename') { const m = me(), n = ($('#myname') || {}).value.trim(); if (m && n) { put('people', { ...m, name: n }); toast(T('Saved')); } }
  else if (x === 'sample-clear') { clearSampleData(); toast(T('Sample data removed')); }
  else if (x === 'export') exportBackup();
  else if (x === 'erase') eraseSheet();
  else if (x === 'import') {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json';
    inp.onchange = async () => { try { importBackup(JSON.parse(await inp.files[0].text())); toast(T('Imported & merged')); } catch { toast(T('Not a valid SplitBook backup')); } };
    inp.click();
  }
  else if (x === 'push-info') pushInfoSheet();
  else if (x === 'n-on') { await setNotif(!(nn().on && notifGranted())); render(); }
  else if (x === 'n-lead') { nn().lead = +d.v; persist(); checkAlerts(true); render(); }
  else if (x === 'n-test') showNote({ key: 'test:' + now(), title: T('Notifications are on'), body: T('You will be reminded about bills, dues and payments.') });
  else if (x.startsWith('n-') && ['bills', 'loans', 'invest', 'reminders'].includes(x.slice(2))) { const k = x.slice(2); nn()[k] = nn()[k] === false; persist(); checkAlerts(true); render(); }
}
document.addEventListener('change', e => { if (e.target && e.target.id === 'n-at') { S.meta.notif = { ...(S.meta.notif || {}), at: e.target.value }; persist(); } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.id === 'myname') { e.preventDefault(); const b = $('[data-act=set-savename]'); b && b.click(); } });

/* ---- erase everything ---- */
function eraseSheet() {
  const signed = S.meta.wasSignedIn, o = openSheet('<div id="erase"></div>'), root = $('#erase', o);
  let drive = signed, busy = false;
  const draw = () => {
    root.innerHTML = `<div class="sh-head"><h2>${eT('Erase all data')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <p class="note">${eT('Removes every book, account, entry, receipt and setting. This cannot be undone.')}</p>
      ${signed ? `<div class="pcs" id="escope">${[[true, T('This device and Google Drive')], [false, T('Only this device')]].map(([v, l]) => `<button class="pc ${drive === v ? 'on' : ''}" data-x="scope" data-v="${v}" aria-pressed="${drive === v}">${esc(l)}</button>`).join('')}</div>
        <p class="note" id="ehint">${drive ? eT('The backups of every device in this Google account are deleted too.') : eT('You will be signed out here. The backups in Google Drive stay, and can be restored if you sign in again.')}</p>` : ''}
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
          while (backingUp || rcSyncing) await new Promise(r => setTimeout(r, 100));
          await driveEraseAll();
        } catch (err) { erasing = false; busy = false; return toast(T('Could not erase the Google Drive copy: {e} The data on this device is unchanged.', { e: err.message })); }
      }
      await eraseDevice();
    }
  });
}
async function eraseDevice() {
  erasing = true; revokeToken();
  try { await Promise.race([Promise.all([rcDB.clear(), bigDB.run('readwrite', s => s.clear())]), new Promise(r => setTimeout(r, 3000))]); } catch (e) { console.warn('erase', e); }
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
