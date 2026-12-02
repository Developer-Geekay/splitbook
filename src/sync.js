/* SplitBook – Google sign-in, Drive access and the sync engine. */
'use strict';

/* ───────────────────────── Google auth + Drive ───────────────────────── */
const clientId = () => S.meta.clientId || (window.SPLITBOOK_CONFIG && window.SPLITBOOK_CONFIG.GOOGLE_CLIENT_ID) || '';
let gsiPromise = null, tokenClient = null, tokenReq = null, silentFailed = false;
const SILENT_WAIT = 20e3, PROMPT_WAIT = 300e3;     // how long to wait for Google before giving up on a request
const loadGsi = () => gsiPromise || (gsiPromise = new Promise((res, rej) => {
  if (window.google && google.accounts && google.accounts.oauth2) return res();
  const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
  s.onload = res; s.onerror = () => { gsiPromise = null; rej(new Error(T('Could not load Google sign-in (offline?)'))); };
  document.head.appendChild(s);
}));
function haveToken() { return S.meta.token && S.meta.tokenExp - 60000 > now(); }

/* One token request at a time, shared by every caller. A silent (no user tap) request that Google refuses is not repeated:
   the browser blocks its popup, so the app waits for the user to tap the status pill instead. */
function requestToken(interactive) {
  const cid = clientId();
  if (!cid) return Promise.reject(new Error(T('Google sign-in is not enabled for this app.')));
  if (tokenReq) { if (interactive && !tokenReq.interactive) { tokenReq.interactive = true; tokenReq.start(); } return tokenReq.promise; }
  if (!interactive && silentFailed) return Promise.reject(new Error(T('Sign-in expired — tap to reconnect')));
  const req = { interactive, turn: 0 };
  req.promise = new Promise((ok, fail) => {
    let timer;
    const done = (fn, v) => { if (tokenReq !== req) return; clearTimeout(timer); tokenReq = null; fn(v); };
    req.ok = r => {
      if (r.error) return req.fail(new Error(r.error_description || r.error));
      silentFailed = false; S.meta.token = r.access_token; S.meta.tokenExp = now() + (r.expires_in || 3600) * 1000; persist(); done(ok, r.access_token);
    };
    req.fail = e => { if (!req.interactive) silentFailed = true; done(fail, e); };
    req.start = async () => {
      clearTimeout(timer); timer = setTimeout(() => req.fail(new Error(T('Google sign-in timed out'))), req.interactive ? PROMPT_WAIT : SILENT_WAIT);
      const turn = ++req.turn;
      try {
        await loadGsi(); if (tokenReq !== req || turn !== req.turn) return;     // a later start() took over: one popup only
        if (!tokenClient) tokenClient = google.accounts.oauth2.initTokenClient({
          client_id: cid, scope: SCOPE, callback: r => tokenReq && tokenReq.ok(r),
          error_callback: e => tokenReq && tokenReq.fail(new Error(e.type || 'auth error')),
        });
        const who = S.meta.owner || (S.meta.user && S.meta.user.email) || '';      // naming the account lets Google answer at once, with no chooser, so the silent refresh is over in a blink
        tokenClient.requestAccessToken({ prompt: req.interactive && !S.meta.wasSignedIn ? 'consent' : '', ...(S.meta.wasSignedIn && who.includes('@') ? { hint: who } : {}) });
      } catch (e) { done(fail, e); }                       // offline, script blocked: not a refusal, so try again later
    };
  });
  tokenReq = req; req.start(); return req.promise;
}
async function ensureToken(interactive) { return haveToken() ? S.meta.token : requestToken(interactive); }

async function signIn() {
  try {
    await requestToken(true);
    const u = await (await gfetch('https://www.googleapis.com/oauth2/v3/userinfo')).json();
    const who = u.email || u.sub || '', hasData = live('entries').length || live('books').some(b => !b.personal) || live('accounts').some(a => a.opening);
    if (S.meta.owner && who && who !== S.meta.owner && hasData) {       // a different account: never copy data into it unasked
      const yes = await askConfirm({ title: T('Add this device’s data to {who}?', { who }), ok: T('Add and sign in'),
        message: T('The books and entries here were last synced with {old}. If you continue, they are also copied into {who}’s Google Drive.', { old: S.meta.owner, who }) });
      if (!yes) { revokeToken(); Object.assign(S.meta, { token: null, tokenExp: 0 }); persist(); toast(T('Sign-in cancelled. Nothing was uploaded.')); render(); return; }
    }
    S.meta.user = u; if (who) S.meta.owner = who; S.meta.wasSignedIn = true; persist();     // only now may background sync run
    const mp = me(); if (mp && mp.name === 'Me' && S.meta.user.given_name) put('people', { ...mp, name: S.meta.user.given_name });
    toast(T('Signed in as {who}', { who: S.meta.user.email || T('Google user') }));
    await sync(true);
  } catch (e) { toast(e.message); }
  render();
}
const revokeToken = () => { try { if (S.meta.token && window.google) google.accounts.oauth2.revoke(S.meta.token, () => {}); } catch {} };
function signOut() {
  revokeToken();
  Object.assign(S.meta, { token: null, tokenExp: 0, user: null, fileId: null, remoteVer: null, wasSignedIn: false, lastSync: 0 });
  silentFailed = false; resetReceiptUploads();              // the next account's Drive has none of the receipts yet
  persist(); render(); toast(T('Signed out. Data stays on this device.'));
}

