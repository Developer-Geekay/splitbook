// EMI: an EMI category in the entry form picks the loan and ticks the payment off; Add EMI on the Liabilities page.
const { chromium } = require('playwright');
const assert = require('assert');
const { start } = require('./serve');
const { makeDrive, newDevice } = require('./harness');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ✓', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch({ headless: false }), devs = [];
  const d = await newDevice(b, URL, makeDrive(), { width: 390, height: 800 }); devs.push(d); const p = d.p;
  await p.evaluate(() => {
    put('accounts', { id: 'bank', name: 'HDFC', type: 'bank', currency: 'INR', opening: 100000000, openingDate: '2026-01-01', createdAt: 1, updatedAt: 1 });
    put('accounts', { id: 'phone', name: 'Phone EMI', type: 'bank', currency: 'INR', opening: 0, openingDate: '2026-01-01', createdAt: 2, updatedAt: 2, owing: { side: 'borrowed', group: 'emi', due: '', amount: 6000000, before: 0, note: '', emi: { amount: 500000, months: 12, first: '2026-02-01' } } });
    location.hash = 'liabilities'; route();
  });
  eq(await p.evaluate(() => catName('🏦')), 'EMI', 'EMI is an expense category');
  await p.waitForSelector('[data-act=add-emi]'); await p.click('[data-act=add-emi]'); await p.waitForSelector('#oform');
  ok(await p.evaluate(() => !!document.querySelector('#o-groups [data-v=emi].on')), 'Add EMI on Liabilities opens the loan form on EMI');
  await p.evaluate(() => closeSheet());
  const before = await p.evaluate(() => owingReport().find(r => r.name === 'Phone EMI').outstanding);
  await p.evaluate(() => entrySheet(null, null, PERSONAL_ID)); await p.waitForSelector('#form');
  await p.click('[data-x=pickcat]'); await p.click('.picker .cur-row[data-v="🏦"]'); await p.waitForSelector('#emirow');
  ok(await p.evaluate(() => document.querySelector('#emirow [data-x=emi].on').innerText === 'Phone EMI' && document.querySelector('#ea').value === '5000.00'), 'the only EMI is picked and its instalment filled in');
  await p.click('[data-x=save]').catch(() => p.click('.cta'));
  await p.waitForTimeout(300);
  eq(await p.evaluate(() => { const e = live('entries').find(x => x.cat === '🏦'); return [e.type, e.amount, e.owe && e.owe.id]; }), ['expense', 500000, 'phone'], 'the payment is an expense linked to the loan');
  eq(await p.evaluate(() => owingReport().find(r => r.name === 'Phone EMI').outstanding), before - 500000, 'the loan has one instalment less to pay');
  await p.evaluate(() => entrySheet(null, null, PERSONAL_ID)); await p.waitForSelector('#form');
  await p.click('[data-x=pickcat]'); await p.click('.picker .cur-row[data-v="🏦"]'); await p.waitForSelector('#emirow'); await p.click('#emirow [data-x=emi-new]'); await p.waitForSelector('#oform');
  ok(await p.evaluate(() => !!document.querySelector('#o-groups [data-v=emi].on')), 'New EMI from the entry form opens the loan form');
  eq(devs.flatMap(x => x.p.errors), [], 'no page errors');
  await b.close(); srv.close(); console.log(`\nPASS (${pass})`);
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
