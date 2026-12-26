// A vehicle is bought in parts from several places: its own form, with each source an entry and the loan's share kept apart.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), errors = [];
  const { p } = await newDevice(b, URL, makeDrive(), { width: 390, height: 844 }); p.on('pageerror', e => errors.push(e.message));
  await p.evaluate(() => {
    put('accounts', { id: 'canara', name: 'Canara', type: 'bank', currency: 'INR', opening: 50000000, openingDate: '2021-01-01', createdAt: 1 });
    put('accounts', { id: 'wallet', name: 'Pocket cash', type: 'cash', currency: 'INR', opening: 5000000, openingDate: '2021-01-01', createdAt: 2 });
    put('accounts', { id: 'bikeloan', name: 'Bike loan', type: 'bank', currency: 'INR', opening: 0, openingDate: '2021-07-05', createdAt: 3, owing: { side: 'borrowed', group: 'emi', due: '', amount: 20234400, before: 20234400, note: '', emi: { amount: 843100, months: 24, first: '2021-08-05' } } });
    setViewCurrency('INR');
  });
  console.log('The Add asset form sends a vehicle to its own form');
  await p.evaluate(() => assetForm(null, 'gold')); await p.waitForSelector('#g-groups');
  await p.click('#g-groups [data-v=vehicle]'); await p.waitForSelector('#v-name');
  ok(await p.$('#v-price') !== null && await p.$('#v-reg') !== null && await p.$('#v-insured') === null, 'it asks for price and registration (insurance is a policy now)');
  ok(await p.$('#v-loans [data-v=bikeloan]') !== null, 'and offers the loans, including one that is paid off');

  console.log('Bought in parts');
  await p.fill('#v-name', 'Two-wheeler'); await p.fill('#v-reg', 'TN 01 AB 1234'); await p.fill('#v-price', '210524');
  await p.evaluate(() => { document.querySelector('#v-date').value = '2021-07-03'; });
  await p.click('[data-x=vsrc][data-v="0"]'); await p.click('.picker [data-v=canara]'); await p.fill('#v-amt0', '30000');
  await p.click('[data-x=vadd]'); await p.click('[data-x=vsrc][data-v="1"]');
  ok(!(await p.$$eval('.picker [data-v]', e => e.map(x => x.dataset.v))).includes('canara'), 'a second source cannot be the same account again');
  await p.click('.picker [data-v=wallet]'); await p.fill('#v-amt1', '10000');
  ok(/40,000/.test(await p.innerText('#v-sum')) && /1,70,524/.test(await p.innerText('#v-sum')), 'it says what is paid now and what is left: ' + (await p.innerText('#v-sum')));
  await p.click('#v-loans [data-v=bikeloan]');
  ok(/1,70,524/.test(await p.innerText('#vform')) && /paid by the loan/.test(await p.innerText('#vform')), 'the rest is said to be the loan’s share');
  await p.fill('#v-amt1', '999999'); await p.click('[data-x=save]'); await p.waitForTimeout(300);
  eq(await p.evaluate(() => assetList().length), 0, 'parts that add up to more than the price are refused');
  await p.fill('#v-amt1', '10000'); await p.click('[data-x=save]'); await p.waitForSelector('#gview');
  const R = await p.evaluate(() => { const a = assetList().find(x => x.name === 'Two-wheeler'), r = assetReport().find(x => x.id === a.id), c = costParts(r);
    return { cost: a.cost, reg: a.reg, loan: a.loanId, bought: r.bought, entries: bookEntries(PERSONAL_ID).filter(e => e.asset && e.asset.id === a.id).map(e => [e.accountId, e.amount, e.date]).sort(), c: [c.upfront, c.financed, c.price, c.interest, c.total] }; });
  eq(R.cost, 17052400, 'the loan’s share is kept as the vehicle’s own cost'); eq([R.reg, R.loan], ['TN 01 AB 1234', 'bikeloan'], 'registration and loan are kept');
  eq(R.entries, [['canara', 3000000, '2021-07-03'], ['wallet', 1000000, '2021-07-03']], 'each source is its own entry, on the day, from its own account');
  eq(R.bought, 21052400, 'the price is everything together');
  eq(R.c, [4000000, 17052400, 21052400, 3182000, 24234400], 'the interest stays apart from the price');
  eq(await p.evaluate(() => balanceOf('INR')), 50000000 + 5000000 - 4000000, 'only the money from accounts left them');
  ok(/TN 01 AB 1234/.test(await p.innerText('#gview')), 'the registration shows on the vehicle');

  console.log('No loan, all paid from one account');
  await p.evaluate(() => { closeSheet(); vehicleForm(); }); await p.waitForSelector('#v-name');
  await p.fill('#v-name', 'Scooter'); await p.fill('#v-price', '50000'); await p.click('[data-x=vsrc][data-v="0"]'); await p.click('.picker [data-v=canara]'); await p.fill('#v-amt0', '50000'); await p.click('[data-x=save]'); await p.waitForSelector('#gview');
  eq(await p.evaluate(() => { const a = assetList().find(x => x.name === 'Scooter'), r = assetReport().find(x => x.id === a.id); return [a.cost, r.bought, costParts(r)]; }), [0, 5000000, null], 'paid in full: no loan share, no breakdown');
  eq(errors, [], 'no page errors');
  await b.close(); srv.close();
  if (failures.length) { console.log('\nFAIL', failures.length); process.exit(1); } console.log(`\nPASS (${pass})`);
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