async function gfetch(url, opts = {}, retry = true) {
  const tok = await ensureToken(false);
  const res = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + tok } });
  if (res.status === 401 && retry) { S.meta.tokenExp = 0; return gfetch(url, opts, false); }
  if (!res.ok) throw Object.assign(new Error(T('Drive error {n}', { n: res.status })), { status: res.status });
  return res;
}
async function driveFind() {
  const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
  const r = await gfetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc`);
  const f = (await r.json()).files || [];
  return f[0] || null;
}
async function driveRead(id) { return (await (await gfetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`)).json()); }
/* Drive bumps `version` on every change: a tiny request that tells whether the data file needs downloading at all. */
async function driveVersion(id) {
  try { return (await (await gfetch(`https://www.googleapis.com/drive/v3/files/${id}?fields=version`)).json()).version || null; }
  catch (e) { if (e.status === 404) return null; throw e; }
}
async function driveWrite(id, doc) {
  const body = JSON.stringify(doc);                          // taken before any await: later edits go in the next upload
  if (id) {
    const r = await gfetch(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media&fields=id,version`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
    return { id, version: (await r.json()).version || null };
  }
  const b = 'sbound' + uid();
  const multipart = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' })}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--`;
  const r = await gfetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,version', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: multipart });
  const f = await r.json();
  return { id: f.id, version: f.version || null };
}

/* Deletes everything the app keeps in Drive's hidden folder: the data file and the receipts. */
async function driveEraseAll() {
  for (let round = 0; round < 100; round++) {
    const files = (await (await gfetch('https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id)&pageSize=100')).json()).files || [];
    if (!files.length) return;
    for (const f of files) { try { await gfetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}`, { method: 'DELETE' }); } catch (e) { if (e.status !== 404) throw e; } }
  }
  throw new Error(T('Drive error {n}', { n: 0 }));
}

/* ───────────────────────── sync engine ───────────────────────── */
let syncing = false, lastRun = 0;
/* Automatic sync runs only while the dashboard is on screen with nothing open over it, at most every 30 seconds: never
   while something is being entered or changed. Everything else is by hand (Settings → Sync now, or pull to refresh). */
const AUTO_SYNC = 30e3;
const calm = () => !document.hidden && S.ui.view === 'home' && !needsSetup() && !$('.overlay') && !$('.layer');
/* An expired Google token can only be renewed through a brief hidden popup, which flickers. So the automatic run renews it only when
   there is something to upload; otherwise it waits until the token is still good, or you pull to refresh / tap Sync now. */
const needsToken = () => haveToken() || S.meta.dirty;
function autoSync() { return S.meta.wasSignedIn && !syncing && now() - lastRun >= AUTO_SYNC && calm() && needsToken() ? sync(false) : Promise.resolve(); }
async function sync(interactive) {
  if (syncing || erasing || !S.meta.wasSignedIn || !navigator.onLine) return;
  if (!interactive && !haveToken() && (!S.meta.token || silentFailed)) return paintStatus();
  syncing = true; lastRun = now(); S.sync = { state: 'busy', error: '' }; paintStatus();
  try {
    if (interactive && !haveToken()) await requestToken(true);
    let f = S.meta.fileId ? { id: S.meta.fileId } : await driveFind();
    let ver = f ? await driveVersion(f.id) : null, changed = false, before = null;
    if (!(f && ver && ver === S.meta.remoteVer && !S.meta.dirty)) {      // otherwise nothing changed on either side
      let remote = null;
      if (f) {
        try { remote = await driveRead(f.id); }
        catch (e) { if (e.status !== 404) throw e; S.meta.fileId = null; f = await driveFind(); ver = f ? await driveVersion(f.id) : null; remote = f ? await driveRead(f.id) : null; }
      }
      if (!f) await resetReceiptUploads();                               // a brand-new data file: its Drive may lack the receipts too
      if (remote) remote = sanitizeDoc(remote);
      // Brand-new device: adopt remote wholesale instead of merging a pristine local doc.
      const pristine = !live('books').filter(b => !b.personal).length && !live('entries').length && !live('accounts').some(a => !a.auto || a.opening) && !live('subs').length && !live('assets').length;
      if (remote && pristine) {
        for (const p of live('people')) if (p.isMe && !remote.people[p.id]) delete S.doc.people[p.id];
        for (const a of live('accounts')) if (!remote.accounts[a.id]) delete S.doc.accounts[a.id];
      }
      before = S.meta.lastSync && !pristine ? new Set(Object.keys(S.doc.entries)) : null;
      const adopted = [adoptAccounts(S.doc), adoptAccounts(remote)].some(Boolean);   // each side's amounts keep their own currency
      const m = mergeDocs(S.doc, remote);
      S.doc = m.doc;
      ensureMe(); const unified = unifyMe(); ensurePersonal();
      if (unified || adopted) markDirty();
      changed = m.localChanged || unified || adopted;
      if (!remote || m.remoteStale || S.meta.dirty) {
        const at = rev, w = await driveWrite(f && f.id, S.doc);
        f = { id: w.id }; ver = w.version; S.meta.dirty = rev !== at;
      }
    }
    S.meta.fileId = f.id; S.meta.remoteVer = ver; S.meta.lastSync = now();
    S.sync = { state: 'idle', error: '' };
    persist(); if (changed) render(); else paintStatus();                // redraw only when something on screen can differ
    materializeRecurring(); syncReceipts(); activityAlerts(before); checkAlerts();
  } catch (e) {
    S.sync = { state: 'err', error: e.message }; console.warn('sync', e); paintStatus();
  } finally { syncing = false; }
}
function ensureMe() {
  if (me()) return;
  const name = (S.meta.user && S.meta.user.given_name) || (S.meta.user && S.meta.user.name) || 'Me';
  const p = { id: uid(), name, isMe: true, createdAt: now() };
  S.doc.people[p.id] = { ...p, updatedAt: now() }; markDirty(); persist();
}
/* "My money": a built-in single-person book for income & expenses. Fixed id → every device converges on the same one. */
const PERSONAL_ID = 'my-money';
const personalBook = () => { const b = S.doc.books[PERSONAL_ID]; return b && !b.deleted ? b : null; };
function ensurePersonal() {
  const m = me(); if (!m) return;
  const b = S.doc.books[PERSONAL_ID];
  if (!b) { S.doc.books[PERSONAL_ID] = { id: PERSONAL_ID, name: 'My money', emoji: '👛', currency: localeCurrency(), memberIds: [m.id], personal: true, createdAt: 1, updatedAt: 1 }; persist(); }
  else if (!b.deleted && b.memberIds[0] !== m.id) b.memberIds = [m.id];     // follow this device's "me"
  ensureAccounts();
}
/* Income and spending of one month. "My money" is counted in one currency; transfers are neither. */
function monthStats(bookId, ym, cur = bookId === PERSONAL_ID ? viewCurrency() : null) {
  let inc = 0, exp = 0;
  for (const e of bookEntries(bookId)) { if (!e.date.startsWith(ym) || (cur && entryCur(e) !== cur)) continue; if (e.type === 'income') inc += e.amount; else if (e.type === 'expense') exp += e.amount; }
  return { inc, exp, net: inc - exp };
}
function statusInfo() {
  if (!S.meta.wasSignedIn) return { cls: '', text: T('Local only') };
  if (!navigator.onLine) return { cls: 'pending', text: T(S.meta.dirty ? 'Offline · changes queued' : T("Offline")) };
  if (S.sync.state === 'busy') return { cls: 'busy', text: T('Syncing…') };
  if (silentFailed && !haveToken()) return { cls: 'err', text: T('Reconnect') };
  if (S.sync.state === 'err') return { cls: 'err', text: T('Sync failed') };
  if (S.meta.dirty) return { cls: 'pending', text: T('Pending') };
  return { cls: 'ok', text: T('Synced') };
}
/* Nothing is shown while sync works. Only when it needs you does the dashboard say so: without this, an expired sign-in
   would stop the backup without a word. */
function syncNote() {
  if (!S.meta.wasSignedIn || !navigator.onLine) return '';
  const expired = silentFailed && !haveToken();
  if (!expired && S.sync.state !== 'err') return '';
  return `<button class="banner" data-act="sync-now"><span>${icon('alert')}</span><span><b>${expired ? eT('Reconnect to Google') : eT('Sync failed')}</b><small>${eT('Your latest changes are not backed up yet.')}</small></span><i class="go">${eT('Sync now')}</i></button>`;
}
function paintStatus() { const el = $('#syncnote'); if (el) el.innerHTML = syncNote(); }
