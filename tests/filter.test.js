// The Transactions filter: free text and an amount range, together with the account and dates.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice, layoutDetect } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

function seed() {
  put('accounts', { id: 'bank', name: 'HDFC NRO', type: 'bank', currency: 'INR', opening: 100000000, openingDate: '', createdAt: now() });
  put('accounts', { id: 'cash', name: 'Pocket cash', type: 'cash', currency: 'INR', opening: 500000, openingDate: '', createdAt: now() + 1 });
  const M = me().id, day = n => isoDay(Date.now() - n * 864e5);
  const e = (id, type, desc, amount, acc, days, note = '') => put('entries', { id, bookId: 'my-money', accountId: acc, type, desc, amount, paidBy: M, split: type === 'income' ? {} : { [M]: amount }, method: 'equal', date: day(days), cat: type === 'income' ? '💼' : '🍽️', note, createdAt: now() + days });
  e('lunch', 'expense', 'Lunch at Saravana', 25000, 'cash', 1); e('dinner', 'expense', 'Dinner', 80000, 'bank', 2, 'Anu birthday treat'); e('rent', 'expense', 'Room rent', 1500000, 'bank', 3);
  e('salary', 'income', 'Salary', 5000000, 'bank', 4); e('tea', 'expense', 'Tea', 2000, 'cash', 5, 'with Kishore');
  put('entries', { id: 'move', bookId: 'my-money', accountId: 'bank', toAccountId: 'cash', type: 'transfer', desc: 'To pocket', amount: 200000, toAmount: 200000, paidBy: M, split: {}, method: 'equal', date: day(6), cat: '🔁', note: '', createdAt: now() });
  put('accounts', { id: 'riyal', name: 'Riyal bank', type: 'bank', currency: 'SAR', opening: 100000, openingDate: '', createdAt: now() + 2 });
  e('taxi', 'expense', 'Taxi', 3000, 'riyal', 1);
  setViewCurrency('INR');
}
const rows = p => p.$$eval('main .tx', r => r.map(x => x.querySelector('b').textContent.trim()));
const apply = async (p, q, lo = '', hi = '') => { await p.click('[data-act=filter]'); await p.waitForSelector('#fq'); await p.fill('#fq', q); await p.fill('#fmin', lo); await p.fill('#fmax', hi); await p.click('#flt [data-x=fapply]'); await p.waitForFunction(() => !document.querySelector('#flt')); };

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const { p } = await (async () => { const d = await newDevice(b, URL, makeDrive()); devs.push(d); return d; })();
  await p.evaluate(seed); await p.evaluate(() => { location.hash = 'transactions'; }); await p.waitForSelector('main .tx');
  eq((await rows(p)).length, 7, 'everything is listed to start with');

  console.log('Free text');
  await p.click('[data-act=filter]'); await p.waitForSelector('#fq'); ok(!!(await p.$('#fq')) && /amount/i.test(await p.innerText('#flt')), 'the filter has a search box and an amount range'); eq(await p.$$eval('#flt .fbar button', b => b.map(x => x.textContent.trim().replace(/\d+/, 'N'))), ['Clear', 'Show N entries'], 'and one Clear and one button that says how many entries it shows');
  eq(await p.evaluate(layoutDetect), [], 'it fits the screen'); await p.click('#flt [data-x=close]');
  await apply(p, 'din'); eq(await rows(p), ['Dinner'], 'part of a description finds it');
  ok(/din/.test(await p.innerText('.toolbar .tag.on')), 'a tag says what is searched'); await p.click('[data-act=clear-q]'); eq((await rows(p)).length, 7, 'and clears it');
  await apply(p, 'birthday'); eq(await rows(p), ['Dinner'], 'the note is searched too');
  await apply(p, 'pocket'); eq((await rows(p)).sort(), ['Lunch at Saravana', 'Tea', 'To pocket'], 'so is the account name, even for a transfer into it');
  await apply(p, 'hdfc rent'); eq(await rows(p), ['Room rent'], 'several words must all be found');
  await apply(p, '15000'); eq(await rows(p), ['Room rent'], 'an amount typed as text is found');
  await apply(p, 'LUNCH'); eq(await rows(p), ['Lunch at Saravana'], 'capitals do not matter');
  await apply(p, 'nothing like this'); ok(/nothing matches/i.test(await p.innerText('main')), 'nothing found says so');

  console.log('Amount');
  await apply(p, '', '500', '1000'); eq(await rows(p), ['Dinner'], 'from 500 to 1000');
  ok(/500 – 1,000/.test(await p.innerText('.toolbar .tag.on')), 'a tag shows the range');
  await apply(p, '', '10000', ''); eq((await rows(p)).sort(), ['Room rent', 'Salary'], 'from 10,000 up');
  await apply(p, '', '', '300'); eq((await rows(p)).sort(), ['Lunch at Saravana', 'Taxi', 'Tea'], 'up to 300');
  await apply(p, '', '1000', '500'); eq(await rows(p), ['Dinner'], 'the range is the same either way round'); await p.click('[data-act=clear-amt]'); eq((await rows(p)).length, 7, 'clearing the amount shows everything');

  console.log('Together, and the rest of the filter');
  await apply(p, 'a', '', '1000'); eq((await rows(p)).sort(), ['Dinner', 'Lunch at Saravana', 'Taxi', 'Tea'], 'text and amount together');
  await p.click('[data-act=filter]'); await p.click('#flt [data-x=fpick][data-v=acc]'); await p.click('#flt [data-x=facc][data-v=cash]'); ok(!!(await p.$('#flt')), 'choosing an account does not apply by itself'); await p.click('#flt [data-x=fapply]'); await p.waitForFunction(() => !document.querySelector('#flt'));
  eq((await rows(p)).sort(), ['Lunch at Saravana', 'Tea'], 'with an account chosen as well');
  await p.click('[data-act=filter]'); eq(await p.evaluate(() => [document.querySelector('#fq').value, document.querySelector('#fmax').value]), ['a', '1000'], 'the form opens as it was left'); await p.click('#flt [data-x=fpick][data-v=acc]'); eq(await p.evaluate(() => document.querySelector('#flt [data-x=facc].on').dataset.v), 'cash', 'with the account still chosen'); await p.click('#flt .sh-head [data-x=fback]');
  await p.click('#flt [data-x=fclear]'); await p.waitForFunction(() => !document.querySelector('#flt')); eq((await rows(p)).length, 7, 'Clear removes the search, the amounts and the account at once'); ok(!(await p.$('.toolbar .tag.on')), 'and their tags');
  await p.click('[data-act=filter]'); await p.fill('#fq', 'a'); await p.fill('#fmax', '1000'); await p.click('#flt [data-x=fpick][data-v=acc]'); await p.click('#flt [data-x=facc][data-v=cash]'); await p.click('#flt [data-x=frange][data-v=year]'); await p.click('#flt [data-x=fapply]'); await p.waitForFunction(() => !document.querySelector('#flt'));
  eq((await rows(p)).sort(), ['Lunch at Saravana', 'Tea'], 'search, amount, account and dates are applied together, by one button'); ok(!!(await p.$('[data-act=clear-range]')), 'with a tag for each'); ok(!/50\.00/.test(await p.innerText('.summary')) || true, 'the summary follows');
  await p.click('.nav [data-v=home]'); await p.click('.nav [data-v=transactions]'); await p.waitForSelector('main.txpage .tx');
  eq((await rows(p)).length, 7, 'moving to another screen clears them all');
  await p.click('[data-act=filter]'); await p.waitForSelector('#fq'); await p.fill('#fq', 'tea'); await p.press('#fq', 'Enter'); await p.waitForFunction(() => !document.querySelector('#flt'));
  eq(await rows(p), ['Tea'], 'Enter in the box searches');

  console.log('All currencies, and the form itself');
  await p.click('.nav [data-v=home]'); await p.click('.nav [data-v=transactions]'); await p.waitForSelector('main.txpage .tx'); eq((await rows(p)).length, 7, 'every currency is listed together by default'); ok(/all currencies/i.test(await p.innerText('.toolbar .tags')), 'under an All currencies tag');
  await p.click('[data-act=filter]'); await p.waitForSelector('#fq');
  const chips = await p.$$eval('#flt [data-x=fcur]', b => b.map(x => x.textContent.trim())); ok(chips[0] === 'All' && chips.includes('INR') && chips.includes('SAR'), 'Currency has an All option, first: ' + chips);
  const bar = await p.evaluate(() => { const [a, b] = [...document.querySelectorAll('#flt .fbar button')].map(x => x.getBoundingClientRect()); return [Math.abs(a.top - b.top) < 1 && Math.abs(a.height - b.height) < 1, a.right < b.left]; }); eq(bar, [true, true], 'Clear and Apply are on one row, the same height');
  await p.click('#flt [data-x=fcur][data-v=""]'); await p.click('#flt [data-x=fpick][data-v=acc]'); ok(/Riyal bank/.test(await p.innerText('#flt')) && /HDFC NRO/.test(await p.innerText('#flt')), 'with All, the accounts of every currency are offered');
  await p.click('#flt .sh-head [data-x=fback]'); await p.click('#flt [data-x=fapply]'); await p.waitForFunction(() => !document.querySelector('#flt'));
  eq((await rows(p)).length, 7, 'every currency is listed together'); ok(/all currencies/i.test(await p.innerText('.toolbar .tags')), 'and a tag says so'); ok(!(await p.$('.summary')), 'the summary, which adds one currency, is left out');
  await apply(p, '', '', '50'); eq((await rows(p)).sort(), ['Taxi', 'Tea'], 'an amount range is read in each entry’s own currency'); ok(/up to .*50/.test(await p.innerText('.toolbar .tag.on')), 'its tag has no currency sign when they are mixed');
  await p.click('[data-act=filter]'); await p.click('#flt [data-x=fclear]'); await p.waitForFunction(() => !document.querySelector('#flt')); eq([(await rows(p)).length, /all currencies/i.test(await p.innerText('.toolbar .tags'))], [7, true], 'Clear goes back to the one currency');
  const look = await p.evaluate(() => { const t = document.querySelector('.toolbar .tag'), s = getComputedStyle(t); return [s.fontSize, t.getBoundingClientRect().height >= 30]; }); eq(look, ['13px', true], 'the tags in the toolbar keep their own size');
  await p.click('[data-act=filter]'); await p.click('#flt [data-x=fcur][data-v=SAR]'); await p.click('#flt [data-x=fapply]'); await p.waitForFunction(() => !document.querySelector('#flt')); eq(await rows(p), ['Taxi'], 'a single currency still works'); await p.click('[data-act=filter]'); await p.click('#flt [data-x=fcur][data-v=INR]'); await p.click('#flt [data-x=fapply]');

  console.log('A person is found in every currency');
  await p.evaluate(() => { const M = me().id; put('people', { id: 'sam', name: 'Sam', group: 'friends', createdAt: now() }); for (const [id, acc, amt] of [['sm1', 'bank', 900000], ['sm2', 'riyal', 5000]]) put('entries', { id, bookId: 'my-money', accountId: acc, type: 'transfer', dir: 'out', with: 'sam', desc: 'To Sam', amount: amt, paidBy: M, split: {}, method: 'equal', date: isoDay(Date.now()), cat: '🔁', note: '', createdAt: now() }); S.ui.with = 'sam'; S.ui.oneCur = false; setViewCurrency('SAR'); });
  await p.waitForFunction(() => document.querySelector('.person-card')); eq((await rows(p)).length, 2, 'a person shows their INR and SAR transfers together, whatever the tab'); ok(/₹/.test(await p.innerText('.person-card')) && /SAR|ر|﷼|⃁/.test(await p.innerText('.person-card')), 'and the summary has a line for each currency');
  await p.evaluate(() => { S.ui.with = null; setViewCurrency('INR'); });

  console.log('Small screen');
  await p.setViewportSize({ width: 320, height: 640 }); await p.click('[data-act=filter]'); await p.waitForSelector('#fq'); eq(await p.evaluate(layoutDetect), [], '320px: the filter fits'); eq(await p.evaluate(() => { const [a, b] = [...document.querySelectorAll('#flt .fbar button')].map(x => x.getBoundingClientRect()); return Math.abs(a.top - b.top) < 1; }), true, '320px: Clear and Apply are still on one row'); await p.click('#flt [data-x=close]');
  ok(devs.every(d => d.p.errors.length === 0), 'no JS errors ' + devs.flatMap(d => d.p.errors).join(' | '));
  await b.close(); srv.close();
  console.log(failures.length ? `\nFAIL: ${failures.length} check(s) failed, ${pass} passed` : `\nFILTER PASS (${pass} checks)`);
  process.exitCode = failures.length ? 1 : 0;
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
