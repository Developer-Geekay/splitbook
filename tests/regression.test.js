// Data-safety regressions: amount parsing, untrusted records, identity merge, recurring edits, sync, sign-in, storage and caching.
const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { start } = require('./serve');
const { makeDrive, newDevice, signIn, more, pick } = require('./harness');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ✓', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);
const wait = ms => new Promise(r => setTimeout(r, ms));

// helpers that run inside the page
const mine = (id, extra) => ({ id, bookId: 'my-money', type: 'expense', desc: id, amount: 100, date: '2026-01-10', split: {}, method: 'equal', cat: '🧾', note: '', ...extra });
const addMine = (p, id, extra) => p.evaluate(e => put('entries', { paidBy: me().id, createdAt: now(), ...e }), mine(id, extra));
const addBook = p => p.evaluate(() => {
  put('people', { id: 'r', name: 'Ravi', createdAt: 1 });
  put('books', { id: 'bk', name: 'Trip', emoji: '🏖️', currency: 'INR', memberIds: [me().id, 'r'], createdAt: 1 }); go('book/bk');
});

(async () => {
  const srv = await start(), base = 'http://localhost:' + srv.address().port, URL = base + '/index.html';
  const b = await chromium.launch(), devs = [];
  const dev = async (drive = makeDrive(), o = {}) => { const d = await newDevice(b, URL, drive, o); devs.push(d); return d; };

  console.log('Test server');
  eq((await fetch(base + '/')).status, 200, '"/" serves the app on every OS');
  eq(await Promise.all(['/.gitignore', '/sample_data/generated/splitbook-hdfc.json', '/Sample_Data/x'].map(async u => (await fetch(base + u)).status)), [404, 404, 404], 'but never hidden files or local bank data');

  console.log('Amounts');
  let { p } = await dev();
  const parsed = list => p.evaluate(l => l.map(s => parseMoney(s, 'INR') / 100), list);
  eq(await parsed(['1000', '1,000', '1,250.50', '1,25,000', '12,5', '12.50', '₹ 1 000', 'Rs.100', '1.250,50', '0,125', '.5', '']),
    [1000, 1000, 1250.5, 125000, 12.5, 12.5, 1000, 100, 1250.5, 0.13, 0.5, 0], 'grouping and decimal marks are told apart');
  eq(await p.evaluate(() => [parseMoney('1,250', 'JPY'), parseMoney('1.250', 'KWD')]), [1250, 1250], 'zero- and three-decimal currencies');
  const de = (await dev(makeDrive(), { locale: 'de-DE' })).p;
  eq(await de.evaluate(() => ['1.000', '1.000,50', '12,5'].map(s => parseMoney(s, 'EUR') / 100)), [1000, 1000.5, 12.5], 'a comma-decimal locale reads dots as grouping');
  eq(await de.evaluate(() => [['EUR', 123456], ['KWD', 1250], ['JPY', 5000]].map(([c, v]) => parseMoney(toInput(v, c), c))), [123456, 1250, 5000], 'a stored amount survives a round trip through the input box');

  const shown = q => q.evaluate(() => [['INR', 123456789], ['SAR', 4567890], ['USD', 1234567], ['EUR', -50], ['KWD', 1234567], ['JPY', 1234567]].map(([c, v]) => fmt(v, c)).join(' | ') + ' | ' + fullDate('2026-11-28'));
  const seen = []; for (const locale of ['en-IN', 'en-US', 'de-DE', 'ar-SA', 'fr-FR']) seen.push(await shown((await dev(makeDrive(), { locale })).p));
  eq([...new Set(seen)], ['₹12,34,567.89 | SAR\u00a045,678.90 | $12,345.67 | -€0.50 | KWD\u00a01,234.567 | ¥1,234,567 | 28 Nov 2026'], 'amounts and dates look the same whatever the device’s language');

  console.log('Negative splits');
  ({ p } = await dev()); await addBook(p);
  await p.click('.fab'); await p.fill('#ea', '100'); await p.fill('#ed', 'x'); await (await more(p), p).click('[data-x=custom]');
  for (const [method, values] of [['exact', ['150', '-50']], ['percent', ['150', '-50']], ['shares', ['3', '-1']]]) {
    await p.click(`[data-x=method][data-v=${method}]`);
    const inputs = await p.$$('input.val'); await inputs[0].fill(values[0]); await inputs[1].fill(values[1]); await p.click('#savebtn');
    ok(/negative/i.test(await p.innerText('#hint')) && await p.evaluate(() => live('entries').length === 0), `${method}: a negative value is refused`);
  }

  console.log('Untrusted records');
  ({ p } = await dev());
  const evil = '"><img src=x onerror="window.__xss=1">';
  await p.evaluate(evil => {
    const good = { id: 'ok', name: 'Imported', emoji: evil, currency: evil, memberIds: [me().id, evil], updatedAt: 5 };
    importBackup({ people: { [evil]: { id: evil, name: 'p', updatedAt: 1 } }, books: { [evil]: { id: evil, name: 'bad', updatedAt: 1 }, ok: good },
      entries: { e1: { id: evil, bookId: 'ok', type: 'expense', desc: evil, amount: 'lots', date: evil, cat: evil, paidBy: evil, split: { [evil]: 1 }, receipts: [{ id: evil, type: 'text/html' }], updatedAt: Date.now() } } });
    go('book/ok');
  }, evil);
  await p.waitForTimeout(200);
  eq(await p.evaluate(() => [!!window.__xss, Object.keys(S.doc.books).sort(), S.doc.entries.e1.id, S.doc.entries.e1.amount, S.doc.books.ok.currency, S.doc.books.ok.memberIds.length]),
    [false, ['my-money', 'ok'], 'e1', 0, 'INR', 1], 'unsafe ids are dropped, bad fields repaired, nothing runs');
  eq(await p.evaluate(() => { const c = sanitizeDoc({ entries: { z: { bookId: 'ok', createdAt: 1e20, date: 7, amount: { toString: 1 }, split: { a: { valueOf: 1 } } } } }).entries.z; return [c.date, c.amount, c.split.a]; }),
    ['1970-01-01', 0, 0], 'nonsense dates and numbers are repaired without throwing');
  await p.evaluate(evil => { const d = JSON.parse(localStorage.getItem('sb.doc')); d.books[evil] = { id: evil, name: 'x', memberIds: [], updatedAt: 1 }; localStorage.setItem('sb.doc', JSON.stringify(d)); }, evil);
  await p.reload(); await p.waitForTimeout(200);
  eq(await p.evaluate(() => [!!window.__xss, Object.keys(S.doc.books).length]), [false, 2], 'poisoned storage is cleaned on start-up');

  console.log('One "You" across devices');
  let drive = makeDrive(); const A = await dev(drive), B = await dev(drive);
  await addMine(A.p, 'a1'); await addMine(B.p, 'b1');
  await B.p.evaluate(() => { put('books', { id: 'bb', name: 'B book', currency: 'INR', memberIds: [me().id], createdAt: 1 }); put('entries', { id: 'bbe', bookId: 'bb', type: 'expense', desc: 'x', amount: 100, paidBy: me().id, split: { [me().id]: 100 }, date: '2026-01-10', createdAt: 1 }); });
  const oldB = await B.p.evaluate(() => me().id);
  await signIn(A.p); await signIn(B.p); await A.p.evaluate(() => sync(true));
  const view = d => d.p.evaluate(() => { const m = me().id; return { mine: live('people').filter(x => x.isMe).map(x => x.id), refs: [...new Set(live('entries').map(e => e.paidBy))], member: S.doc.books.bb.memberIds, split: Object.keys(S.doc.entries.bbe.split), personal: S.doc.books['my-money'].memberIds[0] === m }; });
  const va = await view(A), vb = await view(B), keep = va.mine[0];
  eq([va.mine.length, vb.mine.length, vb.mine[0] === keep], [1, 1, true], 'both devices agree on a single "You"');
  eq([va.refs, va.member, va.split, va.personal, vb.personal], [[keep], [keep], [keep], true, true], 'entries, books and splits follow it');
  await A.p.evaluate(old => put('entries', { id: 'late', bookId: 'bb', type: 'expense', desc: 'late', amount: 100, paidBy: old, split: { [old]: 100 }, date: '2026-01-11', createdAt: 2 }), oldB);
  await A.p.evaluate(() => sync(true));
  eq(await A.p.evaluate(() => S.doc.entries.late.paidBy === me().id), true, 'a late record using the old id is re-pointed');
  for (const d of [B, A, B, A]) { await d.p.evaluate(() => sync(true)); await d.p.waitForTimeout(500); }
  const settled = drive.uploads; for (const d of [A, B, A, B]) await d.p.evaluate(() => sync(true));
  eq(drive.uploads, settled, 'the devices converge: no further uploads');

  console.log('Sync only does what is needed');
  drive = makeDrive(); const C = await dev(drive), D = await dev(drive);
  await addBook(C.p); await signIn(C.p); await signIn(D.p); await C.p.evaluate(() => sync(true)); await C.p.waitForTimeout(600);
  await C.p.click('[data-tab=members]'); await C.p.fill('#addm', 'half typed');
  await C.p.evaluate(() => { document.querySelector('main').dataset.mark = '1'; });
  const downloads = drive.downloads; await C.p.evaluate(() => sync(false));
  eq([drive.downloads - downloads, await C.p.evaluate(() => document.querySelector('main').dataset.mark || '')], [0, '1'], 'unchanged file: not downloaded, screen not redrawn');
  await addMine(D.p, 'fromD'); await D.p.evaluate(() => sync(true)); await D.p.waitForTimeout(600); await C.p.evaluate(() => sync(false));
  eq(await C.p.evaluate(() => [!!S.doc.entries.fromD, document.querySelector('main').dataset.mark || '', $('#addm').value, document.activeElement.id]), [true, '', 'half typed', 'addm'], 'a remote change redraws and keeps the typed text and focus');
  await C.p.click('[data-act=add-member]'); eq(await C.p.inputValue('#addm'), '', 'adding the person clears the box');
  await C.p.waitForTimeout(800);
  await C.ctx.route('https://www.googleapis.com/upload/**', async r => { await wait(600); await r.fallback(); });
  await C.p.evaluate(async () => {
    put('people', { id: 'first', name: 'First', createdAt: 1 }); const running = sync(true);
    await new Promise(r => setTimeout(r, 250)); put('people', { id: 'second', name: 'Second', createdAt: 1 }); await running;
  });
  eq(await C.p.evaluate(() => S.meta.dirty), true, 'a change made during an upload is still pending');
  await C.p.evaluate(() => { go(''); }); await C.p.waitForFunction(() => S.ui.view === 'home'); await C.p.evaluate(() => { lastRun = 0; autoSync(); });                            // back on the dashboard, 30 s later
  await C.p.waitForFunction(() => !S.meta.dirty, null, { timeout: 8000 }); ok(!!drive.doc().people.second, 'and is uploaded by the next automatic sync');

  console.log('Editing a recurring original');
  ({ p } = await dev());
  await addMine(p, 'rent', { desc: 'Rent', date: '2026-01-10', repeat: 'monthly' }); await p.evaluate(() => materializeRecurring());
  const months = () => p.evaluate(() => { const m = live('entries').map(e => e.date.slice(0, 7)); return { total: m.length, doubled: m.length - new Set(m).size }; });
  const first = await months(); ok(first.total > 5 && first.doubled === 0, `one entry per month to start with (${first.total})`);
  const move = date => p.evaluate(d => { const t = S.doc.entries.rent; saveEntry({ ...t, date: d }, t); materializeRecurring(); }, date);
  for (const date of ['2026-01-08', '2026-01-12', '2026-02-05', '2025-12-31']) { await move(date); eq((await months()).doubled, 0, `start moved to ${date}: no month is doubled`); }
  await move('2026-01-10');
  await p.evaluate(() => go('book/my-money')); await p.evaluate(() => entrySheet('rent')); await p.fill('#edt', '2026-01-07'); await p.click('#savebtn');
  eq((await months()).doubled, 0, 'the same through the edit form');
  const count = (await months()).total;
  await p.evaluate(() => { const t = S.doc.entries.rent; saveEntry({ ...t, repeat: 'weekly' }, t); materializeRecurring(); });
  eq((await months()).total, count, 'monthly → weekly does not fill in the past');
  await p.evaluate(() => { let t = S.doc.entries.rent; const { repeat, repeatFrom, ...off } = t; saveEntry(off, t); t = S.doc.entries.rent; saveEntry({ ...t, repeat: 'weekly' }, t); materializeRecurring(); });
  eq((await months()).total, count, 'nor does stopping and resuming');
  eq(await p.evaluate(() => nextDue(S.doc.entries.rent) > isoDay(Date.now())), true, 'the next date is in the future');

  console.log('Deleted books and former members');
  ({ p } = await dev());
  await p.evaluate(() => { S.doc.books.gone = { id: 'gone', deleted: true, updatedAt: now() }; put('entries', { id: 'o', bookId: 'gone', type: 'expense', desc: 'Orphan', amount: 100, paidBy: me().id, split: {}, date: isoDay(Date.now()), repeat: 'weekly', createdAt: now() }); materializeRecurring(); });
  eq([await p.locator('[data-id=o]').count(), await p.evaluate(() => live('entries').length)], [0, 0], 'an entry of a deleted book is hidden');
  await p.evaluate(() => entrySheet('o')); eq(p.errors, [], 'and opening it cannot crash');
  await addBook(p);
  await p.evaluate(() => put('entries', { id: 'x', bookId: 'bk', type: 'expense', desc: 'x', amount: 100, paidBy: me().id, split: { [me().id]: 50, r: 50 }, method: 'equal', date: isoDay(Date.now()), createdAt: 1 }));
  await p.click('[data-tab=members]'); await p.click('[data-act=edit-book]'); await p.click('[data-x=mem][data-v=r]');
  ok(/balance/i.test(await p.innerText('#toast')) && await p.locator('[data-x=mem][data-v=r].on').count() === 1, 'a member with a balance cannot be removed');
  await p.click('.overlay [data-x=close]');
  await p.evaluate(() => put('books', { ...S.doc.books.bk, memberIds: [me().id] }));          // removed on another device
  await p.click('[data-tab=balances]'); ok(await p.locator('.bal:has-text("Ravi")').count() === 1, 'a former member who still owes stays in Balances');
  await p.click('[data-tab=entries]'); await p.click('.tx[data-id=x]'); ok(await p.locator('[data-x=tog][data-v=r].on').count() === 1, 'and stays on the entry when it is edited');
  await p.click('.overlay [data-x=close]');
  await p.evaluate(() => { put('books', { ...S.doc.books.bk, memberIds: [me().id, 'r'] }); put('entries', { id: 'paid', bookId: 'bk', type: 'settle', desc: 'Payment', amount: 50, paidBy: 'r', split: { [me().id]: 50 }, date: isoDay(Date.now()), createdAt: 2 }); });
  await p.click('[data-tab=members]'); await p.click('[data-act=edit-book]'); await p.click('[data-x=mem][data-v=r]');
  eq(await p.locator('[data-x=mem][data-v=r].on').count(), 0, 'once settled they can be removed');

  console.log('Switching accounts');
  drive = makeDrive(); const E = await dev(drive); p = E.p;
  await p.evaluate(async () => { const m = await addReceiptFile(new File([new Uint8Array([1, 2, 3])], 'r.pdf', { type: 'application/pdf' }));
    put('entries', { id: 'e', bookId: 'my-money', type: 'expense', desc: 'With receipt', amount: 100, paidBy: me().id, split: {}, date: isoDay(Date.now()), receipts: [m], createdAt: now() }); });
  await p.evaluate(() => signIn()); await p.waitForTimeout(800); eq(drive.count('receipt-'), 1, 'receipt uploaded to the first account');
  await p.evaluate(() => signOut()); drive.files.clear();
  await E.ctx.route('https://www.googleapis.com/oauth2/v3/userinfo', r => r.fulfill({ json: { email: 'other@b.c', given_name: 'Other' } }));
  const uploads = drive.uploads;
  await p.evaluate(() => { signIn(); }); await p.waitForSelector('.dlg');
  await p.evaluate(() => sync(false)); await p.waitForTimeout(500);
  eq(drive.uploads, uploads, 'nothing is uploaded while the question is open');
  await p.click('.dlg [data-x=no]'); await p.waitForTimeout(500);
  eq([drive.uploads, await p.evaluate(() => [S.meta.wasSignedIn, S.meta.owner])], [uploads, [false, 'a@b.c']], 'cancelling signs nothing in');
  await p.evaluate(() => { signIn(); }); await p.click('.dlg [data-x=ok]'); await p.waitForTimeout(1000);
  eq([!!drive.doc().entries.e, drive.count('receipt-'), await p.evaluate(() => S.meta.owner)], [true, 1, 'other@b.c'], 'agreeing copies the data and the receipt');

  console.log('Expired sign-in');
  const google = `window.__asks = []; window.__mode = 'refuse'; window.google = { accounts: { oauth2: { revoke() {}, initTokenClient: c => ({ requestAccessToken: o => { __asks.push(o.prompt);
    setTimeout(() => __mode === 'refuse' ? c.error_callback({ type: 'popup_failed_to_open' }) : c.callback({ access_token: 't', expires_in: 3600 }), 20); } }) } } };`;
  ({ p } = await dev(makeDrive(), { init: google }));
  await p.evaluate(() => { S.meta.wasSignedIn = true; S.meta.token = 'old'; S.meta.tokenExp = 0; persist(); });
  for (let i = 0; i < 3; i++) await p.evaluate(() => sync(false));
  eq(await p.evaluate(() => [__asks.length, /Reconnect to Google/.test($('#syncnote').textContent), !!$('#status')]), [1, true, false], 'one silent attempt, then Home asks for a tap (there is no status badge)');
  await p.evaluate(() => { __mode = 'grant'; }); await p.click('#syncnote .banner'); await p.waitForFunction(() => !syncing && S.sync.state === 'idle' && $('#syncnote').textContent === '');
  eq(await p.evaluate(() => __asks.length), 2, 'tapping it reconnects, and the note goes away');
  eq(await p.evaluate(async () => { S.meta.tokenExp = 0; const r = await Promise.all([requestToken(false), requestToken(false), requestToken(true)]); return r; }), ['t', 't', 't'], 'simultaneous requests all settle');

  console.log('Storage');
  ({ p } = await dev());
  await p.evaluate(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await addMine(p, 'unsaved'); ok(await p.isVisible('#storewarn'), 'a failed save shows a warning');
  const [file] = await Promise.all([p.waitForEvent('download'), p.click('#storewarn button')]);
  ok(/splitbook-backup/.test(file.suggestedFilename()), 'with a working backup button');
  await p.evaluate(() => { Storage.prototype.setItem = window.__set; }); await addMine(p, 'saved');
  eq(await p.locator('#storewarn').count(), 0, 'and it goes away once saving works');
  await p.evaluate(() => localStorage.setItem('sb.doc', '{broken')); await p.reload(); await p.waitForTimeout(200);
  eq(await p.evaluate(() => localStorage.getItem('sb.doc.corrupt')), '{broken', 'unreadable data is kept aside, not overwritten');

  console.log('No demo data in the app');
  ({ p } = await dev());
  const demoButtons = async () => { await p.click('.top .iconbtn[data-act=settings]'); const r = await p.evaluate(() => [typeof loadSampleData, document.querySelectorAll('[data-x=sample-load]').length, document.querySelectorAll('[data-x=sample-clear]').length, document.querySelectorAll('[data-x=import]').length]); return r; };
  eq(await demoButtons(), ['undefined', 0, 0, 1], 'Settings offers Import, and no way to load made-up data');
  await p.click('.overlay [data-x=close]'); await addMine(p, 'real'); await addMine(p, 'smp-e-1');           // left over from an earlier version
  eq((await demoButtons())[2], 1, 'demo data loaded earlier can still be removed');
  await p.click('[data-x=sample-clear]'); eq(await p.evaluate(() => live('entries').map(e => e.id)), ['real'], 'removing it keeps your own entries');

  console.log('Offline cache');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbsw-')), root = path.join(__dirname, '..');
  for (const f of ['index.html', 'styles.css', 'sw.js', 'config.js', 'i18n.js', 'voice.js', 'manifest.webmanifest', 'src', 'icons', 'fonts'])     // app files only, never local data
    fs.cpSync(path.join(root, f), path.join(dir, f), { recursive: true });
  const edit = (name, fn) => fs.writeFileSync(path.join(dir, name), fn(fs.readFileSync(path.join(dir, name), 'utf8')));
  edit('sw.js', s => s.replace('splitbook-v1', 'splitbook-r1'));
  const srv2 = await start(0, dir), R = await newDevice(b, 'http://localhost:' + srv2.address().port + '/index.html', makeDrive(), { ctx: { serviceWorkers: 'allow' } });
  p = R.p; await p.waitForFunction(() => navigator.serviceWorker.controller);
  const style = () => p.evaluate(async () => (await (await fetch('styles.css')).text()).includes('/*new release*/'));
  edit('styles.css', s => s + '/*new release*/');
  await style(); await p.reload(); await p.waitForSelector('.nav');
  eq(await style(), false, 'an installed release keeps serving its own files');
  edit('sw.js', s => s.replace('splitbook-r1', 'splitbook-r2'));
  await p.evaluate(() => checkForUpdate()); await p.waitForSelector('#upd');
  eq(await style(), false, 'even while the update is waiting');
  await Promise.all([p.waitForEvent('load'), p.click('#upd [data-x=go]')]); await p.waitForSelector('.nav');
  eq(await style(), true, 'and switches over after Update');
  srv2.close(); fs.rmSync(dir, { recursive: true, force: true });

  eq(devs.flatMap(d => d.p.errors).concat(R.p.errors), [], 'no page errors');
  await b.close(); srv.close(); console.log(`\nPASS (${pass})`);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
