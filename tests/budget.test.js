// The category filter on Transactions, the budget planner, and how Insights uses the budgets.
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
    put('accounts', { id: 'bank', name: 'My bank', type: 'bank', currency: 'INR', opening: 50000000, openingDate: '', createdAt: now() }); setViewCurrency('INR');
    const ym = isoDay(Date.now()).slice(0, 7); let n = 0;
    const ex = (ymm, day, cat, desc, rupees) => put('entries', { id: 'x' + (++n), bookId: PERSONAL_ID, accountId: 'bank', type: 'expense', desc, amount: rupees * 100, paidBy: me().id, split: {}, method: 'equal', date: ymm + '-' + day, cat, note: '', createdAt: now() + n });
    for (const k of [1, 2, 3]) { const m = addMonths(ym, -k); ex(m, '05', '🍽️', 'Dinner out', 3000); ex(m, '12', '🛒', 'Groceries run', 5000); ex(m, '20', '🚗', 'Cab', 900); }
    ex(ym, '01', '🍽️', 'Lunch at Spice', 4200); ex(ym, '01', '🛒', 'Veg and milk', 1500); ex(ym, '01', '🚗', 'Auto', 200);
  });
  const ym = await p.evaluate(() => isoDay(Date.now()).slice(0, 7));

  console.log('Category filter');
  await p.evaluate(() => { location.hash = 'transactions'; }); await p.waitForSelector('.tx, .day');
  const count = () => p.$$eval('main .tx', e => e.length);
  const all = await count();
  await p.click('[data-act=filter]'); await p.click('[data-x=fpick][data-v=cat]'); await p.waitForSelector('[data-x=fcat]');
  eq(await p.$$eval('[data-x=fcat]', e => e.map(x => x.textContent.trim())), ['Food', 'Groceries', 'Transport'], 'the filter lists the categories in use, most used first');
  await p.click('[data-x=fcat][data-v="🍽️"]'); ok(await p.$eval('[data-x=fcat][data-v="🍽️"]', e => e.classList.contains('on')), 'a chosen category is marked');
  await p.click('.fbar [data-x=fback]'); ok(/Food/.test(await p.innerText('.fopt[data-v=cat]')), 'and named on the Category row');
  eq(await p.innerText('#fshow'), 'Show 4 entries', 'the button says how many entries the choices show, before applying');
  await p.fill('#fq', 'zzzz'); eq(await p.innerText('#fshow'), 'No entries match', 'and updates as you type'); await p.fill('#fq', '');
  await p.click('[data-x=fapply]'); await p.waitForTimeout(150);
  eq(await p.$$eval('main .tx-mid b', e => [...new Set(e.map(x => x.textContent.trim()))].sort()), ['Dinner out', 'Lunch at Spice'], 'only that category is listed');
  ok(!!(await p.$('[data-act=clear-cats]')), 'a tag shows the category, and can clear it');
  await p.click('[data-act=filter]'); await p.click('[data-x=fpick][data-v=cat]'); await p.click('[data-x=fcat][data-v="🛒"]'); await p.click('.fbar [data-x=fback]'); await p.click('[data-x=fapply]'); await p.waitForTimeout(150);
  ok(/2 categories/.test(await p.innerText('.tags')), 'two categories are shown together as "2 categories"');
  eq(await p.$$eval('main .tx-mid b', e => [...new Set(e.map(x => x.textContent.trim()))].sort()), ['Dinner out', 'Groceries run', 'Lunch at Spice', 'Veg and milk'], 'either of them matches');
  await p.click('[data-act=clear-cats]'); await p.waitForTimeout(150); eq(await count(), all, 'clearing brings every entry back');

  console.log('Many accounts and categories');
  await p.evaluate(() => { for (let i = 0; i < 12; i++) put('accounts', { id: 'many' + i, name: 'Account number ' + i, type: 'bank', currency: 'INR', opening: 100, openingDate: '', createdAt: now() }); CATS.slice(0, 20).forEach(([c], i) => put('entries', { id: 'mc' + i, bookId: PERSONAL_ID, accountId: 'many' + (i % 12), type: 'expense', desc: 'Many ' + i, amount: 100, paidBy: me().id, split: {}, method: 'equal', date: '2026-01-05', cat: c, note: '', createdAt: now() + i })); });
  await p.click('[data-act=filter]'); await p.waitForSelector('#fq');
  ok(await p.evaluate(() => { const s = document.querySelector('.sheet'); return s.scrollHeight <= s.clientHeight + 2; }), 'with a dozen accounts and twenty categories the form still fits the screen');
  await p.click('[data-x=fpick][data-v=acc]'); await p.fill('#fps', 'number 11');
  eq(await p.$$eval('.fpick .cur-row:not([hidden]) b', e => e.map(x => x.textContent.trim())), ['Account number 11'], 'a long list can be searched');
  await p.fill('#fps', 'zzz'); ok(await p.$eval('.fnone', e => !e.hidden), 'and says when nothing matches');
  await p.click('.sh-head [data-x=fback]'); await p.click('[data-x=fclear]'); await p.waitForTimeout(150);

  console.log('Budget planner');
  await p.evaluate(() => { location.hash = 'budget'; }); await p.waitForSelector('.budget-empty');
  ok(/Plan your month/.test(await p.innerText('main')) && !!(await p.$('[data-act=budget-suggest]')), 'with no budgets it explains, and offers to start from past spending');
  await p.click('[data-act=budget-suggest]'); await p.waitForSelector('.budget-row');
  eq(await p.$$eval('.budget-row b', e => e.map(x => x.textContent.trim()).sort()), ['Food', 'Groceries', 'Transport'], 'a budget is set for each category that was spent on');
  eq(await p.evaluate(() => [...budgetLimits('INR')].sort()), [['🍽️', 300000], ['🚗', 90000], ['🛒', 500000]], 'each starts at the last three months average (₹3,000 / ₹900 / ₹5,000)');
  console.log('  summary:', (await p.innerText('.budget-sum')).replace(/\n/g, ' | '));
  ok(/Left to spend/.test(await p.innerText('.budget-sum')) && /₹3,000\.00/.test(await p.innerText('.budget-sum')) && /₹8,900\.00/.test(await p.innerText('.budget-sum')), 'the summary shows ₹3,000 left of ₹8,900 in all');
  await p.click('.budget-row:has-text("Food")'); await p.waitForSelector('#bg-amt');
  await p.fill('#bg-amt', '4000'); await p.press('#bg-amt', 'Enter'); await p.waitForTimeout(150);
  ok(/over/.test(await p.innerText('.budget-row:has-text("Food")')), 'spending ₹4,200 against ₹4,000 shows as over');
  ok(await p.$eval('.budget-row:has-text("Food") .bar i', e => e.classList.contains('neg')), 'and the bar turns red');
  eq(await p.$$eval('.budget-row b', e => e[0].textContent.trim()), 'Food', 'the most used one comes first');
  await p.click('[data-act=add-budget]'); await p.waitForSelector('.picker');
  await p.click('.picker [data-v="🏠"]'); await p.waitForSelector('#bg-amt');
  await p.fill('#bg-amt', '0'); await p.click('[data-x=save]'); ok(/amount/i.test(await p.innerText('#toast')), 'a limit needs an amount');
  await p.fill('#bg-amt', '20000'); await p.click('[data-x=save]'); await p.waitForSelector('.budget-row:has-text("Home")');
  await p.click('.budget-row:has-text("Home")'); await p.click('[data-x=remove]'); await p.waitForTimeout(150);
  ok(!(await p.$('.budget-row:has-text("Home")')), 'a budget can be removed');
  await p.click('.budget-row:has-text("Groceries")'); await p.click('[data-x=see]'); await p.waitForSelector('main .tx-mid');
  eq(await p.$$eval('main .tx-mid b', e => e.map(x => x.textContent.trim())), ['Veg and milk'], 'See entries lists that category for the month');
  await p.click('[data-act=clear-cats]'); await p.click('[data-act=clear-range]'); await p.waitForTimeout(100);
  await p.evaluate(() => { location.hash = 'budget'; }); await p.waitForSelector('.budget-sum');
  await p.click('[data-act=bmonth][data-v="-1"]'); await p.waitForTimeout(150);
  ok(/Food/.test(await p.innerText('.budget-row:has-text("Food")')) && /₹3,000\.00/.test(await p.innerText('.budget-row:has-text("Food")')), 'an earlier month shows what was spent then');
  await p.evaluate(() => { location.hash = ''; }); await p.waitForTimeout(150);
  await p.click('[data-act=more]'); ok(!await p.$('.more-list [data-x=budget]'), 'Budget is not in the More menu, it opens from Insights'); await p.keyboard.press('Escape');

  console.log('Insights');
  await p.evaluate(() => { location.hash = 'insights'; }); await p.waitForSelector('.check');
  ok(/Food is over budget/.test(await p.innerText('.finds')), 'an over-budget category is a finding');
  ok(/Budget · this month/.test(await p.textContent('main')), 'a budget card sits on Insights');
  eq(await p.evaluate(() => [...document.querySelectorAll('main .sec-h')].map(e => e.textContent.trim()).slice(0, 3)), ['Money check-up', 'Budget · this month', 'What your net worth is made of'], 'the check-up and budget lead, then what net worth is made of');
  await p.click('main button.mrow.cat:has-text("Food")'); await p.waitForSelector('main .tx-mid');
  eq(await p.$$eval('main .tx-mid b', e => e.map(x => x.textContent.trim())), ['Lunch at Spice'], 'a category row opens its entries for the month');

  await b.close(); srv.close();
  console.log(`\n${pass} passed, ${failures.length} failed`); if (failures.length) { console.log(failures.join('\n')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
