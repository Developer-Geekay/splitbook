// Each form asks for what belongs to the thing: loan amount and interest, bank kind, card due day, where a house is, what a subscription is.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), errors = [];
  const { p } = await newDevice(b, URL, makeDrive(), { width: 390, height: 844 }); p.on('pageerror', e => errors.push(e.message));
  await p.evaluate(() => setViewCurrency('INR'));

  console.log('Accounts');
  await p.evaluate(() => accountSheet()); await p.waitForSelector('#an');
  ok(await p.$('#akinds') !== null && await p.$('#ad2') === null, 'a bank asks for its kind, not a due day');
  await p.fill('#an', 'Salary bank'); await p.click('#akinds [data-v=nro]'); await p.click('[data-x=asave]'); await p.waitForTimeout(300);
  eq(await p.evaluate(() => accountList().find(a => a.name === 'Salary bank').kind), 'nro', 'the kind is kept');
  await p.evaluate(() => accountSheet()); await p.waitForSelector('#an'); await p.click('[data-x=atype][data-v=card]'); await p.waitForSelector('#ad2');
  ok(await p.$('#akinds') === null, 'a card asks for its due day instead');
  await p.fill('#an', 'Visa'); await p.fill('#ad2', '5'); await p.click('[data-x=asave]'); await p.waitForTimeout(300);
  eq(await p.evaluate(() => accountList().find(a => a.name === 'Visa').dueDay), 5, 'the due day is kept');
  await p.evaluate(() => { location.hash = 'accounts'; route(); }); await p.waitForSelector('.acc-row');
  const txt = await p.innerText('main'); ok(/NRO/.test(txt) && /due on the 5th/.test(txt), 'the list shows NRO and due on the 5th');
  await p.evaluate(() => { put('accounts', { id: 'fd', name: 'My FD', type: 'deposit', currency: 'INR', opening: 100000, openingDate: '2026-01-01', createdAt: 9 }); accountSheet('fd'); }); await p.waitForSelector('#ac-closed');
  ok(true, 'a deposit can be marked closed too');

  console.log('Loans');
  await p.evaluate(() => { closeSheet(); owingForm(null, 'borrowed', 'loan'); }); await p.waitForSelector('#o-name');
  await p.click('#o-instal [data-v="1"]'); await p.waitForSelector('#o-principal');
  ok(await p.$('#o-rate') !== null, 'an instalment loan asks for the loan amount and the interest rate');
  await p.fill('#o-name', 'Bike loan'); await p.fill('#o-emiAmt', '8431'); await p.fill('#o-months', '24'); await p.fill('#o-principal', '170524'); await p.fill('#o-rate', '9.5');
  await p.click('#accs [data-v=""]').catch(() => {}); await p.click('[data-x=save]'); await p.waitForTimeout(500);
  const L = await p.evaluate(() => { const a = accountList().concat(owingList()).find(x => x.name === 'Bike loan'); return a && [a.owing.principal, a.owing.rate]; });
  eq(L, [17052400, 9.5], 'the loan amount and rate are kept');
  await p.evaluate(() => { closeSheet(); owingSheet(owingList().find(x => x.name === 'Bike loan').id); }); await p.waitForSelector('#oview');
  const sheet = await p.innerText('#oview'); ok(/Loan amount/.test(sheet) && /Interest and charges/.test(sheet) && /9.5% a year/.test(sheet), 'the loan shows its amount, the interest and charges, and the rate');
  await p.evaluate(() => { closeSheet(); put('assets', { id: 'bk', name: 'Two-wheeler', group: 'vehicle', currency: 'INR', qty: 0, karat: 24, code: '', cost: 17052400, value: 0, valueAt: 0, price: 0, priceAt: 0, live: false, boughtOn: '2021-07-03', soldOn: '', note: '', loanId: owingList().find(x => x.name === 'Bike loan').id, createdAt: 1 }); owingSheet(owingList().find(x => x.name === 'Bike loan').id); });
  await p.waitForSelector('#oview'); ok(/Taken for Two-wheeler/.test(await p.innerText('#oview')), 'and says which asset it was taken for');

  console.log('Assets and subscriptions');
  await p.evaluate(() => { closeSheet(); assetForm(null, 'house'); }); await p.waitForSelector('#g-place');
  ok(await p.$('#g-reg') === null, 'a house asks where it is, not for a registration number');
  await p.fill('#g-name', 'Flat'); await p.fill('#g-place', 'Chennai'); await p.click('#accs [data-v=""]'); await p.fill('#g-cost', '5000000'); await p.click('[data-x=save]'); await p.waitForSelector('#gview');
  ok(/Chennai/.test(await p.innerText('#gview')), 'the place shows on it');
  await p.evaluate(() => { closeSheet(); subForm(); }); await p.waitForSelector('#skinds');
  await p.fill('#s-name', 'Netflix'); await p.fill('#s-amount', '649'); await p.click('#skinds [data-v=entertainment]'); await p.click('[data-x=save]'); await p.waitForTimeout(400);
  eq(await p.evaluate(() => subList().find(x => x.name === 'Netflix').kind), 'entertainment', 'a subscription keeps its kind');
  await p.evaluate(() => { closeSheet(); location.hash = 'subscriptions'; route(); }); await p.waitForSelector('.sub');
  ok(/Entertainment/.test(await p.innerText('.sub')), 'and its row says what it is');
  eq(errors, [], 'no page errors');
  await b.close(); srv.close();
  if (failures.length) { console.log('\nFAIL', failures.length); process.exit(1); } console.log(`\nPASS (${pass})`);
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
