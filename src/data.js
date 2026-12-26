/* SplitBook – State, persistence, merging, record validation, identity and split/balance maths. */
'use strict';

/* ───────────────────────── state & persistence ───────────────────────── */
const emptyDoc = () => ({ v: 1, people: {}, books: {}, accounts: {}, entries: {}, subs: {}, policies: {}, assets: {}, prefs: {}, reminders: {} });
const S = {
  doc: jget('sb.doc', null) || emptyDoc(),
  meta: Object.assign({ lastBackup: 0, deviceId: '', deviceName: '', dirty: false, user: null, clientId: '', token: null, tokenExp: 0, wasSignedIn: false, lang: null }, jget('sb.meta', {})),
  ui: { view: 'home', bookId: null, tab: 'entries', limit: 40 },
};
if (!S.doc.prefs) S.doc.prefs = {}; if (!S.doc.reminders) S.doc.reminders = {};                                   // a file saved before settings were kept with the data
LANG = S.meta.lang || detectLang(); try { document.documentElement.lang = LANG; } catch {}
let storageOk = true;

/* The data is one item in localStorage while it fits. Safari caps that at about 5 MB, which years of entries pass, so data that no longer fits is kept
   in IndexedDB instead, and stays there. 'sb.big' marks it (its value changes on each save, so other open tabs notice). IndexedDB is read after the
   page starts, and until then nothing is saved: an empty document must never be written over the real one. */
const BIG = 'sb.big';
let docBig = false; try { docBig = !!localStorage.getItem(BIG); } catch {}
let docLoading = docBig, bigQueued = false;
const bigDB = {
  _p: null,
  open() { return this._p || (this._p = new Promise((res, rej) => { try { const r = indexedDB.open('splitbook-data', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => { this._p = null; rej(r.error); }; } catch (e) { this._p = null; rej(e); } })); },
  async run(mode, fn) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error); }); },
};
const getBigDoc = () => bigDB.run('readonly', s => s.get('doc'));
function saveBig() {
  if (bigQueued) return; bigQueued = true;                 // several changes in one go are written once
  queueMicrotask(async () => {
    bigQueued = false; if (erasing) return;
    try {
      await bigDB.run('readwrite', s => s.put(S.doc, 'doc'));
      localStorage.setItem(BIG, String(Date.now() + Math.random()));          // if even this fails, the old copy stays where the app will look for it
      localStorage.removeItem('sb.doc');                                      // only now: the copy in IndexedDB is complete and marked
      storageOk = jset('sb.meta', S.meta);
    } catch (e) { console.warn('storage', e); storageOk = false; }
    paintStorageWarning();
  });
}
async function loadDoc() {
  try { const d = await getBigDoc(); if (d) S.doc = d; if (!S.doc.prefs) S.doc.prefs = {}; if (!S.doc.reminders) S.doc.reminders = {}; docLoading = false; }
  catch (e) { console.warn('storage', e); storageOk = false; paintStorageWarning(); }       // stays unsaved, so the stored copy is left as it is
}
function persist() {
  if (erasing || docLoading) return true;
  if (!docBig && jset('sb.doc', S.doc)) { storageOk = jset('sb.meta', S.meta); paintStorageWarning(); return storageOk; }
  docBig = true; jset('sb.meta', S.meta); saveBig(); return true;
}
/* A failed save must never be silent: the banner stays until a save succeeds, and offers a backup of what is in memory. */
function paintStorageWarning() {
  let el = $('#storewarn');
  if (storageOk) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'storewarn'; el.setAttribute('role', 'alert'); document.body.appendChild(el); }
  el.innerHTML = `<span>${icon('alert')}</span><div class="grow"><b>${eT('Couldn’t save on this device')}</b><small>${eT('Storage is full or blocked. Export a backup now, or changes may be lost when you close the app.')}</small></div><button class="btn primary">${eT('Export')}</button>`;
  el.querySelector('button').onclick = exportBackup;
}
/* A backup file leaves out the settings that hold a key (prefs): it is for keeping and sharing, and the key follows you through Drive instead. */
function backupText() { const { prefs, ...rest } = S.doc; return JSON.stringify(rest, null, 2); }
function exportBackup() {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([backupText()], { type: 'application/json' }));
  a.download = 'splitbook-backup-' + isoDay(Date.now()) + '.json'; a.click();
}

