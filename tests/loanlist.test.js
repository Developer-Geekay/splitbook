// Lent and Liabilities with many records: a summary, rows grouped by how pressing they are, a search, and each loan listed once.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch();
  const { p } = await newDevice(b, URL, makeDrive(), { width: 420, height: 900 });
  await p.evaluate(() => {
    put('accounts', { id: 'bank', name: 'My bank', type: 'bank', currency: 'INR', opening: 90000000, openingDate: '2026-01-01', createdAt: now() }); setViewCurrency('INR');
    const day = n => isoDay(Date.now() + n * 864e5), lend = (id, name, due, rupees) => put('accounts', { id, name, type: 'bank', currency: 'INR', opening: 0, openingDate: day(-60), createdAt: now(), owing: { side: 'lent', group: 'friends', due, amount: rupees * 100, before: 0, note: '' } });
    ['Asha Verma', 'Ravi Kumar', 'Meena Iyer', 'Sam Thomas'].forEach((n, i) => lend('late' + i, n, day(-5 - i), 1000 * (i + 1)));
    ['Tara Singh', 'Dilip Nair', 'Farah Khan'].forEach((n, i) => lend('soon' + i, n, day(10 + i), 2000 * (i + 1)));
    ['Joel Mathew', 'Nila Bose', 'Omar Sheikh', 'Priya Menon'].forEach((n, i) => lend('none' + i, n, '', 500 * (i + 1)));
    lend('done0', 'Quentin Dsouza', '', 700);
    put('entries', { id: 'back', bookId: PERSONAL_ID, accountId: 'bank', type: 'income', desc: 'Back', amount: 70000, paidBy: me().id, split: {}, method: 'equal', date: day(-3), cat: '🔁', note: '', createdAt: now(), owe: { id: 'done0', value: 70000 } });
    const loan = (id, name, group, emi, rupees) => put('accounts', { id, name, type: 'bank', currency: 'INR', opening: 0, openingDate: day(-120), createdAt: now(), owing: { side: 'borrowed', group, due: emi ? '' : day(40), amount: rupees * 100, before: 0, note: '', ...(emi ? { emi } : {}) } });
    loan('h', 'Home loan', 'loan', { amount: 4200000, months: 240, first: day(10) }, 5000000); loan('c', 'Car loan', 'loan', { amount: 2100000, months: 48, first: day(3) }, 900000); loan('l', 'Credit line', 'loan', null, 20000);
    put('accounts', { id: 'pa', name: 'Papa', type: 'bank', currency: 'INR', opening: 0, openingDate: day(-60), createdAt: now(), owing: { side: 'borrowed', group: 'family', due: day(-3), amount: 1000000, before: 0, note: '' } });
    location.hash = 'assets';
  });

  console.log('Lent');
  await p.waitForSelector('.owe');
  ok(!/Nothing recorded/.test(await p.innerText('main')), 'with lends and no assets there is no empty "Assets" block above them');
  ok(/Outstanding/.test(await p.innerText('.owe-stats')) && /Overdue/.test(await p.innerText('.owe-stats')) && /Due in 30 days/.test(await p.innerText('.owe-stats')), 'a summary sits above a long list');
  eq(await p.$$eval('.ogroup .liab-h', e => e.map(x => x.textContent.trim())), ['Overdue · 4', 'Coming up · 3', 'No due date · 4'], 'rows are grouped by how pressing they are');
  eq(await p.$$eval('.ogroup:first-child .owe b', e => e.map(x => x.textContent.trim())), ['Asha Verma', 'Ravi Kumar', 'Meena Iyer', 'Sam Thomas'].reverse(), 'the longest overdue comes first');
  await p.fill('#oq', 'dilip'); eq(await p.$$eval('#owelist .owe:not([hidden]) b', e => e.map(x => x.textContent.trim())), ['Dilip Nair'], 'the search finds one person');
  ok(await p.$eval('.ogroup:first-child', e => e.hidden), 'and hides a group with no match');
  await p.fill('#oq', 'zzz'); ok(await p.$eval('#onone', e => !e.hidden), 'it says when no one matches'); await p.fill('#oq', '');
  await p.click('details.settled summary'); ok(/Quentin/.test(await p.innerText('details.settled')), 'a settled lend is kept under Settled');

  console.log('Liabilities');
  await p.evaluate(() => { location.hash = 'liabilities'; }); await p.waitForSelector('#liabs');
  const text = await p.innerText('main');
  eq(['Home loan', 'Car loan', 'Credit line', 'Papa'].map(n => text.split(n).length - 1), [1, 1, 1, 1], 'each loan and borrowed person is listed once');
  ok(/Monthly EMIs/.test(text) && /63,000\.00/.test(text), 'the summary adds up the monthly instalments (₹42,000 + ₹21,000)');
  eq(await p.$$eval('#liabs .liab-h', e => e.map(x => x.textContent.trim())), ['Loans', 'Borrowed'], 'loans come before the people you borrowed from');
  eq(await p.$$eval('#liabs .owe b', e => e.map(x => x.textContent.trim()).slice(0, 4)), ['Car loan', 'Home loan', 'Credit line', 'Papa'].slice(0, 4), 'the next payment due comes first');

  console.log('The loan sheet');
  await p.evaluate(() => { location.hash = 'assets'; }); await p.waitForSelector('.owe'); await p.click('.owe:has-text("Asha Verma")'); await p.waitForSelector('[data-x=send]');
  eq(await p.$$eval('#oview .btns.act [data-x]', e => e.map(x => x.dataset.x)), ['back', 'send', 'menu'], 'the sheet leads with Record repayment and Remind, and a ⋯ menu');
  await p.click('#oview [data-x=menu]'); eq(await p.$$eval('.picker .cur-row b', e => e.map(x => x.textContent.trim())), ['Lend more', 'Link recorded entries', 'Forgive the rest', 'Edit', 'Delete'], 'everything else is in the menu, each with its own line');
  ok(await p.$eval('.picker [data-v=del]', e => e.classList.contains('danger')), 'Delete is marked in red');

  await b.close(); srv.close();
  console.log(`\n${pass} passed, ${failures.length} failed`); if (failures.length) { console.log(failures.join('\n')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
