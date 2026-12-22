// Contact details for friends and family, and the reminder / closure statement that goes out by WhatsApp or email from the phone's own apps.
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
    put('accounts', { id: 'bank', name: 'My bank', type: 'bank', currency: 'INR', opening: 10000000, openingDate: '', createdAt: now() }); setViewCurrency('INR');
    put('people', { id: 'kb', name: 'Kabir Rao', group: 'friends', createdAt: now(), phone: '98450 11223', phone2: '+44 7700 900123', email: 'kabir@example.com' });
    put('people', { id: 'nb', name: 'Nila Bose', group: 'family', createdAt: now() });
    put('accounts', { id: 'l1', name: 'Kabir Rao (bike)', type: 'bank', currency: 'INR', opening: 0, openingDate: '2026-09-01', createdAt: now(), owing: { side: 'lent', group: 'friends', due: '2026-12-05', amount: 3000000, before: 0, note: '' } });
    put('accounts', { id: 'l2', name: 'Nila Bose (laptop)', type: 'bank', currency: 'INR', opening: 0, openingDate: '2026-09-01', createdAt: now(), owing: { side: 'lent', group: 'family', due: '', amount: 1000000, before: 0, note: '' } });
    window.__links = []; document.addEventListener('click', e => { const a = e.target.closest('a[href]'); if (a) { e.preventDefault(); window.__links.push(a.href); } }, true);
  });
  const links = () => p.evaluate(() => window.__links.splice(0));

  console.log('Numbers and emails');
  eq(await p.evaluate(() => [waNumber('98450 11223'), waNumber('+44 7700 900123'), waNumber('00919845011223'), waNumber('12'), waNumber(''), mailOk('a@b.co'), mailOk('nope'), mailOk('a@b')]),
    ['919845011223', '447700900123', '919845011223', '', '', true, false, false], 'a number gets its country code, bad ones are refused');

  console.log('Adding contact details');
  await p.evaluate(() => personSheet('nb')); await p.waitForSelector('#pph');
  await p.fill('#pph', 'abc'); await p.click('[data-x=psave]');
  ok(/country code/i.test(await p.innerText('#toast')), 'a number that is not one is refused');
  await p.fill('#pph', '99000 55566'); await p.fill('#pem2', 'nope'); await p.click('[data-x=psave]');
  ok(/valid email/i.test(await p.innerText('#toast')), 'a bad email is refused');
  await p.fill('#pem2', 'nila@example.com'); await p.press('#pem2', 'Enter'); await p.waitForTimeout(150);
  eq(await p.evaluate(() => { const x = person('nb'); return [x.phone, x.email2, x.email, x.phone2]; }), ['99000 55566', 'nila@example.com', undefined, undefined], 'saved, and the empty ones are not kept');
  await p.evaluate(() => personSheet('nb')); await p.fill('#pph', ''); await p.click('[data-x=psave]'); await p.waitForTimeout(150);
  eq(await p.evaluate(() => person('nb').phone), undefined, 'clearing a number removes it');
  await p.evaluate(() => { const x = person('nb'); put('people', { ...x, phone: '99000 55566' }); });

  console.log('The list');
  await p.evaluate(() => { location.hash = 'people'; }); await p.waitForSelector('.prow');
  const row = id => p.$(`.prow:has([data-id="${id}"])`);
  ok(!!(await (await row('kb')).$('.reach')), 'a person with contact details shows the small icons');
  ok(/Overdue|overdue/i.test(await (await row('kb')).innerText()), 'a late lend shows as overdue on the row');
  ok(/30,000/.test(await (await row('kb')).innerText()), 'the amount still lent shows on the row');

  console.log('The reminder');
  await p.evaluate(() => { const r = owingReport().find(x => x.name === 'Kabir Rao (bike)'); sendSheet(r.id, 'reminder'); }); await p.waitForSelector('#sm-text');
  const txt = await p.inputValue('#sm-text');
  ok(/Hi Kabir Rao,/.test(txt) && /30,000/.test(txt) && /5 Dec 2026/.test(txt) && /Outstanding/.test(txt), 'the reminder names the person, the amount and the due date');
  eq(await p.$$eval('.layer [data-x=wa],.layer [data-x=mail]', e => e.map(x => x.dataset.x + ':' + x.dataset.v)), ['wa:919845011223', 'wa:447700900123', 'mail:kabir@example.com'], 'every number and email is offered, primary first');
  await p.fill('#sm-text', 'Hi Kabir, a nudge & thanks'); await p.click('.layer [data-x=wa] >> nth=0');
  eq(await links(), ['https://wa.me/919845011223?text=Hi%20Kabir%2C%20a%20nudge%20%26%20thanks'], 'WhatsApp opens with the edited message');
  await p.click('.layer [data-x=mail]');
  const m = (await links())[0] || '';
  ok(m.startsWith('mailto:kabir%40example.com?subject=') && /body=Hi%20Kabir/.test(m), 'email opens with a subject and the message');
  await p.click('.layer [data-x=x]'); await p.waitForTimeout(150);

  console.log('The closure statement');
  await p.evaluate(() => { put('entries', { id: 'rp', bookId: PERSONAL_ID, accountId: 'bank', type: 'income', desc: 'Back from Kabir', amount: 3000000, paidBy: me().id, split: {}, method: 'equal', date: '2026-11-01', cat: '🔁', note: '', createdAt: now(), owe: { id: 'l1', value: 3000000 } }); });
  ok(await p.evaluate(() => owingReport().find(x => x.name === 'Kabir Rao (bike)').settled), 'once everything is back the lend is settled');
  await p.evaluate(() => sendSheet(owingReport().find(x => x.name === 'Kabir Rao (bike)').id, 'closure')); await p.waitForSelector('#sm-text');
  const c = await p.inputValue('#sm-text');
  ok(/fully settled/.test(c) && /Statement: Kabir Rao \(bike\)/.test(c) && /Outstanding/.test(c) && /1\. 1 Nov 2026/.test(c), 'the closure says it is settled and lists each payment back: ' + c.replace(/\n/g, ' | '));
  await p.click('.layer [data-x=x]');

  console.log('Someone with no details yet');
  await p.evaluate(() => sendSheet(owingReport().find(x => x.name === 'Nila Bose (laptop)').id, 'reminder')); await p.waitForSelector('#sm-text');
  ok(!!(await p.$('.layer [data-x=copy]')), 'copying the message is always possible');
  await p.evaluate(() => { const l = person('nb'); put('people', { ...l, phone: undefined, email2: undefined }); }); await p.click('.layer [data-x=x]');
  await p.evaluate(() => sendSheet(owingReport().find(x => x.name === 'Nila Bose (laptop)').id, 'reminder')); await p.waitForSelector('#sm-text');
  ok(!!(await p.$('.layer [data-x=contact]')), 'with no details it offers to add them');
  await p.click('.layer [data-x=contact]'); await p.waitForSelector('#pph');
  eq(await p.inputValue('#pn'), 'Nila Bose', 'adding opens the person with the name filled in');

  await b.close(); srv.close();
  console.log(`\n${pass} passed, ${failures.length} failed`); if (failures.length) { console.log(failures.join('\n')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