/* While a screen is being drawn nothing changes, so the records are filtered and sorted once and reused. */
let memo = null;
function cached(fn) { if (memo) return fn(); memo = { live: {}, books: null, rules: null, moves: null }; try { return fn(); } finally { memo = null; } }
const inLiveBook = e => { const b = S.doc.books[e.bookId]; return !!b && !b.deleted; };   // an entry added elsewhere to a deleted book stays hidden
const liveList = coll => Object.values(S.doc[coll]).filter(x => !x.deleted && (coll !== 'entries' || inLiveBook(x)));
const live = coll => memo ? (memo.live[coll] || (memo.live[coll] = liveList(coll))).slice() : liveList(coll);
const me = () => live('people').find(p => p.isMe);
const person = id => S.doc.people[id];
const pname = id => { const p = person(id); return p ? (p.isMe ? T('You') : p.name) : '?'; };
const newestFirst = (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt;
function bookEntries(bid) {
  if (!memo) return live('entries').filter(e => e.bookId === bid).sort(newestFirst);
  if (!memo.books) { memo.books = new Map(); for (const e of live('entries').sort(newestFirst)) { if (!memo.books.has(e.bookId)) memo.books.set(e.bookId, []); memo.books.get(e.bookId).push(e); } }
  return (memo.books.get(bid) || []).slice();
}

let rev = 0;                                       // bumps on every local change, so a sync knows if something changed while it was uploading
const markDirty = () => { rev++; S.meta.dirty = true; };
function put(coll, obj) {
  obj.updatedAt = now();
  S.doc[coll][obj.id] = obj;
  touched();
}
function del(coll, id) {
  const o = S.doc[coll][id]; if (!o) return null;
  S.doc[coll][id] = { id, deleted: true, updatedAt: now(), bookId: o.bookId }; // tombstone
  touched(); return o;
}
let batching = 0, batchPending = false;
function touched() { if (batching) { batchPending = true; return; } markDirty(); persist(); render(); }
function batchPuts(fn) { batching++; try { fn(); } finally { batching--; if (!batching && batchPending) { batchPending = false; touched(); } } }

/* Merge two docs: per-record last-writer-wins (tombstones included). */
function mergeDocs(local, remote) {
  const out = emptyDoc(); let remoteStale = false, localChanged = false;
  for (const c of COLL) {
    const a = local[c] || {}, b = (remote && remote[c]) || {};
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = a[id], y = b[id];
      if (x && (!y || x.updatedAt > y.updatedAt)) { out[c][id] = x; remoteStale = true; }
      else { out[c][id] = y; if (!x || y.updatedAt > x.updatedAt) localChanged = true; }
    }
  }
  return { doc: out, remoteStale, localChanged };
}

/* ───────────────────────── validating records ─────────────────────────
   Everything that comes from outside the running app (storage, Drive, an imported backup) passes through here.
   Ids end up in HTML attributes and Drive queries, so records with unsafe ids are dropped; other bad fields are repaired. */
