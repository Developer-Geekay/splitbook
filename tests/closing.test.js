// Closing is a switch with a day and an optional reason; every date picker can be cleared; money returned in another currency settles what was held.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), errors = [];
  const { p } = await newDevice(b, URL, makeDrive(), { width: 390, height: 844 }); p.on('pageerror', e => errors.push(e.message));
  const today = await p.evaluate(() => isoDay(Date.now()));
  await p.evaluate(() => {
    put('accounts', { id: 'bank', name: 'Main bank', type: 'bank', currency: 'INR', opening: 1000000, openingDate: '2026-01-01', createdAt: 1 });
    put('accounts', { id: 'old', name: 'Old bank', type: 'bank', currency: 'INR', opening: 500000, openingDate: '2026-01-01', createdAt: 2 });
    put('accounts', { id: 'legacy', name: 'Legacy bank', type: 'bank', currency: 'INR', opening: 300000, openingDate: '2026-01-01', closedOn: '2026-03-01', createdAt: 3 });
    put('accounts', { id: 'sar', name: 'Riyadh bank', type: 'bank', currency: 'SAR', opening: 0, openingDate: '2026-01-01', createdAt: 4 });
  });

  console.log('Closing an account with the switch');
  eq(await p.evaluate(() => [isClosed(accountById('old')), isClosed(accountById('legacy'))]), [false, true], 'an account is open until switched; an older one with only a day is closed');
  await p.evaluate(() => accountSheet('old')); await p.waitForSelector('#ac-closed');
  eq(await p.$$eval('#ac-on', e => e.length), 0, 'the day and reason appear only once it is switched on');
  await p.check('#ac-closed'); await p.waitForSelector('#ac-on');
  eq(await p.$eval('#ac-on', e => e.value), today, 'the closing day starts as today');
  ok(await p.$eval('#ac-on', e => e.hasAttribute('data-required')), 'and the day cannot be cleared while it is closed');
  await p.fill('#ac-why', 'Moved to another bank'); await p.click('[data-x=asave]'); await p.waitForTimeout(300);
  eq(await p.evaluate(() => { const a = accountById('old'); return [a.closed, a.closedOn, a.closeNote, isClosed(a)]; }), [true, today, 'Moved to another bank', true], 'saved as closed, with the day and reason');
  eq(await p.evaluate(() => accountBalances()['old'] !== undefined && balanceOf('INR') === 1000000), true, 'what is left in a closed account is not counted');
  await p.evaluate(() => accountSheet('old')); await p.waitForSelector('#ac-closed');
  eq(await p.$eval('#ac-closed', e => e.checked), true, 'reopening the form shows it switched on');
  await p.uncheck('#ac-closed'); await p.click('[data-x=asave]'); await p.waitForTimeout(300);
  eq(await p.evaluate(() => { const a = accountById('old'); return [a.closed, a.closedOn, a.closeNote, isClosed(a)]; }), [undefined, undefined, undefined, false], 'switching it off opens it again and forgets the day and reason');
  eq(await p.evaluate(() => balanceOf('INR')), 1500000, 'its money counts again');

  console.log('Every date field can be cleared');
  await p.evaluate(() => { closeSheet(); owingForm(null, 'lent'); }); await p.waitForSelector('#o-due');
  await p.evaluate(() => { const i = document.querySelector('#o-due'); i.value = '2027-01-05'; });
  await p.click('#o-due'); await p.waitForSelector('.dp');
  ok(await p.$('.dp [data-x=clear]') !== null, 'the picker has a Clear button');
  await p.click('.dp [data-x=clear]'); await p.waitForTimeout(200);
  eq(await p.$eval('#o-due', e => e.value), '', 'Clear empties the field');
  await p.evaluate(() => { closeSheet(); entrySheet(); }); await p.waitForSelector('#edt');
  await p.click('#edt'); await p.waitForSelector('.dp');
  eq(await p.$$eval('.dp [data-x=clear]', e => e.length), 0, 'a date that must have a value (the entry’s own) has no Clear');
  await p.click('.dp [data-x=no]'); await p.waitForTimeout(200);

  console.log('Money returned in another currency');
  await p.evaluate(() => {
    closeSheet(); put('people', { id: 'raj', name: 'Raj', group: 'friends', createdAt: 5 });
    put('entries', { id: 'out1', bookId: PERSONAL_ID, type: 'transfer', desc: 'To Raj', amount: 100000, toAmount: 100000, paidBy: me().id, split: {}, method: 'equal', date: '2026-12-01', cat: '🔁', note: '', createdAt: 6, accountId: 'sar', with: 'raj', dir: 'out', purpose: 'holding' });
  });
  eq(await p.evaluate(() => heldWith().per.raj), { SAR: 100000 }, 'SAR 1,000 sent: SAR 1,000 is held');
  await p.evaluate(() => entrySheet(null, { type: 'transfer', kind: 'person', dir: 'in', personId: 'raj', accountId: 'bank' }, PERSONAL_ID));
  await p.waitForSelector('#ea');
  const hasChip = await p.$('[data-x=heldcur][data-v=SAR]');
  ok(!!hasChip, 'receiving in an INR account offers to settle what he holds in SAR');
  await p.fill('#ea', '22000'); await p.click('[data-x=heldcur][data-v=SAR]'); await p.waitForSelector('#ehv');
  await p.fill('#ea', '22000'); await p.fill('#ehv', '1000');
  await p.click('[data-x=save]'); await p.waitForTimeout(300);
  eq(await p.evaluate(() => heldWith().per.raj), { SAR: 0 }, 'INR 22,000 back, counted as SAR 1,000, leaves nothing held');
  eq(await p.evaluate(() => { const e = Object.values(S.doc.entries).find(x => x.dir === 'in'); return [e.amount, e.heldCur, e.heldAmt]; }), [2200000, 'SAR', 100000], 'the entry keeps what moved and what it counts for');
  eq(await p.evaluate(() => balanceOf('INR')), 1500000 + 2200000 + 0, 'the INR account got the INR money');
  console.log('The same switch on subscriptions, assets and loans');
  await p.evaluate(() => {
    closeSheet();
    put('subs', { id: 'sb', name: 'Streaming', currency: 'INR', amount: 64900, unit: 'month', every: 1, next: isoDay(Date.now() + 5 * 864e5), remind: 3, accountId: 'bank', match: '', note: '', closedOn: '', history: [], createdAt: 1 });
    put('assets', { id: 'as', name: 'Gold ring', group: 'gold', currency: 'INR', qty: 5, karat: 22, cost: 3000000, live: false, price: 0, priceAt: 0, value: 3200000, valueAt: 1, code: '', boughtOn: '2026-01-01', soldOn: '', note: '', createdAt: 1 });
    put('accounts', { id: 'ln', name: 'Meena', type: 'bank', currency: 'INR', opening: 0, openingDate: '2026-02-01', createdAt: 1, owing: { side: 'lent', group: 'friends', due: '', amount: 500000, before: 0, note: '' } });
    subForm('sb');
  });
  await p.waitForSelector('#sc-closed'); await p.check('#sc-closed'); await p.waitForSelector('#sc-on'); await p.fill('#sc-why', 'Too costly'); await p.click('[data-x=save]'); await p.waitForTimeout(300);
  eq(await p.evaluate(() => { const x = subById('sb'); return [x.closedOn, x.history.map(h => [h.type, h.note])]; }), [today, [['closed', 'Too costly']]], 'a subscription closes with its day and reason, kept in its history');
  await p.evaluate(() => { closeSheet(); subForm('sb'); }); await p.waitForSelector('#sc-closed'); await p.uncheck('#sc-closed'); await p.click('[data-x=save]'); await p.waitForTimeout(300);
  eq(await p.evaluate(() => { const x = subById('sb'); return [x.closedOn, x.history.map(h => h.type)]; }), ['', ['closed', 'reopened']], 'and switching it off reopens it');
  await p.evaluate(() => { closeSheet(); assetForm('as'); }); await p.waitForSelector('#g-c-closed'); await p.check('#g-c-closed'); await p.waitForSelector('#g-c-on'); await p.fill('#g-c-why', 'Gifted'); await p.click('[data-x=save]'); await p.waitForTimeout(300);
  eq(await p.evaluate(() => { const x = assetById('as'); return [x.soldOn, x.closeNote]; }), [today, 'Gifted'], 'an asset closes with its day and reason');
  await p.evaluate(() => { closeSheet(); owingForm('ln'); }); await p.waitForSelector('#oc-closed'); await p.check('#oc-closed'); await p.waitForSelector('#oc-on'); await p.fill('#oc-why', 'Forgiven'); await p.click('[data-x=save]'); await p.waitForTimeout(300);
  eq(await p.evaluate(() => { const r = owingReport().find(x => x.id === 'ln'); return [r.settled, r.a.owing.closedOn, r.a.owing.closeNote, owingTotals('INR').lent]; }), [true, today, 'Forgiven', 0], 'a loan switched to closed is settled and no longer counted');
  console.log('A vehicle bought with a down payment and a loan that is now paid off');
  await p.evaluate(() => {
    closeSheet();
    put('accounts', { id: 'bikeloan', name: 'Bike loan', type: 'bank', currency: 'INR', opening: 0, openingDate: '2021-07-05', createdAt: 1, owing: { side: 'borrowed', group: 'emi', due: '', amount: 20000000, before: 20000000, note: '', emi: { amount: 1000000, months: 20, first: '2021-08-05' } } });
    put('entries', { id: 'dp1', bookId: PERSONAL_ID, accountId: 'bank', type: 'expense', desc: 'Down payment', amount: 4000000, paidBy: me().id, split: { [me().id]: 4000000 }, method: 'equal', date: '2021-07-03', cat: '🧾', note: '', createdAt: 1, asset: { id: 'bike' } });
    put('assets', { id: 'bike', name: 'Two-wheeler', group: 'vehicle', currency: 'INR', qty: 0, karat: 24, code: '', cost: 17000000, value: 0, valueAt: 0, price: 0, priceAt: 0, live: false, boughtOn: '2021-07-03', soldOn: '', note: '', loanId: 'bikeloan', createdAt: 1 });
  });
  eq(await p.evaluate(() => { const r = assetReport().find(x => x.id === 'bike'); return [r.bought, owingReport().find(x => x.id === 'bikeloan').settled, !!loanOnAsset(r), !!paidLoanOf(r)]; }), [21000000, true, false, true], 'the vehicle costs the loan plus the down payment, and its paid-off loan is found');
  await p.evaluate(() => assetSheet('bike')); await p.waitForSelector('#gview');
  ok(/Loan paid off/.test(await p.innerText('#gview')) && /Bike loan/.test(await p.innerText('#gview')), 'the vehicle shows its paid-off loan');
  const cp = await p.evaluate(() => costParts(assetReport().find(x => x.id === 'bike')));
  eq([cp.upfront, cp.financed, cp.price, cp.interest, cp.total], [4000000, 17000000, 21000000, 3000000, 24000000], 'it tells the price apart from the interest: 40,000 up front + 1,70,000 financed = 2,10,000, plus 30,000 interest = 2,40,000');
  ok(/Total it cost you/.test(await p.innerText('#gview')) && /Interest and charges/.test(await p.innerText('#gview')), 'and shows the breakdown');
  await p.evaluate(() => { closeSheet(); assetForm('bike'); }); await p.waitForSelector('#g-loans');
  ok(/Bike loan · Paid off/.test(await p.innerText('#g-loans')), 'a paid-off loan can still be chosen for a vehicle');
  eq(errors, [], 'no page errors');
  await b.close(); srv.close();
  if (failures.length) { console.log('\nFAIL', failures.length); process.exit(1); } console.log(`\nPASS (${pass})`);
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
