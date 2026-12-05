// The date filter on Transactions: ready-made periods, own dates, and how it is cleared.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice, layoutDetect, addIndicFonts } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

function seed() {
  const M = me().id, today = isoDay(Date.now()), month = today.slice(0, 7), year = +today.slice(0, 4);
  const add = (id, date, o = {}) => put('entries', { id, bookId: 'my-money', type: 'expense', desc: id, amount: 100, paidBy: M, split: { [M]: 100 }, method: 'equal', date, cat: '🧾', note: '', createdAt: now(), ...o });
  add('today', today); add('firstday', month + '-01'); add('lastmonth', addMonths(month, -1) + '-15'); add('january', year + '-01-01'); add('older', (year - 1) + '-06-10');
  put('accounts', { id: 'second', name: 'Second', type: 'bank', currency: 'INR', opening: 0, openingDate: '', createdAt: now() }); add('inSecond', today, { accountId: 'second' });
}
const shown = () => [...document.querySelectorAll('main .tx b:first-child')].map(b => b.textContent).filter(t => /^[a-zA-Z]+$/.test(t)).sort();

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const dev = async (o = {}) => { const d = await newDevice(b, URL, makeDrive(), o); devs.push(d); return d; };
  const { p } = await dev(); await p.evaluate(seed);
  await p.click('.nav [data-v=transactions]'); await p.waitForSelector('.nav [data-v=transactions].on');
  const all = await p.evaluate(shown);
  eq(all, ['firstday', 'inSecond', 'january', 'lastmonth', 'older', 'today'], 'unfiltered, every entry is listed');
  const expect = await p.evaluate(() => { const es = live('entries'), today = isoDay(Date.now()), month = today.slice(0, 7), last = addMonths(month, -1), year = today.slice(0, 4);
    const ids = f => es.filter(f).map(e => e.desc).sort(); return { month: ids(e => e.date.startsWith(month)), last: ids(e => e.date.startsWith(last)), year: ids(e => e.date.startsWith(year)) }; });
  const pick = async k => { await p.click('.toolbar [data-act=filter]'); await p.click(`#franges [data-v="${k}"]`); if (k !== 'custom') await p.click('#flt [data-x=fapply]'); };

  console.log('Ready-made periods');
  for (const [k, name] of [['month', 'This month'], ['last', 'Last month'], ['year', 'This year']]) {
    await pick(k); eq(await p.evaluate(shown), expect[k], `${name} shows only its entries`);
    ok(!(await p.$('.overlay')) && await p.isVisible('[data-act=clear-range]'), 'the sheet closes and the period is named on the screen');
  }
  ok(/^\d{4}$/.test((await p.innerText('[data-act=clear-range]')).trim()), 'a year is named by its number');
  await p.click('[data-act=clear-range]'); eq(await p.evaluate(shown), all, 'one tap shows everything again');

  console.log('Own dates');
  await pick('custom'); const [from, to] = await p.evaluate(() => { const y = +isoDay(Date.now()).slice(0, 4); return [(y - 1) + '-06-10', (y - 1) + '-06-10']; });
  await p.fill('#ff', from); await p.fill('#ft', to); await p.click('#flt [data-x=fapply]'); eq(await p.evaluate(shown), ['older'], 'a single day, both ends included');
  await pick('custom'); eq([await p.inputValue('#ff'), await p.inputValue('#ft')], [from, to], 'the chosen dates are still there to change');
  await p.fill('#ff', await p.evaluate(() => isoDay(Date.now()))); await p.fill('#ft', from); await p.click('#flt [data-x=fapply]'); eq(await p.evaluate(shown), all.filter(Boolean).filter(x => x !== 'none'), 'dates given the wrong way round mean the days between');
  await pick('custom'); await p.fill('#ff', await p.evaluate(() => isoDay(Date.now()))); await p.fill('#ft', ''); await p.click('#flt [data-x=fapply]'); eq(await p.evaluate(shown), ['inSecond', 'today'].concat(await p.evaluate(() => isoDay(Date.now()).endsWith('-01') ? ['firstday'] : [])).sort(), 'only a start date'); ok(/From /.test(await p.innerText('[data-act=clear-range]')), 'and it says so');
  await pick('custom'); await p.fill('#ff', '1990-01-01'); await p.fill('#ft', '1990-01-31'); await p.click('#flt [data-x=fapply]'); ok(/No transactions in these dates/.test(await p.innerText('main')) && await p.isVisible('[data-act=clear-range]'), 'nothing in the period: it says so, and the filter can be cleared');
  await pick(''); eq(await p.evaluate(shown), all, '“All time” clears it too');

  console.log('With an account, and leaving the screen');
  await pick('month'); await p.click('.toolbar [data-act=filter]'); await p.click('[data-x=facc][data-v=second]'); await p.click('#flt [data-x=fapply]'); eq(await p.evaluate(shown), ['inSecond'], 'dates and account work together');
  eq(await p.locator('.toolbar .tag.on').count(), 2, 'both are shown');
  await p.click('.nav [data-v=home]'); await p.waitForSelector('.nav [data-v=home].on'); await p.click('.nav [data-v=transactions]'); await p.waitForSelector('.nav [data-v=transactions].on'); eq([await p.evaluate(shown), await p.locator('[data-act=clear-range]').count()], [all, 0], 'coming back starts unfiltered');
  await pick('month'); await p.click('.tx >> nth=0'); await p.click('[data-x=close]'); eq(await p.locator('[data-act=clear-range]').count(), 1, 'opening an entry keeps the filter');
  const one = (await dev()).p; await one.evaluate(() => { put('entries', { id: 'x', bookId: 'my-money', type: 'expense', desc: 'x', amount: 1, paidBy: me().id, split: {}, method: 'equal', date: isoDay(Date.now()), cat: '🧾', note: '', createdAt: now() }); location.hash = 'transactions'; });
  await one.waitForSelector('.tx'); ok(await one.isVisible('[data-act=filter]'), 'with one account and one currency, Filter is still offered for dates');

  console.log('Narrow phones, every language');
  const n = (await dev({ width: 320 })).p; await addIndicFonts(n); await n.evaluate(seed);
  const bad = [];
  for (const lang of ['en', 'hi', 'bn', 'mr', 'te', 'ta']) {
    await n.evaluate(l => { setLang(l); location.hash = 'transactions'; S.ui.acc = 'second'; S.ui.range = { kind: 'custom', from: '2025-11-01', to: '2026-12-31' }; route(); }, lang); await n.evaluate(() => document.fonts.ready); await n.waitForTimeout(60);
    if (await n.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) bad.push(lang + ' list');
    await n.evaluate(() => filterSheet()); await n.waitForTimeout(60); const r = await n.evaluate(layoutDetect); if (r.length) bad.push(`${lang} sheet: ${r.join('; ')}`); await n.evaluate(() => closeSheet());
  }
  ok(!bad.length, '320px: the filter fits' + bad.map(x => '\n      ' + x).join(''));
  ok(devs.every(d => d.p.errors.length === 0), 'no JS errors ' + devs.flatMap(d => d.p.errors).join(' | '));
  await b.close(); srv.close();
  console.log(failures.length ? `\nFAIL: ${failures.length} check(s) failed, ${pass} passed` : `\nDATES PASS (${pass} checks)`);
  process.exitCode = failures.length ? 1 : 0;
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