const SAFE_ID = /^[\w~.:-]{1,160}$/, RESERVED_IDS = ['__proto__', 'constructor', 'prototype'];
const safeId = id => typeof id === 'string' && SAFE_ID.test(id) && !RESERVED_IDS.includes(id);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const isDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
const cleanStr = (v, max = 500, d = '') => typeof v === 'string' ? v.slice(0, max) : d;
const cleanNum = (v, d = 0) => (typeof v === 'number' || (typeof v === 'string' && v !== '')) && Number.isFinite(+v) ? +v : d;
const dayOf = ms => { const d = new Date(ms); return (isNaN(d) ? new Date(0) : d).toISOString().slice(0, 10); };
const cleanMap = (o, fn) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).filter(([k]) => safeId(k)).map(([k, v]) => [k, fn(v)]));
const ENTRY_TYPES = ['expense', 'income', 'settle', 'transfer'], METHODS = ['equal', 'exact', 'percent', 'shares'], REPEATS = ['weekly', 'monthly', 'yearly'];
const OWE_GROUPS = { lent: ['friends', 'family', 'others'], borrowed: ['friends', 'family', 'loan', 'emi', 'others'] };
/* A fund bought on a schedule, and a bond's terms. Amounts are in minor units. */
function cleanSip(s) {
  if (!isObj(s)) return null;
  const whole = v => Math.max(0, Math.round(cleanNum(v))), amount = whole(s.amount);
  if (!amount || !isDay(s.start)) return null;
  const byType = s.byType === 'pct' ? 'pct' : 'amt';
  return { amount, freq: ['w', 'm', 'q'].includes(s.freq) ? s.freq : 'm', start: s.start, accId: safeId(s.accId) ? s.accId : '', mode: s.mode === 'auto' ? 'auto' : 'match',
    every: Math.min(120, whole(s.every)), byType, by: byType === 'pct' ? Math.min(100, Math.round(Math.max(0, cleanNum(s.by)) * 100) / 100) : whole(s.by), cap: whole(s.cap),
    end: isDay(s.end) ? s.end : '', pausedOn: isDay(s.pausedOn) ? s.pausedOn : '', skip: Array.isArray(s.skip) ? [...new Set(s.skip.filter(isDay))].slice(0, 400) : [],
    since: isDay(s.since) ? s.since : '',
    changes: Array.isArray(s.changes) ? [...new Map(s.changes.filter(c => isObj(c) && isDay(c.from) && c.from > s.start && whole(c.amount) > 0).map(c => [c.from, { from: c.from, amount: whole(c.amount) }])).values()].sort((x, y) => x.from < y.from ? -1 : 1).slice(0, 40) : [] };
}
/* An EPF kept by member ID (see pf.js). */
function cleanPf(p) {
  if (!isObj(p) || p.kind !== 'epf') return null;
  const whole = v => Math.max(0, Math.round(cleanNum(v))), m = isObj(p.monthly) ? p.monthly : {};
  const members = (Array.isArray(p.members) ? p.members : []).filter(isObj).slice(0, 30).map(x => ({ id: cleanStr(x.id, 30, '?'), note: cleanStr(x.note, 60), balance: whole(x.balance) }));
  if (!members.length) return null;
  return { kind: 'epf', members, employee: whole(p.employee), employer: whole(p.employer), asOf: isDay(p.asOf) ? p.asOf : '', monthly: { employee: whole(m.employee), employer: whole(m.employer) },
    history: (Array.isArray(p.history) ? p.history : []).filter(h => isObj(h) && isDay(h.on)).slice(-200).map(h => ({ on: h.on, total: whole(h.total), employee: whole(h.employee), employer: whole(h.employer) })) };
}
function cleanBond(b) {
  if (!isObj(b)) return null;
  const whole = v => Math.max(0, Math.round(cleanNum(v))), count = Math.round(Math.max(0, cleanNum(b.count)) * 10000) / 10000, face = whole(b.face);
  if (!count || !face) return null;
  return { count, face, rate: Math.min(100, Math.round(Math.max(0, cleanNum(b.rate)) * 1000) / 1000), freq: ['y', 'h', 'q', 'm'].includes(b.freq) ? b.freq : 'y', next: isDay(b.next) ? b.next : '',
    maturity: isDay(b.maturity) ? b.maturity : '', kind: ['corporate', 'government', 'gold', 'taxfree', 'other'].includes(b.kind) ? b.kind : 'other', remind: b.remind !== false };
}
/* A person or loan kept among the accounts (see owing.js). */
function cleanOwing(w) {
  if (!isObj(w) || !Object.prototype.hasOwnProperty.call(OWE_GROUPS, w.side)) return undefined;
  const whole = v => Math.max(0, Math.round(cleanNum(v))), p = w.emi;
  const emi = isObj(p) && isDay(p.first) && whole(p.amount) ? { amount: whole(p.amount), months: Math.min(600, Math.max(1, whole(p.months))), first: p.first } : null;
  return { side: w.side, group: OWE_GROUPS[w.side].includes(w.group) ? w.group : 'others', due: isDay(w.due) ? w.due : '', amount: whole(w.amount), before: whole(w.before), note: cleanStr(w.note, 300), ...(emi ? { emi } : {}),
    ...(cleanStr(w.lender, 60) ? { lender: cleanStr(w.lender, 60) } : {}),
    ...(safeId(w.person) ? { person: w.person } : {}),
    ...(whole(w.forgiven) ? { forgiven: whole(w.forgiven) } : {}),
    ...(w.side === 'borrowed' && whole(w.principal) ? { principal: whole(w.principal) } : {}), ...(w.side === 'borrowed' && cleanNum(w.rate) > 0 ? { rate: Math.min(100, Math.round(cleanNum(w.rate) * 100) / 100) } : {}),
    ...(isDay(w.closedOn) ? { closedOn: w.closedOn, ...(cleanStr(w.closeNote, 120) ? { closeNote: cleanStr(w.closeNote, 120) } : {}) } : {}),
    ...(Array.isArray(w.charges) && w.charges.length ? { charges: w.charges.filter(c => isObj(c) && whole(c.amount)).slice(0, 8).map(c => ({ label: cleanStr(c.label, 40), amount: whole(c.amount) })) } : {}) };
}
function cleanRecord(coll, id, r) {
  if (r.deleted) {
    const t = { id, deleted: true, updatedAt: cleanNum(r.updatedAt) };
    if (safeId(r.bookId)) t.bookId = r.bookId;
    if (safeId(r.mergedInto)) t.mergedInto = r.mergedInto;
    return t;
  }
  const o = { ...r, id, updatedAt: cleanNum(r.updatedAt) };
  if (o.createdAt !== undefined) o.createdAt = cleanNum(o.createdAt);
  if (coll === 'prefs') { const value = cleanStr(o.value, 200).trim(); return value ? { id, value, updatedAt: o.updatedAt, createdAt: o.createdAt || 0 } : null; }
  if (coll === 'reminders') {
    const whole = v => Math.max(0, Math.round(cleanNum(v)));
    o.title = cleanStr(o.title, 80, '?'); o.amount = whole(o.amount); if (!/^[A-Z]{3}$/.test(o.currency)) o.currency = 'INR';
    o.accountId = safeId(o.accountId) ? o.accountId : ''; o.kind = o.kind === 'fix' ? 'fix' : 'rec';
    o.every = Math.min(120, Math.max(1, whole(o.every) || 1)); o.unit = ['day', 'week', 'month', 'year'].includes(o.unit) ? o.unit : 'month';
    if (!isDay(o.start)) return null;
    o.ends = ['never', 'date', 'count'].includes(o.ends) ? o.ends : 'never'; o.endDate = isDay(o.endDate) ? o.endDate : ''; o.count = Math.min(999, Math.max(1, whole(o.count) || 1));
    o.time = /^([01]\d|2[0-3]):[0-5]\d$/.test(o.time) ? o.time : '09:00'; o.lead = [0, 1, 3].includes(o.lead) ? o.lead : 1; o.push = o.push !== false;
    o.note = cleanStr(o.note, 300); o.pausedOn = isDay(o.pausedOn) ? o.pausedOn : '';
    o.done = Array.isArray(o.done) ? [...new Set(o.done.filter(isDay))].sort().slice(-400) : [];
    return o;
  }
  if (coll === 'people') { o.name = cleanStr(o.name, 200, '?'); if (o.group !== undefined && !['friends', 'family'].includes(o.group)) delete o.group; for (const k of ['phone', 'phone2', 'email', 'email2']) { const v = cleanStr(o[k], k.startsWith('phone') ? 40 : 120).trim(); if (v) o[k] = v; else delete o[k]; } return o; }
  if (coll === 'books') {
    o.name = cleanStr(o.name, 200, '?'); o.emoji = cleanStr(o.emoji, 16, '📒');
    if (!/^[A-Z]{3}$/.test(o.currency)) o.currency = 'INR';
    o.memberIds = Array.isArray(o.memberIds) ? o.memberIds.filter(safeId) : [];
    return o;
  }
  if (coll === 'accounts') {
    o.name = cleanStr(o.name, 80);
    if (!['bank', 'cash', 'card', 'wallet', 'deposit'].includes(o.type)) o.type = 'bank';
    if (!/^[A-Z]{3}$/.test(o.currency)) o.currency = 'INR';
    o.opening = Math.round(cleanNum(o.opening)); o.openingDate = isDay(o.openingDate) ? o.openingDate : '';
    if (o.rate !== undefined) o.rate = Math.max(0, cleanNum(o.rate));
    if (o.limit !== undefined) o.limit = Math.max(0, Math.round(cleanNum(o.limit)));
    if (o.maturity !== undefined) o.maturity = isDay(o.maturity) ? o.maturity : '';
    if (o.closedOn !== undefined && !isDay(o.closedOn)) delete o.closedOn;
    if (o.kind !== undefined && !['savings', 'salary', 'current', 'nre', 'nro'].includes(o.kind)) delete o.kind;
    if (o.dueDay !== undefined) { const d = Math.round(cleanNum(o.dueDay)); if (d >= 1 && d <= 31) o.dueDay = d; else delete o.dueDay; }
    if (o.closed !== undefined) { if (o.closed) o.closed = true; else delete o.closed; }
    if (o.closeNote !== undefined) { o.closeNote = cleanStr(o.closeNote, 120); if (!o.closeNote) delete o.closeNote; }
    if (o.owing !== undefined) { const w = cleanOwing(o.owing); if (w) o.owing = w; else delete o.owing; }
    if (o.receipts !== undefined) o.receipts = (Array.isArray(o.receipts) ? o.receipts : []).filter(x => isObj(x) && safeId(x.id) && /^(image\/[\w.+-]+|application\/pdf)$/.test(x.type)).slice(0, 6)
      .map(x => ({ id: x.id, name: cleanStr(x.name, 200, 'Proof'), type: x.type, size: cleanNum(x.size) }));
    return o;
  }
  if (coll === 'subs') {
    o.name = cleanStr(o.name, 80, '?'); if (!/^[A-Z]{3}$/.test(o.currency)) o.currency = 'INR';
    o.amount = Math.max(0, Math.round(cleanNum(o.amount))); o.unit = ['week', 'month', 'year'].includes(o.unit) ? o.unit : '';
    o.every = Math.min(120, Math.max(1, Math.round(cleanNum(o.every, 1)))); o.next = isDay(o.next) ? o.next : ''; o.closedOn = isDay(o.closedOn) ? o.closedOn : ''; if (!['entertainment', 'software', 'utilities', 'insurance', 'health', 'other'].includes(o.kind)) delete o.kind;
    o.remind = Math.min(30, Math.max(0, Math.round(cleanNum(o.remind, 3)))); o.accountId = safeId(o.accountId) ? o.accountId : '';
    o.match = cleanStr(o.match, 60); o.note = cleanStr(o.note, 300);
    o.history = (Array.isArray(o.history) ? o.history : []).filter(h => isObj(h) && isDay(h.on)).slice(-100).map(h => ({ type: h.type === 'closed' ? 'closed' : 'reopened', on: h.on, note: cleanStr(h.note, 200) }));
    return o;
  }
  if (coll === 'policies') {
    o.name = cleanStr(o.name, 80, '?'); if (!/^[A-Z]{3}$/.test(o.currency)) o.currency = 'INR';
    if (!['vehicle', 'health', 'life', 'home', 'travel', 'other'].includes(o.type)) o.type = 'other';
    o.insurer = cleanStr(o.insurer, 80); o.number = cleanStr(o.number, 40); o.note = cleanStr(o.note, 300); o.match = cleanStr(o.match, 60); o.closeNote = cleanStr(o.closeNote, 120);
    o.cover = Math.max(0, Math.round(cleanNum(o.cover))); o.amount = Math.max(0, Math.round(cleanNum(o.amount))); o.unit = ['month', 'year'].includes(o.unit) ? o.unit : '';
    o.every = Math.min(120, Math.max(1, Math.round(cleanNum(o.every, 1)))); o.next = isDay(o.next) ? o.next : ''; o.start = isDay(o.start) ? o.start : ''; o.closedOn = isDay(o.closedOn) ? o.closedOn : '';
    o.remind = Math.min(60, Math.max(0, Math.round(cleanNum(o.remind, 15)))); o.accountId = safeId(o.accountId) ? o.accountId : '';
    o.covers = (Array.isArray(o.covers) ? o.covers : []).filter(c => isObj(c) && (c.k === 'asset' || c.k === 'person') && safeId(c.id)).slice(0, 40).map(c => ({ k: c.k, id: c.id }));
    return o;
  }
  if (coll === 'assets') {
    const num = v => Math.max(0, cleanNum(v)), whole = v => Math.round(num(v));
    o.name = cleanStr(o.name, 80, '?'); if (!/^[A-Z]{3}$/.test(o.currency)) o.currency = 'INR';
    if (!['gold', 'stocks', 'mf', 'bonds', 'pf', 'land', 'house', 'vehicle', 'others'].includes(o.group)) o.group = 'others';
    o.qty = Math.round(num(o.qty) * 10000) / 10000; o.karat = [24, 22, 18, 14].includes(o.karat) ? o.karat : 24;
    o.code = (o.group === 'stocks' ? /^[A-Za-z0-9.\-]{1,24}$/ : /^\d{1,12}$/).test(o.code) ? String(o.code) : '';          // a fund number, or a share symbol
    if (o.adj !== undefined) o.adj = Math.round(cleanNum(o.adj) * 10000) / 10000;                  // units added or taken off to match a statement (may be negative)
    o.cost = whole(o.cost); o.value = whole(o.value); o.price = num(o.price); o.priceAt = whole(o.priceAt); o.valueAt = whole(o.valueAt); o.live = o.live === true;
    if (o.loanId !== undefined && !safeId(o.loanId)) delete o.loanId;
    o.boughtOn = isDay(o.boughtOn) ? o.boughtOn : ''; if (o.place !== undefined) { o.place = cleanStr(o.place, 80); if (!o.place) delete o.place; } if (o.reg !== undefined) { o.reg = cleanStr(o.reg, 20); if (!o.reg) delete o.reg; } if (o.insured !== undefined && !isDay(o.insured)) delete o.insured; o.soldOn = isDay(o.soldOn) ? o.soldOn : ''; if (o.closeNote !== undefined) { o.closeNote = cleanStr(o.closeNote, 120); if (!o.closeNote) delete o.closeNote; } o.note = cleanStr(o.note, 300);
    if (o.sip !== undefined) { const s = cleanSip(o.sip); if (s) o.sip = s; else delete o.sip; }
    if (o.bond !== undefined) { const b = cleanBond(o.bond); if (b) o.bond = b; else delete o.bond; }
    if (o.pf !== undefined) { const p = cleanPf(o.pf); if (p && o.group === 'pf') o.pf = p; else delete o.pf; }
    return o;
  }
  if (!safeId(o.bookId)) return null;
  if (!ENTRY_TYPES.includes(o.type)) o.type = 'expense';
  o.amount = Math.round(cleanNum(o.amount));
  for (const k of ['accountId', 'toAccountId']) if (o[k] !== undefined && !safeId(o[k])) delete o[k];
  if (o.type === 'transfer') o.toAmount = Math.round(cleanNum(o.toAmount, o.amount)); else { delete o.toAccountId; delete o.toAmount; }
  if (o.type === 'transfer' && safeId(o.with)) { o.dir = o.dir === 'in' ? 'in' : 'out'; o.purpose = ['backup', 'holding', 'other'].includes(o.purpose) ? o.purpose : 'other'; delete o.toAccountId; if (/^[A-Z]{3}$/.test(o.heldCur) && cleanNum(o.heldAmt) > 0) o.heldAmt = Math.round(cleanNum(o.heldAmt)); else { delete o.heldCur; delete o.heldAmt; } o.toAmount = o.amount; }      // money moved to or from a person: not spending, not a loan
  else { delete o.with; delete o.dir; delete o.purpose; delete o.heldCur; delete o.heldAmt; }
  if (o.sub !== undefined && !(safeId(o.sub) && o.type === 'expense')) delete o.sub;      // the subscription an expense paid
  if (o.pol !== undefined && !(safeId(o.pol) && o.type === 'expense')) delete o.pol;      // the insurance policy an expense paid a premium of
  if (o.asset !== undefined) {                     // the asset an expense paid into, or an income came from
    const w = o.asset, whole = v => Math.max(0, Math.round(cleanNum(v))), value = isObj(w) ? whole(w.value) : 0, qty = isObj(w) ? Math.max(0, cleanNum(w.qty)) : 0, fee = isObj(w) ? whole(w.fee) : 0;
    if (isObj(w) && safeId(w.id) && (o.type === 'expense' || o.type === 'income')) o.asset = { id: w.id, ...(qty ? { qty } : {}), ...(value ? { value } : {}), ...(fee ? { fee } : {}),
      ...(w.est === true ? { est: true } : {}), ...(isDay(w.sip) ? { sip: w.sip } : {}), ...(isDay(w.int) ? { int: w.int } : {}) }; else delete o.asset;
  }
  if (o.owe !== undefined) {                       // the person or loan an income or expense belongs to
    const w = o.owe, value = isObj(w) ? Math.max(0, Math.round(cleanNum(w.value))) : 0;
    if (isObj(w) && safeId(w.id) && (o.type === 'expense' || o.type === 'income')) o.owe = { id: w.id, ...(value ? { value } : {}), ...(w.linked === true ? { linked: true } : {}) }; else delete o.owe;
  }
  if (o.skip !== undefined) o.skip = (Array.isArray(o.skip) ? o.skip : []).filter(safeId);
  o.split = cleanMap(o.split, v => Math.round(cleanNum(v)));
  o.paidBy = safeId(o.paidBy) ? o.paidBy : '';
  if (!isDay(o.date)) o.date = dayOf(cleanNum(o.createdAt));
  o.desc = cleanStr(o.desc); o.note = cleanStr(o.note, 2000); o.cat = cleanStr(o.cat, 16);
  if (o.method !== undefined && !METHODS.includes(o.method)) o.method = 'exact';
  if (o.vals !== undefined) o.vals = cleanMap(o.vals, v => typeof v === 'number' ? v : cleanStr(v, 32));
  if (o.repeat !== undefined && !REPEATS.includes(o.repeat)) delete o.repeat;
  if (o.repeatFrom !== undefined && !isDay(o.repeatFrom)) delete o.repeatFrom;
  if (o.loan !== undefined) { if (isObj(o.loan)) o.loan = { rate: Math.max(0, cleanNum(o.loan.rate)), due: isDay(o.loan.due) ? o.loan.due : '' }; else delete o.loan; }
  for (const k of ['fromRule', 'interestFor']) if (o[k] !== undefined && !safeId(o[k])) delete o[k];
  if (o.receipts !== undefined) o.receipts = (Array.isArray(o.receipts) ? o.receipts : []).filter(x => isObj(x) && safeId(x.id) && /^(image\/[\w.+-]+|application\/pdf)$/.test(x.type))
    .map(x => ({ id: x.id, name: cleanStr(x.name, 200, 'Receipt'), type: x.type, size: cleanNum(x.size) }));
  return o;
}
function sanitizeDoc(d) {
  const out = emptyDoc();
  for (const c of COLL) for (const [id, r] of Object.entries(isObj(d && d[c]) ? d[c] : {})) {
    if (!safeId(id) || !isObj(r)) continue;
    const clean = cleanRecord(c, id, r); if (clean) out[c][id] = clean;
  }
  return out;
}

