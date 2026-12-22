// Lending, borrowing and repaying look for an entry already recorded (same amount, direction and near date) and offer to link it;
// and a person's page shows what was lent to or borrowed from them, with their mobile and email.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

function seed() {
  put('accounts', { id: 'bank', name: 'My bank', type: 'bank', currency: 'INR', opening: 10000000, openingDate: '', createdAt: now() });
  const e = (id, type, desc, amount, days) => put('entries', { id, bookId: 'my-money', accountId: 'bank', type, desc, amount, paidBy: me().id, split: type === 'income' ? {} : { [me().id]: amount }, method: 'equal', date: isoDay(Date.now() - days * 864e5), cat: '🧾', note: '', createdAt: now() });
  e('out3k', 'expense', 'UPI TO ANU', 300000, 2); e('far', 'expense', 'Old payment', 700000, 30); e('back1k', 'income', 'IMPS FROM ANU', 100000, 1);
  put('people', { id: 'anu', name: 'Anu', group: 'friends', createdAt: now() });
  setViewCurrency('INR');
}
const n = p => p.evaluate(() => live('entries').filter(e => e.bookId === PERSONAL_ID).length);

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const { p } = await (async () => { const d = await newDevice(b, URL, makeDrive()); devs.push(d); return d; })();
  await p.evaluate(seed);
  await p.evaluate(() => { location.hash = 'assets'; }); await p.waitForSelector('[data-act=add-asset]');
  const form = async amount => { await p.click('[data-act=add-asset]'); await p.click('.overlay [data-x=lent]'); await p.fill('#o-name', 'Anu'); await p.click('.overlay [data-x=acc][data-v=bank]'); await p.fill('#o-amount', amount); await p.click('.overlay [data-x=save]'); };

  console.log('Lending: an entry that is already there');
  const before = await n(p), bal = await p.evaluate(() => accountBalances().bank);
  await form('3000'); await p.waitForSelector('.picker');
  ok(/UPI TO ANU/.test(await p.innerText('.picker')) && !/Old payment/.test(await p.innerText('.picker')), 'the matching entry is offered, not an older or different one');
  await p.click('.picker [data-v=out3k]'); await p.waitForSelector('[data-act=open-owing]:has-text("Anu")');
  eq(await p.evaluate(() => { const e = S.doc.entries.out3k, r = owingReport().find(x => x.name === 'Anu'); return [e.owe && e.owe.linked, r.given, r.outstanding]; }), [true, 300000, 300000], 'it is linked, and counts as what was lent');
  eq([await n(p), await p.evaluate(() => accountBalances().bank)], [before, bal], 'no new entry is made, and the balance does not change');

  console.log('Lending: not the same one');
  await p.evaluate(() => { const r = owingList().find(a => a.name === 'Anu'); put('entries', { ...S.doc.entries.out3k, owe: undefined }); del('accounts', r.id); });
  await form('3000'); await p.waitForSelector('.picker'); await p.click('.picker [data-v=new]'); await p.waitForSelector('[data-act=open-owing]:has-text("Anu")');
  eq([await n(p), await p.evaluate(() => !!S.doc.entries.out3k.owe)], [before + 1, false], 'adding it as new makes an entry and leaves the old one alone');

  console.log('Going back');
  await p.evaluate(() => { for (const e of live('entries').filter(x => x.owe)) del('entries', e.id); for (const a of owingList()) del('accounts', a.id); });
  await form('3000'); await p.waitForSelector('.picker'); await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.querySelector('.picker'));
  eq(await p.evaluate(() => [owingList().length, live('entries').filter(e => e.owe).length, !!document.querySelector('#oform')]), [0, 0, true], 'closing the choice saves nothing and keeps the form');
  await p.fill('#o-amount', '1234'); await p.click('.overlay [data-x=save]'); await p.waitForSelector('[data-act=open-owing]:has-text("Anu")');
  eq(await p.evaluate(() => live('entries').filter(e => e.owe).length), 1, 'with nothing like it, there is no question and an entry is made');

  console.log('Lend more, and repayments');
  await p.click('[data-act=open-owing]:has-text("Anu")'); await p.waitForSelector('#oview');
  await p.click('#oview [data-x=more]'); await p.fill('#m-amount', '3000'); await p.click('#omove [data-x=save]'); await p.waitForSelector('.picker');
  ok(/UPI TO ANU/.test(await p.innerText('.picker')), 'lending more offers the same entry');
  await p.click('.picker [data-v=out3k]'); await p.waitForSelector('#oview');
  eq(await p.evaluate(() => [S.doc.entries.out3k.owe.linked, owingReport().find(r => r.name === 'Anu').given]), [true, 123400 + 300000], 'it is linked and added to what was lent');
  await p.click('#oview [data-x=back]'); await p.fill('#m-amount', '1000'); await p.click('#omove [data-x=save]'); await p.waitForSelector('.picker');
  ok(/IMPS FROM ANU/.test(await p.innerText('.picker')) && !/UPI TO ANU/.test(await p.innerText('.picker')), 'a repayment offers income of that amount, not spending');
  await p.click('.picker [data-v=back1k]'); await p.waitForSelector('#oview');
  eq(await p.evaluate(() => [S.doc.entries.back1k.owe.linked, owingReport().find(r => r.name === 'Anu').returned]), [true, 100000], 'and counts as returned');

  console.log('A person page: lent, borrowed and contact');
  await p.evaluate(() => { while (document.querySelector('.overlay')) closeSheet(); put('people', { ...S.doc.people.anu, phone: '+91 98765 43210', email: 'anu@example.com' }); location.hash = 'people'; });
  await p.waitForSelector('.prow');
  const row = await p.innerText('.prow:has-text("Anu")'); ok(/Lent/.test(row) && (await p.$('.prow:has-text("Anu") .reach')), 'the row shows lent, with its WhatsApp and email icons: ' + row.replace(/\n/g, ' | '));
  await p.click('.prow:has-text("Anu") .pmain'); await p.waitForSelector('.person-card');
  const rows = await p.$$eval('main .tx', r => r.map(x => x.querySelector('b').textContent.trim()));
  ok(rows.length === 3 && rows.some(x => /UPI TO ANU/.test(x)) && rows.some(x => /IMPS FROM ANU/.test(x)), 'selecting the person lists what was lent and repaid as well: ' + rows);
  const card = await p.innerText('.person-card'); ok(/Lent and borrowed/.test(card) && /Lent\s*\n?\s*₹3,234/.test(card) && (await p.$('.person-card a[href^="https://wa.me/919876543210"]')) && (await p.$('.person-card a[href^="mailto:"]')), 'the card has what is still owed, and WhatsApp and email');
  await p.click('[data-act=filter]'); await p.waitForSelector('#fq'); ok(/Anu/.test(await p.innerText('#flt')), 'and the filter offers the person');
  await p.evaluate(() => { while (document.querySelector('.overlay')) closeSheet(); });

  eq(await p.evaluate(() => { put('accounts', { id: 'anu2', name: 'Anu (June 2025)', type: 'bank', currency: 'INR', opening: 0, openingDate: '', createdAt: now(), owing: { side: 'lent', group: 'friends', due: '', amount: 5000, before: 0, note: '' } }); put('accounts', { id: 'anu3', name: 'Anuradha', type: 'bank', currency: 'INR', opening: 0, openingDate: '', createdAt: now(), owing: { side: 'lent', group: 'friends', due: '', amount: 5000, before: 0, note: '' } }); return personOwing('anu').map(a => a.name).sort(); }), ['Anu', 'Anu (June 2025)'], 'a note in brackets after the name still belongs to the person, a longer name does not');

  console.log('Mobile and email are kept');
  await p.evaluate(() => { location.hash = 'people'; }); await p.waitForSelector('.prow');
  await p.click('.prow:has-text("Anu") [data-act=edit-person]'); await p.waitForSelector('#pph');
  eq(await p.evaluate(() => [document.querySelector('#pph').value, document.querySelector('#pem').value]), ['+91 98765 43210', 'anu@example.com'], 'the sheet shows them');
  await p.fill('#pem', 'not an email'); await p.click('[data-x=psave]'); ok(/valid email/i.test(await p.innerText('#toast')), 'a wrong email is refused');
  await p.fill('#pph', ''); await p.fill('#pem', ''); await p.click('[data-x=psave]'); await p.waitForFunction(() => !document.querySelector('#pph'));
  eq(await p.evaluate(() => [S.doc.people.anu.phone, S.doc.people.anu.email]), [undefined, undefined], 'emptying them removes them');

  ok(devs.every(d => d.p.errors.length === 0), 'no JS errors ' + devs.flatMap(d => d.p.errors).join(' | '));
  await b.close(); srv.close();
  console.log(failures.length ? `\nFAIL: ${failures.length} check(s) failed, ${pass} passed` : `\nMATCHLINK PASS (${pass} checks)`);
  process.exitCode = failures.length ? 1 : 0;
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
