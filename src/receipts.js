/* SplitBook – Receipt photos and PDFs: IndexedDB storage and Drive upload. */
'use strict';

/* ───────────────────────── receipts (photos / PDFs) ─────────────────────────
   Files live in IndexedDB on the device (works offline) and are uploaded to the same hidden Drive folder as the data, one file per receipt.
   Entries only carry small metadata, so the main data file stays tiny. */
const rq = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const rcDB = {
  _p: null,
  open() { return this._p || (this._p = new Promise((res, rej) => { try { const r = indexedDB.open('splitbook', 2); r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains('receipts')) db.createObjectStore('receipts', { keyPath: 'id' }).createIndex('up', 'up'); if (!db.objectStoreNames.contains('safety')) db.createObjectStore('safety', { keyPath: 'id' }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } })); },
  async st(mode) { return (await this.open()).transaction('receipts', mode).objectStore('receipts'); },
  async get(id) { return rq((await this.st('readonly')).get(id)); },
  async put(rec) { return rq((await this.st('readwrite')).put(rec)); },
  async del(id) { return rq((await this.st('readwrite')).delete(id)); },
  async clear() { return rq((await this.st('readwrite')).clear()); },
  /* The copy of this device's data kept before a clean restore replaces it. */
  async keep(doc, from) { return rq((await this.open()).transaction('safety', 'readwrite').objectStore('safety').put({ id: 'copy', doc, from, ts: now() })); },
  async kept() { const r = await rq((await this.open()).transaction('safety', 'readonly').objectStore('safety').get('copy')); return r && now() - r.ts < 30 * 864e5 ? r : null; },
  async count() { return rq((await this.st('readonly')).count()); },
  async pending() { return rq((await this.st('readonly')).index('up').getAll(0)); },
  async markAllPending() { for (const r of await rq((await this.st('readonly')).getAll())) if (r.up) await this.put({ ...r, up: 0 }); },
};
/* "Uploaded" is only true for one Drive. syncReceipts checks by name before uploading, so asking again is cheap. */
let rcReset = Promise.resolve();
const resetReceiptUploads = () => (rcReset = rcReset.then(() => rcDB.markAllPending()).catch(e => console.warn('receipts reset', e)));
const RC_MAX = 6, RC_PDF_MAX = 4e6, rcURL = new Map();
async function prepareReceipt(file) {
  const type = file.type || '';
  if (type === 'application/pdf') { if (file.size > RC_PDF_MAX) throw new Error(T('That PDF is over 4 MB')); return { blob: file, name: file.name, type }; }
  if (!type.startsWith('image/')) throw new Error(T('Only photos and PDFs can be attached'));
  try {                                   // shrink phone photos: max 1600px, JPEG — typically 100–250 KB instead of 5 MB
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
    const sc = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * sc)), h = Math.max(1, Math.round(bmp.height * sc));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .72)); if (!blob) throw 0;
    return { blob, name: (file.name || 'receipt').replace(/\.[^.]+$/, '') + '.jpg', type: 'image/jpeg' };
  } catch { if (file.size > RC_PDF_MAX) throw new Error(T('Could not read that image')); return { blob: file, name: file.name, type }; }
}
async function addReceiptFile(file) {
  const p = await prepareReceipt(file), id = uid(), name = p.name || 'Receipt';
  await rcDB.put({ id, blob: p.blob, name, type: p.type, size: p.blob.size, up: 0, ts: now() });
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {}   // ask the browser not to evict them
  return { id, name, type: p.type, size: p.blob.size };
}
async function driveUploadFile(name, blob) {
  const b = 'rb' + uid(), enc = new TextEncoder();
  const head = enc.encode(`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: ['appDataFolder'] })}\r\n--${b}\r\nContent-Type: ${blob.type || 'application/octet-stream'}\r\n\r\n`);
  const r = await gfetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: new Blob([head, blob, enc.encode(`\r\n--${b}--`)]) });
  return (await r.json()).id;
}
async function driveFindByName(name) {
  const r = await gfetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${encodeURIComponent(`name='${name}' and trashed=false`)}&fields=files(id)`);
  return ((await r.json()).files || [])[0] || null;
}
let rcSyncing = false;
async function syncReceipts(onStep) {
  if (rcSyncing || erasing || !S.meta.wasSignedIn || !navigator.onLine) return;
  rcSyncing = true;
  try { await rcReset; const list = await rcDB.pending(); let n = 0; onStep && onStep(0, list.length);
    for (const rec of list) { if (erasing) break; if (!(await driveFindByName('receipt-' + rec.id))) await driveUploadFile('receipt-' + rec.id, rec.blob); rec.up = 1; await rcDB.put(rec); onStep && onStep(++n, list.length); } }
  catch (e) { if (onStep) throw e; console.warn('receipts sync', e); } finally { rcSyncing = false; }
}
async function receiptBlob(meta) {
  try { const rec = await rcDB.get(meta.id); if (rec) return rec.blob; } catch {}
  if (!S.meta.wasSignedIn || !navigator.onLine) return null;
  try {                                    // added on another device → fetch it from Drive once, then keep it
    const f = await driveFindByName('receipt-' + meta.id); if (!f) return null;
    const blob = new Blob([await (await gfetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`)).arrayBuffer()], { type: meta.type });
    await rcDB.put({ id: meta.id, blob, name: meta.name, type: meta.type, size: blob.size, up: 1, ts: now() }); return blob;
  } catch { return null; }
}
async function hydrateReceipts(root = document) {
  for (const el of root.querySelectorAll('[data-rid]')) {
    if (el.dataset.done) continue; el.dataset.done = '1';
    const id = el.dataset.rid, type = el.dataset.rtype || '', blob = await receiptBlob({ id, type, name: 'receipt' });
    if (!el.isConnected) continue;
    if (!blob) { el.classList.add('missing'); el.title = T("Not downloaded yet — connect to the internet"); continue; }
    if (type.startsWith('image/')) { let u = rcURL.get(id); if (!u) rcURL.set(id, u = URL.createObjectURL(blob)); el.style.backgroundImage = `url(${u})`; el.classList.add('img'); }
  }
}
async function viewReceipt(meta) {
  const blob = await receiptBlob(meta), pdf = meta.type === 'application/pdf';
  const L = openLayer(`<div class="rview" role="dialog" aria-modal="true" aria-label="${eT("Receipt")}"><div class="rv-top"><b>${esc(meta.name)}</b><button class="iconbtn" data-x="x" aria-label="${eT("Close")}">${icon('close')}</button></div><div class="rv-body"></div></div>`, 'center rv');
  const body = $('.rv-body', L.el);
  if (!blob) body.innerHTML = `<div class="empty small"><b>${eT("Not downloaded yet")}</b><p>${eT("Connect to the internet and open it again")}.</p></div>`;
  else { let u = rcURL.get(meta.id); if (!u) rcURL.set(meta.id, u = URL.createObjectURL(blob)); body.innerHTML = pdf ? `<a class="btn primary" href="${u}" target="_blank" rel="noopener">${icon('file')} ${eT("Open PDF")}</a>` : `<img src="${u}" alt="Receipt">`; }
  L.el.addEventListener('click', e => { if (e.target.closest('[data-x]') || e.target === L.el) L.close(null); });
}
const rcMark = e => e.receipts && e.receipts.length ? ' · ' + icon('clip') + e.receipts.length : '';
