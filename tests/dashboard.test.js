// Home: empty state, this month, next bill, recent transactions; list performance and the entry form.
const { chromium } = require('playwright');
const assert = require('assert');
const { start } = require('./serve');
const { makeDrive, newDevice, more, pick } = require('./harness');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ✓', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch();
  const { p } = await newDevice(b, URL, makeDrive());
  await p.waitForSelector('.nav');

  console.log('Empty state');
  eq(await p.locator('main .hero-n').count(), 1, 'one balance card');
  ok(/No transactions yet/.test(await p.innerText('#app')) && !(await p.$('main .tx')), 'says there are no transactions');
  ok(!/NaN|undefined/.test(await p.innerText('#app')), 'no NaN / undefined');

  console.log('With data');
  await p.evaluate(() => {
    const M = me().id, D = o => isoDay(Date.now() + o * 864e5); let n = 0;
    const add = o => put('entries', { id: 'd' + (n++), bookId: 'my-money', type: 'expense', desc: 'x', amount: 0, paidBy: M, split: {}, method: 'equal', date: D(0), cat: '🍽️', note: '', createdAt: now() + n, ...o });
    add({ desc: 'Tea', amount: 5000 }); add({ desc: 'Lunch', amount: 25000 });
    add({ desc: 'Taxi', amount: 30000, date: D(-3) }); add({ desc: 'Old', amount: 99900, date: D(-400) });
    add({ desc: 'Salary', type: 'income', amount: 5000000, date: D(-2), cat: '💼' });
    add({ desc: 'Netflix', amount: 64900, date: D(-10), repeat: 'monthly' });
    render();
  });
  eq(await p.innerText('main .hero-n'), await p.evaluate(() => money(balanceOf('INR'), 'INR')), 'the headline is the balance');
  eq(await p.evaluate(() => { const n = nextBill(); return [n.e.desc, n.mine]; }), ['Netflix', 64900], 'the next repeating bill is picked');
  ok(await p.evaluate(() => cached(dueItems).some(i => i.kind === 'bill' && i.title === 'Netflix')), 'and listed among what is due');
  const rows = await p.$$eval('main .tx', e => e.map(x => x.innerText));
  ok(rows.length === 5, 'five recent transactions');
  ok(/Salary/.test(rows.join()) && /\+/.test(rows.find(r => /Salary/.test(r)) || ''), 'income is shown with a plus sign');
  await p.click('.sec-row [data-v=transactions]'); await p.waitForSelector('.nav [data-v=transactions].on');
  const lastYear = await p.evaluate(() => String(new Date(Date.now() - 400 * 864e5).getFullYear()));
  const days = await p.$$eval('main .day', e => e.map(x => x.textContent));
  ok(days[days.length - 1].includes(lastYear) && days.filter(d => !/Today|Yesterday/.test(d)).every(d => /\d{4}/.test(d)), 'every date heading shows its year');
  await p.click('.nav [data-v=home]'); await p.waitForSelector('.nav [data-v=home].on');
  eq(p.errors, [], 'no page errors');

  console.log('Performance and widths');
  await p.evaluate(() => { const M = me().id; for (let i = 0; i < 3000; i++) S.doc.entries['bulk' + i] = { id: 'bulk' + i, bookId: 'my-money', type: 'expense', desc: 'b' + i, amount: 100, paidBy: M, split: {}, method: 'equal', date: isoDay(Date.now() - (i % 300) * 864e5), cat: '🧾', note: '', createdAt: i, updatedAt: 1 }; });
  const ms = await p.evaluate(() => { const t = performance.now(); render(); return performance.now() - t; });
  ok(ms < 1500, `3000 entries render in ${Math.round(ms)}ms`);
  for (const w of [320, 390, 430]) { await p.setViewportSize({ width: w, height: 800 }); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `no sideways scroll at ${w}px`); }

  console.log('Add form: currency chip, date/note layout');
  await p.setViewportSize({ width: 320, height: 700 }); await p.evaluate(() => { S.ui.view = 'home'; render(); });
  await p.evaluate(() => { entrySheet(null, null, 'my-money'); }); await p.waitForSelector('#form .curchip');
  const r = await p.evaluate(() => { const a = document.querySelector('#edt').getBoundingClientRect(), k = [...document.querySelectorAll('#form .pick')].map(e => e.getBoundingClientRect()); return [a.left >= 0 && a.right <= innerWidth, k.length > 0 && k.every(x => x.left >= 0 && x.right <= innerWidth)]; });
  eq(r, [true, true], 'the date and the pick rows fit the screen at 320px');
  await p.click('#form .curchip'); await p.fill('#cq', 'USD'); await p.click('.layer .cur-row[data-v=USD]');
  await p.waitForSelector('.dlg [data-x=ok]'); await p.waitForTimeout(500); await p.click('.dlg [data-x=ok]');
  await p.waitForFunction(() => /USD/.test(document.querySelector('#form .curchip').innerText));
  eq(await p.evaluate(() => personalBook().currency), 'USD', 'picking a currency in the form switches the book currency');
  await p.keyboard.press('Escape');
  await b.close(); srv.close(); console.log(`\nPASS (${pass})`);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
