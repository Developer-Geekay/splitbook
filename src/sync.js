/* SplitBook – Google sign-in and Drive access. What is kept in Drive is in backup.js. */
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
    const u = await (await gfetch('https://www.googleapis.com/oauth2/v3/userinfo')).json(), who = u.email || u.sub || '';
    S.meta.user = u; if (who) S.meta.owner = who; S.meta.wasSignedIn = true; persist();      // signing in changes nothing in the data: only Backup and Restore touch Drive
    const mp = me(); if (mp && mp.name === 'Me' && S.meta.user.given_name) put('people', { ...mp, name: S.meta.user.given_name });
    toast(T('Signed in as {who}', { who: S.meta.user.email || T('Google user') }));
  } catch (e) { toast(e.message); }
  render();
}
const revokeToken = () => { try { if (S.meta.token && window.google) google.accounts.oauth2.revoke(S.meta.token, () => {}); } catch {} };
function signOut() {
  revokeToken();
  Object.assign(S.meta, { token: null, tokenExp: 0, user: null, wasSignedIn: false });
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
/* Deletes everything the app keeps in Drive's hidden folder: the data file and the receipts. */
async function driveEraseAll() {
  for (let round = 0; round < 100; round++) {
    const files = (await (await gfetch('https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id)&pageSize=100')).json()).files || [];
    if (!files.length) return;
    for (const f of files) { try { await gfetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}`, { method: 'DELETE' }); } catch (e) { if (e.status !== 404) throw e; } }
  }
  throw new Error(T('Drive error {n}', { n: 0 }));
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
