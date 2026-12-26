// Insurance: policies that cover assets and people, premiums as ordinary expenses linked one by one, renewals and reminders.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

function seed() {
  const acc = (id, name, type, currency, opening) => put('accounts', { id, name, type, currency, opening, openingDate: '', createdAt: now() });
  acc('bank', 'My bank', 'bank', 'INR', 10000000);
  const M = me().id, D = n => isoDay(Date.now() - n * 864e5);
  put('entries', { id: 'pr1', bookId: 'my-money', accountId: 'bank', type: 'expense', desc: 'ACKO GENERAL INS', amount: 1200000, paidBy: M, split: { [M]: 1200000 }, method: 'equal', date: D(20), cat: '🧾', note: '', createdAt: now() });
  put('entries', { id: 'lunch', bookId: 'my-money', accountId: 'bank', type: 'expense', desc: 'Lunch', amount: 25000, paidBy: M, split: { [M]: 25000 }, method: 'equal', date: D(1), cat: '🧾', note: '', createdAt: now() });
  put('assets', { id: 'car', name: 'Swift', group: 'vehicle', currency: 'INR', cost: 0, value: 50000000, qty: 0, boughtOn: '', createdAt: now() });
  put('people', { id: 'mum', name: 'Mum', createdAt: now() });
  setViewCurrency('INR');
}
const money = () => ({ n: live('entries').length, bank: accountBalances().bank });
const pol = name => { const r = polReport().find(x => x.p.name === name); return r && { state: r.state, next: r.next, paid: r.paid.map(e => e.id), yearly: polYearly(r.p), covers: r.p.covers.map(c => c.k + ':' + c.id) }; };

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const { p } = await newDevice(b, URL, makeDrive()); devs.push(p);
  await p.evaluate(seed);
  const day = n => p.evaluate(n => isoDay(Date.now() + n * 864e5), n);
  const save = () => p.click('.overlay [data-x=save]'), toast = () => p.innerText('#toast');

  console.log('Adding a policy');
  const m0 = await p.evaluate(money);
  await p.evaluate(() => { location.hash = 'insurance'; }); await p.click('[data-act=add-policy]');
  await save(); ok(/enter a name/i.test(await toast()), 'a name is needed');
  await p.fill('#pf-name', 'Car comprehensive'); await p.fill('#pf-insurer', 'Acko'); await p.fill('#pf-cover', '500000'); await p.fill('#pf-amount', '12000');
  await p.click('#pcovers [data-k=asset][data-v=car]'); await p.click('#pcovers [data-k=person][data-v=mum]');
  await p.fill('#pf-next', await day(10)); await p.click('#pform [data-x=premind][data-v="15"]'); await save();
  await p.waitForSelector('#pview');
  eq(await p.evaluate(money), m0, 'adding a policy records no money');
  eq(await p.evaluate(pol, 'Car comprehensive').then(s => [s.state, s.next, s.yearly, s.covers]), ['due', await day(10), 1200000, ['asset:car', 'person:mum']], 'it is due within its reminder window and covers the car and a person');
  await p.evaluate(() => closeSheet());
  ok(/Due soon/.test(await p.innerText('main')) && /Car comprehensive/.test(await p.innerText('#polcost, main')), 'the page lists it under Due soon');
  ok(/12,000(\.00)? a year/.test(await p.innerText('#polcost')), 'and totals the yearly premium');

  console.log('Premiums');
  await p.click('[data-act=open-policy]');
  ok(/Possible payments · 1/i.test(await p.innerText('#pview')), 'the insurer text on a bank entry finds it');
  eq(await p.$$eval('#pview [data-x=linkall]', e => e.length), 0, 'there is no link-all button');
  await p.click('#pview [data-x=link][data-v=pr1]');
  eq(await p.evaluate(pol, 'Car comprehensive').then(s => s.paid), ['pr1'], 'it is linked on its own');
  eq(await p.evaluate(money), m0, 'and counted only once');
  await p.click('#toast button'); eq((await p.evaluate(pol, 'Car comprehensive')).paid, [], 'the link can be undone');
  await p.click('#pview [data-x=pay]'); await p.fill('#p-amount', '12000'); await p.click('#ppay [data-x=add]'); await p.waitForSelector('#pview');
  const r = await p.evaluate(pol, 'Car comprehensive'); eq([r.paid.length, r.state], [1, 'ok'], 'recording a premium adds an expense and moves the renewal on');
  eq(await p.evaluate(() => polReport()[0].next > isoDay(Date.now() + 300 * 864e5)), true, 'a year ahead');
  await p.evaluate(() => closeSheet());
  await p.evaluate(() => { location.hash = 'transactions'; }); await p.waitForSelector('.tx');
  ok(/Insurance/.test(await p.innerText('.tx:has-text("Car comprehensive")')), 'transactions show the premium under Insurance');

  console.log('Links to what it covers');
  await p.evaluate(() => assetSheet('car'));
  ok(/Insurance/.test(await p.innerText('#gview')) && /Car comprehensive/.test(await p.innerText('#gview')), 'the car shows the policy that covers it');
  await p.click('#gview [data-x=pol-open]'); await p.waitForSelector('#pview'); ok(await p.isVisible('#pview'), 'and opens it');
  await p.evaluate(() => closeSheet());
  ok(/Covered by/.test(await p.evaluate(() => personInsurance('mum'))), 'a covered person shows "Covered by"');
  await p.evaluate(() => { S.ui.with = 'mum'; location.hash = 'transactions'; render(); });
  ok(/Car comprehensive/.test(await p.innerText('.person-card')), 'on their page');
  await p.evaluate(() => assetSheet('car')); await p.click('#gview [data-x=pol-add]');
  ok(await p.inputValue('#pf-name') === 'Swift', 'Add insurance from an asset starts a policy for it');
  await p.click('#pform [data-x=close]');

  console.log('Reminders');
  eq(await p.evaluate(() => dueItems().filter(i => i.kind === 'pol').length), 0, 'a paid-up policy is not nagging');
  await p.evaluate(() => { const x = polList()[0]; put('policies', { ...x, next: isoDay(Date.now() + 3 * 864e5) }); S.doc.entries && live('entries').filter(e => e.pol).forEach(e => del('entries', e.id)); });
  eq(await p.evaluate(() => [dueItems().some(i => i.kind === 'pol'), polAlerts().length]), [true, 1], 'a due policy appears in reminders and alerts');

  console.log('Closing');
  await p.evaluate(() => { location.hash = 'insurance'; }); await p.click('[data-act=open-policy]'); await p.click('#pview [data-x=edit]');
  await p.check('#pc-closed'); await p.fill('#pc-why', 'Sold the car'); await save();
  eq(await p.evaluate(pol, 'Car comprehensive').then(s => s.state), 'closed', 'the Closed switch closes it');
  eq(await p.evaluate(() => [dueItems().some(i => i.kind === 'pol'), polAlerts().length]), [false, 0], 'and stops its reminders');
  await p.evaluate(() => closeSheet());
  ok(/Closed/.test(await p.innerText('main')), 'it moves under Closed');

  console.log('Data');
  eq(await p.evaluate(() => { const c = cleanRecord('policies', 'x', { name: 'A', type: 'bogus', covers: [{ k: 'x', id: 'a' }, { k: 'asset', id: 'ok' }], unit: 'week', cover: -5 }); return [c.type, c.covers, c.unit, c.cover]; }), ['other', [{ k: 'asset', id: 'ok' }], '', 0], 'a damaged policy is cleaned');
  await p.evaluate(() => { const d = S.doc; delete d.policies; if (!d.policies) d.policies = {}; });
  await b.close(); srv.close();
  console.log(`\n${pass} passed, ${failures.length} failed`); if (failures.length) { console.log(failures.join('\n')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