/* ───────────────────────── one account, one "you" ─────────────────────────
   Every device creates its own isMe record before it ever syncs; fold them into the oldest one. Deterministic (timestamps only move by 1),
   so all devices reach the same result, and the tombstone remembers where the record went so late edits using the old id are re-pointed too. */
function unifyMe() {
  let changed = false;
  const mine = live('people').filter(p => p.isMe).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.id.localeCompare(b.id));
  if (mine.length > 1) {
    const keep = mine[0], named = mine.filter(p => p.name && p.name !== 'Me').sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (keep.name === 'Me' && named) S.doc.people[keep.id] = { ...keep, name: named.name, updatedAt: Math.max(...mine.map(p => p.updatedAt || 0)) + 1 };
    for (const p of mine.slice(1)) S.doc.people[p.id] = { id: p.id, deleted: true, updatedAt: (p.updatedAt || 0) + 1, mergedInto: keep.id };
    changed = true;
  }
  const target = id => { const seen = new Set(); let p = S.doc.people[id]; while (p && p.deleted && p.mergedInto && !seen.has(p.id)) { seen.add(p.id); p = S.doc.people[p.mergedInto]; } return p && !p.deleted ? p.id : id; };
  const moved = new Map(Object.keys(S.doc.people).map(id => [id, target(id)]).filter(([a, b]) => a !== b));
  if (!moved.size) return changed;
  const to = id => moved.get(id) || id, has = o => Object.keys(o || {}).some(k => moved.has(k));
  const fold = o => Object.entries(o).reduce((r, [k, v]) => { const n = to(k); r[n] = n in r ? (typeof v === 'number' ? +r[n] + v : String((toNumber(r[n]) || 0) + (toNumber(v) || 0))) : v; return r; }, {});
  for (const e of liveList('entries')) {
    if (!moved.has(e.paidBy) && !has(e.split) && !has(e.vals)) continue;
    const n = { ...e, paidBy: to(e.paidBy), split: fold(e.split), updatedAt: e.updatedAt + 1 }; if (e.vals) n.vals = fold(e.vals);
    S.doc.entries[e.id] = n; changed = true;
  }
  for (const b of liveList('books')) {
    if (!b.memberIds.some(i => moved.has(i))) continue;
    S.doc.books[b.id] = { ...b, memberIds: [...new Set(b.memberIds.map(to))], updatedAt: b.updatedAt + 1 }; changed = true;
  }
  return changed;
}

