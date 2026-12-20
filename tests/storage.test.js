// Data too big for localStorage (Safari caps it near 5 MB) is kept in IndexedDB, and nothing may overwrite it while it is being read.
const { chromium } = require('playwright');
const { start } = require('./serve');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

/* localStorage refuses the data once it passes a small size, as Safari does at its cap. */
const cap = () => { const real = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'sb.doc' && String(v).length > 6000) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); }; };

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), errors = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(cap);
  const open = async () => { const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.goto(URL); await p.waitForTimeout(400); return p; };
  const p = await open();
  const state = q => q.evaluate(async () => ({ local: localStorage.getItem('sb.doc') !== null, big: !!localStorage.getItem('sb.big'), stored: Object.keys(((await getBigDoc()) || { entries: {} }).entries).length, warn: !!document.querySelector('#storewarn') }));
  const add = (q, n, tag) => q.evaluate(([n, tag]) => { ensurePersonal(); batchPuts(() => { for (let i = 0; i < n; i++) put('entries', { id: tag + i, bookId: PERSONAL_ID, type: 'expense', desc: tag + ' ' + i, amount: 100, paidBy: me().id, date: '2026-03-01', split: 'equal', shares: { [me().id]: 1 }, createdAt: now() }); }); }, [n, tag]);
  const count = q => q.evaluate(() => live('entries').length);

  console.log('While it fits');
  await add(p, 3, 'small'); eq(await state(p), { local: true, big: false, stored: 0, warn: false }, 'the data stays in localStorage');

  console.log('When it no longer fits');
  await add(p, 60, 'more'); await p.waitForFunction(() => !!localStorage.getItem('sb.big') && localStorage.getItem('sb.doc') === null);
  eq(await state(p), { local: false, big: true, stored: 63, warn: false }, 'it moves to IndexedDB, with no warning');
  await p.reload(); await p.waitForFunction(() => live('entries').length === 63); ok(true, 'and is all there after a reload');
  await add(p, 1, 'later'); await p.waitForTimeout(300); await p.reload(); await p.waitForFunction(() => live('entries').length === 64); ok(true, 'later changes are kept too');

  console.log('A second tab');
  const q = await open(); eq(await count(q), 64, 'a second tab reads the same data');
  await add(p, 1, 'tab'); await q.waitForFunction(() => live('entries').length === 65); ok(true, 'and hears about changes made in the first');
  await q.close();

  console.log('If it cannot be read');
  const bad = await ctx.newPage(); await bad.addInitScript(() => { const real = IDBFactory.prototype.open; IDBFactory.prototype.open = function (n, v) { if (n === 'splitbook-data') throw new Error('blocked'); return real.call(this, n, v); }; });
  await bad.goto(URL); await bad.waitForSelector('#storewarn'); ok(true, 'it says so');
  await bad.evaluate(() => persist()); await bad.waitForTimeout(200); await bad.close();
  await p.reload(); await p.waitForFunction(() => live('entries').length === 65); ok(true, 'and leaves the stored data as it was');

  console.log('If the move cannot be marked');
  { const c2 = await b.newContext({ serviceWorkers: 'block' }), m = await c2.newPage(); m.on('pageerror', e => errors.push(e.message)); await m.goto(URL); await m.waitForTimeout(400);
    await add(m, 2, 'kept');
    await m.evaluate(() => { const real = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'sb.big' || k === 'sb.doc') throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); }; });
    await add(m, 1, 'unmarked'); await m.waitForSelector('#storewarn'); ok(await m.evaluate(() => localStorage.getItem('sb.doc') !== null), 'the old copy is not removed, and it says it could not save');
    await m.reload(); await m.waitForFunction(() => live('entries').length === 2); ok(true, 'so a restart still has it'); await c2.close(); }

  console.log('Erasing');
  await p.evaluate(() => eraseDevice()); await p.waitForTimeout(1500);
  eq(await p.evaluate(async () => [!!localStorage.getItem('sb.big'), !!(await getBigDoc()), live('entries').length]), [false, false, 0], 'clears IndexedDB too');

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
  await b.close(); srv.close();
  console.log(failures.length ? '\nSTORAGE FAIL\n' + failures.join('\n') : `\nSTORAGE PASS (${pass} checks)`);
  process.exit(failures.length ? 1 : 0);
})();
