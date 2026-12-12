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
const backupInfo = () => S.meta.lastBackup ? T('Backed up {when}', { when: backupWhen(S.meta.lastBackup) }) + (S.meta.dirty ? ' · ' + T('changes since') : '') : T('Not backed up yet');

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
async function driveSave(fileId, fileName, props, body) {
  const b = 'sbound' + uid(), meta = JSON.stringify(fileId ? { appProperties: props } : { name: fileName, parents: ['appDataFolder'], mimeType: 'application/json', appProperties: props });
  const multipart = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--`;
  const r = await gfetch(`${DRIVE_UPLOAD}${fileId ? '/' + encodeURIComponent(fileId) : ''}?uploadType=multipart&fields=id`, { method: fileId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: multipart });
  return (await r.json()).id;
}
const driveDelete = async id => { try { await gfetch(`${DRIVE_FILES}/${encodeURIComponent(id)}`, { method: 'DELETE' }); } catch (e) { if (e.status !== 404) throw e; } };

/* Saves this device's backup, and the receipts not yet in Drive. Resolves to { ok } or { error }. */
async function backupNow() {
  if (backingUp || erasing) return { busy: true };
  if (!S.meta.wasSignedIn) return { error: T('Sign in with Google first') };
  if (!navigator.onLine) return { error: T('You are offline') };
  backingUp = true;
  try {
    await ensureToken(true);
    const all = await listBackups(), mine = all.find(b => b.mine), devices = all.filter(b => !b.legacy);
    if (!mine && devices.length >= BACKUP_MAX) return { error: T('This account already has backups from {n} devices. Delete one under Restore to make room.', { n: BACKUP_MAX }), full: true };
    if (!S.meta.deviceName) {                                  // named once, and made different from every other device's
      const taken = new Set(devices.map(b => b.name)); let name = deviceLabel(), n = 1;
      while (taken.has(name) && !mine) name = deviceLabel() + ' ' + ++n;
      S.meta.deviceName = name;
    }
    const at = now(), seen = rev, entries = live('entries').length;
    const body = JSON.stringify({ format: 'splitbook-backup', v: 1, device: { id: deviceId(), name: S.meta.deviceName }, at, doc: S.doc });     // taken before any await: later edits go in the next backup
    await driveSave(mine && mine.id, BACKUP_PREFIX + deviceId() + '.json', { device: deviceId(), deviceName: S.meta.deviceName, at: String(at), entries: String(entries) }, body);
    S.meta.lastBackup = at; S.meta.dirty = rev !== seen; persist();
    try { await syncReceipts(); } catch (e) { console.warn('receipts', e); }
    return { ok: true, at };
  } catch (e) { console.warn('backup', e); return { error: e.message || String(e) }; }
  finally { backingUp = false; }
}

/* Replaces what is on this device with a backup. Resolves to what was here before, for undoing. */
async function restoreBackup(file, merge) {
  const raw = await (await gfetch(`${DRIVE_FILES}/${encodeURIComponent(file.id)}?alt=media`)).json();
  const doc = raw && raw.format === 'splitbook-backup' ? raw.doc : raw;
  if (!doc || typeof doc !== 'object' || !doc.books || !doc.entries) throw new Error(T('Not a valid SplitBook backup'));
  const before = JSON.parse(JSON.stringify(S.doc));
  if (merge) importBackup(doc);                                // keeps this device's data and adds the backup's, the newest edit of each record winning
  else { S.doc = sanitizeDoc(doc); adoptAccounts(S.doc); ensureMe(); unifyMe(); ensurePersonal(); }
  markDirty(); persist(); materializeRecurring(); checkAlerts(); render();
  return before;
}

/* Backup and Restore buttons in Settings. */
async function backupAction(btn) {
  if (backingUp) return;
  const label = btn.innerHTML; btn.disabled = true; btn.textContent = T('Backing up…');
  const r = await backupNow();
  if (r.busy) return;
  render(); toast(r.ok ? T('Backed up ✓') : r.error);
  if (!r.ok && !r.full) { /* the message says what to do */ }
  return label;
}
async function restoreAction(btn) {
  if (backingUp) return;
  if (!navigator.onLine) return toast(T('You are offline'));
  btn.disabled = true;
  try { await ensureToken(true); const all = await listBackups(); btn.disabled = false; if (!all.length) return toast(T('No backups found in this Google account')); restoreSheet(all); }
  catch (e) { btn.disabled = false; toast(e.message); }
}
function restoreSheet(all) {
  let list = all, busy = false, chosen = null;
  const o = openSheet('<div id="rview"></div>'), root = $('#rview', o);
  const devices = () => list.filter(b => !b.legacy).length;
  const draw = () => {
    if (chosen) {
      root.innerHTML = `<div class="sh-head"><h2>${eT('Restore')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
        <p class="note">${esc(T('Backup from {name}, {when}', { name: chosen.name, when: backupWhen(chosen.at) }))}</p>
        <div class="il"><button class="ir" data-x="mode" data-v="merge"><span class="t"><b>${eT('Merge and restore')}</b><small>${eT('Keeps what is on this device and adds what the backup has. Where both changed, the newer edit wins.')}</small></span></button>
        <button class="ir" data-x="mode" data-v="clean"><span class="t"><b>${eT('Clean and restore')}</b><small>${eT('Replaces everything on this device with the backup.')}</small></span></button></div>
        <div class="btns two"><button class="btn" data-x="back">${eT('Back')}</button></div>`;
      return;
    }
    root.innerHTML = `<div class="sh-head"><h2>${eT('Restore')}</h2><button class="iconbtn" data-x="close" aria-label="${eT('Close')}">${icon('close')}</button></div>
      <p class="note">${eT('Choose a backup to restore.')} ${eT('Devices with a backup: {n} of {max}', { n: devices(), max: BACKUP_MAX })}</p>
      ${list.length ? `<div class="il">${list.map((b, i) => `<div class="ir bk-row"><button class="bk-main" data-x="pick" data-v="${i}"><span class="tile">${icon(b.legacy ? 'cloud' : 'file')}</span><span class="t"><b>${esc(b.name)}${b.mine ? ` <span class="itag">${eT('This device')}</span>` : ''}</b><small>${esc(backupWhen(b.at))}${b.entries !== null ? ' · ' + esc(Tn(b.entries, '{n} entry', '{n} entries')) : ''}</small></span></button>
        <button class="bt sq" data-x="del" data-v="${i}" aria-label="${esc(T('Delete'))}: ${esc(b.name)}">${icon('trash')}</button></div>`).join('')}</div>` : `<p class="empty">${eT('No backups found in this Google account')}</p>`}`;
  };
  draw();
  root.addEventListener('click', async e => {
    const t = e.target.closest('[data-x]'); if (!t || busy) return; const x = t.dataset.x, b = list[+t.dataset.v];
    if (x === 'close') return closeSheet();
    if (x === 'pick' && b) { chosen = b; draw(); }
    else if (x === 'back') { chosen = null; draw(); }
    else if (x === 'mode' && chosen) {
      const merge = t.dataset.v === 'merge', b2 = chosen;
      busy = true;
      try { const before = await restoreBackup(b2, merge); closeSheet(); toast(T(merge ? 'Merged from {name}' : 'Restored from {name}', { name: b2.name }), () => { S.doc = before; markDirty(); persist(); render(); toast(T('Restore undone')); }); }
      catch (err) { busy = false; toast(err.message); }
    } else if (x === 'del' && b) {
      if (!(await askConfirm({ title: T('Delete this backup?'), message: T('The backup from {name}, {when}, is removed from Google Drive. That device can back up again later.', { name: b.name, when: backupWhen(b.at) }), ok: T('Delete'), danger: true }))) return;
      busy = true;
      try { await driveDelete(b.id); list = list.filter(x => x !== b); if (b.mine) { S.meta.lastBackup = 0; persist(); } toast(T('Deleted')); }
      catch (err) { toast(err.message); }
      busy = false; draw(); render();
    }
  });
}
