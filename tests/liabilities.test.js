// Liabilities: loans, borrowed money, unpaid card balances and shared-book debts in one place; net worth stays the same.
const { chromium } = require('playwright');
const assert = require('assert');
const { start } = require('./serve');
const { makeDrive, newDevice } = require('./harness');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ✓', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const d = await newDevice(b, URL, makeDrive(), { width: 1200, height: 900 }); devs.push(d); const p = d.p;
  await p.evaluate(() => {
    put('accounts', { id: 'bank', name: 'HDFC', type: 'bank', currency: 'INR', opening: 100000000, openingDate: '2026-01-01', createdAt: 1, updatedAt: 1 });
    put('accounts', { id: 'card', name: 'Visa', type: 'card', currency: 'INR', opening: 0, openingDate: '2026-01-01', limit: 5000000, createdAt: 2, updatedAt: 2 });
    put('accounts', { id: 'card2', name: 'Old card', type: 'card', currency: 'INR', opening: 0, openingDate: '2026-01-01', closedOn: '2026-06-01', createdAt: 3, updatedAt: 3 });
    put('accounts', { id: 'loan1', name: 'Bike loan', type: 'bank', currency: 'INR', opening: 0, openingDate: '2026-01-01', createdAt: 4, updatedAt: 4, owing: { side: 'borrowed', group: 'loan', due: '', amount: 4000000, before: 0, note: '' } });
    put('accounts', { id: 'frd', name: 'Ravi', type: 'bank', currency: 'INR', opening: 0, openingDate: '2026-01-01', createdAt: 5, updatedAt: 5, owing: { side: 'borrowed', group: 'friends', due: '', amount: 1000000, before: 0, note: '' } });
    const e = (id, acc, amt, type = 'expense') => put('entries', { id, bookId: 'my-money', accountId: acc, type, desc: id, amount: amt, paidBy: me().id, split: type === 'expense' ? { [me().id]: amt } : {}, method: 'equal', date: '2026-02-01', cat: '🧾', createdAt: 9, updatedAt: 9 });
    e('buy', 'card', 1200000); e('closed', 'card2', 700000);
    S.ui.cur = 'INR'; location.hash = 'liabilities'; route();
  });
  await p.waitForSelector('#liabs');
  const R = await p.evaluate(() => { const D = insightsData(), r = liabilityReport()[0]; return { dues: cardDues('INR'), total: r.total, groups: [r.loans.length, r.people.length, r.cards.length], owe: D.owe, liquid: D.liquid, bal: balanceOf('INR'), sum: D.liquid + D.deposits + D.assets + D.held + D.owed - D.owe, net: D.netWorth, last: D.series[D.series.length - 1].v }; });
  eq(R.dues, 1200000, 'only an open card with something unpaid counts as a due; a closed card does not');
  eq(R.groups, [1, 1, 1], 'a loan, money borrowed from a person and a card each get a row');
  eq(R.total, 4000000 + 1000000 + 1200000, 'the total is loans plus borrowed plus card dues');
  eq(R.owe, R.total, 'Insights uses the same total');
  eq(R.liquid, 100000000 - 0 + 0, 'unpaid card money no longer reduces Bank & cash');
  ok(R.sum === R.net && R.last === R.net, 'net worth is still the sum of its parts, and the chart ends on it');
  const text = await p.innerText('#liabs');
  ok(/Loans/.test(text) && /Bike loan/.test(text) && /Credit card dues/.test(text) && /Visa/.test(text) && /Ravi/.test(text) && !/Old card/.test(text), 'the card lists each one under its heading');
  await p.evaluate(() => { location.hash = 'accounts'; }); await p.evaluate(() => { location.hash = 'insights'; }); await p.waitForSelector('.hero'); ok(/Liabilities/.test(await p.innerText('main')), 'the Insights net worth line is called Liabilities'); await p.evaluate(() => { location.hash = 'liabilities'; }); await p.waitForSelector('#liabs');
  await p.click('#liabs [data-act=open-account][data-id=card]').catch(() => {}); await p.waitForTimeout(300);
  eq(await p.evaluate(() => [S.ui.acc, location.hash]), ['card', '#transactions'], 'a card row opens that account\'s transactions');
  /* a loan on an asset: the asset shows what is left to pay and what is really yours; net worth does not move */
  await p.evaluate(() => { put('assets', { id: 'bike', name: 'Bike', group: 'vehicle', currency: 'INR', qty: 0, karat: 24, code: '', cost: 8000000, value: 8000000, valueAt: 1, price: 0, priceAt: 0, live: false, boughtOn: '2026-01-05', soldOn: '', note: '', createdAt: 5, updatedAt: 5 }); location.hash = 'assets'; route(); });
  const before = await p.evaluate(() => insightsData().netWorth);
  await p.evaluate(() => assetForm('bike')); await p.waitForSelector('#g-loans');
  ok(/No loan/.test(await p.innerText('#g-loans')) && /Bike loan/.test(await p.innerText('#g-loans')) && /Ravi/.test(await p.innerText('#g-loans')), 'the asset form offers the open loans');
  await p.click('#g-loans [data-x=loan]:has-text("Bike loan")'); await p.click('[data-x=save]'); await p.waitForSelector('#gview');
  const sheet = await p.innerText('#gview');
  ok(/Loan left/.test(sheet) && /40,000/.test(sheet) && /You own/.test(sheet) && /40,000/.test(sheet), 'the asset shows the loan left and what you own of it');
  eq(await p.evaluate(() => { const r = assetReport().find(x => x.id === 'bike'), l = loanOnAsset(r); return [l.left, l.own]; }), [4000000, 4000000], 'you own the value less the loan left');
  await p.click('#gview [data-x=close]'); await p.waitForTimeout(200);
  await p.evaluate(() => { location.hash = 'liabilities'; }); await p.waitForSelector('#liabs'); ok(/On Bike/.test(await p.innerText('#liabs')), 'the loan says what it was taken for');
  eq(await p.evaluate(() => insightsData().netWorth), before, 'net worth does not change by linking');
  /* a liability with nothing taken yet is still listed; currencies follow the order set in Settings */
  await p.evaluate(() => { put('accounts', { id: 'later', name: 'Pay later', type: 'bank', currency: 'SAR', opening: 0, openingDate: '2026-01-01', createdAt: now(), owing: { side: 'borrowed', group: 'emi', due: '', amount: 0, before: 0, note: '', emi: { amount: 10000, months: 3, first: '2027-01-01' } } }); });
  eq(await p.evaluate(() => liabilityReport().filter(r => r.cur === 'SAR').map(r => r.loans.map(x => x.name))), [['Pay later']], 'a liability with nothing taken yet is listed');
  eq(await p.evaluate(() => { S.meta.cardOrder = ['SAR', 'INR']; const a = currencies(); S.meta.cardOrder = ['INR', 'SAR']; return [a, currencies()]; }), [['SAR', 'INR'], ['INR', 'SAR']], 'currencies() follows the order chosen in Settings');
  eq(devs.flatMap(x => x.p.errors), [], 'no page errors');
  await b.close(); srv.close(); console.log(`\nPASS (${pass})`);
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