/* ───────────────────────── split & balance maths ───────────────────────── */
/* Largest-remainder allocation of `total` minor units by weights. */
function byWeights(total, weights) {
  const ids = Object.keys(weights), sum = ids.reduce((s, i) => s + weights[i], 0);
  if (!ids.length || sum <= 0) return {};
  const raw = ids.map(i => ({ i, v: total * weights[i] / sum }));
  const res = {}; let used = 0;
  raw.forEach(r => { res[r.i] = Math.floor(r.v); used += res[r.i]; });
  raw.sort((a, b) => (b.v - Math.floor(b.v)) - (a.v - Math.floor(a.v)));
  for (let k = 0; k < total - used; k++) res[raw[k % raw.length].i]++;
  return res;
}
function netBalances(bookId) {
  const net = {};
  for (const e of bookEntries(bookId)) {
    if (e.type === 'income') continue;          // income is personal money in, not a debt between people
    net[e.paidBy] = (net[e.paidBy] || 0) + e.amount;
    for (const [p, c] of Object.entries(e.split)) net[p] = (net[p] || 0) - c;
  }
  return net;
}
/* Greedy debt simplification → minimal-ish list of {from,to,amt}. */
function simplify(net) {
  const cr = [], db = [];
  for (const [p, v] of Object.entries(net)) { if (v > 0) cr.push([p, v]); else if (v < 0) db.push([p, -v]); }
  cr.sort((a, b) => b[1] - a[1]); db.sort((a, b) => b[1] - a[1]);
  const out = []; let i = 0, j = 0;
  while (i < cr.length && j < db.length) {
    const m = Math.min(cr[i][1], db[j][1]);
    out.push({ from: db[j][0], to: cr[i][0], amt: m });
    cr[i][1] -= m; db[j][1] -= m;
    if (!cr[i][1]) i++; if (!db[j][1]) j++;
  }
  return out;
}
