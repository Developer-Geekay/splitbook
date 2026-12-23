// Lending to or borrowing from a friend or family member: pick the person from Friends & family instead of typing a name.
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
    [['asha', 'Asha Verma', 'friends'], ['ravi', 'Ravi Kumar', 'friends'], ['papa', 'Papa', 'family']].forEach(([id, name, group]) => put('people', { id, name, group, createdAt: now() }));
    for (let i = 0; i < 9; i++) put('people', { id: 'x' + i, name: 'Colleague ' + i, group: 'friends', createdAt: now() });
    location.hash = 'assets';
  });
  await p.waitForSelector('[data-act=add-asset]');
  const save = async () => { await p.click('.overlay [data-x=save]'); await p.waitForTimeout(250); };
  const peopleCount = () => p.evaluate(() => contacts().length);

  console.log('Picking a person');
  await p.click('[data-act=add-asset]'); await p.click('.overlay [data-x=lent]');
  ok(!await p.$('#o-name'), 'with people on file the form shows a picker, not a free-text name');
  ok(/Choose a person/.test(await p.innerText('.overlay [data-x=person]')), 'which says to choose a person');
  await p.click('.overlay [data-x=person]');
  ok(await p.$('.picker .pk-q') !== null, 'a long list of people has a search box');
  eq(await p.$$eval('.picker .cur-row', e => e.slice(0, 1).map(x => x.textContent.trim().replace(/\s+/g, ' '))), ['Add a new person'], 'the first row adds a new person');
  await p.fill('.picker .pk-q', 'ravi'); await p.waitForTimeout(100);
  eq(await p.$$eval('.picker .cur-row:not([hidden])', e => e.length), 1, 'searching narrows the list');
  await p.click('.picker .cur-row:not([hidden])');
  ok(/Ravi Kumar/.test(await p.innerText('.overlay [data-x=person]')), 'the chosen person shows in the field');
  await p.fill('#o-what', 'Bike repair'); await p.click('.overlay [data-x=acc][data-v=bank]'); await p.fill('#o-amount', '3000'); await save();
  const rec = await p.evaluate(() => { const a = owingList().find(x => /Ravi/.test(x.name)); return a && { name: a.name, person: a.owing.person, group: a.owing.group }; });
  eq(rec, { name: 'Ravi Kumar (Bike repair)', person: 'ravi', group: 'friends' }, 'the record is named for the person, with what it was for, and linked by id');
  eq(await p.evaluate(() => personOwing('ravi').length), 1, 'the person owns that lend');
  eq(await peopleCount(), 12, 'no duplicate person was created');

  console.log('Family and a new person');
  await p.click('[data-act=add-asset]'); await p.click('.overlay [data-x=lent]'); await p.click('.overlay [data-x=person]'); await p.fill('.picker .pk-q', 'papa'); await p.click('.picker .cur-row:not([hidden])');
  await p.click('.overlay [data-x=acc][data-v=bank]'); await p.fill('#o-amount', '100'); await save();
  eq(await p.evaluate(() => owingList().find(x => x.owing.person === 'papa').owing.group), 'family', 'picking a family member files the lend under family');
  await p.click('[data-act=add-asset]'); await p.click('.overlay [data-x=lent]'); await p.click('.overlay [data-x=person]'); await p.click('.picker [data-v=__new]');
  ok(await p.$('#o-name') !== null && /Choose from my people/.test(await p.innerText('.overlay')), 'adding a new person shows a name field and a way back');
  await p.fill('#o-name', 'Zoya Ali'); await p.click('.overlay [data-x=acc][data-v=bank]'); await p.fill('#o-amount', '800'); await save();
  eq(await peopleCount(), 13, 'saving creates the person in Friends & family');
  const z = await p.evaluate(() => { const a = owingList().find(x => /Zoya/.test(x.name)); const c = contacts().find(x => x.name === 'Zoya Ali'); return a && c && a.owing.person === c.id; });
  ok(z, 'and links the lend to them');

  console.log('Editing');
  await p.click('[data-act=open-owing]:has-text("Ravi Kumar")');
  await p.click('#oview [data-x=menu]'); await p.click('.picker [data-v=edit]');
  ok(/Ravi Kumar/.test(await p.innerText('.overlay [data-x=person]')), 'editing preselects the person');
  eq(await p.inputValue('#o-what'), 'Bike repair', 'and what it was for');
  await p.fill('#o-what', 'Repairs'); await save();
  eq(await p.evaluate(() => owingList().find(x => x.owing.person === 'ravi').name), 'Ravi Kumar (Repairs)', 'changing what it was for renames the record');
  eq(await peopleCount(), 13, 'editing adds no one');

  console.log('Loans are not tied to a person');
  await p.evaluate(() => { location.hash = 'liabilities'; }); await p.waitForSelector('[data-act=add-liability]');
  await p.evaluate(() => owingForm(null, 'borrowed')); await p.click('#o-groups [data-v=loan]');
  ok(await p.$('#o-name') !== null && !await p.$('[data-x=person]'), 'a loan keeps a free-text name');

  await b.close(); srv.close();
  console.log(`\n${pass} passed, ${failures.length} failed`); if (failures.length) { console.log(failures.join('\n')); process.exit(1); }
})().catch(e => { console.error('FAIL', e); process.exit(1); });
