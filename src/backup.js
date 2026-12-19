/* SplitBook – Backup and restore, one backup for each device in the account's hidden Google Drive folder. */
'use strict';

/* Nothing here runs by itself. Backup replaces this device's own file (splitbook-backup-<device>.json) with what is here now; Restore lists the
   file of every device and, once one is chosen and confirmed, replaces what is on this device with it. A device never overwrites another's
   file, and an account keeps at most BACKUP_MAX devices: a sixth must delete one first. The file the older automatic sync kept
   (splitbook-data.json) is still offered under Restore, so nothing in an existing Drive is lost. */
const BACKUP_MAX = 5, BACKUP_PREFIX = 'splitbook-backup-', DRIVE_FILES = 'https://www.googleapis.com/drive/v3/files', DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
let backingUp = false;

const deviceId = () => { if (!S.meta.deviceId) { S.meta.deviceId = uid().replace(/-/g, '').slice(0, 12); persist(); } return S.meta.deviceId; };
/* "Windows · Chrome": what this device is, so its backup can be told from the others. */
function deviceLabel() {
  const ua = navigator.userAgent || '';
  const os = /iPhone|iPad|iPod/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'Chromebook' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : T('Device');
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return browser ? os + ' · ' + browser : os;
}
const backupWhen = at => new Date(at).toLocaleString(LOC(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
/* The one line about this device's backup that Settings shows. */
const backupInfo = () => S.meta.lastBackup ? T('Backed up {when}', { when: backupWhen(S.meta.lastBackup) }) + (S.meta.lastBackupSize ? ' · ' + bytesText(S.meta.lastBackupSize) : '') + (S.meta.dirty ? ' · ' + T('changes since') : '') : T('Not backed up yet');
/* The state of this device's backup, as a tag and a row of counts. */
const backupTag = () => !S.meta.lastBackup ? '' : S.meta.dirty ? `<span class="itag warn">${eT('Changes to back up')}</span>` : `<span class="itag pos">${eT('Up to date')}</span>`;
const backupStats = () => S.meta.lastBackup ? `<div class="stats"><div><b>${live('entries').length.toLocaleString(LOC())}</b><small>${eT('Entries')}</small></div><div><b>${live('accounts').length.toLocaleString(LOC())}</b><small>${eT('Accounts')}</small></div><div><b>${S.meta.lastBackupSize ? bytesText(S.meta.lastBackupSize) : '—'}</b><small>${eT('Size')}</small></div></div>` : '';
const bytesText = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';

/* ───────────────────────── progress ─────────────────────────
   A backup is prepared first (one package: the data, then every receipt not yet in Drive), then uploaded with a bar, then read back and
   compared. `bk` is what Settings shows while it runs; it is painted into #bkprog without redrawing the page. */
const bk = { on: false, steps: [], cancel: null, done: null, error: '' };
const stepIcon = st => st === 'done' ? `<span class="st ok">${icon('check')}</span>` : st === 'now' ? `<span class="st now"></span>` : `<span class="st"></span>`;
function stepsHtml(steps) {
  return `<div class="steps">${steps.map(x => `<div class="bkstep ${x.state}">${stepIcon(x.state)}<div class="grow"><b>${esc(x.label)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}${x.state === 'now' && x.pct !== undefined ? `<div class="bar" role="progressbar" aria-valuenow="${Math.round(x.pct)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.max(2, x.pct)}%"></i></div>` : ''}</div></div>`).join('')}</div>`;
}
function backupProgressHtml() {
  if (bk.on) return `<div id="bksteps">${stepsHtml(bk.steps)}</div><div class="br one"><button class="bt" data-act="set-cancel">${eT('Cancel')}</button></div>`;
  if (bk.error) return `<p class="fhint neg">${esc(bk.error)}</p>`;
  const d = bk.done;
  if (d && d.at === S.meta.lastBackup && !S.meta.dirty) return `<div class="bkdone"><span class="st ok">${icon('check')}</span><div class="grow"><b>${eT('Backup complete')}</b><small>${esc(Tn(d.entries, '{n} entry', '{n} entries'))} · ${esc(Tn(d.receipts, '{n} receipt', '{n} receipts'))} · ${esc(bytesText(d.size))}</small><small>${d.verified ? eT('Verified: the copy in Drive matches this device.') : eT('Saved to Google Drive.')}</small></div></div>`;
  return '';
}
const paintBackup = () => {                                    // while it runs only the steps change, so the Cancel button under them is never replaced mid-tap
  const el = $('#bkprog'); if (!el) return; const steps = $('#bksteps', el);
  if (bk.on && steps) steps.innerHTML = stepsHtml(bk.steps); else el.innerHTML = backupProgressHtml();
};
const setStep = (steps, i, patch) => { steps.forEach((x, k) => { if (k < i && x.state !== 'done') x.state = 'done'; }); Object.assign(steps[i], { state: 'now' }, patch); };
class Cancelled extends Error { constructor() { super(T('Backup cancelled')); } }

/* A request with upload progress (fetch has none). Resolves to the parsed answer, rejects on a failure or when cancelled. */
function driveXhr(url, method, headers, body, onProgress, hold, retry = true) {
  return ensureToken(false).then(tok => new Promise((resolve, reject) => {
    const x = new XMLHttpRequest(); x.open(method, url);
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.setRequestHeader('Authorization', 'Bearer ' + tok);
    x.upload.onprogress = e => e.lengthComputable && onProgress && onProgress(e.loaded, e.total);
    x.onload = () => {
      if (x.status === 401 && retry) { S.meta.tokenExp = 0; return resolve(driveXhr(url, method, headers, body, onProgress, hold, false)); }
      if (x.status < 200 || x.status >= 300) return reject(Object.assign(new Error(T('Drive error {n}', { n: x.status })), { status: x.status }));
      try { resolve(JSON.parse(x.responseText || '{}')); } catch { resolve({}); }
    };
    x.onerror = () => reject(new Error(T('You are offline')));
    x.onabort = () => reject(new Cancelled());
    if (hold) hold.abort = () => x.abort();
    x.send(body);
  }));
}

/* Every backup in Drive, newest first. `legacy` is the older sync file. */
async function listBackups() {
  const q = encodeURIComponent("name contains 'splitbook' and trashed=false");
  const files = (await (await gfetch(`${DRIVE_FILES}?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime,size,appProperties)&pageSize=100`)).json()).files || [];
  const mine = deviceId();
  return files.filter(f => f.name === FILE_NAME || (f.name.startsWith(BACKUP_PREFIX) && f.name.endsWith('.json'))).map(f => {
    const p = f.appProperties || {}, legacy = f.name === FILE_NAME, id = legacy ? '' : f.name.slice(BACKUP_PREFIX.length, -5), at = +p.at || Date.parse(f.modifiedTime) || 0;
    return { id: f.id, legacy, device: id, mine: !legacy && id === mine, name: legacy ? T('Earlier automatic copy') : p.deviceName || T('Device'), at, entries: p.entries === undefined ? null : +p.entries, size: +f.size || 0 };
  }).sort((a, b) => b.at - a.at);
}
async function driveSave(fileId, fileName, props, body, onProgress, hold) {
  const b = 'sbound' + uid(), meta = JSON.stringify(fileId ? { appProperties: props } : { name: fileName, parents: ['appDataFolder'], mimeType: 'application/json', appProperties: props });
  const multipart = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--`;
  return (await driveXhr(`${DRIVE_UPLOAD}${fileId ? '/' + encodeURIComponent(fileId) : ''}?uploadType=multipart&fields=id`, fileId ? 'PATCH' : 'POST', { 'Content-Type': 'multipart/related; boundary=' + b }, multipart, onProgress, hold)).id;
}
const driveDelete = async id => { try { await gfetch(`${DRIVE_FILES}/${encodeURIComponent(id)}`, { method: 'DELETE' }); } catch (e) { if (e.status !== 404) throw e; } };

/* Saves this device's backup, and the receipts not yet in Drive, in four steps the progress shows. Resolves to { ok } or { error }. */
async function backupNow() {
  if (backingUp || erasing) return { busy: true };
  if (!S.meta.wasSignedIn) return { error: T('Sign in with Google first') };
  if (!navigator.onLine) return { error: T('You are offline') };
  backingUp = true;
  const steps = [{ label: T('Preparing your data') }, { label: T('Uploading to Google Drive') }, { label: T('Receipts') }, { label: T('Checking the copy in Drive') }].map(x => ({ ...x, state: 'wait' }));
  const hold = {}; let stopped = false;
  Object.assign(bk, { on: true, steps, error: '', done: null, cancel: () => { stopped = true; hold.abort && hold.abort(); } }); paintBackup();
  const go = (i, patch) => { if (stopped) throw new Cancelled(); setStep(steps, i, patch); paintBackup(); };
  try {
    go(0, { sub: T('Connecting to Google…') }); await ensureToken(true);
    const all = await listBackups(), mine = all.find(b => b.mine), devices = all.filter(b => !b.legacy);
    if (!mine && devices.length >= BACKUP_MAX) return { error: T('This account already has backups from {n} devices. Delete one under Restore to make room.', { n: BACKUP_MAX }), full: true };
    if (!S.meta.deviceName) {                                  // named once, and made different from every other device's
      const taken = new Set(devices.map(b => b.name)); let name = deviceLabel(), n = 1;
      while (taken.has(name) && !mine) name = deviceLabel() + ' ' + ++n;
      S.meta.deviceName = name;
    }
    const at = now(), seen = rev, entries = live('entries').length, accounts = live('accounts').length;
    const body = JSON.stringify({ format: 'splitbook-backup', v: 1, device: { id: deviceId(), name: S.meta.deviceName }, at, doc: S.doc });     // taken before any await: later edits go in the next backup
    const size = new Blob([body]).size, receipts = await rcDB.count().catch(() => 0);
    go(0, { sub: T('{e} entries · {a} accounts · {r} receipts · {size}', { e: entries, a: accounts, r: receipts, size: bytesText(size) }) });
    go(1, { pct: 0, sub: bytesText(0) + ' / ' + bytesText(size) });
    const id = await driveSave(mine && mine.id, BACKUP_PREFIX + deviceId() + '.json', { device: deviceId(), deviceName: S.meta.deviceName, at: String(at), entries: String(entries) }, body,
      (loaded, total) => { steps[1].pct = 100 * loaded / total; steps[1].sub = bytesText(Math.round(size * loaded / total)) + ' / ' + bytesText(size); paintBackup(); }, hold);
    S.meta.lastBackup = at; S.meta.lastBackupSize = size; S.meta.dirty = rev !== seen; persist();
    go(2, { pct: 0, sub: T('Looking for new receipts…') });
    try { await syncReceipts((done, total) => { if (stopped) throw new Cancelled(); steps[2].pct = total ? 100 * done / total : 100; steps[2].sub = total ? T('{a} of {b}', { a: done, b: total }) : T('Nothing new'); paintBackup(); }); } catch (e) { if (e instanceof Cancelled) throw e; console.warn('receipts', e); }
    go(3, { sub: T('The file is read back and compared') });
    let verified = false;
    try { const meta = await (await gfetch(`${DRIVE_FILES}/${encodeURIComponent(id)}?fields=size`)).json(); verified = +meta.size === size; if (meta.size && !verified) throw new Error(T('The copy in Drive does not match; back up again.')); } catch (e) { if (!/not match/.test(e.message)) console.warn('verify', e); else throw e; }
    steps.forEach(x => { x.state = 'done'; });
    bk.done = { at, entries, receipts, size, verified };
    return { ok: true, at };
  } catch (e) {
    if (e instanceof Cancelled) { bk.error = T('Backup cancelled'); return { error: bk.error, cancelled: true }; }
    console.warn('backup', e); bk.error = e.message || String(e); return { error: bk.error };
  } finally { backingUp = false; bk.on = false; bk.cancel = null; paintBackup(); }
}

/* Replaces what is on this device with a backup. `onStep(stage, loaded, total)` tells how far it is. Resolves to what was here before, for undoing. */
async function restoreBackup(file, merge, onStep = () => {}) {
  const res = await gfetch(`${DRIVE_FILES}/${encodeURIComponent(file.id)}?alt=media`), total = +res.headers.get('content-length') || file.size || 0;
  let text;
  if (res.body && res.body.getReader) {
    const reader = res.body.getReader(), chunks = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onStep('download', got, total); }
    text = new TextDecoder().decode(await new Blob(chunks).arrayBuffer());
  } else text = await res.text();
  onStep('check', 1, 1);
  const raw = JSON.parse(text), doc = raw && raw.format === 'splitbook-backup' ? raw.doc : raw;
  if (!doc || typeof doc !== 'object' || !doc.books || !doc.entries) throw new Error(T('Not a valid SplitBook backup'));
  onStep('apply', 1, 1);
  const before = JSON.parse(JSON.stringify(S.doc));
  if (!merge) { try { await rcDB.keep(before, file.name); } catch (e) { console.warn('safety copy', e); } }   // kept 30 days, so a clean restore can be gone back from
  if (merge) importBackup(doc);                                // keeps this device's data and adds the backup's, the newest edit of each record winning
  else { S.doc = sanitizeDoc(doc); adoptAccounts(S.doc); ensureMe(); unifyMe(); ensurePersonal(); }
  markDirty(); persist(); materializeRecurring(); checkAlerts(); render();
  return before;
}

/* Backup and Restore buttons in Settings. */
async function backupAction(btn) {
  if (backingUp) return;
  btn.disabled = true;
  const r = await backupNow();
  if (r.busy) return;
  render(); toast(r.ok ? T('Backed up ✓') : r.error);
}
const cancelBackup = () => bk.cancel && bk.cancel();
async function restoreAction(btn) {
  if (backingUp) return;
  if (!navigator.onLine) return toast(T('You are offline'));
  btn.disabled = true;
  try { await ensureToken(true); const all = await listBackups(); btn.disabled = false; if (!all.length) return toast(T('No backups found in this Google account')); restoreSheet(all); }
  catch (e) { btn.disabled = false; toast(e.message); }
}
function restoreSheet(all) {
  let list = all, busy = false, chosen = null, kept = null;
  const o = openSheet('<div id="rview"></div>'), root = $('#rview', o);
  const devices = () => list.filter(b => !b.legacy).length, latest = () => list.findIndex(b => !b.legacy);
  const draw = () => {
    if (chosen) {
      root.innerHTML = `<div class="sh-head"><h2>${eT('Restore')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
        <p class="note">${esc(T('Backup from {name}, {when}', { name: chosen.name, when: backupWhen(chosen.at) }))}</p>
        <div class="il"><button class="ir" data-x="mode" data-v="merge"><span class="tile">${icon('refresh')}</span><span class="t"><b>${eT('Merge and restore')} <span class="itag brand">${eT('Safest')}</span></b><small>${eT('Keeps what is on this device and adds what the backup has. Where both changed, the newer edit wins.')}</small></span></button>
        <button class="ir" data-x="mode" data-v="clean"><span class="tile">${icon('cloud')}</span><span class="t"><b>${eT('Clean and restore')}</b><small>${eT('Replaces everything on this device with the backup.')}</small></span></button></div>
        <p class="fhint">${eT('A copy of what is on this device is kept for 30 days when you replace it.')}</p>
        <div class="btns two"><button class="btn" data-x="back">${eT('Back')}</button></div>`;
      return;
    }
    root.innerHTML = `<div class="sh-head"><h2>${eT('Restore')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <p class="note">${eT('Choose a backup to restore.')} ${eT('Devices with a backup: {n} of {max}', { n: devices(), max: BACKUP_MAX })}</p>
      ${list.length ? `<div class="il">${list.map((b, i) => `<div class="ir bk-row"><button class="bk-main" data-x="pick" data-v="${i}"><span class="tile">${icon(b.legacy ? 'cloud' : 'file')}</span><span class="t"><b>${esc(b.name)}${i === latest() ? ` <span class="itag brand">${eT('Latest')}</span>` : ''}${b.mine ? ` <span class="itag">${eT('This device')}</span>` : ''}</b><small>${esc(backupWhen(b.at))}${b.entries !== null ? ' · ' + esc(Tn(b.entries, '{n} entry', '{n} entries')) : ''}${b.size ? ' · ' + esc(bytesText(b.size)) : ''}</small></span></button>
        <button class="bt sq" data-x="del" data-v="${i}" aria-label="${esc(T('Delete'))}: ${esc(b.name)}">${icon('trash')}</button></div>`).join('')}</div>` : `<p class="empty">${eT('No backups found in this Google account')}</p>`}
      ${kept ? `<div class="gl">${eT('On this device')}</div><div class="il"><button class="ir" data-x="safety"><span class="tile">${icon('back')}</span><span class="t"><b>${eT('Go back to the copy from {when}', { when: backupWhen(kept.ts) })}</b><small>${esc(T('Kept before replacing it with the backup from {name}.', { name: kept.from }))}</small></span></button></div>` : ''}`;
  };
  draw();
  rcDB.kept().then(r => { kept = r; if (r && !chosen && !busy) draw(); }).catch(() => {});
  root.addEventListener('click', async e => {
    const t = e.target.closest('[data-x]'); if (!t || busy) return; const x = t.dataset.x, b = list[+t.dataset.v];
    if (x === 'close') return closeSheet();
    if (x === 'pick' && b) { chosen = b; draw(); }
    else if (x === 'back') { chosen = null; draw(); }
    else if (x === 'mode' && chosen) {
      const merge = t.dataset.v === 'merge', b2 = chosen;
      busy = true;
      const label = { download: T('Downloading'), check: T('Checking the file'), apply: T('Applying') }, order = ['download', 'check', 'apply'];
      const show = (stage, loaded, total) => {
        const k = order.indexOf(stage), steps = order.map((s, i) => ({ label: label[s], state: i < k ? 'done' : i === k ? 'now' : 'wait', ...(i === k && s === 'download' && total ? { pct: 100 * loaded / total, sub: bytesText(loaded) + ' / ' + bytesText(total) } : {}) }));
        root.innerHTML = `<div class="sh-head"><h2>${eT('Restore')}</h2></div><p class="note">${esc(T('Backup from {name}, {when}', { name: b2.name, when: backupWhen(b2.at) }))}</p>${stepsHtml(steps)}`;
      };
      show('download', 0, b2.size);
      try { const before = await restoreBackup(b2, merge, show); closeSheet(); toast(T(merge ? 'Merged from {name}' : 'Restored from {name}', { name: b2.name }), () => { S.doc = before; markDirty(); persist(); render(); toast(T('Restore undone')); }); }
      catch (err) { busy = false; toast(err.message); }
    } else if (x === 'safety' && kept) {
      if (!(await askConfirm({ title: T('Go back to this copy?'), message: T('What is on this device now is replaced by the copy from {when}.', { when: backupWhen(kept.ts) }), ok: T('Go back') }))) return;
      const rec = kept, before = JSON.parse(JSON.stringify(S.doc));
      try { await rcDB.keep(before, T('this device')); S.doc = sanitizeDoc(rec.doc); adoptAccounts(S.doc); ensureMe(); unifyMe(); ensurePersonal(); markDirty(); persist(); materializeRecurring(); checkAlerts(); render(); closeSheet(); toast(T('Restored from {name}', { name: rec.from }), () => { S.doc = before; markDirty(); persist(); render(); toast(T('Restore undone')); }); }
      catch (err) { toast(err.message); }
    } else if (x === 'del' && b) {
      if (!(await askConfirm({ title: T('Delete this backup?'), message: T('The backup from {name}, {when}, is removed from Google Drive. That device can back up again later.', { name: b.name, when: backupWhen(b.at) }), ok: T('Delete'), danger: true }))) return;
      busy = true;
      try { await driveDelete(b.id); list = list.filter(x => x !== b); if (b.mine) { S.meta.lastBackup = 0; persist(); } toast(T('Deleted')); }
      catch (err) { toast(err.message); }
      busy = false; draw(); render();
    }
  });
}
