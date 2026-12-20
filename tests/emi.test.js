// A loan or EMI is one record, made from the Liabilities page: lender, charges, proof and a schedule; paying an instalment records spending.
const { chromium } = require('playwright');
const assert = require('assert');
const { start } = require('./serve');
const { makeDrive, newDevice } = require('./harness');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ✓', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const d = await newDevice(b, URL, makeDrive(), { width: 390, height: 800 }); devs.push(d); const p = d.p;
  await p.evaluate(() => { put('accounts', { id: 'bank', name: 'HDFC', type: 'bank', currency: 'INR', opening: 100000000, openingDate: '2026-01-01', createdAt: 1, updatedAt: 1 }); location.hash = 'liabilities'; route(); });

  console.log('Adding a liability');
  await p.waitForSelector('[data-act=add-liability]');
  eq(await p.innerText('[data-act=add-liability]'), 'Add liability', 'the button says what it adds');
  await p.click('[data-act=add-liability]'); await p.waitForSelector('#oform');
  ok(!(await p.$('.picker')), 'it opens the form at once, with no question first');
  eq(await p.$$eval('#o-groups .pc', e => e.map(x => x.textContent.trim())), ['Friends', 'Family', 'Loan', 'Others'], 'what it is for is chosen on the form');
  ok(await p.evaluate(() => !!document.querySelector('#o-groups [data-v=loan].on') && !!document.querySelector('#o-instal [data-v="1"].on') && !!document.querySelector('#o-lender') && !!document.querySelector('#o-chg1')), 'the loan form is on Loan with monthly instalments, with a lender and charges');
  await p.fill('#o-name', 'Phone loan'); await p.fill('#o-lender', 'HDFC Bank'); await p.fill('#o-emiAmt', '5000'); await p.fill('#o-months', '12'); await p.fill('#o-received', '58000');
  await p.fill('#o-chg1', '600'); await p.fill('#o-chg2', '150'); await p.click('[data-x=save]'); await p.waitForFunction(() => live('accounts').some(x => x.name === 'Phone loan'));
  const L = await p.evaluate(() => { const a = live('accounts').find(x => x.name === 'Phone loan'); return [a.owing.lender, a.owing.emi.amount, a.owing.emi.months, (a.owing.charges || []).map(c => c.amount)]; });
  eq(L, ['HDFC Bank', 500000, 12, [60000, 15000]], 'the lender, the plan and the charges are kept');
  eq(await p.evaluate(() => live('entries').filter(e => /Processing fee|Documentation fee/.test(e.desc)).map(e => [e.type, e.amount, e.cat, !!e.owe])), [['expense', 60000, '💳', false], ['expense', 15000, '💳', false]], 'each charge is spending, and not counted as a repayment');
  eq(await p.evaluate(() => live('entries').find(e => /Borrowed from Phone loan/.test(e.desc)).amount), 5800000, 'the money received is income');

  console.log('The schedule');
  await p.evaluate(() => owingSheet(live('accounts').find(x => x.name === 'Phone loan').id)); await p.waitForSelector('#oview');
  ok(await p.evaluate(() => /HDFC Bank/.test(document.querySelector('#oview').innerText)), 'the sheet shows the lender');
  await p.click('#oview details summary');
  eq(await p.evaluate(() => [document.querySelectorAll('#oview .sch').length, document.querySelectorAll('#oview .sch.paid').length, document.querySelectorAll('#oview .sch.next').length]), [12, 0, 1], 'twelve instalments, the first one is next');
  await p.click('[data-x=back]'); await p.waitForSelector('#m-amount'); await p.click('[data-x=save]').catch(() => p.click('.cta')); await p.waitForTimeout(300);
  eq(await p.evaluate(() => { const r = owingReport().find(x => x.name === 'Phone loan'); return [r.emi.paid, r.outstanding]; }), [1, 5500000], 'paying an instalment ticks it off and records the spending');
  eq(await p.evaluate(() => live('entries').filter(e => e.owe && e.type === 'expense').length), 1, 'as a transaction');
  await p.waitForSelector('#oview');
  eq(await p.evaluate(() => [document.querySelectorAll('#oview .sch.paid.mv').length, /Paid on/.test(document.querySelector('#oview .sch.paid').innerText), [...document.querySelectorAll('#oview .lbl')].map(x => x.textContent)]), [1, true, ['Money received']], 'the payment sits on its instalment, and the loan money received is the only separate list');

  console.log('Not in the transaction form');
  await p.evaluate(() => { closeSheet(); entrySheet(null, null, PERSONAL_ID); }); await p.waitForSelector('#form');
  await p.click('[data-x=pickcat]'); await p.click('.picker .cur-row[data-v="🏦"]');
  ok(!(await p.$('#emirow')), 'choosing EMI in an entry does not ask for a loan; loans have their own page');
  eq(devs.flatMap(x => x.p.errors), [], 'no page errors');
  await b.close(); srv.close(); console.log(`\nPASS (${pass})`);
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
