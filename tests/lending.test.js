// Lending with a plan: one time, in parts, or whenever. Part payments move the plan, show how much is back, and the rest can be forgiven.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice, ownMenu, ownWho } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);
const item = name => { const r = owingReport().find(x => x.name === name); return r && { given: r.given, back: r.returned, left: r.outstanding, settled: r.settled, parts: r.emi && [r.emi.paid, r.emi.months], due: r.due, payments: r.payments, forgiven: r.a.owing.forgiven || 0 }; };

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch();
  const { p } = await newDevice(b, URL, makeDrive(), { width: 420, height: 900 });
  await p.evaluate(() => { put('accounts', { id: 'bank', name: 'My bank', type: 'bank', currency: 'INR', opening: 10000000, openingDate: '', createdAt: now() }); setViewCurrency('INR'); });
  const day = n => p.evaluate(n => isoDay(Date.now() + n * 864e5), n);
  const save = async () => { await p.click('.overlay [data-x=save]'); await p.waitForTimeout(150); };
  const open = async () => { await p.evaluate(() => { location.hash = 'assets'; }); await p.waitForSelector('[data-act=add-asset]'); await p.click('[data-act=add-asset]'); await p.click('.overlay [data-x=lent]'); };

  console.log('How will it come back?');
  await open();
  eq(await p.$$eval('#o-plan .pc', e => e.map(x => x.textContent.trim())), ['One time', 'In parts', 'Whenever'], 'the form asks, with three answers');
  ok(!!(await p.$('#o-due')), 'one time (the first) asks for a date');
  await p.click('#o-plan [data-v=whenever]'); ok(!(await p.$('#o-due')) && !(await p.$('#o-each')), 'whenever asks for no date and no parts');
  await p.click('#o-plan [data-v=parts]'); ok(!!(await p.$('#o-each')) && !!(await p.$('#o-first')) && !(await p.$('#o-due')), 'in parts asks for each part and the first one');
  await ownWho(p, 'Sathish'); await p.click('.overlay [data-x=acc][data-v=bank]'); await p.fill('#o-amount', '150000');
  await save(); ok(/enter an amount/i.test(await p.innerText('#toast')), 'a plan of parts needs the amount of a part');
  await p.fill('#o-each', '30000'); await p.fill('#o-first', await day(30));
  ok(/5 parts · the last on/.test(await p.innerText('#o-parts')), 'it says how many parts that is, and when the last is expected: ' + await p.innerText('#o-parts'));
  await save();
  eq(await p.evaluate(item, 'Sathish'), { given: 15000000, back: 0, left: 15000000, settled: false, parts: [0, 5], due: await day(30), payments: 0, forgiven: 0 }, 'saved as five parts, the first one expected on that day');
  ok(/0 of 5 parts back/.test(await p.innerText('main')), 'the list says how many parts are back');

  console.log('A part, and another');
  await p.click('[data-act=open-owing]:has-text("Sathish")');
  ok(/Record repayment/.test(await p.innerText('.overlay')) && !/Pay instalment/.test(await p.innerText('.overlay')), 'the button says Record repayment, not Pay instalment');
  await p.click('.overlay [data-x=back]');
  eq(await p.$$eval('#m-quick .pc', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim())), ['Full ₹1,50,000.00', 'Half ₹75,000.00'], 'Full and Half are offered');
  eq(await p.inputValue('#m-amount'), '30000.00', 'the amount starts at one part');
  await p.click('#m-quick [data-x=fill]:has-text("Half")'); eq(await p.inputValue('#m-amount'), '75000.00', 'Half fills half of what is left');
  await p.fill('#m-amount', '20000'); await save();
  await p.waitForSelector('#oview'); const t1 = await p.innerText('#oview');
  ok(/1 payment back/.test(t1) && !!(await p.$('#oview .bar')), 'it shows a bar and one payment back');
  eq(await p.evaluate(item, 'Sathish'), { given: 15000000, back: 2000000, left: 13000000, settled: false, parts: [0, 5], due: await day(30), payments: 1, forgiven: 0 }, 'a part smaller than the plan leaves the plan where it was');
  await p.click('#oview [data-x=back]'); await p.fill('#m-amount', '20000'); await save(); await p.waitForSelector('#oview');
  eq(await p.evaluate(item, 'Sathish'), { given: 15000000, back: 4000000, left: 11000000, settled: false, parts: [1, 5], due: await p.evaluate(() => addMonthsTo(owingReport().find(x => x.name === 'Sathish').a.owing.emi.first, 1)), payments: 2, forgiven: 0 }, 'the second adds up to a whole part: the plan moves on one month');

  console.log('Lending more, and forgiving the rest');
  await ownMenu(p, 'more'); await p.fill('#m-amount', '30000'); await save(); await p.waitForSelector('#oview');
  eq(await p.evaluate(() => owingReport().find(x => x.name === 'Sathish').emi.months), 6, 'lending more adds a part to the plan');
  await p.click('#oview [data-x=menu]'); ok(/Forgive the rest/.test(await p.innerText('.picker')), 'the rest can be forgiven'); await p.click('.picker [data-x=x]');
  const before = await p.evaluate(() => balanceOf('INR'));
  await ownMenu(p, 'forgive'); await p.waitForSelector('.confirm, [data-x=ok], .overlay [data-x=yes]', { timeout: 2000 }).catch(() => {});
  await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => /^Forgive$/.test(x.textContent.trim())); b && b.click(); }); await p.waitForTimeout(300);
  eq(await p.evaluate(item, 'Sathish').then(r => [r.settled, r.left, r.forgiven]), [true, 0, 14000000], 'forgiving writes off what was left and settles it');
  eq(await p.evaluate(() => balanceOf('INR')), before, 'no account balance changes');
  ok(/Forgiven/.test(await p.innerText('#oview')), 'the sheet says what was forgiven');
  await p.click('#toast button'); await p.waitForTimeout(200);
  eq(await p.evaluate(item, 'Sathish').then(r => [r.settled, r.forgiven]), [false, 0], 'Undo brings it back');

  console.log('One time keeps working');
  await p.evaluate(() => closeSheet()); await open(); await ownWho(p, 'Ravi'); await p.fill('#o-amount', '5000'); await p.fill('#o-due', await day(10)); await save();
  eq(await p.evaluate(item, 'Ravi'), { given: 500000, back: 0, left: 500000, settled: false, parts: null, due: await day(10), payments: 0, forgiven: 0 }, 'one time with a due date is as before');
  await p.evaluate(() => closeSheet()); await open(); await p.click('#o-plan [data-v=whenever]'); await ownWho(p, 'Deepan'); await p.fill('#o-amount', '700'); await save();
  eq(await p.evaluate(item, 'Deepan').then(r => [r.due, r.parts]), ['', null], 'whenever has no due date and no plan');
  console.log('Editing a plan');
  await p.evaluate(() => closeSheet()); await p.evaluate(() => owingForm(owingReport().find(x => x.name === 'Sathish').id));
  eq(await p.evaluate(() => [document.querySelector('#o-plan .on').dataset.v, document.querySelector('#o-each').value]), ['parts', '30000.00'], 'it opens with the plan filled in');
  await p.fill('#o-each', '50000'); await save();
  eq(await p.evaluate(item, 'Sathish').then(r => r.parts), [0, 4], 'a bigger part means fewer parts, counted again from what is back');

  console.log('Several lends to one person');
  await p.evaluate(() => closeSheet());
  await p.evaluate(() => {
    for (const [id, name, amt] of [['d1', 'Dilip (HDFC loan)', 4000000], ['d2', 'Dilip (2024)', 1000000], ['d3', 'Anu', 300000]])
      put('accounts', { id, name, type: 'bank', currency: 'INR', opening: 0, openingDate: '2026-06-01', createdAt: now(), owing: { side: 'lent', group: 'friends', due: '', amount: amt, before: id === 'd2' ? 250000 : 0, note: '' } });
  });
  await p.evaluate(() => { location.hash = 'assets'; route(); }); await p.waitForSelector('[data-act=open-lender]');
  eq(await p.$$eval('[data-act=open-lender]', e => e.map(x => x.querySelector('b').textContent)), ['Dilip'], 'lends to the same person are one row, named without the brackets');
  const row = await p.innerText('[data-act=open-lender]'); ok(/2 lends/.test(row) && /₹?\s*47,500/.test(row), 'with how many, and what is left in all: ' + row.replace(/\n+/g, ' | '));
  ok(!!(await p.$('[data-act=open-owing]:has-text("Anu")')), 'one lend stays a row of its own');
  await p.click('[data-act=open-lender]'); await p.waitForSelector('#pview');
  eq(await p.$$eval('#pview [data-act=open-owing] b', e => e.map(x => x.textContent).sort()), ['Dilip (2024)', 'Dilip (HDFC loan)'], 'the sheet lists each lend');
  ok(/Lent in all/.test(await p.innerText('#pview')) && /50,000/.test(await p.innerText('#pview')), 'and the total lent');
  await p.click('#pview [data-act=open-owing]:has-text("2024")'); await p.waitForSelector('#oview'); ok(/Dilip \(2024\)/.test(await p.innerText('#oview')), 'tapping one opens it');
  await p.evaluate(() => closeSheet()); await p.evaluate(() => { location.hash = 'assets'; route(); }); await p.waitForSelector('[data-act=add-asset]');
  ok((await p.$$eval('.sec-row .link', e => e.length)) === 0 && (await p.$$eval('[data-act=add-asset]', e => e.length)) === 1, 'one Add button, at the top; the sections have none');
  await p.click('[data-act=add-asset]'); ok(/Lent/.test(await p.innerText('.overlay .more-list')), 'and the Add asset popup lists Lent'); await p.evaluate(() => closeSheet());
  eq(await p.evaluate(() => 0), 0, 'done');
  console.log(failures.length ? '\nLENDING FAIL\n' + failures.join('\n') : `\nLENDING PASS (${pass} checks)`);
  process.exit(failures.length ? 1 : 0);
})();
